/**
 * Drive Service - Google Drive Integration (ES Module)
 *
 * OAuth vía Google Identity Services (GIS) + llamadas Drive con fetch.
 * No usa gapi.client.init (falla a menudo con API keys restringidas).
 */

function readGoogleClientIdRaw() {
    if (typeof globalThis !== 'undefined' && typeof globalThis.CONFIG_GOOGLE_CLIENT_ID !== 'undefined') {
        return String(globalThis.CONFIG_GOOGLE_CLIENT_ID);
    }
    return typeof CONFIG_GOOGLE_CLIENT_ID !== 'undefined' ? String(CONFIG_GOOGLE_CLIENT_ID) : '';
}

function getGoogleClientId() {
    const id = readGoogleClientIdRaw().trim();
    if (!id || id.includes('tu_client_id')) return '';
    return id;
}

function hasGoogleConfig() {
    return Boolean(getGoogleClientId());
}

function formatDriveError(error) {
    if (error == null) return 'Error desconocido';
    if (typeof error === 'string') return error;
    if (error.type) {
        return error.message ? `${error.type}: ${error.message}` : String(error.type);
    }
    if (error instanceof Error && error.message) return error.message;

    const nested = error?.result?.error || error?.error || error;
    if (typeof nested === 'string') return nested;
    if (nested?.type) {
        return nested.message ? `${nested.type}: ${nested.message}` : String(nested.type);
    }
    if (nested?.message) {
        const code = nested.code ? ` (${nested.code})` : '';
        return `${nested.message}${code}`;
    }
    if (nested?.status) return String(nested.status);
    try {
        return JSON.stringify(nested);
    } catch (_) {
        return 'Error de Google';
    }
}

const SCOPES = 'https://www.googleapis.com/auth/drive.file';
const DATA_FILE_NAME = 'tv_showtime_data.json';
const DRIVE_TOKEN_STORAGE_KEY = 'seenit_drive_token';
const DRIVE_HINT_STORAGE_KEY = 'seenit_drive_hint';
const DRIVE_FILE_CACHE_KEY = 'seenit_drive_file_map';
const TOKEN_REFRESH_MARGIN_MS = 5 * 60 * 1000;
const PROACTIVE_RENEW_WINDOW_MS = 12 * 60 * 1000;
const SILENT_RENEW_COOLDOWN_MS = 3 * 60 * 1000;
const DRIVE_API = 'https://www.googleapis.com/drive/v3';

let tokenClient = null;
let gisInited = false;
let accessToken = null;
let tokenExpiresAt = 0;
let dataFileId = null;
let currentUserCacheKey = '';
let renewPromise = null;
let gisLoadPromise = null;
let pendingTokenResolve = null;
let pendingTokenReject = null;
let pendingTokenTimer = null;
let pendingTokenIsSilent = false;
let findOrCreatePromise = null;
let silentRenewCooldownUntil = 0;

function isDriveServiceReady() {
    return Boolean(gisInited && tokenClient);
}

function hasUserActivationForPopup() {
    if (typeof navigator === 'undefined') return false;
    if (navigator.userActivation) {
        return Boolean(navigator.userActivation.isActive);
    }
    return false;
}

function clearPendingTokenRequest() {
    if (pendingTokenTimer) {
        clearTimeout(pendingTokenTimer);
        pendingTokenTimer = null;
    }
    pendingTokenIsSilent = false;
    pendingTokenResolve = null;
    pendingTokenReject = null;
}

async function initDriveService() {
    console.log('[Drive] Inicializando servicio...');
    if (!hasGoogleConfig()) {
        throw new Error('CONFIG_MISSING');
    }
    if (gisInited && tokenClient) {
        await restoreAccessToken();
        console.log('[Drive] Servicio ya inicializado');
        return;
    }
    await loadGIS();
    await restoreAccessToken();
    console.log('[Drive] Servicio inicializado');
}

function getDriveLoginHint() {
    if (typeof localStorage === 'undefined') return '';
    try {
        return String(localStorage.getItem(DRIVE_HINT_STORAGE_KEY) || '').trim();
    } catch (_) {
        return '';
    }
}

function setDriveLoginHint(email) {
    if (typeof localStorage === 'undefined') return;
    try {
        const clean = String(email || '').trim();
        if (clean) localStorage.setItem(DRIVE_HINT_STORAGE_KEY, clean);
        else localStorage.removeItem(DRIVE_HINT_STORAGE_KEY);
    } catch (_) { /* ignore */ }
}

