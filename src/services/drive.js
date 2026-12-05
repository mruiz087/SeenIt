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
const TOKEN_REFRESH_MARGIN_MS = 5 * 60 * 1000;
const DRIVE_API = 'https://www.googleapis.com/drive/v3';

let tokenClient = null;
let gisInited = false;
let accessToken = null;
let tokenExpiresAt = 0;
let dataFileId = null;
let renewPromise = null;
let gisLoadPromise = null;
let pendingTokenResolve = null;
let pendingTokenReject = null;
let pendingTokenTimer = null;
let pendingTokenIsSilent = false;
let findOrCreatePromise = null;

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

function persistDriveToken(token, expiresIn = 3600) {
    const expiresAt = Date.now() + ((expiresIn || 3600) * 1000);
    tokenExpiresAt = expiresAt;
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
            tokenClient.requestAccessToken({ prompt: prompt ?? '' });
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

async function authenticate(options = {}) {
    if (!gisInited || !tokenClient) {
        throw new Error('Servicio no inicializado. Llama a initDriveService() primero.');
    }
    return ensureValidAccessToken({
        interactive: true,
        prompt: typeof options?.prompt === 'string' ? options.prompt : '',
        force: Boolean(options?.force),
    });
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
    dataFileId = null;
    findOrCreatePromise = null;
    clearPersistedDriveToken();
}

function resetDriveDataFileCache() {
    dataFileId = null;
    findOrCreatePromise = null;
}

function resetDriveStateForTests() {
    clearPendingTokenRequest();
    tokenClient = null;
    gisInited = false;
    accessToken = null;
    tokenExpiresAt = 0;
    dataFileId = null;
    renewPromise = null;
    gisLoadPromise = null;
    findOrCreatePromise = null;
}

function isAuthenticated() {
    return Boolean(accessToken) && Date.now() < tokenExpiresAt;
}

async function driveFetch(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: {
            ...(options.headers || {}),
            Authorization: `Bearer ${accessToken}`,
        },
    });

    if (!response.ok) {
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
    console.log('[Drive] Archivo creado:', dataFileId);
    return dataFileId;
}

async function loadUserData() {
    return withDriveAuth(async () => {
        if (!dataFileId) {
            await findOrCreateDataFile();
        }

        const raw = await driveFetch(`${DRIVE_API}/files/${dataFileId}?alt=media`);
        const data = typeof raw === 'string' ? JSON.parse(raw || '{}') : (raw || {});
        data.movies = data.movies || [];
        data.shows = data.shows || [];
        data.lists = data.lists || [];
        console.log('[Drive] Datos cargados');
        return data;
    });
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
                const response = await fetch(
                    `https://www.googleapis.com/upload/drive/v3/files/${dataFileId}?uploadType=multipart`,
                    {
                        method: 'PATCH',
                        keepalive: true,
                        headers: {
                            Authorization: `Bearer ${accessToken}`,
                            'Content-Type': `multipart/related; boundary=${boundary}`,
                        },
                        body: multipartBody,
                    },
                );
                if (!response.ok) {
                    throw new Error('Error guardando archivo en Drive');
                }
                console.log('[Drive] Datos guardados exitosamente');
                return true;
            }
        }

        const form = new FormData();
        form.append('metadata', new Blob([metadataJson], { type: 'application/json' }));
        form.append('file', new Blob([payloadJson], { type: 'application/json' }));

        const response = await fetch(
            `https://www.googleapis.com/upload/drive/v3/files/${dataFileId}?uploadType=multipart`,
            {
                method: 'PATCH',
                headers: { Authorization: `Bearer ${accessToken}` },
                body: form,
            },
        );

        if (!response.ok) {
            throw new Error('Error guardando archivo en Drive');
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
    signOut,
    isAuthenticated,
    loadUserData,
    saveUserData,
    getUserInfo,
    findOrCreateDataFile,
    resetDriveDataFileCache,
    resetDriveStateForTests,
};