function clearDriveLoginHint() {
    if (typeof localStorage === 'undefined') return;
    try {
        localStorage.removeItem(DRIVE_HINT_STORAGE_KEY);
    } catch (_) { /* ignore */ }
}

function readDriveFileMap() {
    if (typeof localStorage === 'undefined') return {};
    try {
        const raw = localStorage.getItem(DRIVE_FILE_CACHE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
        return {};
    }
}

function writeDriveFileMap(map) {
    if (typeof localStorage === 'undefined') return;
    try {
        const entries = Object.entries(map || {}).slice(-10);
        localStorage.setItem(DRIVE_FILE_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch (_) { /* ignore */ }
}

function setDriveCacheNamespace(userId) {
    const clean = String(userId || '').trim();
    currentUserCacheKey = clean;
    if (!clean) {
        dataFileId = null;
        return;
    }
    const map = readDriveFileMap();
    const cachedId = map[clean];
    dataFileId = typeof cachedId === 'string' && cachedId ? cachedId : null;
}

function persistDataFileId(fileId) {
    if (!currentUserCacheKey || !fileId) return;
    const map = readDriveFileMap();
    map[currentUserCacheKey] = String(fileId);
    writeDriveFileMap(map);
}

function clearPersistedDataFileId(userId = currentUserCacheKey) {
    const clean = String(userId || '').trim();
    if (!clean) return;
    const map = readDriveFileMap();
    if (Object.prototype.hasOwnProperty.call(map, clean)) {
        delete map[clean];
        writeDriveFileMap(map);
    }
}

function persistDriveToken(token, expiresIn = 3600) {
    const expiresAt = Date.now() + ((expiresIn || 3600) * 1000);
    tokenExpiresAt = expiresAt;
    silentRenewCooldownUntil = 0;
    if (typeof localStorage !== 'undefined') {
        localStorage.setItem(DRIVE_TOKEN_STORAGE_KEY, JSON.stringify({
            accessToken: token,
            expiresAt,
        }));
    }
}

function clearPersistedDriveToken() {
    if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(DRIVE_TOKEN_STORAGE_KEY);
    }
    tokenExpiresAt = 0;
}

function getPersistedDriveTokenRaw() {
    if (typeof localStorage === 'undefined') return null;
    try {
        const raw = localStorage.getItem(DRIVE_TOKEN_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed?.accessToken || !parsed?.expiresAt) return null;
        return parsed;
    } catch (error) {
        console.warn('[Drive] Error leyendo token guardado:', error);
        clearPersistedDriveToken();
        return null;
    }
}

function isTokenFresh(marginMs = TOKEN_REFRESH_MARGIN_MS) {
    return Boolean(accessToken && tokenExpiresAt && Date.now() < (tokenExpiresAt - marginMs));
}

function isTokenNearExpiry(windowMs = PROACTIVE_RENEW_WINDOW_MS) {
    return !isTokenFresh(windowMs);
}

async function restoreAccessToken() {
    const persisted = getPersistedDriveTokenRaw();
    if (!persisted) {
        accessToken = null;
        tokenExpiresAt = 0;
        return;
    }

    accessToken = persisted.accessToken;
    tokenExpiresAt = persisted.expiresAt;

    // GIS siempre abre popup incluso con prompt='none'; al arrancar sin gesto de usuario
    // solo restauramos si el token sigue vigente y limpiamos el caducado sin abrir popups.
    if (isTokenFresh(60 * 1000)) {
        console.log('[Drive] Token restaurado desde localStorage');
        return;
    }

    accessToken = null;
    tokenExpiresAt = 0;
    clearPersistedDriveToken();
}

function loadGIS() {
    if (gisInited && tokenClient) {
        return Promise.resolve();
    }
    if (gisLoadPromise) {
        return gisLoadPromise;
    }

    gisLoadPromise = new Promise((resolve, reject) => {
        const initClient = () => {
            const oauth2 = typeof google !== 'undefined'
                ? google.accounts?.oauth2
                : globalThis.google?.accounts?.oauth2;
            tokenClient = oauth2.initTokenClient({
                client_id: getGoogleClientId(),
                scope: SCOPES,
                callback: (response) => {
                    const resolveFn = pendingTokenResolve;
                    const rejectFn = pendingTokenReject;
                    clearPendingTokenRequest();
                    if (response?.error) {
                        console.error('[Drive] Error de autenticación:', response);
                        rejectFn?.(response);
                        return;
                    }
                    accessToken = response.access_token;
                    persistDriveToken(accessToken, response.expires_in);
                    console.log('[Drive] Token obtenido exitosamente');
                    resolveFn?.(response);
                },
                error_callback: (err) => {
                    const rejectFn = pendingTokenReject;
                    const wasSilent = pendingTokenIsSilent;
                    clearPendingTokenRequest();
                    if (wasSilent) {
                        console.warn('[Drive] Renovación silenciosa bloqueada o cancelada:', formatDriveError(err));
                    } else {
                        console.error('[Drive] Error de popup/GIS:', err);
                    }
                    rejectFn?.(err || new Error('popup_failed'));
                },
            });
            gisInited = true;
            resolve();
        };

        const existingGoogle = (typeof window !== 'undefined' && window.google?.accounts?.oauth2)
            || globalThis.google?.accounts?.oauth2;
        if (existingGoogle) {
            try {
                initClient();
            } catch (error) {
                reject(error);
            }
            return;
        }

        if (typeof document === 'undefined') {
            reject(new Error('Google Identity Services requiere navegador'));
            return;
        }

        const existing = document.querySelector('script[data-seenit-gis]');
        if (existing) {
            existing.addEventListener('load', () => {
                try {
                    initClient();
                } catch (error) {
                    reject(error);
                }
            });
            existing.addEventListener('error', () => reject(new Error('No se pudo cargar Google Identity Services')));
            return;
        }

        const script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.defer = true;
        script.dataset.seenitGis = '1';
        script.onload = () => {
            try {
                initClient();
            } catch (error) {
                reject(error);
            }
        };
        script.onerror = () => reject(new Error('No se pudo cargar Google Identity Services'));
        document.head.appendChild(script);
    }).finally(() => {
        if (!gisInited) gisLoadPromise = null;
    });

    return gisLoadPromise;
}

function requestAccessToken(prompt) {
    return new Promise((resolve, reject) => {
        if (!gisInited || !tokenClient) {
            reject(new Error('Servicio no inicializado. Llama a initDriveService() primero.'));
            return;
        }

        if (pendingTokenReject) {
            const prevReject = pendingTokenReject;
            clearPendingTokenRequest();
            prevReject(new Error('superseded'));
        }

        pendingTokenResolve = resolve;
        pendingTokenReject = reject;

        const isSilent = prompt === 'none';
        pendingTokenIsSilent = isSilent;
        pendingTokenTimer = setTimeout(() => {
            const rejectFn = pendingTokenReject;
            clearPendingTokenRequest();
            rejectFn?.(new Error(isSilent ? 'silent_timeout' : 'popup_timeout'));
        }, isSilent ? 6000 : 120000);

        try {
            const reqOptions = { prompt: prompt ?? '' };
            const hint = getDriveLoginHint();
            if (hint && prompt !== 'select_account') {
                reqOptions.hint = hint;
            }
            tokenClient.requestAccessToken(reqOptions);
        } catch (error) {
            console.error('[Drive] Error iniciando autenticación:', error);
            const rejectFn = pendingTokenReject;
            clearPendingTokenRequest();
            rejectFn?.(error);
        }
    });
}

async function ensureValidAccessToken(options = {}) {
    const interactive = Boolean(options.interactive);
    const prompt = typeof options.prompt === 'string' ? options.prompt : '';
    const forcePrompt = Boolean(options.force || prompt === 'select_account' || prompt === 'consent');

    if (!forcePrompt && isTokenFresh()) {
        return { access_token: accessToken };
    }

    if (interactive) {
        renewPromise = null;
        try {
            return await requestAccessToken(prompt);
        } catch (err) {
            const msg = formatDriveError(err).toLowerCase();
            if (!prompt && (msg.includes('consent_required') || msg.includes('interaction_required'))) {
                return await requestAccessToken('consent');
            }
            throw err;
        }
    }

    if (!hasUserActivationForPopup()) {
        if (isTokenFresh(15 * 1000)) {
            return { access_token: accessToken };
        }
        const err = new Error('Sesión de Drive caducada (requiere gesto de usuario)');
        err.code = 'USER_ACTIVATION_REQUIRED';
        throw err;
    }

    if (renewPromise) {
        return renewPromise;
    }

    renewPromise = (async () => {
        try {
            return await requestAccessToken('none');
        } finally {
            renewPromise = null;
        }
    })();

    return renewPromise;
}

function isSilentRefreshBlockedError(err) {
    const msg = formatDriveError(err).toLowerCase();
    return msg.includes('popup_failed')
        || msg.includes('popup_closed')
        || msg.includes('interaction_required')
        || msg.includes('consent_required')
        || msg.includes('login_required')
        || msg.includes('silent_timeout')
        || msg.includes('access_denied');
}

function isTransientDriveError(error) {
    if (!error) return false;
    const status = Number(error?.status || error?.result?.error?.code || 0);
    if (status === 429 || status >= 500) return true;
    if (!status && error?.code !== 'USER_ACTIVATION_REQUIRED' && error?.code !== 'CONFIG_MISSING') {
        const msg = formatDriveError(error).toLowerCase();
        return error.name === 'TypeError'
            || msg.includes('network')
            || msg.includes('failed to fetch')
            || msg.includes('timeout')
            || msg.includes('load failed');
    }
    return false;
}

function isAuthDriveError(error) {
    if (!error) return false;
    const status = Number(error?.status || error?.result?.error?.code || 0);
    return status === 401 || status === 403 || error?.code === 'USER_ACTIVATION_REQUIRED';
}

async function trySilentTokenRefresh({ force = false } = {}) {
    if (!hasGoogleConfig() || !isDriveServiceReady()) return false;
    if (!force && !isTokenNearExpiry()) return true;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    if (!hasUserActivationForPopup()) return false;
    if (!force && Date.now() < silentRenewCooldownUntil) return false;

    if (renewPromise) {
        try {
            await renewPromise;
            return isAuthenticated();
        } catch (_) {
            return false;
        }
    }

    renewPromise = (async () => {
        try {
            return await requestAccessToken('none');
        } finally {
            renewPromise = null;
        }
    })();

    try {
        await renewPromise;
        silentRenewCooldownUntil = 0;
        return isAuthenticated();
    } catch (err) {
        if (isSilentRefreshBlockedError(err)) {
            silentRenewCooldownUntil = Date.now() + SILENT_RENEW_COOLDOWN_MS;
        }
        return false;
    }
}

async function authenticate(options = {}) {
    if (!gisInited || !tokenClient) {
        throw new Error('Servicio no inicializado. Llama a initDriveService() primero.');
    }
    const resp = await ensureValidAccessToken({
        interactive: true,
        prompt: typeof options?.prompt === 'string' ? options.prompt : '',
        force: Boolean(options?.force),
    });
    silentRenewCooldownUntil = 0;
    return resp;
}

function signOut() {
    if (accessToken) {
        try {
            const oauth2 = typeof google !== 'undefined'
                ? google.accounts?.oauth2
                : globalThis.google?.accounts?.oauth2;
            oauth2?.revoke?.(accessToken, () => {
                console.log('[Drive] Token revocado');
            });
        } catch (_) { /* ignore */ }
    }
    accessToken = null;
    silentRenewCooldownUntil = 0;
    resetDriveDataFileCache(true);
    currentUserCacheKey = '';
    clearDriveLoginHint();
    clearPersistedDriveToken();
}

function resetDriveDataFileCache(clearPersisted = false) {
    dataFileId = null;
    findOrCreatePromise = null;
    if (clearPersisted) {
        clearPersistedDataFileId(currentUserCacheKey);
    }
}

function resetDriveStateForTests() {
    clearPendingTokenRequest();
    tokenClient = null;
    gisInited = false;
    accessToken = null;
    tokenExpiresAt = 0;
    dataFileId = null;
    currentUserCacheKey = '';
    renewPromise = null;
    gisLoadPromise = null;
    findOrCreatePromise = null;
    silentRenewCooldownUntil = 0;
}

function isAuthenticated() {
    return Boolean(accessToken) && Date.now() < tokenExpiresAt;
}

function waitMs(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function driveFetch(url, options = {}, retryAttempt = 0) {
    let response;
    try {
        response = await fetch(url, {
            ...options,
            headers: {
                ...(options.headers || {}),
                Authorization: `Bearer ${accessToken}`,
            },
        });
    } catch (netErr) {
        if (retryAttempt < 1 && !options.keepalive) {
            await waitMs(450);
            return driveFetch(url, options, retryAttempt + 1);
        }
        throw netErr;
    }

    if (!response.ok) {
        if (retryAttempt < 1 && !options.keepalive && (response.status === 429 || response.status >= 500)) {
            await waitMs(450);
            return driveFetch(url, options, retryAttempt + 1);
        }
        let detail = '';
        try {
            const body = await response.json();
            detail = formatDriveError(body);
        } catch (_) {
            detail = response.statusText || '';
        }
        const err = new Error(detail || `Drive HTTP ${response.status}`);
        err.status = response.status;
        throw err;
    }

    const contentType = response.headers?.get?.('content-type') || '';
    if (contentType.includes('application/json')) {
        return response.json();
    }
    return response.text();
}

async function withDriveAuth(operation) {
    await ensureValidAccessToken({ interactive: false });
    try {
        return await operation();
    } catch (error) {
        const status = error?.status || error?.result?.error?.code || error?.code;
        if (status === 401 || status === 403) {
            if (!hasUserActivationForPopup()) {
                accessToken = null;
                tokenExpiresAt = 0;
                clearPersistedDriveToken();
                throw error;
            }
            await ensureValidAccessToken({ interactive: true });
            return operation();
        }
        throw error;
    }
}

async function findOrCreateDataFile() {
    if (dataFileId) return dataFileId;
    if (findOrCreatePromise) return findOrCreatePromise;

    findOrCreatePromise = withDriveAuth(async () => {
        if (dataFileId) return dataFileId;
        const q = encodeURIComponent(`name='${DATA_FILE_NAME}' and trashed=false`);
        const data = await driveFetch(
            `${DRIVE_API}/files?q=${q}&spaces=drive&fields=files(id,name)`,
        );

        const files = data.files || [];
        if (files.length > 0) {
            dataFileId = files[0].id;
            persistDataFileId(dataFileId);
            console.log('[Drive] Archivo encontrado:', dataFileId);
            return dataFileId;
        }

        return createDataFile();
    }).finally(() => {
        findOrCreatePromise = null;
    });

    return findOrCreatePromise;
}

async function createDataFile() {
    const initialData = { movies: [], shows: [], lists: [] };
    const metadata = {
        name: DATA_FILE_NAME,
        mimeType: 'application/json',
    };

    const form = new FormData();
    form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
    form.append('file', new Blob([JSON.stringify(initialData)], { type: 'application/json' }));

    const response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
        body: form,
    });

    if (!response.ok) {
        throw new Error('Error creando archivo en Drive');
    }

    const result = await response.json();
    dataFileId = result.id;
    persistDataFileId(dataFileId);
    console.log('[Drive] Archivo creado:', dataFileId);
    return dataFileId;
}

async function loadUserData() {
    return withDriveAuth(async () => {
        if (!dataFileId) {
            await findOrCreateDataFile();
        }

        let raw;
        try {
            raw = await driveFetch(`${DRIVE_API}/files/${dataFileId}?alt=media`);
        } catch (err) {
            if (err?.status === 404) {
                resetDriveDataFileCache(true);
                await findOrCreateDataFile();
                raw = await driveFetch(`${DRIVE_API}/files/${dataFileId}?alt=media`);
            } else {
                throw err;
            }
        }
        const data = typeof raw === 'string' ? JSON.parse(raw || '{}') : (raw || {});
        data.movies = data.movies || [];
        data.shows = data.shows || [];
        data.lists = data.lists || [];
        console.log('[Drive] Datos cargados');
        return data;
    });
}

async function patchDriveFile(multipart, payloadJson, metadataJson, options = {}) {
    const response = await fetch(
        `https://www.googleapis.com/upload/drive/v3/files/${dataFileId}?uploadType=multipart`,
        multipart.keepalive ? {
            method: 'PATCH',
            keepalive: true,
            headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': `multipart/related; boundary=${multipart.boundary}`,
            },
            body: multipart.body,
        } : (() => {
            const form = new FormData();
            form.append('metadata', new Blob([metadataJson], { type: 'application/json' }));
            form.append('file', new Blob([payloadJson], { type: 'application/json' }));
            return {
                method: 'PATCH',
                headers: { Authorization: `Bearer ${accessToken}` },
                body: form,
            };
        })(),
    );

    if (!response.ok) {
        const err = new Error(`Error guardando archivo en Drive (${response.status})`);
        err.status = response.status;
        throw err;
    }
    return true;
}

async function saveUserData(data, options = {}) {
    return withDriveAuth(async () => {
        if (!data.movies || !data.shows) {
            throw new Error('Estructura de datos inválida. Debe contener movies y shows.');
        }
        if (!Array.isArray(data.lists)) {
            data.lists = [];
        }

        if (!dataFileId) {
            await findOrCreateDataFile();
        }

        const metadataJson = JSON.stringify({
            name: DATA_FILE_NAME,
            mimeType: 'application/json',
        });
        const payloadJson = JSON.stringify(data, null, 2);

        let multipart = { keepalive: false };
        if (options.keepalive) {
            const boundary = `seenit_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
            const multipartBody = [
                `--${boundary}`,
                'Content-Type: application/json; charset=UTF-8',
                '',
                metadataJson,
                `--${boundary}`,
                'Content-Type: application/json; charset=UTF-8',
                '',
                payloadJson,
                `--${boundary}--`,
            ].join('\r\n');
            if (new TextEncoder().encode(multipartBody).length <= 60 * 1024) {
                multipart = { keepalive: true, boundary, body: multipartBody };
            }
        }

        try {
            await patchDriveFile(multipart, payloadJson, metadataJson, options);
        } catch (err) {
            if (err?.status === 404) {
                resetDriveDataFileCache(true);
                await findOrCreateDataFile();
                await patchDriveFile(multipart, payloadJson, metadataJson, options);
            } else if (!multipart.keepalive && isTransientDriveError(err)) {
                await waitMs(450);
                await patchDriveFile(multipart, payloadJson, metadataJson, options);
            } else {
                throw err;
            }
        }

        console.log('[Drive] Datos guardados exitosamente');
        return true;
    });
}

async function getUserInfo() {
    return withDriveAuth(async () => {
        const data = await driveFetch(`${DRIVE_API}/about?fields=user`);
        return data.user;
    });
}

const DriveService = {
    initDriveService,
    isDriveServiceReady,
    authenticate,
    ensureValidAccessToken,
    trySilentTokenRefresh,
    isTokenNearExpiry,
    setDriveLoginHint,
    getDriveLoginHint,
    clearDriveLoginHint,
    setDriveCacheNamespace,
    isTransientDriveError,
    isAuthDriveError,
    signOut,
    isAuthenticated,
    loadUserData,
    saveUserData,
    getUserInfo,
    findOrCreateDataFile,
    resetDriveDataFileCache,
};

if (typeof window !== 'undefined') {
    window.DriveService = DriveService;
    window.initDriveService = initDriveService;
    window.isDriveServiceReady = isDriveServiceReady;
    window.authenticate = authenticate;
    window.ensureValidAccessToken = ensureValidAccessToken;
    window.trySilentTokenRefresh = trySilentTokenRefresh;
    window.isTokenNearExpiry = isTokenNearExpiry;
    window.setDriveLoginHint = setDriveLoginHint;
    window.getDriveLoginHint = getDriveLoginHint;
    window.clearDriveLoginHint = clearDriveLoginHint;
    window.setDriveCacheNamespace = setDriveCacheNamespace;
    window.isTransientDriveError = isTransientDriveError;
    window.isAuthDriveError = isAuthDriveError;
    window.signOut = signOut;
    window.isAuthenticated = isAuthenticated;
    window.hasGoogleConfig = hasGoogleConfig;
    window.formatDriveError = formatDriveError;
    window.loadUserData = loadUserData;
    window.saveUserData = saveUserData;
    window.getUserInfo = getUserInfo;
    window.findOrCreateDataFile = findOrCreateDataFile;
    window.resetDriveDataFileCache = resetDriveDataFileCache;
}

export {
    DriveService,
    getGoogleClientId,
    hasGoogleConfig,
    formatDriveError,
    initDriveService,
    isDriveServiceReady,
    persistDriveToken,
    clearPersistedDriveToken,
    restoreAccessToken,
    authenticate,
    ensureValidAccessToken,
    trySilentTokenRefresh,
    isTokenNearExpiry,
    setDriveLoginHint,
    getDriveLoginHint,
    clearDriveLoginHint,
    setDriveCacheNamespace,
    isTransientDriveError,
    isAuthDriveError,
    signOut,
    isAuthenticated,
    loadUserData,
    saveUserData,
    getUserInfo,
    findOrCreateDataFile,
    resetDriveDataFileCache,
    resetDriveStateForTests,
};
