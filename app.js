/**
 * App - Lógica Principal de SeenIt
 * 
 * Este archivo maneja toda la lógica de la aplicación:
 * - Gestión de estado local
 * - Conexión de eventos de la interfaz
 * - Renderizado de contenido
 * - Sincronización con Google Drive
 */

import {
    VALID_START_TABS,
    VALID_INACTIVITY_DAYS,
    VALID_PREV_EP_RULES,
    VALID_NOTIFY_HOURS,
    VALID_GAMIF_THEMES,
    VALID_POSTER_STYLES,
    PROVIDER_COUNTRIES,
    VALID_PROVIDER_COUNTRIES,
    FEATURED_PROVIDERS,
    PROVIDER_OTHER,
    DEFAULT_PREFERENCES,
    nowIso,
    normalizeStatus,
    normalizeProviderName,
    normalizePreferences,
    normalizeDeletedIds,
    normalizeDeletedListIds,
    getSelectorItemKey,
    normalizeDeletedSelectorKeys,
    normalizeStoredMovie,
    normalizeStoredShow,
    normalizeStoredList,
    normalizeStoredSelectorItem,
    normalizeGamificationState,
    cloneGamificationState,
} from './src/core/normalizers.js';
import {
    libraryItemCount,
    parseModifiedMs,
    itemUpdatedMs,
    pickNewerByUpdatedAt,
    mergeMovieOrShow,
    mergeTombstoneLists,
    mergeDeletedIds,
    isItemTombstoned,
    isListTombstoned,
    isSelectorTombstoned,
    mergePreferencesLww,
    mergeGamificationState,
    mergeLibraries,
} from './src/core/merge.js';
import {
    getOfficialStatus,
    isEpisodeSkipped,
    isEpisodeWatched,
    getEpisodeWatchCount,
    isEpisodeConsumed,
    isEpisodeAired,
    getShowProgressInfo,
    needsProfileStatusReconcile,
} from './src/core/progress.js';
import {
    getChartSeasonsForShow as getChartSeasonsForShowCore,
    buildEpisodeChartDataset as buildEpisodeChartDatasetCore,
    buildMonotoneCurvePath,
    formatChartVotes,
} from './src/core/episode-chart.js';

// ============================================
// ESTADO GLOBAL
// ============================================

const AppState = {
    movies: [],
    shows: [],
    lists: [],
    selectorItems: [],
    currentTab: 'series',
    currentSubTab: 'pending-list',
    currentMoviesSubTab: 'pending-list',
    currentProfileTab: 'series',
    currentSettingsSubTab: 'general',
    currentFilter: 'all',
    profileSeriesFilter: 'all',
    profileMoviesFilter: 'all',
    profileSeriesSearch: '',
    profileMoviesSearch: '',
    profileSeriesPlatform: 'all',
    profileMoviesPlatform: 'all',
    profileSeriesSort: 'name',
    profileMoviesSort: 'name',
    profileExpanded: { series: false, movies: false, favoritesSeries: false, favoritesMovies: false },
    listSortMode: 'added',
    listSearch: '',
    listStatusFilter: 'all',
    detailCriticaEditing: false,
    moviesPendingSearch: '',
    moviesPendingSort: 'name',
    moviesPendingGenres: [],
    moviesPendingPlatforms: [],
    moviesPendingMaxRuntime: null,
    moviesPendingMySubsOnly: false,
    moviesPendingFiltersOpen: false,
    selectorFilter: 'all',
    selectorWinnerKey: null,
    selectorIsSpinning: false,
    selectorSuggestionsOpen: false,
    selectorSearchQuery: '',
    selectorSearchResults: [],
    selectorSearchLoading: false,
    lastSearchResults: [],
    exploreTrendingTab: 'tv',
    trendingCache: { tv: [], movie: [] },
    exploreFilters: { genre: '', subsOnly: false, year: '', minRating: '' },
    exploreFiltersOpen: false,
    exploreGenresCache: { tv: null, movie: null },
    selectedItem: null,
    selectedEpisode: null,
    selectedPerson: null,
    selectedListId: null,
    listCoverPickMode: false,
    isDriveConnected: false,
    isSyncing: false,
    syncDirty: false,
    pendingDriveSync: false,
    driveReady: false,
    driveLoadOk: false,
    driveUserId: null,
    deletedIds: { movie: [], tv: [] },
    deletedListIds: [],
    deletedSelectorKeys: [],
    expandedSeasons: {},
    revealedSpoilerEpisodeKeys: {},
    timelineHistoryVisible: { 'pending-list': 0, upcoming: 4 },
    timelineHistoryCache: {},
    timelinePendingCache: { continueWatching: [], staleWatching: [], builtAt: 0 },
    timelineUpcomingCache: { html: '', builtAt: 0, items: [] },
    upcomingSeriesCal: { weekOffset: 0, selectedDate: null },
    upcomingMoviesCal: { weekOffset: 0, selectedDate: null },
    activeTrailerKey: null,
    lastCompletedReopenAt: 0,
    preferences: null,
    gamification: null,
    achievementsFilter: 'all',
    achievementsCategory: 'all',
    achievementsExpanded: false,
    rewardsExpanded: false,
    ticketsExpanded: false,
    wrappedExpanded: false,
    ticketsGenreFilter: 'all',
    ticketsStatusFilter: 'all',
    collectibleModalState: null,
    episodeChartState: {
        showId: null,
        expanded: false,
        selectedSeason: 'all',
        inspectedId: null,
        loading: false,
        error: '',
        touchArmedId: null,
    },
};

/** Cache en memoria de episodios ordenados (sesión). */
const orderedEpisodesCache = new Map();
const orderedEpisodesInflight = new Map();
const TIMELINE_FETCH_CONCURRENCY = 8;
const UPCOMING_FETCH_CONCURRENCY = 12;
const TIMELINE_CACHE_FRESH_MS = 3 * 60 * 1000;
const SHOW_META_TTL_MS = 12 * 60 * 60 * 1000;
const COMPLETED_REOPEN_THROTTLE_MS = 20 * 60 * 1000;
const SAVE_LOCAL_DEBOUNCE_MS = 400;
const CONTINUE_BOOST_DAYS = 14;
const DRIVE_USER_STORAGE_KEY = 'seenit_drive_user';
const LEGACY_DATA_KEY = 'seenit_data';
const PENDING_SYNC_STORAGE_PREFIX = 'seenit_pending_drive_sync';
const INITIAL_URL_HASH = typeof window !== 'undefined' ? String(window.location.hash || '') : '';

let appInitialized = false;
let syncToDriveTimeout = null;
let syncFlushBound = false;
let saveLocalDataTimeout = null;
let saveLocalFlushBound = false;
let profileSearchDebounceTimer = null;
let moviesPendingSearchDebounceTimer = null;
let isApplyingHashRoute = false;
let activeToastActionCallback = null;
let activeWatchedEpisodeResolve = null;
const failedProviderFetchKeys = new Set();
const attemptedMovieFilterMetaIds = new Set();
const attemptedMovieReleaseSyncKeys = new Set();

AppState.preferences = normalizePreferences();

function getPreferences() {
    if (!AppState.preferences) {
        AppState.preferences = normalizePreferences();
    }
    return AppState.preferences;
}

function getValidStartTab() {
    const tab = getPreferences().startTab;
    return VALID_START_TABS.has(tab) ? tab : 'series';
}

function isSpoilerFreeEnabled() {
    return Boolean(getPreferences().spoilerFree);
}

function shouldMaskEpisodeSpoilers(show, episodeId) {
    if (!isSpoilerFreeEnabled() || !show || !episodeId) return false;
    return !isEpisodeConsumed(show, episodeId);
}

function shouldIncludeSpecials() {
    return Boolean(getPreferences().includeSpecials);
}

function areTrailersEnabled() {
    return getPreferences().showTrailers !== false;
}

function isUpcomingMiniCalendarEnabled() {
    return getPreferences().showUpcomingMiniCalendar !== false;
}

function isGamificationEnabled() {
    return getPreferences().gamificationEnabled !== false;
}

function areCelebrationEffectsEnabled() {
    return isGamificationEnabled() && getPreferences().celebrationEffects !== false;
}

function getInactivityDays() {
    const days = Number(getPreferences().inactivityDays);
    return VALID_INACTIVITY_DAYS.has(days) ? days : CONTINUE_BOOST_DAYS;
}

function getPreviousEpisodesRule() {
    const rule = getPreferences().previousEpisodesRule;
    return VALID_PREV_EP_RULES.has(rule) ? rule : 'ask';
}

function getPreferredProviderCountry() {
    return getPreferences().providerCountry || 'ES';
}

function getMySubscriptions() {
    return getPreferences().mySubscriptions || [];
}

function isSubscribedProvider(rawName) {
    const normalized = typeof normalizeProviderName === 'function'
        ? normalizeProviderName(rawName)
        : String(rawName || '').trim();
    if (!normalized) return false;
    return getMySubscriptions().some(sub => sub.toLowerCase() === normalized.toLowerCase());
}

// ============================================
// INICIALIZACIÓN
// ============================================

function setDriveGateVisible(visible, errorMessage = '') {
    const gate = document.getElementById('drive-gate');
    const app = document.getElementById('app');
    const err = document.getElementById('drive-gate-error');
    const originEl = document.getElementById('drive-gate-origin');
    if (!gate || !app) return;

    gate.classList.toggle('hidden', !visible);
    app.classList.toggle('hidden', visible);
    if (err) {
        err.textContent = errorMessage || '';
        err.classList.toggle('hidden', !errorMessage);
    }
    if (originEl) {
        originEl.textContent = `Origen: ${window.location.origin}`;
    }
}

function setDriveGateStatus(message = '') {
    const el = document.getElementById('drive-gate-status');
    if (!el) return;
    el.textContent = message || '';
    el.classList.toggle('hidden', !message);
}

function getConfigSetupError() {
    const missingGoogle = typeof hasGoogleConfig === 'function' ? !hasGoogleConfig() : true;
    const missingTmdb = typeof hasTmdbConfig === 'function' ? !hasTmdbConfig() : true;
    if (!missingGoogle && !missingTmdb) return '';
    const parts = [];
    if (missingTmdb) parts.push('TMDB');
    if (missingGoogle) parts.push('Google');
    return `Falta configuración (${parts.join(' + ')}). Configura las variables de entorno (TMDB_API_KEY / GOOGLE_CLIENT_ID) o config.js.`;
}

/**
 * Inicializa la aplicación (Drive-first)
 */
async function initApp() {
    if (appInitialized) {
        console.log('[App] initApp ya ejecutado, omitiendo');
        return;
    }
    appInitialized = true;

    console.log('[App] Inicializando aplicación...');
    const storedUser = getStoredDriveUser();
    if (storedUser?.id) {
        AppState.driveUserId = storedUser.id;
    }
    loadPendingDriveSync(AppState.driveUserId);
    loadLocalData();
    await loadLocalDataAsync(AppState.driveUserId);
    setupEventListeners();
    bindSyncFlushListeners();
    updateSyncStatusBanner();
    setDriveGateVisible(true);
    setDriveGateStatus('Preparando…');

    const configError = getConfigSetupError();
    if (configError) {
        setDriveGateStatus('');
        setDriveGateVisible(true, configError);
        const btn = document.getElementById('btn-drive-gate-connect');
        if (btn) btn.disabled = true;
        console.warn('[App]', configError);
        return;
    }

    try {
        await initDriveService();
        console.log('[App] Drive service inicializado');
        setDriveGateStatus('');

        if (isAuthenticated()) {
            setDriveGateStatus('Cargando tu biblioteca…');
            await enterAppAfterDrive();
        } else {
            updateDriveStatus(false);
            setDriveGateStatus('');
            setDriveGateVisible(true);
        }
    } catch (error) {
        console.warn('[App] No se pudo inicializar Drive service:', error);
        updateDriveStatus(false);
        setDriveGateStatus('');
        const msg = typeof formatDriveError === 'function'
            ? formatDriveError(error)
            : String(error?.message || error || '');
        if (msg.includes('CONFIG_MISSING')) {
            setDriveGateVisible(true, getConfigSetupError() || 'Falta config.js con las claves de Google.');
            const btn = document.getElementById('btn-drive-gate-connect');
            if (btn) btn.disabled = true;
        } else {
            // Dejar el botón activo para reintentar al hacer clic
            setDriveGateVisible(true, msg
                ? `No se pudo preparar Google (${msg}). Pulsa Conectar para reintentar.`
                : 'No se pudo preparar Google. Pulsa Conectar para reintentar.');
        }
    }

    console.log('[App] Aplicación inicializada');
}

async function resolveDriveUser() {
    try {
        const info = await getUserInfo();
        const id = info?.permissionId || info?.emailAddress || info?.email || null;
        if (!id) return getStoredDriveUser();
        const user = {
            id: String(id),
            email: info?.emailAddress || info?.email || '',
            name: info?.displayName || info?.name || '',
        };
        setStoredDriveUser(user);
        return user;
    } catch (error) {
        console.warn('[App] No se pudo obtener usuario de Drive:', error);
        return getStoredDriveUser();
    }
}

async function enterAppAfterDrive() {
    setDriveGateStatus('Cargando tu biblioteca…');
    AppState.driveLoadOk = false;

    const prevUserId = AppState.driveUserId;
    // Pintar cuanto antes desde local conocido; Drive va en paralelo con resolve usuario
    if (prevUserId) {
        loadLocalData(prevUserId);
        await loadLocalDataAsync(prevUserId);
    }

    const localSnapshot = snapshotLibrary();
    const [user, driveOutcome] = await Promise.all([
        resolveDriveUser().catch((error) => {
            console.warn('[App] No se pudo obtener usuario de Drive:', error);
            return getStoredDriveUser();
        }),
        loadUserData()
            .then((data) => ({ ok: true, data }))
            .catch((error) => ({ ok: false, error })),
    ]);

    const userId = user?.id || null;
    AppState.driveUserId = userId;

    if (userId !== prevUserId && typeof resetDriveDataFileCache === 'function') {
        resetDriveDataFileCache();
    }

    let snapshotForMerge = localSnapshot;
    if (userId !== prevUserId) {
        if (userId) {
            loadLocalData(userId);
            await loadLocalDataAsync(userId);
        } else {
            clearLibraryState();
        }
        snapshotForMerge = snapshotLibrary();
        // Cuenta distinta: reset de caché de fichero + recarga Drive
        try {
            const data = await loadUserData();
            driveOutcome.ok = true;
            driveOutcome.data = data;
            delete driveOutcome.error;
        } catch (error) {
            driveOutcome.ok = false;
            driveOutcome.error = error;
        }
    } else if (!prevUserId && userId) {
        loadLocalData(userId);
        await loadLocalDataAsync(userId);
        snapshotForMerge = snapshotLibrary();
    }

    try {
        if (!driveOutcome.ok) throw driveOutcome.error || new Error('Drive load failed');
        const wasPendingBeforeBoot = Boolean(AppState.pendingDriveSync);
        const result = reconcileWithDriveData(driveOutcome.data, snapshotForMerge);
        flushSaveLocalData();
        saveLocalDataImmediate();
        AppState.driveLoadOk = true;
        updateDriveStatus(true);
        AppState.driveReady = true;
        if (result === 'local-upload' || result === 'merged' || wasPendingBeforeBoot) {
            await syncToDriveNow({ skipGateOnAuthError: true });
        } else {
            setPendingDriveSync(false, userId);
        }
        if (result === 'local-upload') {
            showToast('Biblioteca local subida a Drive', 'success');
        } else if (result === 'merged') {
            showToast('Biblioteca fusionada con Drive', 'info');
        }
        setDriveGateStatus('');
        setDriveGateVisible(false);
    } catch (error) {
        console.warn('[App] Error cargando Drive al entrar:', error);
        applyLibrary(snapshotForMerge);
        saveLocalDataImmediate();
        AppState.driveLoadOk = false;
        AppState.driveReady = true;
        updateDriveStatus(false);
        setDriveGateStatus('');
        setDriveGateVisible(false);
        updateSyncStatusBanner();
        showToast('No se pudo leer Drive; cambios guardados localmente hasta reconectar', 'info');
    }

    await openInitialRouteAfterBoot();
    applyGamificationAppearance();
    scheduleSyncMobileChromeHeights();
    initPwaNotificationLifecycle();
    handlePendingNotificationOpenFromUrl();
    const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 800));
    idle(() => {
        prefetchTimelineSeasons()
            .then(() => scheduleNotifSyncToSw({ checkNow: true }))
            .catch(() => {});
        scheduleCollectibleMetaHydration();
    });
}

function continueWithoutDrive() {
    setDriveGateStatus('Iniciando en modo local…');
    setDriveGateVisible(false);
    loadLocalData();
    updateSyncStatusBanner();
    void openInitialRouteAfterBoot();
    applyGamificationAppearance();
    scheduleSyncMobileChromeHeights();
    initPwaNotificationLifecycle();
    handlePendingNotificationOpenFromUrl();
    setTimeout(() => {
        void syncNotificationsScheduleToSw({ checkNow: true });
    }, 900);
    showToast('Modo local activado (sin sincronización en nube)', 'info');
}

async function connectDriveFromGate() {
    const btn = document.getElementById('btn-drive-gate-connect');
    const newTabLink = document.getElementById('drive-gate-newtab');
    if (btn) btn.disabled = true;
    if (newTabLink) newTabLink.classList.add('hidden');
    setDriveGateVisible(true, '');
    setDriveGateStatus('Abriendo Google… Si no ves una ventana, permite popups para este sitio.');

    const configError = getConfigSetupError();
    if (configError) {
        setDriveGateStatus('');
        setDriveGateVisible(true, configError);
        if (btn) btn.disabled = false;
        return;
    }

    try {
        if (typeof hasGoogleConfig === 'function' && !hasGoogleConfig()) {
            throw new Error('CONFIG_MISSING');
        }
        // Si GIS ya está listo, llamar authenticate() sin await previo para mantener
        // el gesto de usuario (user activation) y evitar bloqueo de popups en iframe.
        if (typeof isDriveServiceReady === 'function' && isDriveServiceReady()) {
            await authenticate();
        } else {
            try {
                await initDriveService();
            } catch (initError) {
                console.warn('[App] Error initDriveService:', initError);
                const initMsg = typeof formatDriveError === 'function'
                    ? formatDriveError(initError)
                    : String(initError?.message || initError || '');
                if (initMsg.includes('CONFIG_MISSING')) {
                    throw initError;
                }
                throw new Error(initMsg
                    ? `No se pudo inicializar Google: ${initMsg}`
                    : 'No se pudo inicializar Google. Revisa la conexión e inténtalo de nuevo.');
            }
            await authenticate();
        }
        setDriveGateStatus('Conectado. Cargando tu biblioteca…');
        await enterAppAfterDrive();
        showToast('Conectado a Google Drive', 'success');
    } catch (error) {
        console.error('[App] Error conectando Drive desde gate:', error);
        updateDriveStatus(false);
        setDriveGateStatus('');
        const msg = typeof formatDriveError === 'function'
            ? formatDriveError(error)
            : String(error?.error || error?.message || error || '');
        const inIframe = (() => {
            try { return window.self !== window.top; } catch (_) { return true; }
        })();
        if (msg.includes('CONFIG_MISSING') || msg.includes('CONFIG_TMDB')) {
            setDriveGateVisible(true, getConfigSetupError() || 'Falta configuración de claves.');
        } else if (msg.includes('origin_mismatch')) {
            setDriveGateVisible(true, `Origen no autorizado en Google Cloud: ${window.location.origin}. Añádelo en Credenciales → Orígenes JavaScript autorizados.`);
        } else if (msg.includes('popup_closed') || msg.includes('access_denied')) {
            setDriveGateVisible(true, 'Cerraste la ventana de Google o denegaste el acceso. Pulsa de nuevo para intentarlo.');
        } else if (msg.includes('popup_failed') || msg.includes('popup_timeout') || msg.toLowerCase().includes('popup')) {
            if (inIframe && newTabLink) {
                newTabLink.href = window.location.href;
                newTabLink.classList.remove('hidden');
            }
            setDriveGateVisible(true, inIframe
                ? 'El navegador o el visor embebido bloqueó el popup de Google. Permite popups o abre la app en una pestaña nueva.'
                : 'El navegador bloqueó el popup. Permite ventanas emergentes para este sitio e inténtalo otra vez.');
        } else {
            if (inIframe && newTabLink) {
                newTabLink.href = window.location.href;
                newTabLink.classList.remove('hidden');
            }
            setDriveGateVisible(true, msg.startsWith('No se pudo inicializar')
                ? msg
                : (msg ? `No se pudo conectar: ${msg}` : 'No se pudo conectar. Revisa la ventana de Google o inténtalo de nuevo.'));
        }
    } finally {
        if (btn) btn.disabled = false;
    }
}

function touchUpdatedAt(item) {
    if (!item || typeof item !== 'object') return item;
    item.updatedAt = nowIso();
    return item;
}

function getStoredDriveUser() {
    try {
        const raw = localStorage.getItem(DRIVE_USER_STORAGE_KEY);
        if (!raw) return null;
        const data = JSON.parse(raw);
        if (!data?.id) return null;
        return { id: String(data.id), email: data.email || '', name: data.name || '' };
    } catch (_) {
        return null;
    }
}

function setStoredDriveUser(user) {
    if (!user?.id) {
        localStorage.removeItem(DRIVE_USER_STORAGE_KEY);
        AppState.driveUserId = null;
        return;
    }
    const payload = {
        id: String(user.id),
        email: user.email || '',
        name: user.name || '',
    };
    localStorage.setItem(DRIVE_USER_STORAGE_KEY, JSON.stringify(payload));
    AppState.driveUserId = payload.id;
}

function getDataStorageKey(userId = AppState.driveUserId) {
    if (userId) return `seenit_data__${userId}`;
    return LEGACY_DATA_KEY;
}

function migrateLegacyDataIfNeeded(userId) {
    if (!userId) return;
    const userKey = getDataStorageKey(userId);
    if (localStorage.getItem(userKey)) return;
    const legacy = localStorage.getItem(LEGACY_DATA_KEY);
    if (!legacy) return;
    try {
        localStorage.setItem(userKey, legacy);
        console.log('[App] Migrados datos legacy a', userKey);
    } catch (error) {
        console.warn('[App] No se pudo migrar seenit_data legacy:', error);
    }
}

function recordItemTombstone(tipo, id_tmdb) {
    const bucket = tipo === 'movie' ? 'movie' : 'tv';
    const id = Number(id_tmdb);
    if (!Number.isFinite(id) || id <= 0) return;
    const list = AppState.deletedIds[bucket] || [];
    const existing = list.find(e => e.id === id);
    if (existing) {
        existing.deletedAt = nowIso();
    } else {
        list.push({ id, deletedAt: nowIso() });
    }
    AppState.deletedIds[bucket] = list;
}

function clearItemTombstone(tipo, id_tmdb) {
    const bucket = tipo === 'movie' ? 'movie' : 'tv';
    const id = Number(id_tmdb);
    AppState.deletedIds[bucket] = (AppState.deletedIds[bucket] || []).filter(e => e.id !== id);
}

function recordListTombstone(listId) {
    const id = String(listId || '');
    if (!id) return;
    const existing = AppState.deletedListIds.find(e => e.id === id);
    if (existing) {
        existing.deletedAt = nowIso();
    } else {
        AppState.deletedListIds.push({ id, deletedAt: nowIso() });
    }
}

function clearListTombstone(listId) {
    const id = String(listId || '');
    AppState.deletedListIds = AppState.deletedListIds.filter(e => e.id !== id);
}

function recordSelectorTombstone(tipo, id_tmdb) {
    const id = Number(id_tmdb);
    if (!Number.isFinite(id) || id <= 0) return;
    const key = getSelectorItemKey(tipo, id);
    const list = AppState.deletedSelectorKeys || [];
    const existing = list.find(e => e.key === key);
    if (existing) {
        existing.deletedAt = nowIso();
    } else {
        list.push({ key, deletedAt: nowIso() });
    }
    AppState.deletedSelectorKeys = list;
}

function clearSelectorTombstone(tipo, id_tmdb) {
    const key = getSelectorItemKey(tipo, id_tmdb);
    AppState.deletedSelectorKeys = (AppState.deletedSelectorKeys || []).filter(e => e.key !== key);
}

function clearLibraryState() {
    AppState.movies = [];
    AppState.shows = [];
    AppState.lists = [];
    AppState.selectorItems = [];
    AppState.deletedIds = { movie: [], tv: [] };
    AppState.deletedListIds = [];
    AppState.deletedSelectorKeys = [];
    AppState.preferences = normalizePreferences();
    AppState.gamification = normalizeGamificationState();
    AppState.achievementsFilter = 'all';
    AppState.ticketsExpanded = false;
    AppState.ticketsGenreFilter = 'all';
    AppState.ticketsStatusFilter = 'all';
    AppState.collectibleModalState = null;
    AppState.moviesPendingMySubsOnly = false;
    AppState.revealedSpoilerEpisodeKeys = {};
    AppState.selectedItem = null;
    AppState.selectedListId = null;
    AppState.selectorWinnerKey = null;
    resetEpisodeChartState();
    invalidateTimelineCaches();
    applyGamificationAppearance();
}

const LOCAL_IDB_NAME = 'seenit_local_db';
const LOCAL_IDB_STORE = 'kv';
let localIdbPromise = null;

function openLocalIdb() {
    if (localIdbPromise) return localIdbPromise;
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    localIdbPromise = new Promise((resolve) => {
        try {
            const req = indexedDB.open(LOCAL_IDB_NAME, 1);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains(LOCAL_IDB_STORE)) {
                    db.createObjectStore(LOCAL_IDB_STORE);
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(null);
        } catch (_) {
            resolve(null);
        }
    });
    return localIdbPromise;
}

async function idbGet(key) {
    const db = await openLocalIdb();
    if (!db) return null;
    return new Promise((resolve) => {
        try {
            const tx = db.transaction(LOCAL_IDB_STORE, 'readonly');
            const req = tx.objectStore(LOCAL_IDB_STORE).get(key);
            req.onsuccess = () => resolve(req.result ?? null);
            req.onerror = () => resolve(null);
        } catch (_) {
            resolve(null);
        }
    });
}

function idbSet(key, value) {
    return openLocalIdb().then((db) => {
        if (!db) return false;
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(LOCAL_IDB_STORE, 'readwrite');
                tx.objectStore(LOCAL_IDB_STORE).put(value, key);
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => resolve(false);
            } catch (_) {
                resolve(false);
            }
        });
    });
}

function applyParsedLocalData(data) {
    AppState.movies = (data.movies || []).map(normalizeStoredMovie);
    AppState.shows = (data.shows || []).map(normalizeStoredShow);
    AppState.lists = (data.lists || []).map(normalizeStoredList);
    AppState.selectorItems = (data.selectorItems || []).map(normalizeStoredSelectorItem).filter(Boolean);
    AppState.deletedIds = normalizeDeletedIds(data.deletedIds);
    AppState.deletedListIds = normalizeDeletedListIds(data.deletedListIds);
    AppState.deletedSelectorKeys = normalizeDeletedSelectorKeys(data.deletedSelectorKeys);
    AppState.preferences = normalizePreferences(data.preferences);
    AppState.gamification = normalizeGamificationState(data.gamification);
    evaluateGamification({ silent: true, skipSave: true });
    applyGamificationAppearance();
}

/**
 * Carga datos desde localStorage (clave por cuenta Google si hay userId)
 */
function loadLocalData(userId = AppState.driveUserId) {
    try {
        if (userId) migrateLegacyDataIfNeeded(userId);
        const key = getDataStorageKey(userId);
        const savedData = localStorage.getItem(key);
        if (savedData) {
            applyParsedLocalData(JSON.parse(savedData));
            console.log('[App] Datos locales cargados', key);
        } else {
            clearLibraryState();
            console.log('[App] Sin datos locales para', key);
        }
    } catch (error) {
        console.error('[App] Error cargando datos locales:', error);
    }
}

async function loadLocalDataAsync(userId = AppState.driveUserId) {
    try {
        const key = getDataStorageKey(userId);
        const idbData = await idbGet(key);
        if (!idbData || typeof idbData !== 'object') return;
        const lsLastModified = parseModifiedMs(getStoredLastModified(userId));
        const idbLastModified = parseModifiedMs(idbData.lastModified);
        if (!localStorage.getItem(key) || idbLastModified >= lsLastModified) {
            applyParsedLocalData(idbData);
            console.log('[App] Datos locales restaurados desde IndexedDB', key);
        }
    } catch (error) {
        console.warn('[App] Error cargando datos desde IndexedDB:', error);
    }
}

function evictNonEssentialLocalStorage(currentKey) {
    try { localStorage.removeItem('seenit_tmdb_seasons_v1'); } catch (_) { /* ignore */ }
    try { localStorage.removeItem('seenit_data_backup'); } catch (_) { /* ignore */ }
    if (AppState.driveUserId && currentKey !== LEGACY_DATA_KEY) {
        try { localStorage.removeItem(LEGACY_DATA_KEY); } catch (_) { /* ignore */ }
    }
}

/**
 * Guarda datos localmente (IndexedDB sin límite de 5MB + localStorage cuando cabe).
 */
function saveLocalDataImmediate() {
    const key = getDataStorageKey();
    const data = {
        movies: AppState.movies,
        shows: AppState.shows,
        lists: AppState.lists,
        selectorItems: AppState.selectorItems,
        deletedIds: AppState.deletedIds,
        deletedListIds: AppState.deletedListIds,
        deletedSelectorKeys: AppState.deletedSelectorKeys,
        preferences: getPreferences(),
        gamification: getGamificationState(),
        lastModified: nowIso(),
    };

    // Persistir siempre en IndexedDB para bibliotecas grandes (>5MB)
    idbSet(key, data);

    const serialized = JSON.stringify(data);
    try {
        localStorage.setItem(key, serialized);
    } catch (error) {
        evictNonEssentialLocalStorage(key);
        try {
            localStorage.setItem(key, serialized);
        } catch (retryError) {
            // Si excede la cuota de 5MB de localStorage, eliminar copia vieja de localStorage
            // para que loadLocalDataAsync lea la versión más reciente desde IndexedDB.
            try { localStorage.removeItem(key); } catch (_) { /* ignore */ }
            console.warn('[App] Biblioteca demasiado grande para localStorage; guardada en IndexedDB:', retryError?.name || retryError);
        }
    }

    if (typeof scheduleNotifSyncToSw === 'function') {
        scheduleNotifSyncToSw();
    }
}

function flushSaveLocalData() {
    if (!saveLocalDataTimeout) return;
    clearTimeout(saveLocalDataTimeout);
    saveLocalDataTimeout = null;
    saveLocalDataImmediate();
}

function bindSaveLocalFlushListeners() {
    if (saveLocalFlushBound) return;
    saveLocalFlushBound = true;
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') flushSaveLocalData();
    });
    window.addEventListener('pagehide', flushSaveLocalData);
}

function saveLocalData() {
    bindSaveLocalFlushListeners();
    clearTimeout(saveLocalDataTimeout);
    saveLocalDataTimeout = setTimeout(() => {
        saveLocalDataTimeout = null;
        saveLocalDataImmediate();
    }, SAVE_LOCAL_DEBOUNCE_MS);
}

function getStoredLastModified(userId = AppState.driveUserId) {
    try {
        const raw = localStorage.getItem(getDataStorageKey(userId));
        if (!raw) return null;
        const data = JSON.parse(raw);
        return data?.lastModified || null;
    } catch (_) {
        return null;
    }
}

function snapshotLibrary() {
    const prefs = getPreferences();
    const gamif = getGamificationState();
    return {
        movies: AppState.movies.map(m => ({ ...m })),
        shows: AppState.shows.map(s => ({ ...s })),
        lists: AppState.lists.map(l => ({
            ...l,
            itemIds: [...(l.itemIds || [])],
        })),
        selectorItems: (AppState.selectorItems || []).map(s => ({ ...s, generos: [...(s.generos || [])] })),
        deletedIds: {
            movie: (AppState.deletedIds.movie || []).map(e => ({ ...e })),
            tv: (AppState.deletedIds.tv || []).map(e => ({ ...e })),
        },
        deletedListIds: (AppState.deletedListIds || []).map(e => ({ ...e })),
        deletedSelectorKeys: (AppState.deletedSelectorKeys || []).map(e => ({ ...e })),
        preferences: { ...prefs, mySubscriptions: [...(prefs.mySubscriptions || [])] },
        gamification: cloneGamificationState(gamif),
        lastModified: getStoredLastModified() || nowIso(),
    };
}

function backupLibraryBeforeMerge(localSnapshot) {
    const payload = {
        movies: localSnapshot?.movies || [],
        shows: localSnapshot?.shows || [],
        lists: localSnapshot?.lists || [],
        selectorItems: localSnapshot?.selectorItems || [],
        deletedIds: localSnapshot?.deletedIds || { movie: [], tv: [] },
        deletedListIds: localSnapshot?.deletedListIds || [],
        deletedSelectorKeys: localSnapshot?.deletedSelectorKeys || [],
        gamification: localSnapshot?.gamification || normalizeGamificationState(),
        lastModified: localSnapshot?.lastModified || getStoredLastModified() || null,
        backedUpAt: nowIso(),
    };
    idbSet('seenit_data_backup', payload);
    try {
        localStorage.removeItem('seenit_data_backup');
    } catch (_) { /* ignore */ }
}

function applyLibrary(lib) {
    AppState.movies = (lib.movies || []).map(normalizeStoredMovie);
    AppState.shows = (lib.shows || []).map(normalizeStoredShow);
    AppState.lists = (lib.lists || []).map(normalizeStoredList);
    AppState.selectorItems = (lib.selectorItems || []).map(normalizeStoredSelectorItem).filter(Boolean);
    AppState.deletedIds = normalizeDeletedIds(lib.deletedIds);
    AppState.deletedListIds = normalizeDeletedListIds(lib.deletedListIds);
    AppState.deletedSelectorKeys = normalizeDeletedSelectorKeys(lib.deletedSelectorKeys);
    AppState.preferences = normalizePreferences(lib.preferences);
    AppState.gamification = normalizeGamificationState(lib.gamification);
    evaluateGamification({ silent: true, skipSave: true });
    applyGamificationAppearance();
}

/**
 * Integra datos de Drive con lo local (backup + LWW + tombstones).
 * @returns {'remote'|'local-upload'|'merged'|'unchanged'}
 */
function reconcileWithDriveData(remoteData, localSnapshot) {
    backupLibraryBeforeMerge(localSnapshot);

    const remoteLib = {
        movies: (remoteData?.movies || []).map(normalizeStoredMovie),
        shows: (remoteData?.shows || []).map(normalizeStoredShow),
        lists: (remoteData?.lists || []).map(normalizeStoredList),
        selectorItems: (remoteData?.selectorItems || []).map(normalizeStoredSelectorItem).filter(Boolean),
        deletedIds: normalizeDeletedIds(remoteData?.deletedIds),
        deletedListIds: normalizeDeletedListIds(remoteData?.deletedListIds),
        deletedSelectorKeys: normalizeDeletedSelectorKeys(remoteData?.deletedSelectorKeys),
        preferences: normalizePreferences(remoteData?.preferences),
        gamification: normalizeGamificationState(remoteData?.gamification),
        lastModified: remoteData?.lastModified || null,
    };
    const remoteCount = libraryItemCount(remoteLib);
    const localCount = libraryItemCount(localSnapshot);
    const remoteMs = parseModifiedMs(remoteLib.lastModified);
    const localMs = parseModifiedMs(localSnapshot?.lastModified);

    if (remoteCount === 0 && localCount > 0) {
        applyLibrary({
            ...localSnapshot,
            preferences: mergePreferencesLww(localSnapshot?.preferences, remoteLib.preferences),
        });
        return 'local-upload';
    }

    if (remoteCount > 0 && localCount > 0) {
        applyLibrary(mergeLibraries(localSnapshot, remoteLib));
        return 'merged';
    }

    if (remoteCount > 0) {
        applyLibrary({
            ...remoteLib,
            preferences: mergePreferencesLww(localSnapshot?.preferences, remoteLib.preferences),
        });
        return 'remote';
    }

    if (remoteCount === 0 && localCount === 0) {
        const mergedPrefs = mergePreferencesLww(localSnapshot?.preferences, remoteLib.preferences);
        AppState.preferences = mergedPrefs;
        const localPrefsMs = parseModifiedMs(localSnapshot?.preferences?.updatedAt);
        const remotePrefsMs = parseModifiedMs(remoteLib.preferences?.updatedAt);
        if (localPrefsMs > remotePrefsMs) return 'local-upload';
        if (remoteMs > localMs && remoteMs > 0) {
            applyLibrary({ ...remoteLib, preferences: mergedPrefs });
            return 'remote';
        }
        return remotePrefsMs > localPrefsMs ? 'remote' : 'unchanged';
    }

    return 'unchanged';
}

// ============================================
// GESTIÓN DE ESTADO
// ============================================

/**
 * Añade una película a la lista
 * @param {Object} movie - Datos de la película
 */
async function addMovie(movie) {
    const exists = AppState.movies.find(m => m.id_tmdb === movie.id_tmdb);
    if (exists) {
        showToast('Esta película ya está en tu lista', 'info');
        return;
    }

    try {
        const details = await getMovieDetails(movie.id_tmdb);
        details.estado = 'pending';
        const normalized = touchUpdatedAt(normalizeStoredMovie(details));
        clearItemTombstone('movie', normalized.id_tmdb);
        AppState.movies.push(normalized);
        saveLocalData();
        evaluateGamification();
        syncToDrive();
        renderCurrentView();
        showToast('Película añadida', 'success');
    } catch (error) {
        console.error('[App] Error añadiendo película:', error);
        showToast('Error al añadir película', 'error');
    }
}

/**
 * Añade una serie a la lista
 * @param {Object} show - Datos de la serie
 */
async function addShow(show) {
    const exists = AppState.shows.find(s => s.id_tmdb === show.id_tmdb);
    if (exists) {
        showToast('Esta serie ya está en tu lista', 'info');
        return;
    }

    try {
        const details = await getTVDetails(show.id_tmdb);
        details.estado = 'pending';
        const normalized = touchUpdatedAt(normalizeStoredShow(details));
        clearItemTombstone('tv', normalized.id_tmdb);
        AppState.shows.push(normalized);
        invalidateTimelineCaches();
        saveLocalData();
        evaluateGamification();
        syncToDrive();
        renderCurrentView();
        showToast('Serie añadida (Pendiente)', 'success');
    } catch (error) {
        console.error('[App] Error añadiendo serie:', error);
        showToast('Error al añadir serie', 'error');
    }
}

/**
 * Elimina una película de la lista
 * @param {number} id_tmdb - ID de TMDB
 */
function removeMovie(id_tmdb) {
    AppState.movies = AppState.movies.filter(m => m.id_tmdb !== id_tmdb);
    recordItemTombstone('movie', id_tmdb);
    removeItemFromAllLists('movie', id_tmdb);
    saveLocalData();
    evaluateGamification({ silent: true });
    syncToDrive();
    renderCurrentView();
    showToast('Película eliminada', 'success');
}

/**
 * Elimina una serie de la lista
 * @param {number} id_tmdb - ID de TMDB
 */
function removeShow(id_tmdb) {
    AppState.shows = AppState.shows.filter(s => s.id_tmdb !== id_tmdb);
    recordItemTombstone('tv', id_tmdb);
    removeItemFromAllLists('tv', id_tmdb);
    invalidateTimelineCaches();
    saveLocalData();
    syncToDrive();
    renderCurrentView();
    showToast('Serie eliminada', 'success');
}

/**
 * Actualiza la puntuación de un item
 * @param {string} type - 'movie' o 'tv'
 * @param {number} id_tmdb - ID de TMDB
 * @param {number} rating - Puntuación (0-10)
 */
function updateRating(type, id_tmdb, rating) {
    const value = Math.max(0, Math.min(10, Number(rating) || 0));
    if (type === 'movie') {
        const movie = AppState.movies.find(m => m.id_tmdb === id_tmdb);
        if (movie) {
            movie.puntuacion = value;
            touchUpdatedAt(movie);
        }
    } else if (type === 'tv') {
        const show = AppState.shows.find(s => s.id_tmdb === id_tmdb);
        if (show) {
            show.puntuacion = value;
            touchUpdatedAt(show);
        }
    }
    saveLocalData();
    if (value > 0) {
        recordGamificationRating(value);
        evaluateGamification();
    }
    // Persistencia inmediata en Drive (sin debounce) para no perder notas
    if (typeof isAuthenticated === 'function' && isAuthenticated()) {
        syncToDriveNow().catch((error) => {
            console.warn('[App] No se pudo sincronizar puntuación:', error);
            syncToDrive();
        });
    }
}

/**
 * Actualiza el estado de un item
 * @param {string} type - 'movie' o 'tv'
 * @param {number} id_tmdb - ID de TMDB
 * @param {string} status - Estado (pendiente, viendo, completado, etc.)
 */
async function updateStatus(type, id_tmdb, status) {
    const normalizedStatus = normalizeStatus(status);

    if (type === 'movie') {
        const movie = AppState.movies.find(m => m.id_tmdb === id_tmdb);
        if (movie) {
            movie.estado = normalizedStatus;
            if (normalizedStatus === 'completed') {
                const ts = movie.fecha_visto || nowIso();
                movie.fecha_visto = ts;
                const hist = Array.isArray(movie.watchHistory) ? [...movie.watchHistory] : [];
                if (!hist.includes(ts)) hist.push(ts);
                movie.watchHistory = [...new Set(hist)].sort((a, b) => a.localeCompare(b));
                movie.rewatchCount = Math.max(Number(movie.rewatchCount) || 0, Math.max(0, movie.watchHistory.length - 1));
            } else {
                movie.fecha_visto = null;
            }
            touchUpdatedAt(movie);
        }
    } else if (type === 'tv') {
        const show = AppState.shows.find(s => s.id_tmdb === id_tmdb);
        if (show) {
            show.estado = normalizedStatus;

            if (normalizedStatus === 'completed') {
                const episodes = await getOrderedEpisodes(show, { includeSpecials: shouldIncludeSpecials() });
                const airedEpisodeIds = episodes.filter(isEpisodeAired).map(ep => ep.id);
                const prevWatched = new Set(show.capitulos_vistos || []);
                const newlyWatchedIds = airedEpisodeIds.filter(id => !prevWatched.has(id));
                show.capitulos_vistos = [...new Set([...(show.capitulos_vistos || []), ...airedEpisodeIds])];
                ensureSkippedList(show);
                airedEpisodeIds.forEach(epId => clearEpisodeSkipped(show, epId));
                if (newlyWatchedIds.length) {
                    recordEpisodesWatched(show, newlyWatchedIds);
                }
                show.episodios_emitidos = airedEpisodeIds.length;
                show.episodios_vistos_count = airedEpisodeIds.length;
                show.episodios_consumidos_count = airedEpisodeIds.length;
            }
            touchUpdatedAt(show);
        }
    }

    if (normalizedStatus === 'completed') {
        recordGamificationCompletion(type, id_tmdb);
    }
    if (type === 'tv') {
        invalidateTimelineCaches();
    }
    saveLocalData();
    evaluateGamification();
    syncToDrive();
    renderFollowing();
}

/**
 * Marca un episodio como visto
 * @param {number} id_tmdb - ID de TMDB de la serie
 * @param {string} episode - Formato "S01E01"
 */
function compareEpisodeOrder(a, b) {
    if (a.seasonNumber !== b.seasonNumber) return a.seasonNumber - b.seasonNumber;
    return a.episodeNumber - b.episodeNumber;
}

function ensureSkippedList(show) {
    if (!Array.isArray(show.capitulos_saltados)) show.capitulos_saltados = [];
    return show.capitulos_saltados;
}

function clearEpisodeSkipped(show, episodeId) {
    const list = ensureSkippedList(show);
    const idx = list.indexOf(episodeId);
    if (idx > -1) list.splice(idx, 1);
}

function markEpisodeSkipped(show, episodeId) {
    if (!show || !episodeId) return;
    if (!Array.isArray(show.capitulos_vistos)) show.capitulos_vistos = [];
    const wIdx = show.capitulos_vistos.indexOf(episodeId);
    if (wIdx > -1) {
        show.capitulos_vistos.splice(wIdx, 1);
        clearEpisodeWatchedRecord(show, episodeId);
    }
    const list = ensureSkippedList(show);
    if (!list.includes(episodeId)) list.push(episodeId);
}

function clearEpisodeFromSkippedWhenWatched(show, episodeId) {
    clearEpisodeSkipped(show, episodeId);
}

function getEpisodeCheckCellHtml(watchCount, defaultIcon = UI_ICONS.check) {
    if (Number(watchCount) >= 2) {
        return `<span class="tvst-check-count">x${Math.floor(Number(watchCount))}</span>`;
    }
    return defaultIcon;
}

function resolveWatchedEpisodeModal(choice = 'cancel') {
    const modal = document.getElementById('episode-rewatch-modal');
    if (modal) modal.classList.add('hidden');
    const resolver = activeWatchedEpisodeResolve;
    activeWatchedEpisodeResolve = null;
    if (typeof resolver === 'function') {
        resolver(choice || 'cancel');
    }
}

function showWatchedEpisodeActionModal(show, episode) {
    const modal = document.getElementById('episode-rewatch-modal');
    const titleEl = document.getElementById('episode-rewatch-title');
    const msgEl = document.getElementById('episode-rewatch-message');
    const repeatBtn = document.getElementById('episode-rewatch-repeat-btn');
    const unwatchBtn = document.getElementById('episode-rewatch-unwatch-btn');
    const cancelBtn = document.getElementById('episode-rewatch-cancel-btn');

    const epId = typeof episode === 'string' ? episode : (episode?.id || '');
    const currentCount = Math.max(1, getEpisodeWatchCount(show, epId));
    const nextCount = currentCount + 1;
    const epCode = episode && typeof episode === 'object' && episode.seasonNumber != null
        ? formatEpisodeLabel(episode.seasonNumber, episode.episodeNumber)
        : epId;
    const hideSpoiler = shouldMaskEpisodeSpoilers(show, epId);
    const epName = !hideSpoiler && episode && typeof episode === 'object' && episode.name
        ? episode.name
        : '';

    if (!modal || !titleEl || !msgEl || !repeatBtn || !unwatchBtn || !cancelBtn) {
        return Promise.resolve('unwatch');
    }

    if (activeWatchedEpisodeResolve) {
        resolveWatchedEpisodeModal('cancel');
    }

    titleEl.textContent = epName ? `${epCode} · ${epName}` : (epCode || 'Episodio ya visto');
    msgEl.textContent = currentCount >= 2
        ? `Este episodio está marcado como visto x${currentCount}. ¿Quieres sumar otro visionado o desmarcarlo?`
        : 'Este episodio ya está marcado como visto. ¿Quieres desmarcarlo o marcarlo como visionado repetido?';
    repeatBtn.textContent = `Visionado repetido (x${nextCount})`;

    return new Promise((resolve) => {
        activeWatchedEpisodeResolve = resolve;
        modal.onkeydown = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                resolveWatchedEpisodeModal('cancel');
            }
        };
        modal.classList.remove('hidden');
        requestAnimationFrame(() => repeatBtn.focus());
    });
}

function captureShowUndoSnapshot(show) {
    return {
        showId: Number(show.id_tmdb),
        estado: show.estado,
        capitulos_vistos: [...(show.capitulos_vistos || [])],
        capitulos_saltados: [...(show.capitulos_saltados || [])],
        capitulos_vistos_fecha: { ...(show.capitulos_vistos_fecha || {}) },
        capitulos_visionados: { ...(show.capitulos_visionados || {}) },
        episodios_emitidos: show.episodios_emitidos,
        episodios_vistos_count: show.episodios_vistos_count,
        episodios_consumidos_count: show.episodios_consumidos_count,
        continueBoostAt: show.continueBoostAt || '',
        updatedAt: show.updatedAt || '',
        pendingHistoryVisible: AppState.timelineHistoryVisible['pending-list'] || 0,
    };
}

async function restoreShowFromUndoSnapshot(snapshot) {
    if (!snapshot) return;
    const show = AppState.shows.find(s => Number(s.id_tmdb) === Number(snapshot.showId));
    if (!show) return;

    show.estado = snapshot.estado;
    show.capitulos_vistos = [...snapshot.capitulos_vistos];
    show.capitulos_saltados = [...snapshot.capitulos_saltados];
    show.capitulos_vistos_fecha = { ...snapshot.capitulos_vistos_fecha };
    show.capitulos_visionados = { ...(snapshot.capitulos_visionados || {}) };
    show.episodios_emitidos = snapshot.episodios_emitidos;
    show.episodios_vistos_count = snapshot.episodios_vistos_count;
    show.episodios_consumidos_count = snapshot.episodios_consumidos_count;
    show.continueBoostAt = snapshot.continueBoostAt;
    touchUpdatedAt(show);

    if (AppState.currentTab === 'series' && AppState.currentSubTab === 'pending-list') {
        AppState.timelineHistoryVisible['pending-list'] = snapshot.pendingHistoryVisible;
    }

    invalidateTimelineCaches();
    saveLocalData();
    evaluateGamification({ silent: true });
    syncToDrive();

    if (AppState.selectedItem?.tipo === 'tv' && Number(AppState.selectedItem.id_tmdb) === Number(show.id_tmdb)) {
        AppState.selectedItem = { ...show, tipo: 'tv' };
        await renderEpisodes(AppState.selectedItem);
        renderDetailInfo(AppState.selectedItem);
        updateDetailHero(AppState.selectedItem);
        refreshEpisodeRatingsChartSection();
    }
    if (AppState.selectedEpisode?.showId === Number(show.id_tmdb)) {
        paintEpisodeModal();
    }
    await refreshPendingAfterLocalChange();
    showToast('Cambio deshecho', 'info');
}

function shouldAskToMarkPreviousEpisodes(show, episodes, episodeId) {
    const targetEpisode = episodes.find(ep => ep.id === episodeId);
    if (!targetEpisode || !isEpisodeAired(targetEpisode)) return false;
    const airedEpisodes = episodes.filter(isEpisodeAired);
    const previousEpisodes = airedEpisodes.filter(ep => compareEpisodeOrder(ep, targetEpisode) < 0);
    return previousEpisodes.length > 0 && previousEpisodes.some(ep => !isEpisodeConsumed(show, ep.id));
}

async function resolveMarkPreviousEpisodes(show, episodes, episodeId, confirmText = 'Marcar todos') {
    if (!shouldAskToMarkPreviousEpisodes(show, episodes, episodeId)) return false;
    const rule = getPreviousEpisodesRule();
    if (rule === 'always') return true;
    if (rule === 'never') return false;
    return showConfirmDialog({
        title: 'Episodios anteriores',
        message: '¿Quieres marcar también los episodios anteriores como vistos?',
        confirmText,
        cancelText: 'Solo este',
    });
}

async function applyEpisodeInteraction(id_tmdb, episode, { source = '', previousConfirmText = 'Marcar todos' } = {}) {
    const show = AppState.shows.find(s => s.id_tmdb === id_tmdb);
    if (!show) return;

    const episodes = await getOrderedEpisodes(show, { includeSpecials: shouldIncludeSpecials() });
    const targetEpisode = episodes.find(ep => ep.id === episode);

    if (targetEpisode && !isEpisodeAired(targetEpisode)) {
        showToast('No puedes marcar episodios con fecha posterior a la actual', 'info');
        return;
    }

    if (!Array.isArray(show.capitulos_vistos)) show.capitulos_vistos = [];
    ensureSkippedList(show);

    const epCode = targetEpisode
        ? formatEpisodeLabel(targetEpisode.seasonNumber, targetEpisode.episodeNumber)
        : episode;

    const alreadyWatched = isEpisodeWatched(show, episode);
    let undoSnapshot = null;
    let actionDone = null;
    let repeatCount = 0;

    if (alreadyWatched) {
        const choice = await showWatchedEpisodeActionModal(show, targetEpisode || { id: episode });
        if (choice !== 'repeat' && choice !== 'unwatch') {
            return;
        }
        undoSnapshot = captureShowUndoSnapshot(show);
        if (choice === 'repeat') {
            if (!show.capitulos_visionados || typeof show.capitulos_visionados !== 'object') {
                show.capitulos_visionados = {};
            }
            repeatCount = Math.max(1, getEpisodeWatchCount(show, episode)) + 1;
            show.capitulos_visionados[episode] = repeatCount;
            if (!show.capitulos_vistos_fecha || typeof show.capitulos_vistos_fecha !== 'object') {
                show.capitulos_vistos_fecha = {};
            }
            show.capitulos_vistos_fecha[episode] = nowIso();
            recordGamificationEpisodeActivity(show, 1);
            bumpPendingHistoryAfterWatch();
            actionDone = 'repeat';
        } else {
            const idx = show.capitulos_vistos.indexOf(episode);
            if (idx > -1) show.capitulos_vistos.splice(idx, 1);
            clearEpisodeWatchedRecord(show, episode);
            actionDone = 'unwatch';
        }
    } else {
        if (source === 'pending-list') {
            undoSnapshot = captureShowUndoSnapshot(show);
        }
        const wasStandby = normalizeStatus(show.estado) === 'standby';
        const wasDropped = normalizeStatus(show.estado) === 'dropped';
        const wasPending = normalizeStatus(show.estado) === 'pending';
        const newlyWatchedIds = [];
        const previousEpisodes = episodes.filter(isEpisodeAired).filter(ep => compareEpisodeOrder(ep, targetEpisode) < 0 && !isEpisodeConsumed(show, ep.id));
        if (await resolveMarkPreviousEpisodes(show, episodes, episode, previousConfirmText)) {
            previousEpisodes.forEach(ep => {
                if (!show.capitulos_vistos.includes(ep.id)) {
                    show.capitulos_vistos.push(ep.id);
                    newlyWatchedIds.push(ep.id);
                }
                clearEpisodeSkipped(show, ep.id);
            });
        }
        if (!show.capitulos_vistos.includes(episode)) {
            show.capitulos_vistos.push(episode);
            newlyWatchedIds.push(episode);
        }
        clearEpisodeSkipped(show, episode);
        recordEpisodesWatched(show, newlyWatchedIds);
        bumpPendingHistoryAfterWatch();
        if (wasStandby || wasDropped || wasPending) {
            show.estado = 'watching';
        }
        actionDone = 'watch';
    }

    await refreshShowStatus(show);
    touchUpdatedAt(show);
    invalidateTimelineCaches();
    if (normalizeStatus(show.estado) === 'completed') {
        recordGamificationCompletion('tv', show.id_tmdb);
    }
    saveLocalData();
    evaluateGamification();
    syncToDrive();

    if (AppState.selectedItem?.tipo === 'tv' && AppState.selectedItem.id_tmdb === id_tmdb) {
        AppState.selectedItem = { ...show, tipo: 'tv' };
        await renderEpisodes(AppState.selectedItem);
        renderDetailInfo(AppState.selectedItem);
        updateDetailHero(AppState.selectedItem);
        refreshEpisodeRatingsChartSection();
    }
    if (AppState.selectedEpisode?.showId === Number(id_tmdb)) {
        paintEpisodeModal();
    }
    await refreshPendingAfterLocalChange();

    if (actionDone === 'repeat') {
        showToast(`Visionado repetido: ${epCode} (x${repeatCount})`, 'success', undoSnapshot ? {
            actionLabel: 'Deshacer',
            durationMs: 5000,
            onAction: () => restoreShowFromUndoSnapshot(undoSnapshot),
        } : {});
    } else if (actionDone === 'unwatch') {
        showToast(`Episodio desmarcado: ${epCode}`, 'info', undoSnapshot ? {
            actionLabel: 'Deshacer',
            durationMs: 5000,
            onAction: () => restoreShowFromUndoSnapshot(undoSnapshot),
        } : {});
    } else if (undoSnapshot && actionDone === 'watch') {
        showToast(`Visto: ${show.titulo || 'Serie'} · ${epCode}`, 'success', {
            actionLabel: 'Deshacer',
            durationMs: 5000,
            onAction: () => restoreShowFromUndoSnapshot(undoSnapshot),
        });
    }
}

async function toggleEpisode(id_tmdb, episode, source = '') {
    await applyEpisodeInteraction(id_tmdb, episode, { source, previousConfirmText: 'Marcar todos' });
}



// ============================================
// SINCRONIZACIÓN CON DRIVE
// ============================================

function getPendingSyncStorageKey(userId = AppState.driveUserId) {
    return userId ? `${PENDING_SYNC_STORAGE_PREFIX}__${userId}` : PENDING_SYNC_STORAGE_PREFIX;
}

function loadPendingDriveSync(userId = AppState.driveUserId) {
    try {
        AppState.pendingDriveSync = localStorage.getItem(getPendingSyncStorageKey(userId)) === '1';
    } catch (_) {
        AppState.pendingDriveSync = false;
    }
}

function setPendingDriveSync(pending, userId = AppState.driveUserId) {
    AppState.pendingDriveSync = Boolean(pending);
    try {
        const key = getPendingSyncStorageKey(userId);
        if (AppState.pendingDriveSync) {
            localStorage.setItem(key, '1');
        } else {
            localStorage.removeItem(key);
        }
    } catch (_) { /* ignore */ }
    updateSyncStatusBanner();
}

function updateSyncStatusBanner() {
    const banner = document.getElementById('sync-status-banner');
    const textEl = document.getElementById('sync-status-banner-text');
    const actionBtn = document.getElementById('sync-status-banner-action');
    if (!banner || !textEl || !actionBtn) return;

    const wasHidden = banner.classList.contains('hidden');
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const hasDriveAccount = Boolean(AppState.driveUserId || AppState.isDriveConnected);
    const authed = typeof isAuthenticated === 'function' ? isAuthenticated() : false;
    const needsReconnect = hasDriveAccount && (!authed || !AppState.driveLoadOk);
    const hasPendingSync = Boolean(AppState.pendingDriveSync && hasDriveAccount);

    if (!offline && !(hasDriveAccount && (hasPendingSync || needsReconnect))) {
        banner.classList.add('hidden');
        banner.classList.remove('is-offline');
        actionBtn.classList.add('hidden');
        if (!wasHidden) scheduleSyncMobileChromeHeights();
        return;
    }

    banner.classList.remove('hidden');
    if (offline) {
        banner.classList.add('is-offline');
        textEl.textContent = hasDriveAccount
            ? 'Sin conexión — guardado en este dispositivo (pendiente de subir a Drive)'
            : 'Sin conexión — los cambios se guardan localmente en este dispositivo';
        actionBtn.classList.add('hidden');
    } else if (needsReconnect) {
        banner.classList.remove('is-offline');
        textEl.textContent = hasPendingSync
            ? 'Cambios pendientes por subir a Drive · sesión caducada'
            : 'Sesión de Drive caducada · reconecta para sincronizar';
        actionBtn.textContent = 'Reconectar';
        actionBtn.classList.remove('hidden');
    } else {
        banner.classList.remove('is-offline');
        textEl.textContent = 'Cambios locales pendientes de subir a Drive';
        actionBtn.textContent = 'Sincronizar';
        actionBtn.classList.remove('hidden');
    }

    if (wasHidden) scheduleSyncMobileChromeHeights();
}

async function reconnectDriveFromBanner() {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        showToast('Sin conexión a internet', 'info');
        return;
    }
    try {
        if (typeof isAuthenticated === 'function' && isAuthenticated() && AppState.driveLoadOk) {
            await syncToDriveNow({ skipGateOnAuthError: true });
            if (!AppState.pendingDriveSync) {
                showToast('Sincronizado con Google Drive', 'success');
            }
            return;
        }
        if (typeof isDriveServiceReady === 'function' && isDriveServiceReady()) {
            await authenticate();
        } else {
            await initDriveService();
            await authenticate();
        }
        updateDriveStatus(true);
        await loadFromDrive({ silent: true });
        if (AppState.pendingDriveSync) {
            await syncToDriveNow({ skipGateOnAuthError: true });
        }
        setPendingDriveSync(false);
        updateSyncStatusBanner();
        showToast('Google Drive sincronizado', 'success');
    } catch (error) {
        console.warn('[App] No se pudo reconectar Drive desde banner:', error);
        showToast('No se pudo reconectar Google Drive', 'error');
    }
}

/**
 * Sincroniza datos con Google Drive en segundo plano (con debounce)
 */
function syncToDrive() {
    const hasDriveAccount = Boolean(AppState.driveUserId || AppState.isDriveConnected);
    const authed = typeof isAuthenticated === 'function' && isAuthenticated();
    if (!hasDriveAccount && !authed) {
        return;
    }

    setPendingDriveSync(true);

    if ((typeof navigator !== 'undefined' && navigator.onLine === false) || !authed || !AppState.driveLoadOk) {
        return;
    }

    clearTimeout(syncToDriveTimeout);
    syncToDriveTimeout = setTimeout(() => {
        syncToDriveNow({ skipGateOnAuthError: true });
    }, 2000);
}

function buildDrivePayload() {
    return {
        movies: AppState.movies,
        shows: AppState.shows,
        lists: AppState.lists,
        selectorItems: AppState.selectorItems,
        deletedIds: AppState.deletedIds,
        deletedListIds: AppState.deletedListIds,
        deletedSelectorKeys: AppState.deletedSelectorKeys,
        preferences: getPreferences(),
        gamification: getGamificationState(),
        lastModified: nowIso(),
    };
}

function bindSyncFlushListeners() {
    if (syncFlushBound) return;
    syncFlushBound = true;
    const flush = (keepalive = false) => {
        if (!isAuthenticated() || !AppState.driveLoadOk) return;
        clearTimeout(syncToDriveTimeout);
        syncToDriveNow({ keepalive, skipGateOnAuthError: true });
    };
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') flush(false);
    });
    window.addEventListener('pagehide', () => flush(true));
}

async function syncToDriveNow(options = {}) {
    flushSaveLocalData();

    const hasDriveAccount = Boolean(AppState.driveUserId || AppState.isDriveConnected);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (hasDriveAccount) setPendingDriveSync(true);
        else updateSyncStatusBanner();
        return;
    }

    if (!AppState.driveLoadOk) {
        if (hasDriveAccount) setPendingDriveSync(true);
        return;
    }

    if (!isAuthenticated()) {
        updateDriveStatus(false);
        setPendingDriveSync(true);
        if (!options.silent) {
            showToast('Guardado localmente. Reconecta Drive cuando quieras subir cambios.', 'info');
        }
        return;
    }

    if (AppState.isSyncing) {
        AppState.syncDirty = true;
        return;
    }

    AppState.isSyncing = true;
    const keepalive = Boolean(options.keepalive);

    try {
        try {
            await ensureValidAccessToken({ interactive: false });
        } catch (_) { /* syncToDrive will fail below if needed */ }

        await saveUserData(buildDrivePayload(), { keepalive });
        setPendingDriveSync(false);
        console.log('[App] Datos sincronizados con Drive');
    } catch (error) {
        console.error('[App] Error sincronizando con Drive:', error);
        setPendingDriveSync(true);
        if (!isAuthenticated()) {
            updateDriveStatus(false);
            updateSyncStatusBanner();
        }
    } finally {
        AppState.isSyncing = false;
        if (AppState.syncDirty) {
            AppState.syncDirty = false;
            syncToDriveNow({ skipGateOnAuthError: true });
        }
    }
}

/**
 * Carga / fusiona datos desde Google Drive
 */
async function loadFromDrive(options = {}) {
    const silent = Boolean(options.silent);
    if (!isAuthenticated()) {
        if (!silent) showToast('Primero conecta Google Drive', 'info');
        return;
    }

    if (!silent) showLoading(true);

    const localSnapshot = snapshotLibrary();

    try {
        try {
            await ensureValidAccessToken({ interactive: false });
        } catch (_) { /* continue; loadUserData will renew */ }

        const data = await loadUserData();
        const result = reconcileWithDriveData(data, localSnapshot);
        saveLocalData();
        AppState.driveLoadOk = true;
        if (result === 'local-upload' || result === 'merged') {
            await syncToDriveNow();
        }
        if (AppState.driveReady) {
            renderCurrentView();
        }
        updateDriveStatus(true);
        if (!silent) {
            if (result === 'local-upload') showToast('Local subido a Drive', 'success');
            else if (result === 'merged') showToast('Fusionado con Drive', 'success');
            else showToast('Datos sincronizados desde Drive', 'success');
        }
    } catch (error) {
        console.error('[App] Error cargando desde Drive:', error);
        AppState.driveLoadOk = false;
        if (!silent) showToast('Error al cargar datos desde Drive', 'error');
        throw error;
    } finally {
        if (!silent) showLoading(false);
    }
}

// ============================================
// NAVEGACIÓN
// ============================================

let chromeResizeTimer = null;
let pendingAnchorObserver = null;
let pendingAnchorScrollGeneration = 0;

function syncMobileChromeHeights() {
    const root = document.documentElement;
    const measure = (el, fallbackPx) => {
        if (!el) return fallbackPx;
        const hidden = el.classList.contains('hidden') || el.classList.contains('is-hidden');
        if (hidden) return fallbackPx;
        const parentHidden = el.closest('.tab-content.hidden, .hidden');
        if (parentHidden) return fallbackPx;
        const rect = el.getBoundingClientRect();
        return Math.round(rect.height) || el.offsetHeight || fallbackPx;
    };

    const subnavSeries = document.querySelector('#content-series .tvst-subnav');
    const subnavMovies = document.querySelector('#content-movies .tvst-subnav');
    const subnavSettings = document.querySelector('#content-settings .tvst-subnav');
    const moviesVisible = !document.getElementById('content-movies')?.classList.contains('hidden');
    const seriesVisible = !document.getElementById('content-series')?.classList.contains('hidden');
    const settingsVisible = !document.getElementById('content-settings')?.classList.contains('hidden');
    const activeSubnav = moviesVisible
        ? subnavMovies
        : (settingsVisible ? subnavSettings : (seriesVisible ? subnavSeries : (subnavSeries || subnavMovies || subnavSettings)));
    const profileTabs = document.querySelector('.tvst-profile-tabs');
    const bottomNav = document.querySelector('.tvst-bottom-nav');
    const detailTabs = document.getElementById('detail-tabs');
    const detailTabsVisible = detailTabs && !detailTabs.classList.contains('hidden');

    // Medir siempre (también en desktop) para evitar huecos sticky
    root.style.setProperty('--tvst-subnav-h', `${measure(activeSubnav, 48)}px`);
    root.style.setProperty('--tvst-profile-tabs-h', `${measure(profileTabs, 46)}px`);
    root.style.setProperty('--tvst-bottom-nav-h', `${measure(bottomNav, 56)}px`);
    if (detailTabsVisible) {
        root.style.setProperty('--tvst-detail-tabs-h', `${measure(detailTabs, 49)}px`);
    }
}

function scheduleSyncMobileChromeHeights() {
    requestAnimationFrame(() => {
        syncMobileChromeHeights();
        requestAnimationFrame(syncMobileChromeHeights);
    });
}

function getHashForCurrentAppState() {
    if (!document.getElementById('episode-modal')?.classList.contains('hidden')
        && AppState.selectedEpisode?.showId && AppState.selectedEpisode?.episodeId) {
        return `#tv/${Number(AppState.selectedEpisode.showId)}/ep/${encodeURIComponent(AppState.selectedEpisode.episodeId)}`;
    }
    if (!document.getElementById('person-modal')?.classList.contains('hidden')
        && Number(AppState.selectedPerson?.id) > 0) {
        return `#person/${Number(AppState.selectedPerson.id)}`;
    }
    if (!document.getElementById('list-modal')?.classList.contains('hidden')
        && AppState.selectedListId) {
        return `#list/${encodeURIComponent(AppState.selectedListId)}`;
    }
    if (!document.getElementById('detail-modal')?.classList.contains('hidden')
        && Number(AppState.selectedItem?.id_tmdb) > 0) {
        const tipo = AppState.selectedItem.tipo === 'movie' ? 'movie' : 'tv';
        const id = Number(AppState.selectedItem.id_tmdb);
        if (tipo === 'tv' && document.getElementById('detail-episodes-tab')?.classList.contains('is-active')) {
            return `#tv/${id}/episodes`;
        }
        return `#${tipo}/${id}`;
    }

    if (AppState.currentTab === 'movies') {
        return AppState.currentMoviesSubTab === 'upcoming' ? '#movies/upcoming' : '#movies';
    }
    if (AppState.currentTab === 'explore') {
        return '#explore';
    }
    if (AppState.currentTab === 'profile') {
        const pTab = ['series', 'movies', 'picker', 'achievements'].includes(AppState.currentProfileTab)
            ? AppState.currentProfileTab
            : 'series';
        return pTab === 'series' ? '#profile' : `#profile/${pTab}`;
    }
    if (AppState.currentTab === 'settings') {
        const sTab = ['general', 'guide', 'legal'].includes(AppState.currentSettingsSubTab)
            ? AppState.currentSettingsSubTab
            : 'general';
        return sTab === 'general' ? '#settings' : `#settings/${sTab}`;
    }
    return AppState.currentSubTab === 'upcoming' ? '#series/upcoming' : '#series';
}

function syncHashForAppState({ replace = false } = {}) {
    if (isApplyingHashRoute) return;
    const gate = document.getElementById('drive-gate');
    if (gate && !gate.classList.contains('hidden')) return;
    const targetHash = getHashForCurrentAppState();
    if (window.location.hash === targetHash) return;
    try {
        if (replace) {
            history.replaceState({ seenitHash: targetHash }, '', targetHash);
        } else {
            history.pushState({ seenitHash: targetHash }, '', targetHash);
        }
    } catch (_) { /* ignore */ }
}

function hasDeepLinkRoute(rawHash) {
    const clean = String(rawHash || '').replace(/^#\/?/, '').trim();
    if (!clean) return false;
    const head = (clean.split('/')[0] || '').toLowerCase();
    return ['series', 'movies', 'explore', 'profile', 'settings', 'tv', 'movie', 'person', 'list'].includes(head);
}

async function applyHashRoute(rawHash = window.location.hash, options = {}) {
    const clean = String(rawHash || '').replace(/^#\/?/, '').trim();
    isApplyingHashRoute = true;
    try {
        if (!document.getElementById('list-picker-modal')?.classList.contains('hidden')) closeListPicker();
        if (!document.getElementById('collectible-modal')?.classList.contains('hidden')) closeCollectibleModal();
        if (!document.getElementById('wrapped-modal')?.classList.contains('hidden')) closeWrappedModal();
        if (!document.getElementById('selector-winner-modal')?.classList.contains('hidden')) closeSelectorWinnerModal();

        const parts = clean ? clean.split('/').map((p) => {
            try { return decodeURIComponent(p); } catch (_) { return p; }
        }) : [];
        const head = (parts[0] || '').toLowerCase();

        if ((head === 'tv' || head === 'movie') && Number(parts[1]) > 0) {
            const mediaType = head;
            const mediaId = Number(parts[1]);
            if (!document.getElementById('person-modal')?.classList.contains('hidden')) closePersonModal();
            if (!document.getElementById('list-modal')?.classList.contains('hidden')) closeListModal();

            if (mediaType === 'tv' && parts[2] === 'ep' && parts[3]) {
                const detailHidden = document.getElementById('detail-modal')?.classList.contains('hidden');
                if (detailHidden || AppState.selectedItem?.tipo !== 'tv' || Number(AppState.selectedItem?.id_tmdb) !== mediaId) {
                    await openDetail('tv', mediaId);
                }
                const alreadyEp = !document.getElementById('episode-modal')?.classList.contains('hidden')
                    && Number(AppState.selectedEpisode?.showId) === mediaId
                    && AppState.selectedEpisode?.episodeId === parts[3];
                if (!alreadyEp) {
                    await openEpisodeDetail(mediaId, parts[3]);
                }
                return;
            }

            if (!document.getElementById('episode-modal')?.classList.contains('hidden')) {
                closeEpisodeModal();
            }
            const alreadyDetail = !document.getElementById('detail-modal')?.classList.contains('hidden')
                && AppState.selectedItem?.tipo === mediaType
                && Number(AppState.selectedItem?.id_tmdb) === mediaId;
            if (!alreadyDetail) {
                await openDetail(mediaType, mediaId);
            }
            if (mediaType === 'tv') {
                switchDetailTab(parts[2] === 'episodes' ? 'episodes' : 'info');
            }
            return;
        }

        if (head === 'person' && Number(parts[1]) > 0) {
            const personId = Number(parts[1]);
            if (!document.getElementById('episode-modal')?.classList.contains('hidden')) closeEpisodeModal();
            if (!document.getElementById('list-modal')?.classList.contains('hidden')) closeListModal();
            const alreadyPerson = !document.getElementById('person-modal')?.classList.contains('hidden')
                && Number(AppState.selectedPerson?.id) === personId;
            if (!alreadyPerson) {
                await openPersonDetail(personId);
            }
            return;
        }

        if (head === 'list' && parts[1]) {
            const listId = parts[1];
            if (!document.getElementById('episode-modal')?.classList.contains('hidden')) closeEpisodeModal();
            if (!document.getElementById('person-modal')?.classList.contains('hidden')) closePersonModal();
            if (!document.getElementById('detail-modal')?.classList.contains('hidden')) closeModal();
            if (AppState.currentTab !== 'profile') {
                switchTab('profile', { skipHashSync: true });
            }
            openListModal(listId);
            return;
        }

        if (!document.getElementById('episode-modal')?.classList.contains('hidden')) closeEpisodeModal();
        if (!document.getElementById('person-modal')?.classList.contains('hidden')) closePersonModal();
        if (!document.getElementById('list-modal')?.classList.contains('hidden')) closeListModal();
        if (!document.getElementById('detail-modal')?.classList.contains('hidden')) closeModal();

        if (head === 'movies') {
            const sub = parts[1] === 'upcoming' ? 'upcoming' : 'pending-list';
            if (AppState.currentTab !== 'movies') {
                AppState.currentMoviesSubTab = sub;
                document.querySelectorAll('#content-movies .tvst-subnav-tab').forEach(btn => btn.classList.remove('is-active'));
                document.getElementById(`movies-subtab-${sub}`)?.classList.add('is-active');
                document.querySelectorAll('#content-movies .tvst-tab-panel').forEach(el => el.classList.add('hidden'));
                document.getElementById(`movies-subtab-content-${sub}`)?.classList.remove('hidden');
                switchTab('movies', { skipHashSync: true });
            } else {
                switchMoviesSubTab(sub);
            }
            return;
        }

        if (head === 'explore') {
            switchTab('explore', { skipHashSync: true });
            return;
        }

        if (head === 'profile') {
            const pTab = ['series', 'movies', 'picker', 'achievements'].includes(parts[1]) ? parts[1] : 'series';
            if (AppState.currentTab !== 'profile') {
                AppState.currentProfileTab = pTab;
                document.querySelectorAll('.tvst-profile-tab').forEach(btn => btn.classList.remove('is-active'));
                document.getElementById(`profile-tab-${pTab}`)?.classList.add('is-active');
                document.getElementById('profile-series-content')?.classList.toggle('hidden', pTab !== 'series');
                document.getElementById('profile-movies-content')?.classList.toggle('hidden', pTab !== 'movies');
                document.getElementById('profile-picker-content')?.classList.toggle('hidden', pTab !== 'picker');
                document.getElementById('profile-achievements-content')?.classList.toggle('hidden', pTab !== 'achievements');
                switchTab('profile', { skipHashSync: true });
            } else {
                switchProfileTab(pTab);
            }
            return;
        }

        if (head === 'settings') {
            const sTab = ['general', 'guide', 'legal'].includes(parts[1]) ? parts[1] : 'general';
            syncSettingsSubTabDom(sTab);
            if (AppState.currentTab !== 'settings') {
                switchTab('settings', { skipHashSync: true });
            } else {
                switchSettingsSubTab(sTab);
            }
            return;
        }

        if (head === 'series') {
            const sub = parts[1] === 'upcoming' ? 'upcoming' : 'pending-list';
            if (AppState.currentTab !== 'series') {
                AppState.currentSubTab = sub;
                document.querySelectorAll('#content-series .tvst-subnav-tab').forEach(btn => btn.classList.remove('is-active'));
                document.getElementById(`series-subtab-${sub}`)?.classList.add('is-active');
                document.querySelectorAll('#content-series .tvst-tab-panel').forEach(el => el.classList.add('hidden'));
                document.getElementById(`subtab-content-${sub}`)?.classList.remove('hidden');
                switchTab('series', { skipHashSync: true });
            } else {
                switchSubTab(sub);
            }
            return;
        }

        const fallbackTab = options.useStartTabFallback ? getValidStartTab() : 'series';
        switchTab(fallbackTab, { skipHashSync: true });
    } finally {
        isApplyingHashRoute = false;
        if (options.replace) {
            syncHashForAppState({ replace: true });
        }
    }
}

async function openInitialRouteAfterBoot() {
    const startTab = getValidStartTab();
    if (hasDeepLinkRoute(INITIAL_URL_HASH)) {
        const cleanHead = INITIAL_URL_HASH.replace(/^#\/?/, '').split('/')[0].toLowerCase();
        const isModalRoute = ['tv', 'movie', 'person', 'list'].includes(cleanHead);
        if (isModalRoute) {
            switchTab(startTab, { skipHashSync: true });
            await renderCurrentView();
        }
        await applyHashRoute(INITIAL_URL_HASH, { replace: true, useStartTabFallback: true });
        return;
    }
    switchTab(startTab, { replaceHash: true });
    await renderCurrentView();
}

/**
 * Cambia entre pestañas
 * @param {string} tab - Nombre de la pestaña
 */
function switchTab(tab, options = {}) {
    const prevApplying = isApplyingHashRoute;
    if (options.skipHashSync || options.replaceHash) {
        isApplyingHashRoute = true;
    }
    try {
        if (!document.getElementById('detail-modal')?.classList.contains('hidden')) {
            closeModal();
        }
        if (!document.getElementById('episode-modal')?.classList.contains('hidden')) {
            closeEpisodeModal();
        }
        if (!document.getElementById('person-modal')?.classList.contains('hidden')) {
            closePersonModal();
        }
        if (!document.getElementById('collectible-modal')?.classList.contains('hidden')) {
            closeCollectibleModal();
        }
        if (!document.getElementById('list-modal')?.classList.contains('hidden')) {
            closeListModal();
        }
    } finally {
        isApplyingHashRoute = prevApplying;
    }

    AppState.currentTab = tab;

    if (tab === 'series') {
        // Al entrar: historial oculto; la vista arranca en «Ver a continuación»
        AppState.timelineHistoryVisible['pending-list'] = 0;
        AppState.timelineHistoryVisible['upcoming'] = 4;
        window.__seenitHistoryLoadReady = false;
    }

    document.querySelectorAll('.tab-content').forEach(el => el.classList.add('hidden'));
    document.getElementById(`content-${tab}`)?.classList.remove('hidden');

    document.querySelectorAll('.tvst-bottom-nav-btn').forEach(btn => btn.classList.remove('is-active'));
    document.querySelector(`.tvst-bottom-nav-btn[data-tab="${tab}"]`)?.classList.add('is-active');

    if (tab !== 'profile' && typeof closeSelectorWinnerModal === 'function') {
        closeSelectorWinnerModal();
    }

    if (!options.skipHashSync) {
        syncHashForAppState({ replace: Boolean(options.replaceHash) });
    }

    Promise.resolve(renderCurrentView()).finally(() => {
        scheduleSyncMobileChromeHeights();
        if (tab === 'profile' || tab === 'explore' || tab === 'movies' || tab === 'settings') {
            setScrollTop(0, 'auto');
        } else if (tab === 'series' && AppState.currentSubTab === 'pending-list') {
            resetPendingListScroll();
        }
    });
}

function switchSubTab(subTab) {
    AppState.currentSubTab = subTab;
    if (subTab === 'pending-list') {
        AppState.timelineHistoryVisible['pending-list'] = 0;
        window.__seenitHistoryLoadReady = false;
    } else {
        AppState.timelineHistoryVisible[subTab] = 4;
    }

    document.querySelectorAll('#content-series .tvst-subnav-tab').forEach(btn => btn.classList.remove('is-active'));
    document.getElementById(`series-subtab-${subTab}`)?.classList.add('is-active');

    document.querySelectorAll('#content-series .tvst-tab-panel').forEach(el => el.classList.add('hidden'));
    document.getElementById(`subtab-content-${subTab}`)?.classList.remove('hidden');

    syncHashForAppState();

    Promise.resolve(renderCurrentView()).finally(() => {
        scheduleSyncMobileChromeHeights();
        if (subTab === 'upcoming') {
            setScrollTop(0, 'auto');
        } else if (subTab === 'pending-list') {
            resetPendingListScroll();
        }
    });
}

function switchMoviesSubTab(subTab) {
    AppState.currentMoviesSubTab = subTab;

    document.querySelectorAll('#content-movies .tvst-subnav-tab').forEach(btn => btn.classList.remove('is-active'));
    document.getElementById(`movies-subtab-${subTab}`)?.classList.add('is-active');

    document.querySelectorAll('#content-movies .tvst-tab-panel').forEach(el => el.classList.add('hidden'));
    document.getElementById(`movies-subtab-content-${subTab}`)?.classList.remove('hidden');

    syncHashForAppState();

    Promise.resolve(renderCurrentView()).finally(() => {
        scheduleSyncMobileChromeHeights();
        if (subTab === 'upcoming') {
            setScrollTop(0, 'auto');
        }
    });
}

function switchProfileTab(tab) {
    let nextTab = tab === 'movies' || tab === 'picker' || tab === 'achievements' ? tab : 'series';
    if (nextTab === 'achievements' && !isGamificationEnabled()) {
        nextTab = 'series';
    }
    AppState.currentProfileTab = nextTab;

    document.querySelectorAll('.tvst-profile-tab').forEach(btn => btn.classList.remove('is-active'));
    document.getElementById(`profile-tab-${nextTab}`)?.classList.add('is-active');

    document.getElementById('profile-series-content')?.classList.toggle('hidden', nextTab !== 'series');
    document.getElementById('profile-movies-content')?.classList.toggle('hidden', nextTab !== 'movies');
    document.getElementById('profile-picker-content')?.classList.toggle('hidden', nextTab !== 'picker');
    document.getElementById('profile-achievements-content')?.classList.toggle('hidden', nextTab !== 'achievements');

    if (nextTab !== 'picker' && typeof closeSelectorWinnerModal === 'function') {
        closeSelectorWinnerModal();
    }

    syncHashForAppState();

    Promise.resolve(renderProfileView()).finally(() => {
        scheduleSyncMobileChromeHeights();
        setScrollTop(0, 'auto');
    });
}

function syncSettingsSubTabDom(subTab = AppState.currentSettingsSubTab) {
    const valid = subTab === 'guide' || subTab === 'legal' ? subTab : 'general';
    AppState.currentSettingsSubTab = valid;

    document.querySelectorAll('#content-settings .tvst-subnav-tab').forEach(btn => btn.classList.remove('is-active'));
    document.getElementById(`settings-subtab-${valid}`)?.classList.add('is-active');

    document.querySelectorAll('#content-settings .tvst-settings-panel').forEach(el => el.classList.add('hidden'));
    document.getElementById(`settings-subtab-content-${valid}`)?.classList.remove('hidden');
}

function switchSettingsSubTab(subTab) {
    syncSettingsSubTabDom(subTab);
    if (AppState.currentSettingsSubTab === 'general') {
        renderSettings();
    }
    syncHashForAppState();
    scheduleSyncMobileChromeHeights();
    setScrollTop(0, 'auto');
}

// ============================================
// RENDERIZADO
// ============================================

/**
 * Renderiza vistas según la pestaña activa
 */
async function renderCurrentView() {
    if (AppState.currentTab === 'series') {
        await renderSeriesView();
        return;
    }

    if (AppState.currentTab === 'movies') {
        await renderMoviesView();
        return;
    }

    if (AppState.currentTab === 'profile') {
        await renderProfileView();
        return;
    }

    if (AppState.currentTab === 'settings') {
        renderSettings();
        return;
    }

    renderExplore();
}

/**
 * Renderiza la pestaña de seguimiento legacy
 */
function renderFollowing() {
    renderCurrentView();
}

/**
 * Renderiza la vista de series
 */
async function renderSeriesView() {
    if (AppState.currentSubTab === 'pending-list') {
        await renderPendingList();
    } else {
        await renderUpcomingList();
    }
}

function parseReleaseDate(dateString) {
    if (!dateString) return null;
    const parsed = new Date(`${dateString}T00:00:00`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function isMovieReleased(movie) {
    const release = parseReleaseDate(movie.fecha_estreno);
    if (!release) return true;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return release <= today;
}

function getDaysUntilRelease(dateString) {
    const release = parseReleaseDate(dateString);
    if (!release) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.round((release - today) / 86400000);
}

function formatMovieCountdown(dateString) {
    const diffDays = getDaysUntilRelease(dateString);
    if (diffDays === null) return 'Próximamente';
    if (diffDays === 0) return 'HOY';
    if (diffDays === 1) return 'MAÑANA';
    if (diffDays > 1) return `${diffDays} DÍAS`;
    return formatUpcomingDateLabel(dateString).toUpperCase();
}

function renderMoviePosterGrid(movies, { showCountdown = false, showWatchToggle = false } = {}) {
    if (!movies.length) {
        return emptyState('film', 'No hay películas en esta categoría', {
            grid: true,
            subtitle: 'Busca títulos en Explorar y añádelos a tu lista.',
            actionLabel: 'Explorar',
            actionOnClick: "switchTab('explore')",
        });
    }

    const prefs = getPreferences();
    const showTitles = Boolean(prefs.showMoviePosterTitles);
    const showRatings = Boolean(prefs.showMoviePosterRatings);

    return movies.map(movie => {
        const countdown = showCountdown ? formatMovieCountdown(movie.fecha_estreno) : '';
        const isCompleted = normalizeStatus(movie.estado) === 'completed';
        const watchCount = isCompleted ? getMovieWatchCount(movie) : 0;
        const poster = safeUrl(movie.portada);
        const tmdbScore = Number(movie.vote_average);
        const hasTmdbScore = showRatings && Number.isFinite(tmdbScore) && tmdbScore > 0;
        const innerPoster = `
            ${poster
                ? `<img src="${escapeHtml(poster)}" alt="${escapeHtml(movie.titulo || '')}">`
                : `<div class="tvst-poster-fallback">${UI_ICONS.film}</div>`}
            ${hasTmdbScore ? `<span class="tvst-poster-score is-tmdb">${UI_ICONS.starSm} ${tmdbScore.toFixed(1)}</span>` : ''}
            ${showCountdown && countdown ? `<div class="tvst-poster-countdown">${escapeHtml(countdown)}</div>` : ''}
            ${showWatchToggle ? `
                <button type="button"
                    class="tvst-movie-check${isCompleted ? ' is-watched' : ''}${watchCount >= 2 ? ' has-repeat' : ''}"
                    onclick="event.stopPropagation(); toggleMovieWatched(${Number(movie.id_tmdb)})"
                    aria-label="${isCompleted ? (watchCount >= 2 ? `Vista ${watchCount} veces` : 'Marcar como no vista') : 'Marcar como vista'}">${getEpisodeCheckCellHtml(watchCount)}</button>
            ` : ''}
        `;

        if (showTitles) {
            return `
            <article class="tvst-poster-cell has-title" data-tmdb-id="${Number(movie.id_tmdb)}" onclick="openDetail('movie', ${Number(movie.id_tmdb)})">
                <div class="tvst-poster-frame">${innerPoster}</div>
                <p class="tvst-poster-title">${escapeHtml(movie.titulo || 'Sin título')}</p>
            </article>`;
        }

        return `
        <article class="tvst-poster-cell" data-tmdb-id="${Number(movie.id_tmdb)}" onclick="openDetail('movie', ${Number(movie.id_tmdb)})">
            ${innerPoster}
        </article>`;
    }).join('');
}

function getMovieWatchCount(movie) {
    if (!movie || normalizeStatus(movie.estado) !== 'completed') return 0;
    const histLen = Array.isArray(movie.watchHistory) ? movie.watchHistory.length : 0;
    const rwCount = Number(movie.rewatchCount) || 0;
    return Math.max(1, histLen, rwCount + 1);
}

async function toggleMovieWatched(id_tmdb) {
    const movie = AppState.movies.find(m => m.id_tmdb === id_tmdb);
    if (!movie) return;

    const isCompleted = normalizeStatus(movie.estado) === 'completed';
    if (isCompleted) {
        movie.estado = 'pending';
        movie.fecha_visto = null;
        movie.watchHistory = [];
        movie.rewatchCount = 0;
    } else {
        const ts = nowIso();
        movie.estado = 'completed';
        movie.fecha_visto = ts;
        movie.watchHistory = [ts];
        movie.rewatchCount = 0;
    }
    touchUpdatedAt(movie);
    if (!isCompleted) {
        recordGamificationCompletion('movie', id_tmdb);
    }
    saveLocalData();
    evaluateGamification();
    syncToDrive();

    if (AppState.selectedItem?.tipo === 'movie' && AppState.selectedItem.id_tmdb === id_tmdb) {
        AppState.selectedItem = { ...movie, tipo: 'movie' };
        updateDetailHero(AppState.selectedItem);
        renderDetailInfo(AppState.selectedItem);
    }

    await renderCurrentView();
    showToast(isCompleted ? 'Película marcada como pendiente' : 'Película marcada como vista', 'success');
}

async function restoreMovieWatchUndo(snapshot) {
    if (!snapshot) return;
    const movie = AppState.movies.find(m => Number(m.id_tmdb) === Number(snapshot.movieId));
    if (!movie) return;
    movie.estado = snapshot.estado;
    movie.fecha_visto = snapshot.fecha_visto;
    movie.watchHistory = [...snapshot.watchHistory];
    movie.rewatchCount = snapshot.rewatchCount;
    touchUpdatedAt(movie);
    saveLocalData();
    evaluateGamification({ silent: true });
    syncToDrive();
    if (AppState.selectedItem?.tipo === 'movie' && Number(AppState.selectedItem.id_tmdb) === Number(movie.id_tmdb)) {
        AppState.selectedItem = { ...movie, tipo: 'movie' };
        updateDetailHero(AppState.selectedItem);
        renderDetailInfo(AppState.selectedItem);
    }
    await renderCurrentView();
    showToast('Visionado deshecho', 'info');
}

async function registerMovieRewatch(id_tmdb) {
    const movie = AppState.movies.find(m => m.id_tmdb === id_tmdb);
    if (!movie) return;

    const undoSnapshot = {
        movieId: Number(movie.id_tmdb),
        estado: movie.estado,
        fecha_visto: movie.fecha_visto || null,
        watchHistory: Array.isArray(movie.watchHistory) ? [...movie.watchHistory] : [],
        rewatchCount: Number(movie.rewatchCount) || 0,
    };

    const ts = nowIso();
    const hist = Array.isArray(movie.watchHistory) ? [...movie.watchHistory] : [];
    if (movie.fecha_visto && !hist.includes(movie.fecha_visto)) {
        hist.push(movie.fecha_visto);
    }
    hist.push(ts);
    movie.watchHistory = [...new Set(hist)].sort((a, b) => a.localeCompare(b));
    movie.fecha_visto = ts;
    movie.estado = 'completed';
    movie.rewatchCount = Math.max((Number(movie.rewatchCount) || 0) + 1, Math.max(0, movie.watchHistory.length - 1));
    const watchCount = getMovieWatchCount(movie);
    touchUpdatedAt(movie);
    recordGamificationCompletion('movie', id_tmdb);
    saveLocalData();
    evaluateGamification();
    syncToDrive();

    if (AppState.selectedItem?.tipo === 'movie' && AppState.selectedItem.id_tmdb === id_tmdb) {
        AppState.selectedItem = { ...movie, tipo: 'movie' };
        updateDetailHero(AppState.selectedItem);
        renderDetailInfo(AppState.selectedItem);
    }

    await renderCurrentView();
    showToast(`Vuelta a ver (x${watchCount})`, 'success', {
        actionLabel: 'Deshacer',
        durationMs: 5000,
        onAction: () => restoreMovieWatchUndo(undoSnapshot),
    });
}

async function renderMoviesView() {
    if (AppState.currentMoviesSubTab === 'pending-list') {
        renderMoviesPendingList();
    } else {
        renderMoviesUpcomingList();
    }
}

function normalizeSearchText(str) {
    return String(str || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

function getItemYearString(item) {
    const raw = item?.fecha_estreno || item?.first_air_date || item?.release_date || '';
    const match = String(raw).match(/\d{4}/);
    return match ? match[0] : '';
}

function getMoviesPendingBaseList() {
    return AppState.movies
        .filter(movie => normalizeStatus(movie.estado) !== 'completed')
        .filter(movie => isMovieReleased(movie));
}

function sortMoviesPendingList(items, mode = AppState.moviesPendingSort || 'name') {
    const list = [...(items || [])];
    const byName = (a, b) => (a.titulo || '').localeCompare(b.titulo || '', 'es', { sensitivity: 'base' });
    if (mode === 'tmdb') {
        return list.sort((a, b) => {
            const aScore = Number(a.vote_average);
            const bScore = Number(b.vote_average);
            const aValid = Number.isFinite(aScore) && aScore > 0;
            const bValid = Number.isFinite(bScore) && bScore > 0;
            if (aValid && bValid && bScore !== aScore) return bScore - aScore;
            if (aValid && !bValid) return -1;
            if (!aValid && bValid) return 1;
            return byName(a, b);
        });
    }
    if (mode === 'runtime-asc') {
        return list.sort((a, b) => {
            const aRun = Number(a.runtime) > 0 ? Number(a.runtime) : Infinity;
            const bRun = Number(b.runtime) > 0 ? Number(b.runtime) : Infinity;
            if (aRun !== bRun) return aRun - bRun;
            return byName(a, b);
        });
    }
    if (mode === 'recent-release') {
        return list.sort((a, b) => {
            const aDate = String(a.fecha_estreno || a.release_date || '');
            const bDate = String(b.fecha_estreno || b.release_date || '');
            if (bDate !== aDate) return bDate.localeCompare(aDate);
            return byName(a, b);
        });
    }
    if (mode === 'recent-added') {
        return list.sort((a, b) => {
            const aMs = parseModifiedMs(a.updatedAt || a.addedAt);
            const bMs = parseModifiedMs(b.updatedAt || b.addedAt);
            if (bMs !== aMs) return bMs - aMs;
            return byName(a, b);
        });
    }
    return list.sort(byName);
}

function getNormalizedDisplayProviders(rawProviders = []) {
    const byName = new Map();
    for (const provider of rawProviders || []) {
        const canonical = normalizeProviderName(provider?.provider_name);
        if (!canonical) continue;
        const key = canonical.toLowerCase();
        const isAdVariant = /\bwith\s*ads\b|\bads\b|\bstore\b/i.test(String(provider?.provider_name || ''));
        const existing = byName.get(key);
        if (!existing) {
            byName.set(key, {
                provider_name: canonical,
                logo_path: provider?.logo_path || null,
                isAdVariant,
            });
        } else if ((!existing.logo_path && provider?.logo_path) || (existing.isAdVariant && !isAdVariant && provider?.logo_path)) {
            existing.logo_path = provider.logo_path;
            existing.isAdVariant = isAdVariant;
        }
    }
    return [...byName.values()]
        .map(({ provider_name, logo_path }) => ({ provider_name, logo_path }))
        .sort((a, b) => Number(isSubscribedProvider(b.provider_name)) - Number(isSubscribedProvider(a.provider_name)));
}

function isFeaturedProvider(name) {
    return FEATURED_PROVIDERS.includes(name);
}

function getMovieProviderNames(movie) {
    return [...new Set((movie.watch_providers || [])
        .map(p => normalizeProviderName(p.provider_name))
        .filter(Boolean))];
}

function itemHasOtherProviders(item) {
    return getMovieProviderNames(item).some(name => !isFeaturedProvider(name));
}

function orderFilterChipValues(values, activeValues = []) {
    const activeList = Array.isArray(activeValues) ? activeValues : (activeValues && activeValues !== 'all' ? [activeValues] : []);
    const unique = [...new Set(values.filter(Boolean))];
    const activeSet = new Set(activeList);
    const activeSorted = unique
        .filter(v => activeSet.has(v))
        .sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));
    const rest = unique
        .filter(v => !activeSet.has(v))
        .sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));
    return [...activeSorted, ...rest];
}

function getPendingPlatformChipValues(pending) {
    const all = new Set(pending.flatMap(getMovieProviderNames));
    const featured = FEATURED_PROVIDERS.filter(name => all.has(name));
    const hasOtros = [...all].some(name => !isFeaturedProvider(name));
    const values = [...featured];
    if (hasOtros) values.push(PROVIDER_OTHER);
    return values;
}

function movieMatchesPendingFilters(movie) {
    const search = AppState.moviesPendingSearch || '';
    if (search.trim() && !matchesProfileSearch(movie, search)) {
        return false;
    }

    const selectedGenres = AppState.moviesPendingGenres || [];
    if (selectedGenres.length) {
        const movieGenres = movie.generos || [];
        if (!selectedGenres.some(g => movieGenres.includes(g))) return false;
    }

    const selectedPlatforms = AppState.moviesPendingPlatforms || [];
    if (selectedPlatforms.length) {
        const movieProviders = getMovieProviderNames(movie);
        const matchesAny = selectedPlatforms.some(platform => (
            platform === PROVIDER_OTHER
                ? itemHasOtherProviders(movie)
                : movieProviders.includes(platform)
        ));
        if (!matchesAny) return false;
    }

    if (AppState.moviesPendingMySubsOnly && getMySubscriptions().length) {
        const movieProviders = getMovieProviderNames(movie);
        if (!movieProviders.some(p => isSubscribedProvider(p))) return false;
    }

    const maxRuntime = AppState.moviesPendingMaxRuntime;
    if (maxRuntime != null) {
        const runtime = Number(movie.runtime);
        if (!(runtime > 0) || runtime > maxRuntime) return false;
    }

    return true;
}

function getMoviesPendingRuntimeBounds(pending) {
    const runtimes = pending.map(m => Number(m.runtime)).filter(n => n > 0);
    const dataMax = runtimes.length ? Math.max(...runtimes) : 180;
    const sliderMin = 60;
    const sliderMax = Math.max(sliderMin + 30, Math.ceil(dataMax / 15) * 15, 180);
    return { sliderMin, sliderMax };
}

function getMoviesPendingSortLabel(mode) {
    const labels = {
        name: 'Nombre A–Z',
        tmdb: 'Nota TMDB',
        'runtime-asc': 'Más cortas',
        'recent-release': 'Estreno reciente',
        'recent-added': 'Añadidas',
    };
    return labels[mode] || 'Nombre A–Z';
}

function getMoviesPendingActiveCount() {
    let count = 0;
    if ((AppState.moviesPendingGenres || []).length) count += AppState.moviesPendingGenres.length;
    if ((AppState.moviesPendingPlatforms || []).length) count += AppState.moviesPendingPlatforms.length;
    if (AppState.moviesPendingMySubsOnly && getMySubscriptions().length) count += 1;
    if (AppState.moviesPendingMaxRuntime != null) count += 1;
    if ((AppState.moviesPendingSort || 'name') !== 'name') count += 1;
    return count;
}

function hasAnyMoviesPendingConstraint() {
    return getMoviesPendingActiveCount() > 0 || Boolean((AppState.moviesPendingSearch || '').trim());
}

function ensureMoviesPendingFilterShell(filtersEl) {
    if (filtersEl.dataset.shellReady === '1') return;
    filtersEl.dataset.shellReady = '1';
    filtersEl.innerHTML = `
        <div class="tvst-movies-filters-bar">
            <div class="tvst-profile-search-wrap tvst-movies-search-wrap">
                <svg class="tvst-profile-search-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
                <input type="text" inputmode="search" id="movies-pending-search" class="tvst-profile-search" placeholder="Buscar película, género o año…" autocomplete="off">
                <button type="button" id="movies-pending-search-clear" class="tvst-search-clear hidden" aria-label="Limpiar búsqueda">${UI_ICONS.closeSm}</button>
            </div>
            <button type="button" class="tvst-movies-filters-toggle" data-filter-toggle="1" aria-expanded="false">
                <span data-filter-toggle-label="1">Filtros</span>
                <svg class="tvst-movies-filters-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
            </button>
            <button type="button" class="tvst-movies-random-btn" data-random-movie="1" title="Elegir película al azar" aria-label="Elegir película al azar">
                ${UI_ICONS.dice}
                <span class="tvst-movies-random-label">Al azar</span>
            </button>
        </div>
        <div id="movies-pending-quick-bar" class="tvst-movies-quick-bar hidden"></div>
        <div id="movies-pending-active-bar" class="tvst-active-filters-bar hidden"></div>
        <div class="tvst-movies-filters-panel hidden" data-filter-panel="1"></div>
    `;

    const searchEl = filtersEl.querySelector('#movies-pending-search');
    const clearEl = filtersEl.querySelector('#movies-pending-search-clear');
    if (searchEl) {
        searchEl.addEventListener('input', () => {
            const val = searchEl.value || '';
            if (clearEl) clearEl.classList.toggle('hidden', !val.trim());
            clearTimeout(moviesPendingSearchDebounceTimer);
            moviesPendingSearchDebounceTimer = setTimeout(() => {
                AppState.moviesPendingSearch = val;
                const pending = getMoviesPendingBaseList();
                renderMoviesPendingActiveBar(pending);
                applyMoviesPendingFilters(pending);
            }, 130);
        });
    }
    if (clearEl) {
        clearEl.addEventListener('click', () => {
            clearTimeout(moviesPendingSearchDebounceTimer);
            AppState.moviesPendingSearch = '';
            if (searchEl) {
                searchEl.value = '';
                searchEl.focus();
            }
            clearEl.classList.add('hidden');
            const pending = getMoviesPendingBaseList();
            renderMoviesPendingActiveBar(pending);
            applyMoviesPendingFilters(pending);
        });
    }

    filtersEl.addEventListener('click', (event) => {
        const toggle = event.target.closest('[data-filter-toggle]');
        if (toggle && filtersEl.contains(toggle)) {
            event.preventDefault();
            toggleMoviesPendingFilters();
            return;
        }
        const randomBtn = event.target.closest('[data-random-movie]');
        if (randomBtn && filtersEl.contains(randomBtn)) {
            event.preventDefault();
            pickRandomPendingMovie();
            return;
        }
        const resetBtn = event.target.closest('[data-reset-pending-filters]');
        if (resetBtn && filtersEl.contains(resetBtn)) {
            event.preventDefault();
            resetMoviesPendingFilters();
            return;
        }
        const removeBtn = event.target.closest('[data-remove-active]');
        if (removeBtn && filtersEl.contains(removeBtn)) {
            event.preventDefault();
            removeActivePendingFilter(removeBtn.dataset.removeActive, removeBtn.dataset.removeValue || '');
            return;
        }
        const mySubsBtn = event.target.closest('[data-my-subs-toggle]');
        if (mySubsBtn && filtersEl.contains(mySubsBtn)) {
            event.preventDefault();
            toggleMoviesPendingMySubsOnly();
            return;
        }
        const btn = event.target.closest('.tvst-filter-chip');
        if (!btn || !filtersEl.contains(btn)) return;
        const key = btn.dataset.filterKey;
        const value = btn.dataset.filterValue;
        if (key === 'sort') setMoviesPendingSort(value);
        else if (key === 'genre') toggleMoviesPendingGenre(value);
        else if (key === 'platform') toggleMoviesPendingPlatform(value);
        else if (key === 'runtime-preset') {
            if (value === 'all') {
                const { sliderMax } = getMoviesPendingRuntimeBounds(getMoviesPendingBaseList());
                setMoviesPendingMaxRuntime(sliderMax);
            } else {
                setMoviesPendingMaxRuntime(Number(value));
            }
        }
    });
}

function toggleMoviesPendingMySubsOnly() {
    AppState.moviesPendingMySubsOnly = !AppState.moviesPendingMySubsOnly;
    renderMoviesPendingList();
}

function renderMoviesPendingActiveBar(pending) {
    const bar = document.getElementById('movies-pending-active-bar');
    if (!bar) return;
    const total = pending.length;
    const filteredCount = pending.filter(movieMatchesPendingFilters).length;
    const hasConstraints = hasAnyMoviesPendingConstraint();

    if (!total) {
        bar.classList.add('hidden');
        bar.innerHTML = '';
        return;
    }

    const pills = [];
    const search = (AppState.moviesPendingSearch || '').trim();
    if (search) {
        pills.push(`<button type="button" class="tvst-active-chip" data-remove-active="search">${escapeHtml(`“${search}”`)} ${UI_ICONS.closeSm}</button>`);
    }
    if ((AppState.moviesPendingSort || 'name') !== 'name') {
        pills.push(`<button type="button" class="tvst-active-chip" data-remove-active="sort">${escapeHtml(getMoviesPendingSortLabel(AppState.moviesPendingSort))} ${UI_ICONS.closeSm}</button>`);
    }
    if (AppState.moviesPendingMySubsOnly && getMySubscriptions().length) {
        pills.push(`<button type="button" class="tvst-active-chip" data-remove-active="mysubs">Mis plataformas ${UI_ICONS.closeSm}</button>`);
    }
    for (const g of (AppState.moviesPendingGenres || [])) {
        pills.push(`<button type="button" class="tvst-active-chip" data-remove-active="genre" data-remove-value="${escapeHtml(g)}">${escapeHtml(g)} ${UI_ICONS.closeSm}</button>`);
    }
    for (const p of (AppState.moviesPendingPlatforms || [])) {
        pills.push(`<button type="button" class="tvst-active-chip" data-remove-active="platform" data-remove-value="${escapeHtml(p)}">${escapeHtml(p)} ${UI_ICONS.closeSm}</button>`);
    }
    if (AppState.moviesPendingMaxRuntime != null) {
        pills.push(`<button type="button" class="tvst-active-chip" data-remove-active="runtime">≤ ${AppState.moviesPendingMaxRuntime} min ${UI_ICONS.closeSm}</button>`);
    }

    if (!hasConstraints) {
        bar.classList.remove('hidden');
        bar.innerHTML = `<span class="tvst-active-count">${total} ${total === 1 ? 'película pendiente' : 'películas pendientes'}</span>`;
        return;
    }

    bar.classList.remove('hidden');
    bar.innerHTML = `
        <span class="tvst-active-count">${filteredCount} de ${total}</span>
        <div class="tvst-active-chips-wrap">
            ${pills.join('')}
            <button type="button" class="tvst-active-clear" data-reset-pending-filters="1">Limpiar</button>
        </div>
    `;
}

function removeActivePendingFilter(kind, value) {
    if (kind === 'search') {
        AppState.moviesPendingSearch = '';
        const searchEl = document.getElementById('movies-pending-search');
        const clearEl = document.getElementById('movies-pending-search-clear');
        if (searchEl) searchEl.value = '';
        if (clearEl) clearEl.classList.add('hidden');
    } else if (kind === 'sort') {
        AppState.moviesPendingSort = 'name';
    } else if (kind === 'mysubs') {
        AppState.moviesPendingMySubsOnly = false;
    } else if (kind === 'genre') {
        AppState.moviesPendingGenres = (AppState.moviesPendingGenres || []).filter(g => g !== value);
    } else if (kind === 'platform') {
        AppState.moviesPendingPlatforms = (AppState.moviesPendingPlatforms || []).filter(p => p !== value);
    } else if (kind === 'runtime') {
        AppState.moviesPendingMaxRuntime = null;
    }
    renderMoviesPendingList();
}

function resetMoviesPendingFilters() {
    clearTimeout(moviesPendingSearchDebounceTimer);
    AppState.moviesPendingSearch = '';
    AppState.moviesPendingSort = 'name';
    AppState.moviesPendingGenres = [];
    AppState.moviesPendingPlatforms = [];
    AppState.moviesPendingMySubsOnly = false;
    AppState.moviesPendingMaxRuntime = null;
    const searchEl = document.getElementById('movies-pending-search');
    const clearEl = document.getElementById('movies-pending-search-clear');
    if (searchEl) searchEl.value = '';
    if (clearEl) clearEl.classList.add('hidden');
    renderMoviesPendingList();
}

function renderMoviesPendingFilters(pending) {
    const filtersEl = document.getElementById('movies-pending-filters');
    if (!filtersEl) return;

    if (!pending.length && !hasAnyMoviesPendingConstraint()) {
        filtersEl.classList.add('hidden');
        return;
    }
    filtersEl.classList.remove('hidden');

    ensureMoviesPendingFilterShell(filtersEl);

    const searchEl = filtersEl.querySelector('#movies-pending-search');
    const clearEl = filtersEl.querySelector('#movies-pending-search-clear');
    if (searchEl && document.activeElement !== searchEl) {
        searchEl.value = AppState.moviesPendingSearch || '';
    }
    if (clearEl) {
        clearEl.classList.toggle('hidden', !(AppState.moviesPendingSearch || '').trim());
    }

    const mySubs = getMySubscriptions();
    const quickBar = filtersEl.querySelector('#movies-pending-quick-bar');
    if (quickBar) {
        if (mySubs.length && pending.length) {
            quickBar.classList.remove('hidden');
            quickBar.innerHTML = `<button type="button" class="tvst-movies-quick-pill${AppState.moviesPendingMySubsOnly ? ' is-active' : ''}" data-my-subs-toggle="1">Solo mis plataformas (${mySubs.length})</button>`;
        } else {
            AppState.moviesPendingMySubsOnly = false;
            quickBar.classList.add('hidden');
            quickBar.innerHTML = '';
        }
    }

    const availableGenres = new Set(pending.flatMap(m => m.generos || []).filter(Boolean));
    AppState.moviesPendingGenres = (AppState.moviesPendingGenres || []).filter(g => availableGenres.has(g));
    const availablePlatforms = new Set(getPendingPlatformChipValues(pending));
    AppState.moviesPendingPlatforms = (AppState.moviesPendingPlatforms || [])
        .map(p => (p === PROVIDER_OTHER ? p : normalizeProviderName(p)))
        .filter(p => availablePlatforms.has(p));

    const genres = orderFilterChipValues([...availableGenres], AppState.moviesPendingGenres);
    const platforms = orderFilterChipValues([...availablePlatforms], AppState.moviesPendingPlatforms);

    const { sliderMin, sliderMax } = getMoviesPendingRuntimeBounds(pending);
    const maxRuntime = AppState.moviesPendingMaxRuntime;
    const sliderValue = maxRuntime == null ? sliderMax : Math.min(sliderMax, Math.max(sliderMin, maxRuntime));
    const runtimeLabel = maxRuntime == null ? 'Sin límite' : `Hasta ${maxRuntime} min`;

    const sortMode = AppState.moviesPendingSort || 'name';
    const open = Boolean(AppState.moviesPendingFiltersOpen);
    const activeCount = getMoviesPendingActiveCount();

    filtersEl.className = `tvst-movies-filters${open ? ' is-open' : ''}`;
    const toggleBtn = filtersEl.querySelector('[data-filter-toggle]');
    const toggleLabel = filtersEl.querySelector('[data-filter-toggle-label]');
    const panelEl = filtersEl.querySelector('[data-filter-panel]');
    if (toggleBtn) toggleBtn.setAttribute('aria-expanded', String(open));
    if (toggleLabel) toggleLabel.textContent = activeCount ? `Filtros · ${activeCount}` : 'Filtros';

    const chip = (label, active, filterKey, value) => `
        <button type="button"
            class="tvst-filter-chip${active ? ' is-active' : ''}"
            data-filter-key="${escapeHtml(filterKey)}"
            data-filter-value="${escapeHtml(value)}">
            ${escapeHtml(label)}
        </button>
    `;

    const sortOptions = [
        { id: 'name', label: 'Nombre A–Z' },
        { id: 'tmdb', label: 'Nota TMDB' },
        { id: 'runtime-asc', label: 'Más cortas' },
        { id: 'recent-release', label: 'Estreno reciente' },
        { id: 'recent-added', label: 'Añadidas' },
    ];

    const runtimePresets = [
        { value: 'all', label: 'Sin límite', active: maxRuntime == null },
        { value: '95', label: '≤ 95 min', active: maxRuntime === 95 },
        { value: '120', label: '≤ 120 min', active: maxRuntime === 120 },
        { value: '150', label: '≤ 150 min', active: maxRuntime === 150 },
    ];

    if (panelEl) {
        panelEl.classList.toggle('hidden', !open);
        panelEl.innerHTML = `
            <div class="tvst-filter-row" aria-label="Ordenar por">
                <span class="tvst-filter-row-label">Ordenar</span>
                <div class="tvst-filter-chips" data-filter-group="sort">
                    ${sortOptions.map(o => chip(o.label, sortMode === o.id, 'sort', o.id)).join('')}
                </div>
            </div>
            <div class="tvst-filter-row" aria-label="Género">
                <span class="tvst-filter-row-label">Género (multiselección)</span>
                <div class="tvst-filter-chips" data-filter-group="genre">
                    ${chip('Todas', !(AppState.moviesPendingGenres || []).length, 'genre', 'all')}
                    ${genres.map(g => chip(g, AppState.moviesPendingGenres.includes(g), 'genre', g)).join('')}
                </div>
            </div>
            <div class="tvst-filter-row" aria-label="Plataforma">
                <span class="tvst-filter-row-label">Plataforma (multiselección)</span>
                <div class="tvst-filter-chips" data-filter-group="platform">
                    ${chip('Todas', !(AppState.moviesPendingPlatforms || []).length, 'platform', 'all')}
                    ${platforms.map(p => chip(p, AppState.moviesPendingPlatforms.includes(p), 'platform', p)).join('')}
                </div>
            </div>
            <div class="tvst-filter-runtime">
                <div class="tvst-filter-runtime-head">
                    <span class="tvst-filter-row-label">Duración máx.</span>
                    <span class="tvst-filter-runtime-value" id="movies-pending-runtime-label">${escapeHtml(runtimeLabel)}</span>
                </div>
                <div class="tvst-filter-chips tvst-filter-presets" data-filter-group="runtime-preset">
                    ${runtimePresets.map(r => chip(r.label, r.active, 'runtime-preset', r.value)).join('')}
                </div>
                <input
                    type="range"
                    class="tvst-filter-runtime-range"
                    id="movies-pending-runtime-range"
                    min="${sliderMin}"
                    max="${sliderMax}"
                    step="5"
                    value="${sliderValue}"
                    aria-label="Duración máxima en minutos"
                >
                <div class="tvst-filter-runtime-ends">
                    <span>${sliderMin} min</span>
                    <span>Sin límite</span>
                </div>
            </div>
        `;

        const rangeEl = document.getElementById('movies-pending-runtime-range');
        if (rangeEl) {
            rangeEl.addEventListener('input', () => {
                setMoviesPendingMaxRuntime(rangeEl.value, { live: true });
            });
        }
    }

    renderMoviesPendingActiveBar(pending);
}

function toggleMoviesPendingFilters() {
    AppState.moviesPendingFiltersOpen = !AppState.moviesPendingFiltersOpen;
    const filtersEl = document.getElementById('movies-pending-filters');
    const panel = filtersEl?.querySelector('[data-filter-panel]');
    const toggle = filtersEl?.querySelector('[data-filter-toggle]');
    if (filtersEl && panel && toggle) {
        filtersEl.classList.toggle('is-open', AppState.moviesPendingFiltersOpen);
        panel.classList.toggle('hidden', !AppState.moviesPendingFiltersOpen);
        toggle.setAttribute('aria-expanded', String(AppState.moviesPendingFiltersOpen));
        return;
    }
    renderMoviesPendingList();
}

function setMoviesPendingSort(mode) {
    AppState.moviesPendingSort = mode || 'name';
    renderMoviesPendingList();
}

function toggleMoviesPendingGenre(genre) {
    if (!genre || genre === 'all') {
        AppState.moviesPendingGenres = [];
    } else {
        const current = AppState.moviesPendingGenres || [];
        AppState.moviesPendingGenres = current.includes(genre)
            ? current.filter(g => g !== genre)
            : [...current, genre];
    }
    renderMoviesPendingList();
}

function toggleMoviesPendingPlatform(platform) {
    if (!platform || platform === 'all') {
        AppState.moviesPendingPlatforms = [];
    } else {
        const current = AppState.moviesPendingPlatforms || [];
        AppState.moviesPendingPlatforms = current.includes(platform)
            ? current.filter(p => p !== platform)
            : [...current, platform];
    }
    renderMoviesPendingList();
}

function setMoviesPendingMaxRuntime(rawValue, options = {}) {
    const pending = getMoviesPendingBaseList();
    const { sliderMin, sliderMax } = getMoviesPendingRuntimeBounds(pending);
    const value = Number(rawValue);
    if (!Number.isFinite(value) || value >= sliderMax) {
        AppState.moviesPendingMaxRuntime = null;
    } else {
        AppState.moviesPendingMaxRuntime = Math.max(sliderMin, Math.round(value));
    }

    const labelEl = document.getElementById('movies-pending-runtime-label');
    if (labelEl) {
        labelEl.textContent = AppState.moviesPendingMaxRuntime == null
            ? 'Sin límite'
            : `Hasta ${AppState.moviesPendingMaxRuntime} min`;
    }

    document.querySelectorAll('#movies-pending-filters [data-filter-key="runtime-preset"]').forEach(btn => {
        const val = btn.dataset.filterValue;
        const active = val === 'all'
            ? AppState.moviesPendingMaxRuntime == null
            : AppState.moviesPendingMaxRuntime === Number(val);
        btn.classList.toggle('is-active', active);
    });

    const toggleLabel = document.querySelector('#movies-pending-filters [data-filter-toggle-label]');
    if (toggleLabel) {
        const activeCount = getMoviesPendingActiveCount();
        toggleLabel.textContent = activeCount ? `Filtros · ${activeCount}` : 'Filtros';
    }

    if (options.live) {
        renderMoviesPendingActiveBar(pending);
        applyMoviesPendingFilters(pending);
        return;
    }
    renderMoviesPendingList();
}

function pickRandomPendingMovie() {
    clearTimeout(moviesPendingSearchDebounceTimer);
    const searchEl = document.getElementById('movies-pending-search');
    if (searchEl && searchEl.value !== AppState.moviesPendingSearch) {
        AppState.moviesPendingSearch = searchEl.value;
        const pending = getMoviesPendingBaseList();
        renderMoviesPendingActiveBar(pending);
        applyMoviesPendingFilters(pending);
    }

    const container = document.getElementById('movies-pending-list-container');
    const visibleIds = container
        ? [...container.querySelectorAll('.tvst-poster-cell[data-tmdb-id]')]
            .map(el => Number(el.dataset.tmdbId))
            .filter(id => Number.isFinite(id) && id > 0)
        : [];
    const visibleSet = new Set(visibleIds);
    const candidates = visibleSet.size
        ? getMoviesPendingBaseList()
            .filter(movieMatchesPendingFilters)
            .filter(m => visibleSet.has(Number(m.id_tmdb)))
        : [];

    if (!candidates.length) {
        showToast('No hay películas visibles con los filtros actuales', 'info');
        return;
    }

    const pool = candidates.length > 1
        ? candidates.filter(m => Number(m.id_tmdb) !== Number(window.__lastRandomPendingMovieId))
        : candidates;
    const effectivePool = pool.length ? pool : candidates;
    const pick = effectivePool[Math.floor(Math.random() * effectivePool.length)];
    window.__lastRandomPendingMovieId = Number(pick.id_tmdb);

    showToast(`Al azar (${candidates.length} ${candidates.length === 1 ? 'visible' : 'visibles'}): ${pick.titulo || 'Película'}`, 'info');
    openDetail('movie', pick.id_tmdb);
}

function applyMoviesPendingFilters(basePending = null) {
    const container = document.getElementById('movies-pending-list-container');
    if (!container) return;

    const pending = basePending || getMoviesPendingBaseList();
    const filtered = sortMoviesPendingList(pending.filter(movieMatchesPendingFilters));

    container.className = 'tvst-poster-grid';
    if (!pending.length) {
        container.innerHTML = emptyState(
            'film',
            'No hay películas pendientes',
            {
                subtitle: 'Añade películas desde Explorar.',
                actionLabel: 'Explorar',
                actionOnClick: "switchTab('explore')",
            },
        );
    } else if (!filtered.length) {
        container.innerHTML = emptyState('film', 'Ninguna película con estos filtros', {
            subtitle: 'Prueba a cambiar búsqueda, género, plataforma o duración.',
            actionLabel: 'Limpiar filtros',
            actionOnClick: 'resetMoviesPendingFilters()',
        });
    } else {
        container.innerHTML = renderMoviePosterGrid(filtered, { showWatchToggle: true });
    }
}

async function ensureMovieFilterMeta(pending) {
    const missing = pending.filter(m => (
        !attemptedMovieFilterMetaIds.has(m.id_tmdb)
        && (!Array.isArray(m.generos) || !m.generos.length || !(Number(m.runtime) > 0))
    ));
    const fetchMeta = typeof getMovieFilterMeta === 'function'
        ? getMovieFilterMeta
        : (typeof getMovieDetails === 'function' ? getMovieDetails : null);
    if (!missing.length || !fetchMeta) return false;

    let changed = false;
    const batch = missing.slice(0, 12);
    await mapPool(batch, 4, async (movie) => {
        attemptedMovieFilterMetaIds.add(movie.id_tmdb);
        try {
            const details = await fetchMeta(movie.id_tmdb);
            if (Array.isArray(details?.generos) && details.generos.length && !movie.generos?.length) {
                movie.generos = details.generos;
                changed = true;
            }
            if (Number(details?.runtime) > 0 && !(Number(movie.runtime) > 0)) {
                movie.runtime = Number(details.runtime);
                changed = true;
            }
            if (Array.isArray(details?.paises) && !Array.isArray(movie.paises)) {
                movie.paises = [...details.paises];
                changed = true;
            }
            if (details && 'coleccion' in details && movie.coleccion === undefined) {
                movie.coleccion = details.coleccion ?? null;
                changed = true;
            }
            if (!Array.isArray(movie.generos)) movie.generos = [];
        } catch (error) {
            console.warn('[App] Meta filtro película:', movie.titulo, error);
        }
    });
    if (changed) saveLocalData();
    return changed;
}

function getMoviesNeedingRegionalReleaseDate(country = getPreferredProviderCountry()) {
    return AppState.movies.filter((movie) => {
        if (normalizeStatus(movie.estado) === 'completed') return false;
        if (movie.release_date_country === country) return false;
        if (attemptedMovieReleaseSyncKeys.has(`${country}:${movie.id_tmdb}`)) return false;
        const days = getDaysUntilRelease(movie.fecha_estreno);
        return days === null || days >= -30;
    });
}

async function ensureUpcomingMovieReleaseDates() {
    if (window.__seenitMovieReleaseHydrating) return false;
    if (typeof window.getMovieRegionalReleaseDate !== 'function') return false;

    const country = getPreferredProviderCountry();
    const candidates = getMoviesNeedingRegionalReleaseDate(country);
    if (!candidates.length) return false;

    window.__seenitMovieReleaseHydrating = true;
    let dateChanged = false;
    let metaSaved = false;

    try {
        const batch = candidates.slice(0, 20);
        await mapPool(batch, 4, async (movie) => {
            const attemptKey = `${country}:${movie.id_tmdb}`;
            attemptedMovieReleaseSyncKeys.add(attemptKey);
            try {
                const res = await window.getMovieRegionalReleaseDate(movie.id_tmdb, country);
                if (res?.fecha_estreno && res.fecha_estreno !== movie.fecha_estreno) {
                    movie.fecha_estreno = res.fecha_estreno;
                    dateChanged = true;
                }
                if (movie.release_date_country !== country) {
                    movie.release_date_country = country;
                    metaSaved = true;
                }
            } catch (error) {
                console.warn('[App] Fecha estreno regional:', movie.titulo, error);
            }
        });

        if (dateChanged || metaSaved) {
            saveLocalData();
        }
        if (dateChanged) {
            if (AppState.selectedItem?.tipo === 'movie') {
                const updatedSelected = AppState.movies.find(m => m.id_tmdb === AppState.selectedItem.id_tmdb);
                if (updatedSelected) {
                    AppState.selectedItem = { ...updatedSelected, tipo: 'movie' };
                    updateDetailHero(AppState.selectedItem);
                    renderDetailInfo(AppState.selectedItem);
                }
            }
            if (AppState.currentTab === 'movies') {
                renderMoviesView();
            }
        }
        return dateChanged;
    } finally {
        window.__seenitMovieReleaseHydrating = false;
    }
}

function renderMoviesPendingList() {
    const container = document.getElementById('movies-pending-list-container');
    if (!container) return;

    const pending = getMoviesPendingBaseList();
    renderMoviesPendingFilters(pending);
    applyMoviesPendingFilters();

    const country = getPreferredProviderCountry();
    if (getMoviesNeedingRegionalReleaseDate(country).length) {
        void ensureUpcomingMovieReleaseDates();
    }

    // Hidratar géneros/runtime y plataformas en background
    if (!window.__seenitMoviesFilterMetaHydrating) {
        const needsMeta = pending.some(m => (
            !attemptedMovieFilterMetaIds.has(m.id_tmdb)
            && (!Array.isArray(m.generos) || !m.generos.length || !(Number(m.runtime) > 0))
        ));
        const needsProviders = pending.some(m => (
            !Array.isArray(m.watch_providers)
            && !failedProviderFetchKeys.has(`movie:${m.id_tmdb}`)
        ));
        if (needsMeta || needsProviders) {
            window.__seenitMoviesFilterMetaHydrating = true;
            void (async () => {
                try {
                    let shouldRerender = false;
                    if (needsMeta) {
                        shouldRerender = (await ensureMovieFilterMeta(pending)) || shouldRerender;
                    }
                    if (needsProviders) {
                        let guard = 0;
                        while (
                            guard < 10
                            && AppState.movies.some(m => !Array.isArray(m.watch_providers) && !failedProviderFetchKeys.has(`movie:${m.id_tmdb}`))
                        ) {
                            const { fetchedCount } = await ensureProvidersForLibrary('movie');
                            if (fetchedCount > 0) shouldRerender = true;
                            if (fetchedCount === 0) break;
                            guard += 1;
                        }
                    }
                    if (shouldRerender
                        && AppState.currentTab === 'movies'
                        && AppState.currentMoviesSubTab === 'pending-list') {
                        renderMoviesPendingList();
                    }
                } finally {
                    window.__seenitMoviesFilterMetaHydrating = false;
                }
            })();
        }
    }
}

function toLocalDateKey(dateObj) {
    if (!(dateObj instanceof Date) || Number.isNaN(dateObj.getTime())) return '';
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function getUpcomingWeekDates(weekOffset = 0) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dow = today.getDay(); // 0=Dom..6=Sab
    const diffToMonday = dow === 0 ? -6 : 1 - dow;
    const monday = new Date(today);
    monday.setDate(today.getDate() + diffToMonday + (Number(weekOffset) || 0) * 7);
    const days = [];
    for (let i = 0; i < 7; i += 1) {
        const d = new Date(monday);
        d.setDate(monday.getDate() + i);
        days.push(d);
    }
    return days;
}

function getUpcomingCalendarState(kind) {
    return kind === 'movies' ? AppState.upcomingMoviesCal : AppState.upcomingSeriesCal;
}

function renderUpcomingMiniCalendarHtml(kind, countsByDate, calState) {
    const safeKind = kind === 'movies' ? 'movies' : 'series';
    const weekOffset = Math.max(0, Number(calState?.weekOffset) || 0);
    const selectedDate = calState?.selectedDate || null;
    const weekDates = getUpcomingWeekDates(weekOffset);
    const todayKey = toLocalDateKey(new Date());
    const dowLabels = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

    const startLabel = weekDates[0].toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
    const endLabel = weekDates[6].toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });

    let weekTotal = 0;
    for (const d of weekDates) {
        weekTotal += countsByDate.get(toLocalDateKey(d)) || 0;
    }

    const sortedAllDates = [...countsByDate.keys()].filter(k => k >= todayKey).sort();
    const nextFutureDate = sortedAllDates.find(k => k > toLocalDateKey(weekDates[6])) || sortedAllDates[0] || null;

    const daysHtml = weekDates.map((d, idx) => {
        const dateKey = toLocalDateKey(d);
        const count = countsByDate.get(dateKey) || 0;
        const isToday = dateKey === todayKey;
        const isPast = dateKey < todayKey;
        const isSelected = selectedDate === dateKey;
        const classes = [
            'tvst-minical-day',
            isToday ? 'is-today' : '',
            isPast ? 'is-past' : '',
            count > 0 ? 'has-events' : '',
            isSelected ? 'is-selected' : '',
        ].filter(Boolean).join(' ');
        const fullLabel = d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' });
        const indicator = count > 1
            ? `<span class="tvst-minical-badge">${count}</span>`
            : `<span class="tvst-minical-dot"></span>`;
        return `
            <button type="button" class="${classes}" onclick="selectUpcomingCalendarDate('${safeKind}', '${dateKey}')" aria-label="${escapeHtml(fullLabel)}${count ? `, ${count} estreno(s)` : ''}">
                <span class="tvst-minical-dow">${dowLabels[idx]}</span>
                <span class="tvst-minical-num">${d.getDate()}</span>
                ${indicator}
            </button>
        `;
    }).join('');

    let footerHtml = '';
    if (selectedDate) {
        const parsed = new Date(`${selectedDate}T00:00:00`);
        const selLabel = Number.isNaN(parsed.getTime())
            ? selectedDate
            : parsed.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
        const selCount = countsByDate.get(selectedDate) || 0;
        footerHtml = `
            <div class="tvst-minical-footer">
                <span>Mostrando <strong>${escapeHtml(selLabel)}</strong> · ${selCount} ${selCount === 1 ? 'estreno' : 'estrenos'}</span>
                <button type="button" class="tvst-minical-footer-btn" onclick="selectUpcomingCalendarDate('${safeKind}', null)">Ver todos</button>
            </div>
        `;
    } else if (weekTotal === 0 && nextFutureDate) {
        footerHtml = `
            <div class="tvst-minical-footer">
                <span>Sin estrenos esta semana · próximo el ${escapeHtml(formatAirDateShort(nextFutureDate))}</span>
                <button type="button" class="tvst-minical-footer-btn" onclick="jumpToUpcomingCalendarDate('${safeKind}', '${escapeHtml(nextFutureDate)}')">Ir</button>
            </div>
        `;
    }

    const weekCountLabel = weekTotal > 0
        ? `${weekTotal} ${weekTotal === 1 ? 'estreno esta semana' : 'estrenos esta semana'}`
        : 'Sin estrenos esta semana';

    return `
        <section class="tvst-minical" aria-label="Minicalendario de estrenos">
            <div class="tvst-minical-head">
                <div class="tvst-minical-title-wrap">
                    <span class="tvst-minical-range">${escapeHtml(startLabel)} – ${escapeHtml(endLabel)}</span>
                    <span class="tvst-minical-count">${escapeHtml(weekCountLabel)}</span>
                </div>
                <div class="tvst-minical-nav">
                    ${(weekOffset > 0 || selectedDate)
                        ? `<button type="button" class="tvst-minical-reset" onclick="resetUpcomingCalendar('${safeKind}')">Hoy</button>`
                        : ''}
                    <button type="button" class="tvst-minical-nav-btn" onclick="shiftUpcomingCalendarWeek('${safeKind}', -1)" ${weekOffset <= 0 ? 'disabled' : ''} aria-label="Semana anterior">
                        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M15 18l-6-6 6-6"/></svg>
                    </button>
                    <button type="button" class="tvst-minical-nav-btn" onclick="shiftUpcomingCalendarWeek('${safeKind}', 1)" aria-label="Semana siguiente">
                        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M9 18l6-6-6-6"/></svg>
                    </button>
                </div>
            </div>
            <div class="tvst-minical-grid">${daysHtml}</div>
            ${footerHtml}
        </section>
    `;
}

function rerenderUpcomingByKind(kind) {
    if (kind === 'movies') {
        renderMoviesUpcomingList();
        return;
    }
    const container = document.getElementById('upcoming-list-container');
    if (container && Array.isArray(AppState.timelineUpcomingCache?.items)) {
        paintUpcomingSeriesView(AppState.timelineUpcomingCache.items, container);
    } else {
        void renderUpcomingList();
    }
}

function shiftUpcomingCalendarWeek(kind, delta) {
    const cal = getUpcomingCalendarState(kind);
    cal.weekOffset = Math.max(0, (Number(cal.weekOffset) || 0) + (Number(delta) || 0));
    rerenderUpcomingByKind(kind);
}

function selectUpcomingCalendarDate(kind, dateKey) {
    const cal = getUpcomingCalendarState(kind);
    if (!dateKey || cal.selectedDate === dateKey) {
        cal.selectedDate = null;
    } else {
        cal.selectedDate = String(dateKey).slice(0, 10);
    }
    rerenderUpcomingByKind(kind);
}

function resetUpcomingCalendar(kind) {
    const cal = getUpcomingCalendarState(kind);
    cal.weekOffset = 0;
    cal.selectedDate = null;
    rerenderUpcomingByKind(kind);
}

function jumpToUpcomingCalendarDate(kind, dateKey) {
    const cal = getUpcomingCalendarState(kind);
    const target = new Date(`${String(dateKey).slice(0, 10)}T00:00:00`);
    if (Number.isNaN(target.getTime())) return;
    const baseMonday = getUpcomingWeekDates(0)[0];
    const targetDow = target.getDay();
    const targetMonday = new Date(target);
    targetMonday.setDate(target.getDate() + (targetDow === 0 ? -6 : 1 - targetDow));
    const diffWeeks = Math.max(0, Math.round((targetMonday - baseMonday) / (7 * 86400000)));
    cal.weekOffset = diffWeeks;
    cal.selectedDate = String(dateKey).slice(0, 10);
    rerenderUpcomingByKind(kind);
}

function renderMoviesUpcomingList() {
    const container = document.getElementById('movies-upcoming-list-container');
    if (!container) return;

    const country = getPreferredProviderCountry();
    if (getMoviesNeedingRegionalReleaseDate(country).length) {
        void ensureUpcomingMovieReleaseDates();
    }

    const upcoming = AppState.movies
        .filter(movie => normalizeStatus(movie.estado) !== 'completed')
        .filter(movie => {
            const days = getDaysUntilRelease(movie.fecha_estreno);
            return days !== null && days > 0;
        })
        .sort((a, b) => (a.fecha_estreno || '9999-12-31').localeCompare(b.fecha_estreno || '9999-12-31'));

    if (!upcoming.length) {
        container.innerHTML = emptyState(
            'calendar',
            'Sin estrenos próximos',
            {
                subtitle: 'Cuando añadas películas pendientes con fecha, aparecerán aquí.',
                actionLabel: 'Explorar',
                actionOnClick: "switchTab('explore')",
            },
        );
        return;
    }

    const countsByDate = new Map();
    for (const movie of upcoming) {
        const key = String(movie.fecha_estreno || '').slice(0, 10);
        if (key) countsByDate.set(key, (countsByDate.get(key) || 0) + 1);
    }

    const calEnabled = isUpcomingMiniCalendarEnabled();
    const calHtml = calEnabled ? renderUpcomingMiniCalendarHtml('movies', countsByDate, AppState.upcomingMoviesCal) : '';
    const selectedDate = calEnabled ? AppState.upcomingMoviesCal?.selectedDate : null;
    const visibleMovies = selectedDate
        ? upcoming.filter(m => String(m.fecha_estreno || '').slice(0, 10) === selectedDate)
        : upcoming;

    if (!visibleMovies.length) {
        container.innerHTML = calHtml + emptyState(
            'calendar',
            'Sin estrenos este día',
            {
                subtitle: 'No hay películas pendientes programadas para la fecha seleccionada.',
                actionLabel: 'Ver todos los estrenos',
                actionOnClick: "selectUpcomingCalendarDate('movies', null)",
            },
        );
        return;
    }

    const grouped = visibleMovies.reduce((acc, movie) => {
        const label = formatUpcomingDateLabel(movie.fecha_estreno);
        if (!acc[label]) acc[label] = [];
        acc[label].push(movie);
        return acc;
    }, {});

    const labels = Object.keys(grouped).sort((a, b) => {
        const dateA = grouped[a][0].fecha_estreno || '9999-12-31';
        const dateB = grouped[b][0].fecha_estreno || '9999-12-31';
        return dateA.localeCompare(dateB);
    });

    container.innerHTML = calHtml + labels.map(label => `
        <section class="mb-4">
            <div class="tvst-day-capsule-wrap"><span class="tvst-day-capsule">${label}</span></div>
            <div class="tvst-poster-grid">${renderMoviePosterGrid(grouped[label], { showCountdown: true })}</div>
        </section>
    `).join('');
}

function formatUpcomingDateLabel(dateString) {
    if (!dateString) return 'MÁS TARDE';

    const dateOnly = String(dateString).slice(0, 10);
    const target = new Date(`${dateOnly}T00:00:00`);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const diffDays = Math.round((target - today) / 86400000);
    if (diffDays === 0) return 'HOY';
    if (diffDays === 1) return 'MAÑANA';

    const weekdays = ['DOMINGO', 'LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO'];
    if (diffDays > 1 && diffDays <= 7) return weekdays[target.getDay()];

    return 'MÁS TARDE';
}

function getDaysUntilAir(dateString) {
    if (!dateString) return null;
    const dateOnly = String(dateString).slice(0, 10);
    const target = new Date(`${dateOnly}T00:00:00`);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.round((target - today) / 86400000);
}

function formatAirDateShort(airDate) {
    if (!airDate) return '—';
    const dateOnly = String(airDate).slice(0, 10);
    const parsed = new Date(`${dateOnly}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return dateOnly;
    return parsed.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
}

function getAirTimeMeta(airDate, bucketLabel) {
    if (bucketLabel === 'MÁS TARDE') {
        const days = getDaysUntilAir(airDate);
        if (days == null) {
            return { text: formatAirDateShort(airDate), className: 'tvst-air-time is-date' };
        }
        const text = days === 1 ? 'En 1 día' : `En ${Math.max(1, days)} días`;
        return { text, className: 'tvst-air-time is-days', sub: formatAirDateShort(airDate) };
    }

    if (!airDate) return { text: '—', className: 'tvst-air-time' };

    // Hora real si TMDB la trae; si no, fecha de emisión
    if (String(airDate).length > 10) {
        try {
            const parsed = new Date(airDate);
            if (!Number.isNaN(parsed.getTime())) {
                return {
                    text: parsed.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
                    className: 'tvst-air-time is-clock',
                    sub: formatAirDateShort(airDate),
                };
            }
        } catch { /* fall through */ }
    }

    return { text: formatAirDateShort(airDate), className: 'tvst-air-time is-date' };
}

function getDaysSinceAir(airDate) {
    if (!airDate) return 0;
    const dateOnly = String(airDate).slice(0, 10);
    const aired = new Date(`${dateOnly}T00:00:00`);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.round((today - aired) / 86400000);
}

function getEpisodeWatchedAt(show, episodeId) {
    return show?.capitulos_vistos_fecha?.[episodeId] || null;
}

function recordEpisodesWatched(show, episodeIds) {
    if (!show) return;
    if (!show.capitulos_vistos_fecha || typeof show.capitulos_vistos_fecha !== 'object') {
        show.capitulos_vistos_fecha = {};
    }
    const now = new Date().toISOString();
    episodeIds.forEach(id => {
        if (!id) return;
        show.capitulos_vistos_fecha[id] = now;
    });
    if (episodeIds.length > 0) {
        recordGamificationEpisodeActivity(show, episodeIds.length);
    }
}

function clearEpisodeWatchedRecord(show, episodeId) {
    if (!show || !episodeId) return;
    if (show.capitulos_vistos_fecha) {
        delete show.capitulos_vistos_fecha[episodeId];
    }
    if (show.capitulos_visionados) {
        delete show.capitulos_visionados[episodeId];
    }
}

function getShowLastWatchActivity(show) {
    const dates = show?.capitulos_vistos_fecha ? Object.values(show.capitulos_vistos_fecha) : [];
    if (!dates.length) return null;
    return dates.sort((a, b) => b.localeCompare(a))[0];
}

function getDaysSinceWatchActivity(isoDate) {
    if (!isoDate) return Infinity;
    const watched = new Date(isoDate);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    watched.setHours(0, 0, 0, 0);
    return Math.round((today - watched) / 86400000);
}

/** Serie en «continuar» si avanzó capítulos, tuvo boost, o el siguiente episodio se emitió hace ≤14 días. */
function isContinueBoostFresh(show) {
    const days = getInactivityDays();
    return Boolean(show?.continueBoostAt && getDaysSinceWatchActivity(show.continueBoostAt) <= days);
}

function isRecentlyAiredEpisode(episode) {
    if (!episode?.air_date) return false;
    const days = getDaysSinceAir(episode.air_date);
    return Number.isFinite(days) && days >= 0 && days <= getInactivityDays();
}

function applyContinueBoost(show, reason = '') {
    if (!show || isContinueBoostFresh(show)) return false;
    show.continueBoostAt = nowIso();
    touchUpdatedAt(show);
    if (reason) console.log('[App] continueBoost:', show.titulo || show.id_tmdb, reason);
    return true;
}

function isShowInContinueSection(show, nextEpisode = null) {
    const lastActivity = getShowLastWatchActivity(show);
    if (!lastActivity) {
        const watched = show?.capitulos_vistos?.length || 0;
        return watched === 0;
    }
    return getDaysSinceWatchActivity(lastActivity) <= getInactivityDays();
}

function bumpPendingHistoryAfterWatch() {
    if (AppState.currentTab !== 'series' || AppState.currentSubTab !== 'pending-list') return;
    // Mantener ancla en "Ver a continuación"; el episodio recién visto queda arriba en historial
    const current = AppState.timelineHistoryVisible['pending-list'] || 0;
    AppState.timelineHistoryVisible['pending-list'] = Math.max(current, 1);
}

function getEpisodeBadges(show, episode, allAiredEpisodes) {
    const badges = [];
    const isUnwatched = !isEpisodeConsumed(show, episode.id);
    const orderedAired = [...(allAiredEpisodes || [])].sort((a, b) => {
        if (a.seasonNumber !== b.seasonNumber) return a.seasonNumber - b.seasonNumber;
        return a.episodeNumber - b.episodeNumber;
    });
    const lastAiredSeries = orderedAired.length ? orderedAired[orderedAired.length - 1] : null;
    const isLastOfSeries = lastAiredSeries?.id === episode.id;

    if (episode.air_date) {
        const daysSince = getDaysSinceAir(episode.air_date);
        if (daysSince >= 0 && daysSince <= 7 && isUnwatched) {
            badges.push({ label: 'Nuevo', className: 'tvst-badge tvst-badge--new' });
        }
    }

    if (isLastOfSeries && isUnwatched) {
        badges.push({ label: 'Último', className: 'tvst-badge tvst-badge--last' });
    }

    return badges;
}

function createEpisodeCardMarkup({
    show,
    episode,
    variant = 'pending',
    allAiredEpisodes = [],
    remainingCount = 0,
    showAction = false,
    airMeta = '',
}) {
    const badges = (variant === 'pending' || variant === 'upcoming')
        ? getEpisodeBadges(show, episode, allAiredEpisodes)
        : [];
    const episodeCode = formatEpisodeLabel(episode.seasonNumber, episode.episodeNumber);
    const poster = show.portada
        ? `<img src="${show.portada}" alt="">`
        : `<div class="tvst-poster-fallback">${UI_ICONS.tv}</div>`;

    let rightSide = '';
    const watchCount = getEpisodeWatchCount(show, episode.id);
    const isEpWatched = watchCount > 0;
    if (showAction) {
        const sourceArg = variant === 'pending' ? ", 'pending-list'" : '';
        rightSide = `<button type="button" class="tvst-check-btn${isEpWatched ? ' is-watched' : ''}${watchCount >= 2 ? ' has-repeat' : ''}" onclick="event.stopPropagation(); toggleEpisode(${show.id_tmdb}, '${escapeHtml(String(episode.id || ''))}'${sourceArg})" aria-label="${isEpWatched ? (watchCount >= 2 ? `Visto ${watchCount} veces` : 'Opciones de episodio visto') : 'Marcar visto'}">${getEpisodeCheckCellHtml(watchCount)}</button>`;
    } else if (variant === 'history') {
        const histCount = Math.max(1, watchCount);
        rightSide = `<button type="button" class="tvst-check-btn is-watched${histCount >= 2 ? ' has-repeat' : ''}" onclick="event.stopPropagation(); toggleEpisode(${show.id_tmdb}, '${escapeHtml(String(episode.id || ''))}', 'pending-list')" aria-label="${histCount >= 2 ? `Visto ${histCount} veces` : 'Opciones de episodio visto'}">${getEpisodeCheckCellHtml(histCount)}</button>`;
    } else if (airMeta) {
        const meta = typeof airMeta === 'object'
            ? airMeta
            : { text: airMeta, className: 'tvst-air-time' };
        rightSide = `<div class="tvst-row-meta">
            <span class="${escapeHtml(meta.className || 'tvst-air-time')}">${escapeHtml(meta.text || '')}</span>
            ${meta.sub ? `<span class="tvst-air-sub">${escapeHtml(meta.sub)}</span>` : ''}
        </div>`;
    }

    const showProgress = variant === 'pending' ? getShowProgressInfo(show) : null;
    const hasSeriesProgress = Boolean(showProgress && showProgress.airedCount > 0);
    const seriesProgressBarHtml = hasSeriesProgress ? `
        <div class="tvst-episode-row-progress" aria-label="Progreso de la serie: ${Number(showProgress.progress) || 0}%">
            <div class="tvst-progress-track">
                <div class="tvst-progress-fill ${escapeHtml(showProgress.colorClass)}" style="width:${Number(showProgress.progress) || 0}%"></div>
            </div>
            <span class="tvst-episode-row-progress-label">${Number(showProgress.progress) || 0}%</span>
        </div>` : '';

    const epIdAttr = escapeHtml(String(episode.id || ''));
    const hideSpoiler = shouldMaskEpisodeSpoilers(show, episode.id);
    const epTitleMarkup = episode.name
        ? (hideSpoiler
            ? `<p class="tvst-episode-title tvst-spoiler-mask">Título oculto</p>`
            : `<p class="tvst-episode-title">${escapeHtml(episode.name)}</p>`)
        : '';
    return `
        <article class="tvst-episode-row${variant === 'history' ? ' is-history' : ''}${normalizeStatus(show.estado) === 'standby' ? ' is-standby' : ''}${hasSeriesProgress ? ' has-series-progress' : ''}"
            data-show-id="${show.id_tmdb}"
            data-episode-id="${epIdAttr}"
            onclick="openEpisodeDetail(${show.id_tmdb}, '${epIdAttr}')"
            onkeydown="handleEpisodeRowKeydown(event, ${show.id_tmdb}, '${epIdAttr}')"
            role="button" tabindex="0">
            <div class="tvst-episode-poster">${poster}</div>
            <div class="tvst-episode-body">
                <a href="#" onclick="event.stopPropagation(); openDetail('tv', ${show.id_tmdb});return false;" class="tvst-show-pill"><span>${escapeHtml(show.titulo || 'Sin título')}</span>${UI_ICONS.chevronRight}</a>
                <div class="tvst-episode-code-row">
                    <span class="tvst-episode-code">${escapeHtml(episodeCode)}</span>
                    ${remainingCount > 0 ? `<span class="tvst-remaining">+${remainingCount}</span>` : ''}
                </div>
                ${epTitleMarkup}
                ${badges.length ? `<div class="tvst-badges">${badges.map(b => `<span class="${escapeHtml(b.className)}">${escapeHtml(b.label)}</span>`).join('')}</div>` : ''}
            </div>
            ${rightSide}
            ${seriesProgressBarHtml}
        </article>`;
}

function handleEpisodeRowKeydown(event, showId, episodeId) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    openEpisodeDetail(showId, episodeId);
}

function getAppScrollEl() {
    return document.querySelector('.tvst-main');
}

function getScrollTop() {
    const el = getAppScrollEl();
    return el ? el.scrollTop : window.scrollY;
}

function setScrollTop(top, behavior = 'auto') {
    const el = getAppScrollEl();
    const scrollBehavior = behavior === 'smooth' ? 'smooth' : 'auto';
    if (el) {
        el.scrollTo({ top: Math.max(0, top), behavior: scrollBehavior });
    } else {
        window.scrollTo({ top: Math.max(0, top), behavior: scrollBehavior });
    }
}

function scrollByDelta(delta) {
    const el = getAppScrollEl();
    if (el) el.scrollBy(0, delta);
    else window.scrollBy(0, delta);
}

function scrollElementToStart(targetEl, behavior = 'auto') {
    const container = getAppScrollEl();
    if (!targetEl) return;
    if (container) {
        const top = targetEl.getBoundingClientRect().top
            - container.getBoundingClientRect().top
            + container.scrollTop;
        container.scrollTo({
            top: Math.max(0, top),
            behavior: behavior === 'smooth' ? 'smooth' : 'auto',
        });
    } else {
        targetEl.scrollIntoView({ behavior: behavior === 'smooth' ? 'smooth' : 'auto', block: 'start' });
    }
}

function scrollAnchorIntoView(anchorEl, stickyOffset, behavior = 'auto') {
    const container = getAppScrollEl();
    if (!anchorEl) return;
    const scrollBehavior = behavior === 'smooth' ? 'smooth' : 'auto';
    if (container) {
        const top = anchorEl.getBoundingClientRect().top
            - container.getBoundingClientRect().top
            + container.scrollTop
            - stickyOffset;
        container.scrollTo({ top: Math.max(0, top), behavior: scrollBehavior });
    } else {
        const top = anchorEl.getBoundingClientRect().top + window.scrollY - stickyOffset;
        window.scrollTo({ top: Math.max(0, top), behavior: scrollBehavior });
    }
}

function getTimelineStickyOffset() {
    const raw = getComputedStyle(document.documentElement)
        .getPropertyValue('--tvst-subnav-h')
        .trim();
    if (!raw) return 48;
    if (raw.endsWith('rem')) {
        const rem = parseFloat(raw);
        const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
        return (Number.isFinite(rem) ? rem : 3) * rootPx;
    }
    const px = parseFloat(raw);
    return Number.isFinite(px) ? px : 48;
}

function getPendingListContentAboveAnchor() {
    const list = document.getElementById('pending-list-container');
    const anchor = list?.querySelector('[data-timeline-anchor="pending-list"]');
    if (!list || !anchor) return 0;
    let above = 0;
    for (const child of list.children) {
        if (child === anchor) break;
        above += child.offsetHeight;
    }
    return above;
}

function clearTimelineAnchorTimers() {
    if (Array.isArray(window.__seenitAnchorTimers)) {
        window.__seenitAnchorTimers.forEach(id => clearTimeout(id));
    }
    window.__seenitAnchorTimers = [];
}

/**
 * Posiciona «Ver a continuación» bajo el subnav.
 * Mide el bloque encima del ancla y resta el offset sticky del subnav
 * para que el hint quede fuera del viewport hasta deslizar hacia arriba.
 */
function resetPendingListScroll() {
    clearTimelineAnchorTimers();
    if (pendingAnchorObserver) {
        pendingAnchorObserver.disconnect();
        pendingAnchorObserver = null;
    }
    window.__seenitHistoryLoadReady = false;
    pendingAnchorScrollGeneration += 1;
    const generation = pendingAnchorScrollGeneration;

    syncMobileChromeHeights();

    const apply = () => {
        if (generation !== pendingAnchorScrollGeneration) return;
        if (AppState.currentTab !== 'series' || AppState.currentSubTab !== 'pending-list') return;
        const above = getPendingListContentAboveAnchor();
        const stickyOffset = getTimelineStickyOffset();
        const top = Math.max(0, above - stickyOffset);
        setScrollTop(top, 'auto');
        window.__seenitLastScrollY = top;
    };

    apply();
    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            apply();
            if (generation !== pendingAnchorScrollGeneration) return;
            window.__seenitHistoryLoadReady = true;
        });
    });
}

function anchorTimelineToNow(tabKey, behavior = 'auto') {
    const anchor = document.querySelector(`[data-timeline-anchor="${tabKey}"]`);
    if (!anchor) return;

    clearTimelineAnchorTimers();
    if (pendingAnchorObserver) {
        pendingAnchorObserver.disconnect();
        pendingAnchorObserver = null;
    }
    window.__seenitHistoryLoadReady = false;

    const generation = ++pendingAnchorScrollGeneration;

    const scroll = () => {
        if (AppState.currentTab !== 'series' || AppState.currentSubTab !== 'pending-list') return;
        if (generation !== pendingAnchorScrollGeneration) return;
        if (!document.querySelector(`[data-timeline-anchor="${tabKey}"]`)) return;
        syncMobileChromeHeights();
        const above = getPendingListContentAboveAnchor();
        const stickyOffset = getTimelineStickyOffset();
        const top = Math.max(0, above - stickyOffset);
        setScrollTop(top, behavior);
        window.__seenitLastScrollY = top;
    };

    scroll();
    requestAnimationFrame(() => {
        requestAnimationFrame(scroll);
    });
    window.__seenitAnchorTimers.push(setTimeout(() => {
        scroll();
        window.__seenitHistoryLoadReady = true;
        window.__seenitLastScrollY = getScrollTop();
    }, 100));
}

function attachPendingAnchorResizeObserver(tabKey, generation) {
    const container = document.getElementById('pending-list-container');
    if (!container || typeof ResizeObserver === 'undefined') return;

    let lastHeight = container.offsetHeight;
    let resizeScrollDone = false;

    pendingAnchorObserver = new ResizeObserver(() => {
        if (generation !== pendingAnchorScrollGeneration) {
            pendingAnchorObserver?.disconnect();
            pendingAnchorObserver = null;
            return;
        }
        if (AppState.currentTab !== 'series' || AppState.currentSubTab !== 'pending-list') return;
        const newHeight = container.offsetHeight;
        if (Math.abs(newHeight - lastHeight) < 2) return;
        lastHeight = newHeight;
        if (resizeScrollDone) return;
        resizeScrollDone = true;

        const el = document.querySelector(`[data-timeline-anchor="${tabKey}"]`);
        if (!el) return;
        const stickyOffset = getTimelineStickyOffset();
        scrollAnchorIntoView(el, stickyOffset, 'auto');
        window.__seenitHistoryLoadReady = true;
        window.__seenitLastScrollY = getScrollTop();
        pendingAnchorObserver?.disconnect();
        pendingAnchorObserver = null;
    });

    pendingAnchorObserver.observe(container);
}

function scrollToNowAnchor() {
    if (AppState.currentTab === 'series' && AppState.currentSubTab === 'upcoming') {
        const upcoming = document.getElementById('upcoming-list-container');
        if (upcoming) scrollElementToStart(upcoming, 'smooth');
        return;
    }
    window.__seenitHistoryLoadReady = false;
    anchorTimelineToNow('pending-list', 'smooth');
}

function handleTimelineScroll() {
    if (AppState.currentTab !== 'series' || AppState.currentSubTab !== 'pending-list') return;
    if (!window.__seenitHistoryLoadReady) return;

    const y = getScrollTop();
    const lastY = window.__seenitLastScrollY ?? y;
    const scrollingUp = y < lastY - 2;
    window.__seenitLastScrollY = y;

    // Solo cargar historial al subir hacia el borde superior
    if (scrollingUp && y < 120) {
        loadMorePendingHistory();
    }
}

function loadMorePendingHistory() {
    const tabKey = 'pending-list';
    const cache = AppState.timelineHistoryCache[tabKey];
    if (!cache?.length || window.__seenitLoadingMoreHistory) return;

    const currentCount = AppState.timelineHistoryVisible[tabKey] || 0;
    if (currentCount >= cache.length) return;

    window.__seenitLoadingMoreHistory = true;
    const anchor = document.querySelector(`[data-timeline-anchor="${tabKey}"]`);
    const anchorOffset = anchor ? anchor.getBoundingClientRect().top : 0;
    const step = currentCount === 0 ? Math.min(10, cache.length) : 8;
    AppState.timelineHistoryVisible[tabKey] = Math.min(currentCount + step, cache.length);

    try {
        paintPendingTimeline({ preserveAnchor: true, anchorOffset });
    } finally {
        window.__seenitLoadingMoreHistory = false;
    }
}

function attachPendingHistoryObserver() {
    if (window.__seenitPendingHistoryObserver) {
        window.__seenitPendingHistoryObserver.disconnect();
        window.__seenitPendingHistoryObserver = null;
    }

    const sentinel = document.getElementById('pending-history-sentinel');
    if (!sentinel) return;

    window.__seenitPendingHistoryObserver = new IntersectionObserver((entries) => {
        if (!window.__seenitHistoryLoadReady) return;
        if (entries.some(e => e.isIntersecting)) {
            loadMorePendingHistory();
        }
    }, { root: null, rootMargin: '40px', threshold: 0 });

    window.__seenitPendingHistoryObserver.observe(sentinel);
}

function attachTimelineScrollPersistence() {
    if (window.__seenitTimelineListenerAttached) return;
    const scrollEl = getAppScrollEl();
    const target = scrollEl || window;
    target.addEventListener('scroll', handleTimelineScroll, { passive: true });
    window.__seenitTimelineListenerAttached = true;
}

function preserveAnchorAfterHistoryLoad(tabKey, previousOffset) {
    const anchor = document.querySelector(`[data-timeline-anchor="${tabKey}"]`);
    if (!anchor || previousOffset === undefined) return;
    const newOffset = anchor.getBoundingClientRect().top;
    const delta = newOffset - previousOffset;
    if (Math.abs(delta) > 1) {
        scrollByDelta(delta);
    }
}

function sortPendingEntries(a, b) {
    const titleCompare = (a.show.titulo || '').localeCompare(b.show.titulo || '', 'es', { sensitivity: 'base' });
    if (titleCompare !== 0) return titleCompare;
    return (a.episode.air_date || '9999-12-31').localeCompare(b.episode.air_date || '9999-12-31');
}

function sortHistoryEntries(a, b) {
    const watchedAtA = getEpisodeWatchedAt(a.show, a.episode.id);
    const watchedAtB = getEpisodeWatchedAt(b.show, b.episode.id);
    if (watchedAtA && watchedAtB && watchedAtA !== watchedAtB) {
        return watchedAtA.localeCompare(watchedAtB);
    }
    if (watchedAtA && !watchedAtB) return 1;
    if (!watchedAtA && watchedAtB) return -1;
    const dateA = a.episode.air_date || '9999-12-31';
    const dateB = b.episode.air_date || '9999-12-31';
    if (dateA !== dateB) return dateA.localeCompare(dateB);
    return (a.episode.seasonNumber || 0) - (b.episode.seasonNumber || 0)
        || (a.episode.episodeNumber || 0) - (b.episode.episodeNumber || 0);
}

function paintPendingTimeline(options = {}) {
    const container = document.getElementById('pending-list-container');
    if (!container) return;

    const pendingEpisodes = [
        ...(AppState.timelinePendingCache.continueWatching || []),
        ...(AppState.timelinePendingCache.staleWatching || []),
    ];
    const historyEpisodes = AppState.timelineHistoryCache['pending-list'] || [];
    const continueWatching = AppState.timelinePendingCache.continueWatching || [];
    const staleWatching = AppState.timelinePendingCache.staleWatching || [];

    // Historial solo al hacer scroll hacia arriba; al entrar visible = 0 → «Ver a continuación»
    const historyVisibleCount = Math.min(
        AppState.timelineHistoryVisible['pending-list'] || 0,
        historyEpisodes.length,
    );
    AppState.timelineHistoryVisible['pending-list'] = historyVisibleCount;
    const visibleHistory = historyVisibleCount > 0
        ? historyEpisodes.slice(-historyVisibleCount)
        : [];
    const hasMoreHistory = historyEpisodes.length > historyVisibleCount;

    if (pendingEpisodes.length === 0 && historyEpisodes.length === 0) {
        if (options.loadingHistory) {
            container.innerHTML = renderSkeletonList(4, 'episodes');
            return;
        }
        container.innerHTML = emptyState(
            'check',
            'Todo al día',
            { subtitle: 'No hay episodios pendientes por ver.' },
        );
        return;
    }

    const renderPendingCards = (items) => items.map(({ show, episode, airedEpisodes, remainingCount }) => createEpisodeCardMarkup({
        show, episode, variant: 'pending', allAiredEpisodes: airedEpisodes, remainingCount, showAction: true,
    })).join('');

    const historyBlock = visibleHistory.length
        ? `
            ${hasMoreHistory ? `
                <div id="pending-history-sentinel" class="tvst-history-sentinel" aria-hidden="true">
                    <span class="tvst-history-pull-label">Cargar más historial</span>
                </div>
            ` : ''}
            ${visibleHistory.map(({ show, episode, airedEpisodes }) => createEpisodeCardMarkup({
                show, episode, variant: 'history', allAiredEpisodes: airedEpisodes || [], showAction: false,
            })).join('')}
        `
        : `
            <div class="tvst-history-pull is-empty" aria-hidden="true">
                ${hasMoreHistory ? '<span class="tvst-history-pull-label">Desliza hacia arriba para el historial</span>' : ''}
            </div>
        `;

    container.className = 'tvst-episode-list';
    container.innerHTML = `
        ${historyBlock}
        <div data-timeline-anchor="pending-list" class="tvst-timeline-marker">Ver a continuación</div>
        ${continueWatching.length
            ? renderPendingCards(continueWatching)
            : emptyState('episodes', options.loadingPending ? 'Cargando pendientes...' : 'No hay episodios recientes por ver')}
        ${staleWatching.length ? `
            <div class="tvst-timeline-marker">Sin ver por un tiempo</div>
            ${renderPendingCards(staleWatching)}
        ` : ''}
        <div class="tvst-timeline-spacer" aria-hidden="true"></div>
    `;

    attachTimelineScrollPersistence();
    attachPendingHistoryObserver();

    if (options.preserveAnchor) {
        preserveAnchorAfterHistoryLoad('pending-list', options.anchorOffset);
    } else if (!options.skipAnchor) {
        resetPendingListScroll();
    }
}

async function buildWatchingPendingEntries(watchingShows) {
    const results = await mapPool(watchingShows, TIMELINE_FETCH_CONCURRENCY, async (show) => {
        // Boost / reopen: forzar meta e invalidar caché de temporadas (puede estar vacía/vieja)
        if (isContinueBoostFresh(show)) {
            await ensureShowSeasonMeta(show, { force: true });
            invalidateOrderedEpisodesCache(show.id_tmdb);
        } else {
            await ensureShowSeasonMeta(show);
        }

        const watchedSeasons = getWatchedSeasonNumbers(show).filter(n => Number(n) > 0);
        const upcomingSeasons = getUpcomingSeasonNumbers(show).filter(n => Number(n) > 0);
        const latestSeason = getLatestRegularSeasonNumber(show);
        const seasonHint = [...new Set([
            ...watchedSeasons.slice(-2),
            ...upcomingSeasons,
            ...(latestSeason != null && Number(latestSeason) > 0 ? [latestSeason] : []),
            1,
        ])];
        const isRegularAiredEpisode = (ep) => isEpisodeAired(ep) && Number(ep.seasonNumber) > 0 && !ep.especial;

        let episodes = await getOrderedEpisodes(show, {
            includeSpecials: false,
            seasonNumbers: seasonHint,
        });
        let airedEpisodes = episodes.filter(isRegularAiredEpisode);
        let nextEpisode = airedEpisodes.find(ep => !isEpisodeConsumed(show, ep.id));

        // Si no hay siguiente en el recorte, cargar todas las temporadas
        if (!nextEpisode) {
            episodes = await getOrderedEpisodes(show, { includeSpecials: false });
            airedEpisodes = episodes.filter(isRegularAiredEpisode);
            nextEpisode = airedEpisodes.find(ep => !isEpisodeConsumed(show, ep.id));
        }

        // Sin pendiente tras cargar todas las temporadas: solo revalidar meta si ya caducó el TTL
        if (!nextEpisode && (isShowMetaStale(show) || isContinueBoostFresh(show))) {
            const prevSeasons = countRegularSeasons(show);
            const prevLatestEpCount = getLatestRegularSeasonEpisodeCount(show);
            await ensureShowSeasonMeta(show, { force: true });
            const metaChanged = countRegularSeasons(show) !== prevSeasons
                || getLatestRegularSeasonEpisodeCount(show) !== prevLatestEpCount;
            if (metaChanged) {
                invalidateOrderedEpisodesCache(show.id_tmdb);
                const latest = getLatestRegularSeasonNumber(show);
                const retryHint = [...new Set([
                    ...watchedSeasons.slice(-2),
                    ...getUpcomingSeasonNumbers(show).filter(n => Number(n) > 0),
                    ...(latest != null && Number(latest) > 0 ? [latest] : []),
                ])];
                episodes = await getOrderedEpisodes(show, {
                    includeSpecials: false,
                    seasonNumbers: retryHint.length ? retryHint : undefined,
                });
                airedEpisodes = episodes.filter(isRegularAiredEpisode);
                nextEpisode = airedEpisodes.find(ep => !isEpisodeConsumed(show, ep.id));
                if (!nextEpisode) {
                    episodes = await getOrderedEpisodes(show, { includeSpecials: false });
                    airedEpisodes = episodes.filter(isRegularAiredEpisode);
                    nextEpisode = airedEpisodes.find(ep => !isEpisodeConsumed(show, ep.id));
                }
            }
        }

        if (!nextEpisode) return null;

        // remainingCount desde el set ya cargado (sin segundo full solo para el badge)
        const remainingCount = Math.max(
            0,
            airedEpisodes.filter(ep => !isEpisodeConsumed(show, ep.id)).length - 1,
        );
        return {
            show,
            episode: nextEpisode,
            airedEpisodes,
            remainingCount,
        };
    });

    return results.filter(Boolean);
}

async function buildHistoryEntries(shows) {
    const withWatched = shows.filter(show => (show.capitulos_vistos || []).length > 0);
    await mapPool(withWatched, TIMELINE_FETCH_CONCURRENCY, ensureShowSeasonMeta);

    const chunks = await mapPool(withWatched, TIMELINE_FETCH_CONCURRENCY, async (show) => {
        const seasonNumbers = getWatchedSeasonNumbers(show, { lifetime: true });
        if (!seasonNumbers.length) return [];
        const episodes = await getOrderedEpisodes(show, {
            includeSpecials: shouldIncludeSpecials(),
            seasonNumbers,
        });
        const airedEpisodes = episodes.filter(isEpisodeAired);
        const watchedSet = new Set(show.capitulos_vistos || []);
        return airedEpisodes
            .filter(ep => watchedSet.has(ep.id))
            .map(episode => ({ show, episode, airedEpisodes }));
    });

    return chunks.flat();
}

/**
 * Renderiza la lista pendiente (rápido: watching primero, historial después)
 */
async function renderPendingList(options = {}) {
    const container = document.getElementById('pending-list-container');
    if (!container) return;

    // No reutilizar caché de pendiente: hay que reclasificar continue/stale y reopen completed
    if (options.preserveAnchor && AppState.timelinePendingCache?.continueWatching) {
        paintPendingTimeline(options);
        return;
    }

    const allTvShows = AppState.shows;
    const watchingShows = allTvShows.filter(show => normalizeStatus(show.estado) === 'watching');

    if (watchingShows.length === 0 && allTvShows.length === 0) {
        container.innerHTML = emptyState(
            'spark',
            'Tu lista está vacía',
            {
                subtitle: 'Añade series desde Explorar (quedan en Pendiente). Al marcar un episodio pasan a «Viendo» y aparecen aquí.',
                actionLabel: 'Explorar',
                actionOnClick: "switchTab('explore')",
            },
        );
        return;
    }

    const softRefresh = Boolean(options.softRefresh);
    // Soft: no vaciar la lista con spinner (marcar visto / saltar desde pendiente)
    if (!softRefresh) {
        container.innerHTML = renderSkeletonList(5, 'episodes');
    }

    await rebuildPendingTimeline(allTvShows, watchingShows, softRefresh
        ? { resetScroll: false, skipCompletedReopen: true }
        : { showLoading: false });
}

/** Tras marcar/saltar episodio: refresco suave si ya estás en Lista pendiente. */
async function refreshPendingAfterLocalChange() {
    if (AppState.currentTab === 'series' && AppState.currentSubTab === 'pending-list') {
        await renderPendingList({ softRefresh: true });
        return;
    }
    await renderCurrentView();
}

async function rebuildPendingTimeline(allTvShows, watchingShows, options = {}) {
    // Pintar primero con watching actual; reopen completed va en background
    const watchingNow = AppState.shows.filter(s => normalizeStatus(s.estado) === 'watching');
    const pendingEpisodes = await buildWatchingPendingEntries(watchingNow);
    let boostDirty = false;
    for (const entry of pendingEpisodes) {
        if (isRecentlyAiredEpisode(entry.episode) && applyContinueBoost(entry.show, 'episodio reciente')) {
            boostDirty = true;
        }
    }
    if (boostDirty) {
        saveLocalData();
        syncToDrive();
    }

    const continueWatching = pendingEpisodes
        .filter(({ show, episode }) => isShowInContinueSection(show, episode))
        .sort(sortPendingEntries);
    const staleWatching = pendingEpisodes
        .filter(({ show, episode }) => !isShowInContinueSection(show, episode))
        .sort(sortPendingEntries);

    AppState.timelinePendingCache = {
        continueWatching,
        staleWatching,
        builtAt: Date.now(),
    };
    if (options.resetScroll !== false) {
        AppState.timelineHistoryVisible['pending-list'] = 0;
    }

    const anchorEl = document.querySelector('[data-timeline-anchor="pending-list"]');
    const preserveScroll = options.resetScroll === false;
    paintPendingTimeline({
        skipAnchor: true,
        preserveAnchor: preserveScroll,
        anchorOffset: preserveScroll ? anchorEl?.getBoundingClientRect().top : undefined,
    });
    if (!preserveScroll) {
        resetPendingListScroll();
    }

    // Historial en segundo plano (no bloquea la vista)
    void buildHistoryEntries(AppState.shows).then((historyEpisodes) => {
        AppState.timelineHistoryCache['pending-list'] = historyEpisodes.sort(sortHistoryEntries);
        if (AppState.currentTab === 'series' && AppState.currentSubTab === 'pending-list') {
            const anchorEl = document.querySelector('[data-timeline-anchor="pending-list"]');
            paintPendingTimeline({
                preserveAnchor: true,
                anchorOffset: anchorEl?.getBoundingClientRect().top,
                skipAnchor: true,
            });
        }
    }).catch((error) => {
        console.warn('[App] Historial pendiente en background:', error);
    });

    // Status post-paint solo para shows que lo necesitan (no toda la biblioteca watching)
    const statusTargets = watchingNow.filter(show =>
        isContinueBoostFresh(show)
        || show.episodios_emitidos == null
        || isShowMetaStale(show),
    );
    if (statusTargets.length) {
        mapPool(statusTargets, TIMELINE_FETCH_CONCURRENCY, refreshShowStatus).then(() => {
            saveLocalData();
        }).catch(() => {});
    }

    if (!options.skipCompletedReopen) {
        void (async () => {
            try {
                const reopen = await refreshCompletedShowsForNewSeasons();
                if (reopen?.skipped) return;
                if (!reopen?.changed) return;
                saveLocalData();
                syncToDrive();
                for (const show of reopen.reopened || []) {
                    showToast(`Nueva temporada: ${show.titulo || 'Serie'}`, 'info');
                }
                if (reopen.reopened?.length) {
                    invalidateTimelineCaches();
                    if (AppState.currentTab === 'series' && AppState.currentSubTab === 'pending-list') {
                        await rebuildPendingTimeline(
                            AppState.shows,
                            AppState.shows.filter(s => normalizeStatus(s.estado) === 'watching'),
                            { resetScroll: false, skipCompletedReopen: true },
                        );
                    }
                }
            } catch (error) {
                console.warn('[App] Refresco completed en background (pendiente):', error);
            }
        })();
    }
}

async function refreshPendingListInBackground(allTvShows, watchingShows) {
    try {
        await rebuildPendingTimeline(allTvShows, watchingShows, { resetScroll: false });
    } catch (error) {
        console.warn('[App] Refresco pendiente en background:', error);
    }
}

/**
 * Renderiza la lista de próximos episodios
 */
async function renderUpcomingList(options = {}) {
    const container = document.getElementById('upcoming-list-container');
    if (!container) return;

    const applyReopenResult = (result) => {
        if (result?.skipped) return false;
        if (!result?.changed) return false;
        saveLocalData();
        syncToDrive();
        for (const show of result.reopened || []) {
            showToast(`Nueva temporada: ${show.titulo || 'Serie'}`, 'info');
        }
        if (result.reopened?.length) {
            invalidateTimelineCaches();
            return true;
        }
        return false;
    };

    // Reopen en background: no bloquea el paint de Próximamente
    const reopenPromise = refreshCompletedShowsForNewSeasons()
        .then(applyReopenResult)
        .catch((error) => {
            console.warn('[App] Refresco completed en próximos:', error);
            return false;
        });

    const upcomingShows = AppState.shows.filter(show => normalizeStatus(show.estado) !== 'dropped');

    if (upcomingShows.length === 0) {
        container.innerHTML = emptyState(
            'spark',
            'Nada en próximamente',
            {
                subtitle: 'Añade series (excepto abandonadas) para ver estrenos de episodios.',
                actionLabel: 'Explorar',
                actionOnClick: "switchTab('explore')",
            },
        );
        void reopenPromise;
        return;
    }

    const cacheFresh = !options.forceRefresh
        && AppState.timelineUpcomingCache?.builtAt
        && (Date.now() - AppState.timelineUpcomingCache.builtAt) < TIMELINE_CACHE_FRESH_MS
        && Array.isArray(AppState.timelineUpcomingCache.items);

    if (cacheFresh) {
        paintUpcomingSeriesView(AppState.timelineUpcomingCache.items, container);
        requestAnimationFrame(() => setScrollTop(0, 'auto'));
        void (async () => {
            const didReopen = await reopenPromise;
            if (didReopen) {
                const shows = AppState.shows.filter(show => normalizeStatus(show.estado) !== 'dropped');
                await rebuildUpcomingTimeline(shows, container);
            }
        })().catch(() => {});
        return;
    }

    container.innerHTML = renderSkeletonList(5, 'upcoming');
    await rebuildUpcomingTimeline(upcomingShows, container);
    const didReopen = await reopenPromise;
    if (didReopen) {
        const shows = AppState.shows.filter(show => normalizeStatus(show.estado) !== 'dropped');
        await rebuildUpcomingTimeline(shows, container);
    }
}

function isShowOfficiallyEnded(show) {
    const st = String(show?.status || '').trim().toLowerCase();
    return st === 'ended' || st === 'canceled' || st === 'cancelled';
}

function getUpcomingTargetSeasonsForShow(show) {
    const nextEp = show?.next_episode_to_air;
    if (nextEp && Number.isFinite(Number(nextEp.season_number))) {
        const nextDays = getDaysUntilAir(nextEp.air_date);
        if (nextDays != null && nextDays >= 0 && Number(nextEp.season_number) > 0) {
            const latest = getLatestRegularSeasonNumber(show);
            return latest && latest !== Number(nextEp.season_number)
                ? [Number(nextEp.season_number), latest]
                : [Number(nextEp.season_number)];
        }
    }
    const latest = getLatestRegularSeasonNumber(show);
    return latest != null ? [latest] : getUpcomingSeasonNumbers(show);
}

async function rebuildUpcomingTimeline(upcomingShows, container) {
    let metaUpdated = false;
    const chunks = await mapPool(upcomingShows, UPCOMING_FETCH_CONCURRENCY, async (show) => {
        const nextEp = show?.next_episode_to_air;
        const nextEpExpired = Boolean(
            nextEp && nextEp.air_date && getDaysUntilAir(nextEp.air_date) < 0,
        );
        // Si TMDB marcó finalizada/cancelada y no tiene próximo episodio futuro, omitir sin llamadas de red
        if (
            isShowOfficiallyEnded(show)
            && show.temporadas?.length
            && (!nextEp || nextEpExpired)
        ) {
            return [];
        }

        const prevMetaCheckedAt = show.metaCheckedAt || '';
        await ensureShowSeasonMeta(show, { force: nextEpExpired });
        if ((show.metaCheckedAt || '') !== prevMetaCheckedAt) {
            metaUpdated = true;
        }

        const refreshedNext = show?.next_episode_to_air;
        const refreshedDays = refreshedNext?.air_date ? getDaysUntilAir(refreshedNext.air_date) : null;
        if (
            isShowOfficiallyEnded(show)
            && show.temporadas?.length
            && (!refreshedNext || (refreshedDays != null && refreshedDays < 0))
        ) {
            return [];
        }
        if (refreshedNext === null && !isShowMetaStale(show)) {
            return [];
        }

        const seasonNumbers = getUpcomingTargetSeasonsForShow(show);
        const regularCount = countRegularSeasons(show);
        let episodes = await getOrderedEpisodes(show, {
            includeSpecials: shouldIncludeSpecials(),
            seasonNumbers: seasonNumbers.length ? seasonNumbers : undefined,
        });
        let future = episodes.filter(episode => {
            if (!episode.air_date) return false;
            const daysUntil = getDaysUntilAir(episode.air_date);
            return daysUntil != null && daysUntil >= 0;
        });

        // Solo re-escanear toda la serie si es corta y no vino next_episode_to_air confirmado
        if (!future.length && refreshedNext !== null && seasonNumbers.length && regularCount > 0 && regularCount <= 3) {
            episodes = await getOrderedEpisodes(show, { includeSpecials: shouldIncludeSpecials() });
            future = episodes.filter(episode => {
                if (!episode.air_date) return false;
                const daysUntil = getDaysUntilAir(episode.air_date);
                return daysUntil != null && daysUntil >= 0;
            });
        }

        const airedEpisodes = episodes.filter(isEpisodeAired);
        return future.map(episode => ({ show, episode, airedEpisodes }));
    });

    if (metaUpdated) {
        saveLocalData();
    }

    const upcomingEpisodes = chunks.flat();
    upcomingEpisodes.sort((a, b) => (a.episode.air_date || '9999').localeCompare(b.episode.air_date || '9999'));

    const html = paintUpcomingSeriesView(upcomingEpisodes, container);
    AppState.timelineUpcomingCache = { html, builtAt: Date.now(), items: upcomingEpisodes };

    requestAnimationFrame(() => setScrollTop(0, 'auto'));
}

function paintUpcomingSeriesView(upcomingEpisodes, container) {
    if (!container) return '';
    if (!upcomingEpisodes || upcomingEpisodes.length === 0) {
        const emptyHtml = emptyState(
            'calendar',
            'Sin episodios programados',
            { subtitle: 'No hay próximos estrenos de episodios en tus series.' },
        );
        container.innerHTML = emptyHtml;
        return emptyHtml;
    }

    const countsByDate = new Map();
    for (const item of upcomingEpisodes) {
        const key = String(item?.episode?.air_date || '').slice(0, 10);
        if (key) countsByDate.set(key, (countsByDate.get(key) || 0) + 1);
    }

    const calEnabled = isUpcomingMiniCalendarEnabled();
    const calHtml = calEnabled ? renderUpcomingMiniCalendarHtml('series', countsByDate, AppState.upcomingSeriesCal) : '';
    const selectedDate = calEnabled ? AppState.upcomingSeriesCal?.selectedDate : null;
    const visibleEpisodes = selectedDate
        ? upcomingEpisodes.filter(item => String(item?.episode?.air_date || '').slice(0, 10) === selectedDate)
        : upcomingEpisodes;

    if (!visibleEpisodes.length) {
        const html = calHtml + emptyState(
            'calendar',
            'Sin episodios este día',
            {
                subtitle: 'No hay episodios programados para la fecha seleccionada.',
                actionLabel: 'Ver todos los estrenos',
                actionOnClick: "selectUpcomingCalendarDate('series', null)",
            },
        );
        container.className = 'tvst-episode-list';
        container.innerHTML = html;
        return html;
    }

    const groupedUpcoming = visibleEpisodes.reduce((acc, item) => {
        const label = formatUpcomingDateLabel(item.episode.air_date);
        if (!acc[label]) acc[label] = [];
        acc[label].push(item);
        return acc;
    }, {});

    const bucketOrder = ['HOY', 'MAÑANA', 'LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO', 'DOMINGO', 'MÁS TARDE'];
    const dayKeys = Object.keys(groupedUpcoming).sort((a, b) => {
        if (a === 'MÁS TARDE' && b !== 'MÁS TARDE') return 1;
        if (b === 'MÁS TARDE' && a !== 'MÁS TARDE') return -1;
        const aDate = groupedUpcoming[a][0].episode.air_date;
        const bDate = groupedUpcoming[b][0].episode.air_date;
        const byDate = (aDate || '9999').localeCompare(bDate || '9999');
        if (byDate !== 0) return byDate;
        return bucketOrder.indexOf(a) - bucketOrder.indexOf(b);
    });

    container.className = 'tvst-episode-list';
    const html = calHtml + dayKeys.map(label => `
        <div class="tvst-day-capsule-wrap"><span class="tvst-day-capsule">${label}</span></div>
        ${groupedUpcoming[label].map(({ show, episode, airedEpisodes }) => createEpisodeCardMarkup({
            show,
            episode,
            variant: 'upcoming',
            allAiredEpisodes: airedEpisodes || [],
            showAction: false,
            airMeta: getAirTimeMeta(episode.air_date, label),
        })).join('')}
    `).join('');
    container.innerHTML = html;
    return html;
}

function invalidateTimelineCaches() {
    AppState.timelinePendingCache = { continueWatching: [], staleWatching: [], builtAt: 0 };
    AppState.timelineUpcomingCache = { html: '', builtAt: 0, items: [] };
}

async function prefetchTimelineSeasons() {
    const watching = AppState.shows.filter(s => normalizeStatus(s.estado) === 'watching');
    const completedStale = AppState.shows.filter(s =>
        normalizeStatus(s.estado) === 'completed'
        && !isShowOfficiallyEnded(s)
        && isShowMetaStale(s)
    ).slice(0, 8);
    const upcoming = AppState.shows
        .filter(s => normalizeStatus(s.estado) !== 'dropped' && !isShowOfficiallyEnded(s))
        .slice(0, 12);
    const targets = [...new Map(
        [...watching, ...completedStale, ...upcoming].map(s => [s.id_tmdb, s]),
    ).values()];
    await mapPool(targets, TIMELINE_FETCH_CONCURRENCY, async (show) => {
        await ensureShowSeasonMeta(show);
        if (show.next_episode_to_air === null && normalizeStatus(show.estado) !== 'watching') {
            return;
        }
        const seasons = [
            ...getWatchedSeasonNumbers(show).slice(-1),
            ...getUpcomingTargetSeasonsForShow(show),
        ];
        if (!seasons.length) return;
        await getOrderedEpisodes(show, { includeSpecials: shouldIncludeSpecials(), seasonNumbers: [...new Set(seasons)] });
    });

    // Tras prefetch, reabrir completadas si hay episodios nuevos (throttle compartido)
    const result = await refreshCompletedShowsForNewSeasons();
    if (result.skipped || !result.changed) return;
    saveLocalData();
    syncToDrive();
    for (const show of result.reopened || []) {
        showToast(`Nueva temporada: ${show.titulo || 'Serie'}`, 'info');
    }
    if (result.reopened?.length) {
        invalidateTimelineCaches();
        // Si el usuario ya está en Lista pendiente, repintar con watching actualizado
        if (AppState.currentTab === 'series' && AppState.currentSubTab === 'pending-list') {
            try {
                await rebuildPendingTimeline(
                    AppState.shows,
                    AppState.shows.filter(s => normalizeStatus(s.estado) === 'watching'),
                    { resetScroll: false, skipCompletedReopen: true },
                );
            } catch (error) {
                console.warn('[App] Repintado pendiente tras reopen:', error);
            }
        }
    }
}

/**
 * Renderiza la vista de perfil
 */
function syncProfileSearchClearButton(kind) {
    const isMovies = kind === 'movies';
    const inputEl = document.getElementById(isMovies ? 'profile-movies-search' : 'profile-series-search');
    const clearEl = document.getElementById(isMovies ? 'profile-movies-search-clear' : 'profile-series-search-clear');
    if (!inputEl || !clearEl) return;
    clearEl.classList.toggle('hidden', !String(inputEl.value || '').trim());
}

function onProfileSearchInput(kind) {
    const isMovies = kind === 'movies';
    const inputEl = document.getElementById(isMovies ? 'profile-movies-search' : 'profile-series-search');
    const value = inputEl?.value || '';
    syncProfileSearchClearButton(kind);
    clearTimeout(profileSearchDebounceTimer);
    profileSearchDebounceTimer = setTimeout(() => {
        if (isMovies) AppState.profileMoviesSearch = value;
        else AppState.profileSeriesSearch = value;
        paintProfileLibrary({ onlyLibrary: true });
    }, 140);
}

function clearProfileSearch(kind) {
    clearTimeout(profileSearchDebounceTimer);
    const isMovies = kind === 'movies';
    const inputEl = document.getElementById(isMovies ? 'profile-movies-search' : 'profile-series-search');
    if (inputEl) {
        inputEl.value = '';
        inputEl.focus();
    }
    if (isMovies) AppState.profileMoviesSearch = '';
    else AppState.profileSeriesSearch = '';
    syncProfileSearchClearButton(kind);
    paintProfileLibrary({ onlyLibrary: true });
}

function resetProfileFilters(kind) {
    clearTimeout(profileSearchDebounceTimer);
    const isMovies = kind === 'movies';
    const searchEl = document.getElementById(isMovies ? 'profile-movies-search' : 'profile-series-search');
    const filterEl = document.getElementById(isMovies ? 'profile-movies-filter' : 'profile-series-filter');
    const platformEl = document.getElementById(isMovies ? 'profile-movies-platform' : 'profile-series-platform');
    if (searchEl) searchEl.value = '';
    if (filterEl) filterEl.value = 'all';
    if (platformEl) platformEl.value = 'all';
    if (isMovies) {
        AppState.profileMoviesSearch = '';
        AppState.profileMoviesFilter = 'all';
        AppState.profileMoviesPlatform = 'all';
    } else {
        AppState.profileSeriesSearch = '';
        AppState.profileSeriesFilter = 'all';
        AppState.profileSeriesPlatform = 'all';
    }
    syncProfileSearchClearButton(kind);
    paintProfileLibrary({ onlyLibrary: true });
}

async function renderProfileView() {
    AppState.profileSeriesFilter = document.getElementById('profile-series-filter')?.value || AppState.profileSeriesFilter;
    AppState.profileMoviesFilter = document.getElementById('profile-movies-filter')?.value || AppState.profileMoviesFilter;
    AppState.profileSeriesSearch = document.getElementById('profile-series-search')?.value || '';
    AppState.profileMoviesSearch = document.getElementById('profile-movies-search')?.value || '';
    AppState.profileSeriesPlatform = document.getElementById('profile-series-platform')?.value || AppState.profileSeriesPlatform;
    AppState.profileMoviesPlatform = document.getElementById('profile-movies-platform')?.value || AppState.profileMoviesPlatform;
    AppState.profileSeriesSort = document.getElementById('profile-series-sort')?.value || AppState.profileSeriesSort || 'name';
    AppState.profileMoviesSort = document.getElementById('profile-movies-sort')?.value || AppState.profileMoviesSort || 'name';

    syncProfileSearchClearButton('series');
    syncProfileSearchClearButton('movies');

    const seriesContainer = document.getElementById('profile-series-container');
    const moviesContainer = document.getElementById('profile-movies-container');

    if (!seriesContainer || !moviesContainer) return;

    const gamifEnabled = isGamificationEnabled();
    const achTabBtn = document.getElementById('profile-tab-achievements');
    if (achTabBtn) achTabBtn.classList.toggle('hidden', !gamifEnabled);

    let activeProfileTab = AppState.currentProfileTab === 'movies'
        || AppState.currentProfileTab === 'picker'
        || AppState.currentProfileTab === 'achievements'
        ? AppState.currentProfileTab
        : 'series';
    if (activeProfileTab === 'achievements' && !gamifEnabled) {
        activeProfileTab = 'series';
        AppState.currentProfileTab = 'series';
    }
    document.querySelectorAll('.tvst-profile-tab').forEach(btn => btn.classList.remove('is-active'));
    document.getElementById(`profile-tab-${activeProfileTab}`)?.classList.add('is-active');
    document.getElementById('profile-series-content')?.classList.toggle('hidden', activeProfileTab !== 'series');
    document.getElementById('profile-movies-content')?.classList.toggle('hidden', activeProfileTab !== 'movies');
    document.getElementById('profile-picker-content')?.classList.toggle('hidden', activeProfileTab !== 'picker');
    document.getElementById('profile-achievements-content')?.classList.toggle('hidden', activeProfileTab !== 'achievements');

    if (activeProfileTab === 'picker') {
        renderProfilePicker();
        return;
    }

    if (activeProfileTab === 'achievements') {
        renderProfileAchievements();
        return;
    }

    populatePlatformFilters();

    paintProfileLibrary();
    void refreshProfileProgressInBackground();
}

// ============================================
// SELECTOR ALEATORIO (¿QUÉ VEMOS?)
// ============================================

let selectorSearchDebounceTimer = null;
let selectorSearchAbortController = null;
let selectorSpinTimer = null;

function isInSelector(tipo, id_tmdb) {
    const type = tipo === 'movie' ? 'movie' : 'tv';
    const id = Number(id_tmdb);
    return (AppState.selectorItems || []).some(item => item.tipo === type && Number(item.id_tmdb) === id);
}

function getFilteredSelectorItems(filter = AppState.selectorFilter) {
    const f = filter === 'movie' || filter === 'tv' ? filter : 'all';
    const items = AppState.selectorItems || [];
    if (f === 'all') return items;
    return items.filter(item => item.tipo === f);
}

function addToSelector(rawItem, options = {}) {
    const normalized = normalizeStoredSelectorItem(rawItem);
    if (!normalized) return false;
    if (isInSelector(normalized.tipo, normalized.id_tmdb)) {
        if (!options.silent) showToast('Ya está en el selector', 'info');
        return false;
    }
    const now = nowIso();
    normalized.addedAt = now;
    normalized.updatedAt = now;
    clearSelectorTombstone(normalized.tipo, normalized.id_tmdb);
    AppState.selectorItems = [normalized, ...(AppState.selectorItems || [])];
    saveLocalData();
    evaluateGamification();
    syncToDrive();
    if (!options.silent) showToast(`Añadido al selector: ${normalized.titulo}`, 'success');
    if (AppState.currentTab === 'profile' && AppState.currentProfileTab === 'picker') {
        renderProfilePicker();
    }
    return true;
}

function removeFromSelector(tipo, id_tmdb, options = {}) {
    const type = tipo === 'movie' ? 'movie' : 'tv';
    const id = Number(id_tmdb);
    const key = getSelectorItemKey(type, id);
    const beforeLen = (AppState.selectorItems || []).length;
    AppState.selectorItems = (AppState.selectorItems || []).filter(
        item => !(item.tipo === type && Number(item.id_tmdb) === id),
    );
    if (AppState.selectorItems.length === beforeLen) return false;

    recordSelectorTombstone(type, id);
    if (AppState.selectorWinnerKey === key) {
        AppState.selectorWinnerKey = null;
    }
    saveLocalData();
    syncToDrive();
    if (!options.silent) showToast('Quitado del selector', 'info');
    if (AppState.currentTab === 'profile' && AppState.currentProfileTab === 'picker') {
        renderProfilePicker();
    }
    return true;
}

function toggleItemInSelector(tipo, id_tmdb) {
    const type = tipo === 'movie' ? 'movie' : 'tv';
    const id = Number(id_tmdb);
    if (isInSelector(type, id)) {
        removeFromSelector(type, id);
    } else {
        const candidate = (AppState.selectedItem && AppState.selectedItem.tipo === type && Number(AppState.selectedItem.id_tmdb) === id)
            ? AppState.selectedItem
            : (getLibraryItem(type, id)
                || (AppState.selectorSearchResults || []).find(r => r.tipo === type && Number(r.id_tmdb) === id)
                || (AppState.lastSearchResults || []).find(r => r.tipo === type && Number(r.id_tmdb) === id));
        if (candidate) {
            addToSelector(candidate);
        }
    }
    if (AppState.selectedItem && AppState.selectedItem.tipo === type && Number(AppState.selectedItem.id_tmdb) === id) {
        renderDetailInfo(AppState.selectedItem);
    }
}

function addToSelectorFromSearch(tipo, id_tmdb) {
    const type = tipo === 'movie' ? 'movie' : 'tv';
    const id = Number(id_tmdb);
    if (isInSelector(type, id)) {
        removeFromSelector(type, id);
        return;
    }
    const candidate = (AppState.selectorSearchResults || []).find(r => r.tipo === type && Number(r.id_tmdb) === id)
        || getLibraryItem(type, id);
    if (candidate) {
        addToSelector(candidate);
    }
}

async function clearSelectorItems() {
    const items = AppState.selectorItems || [];
    if (!items.length) return;
    if (items.length > 1) {
        const ok = await showConfirmDialog({
            title: 'Vaciar selector',
            message: `¿Quitar las ${items.length} opciones de la lista del selector?`,
            confirmText: 'Vaciar',
            danger: true,
        });
        if (!ok) return;
    }
    items.forEach(item => recordSelectorTombstone(item.tipo, item.id_tmdb));
    AppState.selectorItems = [];
    AppState.selectorWinnerKey = null;
    saveLocalData();
    syncToDrive();
    renderProfilePicker();
    showToast('Selector vaciado', 'info');
}

function setSelectorFilter(filter) {
    const next = filter === 'movie' || filter === 'tv' ? filter : 'all';
    if (AppState.selectorIsSpinning) return;
    AppState.selectorFilter = next;
    if (AppState.selectorWinnerKey) {
        const winnerExists = getFilteredSelectorItems(next).some(
            item => getSelectorItemKey(item.tipo, item.id_tmdb) === AppState.selectorWinnerKey,
        );
        if (!winnerExists) AppState.selectorWinnerKey = null;
    }
    renderProfilePicker();
}

function toggleSelectorSuggestions() {
    AppState.selectorSuggestionsOpen = !AppState.selectorSuggestionsOpen;
    renderSelectorSuggestions();
    const btn = document.getElementById('picker-quick-library-btn');
    if (btn) {
        btn.textContent = AppState.selectorSuggestionsOpen ? 'Ocultar lista' : 'Desde mi lista';
    }
}

function getSelectorLocalMatches(query) {
    const q = normalizeSearchText(query);
    if (!q) return [];
    const tokens = q.split(/\s+/).filter(Boolean);
    const combined = [
        ...AppState.shows.map(s => ({ ...s, tipo: 'tv', fromLibrary: true })),
        ...AppState.movies.map(m => ({ ...m, tipo: 'movie', fromLibrary: true })),
    ];
    return combined.filter((item) => {
        const haystack = normalizeSearchText([
            item.titulo,
            item.titulo_original,
            getItemYearString(item),
        ].filter(Boolean).join(' '));
        return tokens.every(t => haystack.includes(t));
    }).slice(0, 6);
}

function onSelectorSearchInput() {
    const input = document.getElementById('picker-search-input');
    const clearBtn = document.getElementById('picker-search-clear');
    const query = (input?.value || '').trim();
    AppState.selectorSearchQuery = query;
    if (clearBtn) clearBtn.classList.toggle('hidden', !query);

    clearTimeout(selectorSearchDebounceTimer);
    if (selectorSearchAbortController) {
        selectorSearchAbortController.abort();
        selectorSearchAbortController = null;
    }

    if (!query) {
        AppState.selectorSearchLoading = false;
        AppState.selectorSearchResults = [];
        renderSelectorSearchResults();
        return;
    }

    const localHits = getSelectorLocalMatches(query);
    AppState.selectorSearchResults = localHits;
    AppState.selectorSearchLoading = query.length >= 2;
    renderSelectorSearchResults();

    if (query.length < 2) return;

    selectorSearchDebounceTimer = setTimeout(async () => {
        const controller = new AbortController();
        selectorSearchAbortController = controller;
        try {
            const resp = await searchMulti(query, 1, { signal: controller.signal });
            if (controller.signal.aborted) return;
            const liveQuery = (document.getElementById('picker-search-input')?.value || '').trim();
            if (liveQuery !== query) return;

            const remoteNormalized = (resp?.results || []).map(normalizeSearchResult);
            const seen = new Set();
            const merged = [];
            for (const item of [...localHits, ...remoteNormalized]) {
                const key = getSelectorItemKey(item.tipo, item.id_tmdb);
                if (seen.has(key)) continue;
                seen.add(key);
                const inLib = Boolean(item.fromLibrary || getLibraryItem(item.tipo, item.id_tmdb));
                merged.push({ ...item, fromLibrary: inLib });
                if (merged.length >= 12) break;
            }
            AppState.selectorSearchResults = merged;
        } catch (err) {
            if (err?.name === 'AbortError') return;
        } finally {
            if (selectorSearchAbortController === controller) {
                selectorSearchAbortController = null;
            }
            AppState.selectorSearchLoading = false;
            renderSelectorSearchResults();
        }
    }, 260);
}

function clearSelectorSearch() {
    clearTimeout(selectorSearchDebounceTimer);
    if (selectorSearchAbortController) {
        selectorSearchAbortController.abort();
        selectorSearchAbortController = null;
    }
    AppState.selectorSearchQuery = '';
    AppState.selectorSearchResults = [];
    AppState.selectorSearchLoading = false;
    const input = document.getElementById('picker-search-input');
    const clearBtn = document.getElementById('picker-search-clear');
    if (input) {
        input.value = '';
        input.focus();
    }
    if (clearBtn) clearBtn.classList.add('hidden');
    renderSelectorSearchResults();
}

function renderSelectorSearchResults() {
    const container = document.getElementById('picker-search-results');
    if (!container) return;

    const query = (AppState.selectorSearchQuery || '').trim();
    if (!query) {
        container.classList.add('hidden');
        container.innerHTML = '';
        return;
    }

    const results = AppState.selectorSearchResults || [];
    container.classList.remove('hidden');

    if (!results.length && AppState.selectorSearchLoading) {
        container.innerHTML = '<p class="tvst-picker-search-msg">Buscando en TMDB…</p>';
        return;
    }
    if (!results.length) {
        container.innerHTML = '<p class="tvst-picker-search-msg">No se encontraron títulos.</p>';
        return;
    }

    container.innerHTML = results.map((item) => {
        const tipo = item.tipo === 'movie' ? 'movie' : 'tv';
        const id = Number(item.id_tmdb);
        const added = isInSelector(tipo, id);
        const poster = safeUrl(item.portada);
        const year = getItemYearString(item);
        const kindLabel = tipo === 'movie' ? 'Película' : 'Serie';
        return `
            <div class="tvst-picker-result-row">
                <button type="button" class="tvst-picker-result-main" onclick="openDetail('${tipo}', ${id})">
                    ${poster
                        ? `<img class="tvst-picker-result-thumb" src="${escapeHtml(poster)}" alt="" loading="lazy">`
                        : `<div class="tvst-picker-result-fallback">${tipo === 'movie' ? UI_ICONS.film : UI_ICONS.tv}</div>`}
                    <div class="tvst-picker-result-copy">
                        <span class="tvst-picker-result-title">${escapeHtml(item.titulo || 'Sin título')}</span>
                        <span class="tvst-picker-result-meta">${kindLabel}${year ? ` · ${escapeHtml(year)}` : ''}${item.fromLibrary ? ' · En tu lista' : ''}</span>
                    </div>
                </button>
                <button type="button"
                    class="tvst-picker-add-chip${added ? ' is-added' : ''}"
                    onclick="addToSelectorFromSearch('${tipo}', ${id})"
                    aria-label="${added ? 'Quitar del selector' : 'Añadir al selector'}">
                    ${added ? 'En lista' : '+ Añadir'}
                </button>
            </div>
        `;
    }).join('');
}

function renderSelectorSuggestions() {
    const wrap = document.getElementById('picker-suggestions-wrap');
    if (!wrap) return;

    if (!AppState.selectorSuggestionsOpen) {
        wrap.classList.add('hidden');
        wrap.innerHTML = '';
        return;
    }

    const filter = AppState.selectorFilter;
    const poolCandidates = [];
    if (filter !== 'tv') {
        AppState.movies
            .filter(m => normalizeStatus(m.estado) !== 'completed')
            .forEach(m => poolCandidates.push({ ...m, tipo: 'movie' }));
    }
    if (filter !== 'movie') {
        AppState.shows
            .filter(s => ['pending', 'watching', 'standby'].includes(normalizeStatus(s.estado)))
            .forEach(s => poolCandidates.push({ ...s, tipo: 'tv' }));
    }

    const available = poolCandidates
        .filter(item => !isInSelector(item.tipo, item.id_tmdb))
        .sort((a, b) => parseModifiedMs(b.updatedAt) - parseModifiedMs(a.updatedAt))
        .slice(0, 18);

    wrap.classList.remove('hidden');
    if (!available.length) {
        wrap.innerHTML = '<p class="tvst-picker-search-msg">No hay más pendientes disponibles en tu lista para añadir.</p>';
        return;
    }

    wrap.innerHTML = `
        <div class="tvst-picker-suggestions-rail">
            ${available.map((item) => {
                const tipo = item.tipo === 'movie' ? 'movie' : 'tv';
                const id = Number(item.id_tmdb);
                const poster = safeUrl(item.portada);
                return `
                    <article class="tvst-picker-sugg-card" onclick="addToSelectorFromSearch('${tipo}', ${id})">
                        <div class="tvst-picker-sugg-poster-wrap">
                            ${poster
                                ? `<img src="${escapeHtml(poster)}" alt="${escapeHtml(item.titulo || '')}" loading="lazy">`
                                : `<div class="tvst-picker-sugg-fallback">${tipo === 'movie' ? UI_ICONS.film : UI_ICONS.tv}</div>`}
                            <span class="tvst-picker-sugg-plus" aria-hidden="true">${UI_ICONS.plus}</span>
                        </div>
                        <p class="tvst-picker-sugg-title">${escapeHtml(item.titulo || 'Sin título')}</p>
                    </article>
                `;
            }).join('')}
        </div>
    `;
}

let selectorWinnerModalItem = null;

function closeSelectorWinnerModal() {
    clearTimeout(selectorSpinTimer);
    AppState.selectorIsSpinning = false;
    const modal = document.getElementById('selector-winner-modal');
    if (modal) {
        modal.classList.add('hidden');
    }
    const rollBtn = document.getElementById('picker-roll-btn');
    if (rollBtn) rollBtn.disabled = false;
}

function renderSelectorWinnerModalContent(item, { isRolling = false, pop = false } = {}) {
    const body = document.getElementById('selector-winner-modal-body');
    const titleEl = document.getElementById('selector-winner-modal-title');
    const subEl = document.getElementById('selector-winner-modal-sub');
    if (!body || !item) return;

    selectorWinnerModalItem = item;
    const tipo = item.tipo === 'movie' ? 'movie' : 'tv';
    const id = Number(item.id_tmdb);
    const poster = safeUrl(item.portada);
    const year = getItemYearString(item);
    const kindLabel = tipo === 'movie' ? 'Película' : 'Serie';
    const score = Number(item.vote_average);
    const runtime = tipo === 'movie' && Number(item.runtime) > 0 ? `${Math.round(Number(item.runtime))} min` : '';
    const synopsis = String(item.sinopsis || item.overview || '').trim();

    const metaParts = [kindLabel];
    if (year) metaParts.push(year);
    if (runtime) metaParts.push(runtime);
    if (Number.isFinite(score) && score > 0) metaParts.push(`★ ${score.toFixed(1)}`);

    const filteredPool = getFilteredSelectorItems(AppState.selectorFilter);
    const canReroll = filteredPool.length > 1;

    if (titleEl) {
        titleEl.textContent = isRolling ? 'Sorteando opción…' : '¡Tenemos elección!';
    }
    if (subEl) {
        subEl.textContent = isRolling
            ? `Barajando entre ${filteredPool.length} opciones…`
            : `Selección al azar de tu lista (${filteredPool.length} disponibles)`;
    }

    body.innerHTML = `
        <div class="tvst-selector-winner-card${isRolling ? ' is-rolling' : ''}${pop ? ' is-winner-pop' : ''}">
            <div class="tvst-selector-winner-main">
                ${poster
                    ? `<img class="tvst-selector-winner-poster" src="${escapeHtml(poster)}" alt="${escapeHtml(item.titulo || '')}">`
                    : `<div class="tvst-selector-winner-fallback">${tipo === 'movie' ? UI_ICONS.film : UI_ICONS.tv}</div>`}
                <div class="tvst-selector-winner-info">
                    <span class="tvst-selector-winner-kicker">${isRolling ? 'Sorteando…' : 'Elección recomendada'}</span>
                    <h3 class="tvst-selector-winner-title">${escapeHtml(item.titulo || 'Sin título')}</h3>
                    <div class="tvst-selector-winner-meta">
                        <span>${escapeHtml(metaParts.join(' · '))}</span>
                    </div>
                    ${synopsis ? `<p class="tvst-selector-winner-synopsis">${escapeHtml(synopsis)}</p>` : ''}
                </div>
            </div>
            <div class="tvst-selector-winner-actions">
                ${isRolling ? `
                    <button type="button" class="tvst-selector-modal-btn is-primary" disabled style="opacity: 0.85;">
                        <svg class="animate-spin" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" style="animation: spin 0.8s linear infinite;">
                            <circle cx="12" cy="12" r="10" stroke-opacity="0.25"></circle>
                            <path d="M12 2a10 10 0 0 1 10 10"></path>
                        </svg>
                        <span>Eligiendo...</span>
                    </button>
                ` : `
                    <button type="button" class="tvst-selector-modal-btn is-primary" onclick="openDetailFromSelectorModal('${tipo}', ${id})">
                        ${UI_ICONS.film || ''}
                        <span>Ver ficha completa</span>
                    </button>
                    ${canReroll ? `
                        <button type="button" class="tvst-selector-modal-btn" onclick="spinSelectorPicker()">
                            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>
                            <span>Elegir otra</span>
                        </button>
                    ` : ''}
                    <button type="button" class="tvst-selector-modal-btn is-subtle" onclick="discardFromSelectorModal('${tipo}', ${id})">
                        <span>Quitar de la lista</span>
                    </button>
                `}
            </div>
        </div>
    `;
}

function openSelectorWinnerModal(item, { isRolling = false, pop = false } = {}) {
    const modal = document.getElementById('selector-winner-modal');
    if (!modal || !item) return;
    renderSelectorWinnerModalContent(item, { isRolling, pop });
    modal.classList.remove('hidden');
}

function openDetailFromSelectorModal(tipo, id_tmdb) {
    closeSelectorWinnerModal();
    openDetail(tipo, id_tmdb);
}

function discardFromSelectorModal(tipo, id_tmdb) {
    removeFromSelector(tipo, id_tmdb);
    const remaining = getFilteredSelectorItems(AppState.selectorFilter);
    if (!remaining.length) {
        closeSelectorWinnerModal();
        showToast('Lista del selector vacía', 'info');
        return;
    }
    spinSelectorPicker();
}

function renderSelectorPool(filteredItems) {
    const grid = document.getElementById('picker-pool-grid');
    const heading = document.getElementById('picker-pool-heading');
    const clearBtn = document.getElementById('picker-clear-btn');
    if (!grid) return;

    const total = (AppState.selectorItems || []).length;
    if (heading) {
        heading.textContent = filteredItems.length
            ? `Opciones en la lista (${filteredItems.length})`
            : 'Opciones en la lista';
    }
    if (clearBtn) {
        clearBtn.classList.toggle('hidden', total === 0);
    }

    if (!total) {
        grid.innerHTML = emptyState('film', 'Tu selector está vacío', {
            subtitle: 'Busca películas o series arriba, usa «Desde mi lista» o añade desde cualquier ficha en el menú ⋯.',
        });
        return;
    }

    if (!filteredItems.length) {
        const label = AppState.selectorFilter === 'movie' ? 'películas' : 'series';
        grid.innerHTML = emptyState('film', `Sin ${label} en el selector`, {
            subtitle: 'Cambia el filtro superior a «Todo» o añade alguna opción de este tipo.',
            actionLabel: 'Ver todo',
            actionOnClick: "setSelectorFilter('all')",
        });
        return;
    }

    grid.innerHTML = filteredItems.map((item) => {
        const tipo = item.tipo === 'movie' ? 'movie' : 'tv';
        const id = Number(item.id_tmdb);
        const key = getSelectorItemKey(tipo, id);
        const isWinner = key === AppState.selectorWinnerKey;
        const poster = safeUrl(item.portada);
        const year = getItemYearString(item);
        const kindLabel = tipo === 'movie' ? 'Película' : 'Serie';
        return `
            <article class="tvst-picker-pool-card${isWinner ? ' is-winner' : ''}" onclick="openDetail('${tipo}', ${id})">
                <div class="tvst-picker-pool-poster-wrap">
                    ${poster
                        ? `<img src="${escapeHtml(poster)}" alt="${escapeHtml(item.titulo || '')}" loading="lazy">`
                        : `<div class="tvst-picker-pool-fallback">${tipo === 'movie' ? UI_ICONS.film : UI_ICONS.tv}</div>`}
                    <span class="tvst-picker-pool-badge">${kindLabel}</span>
                    <button type="button"
                        class="tvst-picker-pool-remove"
                        onclick="event.stopPropagation(); removeFromSelector('${tipo}', ${id})"
                        aria-label="Quitar de la lista">${UI_ICONS.closeSm}</button>
                </div>
                <p class="tvst-picker-pool-title">${escapeHtml(item.titulo || 'Sin título')}</p>
                ${year ? `<p class="tvst-picker-pool-year">${escapeHtml(year)}</p>` : ''}
            </article>
        `;
    }).join('');
}

function renderProfilePicker() {
    const filter = AppState.selectorFilter === 'movie' || AppState.selectorFilter === 'tv'
        ? AppState.selectorFilter
        : 'all';
    document.querySelectorAll('.tvst-picker-pill').forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.pickerFilter === filter);
    });

    const filteredItems = getFilteredSelectorItems(filter);
    const countHint = document.getElementById('picker-pool-count-hint');
    const rollBtn = document.getElementById('picker-roll-btn');
    if (countHint) {
        const n = filteredItems.length;
        countHint.textContent = `${n} ${n === 1 ? 'opción' : 'opciones'}`;
    }
    if (rollBtn) {
        rollBtn.disabled = filteredItems.length === 0 || AppState.selectorIsSpinning;
        const labelSpan = rollBtn.querySelector('span');
        if (labelSpan) {
            labelSpan.textContent = AppState.selectorWinnerKey && filteredItems.length > 1
                ? 'Elegir otra'
                : 'Elegir al azar';
        }
    }

    const quickBtn = document.getElementById('picker-quick-library-btn');
    if (quickBtn) {
        quickBtn.textContent = AppState.selectorSuggestionsOpen ? 'Ocultar lista' : 'Desde mi lista';
    }

    renderSelectorSearchResults();
    renderSelectorSuggestions();
    renderSelectorPool(filteredItems);
    applySelectorSkinClass();
}

function spinSelectorPicker() {
    if (AppState.selectorIsSpinning) return;
    const pool = getFilteredSelectorItems(AppState.selectorFilter);
    if (!pool.length) {
        showToast('Añade al menos una opción para sortear', 'info');
        return;
    }

    if (pool.length === 1) {
        const only = pool[0];
        const onlyKey = getSelectorItemKey(only.tipo, only.id_tmdb);
        AppState.selectorWinnerKey = onlyKey;
        recordGamificationSelectorWin(onlyKey);
        renderProfilePicker();
        openSelectorWinnerModal(only, { isRolling: false, pop: true });
        return;
    }

    const candidates = pool.filter(
        item => getSelectorItemKey(item.tipo, item.id_tmdb) !== AppState.selectorWinnerKey,
    );
    const pickPool = candidates.length ? candidates : pool;
    const finalWinner = pickPool[Math.floor(Math.random() * pickPool.length)];
    const finalKey = getSelectorItemKey(finalWinner.tipo, finalWinner.id_tmdb);

    clearTimeout(selectorSpinTimer);
    AppState.selectorIsSpinning = true;
    const rollBtn = document.getElementById('picker-roll-btn');
    if (rollBtn) rollBtn.disabled = true;

    const firstPreview = pool[Math.floor(Math.random() * pool.length)];
    openSelectorWinnerModal(firstPreview, { isRolling: true });

    const delays = [55, 70, 85, 105, 130];
    let step = 0;

    const runStep = () => {
        if (AppState.currentTab !== 'profile' || AppState.currentProfileTab !== 'picker') {
            AppState.selectorIsSpinning = false;
            AppState.selectorWinnerKey = finalKey;
            recordGamificationSelectorWin(finalKey);
            closeSelectorWinnerModal();
            return;
        }
        if (step < delays.length) {
            const preview = pool[Math.floor(Math.random() * pool.length)];
            if (preview) {
                renderSelectorWinnerModalContent(preview, { isRolling: true });
            }
            const delay = delays[step];
            step += 1;
            selectorSpinTimer = setTimeout(runStep, delay);
            return;
        }
        AppState.selectorIsSpinning = false;
        AppState.selectorWinnerKey = finalKey;
        recordGamificationSelectorWin(finalKey);
        renderProfilePicker();
        renderSelectorWinnerModalContent(finalWinner, { isRolling: false, pop: true });
        if (rollBtn) rollBtn.disabled = false;
    };

    runStep();
}

// ============================================
// LISTAS PERSONALIZADAS
// ============================================

function getListsByTipo(tipo) {
    return (AppState.lists || []).filter(l => l.tipo === tipo);
}

function getLibraryItem(tipo, id_tmdb) {
    const id = Number(id_tmdb);
    return tipo === 'movie'
        ? AppState.movies.find(m => m.id_tmdb === id)
        : AppState.shows.find(s => s.id_tmdb === id);
}

function getListCoverUrl(list) {
    const coverId = Number(list.coverId) || Number(list.itemIds?.[0]) || null;
    if (!coverId) return null;
    const item = getLibraryItem(list.tipo, coverId);
    return item?.portada || item?.poster || null;
}

function createList(name, tipo) {
    const list = normalizeStoredList({
        id: `lst_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        name: String(name || '').trim() || 'Nueva lista',
        tipo: tipo === 'movie' ? 'movie' : 'tv',
        itemIds: [],
        coverId: null,
    });
    touchUpdatedAt(list);
    clearListTombstone(list.id);
    AppState.lists.push(list);
    saveLocalData();
    evaluateGamification();
    syncToDrive();
    return list;
}

function deleteList(listId) {
    AppState.lists = AppState.lists.filter(l => l.id !== listId);
    recordListTombstone(listId);
    if (AppState.selectedListId === listId) {
        closeListModal();
    }
    saveLocalData();
    syncToDrive();
    renderProfileLists();
}

function renameList(listId, name) {
    const list = AppState.lists.find(l => l.id === listId);
    if (!list) return;
    const next = String(name || '').trim();
    if (!next) return;
    list.name = next;
    touchUpdatedAt(list);
    saveLocalData();
    syncToDrive();
    renderProfileLists();
    if (AppState.selectedListId === listId) {
        renderListModal();
    }
}

function addItemToList(listId, id_tmdb) {
    const list = AppState.lists.find(l => l.id === listId);
    if (!list) return false;
    const id = Number(id_tmdb);
    if (!Number.isFinite(id) || id <= 0) return false;
    if (!getLibraryItem(list.tipo, id)) return false;
    if (list.itemIds.includes(id)) return false;
    list.itemIds.push(id);
    if (!list.coverId) list.coverId = id;
    touchUpdatedAt(list);
    saveLocalData();
    evaluateGamification();
    syncToDrive();
    return true;
}

function removeItemFromList(listId, id_tmdb) {
    const list = AppState.lists.find(l => l.id === listId);
    if (!list) return;
    const id = Number(id_tmdb);
    list.itemIds = list.itemIds.filter(x => x !== id);
    if (Number(list.coverId) === id) {
        list.coverId = list.itemIds[0] || null;
    }
    touchUpdatedAt(list);
    saveLocalData();
    syncToDrive();
    renderProfileLists();
    if (AppState.selectedListId === listId) {
        renderListModal();
    }
}

function removeItemFromAllLists(tipo, id_tmdb) {
    const id = Number(id_tmdb);
    for (const list of AppState.lists) {
        if (list.tipo !== tipo) continue;
        const before = list.itemIds.length;
        list.itemIds = list.itemIds.filter(x => x !== id);
        if (Number(list.coverId) === id) {
            list.coverId = list.itemIds[0] || null;
        }
        if (list.itemIds.length !== before) {
            touchUpdatedAt(list);
        }
    }
}

async function promptCreateList(tipo, { addSelectedItem = false } = {}) {
    const label = tipo === 'movie' ? 'películas' : 'series';
    const name = await showPromptDialog({
        title: `Nueva lista de ${label}`,
        placeholder: 'Nombre de la lista…',
        confirmText: 'Crear',
    });
    if (name == null) return null;
    const trimmed = name.trim();
    if (!trimmed) {
        showToast('Nombre vacío', 'info');
        return null;
    }
    const list = createList(trimmed, tipo);
    if (addSelectedItem && AppState.selectedItem?.tipo === tipo) {
        addItemToList(list.id, AppState.selectedItem.id_tmdb);
    }
    renderProfileLists();
    showToast('Lista creada', 'success');
    return list;
}

async function createProfileList() {
    const tipo = AppState.currentProfileTab === 'movies' ? 'movie' : 'tv';
    await promptCreateList(tipo);
}

function renderProfileLists() {
    const seriesEl = document.getElementById('profile-series-lists');
    const moviesEl = document.getElementById('profile-movies-lists');
    if (!seriesEl || !moviesEl) return;

    const renderBanners = (tipo) => {
        const lists = getListsByTipo(tipo);
        if (!lists.length) {
            return `<p class="tvst-lists-empty">Aún no tienes listas de ${tipo === 'movie' ? 'películas' : 'series'}. Abre un título → menú ⋯ → Añadir a lista.</p>`;
        }
        return lists.map(list => {
            const cover = safeUrl(getListCoverUrl(list));
            const count = list.itemIds.length;
            const cssCover = cover ? escapeCssUrl(cover) : '';
            const style = cssCover
                ? `style="background-image:url('${cssCover}')"`
                : '';
            return `
                <button type="button" class="tvst-list-banner${!cover ? ' is-empty' : ''}" ${style} onclick="openListModal('${escapeHtml(list.id)}')">
                    <span class="tvst-list-banner-overlay">
                        <span class="tvst-list-banner-name">${escapeHtml(list.name)}</span>
                        <span class="tvst-list-banner-meta">${count} ${count === 1 ? 'título' : 'títulos'}</span>
                    </span>
                </button>
            `;
        }).join('');
    };

    seriesEl.innerHTML = renderBanners('tv');
    moviesEl.innerHTML = renderBanners('movie');
}

function renderProfileFavorites() {
    const seriesEl = document.getElementById('profile-series-favorites');
    const moviesEl = document.getElementById('profile-movies-favorites');
    if (!seriesEl || !moviesEl) return;

    const collapsedLimit = window.matchMedia('(min-width: 768px)').matches ? 5 : 3;

    const renderFavs = (items, tipo, expandedKey, moreBtnId, railEl) => {
        const favs = items
            .filter(item => Boolean(item.favorito))
            .sort((a, b) => (a.titulo || '').localeCompare(b.titulo || '', 'es', { sensitivity: 'base' }));
        const moreBtn = document.getElementById(moreBtnId);
        const expanded = Boolean(AppState.profileExpanded[expandedKey]);

        if (!favs.length) {
            if (moreBtn) moreBtn.classList.add('hidden');
            railEl.classList.remove('is-expanded');
            return `<p class="tvst-lists-empty">Sin favoritos todavía. Abre un título → ★ o menú ⋯.</p>`;
        }

        if (moreBtn) {
            moreBtn.classList.toggle('hidden', favs.length <= collapsedLimit);
            moreBtn.textContent = expanded ? 'Mostrar menos' : 'Mostrar más';
        }
        railEl.classList.toggle('is-expanded', expanded);

        const visible = expanded ? favs : favs.slice(0, collapsedLimit);
        return visible.map(item => {
            const img = item.portada || item.poster;
            const score = Number(item.puntuacion) > 0 ? Number(item.puntuacion).toFixed(1) : null;
            return `
                <button type="button" class="tvst-fav-card" onclick="openDetail('${tipo}', ${item.id_tmdb})">
                    <div class="tvst-fav-card-poster">
                        ${img
                            ? `<img src="${img}" alt="${escapeHtml(item.titulo || '')}" loading="lazy">`
                            : `<div class="tvst-poster-fallback">${escapeHtml((item.titulo || '?').slice(0, 1))}</div>`}
                        ${score ? `<span class="tvst-fav-card-score">${UI_ICONS.starSm}<span>${score}</span></span>` : ''}
                    </div>
                    <p class="tvst-fav-card-title">${escapeHtml(item.titulo || 'Sin título')}</p>
                </button>
            `;
        }).join('');
    };

    seriesEl.innerHTML = renderFavs(
        AppState.shows, 'tv', 'favoritesSeries', 'profile-series-fav-more', seriesEl,
    );
    moviesEl.innerHTML = renderFavs(
        AppState.movies, 'movie', 'favoritesMovies', 'profile-movies-fav-more', moviesEl,
    );
}

function toggleFavorite(tipo, id_tmdb) {
    const item = getLibraryItem(tipo, id_tmdb);
    if (!item) {
        showToast('Añade el título primero', 'info');
        return;
    }
    item.favorito = !Boolean(item.favorito);
    touchUpdatedAt(item);
    if (AppState.selectedItem?.id_tmdb === id_tmdb && AppState.selectedItem?.tipo === tipo) {
        AppState.selectedItem = { ...AppState.selectedItem, favorito: item.favorito, updatedAt: item.updatedAt };
        updateDetailHeroFavorite(AppState.selectedItem);
    }
    saveLocalData();
    evaluateGamification();
    syncToDrive();
    renderProfileFavorites();
    if (AppState.currentTab === 'profile') {
        renderProfileView();
    }
    showToast(item.favorito ? 'Añadido a favoritos' : 'Quitado de favoritos', item.favorito ? 'success' : 'info');
}

function toggleFavoriteFromHero(event) {
    event?.stopPropagation?.();
    if (!AppState.selectedItem) return;
    toggleFavorite(AppState.selectedItem.tipo, AppState.selectedItem.id_tmdb);
}

function toggleFavoriteFromCard(event, tipo, id_tmdb) {
    event?.stopPropagation?.();
    event?.preventDefault?.();
    toggleFavorite(tipo, id_tmdb);
}

function updateDetailHeroFavorite(item) {
    const favBtn = document.getElementById('modal-hero-fav');
    if (!favBtn) return;
    const inLibrary = Boolean(getLibraryItem(item.tipo, item.id_tmdb));
    favBtn.classList.toggle('hidden', !inLibrary);
    favBtn.classList.toggle('is-active', Boolean(item.favorito));
    favBtn.setAttribute('aria-pressed', item.favorito ? 'true' : 'false');
    favBtn.title = item.favorito ? 'Quitar de favoritos' : 'Añadir a favoritos';
}

function openListModal(listId) {
    const list = AppState.lists.find(l => l.id === listId);
    if (!list) return;
    AppState.selectedListId = listId;
    AppState.listCoverPickMode = false;
    AppState.listSearch = '';
    AppState.listStatusFilter = 'all';
    const searchInput = document.getElementById('list-search-input');
    if (searchInput) searchInput.value = '';
    const statusFilter = document.getElementById('list-status-filter');
    if (statusFilter) statusFilter.value = 'all';
    renderListModal();
    document.getElementById('list-modal')?.classList.remove('hidden');
    syncHashForAppState();
}

function closeListModal() {
    AppState.selectedListId = null;
    AppState.listCoverPickMode = false;
    document.getElementById('list-modal')?.classList.remove('is-cover-pick');
    document.getElementById('list-cover-hint')?.classList.add('hidden');
    document.getElementById('list-modal')?.classList.add('hidden');
    syncHashForAppState();
}

function getListItemProgress(item, tipo) {
    if (tipo === 'tv') {
        return getShowProgressInfo(item);
    }
    const completed = normalizeStatus(item.estado) === 'completed';
    return {
        progress: completed ? 100 : 0,
        colorClass: completed ? 'tvst-progress-green' : 'tvst-progress-gray',
        label: completed ? '100%' : '0%',
    };
}

function renderListModal() {
    const list = AppState.lists.find(l => l.id === AppState.selectedListId);
    if (!list) return;

    const titleEl = document.getElementById('list-modal-title');
    const gridEl = document.getElementById('list-modal-grid');
    const modal = document.getElementById('list-modal');
    const hint = document.getElementById('list-cover-hint');
    const coverBtn = document.getElementById('list-cover-btn');
    const sortSelect = document.getElementById('list-sort-select');
    const searchInput = document.getElementById('list-search-input');
    const statusFilterSelect = document.getElementById('list-status-filter');

    if (titleEl) titleEl.textContent = list.name;
    if (!gridEl) return;

    if (sortSelect && sortSelect.value !== AppState.listSortMode) {
        sortSelect.value = AppState.listSortMode;
    }
    if (searchInput && searchInput.value !== (AppState.listSearch || '')) {
        searchInput.value = AppState.listSearch || '';
    }
    if (statusFilterSelect && statusFilterSelect.value !== (AppState.listStatusFilter || 'all')) {
        statusFilterSelect.value = AppState.listStatusFilter || 'all';
    }

    modal?.classList.toggle('is-cover-pick', Boolean(AppState.listCoverPickMode));
    hint?.classList.toggle('hidden', !AppState.listCoverPickMode);
    if (coverBtn) {
        coverBtn.textContent = AppState.listCoverPickMode ? 'Cancelar portada' : 'Cambiar portada';
    }

    const baseEntries = list.itemIds
        .map((id, index) => ({ item: getLibraryItem(list.tipo, id), addedIndex: index }))
        .filter(entry => entry.item);

    const searchNeedle = normalizeSearchText(AppState.listSearch || '');
    const statusNeedle = AppState.listStatusFilter || 'all';
    const filteredEntries = baseEntries.filter(({ item }) => {
        if (statusNeedle !== 'all' && normalizeStatus(item.estado) !== statusNeedle) {
            return false;
        }
        if (searchNeedle && !normalizeSearchText(item.titulo || '').includes(searchNeedle)) {
            return false;
        }
        return true;
    });

    const items = sortListItems(filteredEntries, list.tipo, AppState.listSortMode);

    if (!baseEntries.length) {
        gridEl.innerHTML = `<p class="tvst-lists-empty">Esta lista está vacía. Añade títulos desde la ficha de detalle.</p>`;
        return;
    }

    if (!items.length) {
        gridEl.innerHTML = `<p class="tvst-lists-empty">No hay títulos que coincidan con los filtros actuales.</p>`;
        return;
    }

    const coverId = Number(list.coverId) || null;

    const safeListId = escapeHtml(list.id);
    const safeListTipo = escapeHtml(list.tipo);
    gridEl.innerHTML = items.map(({ item }) => {
        const img = safeUrl(item.portada || item.poster);
        const prog = getListItemProgress(item, list.tipo);
        const isCover = coverId === Number(item.id_tmdb);
        return `
        <article class="tvst-list-item${isCover ? ' is-cover' : ''}">
            <div class="tvst-list-item-poster-wrap">
                <button type="button" class="tvst-list-item-poster" onclick="onListItemClick(${Number(item.id_tmdb)}, '${safeListTipo}')">
                    ${img
                        ? `<img src="${escapeHtml(img)}" alt="${escapeHtml(item.titulo || '')}" loading="lazy">`
                        : `<div class="tvst-poster-fallback">${escapeHtml((item.titulo || '?').slice(0, 1))}</div>`}
                    <span class="tvst-list-item-overlay">
                        <span class="tvst-list-item-overlay-title">${escapeHtml(item.titulo || 'Sin título')}</span>
                    </span>
                </button>
                ${AppState.listCoverPickMode
                    ? ''
                    : `<button type="button" class="tvst-list-item-remove" onclick="removeItemFromList('${safeListId}', ${Number(item.id_tmdb)})" title="Quitar de la lista" aria-label="Quitar de la lista">${UI_ICONS.closeSm}</button>`}
            </div>
            <div class="tvst-list-item-progress">
                <div class="tvst-progress-track">
                    <div class="tvst-progress-fill ${escapeHtml(prog.colorClass)}" style="width:${Number(prog.progress) || 0}%"></div>
                </div>
                <p class="tvst-list-item-pct">${Number(prog.progress) || 0}%</p>
            </div>
        </article>
    `;
    }).join('');
}

function sortListItems(entries, tipo, mode) {
    const sorted = [...entries];
    const byName = (a, b) => (a.item.titulo || '').localeCompare(b.item.titulo || '', 'es', { sensitivity: 'base' });
    if (mode === 'name-asc') {
        sorted.sort(byName);
    } else if (mode === 'name-desc') {
        sorted.sort((a, b) => (b.item.titulo || '').localeCompare(a.item.titulo || '', 'es', { sensitivity: 'base' }));
    } else if (mode === 'tmdb') {
        sorted.sort((a, b) => (Number(b.item.vote_average) || 0) - (Number(a.item.vote_average) || 0) || byName(a, b));
    } else if (mode === 'rating') {
        sorted.sort((a, b) => (Number(b.item.puntuacion) || 0) - (Number(a.item.puntuacion) || 0) || byName(a, b));
    } else if (mode === 'progress') {
        sorted.sort((a, b) => {
            const pa = getListItemProgress(a.item, tipo).progress;
            const pb = getListItemProgress(b.item, tipo).progress;
            return pb - pa || byName(a, b);
        });
    } else if (mode === 'year') {
        sorted.sort((a, b) => (parseInt(getItemYearString(b.item), 10) || 0) - (parseInt(getItemYearString(a.item), 10) || 0) || byName(a, b));
    } else {
        sorted.sort((a, b) => a.addedIndex - b.addedIndex);
    }
    return sorted;
}

function onListSearchInput() {
    AppState.listSearch = document.getElementById('list-search-input')?.value || '';
    renderListModal();
}

function onListStatusFilterChange() {
    AppState.listStatusFilter = document.getElementById('list-status-filter')?.value || 'all';
    renderListModal();
}

function onListSortChange() {
    AppState.listSortMode = document.getElementById('list-sort-select')?.value || 'added';
    renderListModal();
}

function onListItemClick(id_tmdb, tipo) {
    if (AppState.listCoverPickMode && AppState.selectedListId) {
        setListCover(AppState.selectedListId, id_tmdb);
        return;
    }
    openDetailFromList(id_tmdb, tipo);
}

function setListCover(listId, id_tmdb) {
    const list = AppState.lists.find(l => l.id === listId);
    if (!list) return;
    const id = Number(id_tmdb);
    if (!list.itemIds.includes(id)) return;
    list.coverId = id;
    touchUpdatedAt(list);
    AppState.listCoverPickMode = false;
    saveLocalData();
    syncToDrive();
    renderProfileLists();
    renderListModal();
    showToast('Portada actualizada', 'success');
}

function toggleListCoverPickMode() {
    if (!AppState.selectedListId) return;
    AppState.listCoverPickMode = !AppState.listCoverPickMode;
    renderListModal();
}

function openDetailFromList(id_tmdb, tipo) {
    closeListModal();
    openDetail(tipo, id_tmdb);
}

async function renameSelectedList() {
    const list = AppState.lists.find(l => l.id === AppState.selectedListId);
    if (!list) return;
    const name = await showPromptDialog({
        title: 'Renombrar lista',
        defaultValue: list.name,
        placeholder: 'Nombre de la lista…',
        confirmText: 'Guardar',
    });
    if (name == null) return;
    renameList(list.id, name);
}

async function deleteSelectedList() {
    const list = AppState.lists.find(l => l.id === AppState.selectedListId);
    if (!list) return;
    const confirmed = await showConfirmDialog({
        title: 'Eliminar lista',
        message: `¿Eliminar la lista «${list.name}»? Los títulos no se borran de tu biblioteca.`,
        confirmText: 'Eliminar',
        danger: true,
    });
    if (!confirmed) return;
    deleteList(list.id);
    showToast('Lista eliminada', 'success');
}

/**
 * Exporta la lista abierta como JSON portable (solo lectura / compartir archivo).
 * No mezcla cuentas: es un fichero local descargable.
 */
function exportSelectedList() {
    const list = AppState.lists.find(l => l.id === AppState.selectedListId);
    if (!list) {
        showToast('Abre una lista primero', 'info');
        return;
    }

    const items = (list.itemIds || []).map((id) => {
        const item = getLibraryItem(list.tipo, id);
        if (!item) {
            return {
                id_tmdb: Number(id),
                tipo: list.tipo,
                missing: true,
            };
        }
        return {
            id_tmdb: item.id_tmdb,
            tipo: list.tipo,
            titulo: item.titulo || '',
            titulo_original: item.titulo_original || '',
            portada: item.portada || null,
            fecha_estreno: item.fecha_estreno || null,
            vote_average: item.vote_average ?? null,
            estado: item.estado || null,
            puntuacion: Number(item.puntuacion) > 0 ? Number(item.puntuacion) : 0,
            favorito: Boolean(item.favorito),
        };
    });

    const payload = {
        format: 'seenit-list-v1',
        exportedAt: new Date().toISOString(),
        list: {
            name: list.name,
            tipo: list.tipo,
            coverId: list.coverId || null,
            itemCount: items.length,
            items,
        },
    };

    const safeName = String(list.name || 'lista')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 40) || 'lista';
    const date = new Date().toISOString().split('T')[0];
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `seenit_lista_${safeName}_${date}.json`;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast('Lista exportada', 'success');
}

function openListPicker() {
    const item = AppState.selectedItem;
    if (!item || !isItemAlreadyAdded(item.tipo, item.id_tmdb)) {
        showToast('Añade el título primero', 'info');
        return;
    }

    const modal = document.getElementById('list-picker-modal');
    const body = document.getElementById('list-picker-body');
    if (!modal || !body) return;

    const lists = getListsByTipo(item.tipo);
    const rows = lists.length
        ? lists.map(list => {
            const inList = list.itemIds.includes(Number(item.id_tmdb));
            return `
                <button type="button" class="tvst-list-picker-row${inList ? ' is-in' : ''}" onclick="toggleSelectedInList('${escapeHtml(list.id)}')">
                    <span>${escapeHtml(list.name)}</span>
                    <span class="tvst-list-picker-check">${inList ? UI_ICONS.check : UI_ICONS.plus}</span>
                </button>
            `;
        }).join('')
        : `<p class="tvst-lists-empty">No hay listas de ${item.tipo === 'movie' ? 'películas' : 'series'}.</p>`;

    body.innerHTML = `
        ${rows}
        <button type="button" class="tvst-list-picker-create" onclick="createListFromPicker()">+ Crear lista nueva</button>
    `;
    modal.classList.remove('hidden');
}

function closeListPicker() {
    document.getElementById('list-picker-modal')?.classList.add('hidden');
}

function toggleSelectedInList(listId) {
    const item = AppState.selectedItem;
    if (!item) return;
    const list = AppState.lists.find(l => l.id === listId);
    if (!list || list.tipo !== item.tipo) return;

    const id = Number(item.id_tmdb);
    if (list.itemIds.includes(id)) {
        removeItemFromList(listId, id);
        showToast('Quitado de la lista', 'info');
    } else {
        addItemToList(listId, id);
        showToast('Añadido a la lista', 'success');
    }
    openListPicker();
    renderProfileLists();
    renderDetailInfo(item);
}

async function createListFromPicker() {
    const item = AppState.selectedItem;
    if (!item) return;
    const list = await promptCreateList(item.tipo, { addSelectedItem: true });
    if (list) openListPicker();
}

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function safeUrl(url) {
    if (!url) return '';
    const trimmed = String(url).trim();
    if (!trimmed) return '';
    if (/^(https?:|\/|\.\/)/i.test(trimmed)) return trimmed;
    return '';
}

function escapeCssUrl(url) {
    const safe = safeUrl(url);
    if (!safe) return '';
    return safe.replace(/['"\\()\r\n]/g, (ch) => encodeURIComponent(ch));
}

let activeDialogResolve = null;

function resolveAppDialog(result) {
    const modal = document.getElementById('app-dialog-modal');
    const resolveFn = activeDialogResolve;
    activeDialogResolve = null;
    modal?.classList.add('hidden');
    if (resolveFn) resolveFn(result);
}

function openAppDialog({
    mode = 'confirm',
    title = 'Confirmar',
    message = '',
    defaultValue = '',
    placeholder = '',
    confirmText = 'Aceptar',
    cancelText = 'Cancelar',
    danger = false,
    allowDismiss = false,
} = {}) {
    if (activeDialogResolve) {
        resolveAppDialog(mode === 'prompt' || allowDismiss ? null : false);
    }

    const modal = document.getElementById('app-dialog-modal');
    const titleEl = document.getElementById('app-dialog-title');
    const msgEl = document.getElementById('app-dialog-message');
    const inputEl = document.getElementById('app-dialog-input');
    const cancelBtn = document.getElementById('app-dialog-cancel');
    const confirmBtn = document.getElementById('app-dialog-confirm');

    if (!modal || !titleEl || !msgEl || !inputEl || !cancelBtn || !confirmBtn) {
        return Promise.resolve(mode === 'prompt' || allowDismiss ? null : false);
    }

    titleEl.textContent = title;
    msgEl.textContent = message;
    msgEl.classList.toggle('hidden', !message);

    const isPrompt = mode === 'prompt';
    inputEl.classList.toggle('hidden', !isPrompt);
    inputEl.value = isPrompt ? String(defaultValue ?? '') : '';
    inputEl.placeholder = placeholder || '';

    cancelBtn.textContent = cancelText;
    confirmBtn.textContent = confirmText;
    confirmBtn.classList.toggle('is-danger', Boolean(danger));

    return new Promise((resolve) => {
        activeDialogResolve = (raw) => {
            if (isPrompt) {
                resolve(typeof raw === 'string' ? raw : null);
            } else if (allowDismiss && raw === null) {
                resolve(null);
            } else {
                resolve(Boolean(raw));
            }
        };

        cancelBtn.onclick = () => resolveAppDialog(isPrompt ? null : false);
        confirmBtn.onclick = () => resolveAppDialog(isPrompt ? inputEl.value : true);
        inputEl.onkeydown = (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                resolveAppDialog(inputEl.value);
            } else if (e.key === 'Escape') {
                e.preventDefault();
                resolveAppDialog(null);
            }
        };
        modal.onkeydown = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                resolveAppDialog(isPrompt || allowDismiss ? null : false);
            }
        };

        modal.classList.remove('hidden');
        requestAnimationFrame(() => {
            if (isPrompt) {
                inputEl.focus();
                inputEl.select();
            } else {
                confirmBtn.focus();
            }
        });
    });
}

function showConfirmDialog(options = {}) {
    return openAppDialog({ ...options, mode: 'confirm' });
}

function showPromptDialog(options = {}) {
    return openAppDialog({ ...options, mode: 'prompt' });
}

function formatWatchDuration(totalMinutes) {
    const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
    const totalHours = Math.floor(mins / 60);
    const months = Math.floor(totalHours / (24 * 30));
    const days = Math.floor((totalHours % (24 * 30)) / 24);
    const hours = totalHours % 24;
    if (months === 0 && days === 0 && hours === 0) {
        return `${mins} min`;
    }
    return `${months} meses · ${days} días · ${hours} h`;
}

function formatCompactDuration(totalMinutes, { ultraShort = false } = {}) {
    const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
    if (mins < 60) {
        return ultraShort ? `${mins}m` : `${mins} min`;
    }
    const totalHours = Math.floor(mins / 60);
    const remMins = mins % 60;
    if (totalHours < 24) {
        if (ultraShort) return remMins > 0 ? `${totalHours}h ${remMins}m` : `${totalHours}h`;
        return remMins > 0 ? `${totalHours} h ${remMins} min` : `${totalHours} h`;
    }
    const days = Math.floor(totalHours / 24);
    const hours = totalHours % 24;
    if (days < 30) {
        if (ultraShort) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
        return hours > 0
            ? `${days} ${days === 1 ? 'día' : 'días'} ${hours} h`
            : `${days} ${days === 1 ? 'día' : 'días'}`;
    }
    const months = Math.floor(days / 30);
    const remDays = days % 30;
    if (ultraShort) return remDays > 0 ? `${months}me ${remDays}d` : `${months}me`;
    return remDays > 0
        ? `${months} ${months === 1 ? 'mes' : 'meses'} ${remDays} ${remDays === 1 ? 'día' : 'días'}`
        : `${months} ${months === 1 ? 'mes' : 'meses'}`;
}

function getShowEpisodeRuntimeMinutes(show) {
    const stored = Number(show?.episode_run_time);
    if (stored > 0) return stored;
    return 45;
}

function getShowEstimatedTotalEpisodes(show) {
    if (!show || show.tipo === 'movie') return 0;
    if (show.episodios_emitidos != null && Number(show.episodios_emitidos) >= 0) {
        return Number(show.episodios_emitidos);
    }
    const includeSpecials = typeof shouldIncludeSpecials === 'function' ? shouldIncludeSpecials() : false;
    const seasons = Array.isArray(show.temporadas)
        ? show.temporadas.filter(s => includeSpecials || (!s.especial && Number(s.numero) !== 0))
        : [];
    const fromSeasons = seasons.reduce((acc, s) => acc + Math.max(0, Number(s.episodio_count ?? s.episode_count) || 0), 0);
    if (fromSeasons > 0) return fromSeasons;
    return Math.max(0, Number(show.numero_episodios) || 0);
}

function getShowRemainingTimeInfo(show, options = {}) {
    if (!show || show.tipo === 'movie') return null;
    if (!options.includeDropped && normalizeStatus(show.estado) === 'dropped') {
        return {
            remainingEpisodes: 0,
            remainingMinutes: 0,
            label: '0 min',
            shortLabel: '0m',
        };
    }

    const totalEpisodes = getShowEstimatedTotalEpisodes(show);
    const inLibrary = isItemAlreadyAdded('tv', show.id_tmdb);
    let consumedCount = 0;
    if (inLibrary) {
        if (show.episodios_consumidos_count != null && Number(show.episodios_consumidos_count) >= 0) {
            consumedCount = Number(show.episodios_consumidos_count);
        } else {
            const watchedSet = new Set(Array.isArray(show.capitulos_vistos) ? show.capitulos_vistos : []);
            const skippedList = Array.isArray(show.capitulos_saltados) ? show.capitulos_saltados : [];
            for (const id of skippedList) watchedSet.add(id);
            consumedCount = watchedSet.size;
        }
    }

    const remainingEpisodes = Math.max(0, totalEpisodes - consumedCount);
    const runtime = getShowEpisodeRuntimeMinutes(show);
    const remainingMinutes = remainingEpisodes * runtime;

    return {
        remainingEpisodes,
        remainingMinutes,
        label: formatCompactDuration(remainingMinutes),
        shortLabel: `~${formatCompactDuration(remainingMinutes, { ultraShort: true })}`,
    };
}

function getTopGenreStats(items, limit = 5) {
    const counts = new Map();
    for (const item of items || []) {
        const genres = Array.isArray(item?.generos) ? item.generos : [];
        const seenInItem = new Set();
        for (const raw of genres) {
            const name = String(raw || '').trim();
            if (!name || seenInItem.has(name)) continue;
            seenInItem.add(name);
            counts.set(name, (counts.get(name) || 0) + 1);
        }
    }
    return [...counts.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'))
        .slice(0, limit);
}

function renderGenreBarsHtml(genreEntries, totalItems) {
    if (!genreEntries.length) {
        return '<p class="tvst-stats-caption">Sin géneros registrados todavía.</p>';
    }
    const maxCount = Math.max(1, genreEntries[0][1]);
    return `
        <div class="tvst-stats-bars">
            ${genreEntries.map(([name, count]) => {
                const widthPct = Math.max(8, Math.round((count / maxCount) * 100));
                const sharePct = totalItems > 0 ? Math.round((count / totalItems) * 100) : 0;
                return `
                    <div class="tvst-stats-bar-row">
                        <span class="tvst-stats-bar-name" title="${escapeHtml(name)}">${escapeHtml(name)}</span>
                        <div class="tvst-stats-bar-track">
                            <div class="tvst-stats-bar-fill" style="width:${widthPct}%"></div>
                        </div>
                        <span class="tvst-stats-bar-count">${count} · ${sharePct}%</span>
                    </div>
                `;
            }).join('')}
        </div>
    `;
}

function renderWatchStats() {
    const seriesEl = document.getElementById('stats-series-time');
    const seriesCountEl = document.getElementById('stats-series-count');
    const seriesEpsEl = document.getElementById('stats-series-episodes');
    const seriesRatingEl = document.getElementById('stats-series-rating');
    const seriesRatingSubEl = document.getElementById('stats-series-rating-sub');
    const seriesCompletedEl = document.getElementById('stats-series-completed');
    const seriesCompletedSubEl = document.getElementById('stats-series-completed-sub');
    const seriesRemTimeEl = document.getElementById('stats-series-remaining-time');
    const seriesRemSubEl = document.getElementById('stats-series-remaining-sub');
    const seriesExtEl = document.getElementById('stats-series-extended');

    const moviesEl = document.getElementById('stats-movies-time');
    const moviesWatchedEl = document.getElementById('stats-movies-watched');
    const moviesPendingEl = document.getElementById('stats-movies-pending');
    const moviesRatingEl = document.getElementById('stats-movies-rating');
    const moviesRatingSubEl = document.getElementById('stats-movies-rating-sub');
    const moviesAvgRuntimeEl = document.getElementById('stats-movies-avg-runtime');
    const moviesAvgRuntimeSubEl = document.getElementById('stats-movies-avg-runtime-sub');
    const moviesPendingTimeEl = document.getElementById('stats-movies-pending-time');
    const moviesPendingSubEl = document.getElementById('stats-movies-pending-sub');
    const moviesExtEl = document.getElementById('stats-movies-extended');

    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();

    let seriesMinutes = 0;
    let totalEpisodesWatched = 0;
    let totalEpisodesSkipped = 0;
    let seriesRemainingMinutes = 0;
    let seriesRemainingEpisodes = 0;
    let seriesScoreSum = 0;
    let seriesScoreCount = 0;
    let epsThisMonth = 0;
    let minsThisMonth = 0;
    let epsThisYear = 0;
    let minsThisYear = 0;
    let seriesFavCount = 0;

    const statusCounts = {
        watching: 0,
        completed: 0,
        pending: 0,
        standby: 0,
        dropped: 0,
    };

    for (const show of AppState.shows) {
        const runtime = getShowEpisodeRuntimeMinutes(show);
        const watchedIds = Array.isArray(show.capitulos_vistos) ? show.capitulos_vistos : [];
        const skippedIds = Array.isArray(show.capitulos_saltados) ? show.capitulos_saltados : [];
        const watchedEvents = watchedIds.reduce((sum, epId) => sum + getEpisodeWatchCount(show, epId), 0);
        totalEpisodesWatched += watchedEvents;
        totalEpisodesSkipped += skippedIds.length;
        seriesMinutes += watchedEvents * runtime;

        if (show.favorito) seriesFavCount += 1;

        const score = Number(show.puntuacion);
        if (Number.isFinite(score) && score > 0) {
            seriesScoreSum += score;
            seriesScoreCount += 1;
        }

        const st = normalizeStatus(show.estado);
        if (Object.prototype.hasOwnProperty.call(statusCounts, st)) {
            statusCounts[st] += 1;
        } else {
            statusCounts.pending += 1;
        }

        if (st !== 'dropped') {
            const rem = getShowRemainingTimeInfo(show);
            if (rem) {
                seriesRemainingEpisodes += rem.remainingEpisodes;
                seriesRemainingMinutes += rem.remainingMinutes;
            }
        }

        const dateMap = show.capitulos_vistos_fecha && typeof show.capitulos_vistos_fecha === 'object'
            ? show.capitulos_vistos_fecha
            : null;
        if (dateMap) {
            for (const epId of watchedIds) {
                const iso = dateMap[epId];
                if (!iso) continue;
                const d = new Date(iso);
                if (Number.isNaN(d.getTime())) continue;
                if (d.getFullYear() === curYear) {
                    epsThisYear += 1;
                    minsThisYear += runtime;
                    if (d.getMonth() === curMonth) {
                        epsThisMonth += 1;
                        minsThisMonth += runtime;
                    }
                }
            }
        }
    }

    const totalShows = AppState.shows.length;
    const completedSeriesPct = totalShows > 0 ? Math.round((statusCounts.completed / totalShows) * 100) : 0;

    if (seriesCountEl) seriesCountEl.textContent = String(totalShows);
    if (seriesEpsEl) seriesEpsEl.textContent = totalEpisodesWatched.toLocaleString('es-ES');
    if (seriesRatingEl) seriesRatingEl.textContent = seriesScoreCount > 0 ? (seriesScoreSum / seriesScoreCount).toFixed(1) : '—';
    if (seriesRatingSubEl) seriesRatingSubEl.textContent = seriesScoreCount > 0 ? `en ${seriesScoreCount} ${seriesScoreCount === 1 ? 'serie' : 'series'}` : 'Sin puntuar';
    if (seriesCompletedEl) seriesCompletedEl.textContent = String(statusCounts.completed);
    if (seriesCompletedSubEl) seriesCompletedSubEl.textContent = `${completedSeriesPct}% de tu lista`;
    if (seriesEl) seriesEl.textContent = formatWatchDuration(seriesMinutes);
    if (seriesRemTimeEl) seriesRemTimeEl.textContent = formatCompactDuration(seriesRemainingMinutes);
    if (seriesRemSubEl) {
        seriesRemSubEl.textContent = `${seriesRemainingEpisodes.toLocaleString('es-ES')} ${seriesRemainingEpisodes === 1 ? 'episodio pendiente' : 'episodios pendientes'}`;
    }

    if (seriesExtEl) {
        const statusItems = [
            { key: 'watching', label: 'Viendo', count: statusCounts.watching },
            { key: 'completed', label: 'Completadas', count: statusCounts.completed },
            { key: 'pending', label: 'Pendientes', count: statusCounts.pending },
            { key: 'standby', label: 'En espera', count: statusCounts.standby },
            { key: 'dropped', label: 'Abandonadas', count: statusCounts.dropped },
        ].filter(s => s.count > 0);

        const topSeriesGenres = getTopGenreStats(AppState.shows, 5);

        seriesExtEl.innerHTML = `
            <div class="tvst-stats-block">
                <h3 class="tvst-stats-label">Actividad de episodios</h3>
                <div class="tvst-stats-activity-row is-3">
                    <div class="tvst-stats-mini-card">
                        <span class="tvst-stats-mini-val">${epsThisMonth.toLocaleString('es-ES')} ep.</span>
                        <span class="tvst-stats-mini-lbl">Este mes · ${escapeHtml(formatCompactDuration(minsThisMonth))}</span>
                    </div>
                    <div class="tvst-stats-mini-card">
                        <span class="tvst-stats-mini-val">${epsThisYear.toLocaleString('es-ES')} ep.</span>
                        <span class="tvst-stats-mini-lbl">En ${curYear} · ${escapeHtml(formatCompactDuration(minsThisYear))}</span>
                    </div>
                    <div class="tvst-stats-mini-card">
                        <span class="tvst-stats-mini-val">${seriesFavCount} ★</span>
                        <span class="tvst-stats-mini-lbl">${totalEpisodesSkipped > 0 ? `${totalEpisodesSkipped} ep. saltados` : 'Series favoritas'}</span>
                    </div>
                </div>
            </div>
            <div class="tvst-stats-block">
                <h3 class="tvst-stats-label">Distribución por estado</h3>
                ${totalShows > 0 ? `
                    <div class="tvst-stats-status-bar" aria-label="Distribución de series por estado">
                        ${statusItems.map(s => `<span class="tvst-stats-seg is-${s.key}" style="width:${Math.max(3, (s.count / totalShows) * 100)}%" title="${escapeHtml(s.label)}: ${s.count}"></span>`).join('')}
                    </div>
                    <div class="tvst-stats-legend">
                        ${statusItems.map(s => `
                            <span class="tvst-stats-legend-item">
                                <span class="tvst-stats-dot is-${s.key}"></span>
                                <span>${escapeHtml(s.label)} (${s.count})</span>
                            </span>
                        `).join('')}
                    </div>
                ` : '<p class="tvst-stats-caption">Añade series para ver el desglose por estado.</p>'}
            </div>
            <div class="tvst-stats-block">
                <h3 class="tvst-stats-label">Géneros más vistos</h3>
                ${renderGenreBarsHtml(topSeriesGenres, totalShows)}
            </div>
        `;
    }

    let moviesMinutes = 0;
    let moviesPendingMinutes = 0;
    let moviesWatchedCount = 0;
    let moviesPendingCount = 0;
    let moviesScoreSum = 0;
    let moviesScoreCount = 0;
    let moviesRuntimeKnownSum = 0;
    let moviesRuntimeKnownCount = 0;
    let moviesFavCount = 0;
    const decadeCounts = new Map();

    for (const movie of AppState.movies) {
        const runtime = Number(movie.runtime);
        const safeRuntime = runtime > 0 ? runtime : 100;
        const score = Number(movie.puntuacion);
        if (Number.isFinite(score) && score > 0) {
            moviesScoreSum += score;
            moviesScoreCount += 1;
        }
        if (movie.favorito) moviesFavCount += 1;

        const yearStr = getItemYearString(movie);
        const yearNum = Number(yearStr);
        if (Number.isFinite(yearNum) && yearNum >= 1900) {
            const decade = Math.floor(yearNum / 10) * 10;
            decadeCounts.set(decade, (decadeCounts.get(decade) || 0) + 1);
        }

        if (normalizeStatus(movie.estado) === 'completed') {
            moviesWatchedCount += 1;
            moviesMinutes += safeRuntime * getMovieWatchCount(movie);
            if (runtime > 0) {
                moviesRuntimeKnownSum += runtime;
                moviesRuntimeKnownCount += 1;
            }
        } else {
            moviesPendingCount += 1;
            moviesPendingMinutes += safeRuntime;
        }
    }

    const totalMovies = AppState.movies.length;
    const watchedPct = totalMovies > 0 ? Math.round((moviesWatchedCount / totalMovies) * 100) : 0;
    const avgMovieRuntime = moviesRuntimeKnownCount > 0
        ? Math.round(moviesRuntimeKnownSum / moviesRuntimeKnownCount)
        : (moviesWatchedCount > 0 ? Math.round(moviesMinutes / moviesWatchedCount) : 0);

    if (moviesWatchedEl) moviesWatchedEl.textContent = String(moviesWatchedCount);
    if (moviesPendingEl) moviesPendingEl.textContent = String(moviesPendingCount);
    if (moviesRatingEl) moviesRatingEl.textContent = moviesScoreCount > 0 ? (moviesScoreSum / moviesScoreCount).toFixed(1) : '—';
    if (moviesRatingSubEl) moviesRatingSubEl.textContent = moviesScoreCount > 0 ? `en ${moviesScoreCount} ${moviesScoreCount === 1 ? 'película' : 'películas'}` : 'Sin puntuar';
    if (moviesAvgRuntimeEl) moviesAvgRuntimeEl.textContent = avgMovieRuntime > 0 ? `${avgMovieRuntime} min` : '—';
    if (moviesAvgRuntimeSubEl) moviesAvgRuntimeSubEl.textContent = moviesWatchedCount > 0 ? 'Media por película' : 'Sin películas vistas';
    if (moviesEl) moviesEl.textContent = formatWatchDuration(moviesMinutes);
    if (moviesPendingTimeEl) moviesPendingTimeEl.textContent = formatCompactDuration(moviesPendingMinutes);
    if (moviesPendingSubEl) {
        moviesPendingSubEl.textContent = `${moviesPendingCount} ${moviesPendingCount === 1 ? 'película' : 'películas'}`;
    }

    if (moviesExtEl) {
        const watchedMovies = AppState.movies.filter(m => normalizeStatus(m.estado) === 'completed');
        const genrePool = watchedMovies.length ? watchedMovies : AppState.movies;
        const topMovieGenres = getTopGenreStats(genrePool, 5);
        const topDecades = [...decadeCounts.entries()]
            .sort((a, b) => b[1] - a[1] || b[0] - a[0])
            .slice(0, 5);

        moviesExtEl.innerHTML = `
            <div class="tvst-stats-block">
                <h3 class="tvst-stats-label">Progreso de tu videoteca</h3>
                ${totalMovies > 0 ? `
                    <div class="tvst-stats-status-bar" aria-label="Progreso de películas vistas">
                        ${moviesWatchedCount > 0 ? `<span class="tvst-stats-seg is-movie-watched" style="width:${(moviesWatchedCount / totalMovies) * 100}%"></span>` : ''}
                        ${moviesPendingCount > 0 ? `<span class="tvst-stats-seg is-movie-pending" style="width:${(moviesPendingCount / totalMovies) * 100}%"></span>` : ''}
                    </div>
                    <div class="tvst-stats-legend">
                        <span class="tvst-stats-legend-item"><span class="tvst-stats-dot is-movie-watched"></span><span>Vistas (${moviesWatchedCount} · ${watchedPct}%)</span></span>
                        <span class="tvst-stats-legend-item"><span class="tvst-stats-dot is-movie-pending"></span><span>Pendientes (${moviesPendingCount})</span></span>
                        <span class="tvst-stats-legend-item"><span>★ ${moviesFavCount} favoritas</span></span>
                    </div>
                ` : '<p class="tvst-stats-caption">Añade películas para ver tu progreso.</p>'}
            </div>
            <div class="tvst-stats-block">
                <h3 class="tvst-stats-label">Géneros favoritos</h3>
                ${renderGenreBarsHtml(topMovieGenres, genrePool.length)}
            </div>
            ${topDecades.length ? `
                <div class="tvst-stats-block">
                    <h3 class="tvst-stats-label">Décadas</h3>
                    <div class="tvst-stats-chips">
                        ${topDecades.map(([decade, count]) => `<span class="tvst-stats-chip"><span>${decade}s</span><strong>${count}</strong></span>`).join('')}
                    </div>
                </div>
            ` : ''}
        `;
    }
}

function toggleProfileExpanded(kind) {
    AppState.profileExpanded[kind] = !AppState.profileExpanded[kind];
    renderProfileView();
}

/**
 * Actualiza solo contadores de progreso (sin cambiar estado).
 */
async function refreshShowAiredCounts(show) {
    if (!show || show.tipo === 'movie') return false;
    // Skip si meta fresca y ya hay contadores (evita walk de todas las temporadas)
    if (
        !isShowMetaStale(show)
        && show.episodios_emitidos != null
        && Number(show.episodios_emitidos) >= 0
        && show.episodios_vistos_count != null
    ) {
        return false;
    }
    await ensureShowSeasonMeta(show);
    const episodes = await getOrderedEpisodes(show, { includeSpecials: shouldIncludeSpecials() });
    const airedEpisodes = episodes.filter(isEpisodeAired);
    const watchedEpisodes = airedEpisodes.filter(ep => isEpisodeWatched(show, ep.id));
    const consumedEpisodes = airedEpisodes.filter(ep => isEpisodeConsumed(show, ep.id));
    const nextAired = airedEpisodes.length;
    const nextWatched = watchedEpisodes.length;
    const nextConsumed = consumedEpisodes.length;
    const changed = Number(show.episodios_emitidos || 0) !== nextAired
        || Number(show.episodios_vistos_count || 0) !== nextWatched
        || Number(show.episodios_consumidos_count || 0) !== nextConsumed;
    show.episodios_emitidos = nextAired;
    show.episodios_vistos_count = nextWatched;
    show.episodios_consumidos_count = nextConsumed;
    return changed;
}

let profileProgressRefreshToken = 0;

async function refreshProfileProgressInBackground() {
    const token = ++profileProgressRefreshToken;
    const shows = AppState.shows.filter(show =>
        needsProfileStatusReconcile(show)
        || isShowMetaStale(show)
        || show.episodios_emitidos == null
        || show.episodios_vistos_count == null,
    );
    if (!shows.length) return;

    let changed = false;
    await mapPool(shows, 4, async (show) => {
        try {
            if (needsProfileStatusReconcile(show)) {
                const before = normalizeStatus(show.estado);
                const beforeAired = Number(show.episodios_emitidos || 0);
                const beforeWatched = Number(show.episodios_vistos_count || 0);
                const beforeConsumed = Number(show.episodios_consumidos_count || 0);
                await refreshShowStatus(show);
                if (
                    normalizeStatus(show.estado) !== before
                    || Number(show.episodios_emitidos || 0) !== beforeAired
                    || Number(show.episodios_vistos_count || 0) !== beforeWatched
                    || Number(show.episodios_consumidos_count || 0) !== beforeConsumed
                ) {
                    changed = true;
                    touchUpdatedAt(show);
                }
            } else if (await refreshShowAiredCounts(show)) {
                changed = true;
            }
        } catch (error) {
            console.warn('[App] Progress refresh falló para', show?.id_tmdb, error);
        }
    });

    if (token !== profileProgressRefreshToken) return;
    if (!changed) return;
    if (AppState.currentTab !== 'profile') return;

    saveLocalData();
    syncToDrive();
    // Re-pintar sin lanzar otro refresh en cascada
    paintProfileLibrary();
}

function paintProfileLibrary(options = {}) {
    const seriesContainer = document.getElementById('profile-series-container');
    const moviesContainer = document.getElementById('profile-movies-container');
    if (!seriesContainer || !moviesContainer) return;

    const validSeriesSorts = ['name', 'tmdb', 'rating', 'progress', 'recent', 'year'];
    const validMoviesSorts = ['name', 'tmdb', 'rating', 'recent', 'year'];
    const seriesSortEl = document.getElementById('profile-series-sort');
    const moviesSortEl = document.getElementById('profile-movies-sort');
    if (seriesSortEl && seriesSortEl.value !== AppState.profileSeriesSort) {
        seriesSortEl.value = validSeriesSorts.includes(AppState.profileSeriesSort) ? AppState.profileSeriesSort : 'name';
    }
    if (moviesSortEl && moviesSortEl.value !== AppState.profileMoviesSort) {
        moviesSortEl.value = validMoviesSorts.includes(AppState.profileMoviesSort) ? AppState.profileMoviesSort : 'name';
    }

    const collapsedLimit = window.matchMedia('(min-width: 768px)').matches ? 5 : 3;

    const hasSeriesFilter = Boolean(AppState.profileSeriesSearch.trim())
        || AppState.profileSeriesFilter !== 'all'
        || AppState.profileSeriesPlatform !== 'all';
    const hasMoviesFilter = Boolean(AppState.profileMoviesSearch.trim())
        || AppState.profileMoviesFilter !== 'all'
        || AppState.profileMoviesPlatform !== 'all';

    const filteredSeries = sortProfileLibraryItems(
        AppState.shows
            .filter(show => filterProfileSeries(show))
            .filter(show => matchesProfileSearch(show, AppState.profileSeriesSearch))
            .filter(show => matchesProfilePlatform(show, AppState.profileSeriesPlatform)),
        AppState.profileSeriesSort,
        'tv',
    );
    const filteredMovies = sortProfileLibraryItems(
        AppState.movies
            .filter(movie => filterProfileMovies(movie))
            .filter(movie => matchesProfileSearch(movie, AppState.profileMoviesSearch))
            .filter(movie => matchesProfilePlatform(movie, AppState.profileMoviesPlatform)),
        AppState.profileMoviesSort,
        'movie',
    );

    const seriesExpanded = Boolean(AppState.profileExpanded.series) || hasSeriesFilter;
    const moviesExpanded = Boolean(AppState.profileExpanded.movies) || hasMoviesFilter;

    seriesContainer.className = `tvst-profile-rail${seriesExpanded ? ' is-expanded' : ''}`;
    moviesContainer.className = `tvst-profile-rail${moviesExpanded ? ' is-expanded' : ''}`;

    const seriesMoreBtn = document.getElementById('profile-series-more');
    const moviesMoreBtn = document.getElementById('profile-movies-more');
    if (seriesMoreBtn) {
        seriesMoreBtn.classList.toggle('hidden', hasSeriesFilter || filteredSeries.length <= collapsedLimit);
        seriesMoreBtn.textContent = AppState.profileExpanded.series ? 'Mostrar menos' : 'Mostrar más';
    }
    if (moviesMoreBtn) {
        moviesMoreBtn.classList.toggle('hidden', hasMoviesFilter || filteredMovies.length <= collapsedLimit);
        moviesMoreBtn.textContent = AppState.profileExpanded.movies ? 'Mostrar menos' : 'Mostrar más';
    }

    const updateMeta = (elId, filteredCount, totalCount, kind, hasFilter) => {
        const metaEl = document.getElementById(elId);
        if (!metaEl) return;
        if (!hasFilter) {
            metaEl.classList.add('hidden');
            metaEl.innerHTML = '';
            return;
        }
        const noun = kind === 'movies'
            ? (filteredCount === 1 ? 'película' : 'películas')
            : (filteredCount === 1 ? 'serie' : 'series');
        metaEl.classList.remove('hidden');
        metaEl.innerHTML = `
            <span>${filteredCount} de ${totalCount} ${noun}</span>
            <button type="button" class="tvst-profile-meta-reset" onclick="resetProfileFilters('${kind}')">Limpiar filtros</button>
        `;
    };

    updateMeta('profile-series-meta', filteredSeries.length, AppState.shows.length, 'series', hasSeriesFilter);
    updateMeta('profile-movies-meta', filteredMovies.length, AppState.movies.length, 'movies', hasMoviesFilter);

    seriesContainer.innerHTML = renderProfileCards(filteredSeries, 'tv', {
        filtered: hasSeriesFilter,
        hasLibraryItems: AppState.shows.length > 0,
    });
    moviesContainer.innerHTML = renderProfileCards(filteredMovies, 'movie', {
        filtered: hasMoviesFilter,
        hasLibraryItems: AppState.movies.length > 0,
    });

    if (!options.onlyLibrary) {
        renderProfileFavorites();
        renderProfileLists();
        renderWatchStats();
    }
}

function sortProfileLibraryItems(items, mode, type = 'tv') {
    const list = [...(items || [])];
    const byName = (a, b) => (a.titulo || '').localeCompare(b.titulo || '', 'es', { sensitivity: 'base' });
    if (mode === 'tmdb') {
        return list.sort((a, b) => {
            const aScore = Number(a.vote_average);
            const bScore = Number(b.vote_average);
            const aValid = Number.isFinite(aScore) && aScore > 0;
            const bValid = Number.isFinite(bScore) && bScore > 0;
            if (aValid && bValid && bScore !== aScore) return bScore - aScore;
            if (aValid && !bValid) return -1;
            if (!aValid && bValid) return 1;
            return byName(a, b);
        });
    }
    if (mode === 'rating') {
        return list.sort((a, b) => {
            const aScore = Number(a.puntuacion) || 0;
            const bScore = Number(b.puntuacion) || 0;
            if (bScore !== aScore) return bScore - aScore;
            return byName(a, b);
        });
    }
    if (mode === 'progress' && type === 'tv') {
        return list.sort((a, b) => {
            const aProg = getShowProgressInfo(a).progress;
            const bProg = getShowProgressInfo(b).progress;
            if (bProg !== aProg) return bProg - aProg;
            return byName(a, b);
        });
    }
    if (mode === 'recent') {
        return list.sort((a, b) => {
            const aMs = parseModifiedMs(a.updatedAt || a.addedAt);
            const bMs = parseModifiedMs(b.updatedAt || b.addedAt);
            if (bMs !== aMs) return bMs - aMs;
            return byName(a, b);
        });
    }
    if (mode === 'year') {
        return list.sort((a, b) => {
            const aYear = Number(getItemYearString(a)) || 0;
            const bYear = Number(getItemYearString(b)) || 0;
            if (bYear !== aYear) return bYear - aYear;
            return byName(a, b);
        });
    }
    return list.sort(byName);
}

function filterProfileSeries(show) {
    const status = normalizeStatus(show.estado);
    if (AppState.profileSeriesFilter === 'all') return true;
    return status === AppState.profileSeriesFilter;
}

function filterProfileMovies(movie) {
    const status = normalizeStatus(movie.estado);
    if (AppState.profileMoviesFilter === 'all') return true;
    if (AppState.profileMoviesFilter === 'completed') return status === 'completed';
    return status !== 'completed';
}

function matchesProfileSearch(item, query) {
    const q = normalizeSearchText(query);
    if (!q) return true;
    const tokens = q.split(/\s+/).filter(Boolean);
    if (!tokens.length) return true;
    const haystack = normalizeSearchText([
        item.titulo,
        item.titulo_original,
        item.original_title,
        item.original_name,
        Array.isArray(item.generos) ? item.generos.join(' ') : '',
        getItemYearString(item),
    ].filter(Boolean).join(' '));
    return tokens.every(token => haystack.includes(token));
}

function matchesProfilePlatform(item, platform) {
    if (!platform || platform === 'all') return true;
    const names = getMovieProviderNames(item);
    if (platform === PROVIDER_OTHER) {
        return names.some(name => !isFeaturedProvider(name));
    }
    return names.includes(platform);
}

function collectUniqueProviders(items) {
    const present = new Set();
    let hasOtros = false;
    for (const item of items || []) {
        for (const name of getMovieProviderNames(item)) {
            if (isFeaturedProvider(name)) present.add(name);
            else hasOtros = true;
        }
    }
    const list = FEATURED_PROVIDERS.filter(name => present.has(name));
    if (hasOtros) list.push(PROVIDER_OTHER);
    return list;
}

function populatePlatformSelect(selectId, items, selected) {
    const el = document.getElementById(selectId);
    if (!el) return;
    const providers = collectUniqueProviders(items);
    const current = selected || 'all';
    el.innerHTML = [
        '<option value="all">Todas las plataformas</option>',
        ...providers.map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`),
    ].join('');
    el.value = providers.includes(current) || current === 'all' ? current : 'all';
}

function populatePlatformFilters() {
    // Migrar valores antiguos del perfil a canónicos
    if (AppState.profileSeriesPlatform && AppState.profileSeriesPlatform !== 'all' && AppState.profileSeriesPlatform !== PROVIDER_OTHER) {
        const n = normalizeProviderName(AppState.profileSeriesPlatform);
        AppState.profileSeriesPlatform = isFeaturedProvider(n) ? n : PROVIDER_OTHER;
    }
    if (AppState.profileMoviesPlatform && AppState.profileMoviesPlatform !== 'all' && AppState.profileMoviesPlatform !== PROVIDER_OTHER) {
        const n = normalizeProviderName(AppState.profileMoviesPlatform);
        AppState.profileMoviesPlatform = isFeaturedProvider(n) ? n : PROVIDER_OTHER;
    }
    populatePlatformSelect('profile-series-platform', AppState.shows, AppState.profileSeriesPlatform);
    populatePlatformSelect('profile-movies-platform', AppState.movies, AppState.profileMoviesPlatform);
    AppState.profileSeriesPlatform = document.getElementById('profile-series-platform')?.value || 'all';
    AppState.profileMoviesPlatform = document.getElementById('profile-movies-platform')?.value || 'all';
}

async function ensureProvidersForLibrary(tipo) {
    const items = tipo === 'movie' ? AppState.movies : AppState.shows;
    const prefix = tipo === 'movie' ? 'movie' : 'tv';
    const missing = items.filter(item => (
        !Array.isArray(item.watch_providers)
        && !failedProviderFetchKeys.has(`${prefix}:${item.id_tmdb}`)
    ));
    if (!missing.length || typeof getWatchProviders !== 'function') {
        return { fetchedCount: 0, failedCount: 0 };
    }

    const batch = missing.slice(0, 20);
    let fetchedCount = 0;
    let failedCount = 0;

    await mapPool(batch, 5, async (item) => {
        try {
            const providers = await getWatchProviders(prefix, item.id_tmdb);
            item.watch_providers = providers?.length ? providers : [];
            failedProviderFetchKeys.delete(`${prefix}:${item.id_tmdb}`);
            fetchedCount += 1;
        } catch (error) {
            console.warn('[App] No se pudieron cargar providers:', item.titulo, error);
            failedProviderFetchKeys.add(`${prefix}:${item.id_tmdb}`);
            failedCount += 1;
        }
    });

    if (fetchedCount > 0) {
        saveLocalData();
    }
    return { fetchedCount, failedCount };
}

async function onProfilePlatformChange(kind) {
    const selectId = kind === 'movies' ? 'profile-movies-platform' : 'profile-series-platform';
    const value = document.getElementById(selectId)?.value || 'all';
    if (kind === 'movies') {
        AppState.profileMoviesPlatform = value;
    } else {
        AppState.profileSeriesPlatform = value;
    }

    if (value !== 'all') {
        showLoading(true);
        try {
            await ensureProvidersForLibrary(kind === 'movies' ? 'movie' : 'tv');
            populatePlatformFilters();
            if (kind === 'movies') {
                const el = document.getElementById('profile-movies-platform');
                if (el) el.value = AppState.profileMoviesPlatform;
            } else {
                const el = document.getElementById('profile-series-platform');
                if (el) el.value = AppState.profileSeriesPlatform;
            }
        } finally {
            showLoading(false);
        }
    }
    await renderProfileView();
}

function renderProfileCards(items, type, options = {}) {
    if (items.length === 0) {
        if (options.filtered && options.hasLibraryItems) {
            const kind = type === 'tv' ? 'series' : 'movies';
            return emptyState(type === 'tv' ? 'episodes' : 'film', 'Sin coincidencias', {
                grid: true,
                subtitle: 'Prueba con otro título, estado o plataforma.',
                actionLabel: 'Limpiar filtros',
                actionOnClick: `resetProfileFilters('${kind}')`,
            });
        }
        return emptyState(type === 'tv' ? 'episodes' : 'film', 'No hay contenido en esta categoría', {
            grid: true,
            subtitle: 'Busca títulos en Explorar y añádelos a tu biblioteca.',
            actionLabel: 'Explorar',
            actionOnClick: "switchTab('explore')",
        });
    }

    const safeType = escapeHtml(type);
    return items.map(item => {
        const personalRating = item.puntuacion && item.puntuacion > 0 ? Number(item.puntuacion) : null;
        const tmdbRating = item.vote_average !== undefined && item.vote_average !== null
            ? Number(item.vote_average)
            : null;
        const progressData = type === 'tv' ? getShowProgressInfo(item) : null;
        const remainingInfo = type === 'tv' && normalizeStatus(item.estado) !== 'dropped'
            ? getShowRemainingTimeInfo(item)
            : null;
        const statusBadge = getStatusBadge(item.estado);
        const isFav = Boolean(item.favorito);
        const poster = safeUrl(item.portada);

        return `
        <div class="profile-card cursor-pointer flex flex-col${normalizeStatus(item.estado) === 'standby' ? ' is-standby' : ''}" onclick="openDetail('${safeType}', ${Number(item.id_tmdb)})">
            <div class="tvst-profile-poster-wrap">
                ${poster ? `<img src="${escapeHtml(poster)}" alt="${escapeHtml(item.titulo || '')}" class="w-full h-full object-cover">` : `<div class="tvst-poster-fallback">${UI_ICONS.film}</div>`}
                ${tmdbRating !== null ? `<div class="tvst-poster-score is-tmdb">${tmdbRating.toFixed(1)}</div>` : ''}
                ${personalRating !== null ? `<div class="tvst-poster-score is-user">${UI_ICONS.starSm}<span>${personalRating.toFixed(1)}</span></div>` : ''}
                <button type="button" class="tvst-card-fav${isFav ? ' is-active' : ''}" onclick="toggleFavoriteFromCard(event, '${safeType}', ${Number(item.id_tmdb)})" aria-label="Favorito" title="${isFav ? 'Quitar de favoritos' : 'Añadir a favoritos'}">${UI_ICONS.star}</button>
            </div>
            <h3 class="tvst-profile-card-title">${escapeHtml(item.titulo || '')}</h3>
            ${statusBadge}
            ${progressData ? `
                <div class="w-full">
                    <div class="tvst-progress-track">
                        <div class="tvst-progress-fill ${progressData.colorClass}" style="width: ${progressData.progress}%;"></div>
                    </div>
                    ${remainingInfo && remainingInfo.remainingEpisodes > 0
                        ? `<div class="tvst-profile-card-meta-row"><span>${progressData.progress}%</span><span class="tvst-profile-card-rem">${escapeHtml(remainingInfo.shortLabel)}</span></div>`
                        : `<p class="tvst-profile-card-pct">${progressData.progress}%</p>`}
                </div>
            ` : ''}
        </div>`;
    }).join('');
}

/**
 * Renderiza la pestaña Ajustes
 */
/**
 * Renderiza la pestaña Información del detalle
 */
function buildTmdbScoreRingMarkup(voteAverageRaw, voteCountRaw, { hero = false } = {}) {
    const num = Number(voteAverageRaw);
    const hasScore = Number.isFinite(num) && num > 0;
    const score = hasScore ? Math.min(10, Math.max(0, num)) : 0;
    const scoreText = hasScore ? score.toFixed(1) : 'N/D';
    const radius = 21;
    const circumference = 2 * Math.PI * radius;
    const offset = hasScore ? circumference * (1 - (score / 10)) : circumference;
    let tierClass = 'is-none';
    if (hasScore) {
        if (score >= 7.5) tierClass = 'is-high';
        else if (score >= 5.5) tierClass = 'is-mid';
        else tierClass = 'is-low';
    }
    const votesText = formatChartVotes(voteCountRaw) || 'Sin votos';
    return `
        <div class="tvst-tmdb-ring-card${hero ? ' is-hero' : ''}" aria-label="Nota TMDB: ${escapeHtml(scoreText)} de 10 (${escapeHtml(votesText)})">
            <div class="tvst-tmdb-ring ${tierClass}">
                <svg class="tvst-tmdb-ring-svg" viewBox="0 0 52 52" aria-hidden="true">
                    <circle class="tvst-tmdb-ring-track" cx="26" cy="26" r="${radius}" />
                    <circle class="tvst-tmdb-ring-arc" cx="26" cy="26" r="${radius}" stroke-dasharray="${circumference.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}" />
                </svg>
                <span class="tvst-tmdb-ring-value">${escapeHtml(scoreText)}</span>
            </div>
            <div class="tvst-tmdb-ring-meta">
                <span class="tvst-tmdb-ring-kicker">TMDB</span>
                <span class="tvst-tmdb-ring-votes">${escapeHtml(votesText)}</span>
            </div>
        </div>
    `;
}

function buildDetailMovieRewatchMarkup(item, inLibrary) {
    if (!item || item.tipo !== 'movie' || !inLibrary) return '';
    if (normalizeStatus(item.estado) !== 'completed') return '';

    const idTmdb = Number(item.id_tmdb) || 0;
    const watchCount = getMovieWatchCount(item);
    const hasRepeat = watchCount >= 2;
    const hist = Array.isArray(item.watchHistory) ? item.watchHistory : [];
    const formatDateChip = (iso) => {
        if (!iso) return 'Fecha guardada';
        const d = new Date(iso);
        return Number.isNaN(d.getTime())
            ? String(iso).slice(0, 10)
            : d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
    };

    return `
        <div class="tvst-movie-rewatch-row">
            <button type="button"
                class="tvst-movie-rewatch-btn${hasRepeat ? ' has-repeat' : ''}"
                onclick="registerMovieRewatch(${idTmdb})">
                ${DETAIL_HERO_ACTION_ICONS.rewatch}
                <span>${hasRepeat ? 'Vuelta a ver' : 'Volver a ver'}</span>
                ${hasRepeat ? `<span class="tvst-rewatch-count-pill">x${watchCount}</span>` : ''}
            </button>
        </div>
        ${hist.length ? `
            <div class="tvst-rewatch-history-list" aria-label="Historial de visionados">
                ${hist.map((ts, idx) => `<span class="tvst-rewatch-history-item">Visionado #${idx + 1} · ${escapeHtml(formatDateChip(ts))}</span>`).join('')}
            </div>` : ''}
    `;
}

function renderDetailInfo(item) {
    const container = document.getElementById('detail-info-panel');
    if (!container) return;

    const cast = item?.credits?.cast || [];
    const recommendations = item?.recommendations || [];
    const overview = item?.overview || 'Sin descripción disponible.';
    const personal = item?.puntuacion && item.puntuacion > 0 ? Number(item.puntuacion) : 0;
    const providers = item?.watch_providers || [];
    const inLibrary = isItemAlreadyAdded(item.tipo, item.id_tmdb);
    const personalLabel = personal > 0 ? personal.toFixed(1) : '—';
    const movieRewatchHtml = buildDetailMovieRewatchMarkup(item, inLibrary);

    const ratingControl = inLibrary ? `
        <div class="tvst-nota-modern">
            <div class="tvst-nota-user-block">
                <span class="tvst-nota-user-label">Tu nota</span>
                <div class="tvst-nota-score" id="detail-personal-score">${personalLabel}</div>
            </div>
            <div class="tvst-nota-stars" role="group" aria-label="Tu puntuación">
                ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `
                    <button type="button"
                        class="tvst-nota-star${n <= Math.round(personal) ? ' is-on' : ''}"
                        onclick="setPersonalRating(${n})"
                        aria-label="${n}">${UI_ICONS.star}</button>
                `).join('')}
            </div>
            <p class="tvst-nota-hint">Toca una estrella para cambiar tu nota</p>
            ${personal > 0 ? `<button type="button" class="tvst-clear-rating" onclick="setPersonalRating(0)">Quitar nota</button>` : ''}
            ${movieRewatchHtml}
        </div>
    ` : `
        <p class="tvst-info-overview">Añádela a tu lista para puntuarla.</p>
    `;

    container.innerHTML = `
        <div class="tvst-info-section">
            <h3>Nota</h3>
            ${ratingControl}
        </div>
        ${renderCriticaSection(item, inLibrary)}
        <div class="tvst-info-section">
            <h3>Descripción</h3>
            <p class="tvst-info-overview">${escapeHtml(overview)}</p>
            ${item?.generos?.length ? `<p class="tvst-info-genres">${escapeHtml(item.generos.slice(0, 4).join(' · '))}</p>` : ''}
            ${item?.tipo === 'movie' && item?.fecha_estreno ? (() => {
                const parsedRelease = parseReleaseDate(String(item.fecha_estreno).slice(0, 10));
                const formattedRelease = parsedRelease
                    ? parsedRelease.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })
                    : String(item.fecha_estreno).slice(0, 10);
                return `<p class="tvst-info-genres">Estreno (${escapeHtml(getPreferredProviderCountry())}): ${escapeHtml(formattedRelease)}</p>`;
            })() : ''}
        </div>
        ${item?.tipo === 'tv' ? `<div id="episode-ratings-chart-root">${renderEpisodeRatingsChartSection(item)}</div>` : ''}
        ${renderDetailTrailerSection(item)}
        ${(() => {
            const displayProviders = getNormalizedDisplayProviders(providers);
            if (!displayProviders.length) return '';
            return `
            <div class="tvst-info-section">
                <h3>Dónde ver (${escapeHtml(getPreferredProviderCountry())})</h3>
                <div class="tvst-providers-row">
                    ${displayProviders.map(provider => {
                        const logoUrl = provider.logo_path ? safeUrl(window.getImageUrl(provider.logo_path, 'w92')) : '';
                        const subscribed = isSubscribedProvider(provider.provider_name);
                        return `
                        <span class="tvst-provider-chip${subscribed ? ' is-subscribed' : ''}">
                            ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="">` : ''}
                            <span>${escapeHtml(provider.provider_name || '')}</span>
                            ${subscribed ? '<span class="tvst-provider-chip-badge">Tuya</span>' : ''}
                        </span>
                    `;
                    }).join('')}
                </div>
            </div>`;
        })()}
        <div class="tvst-info-section">
            <h3>Reparto</h3>
            <div class="tvst-cast-rail">
                ${cast.length ? cast.map(person => {
                    const pid = Number(person.id);
                    const clickable = Number.isFinite(pid) && pid > 0;
                    const attrs = clickable
                        ? `role="button" tabindex="0" onclick="openPersonDetail(${pid})" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openPersonDetail(${pid})}"`
                        : '';
                    const profileImg = safeUrl(person.profile_path);
                    return `
                    <article class="tvst-cast-card${clickable ? ' is-clickable' : ''}" ${attrs}>
                        ${profileImg
                            ? `<img src="${escapeHtml(profileImg)}" alt="${escapeHtml(person.name || '')}" loading="lazy" onerror="handleCastImgError(this)">`
                            : `<div class="tvst-cast-fallback">${UI_ICONS.person}</div>`}
                        <div class="min-w-0">
                            <p class="text-sm font-semibold truncate">${escapeHtml(person.name || '')}</p>
                            <p class="text-xs text-gray-500 truncate">${escapeHtml(person.character || 'Actor')}</p>
                        </div>
                    </article>`;
                }).join('') : '<p class="text-sm text-gray-500">No hay reparto disponible.</p>'}
            </div>
        </div>
        <div class="tvst-info-section">
            <h3>También te gustará</h3>
            <div class="tvst-rec-rail">
                ${recommendations.length ? recommendations.map(rec => {
                    const recType = rec.tipo === 'tv' ? 'tv' : 'movie';
                    const recPoster = safeUrl(rec.portada);
                    const recAdded = isItemAlreadyAdded(recType, rec.id_tmdb);
                    return `
                    <article class="tvst-rec-card" onclick="openDetail('${recType}', ${Number(rec.id_tmdb)})">
                        ${recPoster
                            ? `<img src="${escapeHtml(recPoster)}" alt="${escapeHtml(rec.titulo || '')}" loading="lazy">`
                            : `<div class="tvst-rec-fallback">${UI_ICONS.film}</div>`}
                        <button type="button"
                            onclick="event.stopPropagation();${recAdded ? '' : ` addItem('${recType}', ${Number(rec.id_tmdb)});`}"
                            class="tvst-add-btn${recAdded ? ' is-added' : ''}"
                            ${recAdded ? 'disabled' : ''}
                            aria-label="${recAdded ? 'Ya añadido' : 'Añadir'}">${recAdded ? UI_ICONS.check : UI_ICONS.plus}</button>
                        <p class="tvst-rec-title">${escapeHtml(rec.titulo || '')}</p>
                    </article>`;
                }).join('') : '<p class="text-sm text-gray-500">No hay recomendaciones disponibles.</p>'}
            </div>
        </div>
        <div class="tvst-info-section tvst-info-attribution">
            <p class="tvst-tmdb-attribution-text">${escapeHtml(typeof window.t === 'function' ? window.t('legal.tmdbShort') : 'Este producto utiliza la API de TMDB, pero no está respaldado ni certificado por TMDB.')}</p>
        </div>
    `;
}

const SAFE_YOUTUBE_KEY_RE = /^[A-Za-z0-9_-]{6,20}$/;

function getValidItemVideos(item) {
    const raw = Array.isArray(item?.videos) ? item.videos : [];
    return raw.filter(v => v && SAFE_YOUTUBE_KEY_RE.test(String(v.key || '')));
}

function renderDetailTrailerSection(item) {
    if (!areTrailersEnabled()) return '';
    const videos = getValidItemVideos(item);
    if (!videos.length) return '';

    const activeKey = AppState.activeTrailerKey && videos.some(v => v.key === AppState.activeTrailerKey)
        ? AppState.activeTrailerKey
        : null;
    const displayVideo = activeKey
        ? videos.find(v => v.key === activeKey)
        : videos[0];

    const safeKey = displayVideo.key;
    const typeLabelMap = { Trailer: 'Tráiler', Teaser: 'Teaser', Clip: 'Clip', Featurette: 'Extra' };
    const typeLabel = typeLabelMap[displayVideo.type] || 'Vídeo';
    const badgeText = displayVideo.lang ? `${typeLabel} · ${displayVideo.lang}` : typeLabel;
    const thumbUrl = safeUrl(`https://i.ytimg.com/vi/${safeKey}/hqdefault.jpg`) || safeUrl(item.backdrop || item.portada);
    const youtubeWatchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(safeKey)}`;

    const playerHtml = activeKey ? `
        <div class="tvst-trailer-frame-wrap">
            <iframe
                src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(safeKey)}?autoplay=1&rel=0"
                title="${escapeHtml(displayVideo.name || 'Tráiler')}"
                allow="autoplay; encrypted-media; picture-in-picture"
                allowfullscreen
                loading="lazy"></iframe>
        </div>
        <div class="tvst-trailer-controls">
            <button type="button" class="tvst-trailer-btn-sec" onclick="stopDetailTrailer()">Cerrar reproductor</button>
            <a class="tvst-trailer-ext-link" href="${escapeHtml(youtubeWatchUrl)}" target="_blank" rel="noopener noreferrer">Abrir en YouTube ↗</a>
        </div>
    ` : `
        <button type="button" class="tvst-trailer-preview" onclick="playDetailTrailer('${escapeHtml(safeKey)}')" aria-label="Reproducir tráiler">
            ${thumbUrl ? `<img class="tvst-trailer-thumb" src="${escapeHtml(thumbUrl)}" alt="${escapeHtml(displayVideo.name || 'Tráiler')}" loading="lazy">` : ''}
            <div class="tvst-trailer-scrim"></div>
            <span class="tvst-trailer-play-circle" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
            </span>
            <div class="tvst-trailer-caption">
                <span class="tvst-trailer-type">${escapeHtml(badgeText)}</span>
                <span class="tvst-trailer-name">${escapeHtml(displayVideo.name || 'Ver tráiler')}</span>
            </div>
        </button>
    `;

    const chipsHtml = videos.length > 1 ? `
        <div class="tvst-trailer-chips">
            ${videos.map(v => {
                const isSelected = activeKey === v.key || (!activeKey && v.key === safeKey);
                const label = v.lang ? `${v.type === 'Trailer' ? 'Tráiler' : v.type} (${v.lang})` : (v.name || v.type);
                return `<button type="button" class="tvst-trailer-chip${isSelected ? ' is-active' : ''}" onclick="playDetailTrailer('${escapeHtml(v.key)}')">${escapeHtml(label)}</button>`;
            }).join('')}
        </div>
    ` : '';

    return `
        <div id="detail-trailer-section" class="tvst-info-section">
            <h3>Tráiler</h3>
            ${playerHtml}
            ${chipsHtml}
        </div>
    `;
}

function playDetailTrailer(key) {
    const safeKey = String(key || '');
    if (!SAFE_YOUTUBE_KEY_RE.test(safeKey) || !AppState.selectedItem) return;
    AppState.activeTrailerKey = safeKey;
    renderDetailInfo(AppState.selectedItem);
}

function stopDetailTrailer() {
    AppState.activeTrailerKey = null;
    if (AppState.selectedItem) {
        renderDetailInfo(AppState.selectedItem);
    }
}

function jumpToDetailTrailer() {
    if (!areTrailersEnabled()) return;
    const item = AppState.selectedItem;
    if (!item) return;
    const videos = getValidItemVideos(item);
    if (!videos.length) return;
    switchDetailTab('info');
    AppState.activeTrailerKey = videos[0].key;
    renderDetailInfo(item);
    requestAnimationFrame(() => {
        document.getElementById('detail-trailer-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
}

function handleCastImgError(img) {
    if (!img) return;
    img.onerror = null;
    const fallback = document.createElement('div');
    fallback.className = 'tvst-cast-fallback';
    fallback.innerHTML = UI_ICONS.person;
    img.replaceWith(fallback);
}

function renderCriticaSection(item, inLibrary) {
    if (!inLibrary) return '';

    const text = typeof item?.critica === 'string' ? item.critica : '';
    const trimmed = text.trim();
    const editing = Boolean(AppState.detailCriticaEditing);

    if (editing) {
        return `
            <div class="tvst-info-section tvst-critica-section">
                <h3>Crítica</h3>
                <textarea id="detail-critica-input" class="tvst-critica-input" rows="5" placeholder="Escribe tu crítica…">${escapeHtml(text)}</textarea>
                <button type="button" class="tvst-critica-save" onclick="saveItemCritica()">Guardar</button>
            </div>
        `;
    }

    if (trimmed) {
        return `
            <div class="tvst-info-section tvst-critica-section">
                <h3>Crítica</h3>
                <p class="tvst-critica-text">${escapeHtml(trimmed)}</p>
                <button type="button" class="tvst-critica-edit" onclick="startEditCritica()">Modificar crítica</button>
            </div>
        `;
    }

    return `
        <div class="tvst-info-section tvst-critica-section">
            <button type="button" class="tvst-critica-add" onclick="startEditCritica()">Añadir crítica</button>
        </div>
    `;
}

function startEditCritica() {
    const item = AppState.selectedItem;
    if (!item || !isItemAlreadyAdded(item.tipo, item.id_tmdb)) {
        showToast('Añádela a tu lista para escribir una crítica', 'info');
        return;
    }
    AppState.detailCriticaEditing = true;
    renderDetailInfo(AppState.selectedItem);
    requestAnimationFrame(() => {
        document.getElementById('detail-critica-input')?.focus();
    });
}

function updateCritica(type, id_tmdb, text) {
    const value = typeof text === 'string' ? text : '';
    if (type === 'movie') {
        const movie = AppState.movies.find(m => m.id_tmdb === id_tmdb);
        if (!movie) return;
        movie.critica = value;
        touchUpdatedAt(movie);
    } else {
        const show = AppState.shows.find(s => s.id_tmdb === id_tmdb);
        if (!show) return;
        show.critica = value;
        touchUpdatedAt(show);
    }
    saveLocalData();
    if (value.trim()) {
        evaluateGamification();
    }
    syncToDrive();
}

function saveItemCritica() {
    const item = AppState.selectedItem;
    if (!item) return;
    if (!isItemAlreadyAdded(item.tipo, item.id_tmdb)) {
        showToast('Añádela a tu lista para escribir una crítica', 'info');
        return;
    }
    const input = document.getElementById('detail-critica-input');
    const value = input ? input.value : '';
    updateCritica(item.tipo, item.id_tmdb, value);
    AppState.selectedItem = { ...item, critica: value };
    AppState.detailCriticaEditing = false;
    renderDetailInfo(AppState.selectedItem);
    showToast(value.trim() ? 'Crítica guardada' : 'Crítica eliminada', value.trim() ? 'success' : 'info');
}

function setPersonalRating(rating) {
    const item = AppState.selectedItem;
    if (!item) return;
    if (!isItemAlreadyAdded(item.tipo, item.id_tmdb)) {
        showToast('Añádela a tu lista para puntuar', 'info');
        return;
    }

    const value = Math.max(0, Math.min(10, Number(rating) || 0));
    updateRating(item.tipo, item.id_tmdb, value);
    AppState.selectedItem = { ...item, puntuacion: value };
    renderDetailInfo(AppState.selectedItem);
    showToast(value > 0 ? 'Nota actualizada' : 'Nota eliminada', value > 0 ? 'success' : 'info');
}

function switchDetailTab(tab, options = {}) {
    const infoTab = document.getElementById('detail-info-tab');
    const episodesTab = document.getElementById('detail-episodes-tab');
    const infoPanel = document.getElementById('detail-info-panel');
    const episodesPanel = document.getElementById('modal-episodes');

    if (!infoTab || !episodesTab || !infoPanel || !episodesPanel) return;

    if (tab === 'episodes') {
        infoTab.classList.remove('is-active');
        episodesTab.classList.add('is-active');
        infoPanel.classList.add('hidden');
        episodesPanel.classList.remove('hidden');
    } else {
        infoTab.classList.add('is-active');
        episodesTab.classList.remove('is-active');
        infoPanel.classList.remove('hidden');
        episodesPanel.classList.add('hidden');
    }

    const modalVisible = !document.getElementById('detail-modal')?.classList.contains('hidden');
    if (!options.skipHashSync && modalVisible && AppState.selectedItem?.id_tmdb) {
        syncHashForAppState({ replace: true });
    }
}

function updatePreference(key, value) {
    const prev = getPreferences();
    const next = normalizePreferences({
        ...prev,
        [key]: value,
        updatedAt: nowIso(),
    });
    AppState.preferences = next;

    if (key === 'includeSpecials') {
        AppState.shows.forEach((s) => {
            s.episodios_emitidos = null;
            s.episodios_vistos_count = null;
            s.episodios_consumidos_count = null;
        });
        invalidateTimelineCaches();
        if (AppState.selectedItem?.tipo === 'tv') {
            if (!next.includeSpecials && Number(AppState.episodeChartState?.selectedSeason) === 0) {
                AppState.episodeChartState.selectedSeason = 'all';
            }
            refreshEpisodeRatingsChartSection();
        }
    } else if (key === 'episodeRatingsChartDisplay') {
        if (AppState.selectedItem?.tipo === 'tv') {
            syncEpisodeChartStateForItem(AppState.selectedItem, { forceReset: true });
            renderDetailInfo(AppState.selectedItem);
        }
    } else if (key === 'spoilerFree') {
        if (AppState.selectedItem?.tipo === 'tv') {
            refreshEpisodeRatingsChartSection();
        }
    } else if (key === 'inactivityDays') {
        invalidateTimelineCaches();
    } else if (key === 'providerCountry') {
        if (typeof window.clearWatchProvidersCache === 'function') {
            window.clearWatchProvidersCache();
        }
        failedProviderFetchKeys.clear();
        attemptedMovieReleaseSyncKeys.clear();
        AppState.movies.forEach((m) => {
            delete m.watch_providers;
            delete m.release_date_country;
        });
        AppState.shows.forEach((s) => { delete s.watch_providers; });
        if (typeof refreshProvidersInBackground === 'function') {
            setTimeout(() => { void refreshProvidersInBackground(); }, 50);
        }
        setTimeout(() => { void ensureUpcomingMovieReleaseDates(); }, 60);
    } else if (key === 'showTrailers') {
        if (!next.showTrailers) {
            AppState.activeTrailerKey = null;
        }
        if (AppState.selectedItem) {
            updateDetailHero(AppState.selectedItem);
            renderDetailInfo(AppState.selectedItem);
        }
    } else if (key === 'showUpcomingMiniCalendar') {
        if (!next.showUpcomingMiniCalendar) {
            AppState.upcomingSeriesCal.selectedDate = null;
            AppState.upcomingMoviesCal.selectedDate = null;
        }
        rerenderUpcomingByKind('movies');
        if (AppState.timelineUpcomingCache?.builtAt > 0 || (AppState.currentTab === 'series' && AppState.seriesSubTab === 'upcoming')) {
            rerenderUpcomingByKind('series');
        }
    } else if (key === 'gamificationEnabled') {
        if (next.gamificationEnabled) {
            evaluateGamification({ silent: true });
        } else {
            clearGamificationToastQueue();
            if (AppState.currentProfileTab === 'achievements') {
                AppState.currentProfileTab = 'series';
            }
        }
        applyGamificationAppearance();
        if (AppState.currentTab === 'profile') {
            void renderProfileView();
        }
    } else if (key === 'gamificationTheme' || key === 'posterStyle' || key === 'celebrationEffects') {
        applyGamificationAppearance();
        if (AppState.currentTab === 'profile' && AppState.currentProfileTab === 'achievements') {
            renderProfileAchievements();
        }
    } else if (key === 'notifyEpisodeReleases' || key === 'notifyMovieReleases' || key === 'notifyHour') {
        scheduleNotifSyncToSw({ checkNow: false });
    }

    saveLocalData();
    syncToDrive();
    renderSettings();
}

function isIosDevice() {
    const ua = navigator.userAgent || '';
    return /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isStandalonePwa() {
    return window.matchMedia('(display-mode: standalone)').matches
        || window.navigator.standalone === true;
}

const NOTIF_SENT_STORAGE_KEY = 'seenit_notif_sent_v1';
let notifSyncDebounceTimer = null;
let notifLifecycleBound = false;

function getStoredSentNotifKeys() {
    try {
        const raw = localStorage.getItem(NOTIF_SENT_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed.map(String).slice(-250) : [];
    } catch (_) {
        return [];
    }
}

function saveStoredSentNotifKeys(keys) {
    try {
        const normalized = [...new Set((keys || []).map(String))].slice(-250);
        localStorage.setItem(NOTIF_SENT_STORAGE_KEY, JSON.stringify(normalized));
    } catch (_) {
        /* ignore */
    }
}

function getNotificationStatusMeta() {
    const ios = isIosDevice();
    const standalone = isStandalonePwa();
    const hasNotificationApi = 'Notification' in window;
    const permission = hasNotificationApi ? Notification.permission : 'unsupported';
    const prefs = getPreferences();

    if (ios && !standalone) {
        return {
            supported: false,
            needsIosInstall: true,
            permission,
            text: 'En iPhone e iPad debes añadir la PWA a tu pantalla de inicio antes de activar notificaciones.',
            tone: 'warn',
        };
    }
    if (!hasNotificationApi) {
        return {
            supported: false,
            needsIosInstall: false,
            permission,
            text: 'Este navegador no soporta notificaciones web.',
            tone: 'muted',
        };
    }
    if (permission === 'denied') {
        return {
            supported: true,
            needsIosInstall: false,
            permission,
            text: 'Permiso bloqueado en tu navegador. Actívalo desde la configuración del sitio web para recibir avisos.',
            tone: 'warn',
        };
    }
    if (prefs.notificationsEnabled && permission === 'granted') {
        return {
            supported: true,
            needsIosInstall: false,
            permission,
            text: standalone
                ? 'Avisos activos en tu PWA (se comprueban en segundo plano y al abrir la app).'
                : 'Avisos activos en este navegador (comprobación automática al usar o reanudar la app).',
            tone: 'ok',
        };
    }
    if (permission === 'granted') {
        return {
            supported: true,
            needsIosInstall: false,
            permission,
            text: 'Permiso concedido. Activa el interruptor para recibir avisos de estrenos.',
            tone: 'muted',
        };
    }
    return {
        supported: true,
        needsIosInstall: false,
        permission,
        text: 'Desactivadas. Activa el interruptor para conceder permiso en este dispositivo.',
        tone: 'muted',
    };
}

function buildNotificationSchedulePayload() {
    const prefs = getPreferences();
    const items = [];
    const seenKeys = new Set();

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const maxHorizonMs = 14 * 86400000;

    const formatLocalYmd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const inWindow = (rawDate) => {
        const s = String(rawDate || '').slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
        const parsed = new Date(`${s}T00:00:00`);
        if (Number.isNaN(parsed.getTime())) return null;
        const diff = parsed.getTime() - today.getTime();
        if (diff < 0 || diff > maxHorizonMs) return null;
        return formatLocalYmd(parsed);
    };

    const addShowEpisodeEntry = (show, epNum, seasonNum, epName, airDate) => {
        const dateKey = inWindow(airDate);
        if (!dateKey || !show?.id_tmdb) return;
        const epCode = `S${String(seasonNum).padStart(2, '0')}E${String(epNum).padStart(2, '0')}`;
        if (isEpisodeConsumed(show, epCode)) return;
        const key = `tv:${show.id_tmdb}:${epCode}:${dateKey}`;
        if (seenKeys.has(key)) return;
        seenKeys.add(key);
        const maskSpoiler = isSpoilerFreeEnabled();
        const epTitleText = !maskSpoiler && epName ? ` · ${epName}` : '';
        items.push({
            kind: 'tv',
            key,
            date: dateKey,
            id_tmdb: Number(show.id_tmdb),
            title: show.titulo || 'Serie',
            subtitle: `${epCode}${epTitleText}`,
        });
    };

    for (const show of (AppState.shows || [])) {
        if (normalizeStatus(show.estado) === 'dropped') continue;
        const next = show.next_episode_to_air;
        if (next && next.air_date && Number.isInteger(Number(next.season_number)) && Number.isInteger(Number(next.episode_number))) {
            addShowEpisodeEntry(show, Number(next.episode_number), Number(next.season_number), next.name, next.air_date);
        }
        const cachedEpsMap = getCachedShowEpisodesMap(show.id_tmdb);
        cachedEpsMap.forEach((ep) => {
            if (ep?.air_date && ep.seasonNumber != null && ep.episodeNumber != null) {
                addShowEpisodeEntry(show, ep.episodeNumber, ep.seasonNumber, ep.name, ep.air_date);
            }
        });
    }

    for (const movie of (AppState.movies || [])) {
        if (normalizeStatus(movie.estado) !== 'pending') continue;
        const dateKey = inWindow(movie.fecha_estreno);
        if (!dateKey || !movie?.id_tmdb) continue;
        const key = `movie:${movie.id_tmdb}:${dateKey}`;
        if (seenKeys.has(key)) return;
        seenKeys.add(key);
        items.push({
            kind: 'movie',
            key,
            date: dateKey,
            id_tmdb: Number(movie.id_tmdb),
            title: movie.titulo || 'Película',
            subtitle: 'Estreno marcado en tu lista de pendientes.',
        });
    }

    const permissionGranted = 'Notification' in window && Notification.permission === 'granted';
    return {
        enabled: Boolean(prefs.notificationsEnabled && permissionGranted),
        notifyEpisodeReleases: prefs.notifyEpisodeReleases !== false,
        notifyMovieReleases: prefs.notifyMovieReleases !== false,
        notifyHour: prefs.notifyHour || '10:00',
        items,
        sentKeys: getStoredSentNotifKeys(),
        updatedAt: nowIso(),
    };
}

async function registerPeriodicNotifSync() {
    if (!('serviceWorker' in navigator)) return false;
    try {
        const reg = await navigator.serviceWorker.ready;
        if (reg && 'periodicSync' in reg) {
            await reg.periodicSync.register('seenit-release-check', {
                minInterval: 12 * 60 * 60 * 1000,
            });
            return true;
        }
    } catch (_) {
        /* Chrome solo habilita periodicSync tras instalar PWA */
    }
    return false;
}

async function syncNotificationsScheduleToSw({ checkNow = false, forceIgnoreHour = false } = {}) {
    if (!('serviceWorker' in navigator)) return;
    try {
        const payload = buildNotificationSchedulePayload();
        const reg = await navigator.serviceWorker.ready;
        const target = navigator.serviceWorker.controller || reg?.active;
        if (target) {
            target.postMessage({
                type: 'SYNC_NOTIF_SCHEDULE',
                payload,
                checkNow: Boolean(checkNow && payload.enabled),
                forceIgnoreHour: Boolean(forceIgnoreHour),
            });
        }
    } catch (_) {
        /* ignore */
    }
}

function scheduleNotifSyncToSw({ checkNow = false } = {}) {
    clearTimeout(notifSyncDebounceTimer);
    notifSyncDebounceTimer = setTimeout(() => {
        notifSyncDebounceTimer = null;
        void syncNotificationsScheduleToSw({ checkNow });
    }, 900);
}

async function toggleNotificationsPreference(nextEnabled) {
    if (!nextEnabled) {
        updatePreference('notificationsEnabled', false);
        void syncNotificationsScheduleToSw({ checkNow: false });
        showToast('Notificaciones desactivadas', 'info');
        return;
    }

    const status = getNotificationStatusMeta();
    if (status.needsIosInstall) {
        showToast('En iOS añade la app a tu pantalla de inicio primero', 'info');
        renderSettings();
        return;
    }
    if (!('Notification' in window)) {
        showToast('Tu navegador no soporta notificaciones web', 'error');
        return;
    }

    let permission = Notification.permission;
    if (permission === 'default') {
        try {
            permission = await Notification.requestPermission();
        } catch (err) {
            console.warn('[Notif] Error solicitando permiso:', err);
        }
    }

    if (permission !== 'granted') {
        updatePreference('notificationsEnabled', false);
        showToast(
            permission === 'denied'
                ? 'Permiso bloqueado en el navegador; habilítalo en la configuración del sitio'
                : 'No se concedió permiso para mostrar notificaciones',
            'info',
        );
        return;
    }

    updatePreference('notificationsEnabled', true);
    await registerPeriodicNotifSync();
    await syncNotificationsScheduleToSw({ checkNow: true });
    showToast('Notificaciones de estrenos activadas', 'success');
}

async function sendTestNotificationFromSettings() {
    const status = getNotificationStatusMeta();
    if (status.needsIosInstall) {
        showToast('Instala la PWA en pantalla de inicio en Safari para probar notificaciones en iOS', 'info');
        return;
    }
    if (!('Notification' in window)) {
        showToast('Tu navegador no soporta notificaciones web', 'error');
        return;
    }

    let permission = Notification.permission;
    if (permission === 'default') {
        permission = await Notification.requestPermission();
    }
    if (permission !== 'granted') {
        showToast('Permiso de notificaciones no concedido', 'info');
        renderSettings();
        return;
    }

    try {
        if ('serviceWorker' in navigator) {
            const reg = await navigator.serviceWorker.ready;
            const target = navigator.serviceWorker.controller || reg?.active;
            if (target) {
                target.postMessage({ type: 'SEND_TEST_NOTIFICATION' });
                showToast('Notificación de prueba enviada', 'success');
                return;
            }
            if (reg && typeof reg.showNotification === 'function') {
                await reg.showNotification('SeenIt · Avisos activos', {
                    body: 'Tus notificaciones de estrenos de series y películas funcionan correctamente.',
                    icon: './icons/icon-192.png',
                });
                showToast('Notificación de prueba enviada', 'success');
                return;
            }
        }
        new Notification('SeenIt · Avisos activos', {
            body: 'Tus notificaciones de estrenos de series y películas funcionan correctamente.',
            icon: './icons/icon-192.png',
        });
        showToast('Notificación de prueba enviada', 'success');
    } catch (err) {
        console.warn('[Notif] No se pudo enviar prueba:', err);
        showToast('No se pudo mostrar la notificación de prueba en este entorno', 'error');
    }
}

function initPwaNotificationLifecycle() {
    if (notifLifecycleBound) return;
    notifLifecycleBound = true;

    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.addEventListener('message', (event) => {
            const msg = event?.data;
            if (!msg || typeof msg !== 'object') return;
            if (msg.type === 'NOTIF_SENT_KEYS_UPDATED' && Array.isArray(msg.sentKeys)) {
                saveStoredSentNotifKeys(msg.sentKeys);
            } else if (msg.type === 'OPEN_DETAIL_FROM_NOTIFICATION' && msg.id_tmdb) {
                const tipo = msg.tipo === 'movie' ? 'movie' : 'tv';
                openDetail(tipo, Number(msg.id_tmdb));
            }
        });
    }

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
            scheduleNotifSyncToSw({ checkNow: true });
        }
    });
}

function handlePendingNotificationOpenFromUrl() {
    try {
        const params = new URLSearchParams(window.location.search);
        const rawOpen = params.get('open');
        if (!rawOpen) return;
        const match = rawOpen.match(/^(tv|movie):(\d+)$/);
        if (!match) return;
        const cleanUrl = `${window.location.pathname}${window.location.hash || ''}`;
        window.history.replaceState({}, '', cleanUrl);
        setTimeout(() => {
            openDetail(match[1], Number(match[2]));
        }, 250);
    } catch (_) {
        /* ignore */
    }
}

function toggleSubscriptionPreference(providerName) {
    const clean = String(providerName || '').trim();
    if (!clean) return;
    const current = getMySubscriptions();
    const exists = current.some(p => p.toLowerCase() === clean.toLowerCase());
    const nextSubs = exists
        ? current.filter(p => p.toLowerCase() !== clean.toLowerCase())
        : [...current, clean];
    updatePreference('mySubscriptions', nextSubs);
}

function clearTmdbCachesFromSettings() {
    invalidateOrderedEpisodesCache();
    invalidateTimelineCaches();
    if (typeof window.clearWatchProvidersCache === 'function') {
        window.clearWatchProvidersCache();
    }
    failedProviderFetchKeys.clear();
    attemptedMovieFilterMetaIds.clear();
    AppState.shows.forEach((s) => {
        s.metaCheckedAt = '';
        s.episodios_emitidos = null;
        s.episodios_vistos_count = null;
        s.episodios_consumidos_count = null;
    });
    saveLocalData();
    showToast('Caché de TMDB limpiada', 'success');
}

function renderSettings() {
    syncSettingsSubTabDom(AppState.currentSettingsSubTab);

    if (typeof window.isAuthenticated === 'function') {
        updateDriveStatus(window.isAuthenticated());
    }

    const container = document.getElementById('settings-preferences-container');
    if (!container) return;

    const prefs = getPreferences();
    const startTabOptions = [
        { value: 'series', label: 'Series' },
        { value: 'movies', label: 'Películas' },
        { value: 'explore', label: 'Explorar' },
        { value: 'profile', label: 'Perfil' },
    ];
    const inactivityOptions = [
        { value: 7, label: '7 días' },
        { value: 14, label: '14 días' },
        { value: 30, label: '30 días' },
        { value: 60, label: '60 días' },
    ];
    const prevRuleOptions = [
        { value: 'ask', label: 'Preguntar' },
        { value: 'always', label: 'Marcar todos' },
        { value: 'never', label: 'Solo ese' },
    ];
    const notifyHourOptions = [
        { value: '08:00', label: '08:00' },
        { value: '10:00', label: '10:00' },
        { value: '12:00', label: '12:00' },
        { value: '15:00', label: '15:00' },
        { value: '18:00', label: '18:00' },
        { value: '20:00', label: '20:00' },
    ];

    const renderSwitch = (key, checked, label, hint, customHandler = null) => {
        const handler = customHandler || `updatePreference('${escapeHtml(key)}', ${checked ? 'false' : 'true'})`;
        return `
            <div class="tvst-setting-row">
                <div class="tvst-setting-copy">
                    <span class="tvst-setting-label">${escapeHtml(label)}</span>
                    ${hint ? `<p class="tvst-setting-hint">${escapeHtml(hint)}</p>` : ''}
                </div>
                <button type="button"
                    role="switch"
                    aria-checked="${checked ? 'true' : 'false'}"
                    aria-label="${escapeHtml(label)}"
                    class="tvst-switch${checked ? ' is-on' : ''}"
                    onclick="${handler}">
                    <span class="tvst-switch-thumb"></span>
                </button>
            </div>
        `;
    };

    const notifMeta = getNotificationStatusMeta();
    const notifActive = Boolean(prefs.notificationsEnabled && notifMeta.permission === 'granted');
    const mySubs = new Set(getMySubscriptions().map(s => s.toLowerCase()));
    const providersList = typeof FEATURED_PROVIDERS !== 'undefined' ? FEATURED_PROVIDERS : [];

    container.innerHTML = `
        <div class="tvst-section-card">
            <h3 class="tvst-settings-card-title">Visualización e interfaz</h3>
            <div class="tvst-settings-group-list">
                <div class="tvst-setting-row">
                    <div class="tvst-setting-copy">
                        <label class="tvst-setting-label" for="pref-start-tab">Pestaña de inicio</label>
                        <p class="tvst-setting-hint">Vista que se abre automáticamente al iniciar la app.</p>
                    </div>
                    <select id="pref-start-tab" class="tvst-setting-select" onchange="updatePreference('startTab', this.value)">
                        ${startTabOptions.map(o => `<option value="${escapeHtml(o.value)}"${prefs.startTab === o.value ? ' selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}
                    </select>
                </div>
                ${renderSwitch(
                    'spoilerFree',
                    prefs.spoilerFree,
                    'Modo sin spoilers',
                    'Oculta títulos, imágenes y sinopsis de episodios aún no vistos.',
                )}
                <div class="tvst-setting-row">
                    <div class="tvst-setting-copy">
                        <label class="tvst-setting-label" for="pref-episode-chart-display">Gráfica de valoración de episodios</label>
                        <p class="tvst-setting-hint">Visión de notas por episodio en la ficha de cada serie. Respeta el modo sin spoilers.</p>
                    </div>
                    <select id="pref-episode-chart-display" class="tvst-setting-select" onchange="updatePreference('episodeRatingsChartDisplay', this.value)">
                        <option value="collapsed"${prefs.episodeRatingsChartDisplay === 'collapsed' ? ' selected' : ''}>Colapsada por defecto</option>
                        <option value="expanded"${prefs.episodeRatingsChartDisplay === 'expanded' ? ' selected' : ''}>Expandida por defecto</option>
                        <option value="hidden"${prefs.episodeRatingsChartDisplay === 'hidden' ? ' selected' : ''}>Oculta</option>
                    </select>
                </div>
                ${renderSwitch(
                    'showUpcomingMiniCalendar',
                    prefs.showUpcomingMiniCalendar,
                    'Minicalendario en Próximamente',
                    'Muestra la vista semanal interactiva en Series y Películas.',
                )}
                ${renderSwitch(
                    'showMoviePosterTitles',
                    prefs.showMoviePosterTitles,
                    'Títulos bajo pósters',
                    'Muestra el nombre debajo de cada carátula en Películas.',
                )}
                ${renderSwitch(
                    'showMoviePosterRatings',
                    prefs.showMoviePosterRatings,
                    'Nota TMDB en pósters',
                    'Muestra la puntuación de TMDB sobre cada póster en Películas.',
                )}
                ${renderSwitch(
                    'showTrailers',
                    prefs.showTrailers,
                    'Tráiler en la ficha',
                    'Muestra el botón y reproductor de tráiler dentro de cada ficha.',
                )}
            </div>
        </div>

        <div class="tvst-section-card">
            <h3 class="tvst-settings-card-title">Notificaciones y estrenos (PWA)</h3>
            <p class="tvst-notif-status-line is-${escapeHtml(notifMeta.tone)}">${escapeHtml(notifMeta.text)}</p>
            ${notifMeta.needsIosInstall ? `
                <div class="tvst-notif-ios-callout">
                    <strong>Cómo activar en iPhone / iPad</strong>
                    <p>Pulsa el botón <strong>Compartir</strong> de Safari y elige <strong>Añadir a pantalla de inicio</strong>. Después abre SeenIt desde su icono y activa el interruptor.</p>
                </div>
            ` : ''}
            <div class="tvst-settings-group-list">
                ${renderSwitch(
                    'notificationsEnabled',
                    notifActive,
                    'Notificaciones de estrenos',
                    'Avisos locales y en segundo plano desde tu navegador sin servidores push ni analíticas.',
                    `toggleNotificationsPreference(${notifActive ? 'false' : 'true'})`,
                )}
                ${renderSwitch(
                    'notifyEpisodeReleases',
                    prefs.notifyEpisodeReleases,
                    'Nuevos episodios de series',
                    'Avisa el día de emisión de próximos capítulos en tus series activas.',
                )}
                ${renderSwitch(
                    'notifyMovieReleases',
                    prefs.notifyMovieReleases,
                    'Estrenos de películas pendientes',
                    'Avisa cuando llega la fecha de estreno de tus películas pendientes.',
                )}
                <div class="tvst-setting-row">
                    <div class="tvst-setting-copy">
                        <label class="tvst-setting-label" for="pref-notify-hour">A partir de qué hora avisar</label>
                        <p class="tvst-setting-hint">Hora local mínima para mostrar recordatorios del día.</p>
                    </div>
                    <select id="pref-notify-hour" class="tvst-setting-select" onchange="updatePreference('notifyHour', this.value)">
                        ${notifyHourOptions.map(o => `<option value="${escapeHtml(o.value)}"${prefs.notifyHour === o.value ? ' selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}
                    </select>
                </div>
            </div>
            <div class="tvst-settings-actions tvst-notif-actions">
                <button type="button" class="tvst-settings-btn" onclick="sendTestNotificationFromSettings()">Enviar notificación de prueba</button>
            </div>
        </div>

        <div class="tvst-section-card">
            <h3 class="tvst-settings-card-title">Seguimiento de series y episodios</h3>
            <div class="tvst-settings-group-list">
                ${renderSwitch(
                    'includeSpecials',
                    prefs.includeSpecials,
                    'Incluir especiales (T0)',
                    'Incluye los episodios especiales en listas y cálculo de progreso.',
                )}
                <div class="tvst-setting-row">
                    <div class="tvst-setting-copy">
                        <label class="tvst-setting-label" for="pref-inactivity-days">Días para «En espera»</label>
                        <p class="tvst-setting-hint">Tiempo sin ver episodios antes de bajar una serie a inactivas.</p>
                    </div>
                    <select id="pref-inactivity-days" class="tvst-setting-select" onchange="updatePreference('inactivityDays', Number(this.value))">
                        ${inactivityOptions.map(o => `<option value="${o.value}"${Number(prefs.inactivityDays) === o.value ? ' selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}
                    </select>
                </div>
                <div class="tvst-setting-row">
                    <div class="tvst-setting-copy">
                        <label class="tvst-setting-label" for="pref-prev-rule">Episodios anteriores</label>
                        <p class="tvst-setting-hint">Acción al marcar un capítulo con episodios previos pendientes.</p>
                    </div>
                    <select id="pref-prev-rule" class="tvst-setting-select" onchange="updatePreference('previousEpisodesRule', this.value)">
                        ${prevRuleOptions.map(o => `<option value="${escapeHtml(o.value)}"${prefs.previousEpisodesRule === o.value ? ' selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}
                    </select>
                </div>
            </div>
        </div>

        <div class="tvst-section-card">
            <h3 class="tvst-settings-card-title">Catálogo y plataformas de streaming</h3>
            <div class="tvst-settings-group-list">
                <div class="tvst-setting-row">
                    <div class="tvst-setting-copy">
                        <label class="tvst-setting-label" for="pref-provider-country">País de catálogo</label>
                        <p class="tvst-setting-hint">Región usada para mostrar dónde ver cada título.</p>
                    </div>
                    <select id="pref-provider-country" class="tvst-setting-select" onchange="updatePreference('providerCountry', this.value)">
                        ${PROVIDER_COUNTRIES.map(c => `<option value="${escapeHtml(c.code)}"${prefs.providerCountry === c.code ? ' selected' : ''}>${escapeHtml(c.label)}</option>`).join('')}
                    </select>
                </div>
                <div class="tvst-setting-row is-stacked">
                    <div class="tvst-setting-copy">
                        <span class="tvst-setting-label">Mis plataformas</span>
                        <p class="tvst-setting-hint">Destaca tus servicios en las fichas y activa un filtro rápido en Películas.</p>
                    </div>
                    <div class="tvst-setting-chips">
                        ${providersList.map(name => {
                            const active = mySubs.has(name.toLowerCase());
                            const safeName = escapeHtml(name).replace(/'/g, '&#39;');
                            return `<button type="button" class="tvst-setting-chip${active ? ' is-active' : ''}" onclick="toggleSubscriptionPreference('${safeName}')">${escapeHtml(name)}</button>`;
                        }).join('')}
                    </div>
                </div>
            </div>
        </div>

        <div class="tvst-section-card">
            <h3 class="tvst-settings-card-title">Gamificación y recompensas</h3>
            <div class="tvst-settings-group-list">
                ${renderSwitch(
                    'gamificationEnabled',
                    prefs.gamificationEnabled,
                    'Activar gamificación',
                    'Niveles de cinéfilo, logros, avisos al desbloquearlos y recompensas visuales.',
                )}
                ${prefs.gamificationEnabled ? `
                    ${renderSwitch(
                        'celebrationEffects',
                        prefs.celebrationEffects,
                        'Efectos de celebración',
                        'Resplandor sutil al desbloquear logros o sortear un título en el Selector.',
                    )}
                    ${renderSettingsGamificationRewardsRows()}
                ` : ''}
            </div>
        </div>
    `;
}

const trendingFetchInflight = { tv: null, movie: null };

function syncExploreTrendingTabButtons(activeTab = AppState.exploreTrendingTab) {
    const tab = activeTab === 'movie' ? 'movie' : 'tv';
    document.getElementById('explore-trending-tab-tv')?.classList.toggle('is-active', tab === 'tv');
    document.getElementById('explore-trending-tab-movie')?.classList.toggle('is-active', tab === 'movie');
}

function setExploreTrendingTabsVisible(visible) {
    const nav = document.getElementById('explore-trending-tabs');
    if (nav) nav.classList.toggle('hidden', !visible);
}

function setExploreFiltersBarVisible(visible) {
    const bar = document.getElementById('explore-filters-bar');
    if (bar) bar.classList.toggle('hidden', !visible);
}

function getActiveExploreFilterCount(filters = AppState.exploreFilters) {
    if (!filters) return 0;
    return [filters.subsOnly, filters.genre, filters.year, filters.minRating].filter(Boolean).length;
}

function hasActiveExploreFilters(filters = AppState.exploreFilters) {
    return getActiveExploreFilterCount(filters) > 0;
}

function toggleExploreFilters(forceState = null) {
    AppState.exploreFiltersOpen = typeof forceState === 'boolean'
        ? forceState
        : !AppState.exploreFiltersOpen;
    syncExploreFilterControls();
}

function initExploreYearOptions() {
    const select = document.getElementById('explore-filter-year');
    if (!select || select.options.length > 1) return;
    const currentYear = new Date().getFullYear();
    const options = ['<option value="">Cualquier año</option>'];
    for (let y = currentYear; y >= 1980; y -= 1) {
        options.push(`<option value="${y}">${y}</option>`);
    }
    select.innerHTML = options.join('');
}

async function ensureExploreGenreOptions(mediaType = AppState.exploreTrendingTab) {
    const type = mediaType === 'movie' ? 'movie' : 'tv';
    const select = document.getElementById('explore-filter-genre');
    if (!select) return;

    let genres = AppState.exploreGenresCache?.[type];
    if (!Array.isArray(genres) && typeof window.getGenres === 'function') {
        try {
            genres = await window.getGenres(type);
            if (!AppState.exploreGenresCache || typeof AppState.exploreGenresCache !== 'object') {
                AppState.exploreGenresCache = { tv: null, movie: null };
            }
            AppState.exploreGenresCache[type] = genres;
        } catch (err) {
            console.warn('[Explore] No se pudieron cargar los géneros:', err);
            genres = [];
        }
    }

    const list = Array.isArray(genres) ? genres : [];
    const currentGenre = String(AppState.exploreFilters?.genre || '');
    const stillValid = !currentGenre || list.some(g => String(g.id) === currentGenre);
    if (!stillValid && AppState.exploreFilters) {
        AppState.exploreFilters.genre = '';
    }

    select.innerHTML = [
        '<option value="">Todos los géneros</option>',
        ...list.map(g => `<option value="${Number(g.id)}">${escapeHtml(g.name || '')}</option>`),
    ].join('');
    select.value = stillValid ? currentGenre : '';
}

function syncExploreFilterControls() {
    const filters = AppState.exploreFilters || { genre: '', subsOnly: false, year: '', minRating: '' };
    const isOpen = Boolean(AppState.exploreFiltersOpen);
    const activeCount = getActiveExploreFilterCount(filters);
    const bar = document.getElementById('explore-filters-bar');
    const panel = document.getElementById('explore-filters-panel');
    const toggleBtn = document.getElementById('explore-filters-toggle');
    const toggleLabel = document.getElementById('explore-filters-toggle-label');
    const subsBtn = document.getElementById('explore-filter-subs');
    const genreSel = document.getElementById('explore-filter-genre');
    const yearSel = document.getElementById('explore-filter-year');
    const ratingSel = document.getElementById('explore-filter-rating');
    const resetBtn = document.getElementById('explore-filter-reset');

    if (bar) bar.classList.toggle('is-open', isOpen);
    if (panel) panel.classList.toggle('hidden', !isOpen);
    if (toggleBtn) {
        toggleBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        toggleBtn.classList.toggle('has-active', activeCount > 0);
    }
    if (toggleLabel) {
        toggleLabel.textContent = activeCount > 0 ? `Filtros · ${activeCount}` : 'Filtros';
    }
    if (subsBtn) {
        subsBtn.classList.toggle('is-active', Boolean(filters.subsOnly));
        subsBtn.setAttribute('aria-pressed', filters.subsOnly ? 'true' : 'false');
    }
    if (genreSel && genreSel.value !== String(filters.genre || '')) {
        genreSel.value = String(filters.genre || '');
    }
    if (yearSel && yearSel.value !== String(filters.year || '')) {
        yearSel.value = String(filters.year || '');
    }
    if (ratingSel && ratingSel.value !== String(filters.minRating || '')) {
        ratingSel.value = String(filters.minRating || '');
    }
    if (resetBtn) {
        resetBtn.classList.toggle('hidden', activeCount === 0);
    }
}

function onExploreFilterChange() {
    const genre = document.getElementById('explore-filter-genre')?.value || '';
    const year = document.getElementById('explore-filter-year')?.value || '';
    const minRating = document.getElementById('explore-filter-rating')?.value || '';
    AppState.exploreFilters = {
        ...AppState.exploreFilters,
        genre,
        year,
        minRating,
    };
    syncExploreFilterControls();
    setScrollTop(0, 'auto');
    void renderExplore();
}

function toggleExploreSubsFilter() {
    AppState.exploreFilters = {
        ...AppState.exploreFilters,
        subsOnly: !AppState.exploreFilters?.subsOnly,
    };
    syncExploreFilterControls();
    setScrollTop(0, 'auto');
    void renderExplore();
}

function resetExploreFilters() {
    AppState.exploreFilters = { genre: '', subsOnly: false, year: '', minRating: '' };
    syncExploreFilterControls();
    setScrollTop(0, 'auto');
    void renderExplore();
}

function switchExploreTrendingTab(tab) {
    const normalized = tab === 'movie' ? 'movie' : 'tv';
    if (AppState.exploreTrendingTab === normalized) {
        syncExploreTrendingTabButtons(normalized);
        return;
    }
    AppState.exploreTrendingTab = normalized;
    syncExploreTrendingTabButtons(normalized);
    setScrollTop(0, 'auto');
    void renderExplore();
}

function syncExploreSearchClearButton() {
    const input = document.getElementById('search-input');
    const btn = document.getElementById('explore-search-clear');
    if (!btn) return;
    btn.classList.toggle('hidden', !String(input?.value || '').trim().length);
}

function clearExploreSearch() {
    const input = document.getElementById('search-input');
    if (input) {
        input.value = '';
        input.focus();
    }
    if (typeof cancelSearchDebounce === 'function') {
        cancelSearchDebounce();
    }
    AppState.lastSearchResults = [];
    syncExploreSearchClearButton();
    setScrollTop(0, 'auto');
    void renderExplore();
}

function renderTrendingShowcase(items, { mediaType = 'tv' } = {}) {
    const listItems = (items || []).slice(0, 10);
    if (!listItems.length) return '';

    const hero = listItems[0];
    const rest = listItems.slice(1);
    const isMovieTab = mediaType === 'movie';
    const sectionTitle = isMovieTab ? 'Tendencias hoy · Películas' : 'Tendencias hoy · Series';

    const heroType = hero.tipo === 'tv' ? 'tv' : 'movie';
    const heroId = Number(hero.id_tmdb) || 0;
    const heroAdded = isItemAlreadyAdded(heroType, heroId);
    const heroBg = safeUrl(hero.backdrop || hero.portada);
    const heroYear = getItemYearString(hero);
    const heroScore = Number(hero.vote_average);
    const heroScoreText = Number.isFinite(heroScore) && heroScore > 0 ? `★ ${heroScore.toFixed(1)}` : '';
    const heroTypeLabel = heroType === 'movie' ? 'Película' : 'Serie';

    const heroHtml = `
        <article class="tvst-trending-hero" onclick="openDetail('${heroType}', ${heroId})">
            ${heroBg ? `<img class="tvst-trending-hero-bg" src="${escapeHtml(heroBg)}" alt="">` : ''}
            <div class="tvst-trending-hero-scrim"></div>
            <div class="tvst-trending-hero-top">
                <span class="tvst-trending-hero-rank">#1 Tendencia</span>
                <button type="button"
                    class="tvst-trending-hero-add${heroAdded ? ' is-added' : ''}"
                    ${heroAdded ? 'disabled' : ''}
                    onclick="event.stopPropagation();${heroAdded ? '' : `addItem('${heroType}', ${heroId})`}"
                    aria-label="${heroAdded ? 'Ya añadido' : 'Añadir'}">
                    ${heroAdded ? UI_ICONS.check : UI_ICONS.plus}
                    <span>${heroAdded ? 'En tu lista' : 'Añadir'}</span>
                </button>
            </div>
            <div class="tvst-trending-hero-body">
                <p class="tvst-trending-hero-meta">
                    <span>${escapeHtml(heroTypeLabel)}</span>
                    ${heroYear ? `<span>· ${escapeHtml(heroYear)}</span>` : ''}
                    ${heroScoreText ? `<span class="tvst-trending-hero-score">· ${escapeHtml(heroScoreText)}</span>` : ''}
                </p>
                <h3 class="tvst-trending-hero-title">${escapeHtml(hero.titulo || 'Sin título')}</h3>
                ${hero.overview ? `<p class="tvst-trending-hero-overview">${escapeHtml(hero.overview)}</p>` : ''}
            </div>
        </article>
    `;

    const gridHtml = rest.length ? `
        <div class="tvst-trending-grid">
            ${rest.map((item, idx) => {
                const tipo = item.tipo === 'tv' ? 'tv' : 'movie';
                const idTmdb = Number(item.id_tmdb) || 0;
                const added = isItemAlreadyAdded(tipo, idTmdb);
                const posterUrl = safeUrl(item.portada || item.backdrop);
                const year = getItemYearString(item);
                const tmdbScore = Number(item.vote_average);
                const scoreText = Number.isFinite(tmdbScore) && tmdbScore > 0 ? `★ ${tmdbScore.toFixed(1)}` : '';
                const kindLabel = tipo === 'movie' ? 'Película' : 'Serie';
                return `
                <article class="tvst-trending-card" onclick="openDetail('${tipo}', ${idTmdb})">
                    <div class="tvst-trending-poster">
                        ${posterUrl
                            ? `<img src="${escapeHtml(posterUrl)}" alt="" loading="lazy">`
                            : `<div class="tvst-poster-fallback">${UI_ICONS.film}</div>`}
                        <span class="tvst-trending-rank">#${idx + 2}</span>
                        <button type="button"
                            class="tvst-add-btn${added ? ' is-added' : ''}"
                            ${added ? 'disabled' : ''}
                            onclick="event.stopPropagation();${added ? '' : `addItem('${tipo}', ${idTmdb})`}"
                            aria-label="${added ? 'Ya añadido' : 'Añadir'}">${added ? UI_ICONS.check : UI_ICONS.plus}</button>
                        <div class="tvst-trending-poster-meta">
                            <span>${escapeHtml(kindLabel)}</span>
                            ${scoreText ? `<span class="tvst-trending-poster-score">${escapeHtml(scoreText)}</span>` : ''}
                        </div>
                    </div>
                    <h3 class="tvst-trending-card-title">${escapeHtml(item.titulo || 'Sin título')}</h3>
                    ${year ? `<p class="tvst-trending-card-year">${escapeHtml(year)}</p>` : ''}
                </article>`;
            }).join('')}
        </div>
    ` : '';

    return `
        <div class="tvst-explore-section-head">
            <h2 class="tvst-explore-section-title">${escapeHtml(sectionTitle)}</h2>
            <span class="tvst-explore-section-badge">Top 10 · TMDB</span>
        </div>
        ${heroHtml}
        ${gridHtml}
    `;
}

async function renderExplore() {
    const list = document.getElementById('search-results');
    const input = document.getElementById('search-input');
    if (!list) return;
    syncExploreSearchClearButton();

    const query = (input?.value || '').trim();
    if (query.length >= 2) {
        setExploreTrendingTabsVisible(false);
        setExploreFiltersBarVisible(false);
        renderSearchResults(AppState.lastSearchResults);
        return;
    }

    if (query.length > 0) {
        setExploreTrendingTabsVisible(false);
        setExploreFiltersBarVisible(false);
        list.className = 'tvst-search-list';
        list.innerHTML = emptyState(
            'search',
            'Sigue escribiendo',
            { subtitle: 'Escribe al menos 2 caracteres para buscar series o películas.' },
        );
        return;
    }

    const mediaType = AppState.exploreTrendingTab === 'movie' ? 'movie' : 'tv';
    syncExploreTrendingTabButtons(mediaType);

    if (typeof window.getTrendingSuggestions !== 'function' || (typeof hasTmdbConfig === 'function' && !hasTmdbConfig())) {
        setExploreTrendingTabsVisible(false);
        setExploreFiltersBarVisible(false);
        list.className = 'tvst-search-list';
        list.innerHTML = emptyState(
            'search',
            'Explora títulos',
            { subtitle: 'Escribe al menos 2 caracteres para buscar series o películas.' },
        );
        return;
    }

    setExploreTrendingTabsVisible(true);
    setExploreFiltersBarVisible(true);
    initExploreYearOptions();
    syncExploreFilterControls();
    void ensureExploreGenreOptions(mediaType).then(() => syncExploreFilterControls());

    const filters = AppState.exploreFilters || {};
    if (hasActiveExploreFilters(filters) && typeof window.discoverMedia === 'function') {
        const typeLabel = mediaType === 'movie' ? 'Películas' : 'Series';
        list.className = 'tvst-search-list';
        list.innerHTML = `
            <div class="tvst-explore-section-head">
                <h2 class="tvst-explore-section-title">Descubrir · ${escapeHtml(typeLabel)}</h2>
                <span class="tvst-explore-section-badge">TMDB Discover</span>
            </div>
            ${renderSkeletonList(5, 'episodes')}
        `;

        try {
            let providerIds = [];
            if (filters.subsOnly) {
                const subs = getPreferences().mySubscriptions || [];
                if (!subs.length) {
                    list.className = 'tvst-search-list';
                    list.innerHTML = emptyState(
                        'search',
                        'No tienes plataformas guardadas',
                        {
                            subtitle: 'Añade tus suscripciones en Ajustes para filtrar por tus plataformas.',
                            actionLabel: 'Ir a Ajustes',
                            actionOnClick: "switchTab('settings')",
                        },
                    );
                    return;
                }
                if (typeof window.resolveSubscriptionProviderIds === 'function') {
                    providerIds = await window.resolveSubscriptionProviderIds(subs, mediaType, getPreferredProviderCountry());
                }
                if (!providerIds.length) {
                    list.className = 'tvst-search-list';
                    list.innerHTML = emptyState(
                        'search',
                        'Sin coincidencias en tus plataformas',
                        {
                            subtitle: 'No encontramos identificadores de tus suscripciones para este país.',
                            actionLabel: 'Limpiar filtros',
                            actionOnClick: 'resetExploreFilters()',
                        },
                    );
                    return;
                }
            }

            const payload = await window.discoverMedia(mediaType, {
                genreId: filters.genre || '',
                providerIds,
                watchRegion: getPreferredProviderCountry(),
                year: filters.year || '',
                minRating: filters.minRating || '',
                limit: 20,
            });

            const liveQuery = (document.getElementById('search-input')?.value || '').trim();
            if (liveQuery.length > 0 || AppState.exploreTrendingTab !== mediaType || !hasActiveExploreFilters(AppState.exploreFilters)) {
                return;
            }

            const results = Array.isArray(payload?.results) ? payload.results : [];
            if (!results.length) {
                list.className = 'tvst-search-list';
                list.innerHTML = emptyState(
                    'search',
                    'Sin resultados con estos filtros',
                    {
                        subtitle: 'Prueba a suavizar la nota mínima o cambiar de género.',
                        actionLabel: 'Limpiar filtros',
                        actionOnClick: 'resetExploreFilters()',
                    },
                );
                return;
            }

            list.className = 'tvst-search-list';
            list.innerHTML = `
                <div class="tvst-explore-section-head">
                    <h2 class="tvst-explore-section-title">Descubrir · ${escapeHtml(typeLabel)}</h2>
                    <span class="tvst-explore-section-badge">${results.length} títulos · TMDB</span>
                </div>
                ${renderExploreRowsMarkup(results, { showRank: true })}
            `;
        } catch (error) {
            const liveQuery = (document.getElementById('search-input')?.value || '').trim();
            if (liveQuery.length > 0 || AppState.exploreTrendingTab !== mediaType) return;
            list.className = 'tvst-search-list';
            list.innerHTML = emptyState(
                'search',
                'Error al filtrar títulos',
                {
                    subtitle: 'No se pudo consultar TMDB con estos filtros.',
                    actionLabel: 'Limpiar filtros',
                    actionOnClick: 'resetExploreFilters()',
                },
            );
        }
        return;
    }

    const cachedList = AppState.trendingCache?.[mediaType] || [];
    if (cachedList.length) {
        list.className = 'tvst-trending-view';
        list.innerHTML = renderTrendingShowcase(cachedList, { mediaType });
        return;
    }

    const sectionTitle = mediaType === 'movie' ? 'Tendencias hoy · Películas' : 'Tendencias hoy · Series';
    list.className = 'tvst-trending-view';
    list.innerHTML = `
        <div class="tvst-explore-section-head">
            <h2 class="tvst-explore-section-title">${escapeHtml(sectionTitle)}</h2>
            <span class="tvst-explore-section-badge">Top 10 · TMDB</span>
        </div>
        ${renderSkeletonList(5, 'episodes')}
    `;

    try {
        if (!trendingFetchInflight[mediaType]) {
            trendingFetchInflight[mediaType] = window.getTrendingSuggestions(mediaType, 10).finally(() => {
                trendingFetchInflight[mediaType] = null;
            });
        }
        const trending = await trendingFetchInflight[mediaType];
        const normalized = Array.isArray(trending) ? trending.slice(0, 10) : [];
        if (!AppState.trendingCache || typeof AppState.trendingCache !== 'object') {
            AppState.trendingCache = { tv: [], movie: [] };
        }
        AppState.trendingCache[mediaType] = normalized;

        const liveQuery = (document.getElementById('search-input')?.value || '').trim();
        if (liveQuery.length > 0 || AppState.exploreTrendingTab !== mediaType || hasActiveExploreFilters(AppState.exploreFilters)) return;

        if (normalized.length) {
            list.className = 'tvst-trending-view';
            list.innerHTML = renderTrendingShowcase(normalized, { mediaType });
        } else {
            list.className = 'tvst-search-list';
            list.innerHTML = emptyState(
                'search',
                'Explora títulos',
                { subtitle: 'Escribe al menos 2 caracteres para buscar series o películas.' },
            );
        }
    } catch (error) {
        const liveQuery = (document.getElementById('search-input')?.value || '').trim();
        if (liveQuery.length > 0 || AppState.exploreTrendingTab !== mediaType) return;
        list.className = 'tvst-search-list';
        list.innerHTML = emptyState(
            'search',
            'Explora títulos',
            { subtitle: 'Escribe al menos 2 caracteres para buscar series o películas.' },
        );
    }
}

function isItemAlreadyAdded(type, id_tmdb) {
    if (type === 'movie') {
        return AppState.movies.some(movie => movie.id_tmdb === id_tmdb);
    }

    return AppState.shows.some(show => show.id_tmdb === id_tmdb);
}

function getSeasonLabel(season) {
    if (season?.especial || season?.numero === 0) {
        return 'Especiales';
    }
    return season?.nombre || `Temporada ${season?.numero || 1}`;
}

function formatEpisodeLabel(seasonNumber, episodeNumber) {
    return `T${String(seasonNumber || 0).padStart(2, '0')} | E${String(episodeNumber || 0).padStart(2, '0')}`;
}

async function mapPool(items, concurrency, mapper) {
    const list = Array.isArray(items) ? items : [];
    if (!list.length) return [];
    const results = new Array(list.length);
    let nextIndex = 0;
    const workers = Array.from({ length: Math.min(concurrency, list.length) }, async () => {
        while (nextIndex < list.length) {
            const index = nextIndex++;
            results[index] = await mapper(list[index], index);
        }
    });
    await Promise.all(workers);
    return results;
}

function isShowMetaStale(show) {
    if (!show?.metaCheckedAt) return true;
    const ms = Date.parse(show.metaCheckedAt);
    if (!Number.isFinite(ms)) return true;
    return (Date.now() - ms) > SHOW_META_TTL_MS;
}

function countRegularSeasons(show) {
    return (show?.temporadas || []).filter(season => !season.especial && season.numero !== 0).length;
}

/** episodio_count de la última temporada regular (0 si no hay meta). */
function getLatestRegularSeasonEpisodeCount(show) {
    const regular = (show?.temporadas || [])
        .filter(season => !season.especial && season.numero !== 0)
        .map(season => ({
            numero: Number(season.numero),
            episodio_count: Number(season.episodio_count) || 0,
        }))
        .filter(s => Number.isFinite(s.numero) && s.numero > 0)
        .sort((a, b) => a.numero - b.numero);
    if (!regular.length) return 0;
    return regular[regular.length - 1].episodio_count;
}

async function ensureShowSeasonMeta(show, options = {}) {
    if (!show) return show;

    const force = Boolean(options.force);
    const hasMeta = Boolean(
        show.temporadas?.length
        && show.status
        && show.status !== 'Unknown'
        && show.status !== 'unknown',
    );
    const endedTtlMs = 7 * 24 * 60 * 60 * 1000;
    const stale = isShowOfficiallyEnded(show) && show.metaCheckedAt
        ? (Date.now() - Date.parse(show.metaCheckedAt)) > endedTtlMs
        : isShowMetaStale(show);

    if (hasMeta && !force && !stale) {
        return show;
    }

    try {
        const prevSeasons = countRegularSeasons(show);
        const prevLatestEpCount = getLatestRegularSeasonEpisodeCount(show);
        const fresh = typeof getTVShowMeta === 'function'
            ? await getTVShowMeta(show.id_tmdb, { force: force || stale })
            : await getTVDetails(show.id_tmdb);
        if (fresh?.temporadas?.length) show.temporadas = fresh.temporadas;
        if (fresh?.status) show.status = fresh.status;
        if (fresh?.numero_temporadas) show.numero_temporadas = fresh.numero_temporadas;
        if (fresh && 'next_episode_to_air' in fresh) {
            show.next_episode_to_air = fresh.next_episode_to_air ?? null;
        }
        show.metaCheckedAt = new Date().toISOString();

        const nextSeasons = countRegularSeasons(show);
        const nextLatestEpCount = getLatestRegularSeasonEpisodeCount(show);
        if (nextSeasons !== prevSeasons || nextLatestEpCount !== prevLatestEpCount) {
            invalidateOrderedEpisodesCache(show.id_tmdb);
        }
    } catch (error) {
        console.warn('[App] No se pudo cargar meta de temporadas:', show.titulo, error);
    }
    return show;
}

/**
 * Refresca series completadas: si TMDB trae temporada/episodios nuevos → watching.
 * Respeta TTL de meta; throttle por sesión para no martillar TMDB.
 * @returns {{ changed: boolean, reopened: Array, skipped?: boolean }}
 */
async function refreshCompletedShowsForNewSeasons(options = {}) {
    const forceRun = Boolean(options.force);
    const now = Date.now();
    if (
        !forceRun
        && AppState.lastCompletedReopenAt
        && (now - AppState.lastCompletedReopenAt) < COMPLETED_REOPEN_THROTTLE_MS
    ) {
        return { changed: false, reopened: [], skipped: true };
    }

    const completed = AppState.shows.filter(show => normalizeStatus(show.estado) === 'completed');
    if (!completed.length) {
        AppState.lastCompletedReopenAt = now;
        return { changed: false, reopened: [] };
    }

    const reopened = [];
    let changed = false;

    await mapPool(completed, TIMELINE_FETCH_CONCURRENCY, async (show) => {
        try {
            const official = String(show.status || '').trim().toLowerCase();
            if (!forceRun && (official === 'ended' || official === 'canceled' || official === 'cancelled') && show.temporadas?.length && !isShowMetaStale(show)) {
                return;
            }
            const beforeEstado = normalizeStatus(show.estado);
            const beforeMeta = show.metaCheckedAt || '';
            const beforeSeasons = countRegularSeasons(show);
            const beforeLatestEpCount = getLatestRegularSeasonEpisodeCount(show);

            // TTL 12h: sin force salvo forceRun explícito o meta ausente/stale
            await ensureShowSeasonMeta(show, { force: forceRun });

            const afterSeasons = countRegularSeasons(show);
            const afterLatestEpCount = getLatestRegularSeasonEpisodeCount(show);
            const seasonsGrew = afterSeasons > beforeSeasons;
            const episodeCountGrew = afterLatestEpCount > beforeLatestEpCount;

            // Invalidar episodios solo si la meta creció (no en cada visita)
            if (seasonsGrew || episodeCountGrew) {
                invalidateOrderedEpisodesCache(show.id_tmdb);
            }

            await refreshShowStatus(show);

            // Temporada nueva o más episodios anunciados (aunque aún no haya emitidos) → Viendo
            if (
                beforeEstado === 'completed'
                && (seasonsGrew || episodeCountGrew)
                && normalizeStatus(show.estado) === 'completed'
            ) {
                show.estado = 'watching';
            }

            const afterEstado = normalizeStatus(show.estado);
            if (beforeEstado === 'completed' && afterEstado === 'watching') {
                applyContinueBoost(show, 'reopen completed');
                invalidateOrderedEpisodesCache(show.id_tmdb);
                reopened.push(show);
                changed = true;
            }
            if (
                (show.metaCheckedAt || '') !== beforeMeta
                || afterSeasons !== beforeSeasons
                || afterLatestEpCount !== beforeLatestEpCount
                || afterEstado !== beforeEstado
            ) {
                changed = true;
            }
        } catch (error) {
            console.warn('[App] Reopen completed falló:', show?.titulo || show?.id_tmdb, error);
        }
    });

    AppState.lastCompletedReopenAt = Date.now();
    return { changed, reopened };
}

function parseEpisodeIdParts(episodeId) {
    const match = String(episodeId || '').match(/^S(\d+)E(\d+)$/i);
    if (!match) return null;
    return { season: Number(match[1]), episode: Number(match[2]) };
}

function getWatchedSeasonNumbers(show) {
    const seasons = new Set();
    const sourceList = show?.capitulos_vistos || [];
    for (const id of sourceList) {
        const parts = parseEpisodeIdParts(id);
        if (parts) seasons.add(parts.season);
    }
    return [...seasons].sort((a, b) => a - b);
}

function getLatestRegularSeasonNumber(show) {
    const regular = (show?.temporadas || [])
        .filter(season => !season.especial && season.numero !== 0)
        .map(season => Number(season.numero))
        .filter(n => Number.isFinite(n) && n > 0)
        .sort((a, b) => a - b);
    return regular.length ? regular[regular.length - 1] : null;
}

function getUpcomingSeasonNumbers(show) {
    const regular = (show?.temporadas || [])
        .filter(season => !season.especial && season.numero !== 0)
        .map(season => Number(season.numero))
        .filter(n => Number.isFinite(n) && n > 0)
        .sort((a, b) => a - b);
    if (!regular.length) return [];
    return regular.slice(-2);
}

function invalidateOrderedEpisodesCache(tvId = null) {
    if (tvId == null) {
        orderedEpisodesCache.clear();
        orderedEpisodesInflight.clear();
        if (typeof clearSeasonDetailsCache === 'function') clearSeasonDetailsCache();
        return;
    }
    const prefix = `${tvId}:`;
    for (const key of [...orderedEpisodesCache.keys()]) {
        if (key.startsWith(prefix)) orderedEpisodesCache.delete(key);
    }
    for (const key of [...orderedEpisodesInflight.keys()]) {
        if (key.startsWith(prefix)) orderedEpisodesInflight.delete(key);
    }
    if (typeof clearSeasonDetailsCache === 'function') clearSeasonDetailsCache(tvId);
}

async function getOrderedEpisodes(show, options = {}) {
    const includeSpecials = options.includeSpecials !== false;
    const rawSeasonNumbers = Array.isArray(options.seasonNumbers) && options.seasonNumbers.length
        ? [...new Set(options.seasonNumbers.map(Number).filter(n => Number.isFinite(n) && (includeSpecials || n !== 0)))]
            .sort((a, b) => a - b)
        : null;
    const seasonNumbers = rawSeasonNumbers && rawSeasonNumbers.length ? rawSeasonNumbers : null;
    const cacheKey = `${show.id_tmdb}:${includeSpecials ? 1 : 0}:${seasonNumbers ? seasonNumbers.join(',') : 'all'}`;

    if (orderedEpisodesCache.has(cacheKey)) {
        return orderedEpisodesCache.get(cacheKey);
    }
    if (orderedEpisodesInflight.has(cacheKey)) {
        return orderedEpisodesInflight.get(cacheKey);
    }

    const fetchPromise = (async () => {
        let seasons = (show.temporadas || []).filter(season => includeSpecials || (!season.especial && Number(season.numero) !== 0));
        if (seasonNumbers) {
            const wanted = new Set(seasonNumbers);
            seasons = seasons.filter(season => wanted.has(Number(season.numero)));
            if (!seasons.length) {
                seasons = seasonNumbers.map(numero => ({
                    numero,
                    especial: numero === 0,
                }));
            }
        }

        try {
            let seasonDetailsMap = null;
            if (typeof getSeasonsBatch === 'function' && seasons.length > 1) {
                try {
                    seasonDetailsMap = await getSeasonsBatch(show.id_tmdb, seasons.map(s => s.numero));
                } catch (batchErr) {
                    console.warn(`[App] Batch temporadas falló en ${show.titulo || show.id_tmdb}, usando individual:`, batchErr);
                }
            }

            const seasonDetailsList = await Promise.all(seasons.map(async season => {
                try {
                    const details = seasonDetailsMap?.has(Number(season.numero))
                        ? seasonDetailsMap.get(Number(season.numero))
                        : await getSeasonDetails(show.id_tmdb, season.numero);
                    return (details?.episodes || []).map(episode => ({
                        id: `S${String(season.numero).padStart(2, '0')}E${String(episode.episode_number).padStart(2, '0')}`,
                        name: episode.name,
                        overview: episode.overview,
                        air_date: episode.air_date,
                        seasonNumber: season.numero,
                        episodeNumber: episode.episode_number,
                        still_path: episode.still_path,
                        vote_average: episode.vote_average ?? null,
                        vote_count: episode.vote_count ?? 0,
                        especial: Boolean(season.especial || season.numero === 0),
                    }));
                } catch (seasonError) {
                    console.warn(`[App] Error cargando temporada ${season.numero} de ${show.titulo || show.id_tmdb}:`, seasonError);
                    return [];
                }
            }));

            const allEpisodes = seasonDetailsList.flat();
            allEpisodes.sort((a, b) => {
                if (a.seasonNumber === b.seasonNumber) {
                    return a.episodeNumber - b.episodeNumber;
                }
                return a.seasonNumber - b.seasonNumber;
            });

            orderedEpisodesCache.set(cacheKey, allEpisodes);
            return allEpisodes;
        } catch (error) {
            console.warn('[App] Error obteniendo episodios:', error);
            return [];
        } finally {
            orderedEpisodesInflight.delete(cacheKey);
        }
    })();

    orderedEpisodesInflight.set(cacheKey, fetchPromise);
    return fetchPromise;
}

function getCachedShowEpisodesMap(idTmdb) {
    const map = new Map();
    const prefix = `${Number(idTmdb)}:`;
    orderedEpisodesCache.forEach((episodes, key) => {
        if (!String(key).startsWith(prefix) || !Array.isArray(episodes)) return;
        for (const ep of episodes) {
            if (ep?.id && !map.has(ep.id)) {
                map.set(ep.id, ep);
            }
        }
    });
    return map;
}

async function refreshShowStatus(show) {
    if (!show) return show;

    const previousState = normalizeStatus(show.estado);

    if (show.tipo !== 'tv') {
        show.estado = previousState;
        return show;
    }

    await ensureShowSeasonMeta(show);

    const regularSeasons = (show.temporadas || []).filter(season => shouldIncludeSpecials() || (!season.especial && season.numero !== 0));
    if (regularSeasons.length === 0) {
        show.estado = previousState;
        return show;
    }

    const episodes = await getOrderedEpisodes(show, { includeSpecials: shouldIncludeSpecials() });
    const airedEpisodes = episodes.filter(isEpisodeAired);
    const watchedEpisodes = airedEpisodes.filter(ep => isEpisodeWatched(show, ep.id));
    const consumedEpisodes = airedEpisodes.filter(ep => isEpisodeConsumed(show, ep.id));
    const hasFutureEpisodes = episodes.some(ep => {
        if (!ep.air_date) return false;
        const daysUntil = getDaysUntilAir(ep.air_date);
        return daysUntil != null && daysUntil >= 0;
    });

    show.episodios_emitidos = airedEpisodes.length;
    show.episodios_vistos_count = watchedEpisodes.length;
    show.episodios_consumidos_count = consumedEpisodes.length;

    if (previousState === 'dropped') {
        show.estado = 'dropped';
        return show;
    }

    const hasUnwatchedAiredEpisodes =
        airedEpisodes.some(ep => !isEpisodeConsumed(show, ep.id));

    if (hasUnwatchedAiredEpisodes) {
        show.estado = 'watching';
        return show;
    }

    if (airedEpisodes.length > 0 && consumedEpisodes.length === airedEpisodes.length) {
        // No marcar completed si hay boost, estrenos pendientes o temporada nueva aún abierta
        if (isContinueBoostFresh(show) || hasFutureEpisodes) {
            show.estado = previousState === 'standby' ? 'standby' : 'watching';
            return show;
        }
        const latestSeason = getLatestRegularSeasonNumber(show);
        if (latestSeason != null) {
            const latestMeta = regularSeasons.find(s => Number(s.numero) === latestSeason);
            const airedInLatest = airedEpisodes.filter(ep => ep.seasonNumber === latestSeason).length;
            const expected = Number(latestMeta?.episodio_count) || 0;
            if (expected > 0 && airedInLatest < expected) {
                show.estado = previousState === 'standby' ? 'standby' : 'watching';
                return show;
            }
            const consumedInLatest = airedEpisodes.filter(ep => ep.seasonNumber === latestSeason && isEpisodeConsumed(show, ep.id)).length;
            if (expected > 0 && consumedInLatest < expected) {
                show.estado = previousState === 'standby' ? 'standby' : 'watching';
                return show;
            }
        }
        show.estado = 'completed';
        return show;
    }

    if (previousState === 'standby') {
        show.estado = 'standby';
        return show;
    }

    if (watchedEpisodes.length > 0 || (show.capitulos_saltados || []).length > 0) {
        show.estado = 'watching';
        if (previousState === 'completed') {
            applyContinueBoost(show, 'nuevos episodios emitidos');
        }
    } else if (previousState === 'watching' || previousState === 'pending') {
        show.estado = previousState;
    } else {
        show.estado = 'pending';
    }

    return show;
}

function formatPopularityLabel(count, tipo) {
    const n = Number(count) || 0;
    const noun = tipo === 'movie' ? 'película' : 'serie';
    let formatted;
    if (n >= 1000) {
        const mil = n / 1000;
        formatted = mil >= 100
            ? `${Math.round(mil)} mil`
            : `${mil.toLocaleString('es-ES', { maximumFractionDigits: 1 })} mil`;
    } else if (n > 0) {
        formatted = String(Math.round(n));
    } else {
        formatted = 'Pocos';
    }
    const verb = n === 1 ? 'ha añadido' : 'han añadido';
    return `${formatted} ${verb} esta ${noun}`;
}

function renderExploreRowsMarkup(items, options = {}) {
    const { showRank = false } = options;
    const typeIcon = (tipo) => tipo === 'movie'
        ? '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M7 5l2-2h6l2 2"/></svg>'
        : '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="13" rx="1.5"/><path d="M8 3l4 3 4-3"/></svg>';

    return (items || []).map((item, idx) => {
        const tipo = item.tipo === 'tv' ? 'tv' : 'movie';
        const idTmdb = Number(item.id_tmdb) || 0;
        const added = isItemAlreadyAdded(tipo, idTmdb);
        const posterUrl = safeUrl(item.portada);
        let subLabel = '';
        if (showRank) {
            const kindLabel = tipo === 'movie' ? 'Película' : 'Serie';
            const year = getItemYearString(item);
            const tmdbScore = Number(item.vote_average);
            const scoreText = Number.isFinite(tmdbScore) && tmdbScore > 0 ? `★ ${tmdbScore.toFixed(1)}` : '';
            subLabel = [kindLabel, year, scoreText].filter(Boolean).join(' · ');
        } else {
            const popularitySource = item.vote_count || item.popularity || 0;
            subLabel = formatPopularityLabel(popularitySource, tipo);
        }

        return `
        <article class="tvst-search-row" onclick="openDetail('${tipo}', ${idTmdb})">
            <div class="tvst-search-poster">
                ${posterUrl
                    ? `<img src="${escapeHtml(posterUrl)}" alt="">`
                    : `<div class="tvst-poster-fallback">${UI_ICONS.film}</div>`}
                ${showRank ? `<span class="tvst-trending-rank">#${idx + 1}</span>` : ''}
            </div>
            <div class="tvst-search-body">
                <h3 class="tvst-search-title">${escapeHtml(item.titulo || 'Sin título')}</h3>
                <div class="tvst-search-sub">
                    ${typeIcon(tipo)}
                    <span>${escapeHtml(subLabel)}</span>
                </div>
            </div>
            <button type="button"
                class="tvst-add-btn${added ? ' is-added' : ''}"
                ${added ? 'disabled' : ''}
                onclick="event.stopPropagation();${added ? '' : `addItem('${tipo}', ${idTmdb})`}"
                aria-label="${added ? 'Ya añadido' : 'Añadir'}">${added ? UI_ICONS.check : UI_ICONS.plus}</button>
        </article>`;
    }).join('');
}

function renderSearchResults(results) {
    AppState.lastSearchResults = results || [];
    const list = document.getElementById('search-results');
    if (!list) return;

    if (!AppState.lastSearchResults.length) {
        list.className = 'tvst-search-list';
        list.innerHTML = emptyState('search', 'No se encontraron resultados');
        return;
    }

    list.className = 'tvst-search-list';
    list.innerHTML = renderExploreRowsMarkup(AppState.lastSearchResults, { showRank: false });
}

/**
 * Renderiza los episodios de una serie
 * @param {Object} show - Datos de la serie
 */
async function renderEpisodes(show) {
    const container = document.getElementById('episodes-list');
    const episodesSection = document.getElementById('modal-episodes');

    if (show.tipo !== 'tv') {
        episodesSection?.classList.add('hidden');
        return;
    }

    const isEpisodesTabActive = document.getElementById('detail-episodes-tab')?.classList.contains('is-active');
    episodesSection?.classList.toggle('hidden', !isEpisodesTabActive);
    container.innerHTML = renderSkeletonList(4, 'episodes');

    try {
        const ordered = await getOrderedEpisodes(show, { includeSpecials: shouldIncludeSpecials() });
        const airedOrdered = ordered.filter(isEpisodeAired);
        const remainingOrdered = airedOrdered.filter(ep => !isEpisodeConsumed(show, ep.id));
        const nextUnwatched = remainingOrdered.slice(0, 2);
        const remainingMinutes = remainingOrdered.length * getShowEpisodeRuntimeMinutes(show);
        const remainingBannerHTML = remainingOrdered.length > 0 ? `
            <div class="tvst-ep-remaining-banner">
                <span>Tiempo restante en esta serie</span>
                <strong>~${escapeHtml(formatCompactDuration(remainingMinutes))} · ${remainingOrdered.length} ${remainingOrdered.length === 1 ? 'ep.' : 'ep.'}</strong>
            </div>` : '';

        const episodesBySeason = new Map();
        for (const ep of ordered) {
            const key = Number(ep.seasonNumber);
            if (!episodesBySeason.has(key)) episodesBySeason.set(key, []);
            episodesBySeason.get(key).push(ep);
        }

        let continueHTML = remainingBannerHTML;
        const showIdTmdb = Number(show.id_tmdb) || 0;
        if (nextUnwatched.length) {
            continueHTML += `
                <div class="tvst-ep-section-title">Continuar el seguimiento</div>
                <div class="tvst-continue-cards">
                    ${nextUnwatched.map(ep => {
                        const rawStill = ep.still_path ? getImageUrl(ep.still_path, 'w185') : null;
                        const still = safeUrl(rawStill);
                        const watchCount = getEpisodeWatchCount(show, ep.id);
                        const watched = watchCount > 0;
                        const safeEpId = escapeHtml(ep.id);
                        const epSeasonNum = Number(ep.seasonNumber) || 0;
                        const hideSpoiler = shouldMaskEpisodeSpoilers(show, ep.id);
                        return `
                        <div class="tvst-continue-card" onclick="openEpisodeDetail(${showIdTmdb}, '${safeEpId}')" role="button" tabindex="0">
                            ${still
                                ? `<img class="tvst-continue-still${hideSpoiler ? ' is-spoiler-blur' : ''}" src="${escapeHtml(still)}" alt="">`
                                : '<div class="tvst-continue-still"></div>'}
                            <div class="tvst-continue-text">
                                <div class="tvst-continue-code">${escapeHtml(formatEpisodeLabel(epSeasonNum, ep.episodeNumber))}</div>
                                <div class="tvst-continue-name${hideSpoiler ? ' tvst-spoiler-mask' : ''}">${hideSpoiler ? 'Título oculto' : escapeHtml(ep.name || 'Episodio')}</div>
                            </div>
                            <button type="button"
                                class="tvst-circle-check${watched ? ' is-watched' : ''}${watchCount >= 2 ? ' has-repeat' : ''}"
                                onclick="event.stopPropagation(); toggleEpisodeAndUpdateSeason(${showIdTmdb}, '${safeEpId}', ${epSeasonNum}, 'season-${epSeasonNum}')"
                                aria-label="${watched ? (watchCount >= 2 ? `Visto ${watchCount} veces` : 'Opciones de episodio visto') : 'Marcar visto'}">${getEpisodeCheckCellHtml(watchCount)}</button>
                        </div>`;
                    }).join('')}
                </div>`;
        }

        const sortedSeasons = [...(show.temporadas || [])]
            .filter(s => shouldIncludeSpecials() || (!s.especial && s.numero !== 0))
            .sort((a, b) => a.numero - b.numero);

        let seasonsHTML = '<div class="tvst-ep-section-title">Todos los episodios</div>';

        for (const season of sortedSeasons) {
            const seasonNum = Number(season.numero) || 0;
            const seasonEpisodes = episodesBySeason.get(seasonNum) || [];
            const seasonId = `season-${seasonNum}`;
            const seasonKey = `${showIdTmdb}-season-${seasonNum}`;
            const seasonLabel = getSeasonLabel(season);

            const seasonEpisodeIds = seasonEpisodes.filter(isEpisodeAired).map(ep => ep.id);
            const watchedInSeason = seasonEpisodeIds.filter(id => isEpisodeWatched(show, id)).length;
            const skippedInSeason = seasonEpisodeIds.filter(id => isEpisodeSkipped(show, id)).length;
            const consumedInSeason = seasonEpisodeIds.filter(id => isEpisodeConsumed(show, id)).length;
            const totalInSeason = seasonEpisodeIds.length;
            const allWatchedInSeason = watchedInSeason === totalInSeason && totalInSeason > 0;
            const allSkippedInSeason = skippedInSeason === totalInSeason && totalInSeason > 0;
            const allConsumedInSeason = consumedInSeason === totalInSeason && totalInSeason > 0;
            const pct = totalInSeason > 0 ? Math.round((consumedInSeason / totalInSeason) * 100) : 0;
            const isExpanded = AppState.expandedSeasons[seasonKey];
            const countLabel = skippedInSeason > 0
                ? `${watchedInSeason} / ${totalInSeason} · ${skippedInSeason} salt.`
                : `${watchedInSeason}/${totalInSeason}`;

            seasonsHTML += `
                <div class="tvst-season-block">
                    <div class="tvst-season-header" role="button" tabindex="0" onclick="toggleSeasonAccordion('${escapeHtml(seasonId)}', '${escapeHtml(seasonKey)}')">
                        <div class="tvst-season-header-row">
                            <div class="tvst-season-header-main">
                                <p class="tvst-season-name">${escapeHtml(seasonLabel)}</p>
                                <span class="tvst-season-chevron${isExpanded ? ' is-open' : ''}" id="chevron-${escapeHtml(seasonId)}">${UI_ICONS.chevronDown}</span>
                            </div>
                            <span class="tvst-season-count">${escapeHtml(countLabel)}</span>
                            <button type="button"
                                class="tvst-skip-btn${allSkippedInSeason ? ' is-skipped' : ''}"
                                onclick="event.stopPropagation(); toggleSeasonSkipped(${showIdTmdb}, ${seasonNum})"
                                aria-label="${allSkippedInSeason ? 'Quitar salto de temporada' : 'Saltar temporada'}"
                                title="${allSkippedInSeason ? 'Quitar salto' : 'Saltar temporada'}">${UI_ICONS.skip}</button>
                            <button type="button"
                                class="tvst-circle-check${allWatchedInSeason ? ' is-watched' : ''}"
                                onclick="event.stopPropagation(); toggleSeasonWatched(${showIdTmdb}, ${seasonNum})"
                                aria-label="Marcar temporada">${UI_ICONS.check}</button>
                        </div>
                        <div class="tvst-season-bar-track">
                            <div class="tvst-season-bar-fill${allConsumedInSeason ? ' is-complete' : ''}" style="width:${Math.max(0, Math.min(100, pct))}%"></div>
                        </div>
                    </div>
                    <div id="${escapeHtml(seasonId)}" class="${isExpanded ? '' : 'hidden'}">
                        ${seasonEpisodes.map(episode => {
                            const episodeId = episode.id;
                            const safeEpisodeId = escapeHtml(episodeId);
                            const watchCount = getEpisodeWatchCount(show, episodeId);
                            const isWatched = watchCount > 0;
                            const isSkipped = isEpisodeSkipped(show, episodeId);
                            const rawEpisodeImage = episode.still_path ? getImageUrl(episode.still_path, 'w185') : null;
                            const episodeImage = safeUrl(rawEpisodeImage);
                            const aired = isEpisodeAired(episode);
                            const hideSpoiler = shouldMaskEpisodeSpoilers(show, episodeId);
                            return `
                            <div class="tvst-ep-row${isSkipped ? ' is-skipped' : ''}" onclick="openEpisodeDetail(${showIdTmdb}, '${safeEpisodeId}')" role="button" tabindex="0">
                                ${episodeImage
                                    ? `<img class="tvst-ep-still${hideSpoiler ? ' is-spoiler-blur' : ''}" src="${escapeHtml(episodeImage)}" alt="" onerror="this.style.visibility='hidden'">`
                                    : '<div class="tvst-ep-still"></div>'}
                                <div class="tvst-ep-text">
                                    <div class="tvst-ep-code">${escapeHtml(formatEpisodeLabel(seasonNum, episode.episodeNumber))}</div>
                                    <div class="tvst-ep-name${hideSpoiler ? ' tvst-spoiler-mask' : ''}">${hideSpoiler ? 'Título oculto' : `${escapeHtml(episode.name || 'Episodio')}${isSkipped ? ' · Saltado' : ''}`}</div>
                                </div>
                                <button type="button"
                                    class="tvst-skip-btn${isSkipped ? ' is-skipped' : ''}"
                                    ${aired ? '' : 'disabled'}
                                    onclick="event.stopPropagation(); toggleEpisodeSkipped(${showIdTmdb}, '${safeEpisodeId}')"
                                    aria-label="${isSkipped ? 'Quitar salto' : 'Saltar episodio'}"
                                    title="${isSkipped ? 'Quitar salto' : 'Saltar'}">${UI_ICONS.skip}</button>
                                <button type="button"
                                    class="tvst-circle-check${isWatched ? ' is-watched' : ''}${watchCount >= 2 ? ' has-repeat' : ''}"
                                    ${aired ? '' : 'disabled'}
                                    onclick="event.stopPropagation(); toggleEpisodeAndUpdateSeason(${showIdTmdb}, '${safeEpisodeId}', ${seasonNum}, '${escapeHtml(seasonId)}')"
                                    aria-label="${isWatched ? (watchCount >= 2 ? `Visto ${watchCount} veces` : 'Opciones de episodio visto') : 'Marcar visto'}">${getEpisodeCheckCellHtml(watchCount)}</button>
                            </div>`;
                        }).join('')}
                    </div>
                </div>`;
        }

        container.innerHTML = continueHTML + seasonsHTML;
    } catch (error) {
        console.error('[App] Error cargando episodios:', error);
        container.innerHTML = '<div class="text-center py-4 text-red-500">Error al cargar episodios</div>';
    }
}

/**
 * Alterna la visibilidad del acordeón de temporada y guarda el estado
 * @param {string} seasonId - ID de la temporada
 * @param {string} seasonKey - Clave para guardar el estado
 */
function toggleSeasonAccordion(seasonId, seasonKey) {
    const seasonElement = document.getElementById(seasonId);
    const chevron = document.getElementById(`chevron-${seasonId}`);
    if (!seasonElement) return;

    if (seasonElement.classList.contains('hidden')) {
        seasonElement.classList.remove('hidden');
        if (chevron) chevron.classList.add('is-open');
        AppState.expandedSeasons[seasonKey] = true;
    } else {
        seasonElement.classList.add('hidden');
        if (chevron) chevron.classList.remove('is-open');
        AppState.expandedSeasons[seasonKey] = false;
    }
}

/**
 * Alterna episodio y actualiza checkbox de temporada sin colapsar
 * @param {number} id_tmdb - ID de TMDB de la serie
 * @param {string} episode - Formato "S01E01"
 * @param {number} seasonNumber - Número de temporada
 * @param {Array} seasonEpisodeIds - IDs de episodios de la temporada
 * @param {string} seasonId - ID del elemento de temporada
 */
async function toggleEpisodeAndUpdateSeason(id_tmdb, episode, seasonNumber, seasonId) {
    await applyEpisodeInteraction(id_tmdb, episode, { previousConfirmText: 'Sí, marcar' });
}


/**
 * Marca todos los episodios de una temporada como visto o no visto
 * @param {number} id_tmdb - ID de TMDB de la serie
 * @param {number} seasonNumber - Número de temporada
 * @param {Array} episodeIds - IDs de los episodios en formato "S01E01"
 * @param {Event} event - Evento del checkbox
 */
async function toggleSeasonWatched(id_tmdb, seasonNumber) {
    const show = AppState.shows.find(s => s.id_tmdb === id_tmdb);
    if (!show) return;

    const seasonDetails = await getSeasonDetails(id_tmdb, seasonNumber);
    const episodeIds = (seasonDetails.episodes || [])
        .filter(isEpisodeAired)
        .map(ep => `S${String(seasonNumber).padStart(2, '0')}E${String(ep.episode_number).padStart(2, '0')}`);

    if (episodeIds.length === 0) {
        showToast('No hay episodios disponibles para marcar en esta temporada', 'info');
        return;
    }

    if (!Array.isArray(show.capitulos_vistos)) show.capitulos_vistos = [];
    const watchedList = show.capitulos_vistos;
    const allWatched = episodeIds.every(id => watchedList.includes(id));
    const watched = !allWatched;
    const wasStandby = normalizeStatus(show.estado) === 'standby';
    const wasDropped = normalizeStatus(show.estado) === 'dropped';
    const wasPending = normalizeStatus(show.estado) === 'pending';
    const touchedIds = [];
    ensureSkippedList(show);

    episodeIds.forEach(episodeId => {
        const index = watchedList.indexOf(episodeId);
        if (watched) {
            if (index === -1) {
                watchedList.push(episodeId);
                touchedIds.push(episodeId);
            }
            clearEpisodeSkipped(show, episodeId);
        } else if (index > -1) {
            watchedList.splice(index, 1);
            clearEpisodeWatchedRecord(show, episodeId);
        }
    });

    if (watched && touchedIds.length) {
        recordEpisodesWatched(show, touchedIds);
        bumpPendingHistoryAfterWatch();
    }

    if ((wasStandby || wasDropped || wasPending) && watched && touchedIds.length) {
        show.estado = 'watching';
    }

    await refreshShowStatus(show);
    touchUpdatedAt(show);
    invalidateTimelineCaches();
    if (normalizeStatus(show.estado) === 'completed') {
        recordGamificationCompletion('tv', show.id_tmdb);
    }
    saveLocalData();
    evaluateGamification();
    syncToDrive();

    if (AppState.selectedItem?.tipo === 'tv' && AppState.selectedItem.id_tmdb === id_tmdb) {
        AppState.selectedItem = { ...show, tipo: 'tv' };
        await renderEpisodes(AppState.selectedItem);
        renderDetailInfo(AppState.selectedItem);
        updateDetailHero(AppState.selectedItem);
        refreshEpisodeRatingsChartSection();
    }
    await refreshPendingAfterLocalChange();
}

async function persistShowEpisodeChange(show) {
    await refreshShowStatus(show);
    touchUpdatedAt(show);
    invalidateTimelineCaches();
    saveLocalData();
    evaluateGamification();
    syncToDrive();
    if (AppState.selectedItem?.tipo === 'tv' && AppState.selectedItem.id_tmdb === show.id_tmdb) {
        AppState.selectedItem = { ...show, tipo: 'tv' };
        await renderEpisodes(AppState.selectedItem);
        renderDetailInfo(AppState.selectedItem);
        updateDetailHero(AppState.selectedItem);
        refreshEpisodeRatingsChartSection();
    }
    if (AppState.selectedEpisode?.showId === show.id_tmdb) {
        paintEpisodeModal();
    }
    await refreshPendingAfterLocalChange();
}

async function toggleEpisodeSkipped(id_tmdb, episodeId) {
    const show = AppState.shows.find(s => s.id_tmdb === id_tmdb);
    if (!show || !episodeId) return;

    const episodes = await getOrderedEpisodes(show, { includeSpecials: shouldIncludeSpecials() });
    const target = episodes.find(ep => ep.id === episodeId);
    if (target && !isEpisodeAired(target)) {
        showToast('No puedes saltar episodios aún no emitidos', 'info');
        return;
    }

    const willSkip = !isEpisodeSkipped(show, episodeId);
    const shouldOfferUndo = willSkip && AppState.currentTab === 'series' && AppState.currentSubTab === 'pending-list';
    const undoSnapshot = shouldOfferUndo ? captureShowUndoSnapshot(show) : null;

    ensureSkippedList(show);
    if (!willSkip) {
        clearEpisodeSkipped(show, episodeId);
    } else {
        markEpisodeSkipped(show, episodeId);
        const wasStandby = normalizeStatus(show.estado) === 'standby';
        const wasDropped = normalizeStatus(show.estado) === 'dropped';
        const wasPending = normalizeStatus(show.estado) === 'pending';
        if (wasStandby || wasDropped || wasPending) {
            show.estado = 'watching';
        }
    }

    await persistShowEpisodeChange(show);

    if (undoSnapshot) {
        const epCode = target ? formatEpisodeLabel(target.seasonNumber, target.episodeNumber) : episodeId;
        showToast(`Saltado: ${show.titulo || 'Serie'} · ${epCode}`, 'info', {
            actionLabel: 'Deshacer',
            durationMs: 5000,
            onAction: () => restoreShowFromUndoSnapshot(undoSnapshot),
        });
    }
}

async function toggleSeasonSkipped(id_tmdb, seasonNumber) {
    const show = AppState.shows.find(s => s.id_tmdb === id_tmdb);
    if (!show) return;

    if (!show.capitulos_vistos) show.capitulos_vistos = [];
    ensureSkippedList(show);

    const seasonDetails = await getSeasonDetails(id_tmdb, seasonNumber);
    const episodeIds = (seasonDetails.episodes || [])
        .filter(isEpisodeAired)
        .map(ep => `S${String(seasonNumber).padStart(2, '0')}E${String(ep.episode_number).padStart(2, '0')}`);

    if (!episodeIds.length) {
        showToast('No hay episodios emitidos para saltar en esta temporada', 'info');
        return;
    }

    const allSkipped = episodeIds.every(id => isEpisodeSkipped(show, id));
    if (allSkipped) {
        episodeIds.forEach(id => clearEpisodeSkipped(show, id));
    } else {
        episodeIds.forEach(id => markEpisodeSkipped(show, id));
        const st = normalizeStatus(show.estado);
        if (st === 'standby' || st === 'dropped' || st === 'pending') {
            show.estado = 'watching';
        }
    }

    await persistShowEpisodeChange(show);
}


// ============================================
// MODAL
// ============================================

/**
 * Abre el modal de detalle
 * @param {string} type - 'movie' o 'tv'
 * @param {number} id_tmdb - ID de TMDB
 */
function mergeDetailItem(existingItem, freshDetails) {
    if (!existingItem) {
        // No arrastrar puntuacion:0 por defecto de TMDB como nota personal
        return {
            ...freshDetails,
            puntuacion: Number(freshDetails?.puntuacion) > 0 ? Number(freshDetails.puntuacion) : 0,
            favorito: Boolean(freshDetails?.favorito),
            critica: typeof freshDetails?.critica === 'string' ? freshDetails.critica : '',
        };
    }
    const existingScore = Number(existingItem.puntuacion) || 0;
    const freshScore = Number(freshDetails?.puntuacion) || 0;
    return {
        ...existingItem,
        ...freshDetails,
        id_tmdb: Number(existingItem.id_tmdb) || Number(freshDetails?.id_tmdb) || 0,
        tipo: existingItem.tipo || freshDetails.tipo || 'tv',
        titulo: (freshDetails?.titulo && freshDetails.titulo !== 'Sin título')
            ? freshDetails.titulo
            : (existingItem.titulo || freshDetails?.titulo || 'Sin título'),
        estado: existingItem.estado || freshDetails.estado || 'pending',
        puntuacion: Math.max(existingScore, freshScore),
        favorito: Boolean(existingItem.favorito || freshDetails?.favorito),
        critica: typeof existingItem.critica === 'string' ? existingItem.critica : '',
        capitulos_vistos: existingItem.capitulos_vistos || freshDetails.capitulos_vistos || [],
        capitulos_saltados: existingItem.capitulos_saltados || freshDetails.capitulos_saltados || [],
        capitulos_vistos_fecha: existingItem.capitulos_vistos_fecha || freshDetails.capitulos_vistos_fecha || {},
        capitulos_visionados: existingItem.capitulos_visionados || freshDetails.capitulos_visionados || {},
        watchHistory: existingItem.watchHistory,
        rewatchCount: existingItem.rewatchCount,
        vote_average: Number(freshDetails?.vote_average) > 0
            ? Number(freshDetails.vote_average)
            : (Number(existingItem.vote_average) || 0),
        vote_count: Number(freshDetails?.vote_count) > 0
            ? Number(freshDetails.vote_count)
            : (existingItem.vote_count ?? freshDetails?.vote_count ?? 0),
        credits: {
            ...(existingItem.credits || {}),
            ...(freshDetails.credits || {}),
        },
        recommendations: freshDetails.recommendations || existingItem.recommendations || [],
        videos: Array.isArray(freshDetails.videos) ? freshDetails.videos : (Array.isArray(existingItem.videos) ? existingItem.videos : []),
        paises: Array.isArray(freshDetails?.paises)
            ? freshDetails.paises
            : (Array.isArray(existingItem.paises) ? existingItem.paises : undefined),
        coleccion: freshDetails && 'coleccion' in freshDetails
            ? (freshDetails.coleccion ?? null)
            : existingItem.coleccion,
    };
}

function translateOfficialStatus(status) {
    const key = String(status || '').trim().toLowerCase();
    const map = {
        'returning series': 'En emisión',
        'ended': 'Finalizado',
        'canceled': 'Cancelada',
        'cancelled': 'Cancelada',
        'in production': 'En producción',
        'planned': 'Planificada',
        'pilot': 'Piloto',
    };
    return map[key] || (status && status !== 'Unknown' ? status : null);
}

function closeDetailMenu() {
    document.getElementById('detail-overflow-menu')?.classList.add('hidden');
}

function toggleDetailMenu(event) {
    event?.stopPropagation?.();
    const item = AppState.selectedItem;
    const menu = document.getElementById('detail-overflow-menu');
    if (!menu || !item) return;

    const inLibrary = isItemAlreadyAdded(item.tipo, item.id_tmdb);
    const inSelector = isInSelector(item.tipo, item.id_tmdb);

    if (!menu.classList.contains('hidden')) {
        closeDetailMenu();
        return;
    }

    if (!inLibrary) {
        menu.innerHTML = `
            <button type="button" class="tvst-overflow-item" onclick="runDetailMenuAction('toggle-selector')">${inSelector ? 'Quitar del selector' : 'Añadir al selector'}</button>
        `;
        menu.classList.remove('hidden');
        return;
    }

    const watchedCount = item.tipo === 'tv'
        ? (item.capitulos_vistos?.length || item.episodios_vistos_count || 0)
        : 0;

    const libraryItem = getLibraryItem(item.tipo, item.id_tmdb);
    const isFavorite = Boolean(libraryItem?.favorito || item.favorito);

    const actions = [
        { id: 'toggle-favorite', label: isFavorite ? 'Quitar de favoritos' : 'Añadir a favoritos' },
        { id: 'add-to-list', label: 'Añadir a lista' },
        { id: 'toggle-selector', label: inSelector ? 'Quitar del selector' : 'Añadir al selector' },
        { id: 'pending', label: 'Marcar como pendiente' },
        { id: 'standby', label: 'Ver en otro momento' },
        { id: 'remove', label: 'Eliminar', danger: true },
    ];

    const st = normalizeStatus(item.estado);
    if (st === 'pending') {
        actions.splice(actions.findIndex(a => a.id === 'pending'), 1);
    }
    if (st === 'standby') {
        actions.splice(actions.findIndex(a => a.id === 'standby'), 1);
    }

    if (item.tipo === 'movie') {
        if (st === 'completed') {
            actions.splice(4, 0, { id: 'movie-unwatch', label: 'Marcar como no vista' });
            actions.splice(5, 0, { id: 'rewatch', label: 'Volver a ver' });
        } else {
            actions.splice(4, 0, { id: 'movie-watch', label: 'Marcar como vista' });
        }
    }

    if (item.tipo === 'tv' && watchedCount > 0) {
        if (st === 'dropped') {
            actions.splice(4, 0, { id: 'resume', label: 'Seguir viendo' });
        } else {
            actions.splice(4, 0, { id: 'dropped', label: 'Dejar de ver' });
        }
    }

    menu.innerHTML = actions.map(a => `
        <button type="button" class="tvst-overflow-item${a.danger ? ' is-danger' : ''}" onclick="runDetailMenuAction('${escapeHtml(a.id)}')">${escapeHtml(a.label)}</button>
    `).join('');
    menu.classList.remove('hidden');
}

async function runDetailMenuAction(action) {
    const item = AppState.selectedItem;
    closeDetailMenu();
    if (!item) return;

    if (action === 'toggle-selector') {
        toggleItemInSelector(item.tipo, item.id_tmdb);
        return;
    }

    if (action === 'toggle-favorite') {
        toggleFavorite(item.tipo, item.id_tmdb);
        return;
    }

    if (action === 'add-to-list') {
        openListPicker();
        return;
    }

    if (action === 'rewatch' && item.tipo === 'movie') {
        await registerMovieRewatch(item.id_tmdb);
        return;
    }

    if (action === 'pending') {
        await updateStatus(item.tipo, item.id_tmdb, 'pending');
        const updated = item.tipo === 'tv'
            ? AppState.shows.find(s => s.id_tmdb === item.id_tmdb)
            : AppState.movies.find(m => m.id_tmdb === item.id_tmdb);
        AppState.selectedItem = { ...(updated || item), tipo: item.tipo, estado: 'pending' };
        showToast('Marcada como pendiente', 'success');
        renderCurrentView();
        updateDetailHero(AppState.selectedItem);
        renderDetailInfo(AppState.selectedItem);
        return;
    }

    if (action === 'remove') {
        removeContent();
        return;
    }

    if (action === 'standby') {
        await updateStatus(item.tipo, item.id_tmdb, 'standby');
        const updated = item.tipo === 'tv'
            ? AppState.shows.find(s => s.id_tmdb === item.id_tmdb)
            : AppState.movies.find(m => m.id_tmdb === item.id_tmdb);
        AppState.selectedItem = { ...(updated || item), tipo: item.tipo };
        showToast('Marcada como ver en otro momento', 'success');
        renderCurrentView();
        updateDetailHero(AppState.selectedItem);
        renderDetailInfo(AppState.selectedItem);
        return;
    }

    if (action === 'dropped' && item.tipo === 'tv') {
        await updateStatus('tv', item.id_tmdb, 'dropped');
        const updated = AppState.shows.find(s => s.id_tmdb === item.id_tmdb);
        AppState.selectedItem = { ...(updated || item), tipo: 'tv', estado: 'dropped' };
        showToast('Marcada como abandonada', 'info');
        renderCurrentView();
        updateDetailHero(AppState.selectedItem);
        renderDetailInfo(AppState.selectedItem);
        return;
    }

    if (action === 'resume' && item.tipo === 'tv') {
        await updateStatus('tv', item.id_tmdb, 'watching');
        const updated = AppState.shows.find(s => s.id_tmdb === item.id_tmdb);
        AppState.selectedItem = { ...(updated || item), tipo: 'tv', estado: 'watching' };
        showToast('De vuelta en viendo', 'success');
        renderCurrentView();
        updateDetailHero(AppState.selectedItem);
        renderDetailInfo(AppState.selectedItem);
        return;
    }

    if ((action === 'movie-watch' || action === 'movie-unwatch') && item.tipo === 'movie') {
        await toggleMovieWatched(item.id_tmdb);
    }
}

function updateDetailAddBar(item) {
    const bar = document.getElementById('modal-add-bar');
    const btn = document.getElementById('modal-add-btn');
    const scroll = document.querySelector('.tvst-modal-scroll');
    if (!bar || !btn || !item) return;

    const added = isItemAlreadyAdded(item.tipo, item.id_tmdb);
    bar.classList.toggle('hidden', added);
    scroll?.classList.toggle('has-add-bar', !added);
    btn.textContent = item.tipo === 'movie' ? '+ Añadir película' : '+ Añadir serie';
}

function getHeroProgressStyle(item) {
    if (item.tipo === 'movie') {
        const st = normalizeStatus(item.estado);
        if (st === 'dropped') return { progress: 0, heroClass: 'is-red' };
        if (st === 'completed') return { progress: 100, heroClass: 'is-green' };
        return { progress: 0, heroClass: 'is-yellow' };
    }

    const st = normalizeStatus(item.estado);
    const prog = getShowProgressInfo(item);
    const official = getOfficialStatus(item);
    const isOfficialEnded = official === 'ended' || official === 'canceled' || official === 'cancelled';

    if (st === 'dropped') {
        return { progress: prog.progress, heroClass: 'is-red' };
    }
    if (st === 'completed' && isOfficialEnded) {
        return { progress: 100, heroClass: 'is-purple' };
    }
    if (st === 'completed') {
        return { progress: 100, heroClass: 'is-green' };
    }
    return { progress: prog.progress, heroClass: 'is-yellow' };
}

function getHeroStatusInfo(item) {
    if (!item || !isItemAlreadyAdded(item.tipo, item.id_tmdb)) return null;
    const st = normalizeStatus(item.estado);
    const isMovie = item.tipo === 'movie';
    const labels = isMovie
        ? {
            pending: 'Pendiente',
            watching: 'Viendo',
            completed: 'Vista',
            dropped: 'Abandonada',
            standby: 'En espera',
        }
        : {
            pending: 'Pendiente',
            watching: 'Viendo',
            completed: 'Completada',
            dropped: 'Abandonada',
            standby: 'En espera',
        };
    const classMap = {
        pending: 'is-pending',
        watching: 'is-watching',
        completed: 'is-completed',
        dropped: 'is-dropped',
        standby: 'is-standby',
    };
    return {
        label: labels[st] || labels.pending,
        className: classMap[st] || classMap.pending,
    };
}

function updateDetailHero(item) {
    const hero = document.getElementById('modal-hero');
    const titleEl = document.getElementById('modal-title');
    const tmdbRatingEl = document.getElementById('modal-hero-tmdb-rating');
    const metaEl = document.getElementById('modal-hero-meta');
    const statusEl = document.getElementById('modal-hero-status');
    const pctEl = document.getElementById('modal-hero-progress-label');
    const fillEl = document.getElementById('modal-hero-progress');
    const trackEl = document.querySelector('.tvst-hero-progress-track');

    if (titleEl) titleEl.textContent = item.titulo || 'Sin título';
    if (tmdbRatingEl) {
        tmdbRatingEl.innerHTML = buildTmdbScoreRingMarkup(item?.vote_average, item?.vote_count, { hero: true });
        tmdbRatingEl.classList.remove('hidden');
    }

    if (hero) {
        const safeBg = escapeCssUrl(item.backdrop || item.portada || '');
        hero.style.backgroundImage = safeBg ? `url('${safeBg}')` : 'none';
    }

    const heroStyle = getHeroProgressStyle(item);

    if (item.tipo === 'tv') {
        const seasons = item.numero_temporadas || item.temporadas?.filter(s => !s.especial)?.length || 0;
        const official = translateOfficialStatus(item.status || item.tmdb_status);
        const provider = getNormalizedDisplayProviders(item.watch_providers)[0]?.provider_name;
        const parts = [];
        if (seasons) parts.push(`${seasons} temporada${seasons === 1 ? '' : 's'}`);
        if (official) parts.push(official);
        if (provider) parts.push(provider);
        if (metaEl) metaEl.textContent = parts.join(' • ');
    } else {
        const yearMatch = item.fecha_estreno ? String(item.fecha_estreno).match(/^(\d{4})/) : null;
        const year = yearMatch ? yearMatch[1] : null;
        const provider = getNormalizedDisplayProviders(item.watch_providers)[0]?.provider_name;
        const parts = ['Película'];
        if (year) parts.push(year);
        if (provider) parts.push(provider);
        if (metaEl) metaEl.textContent = parts.join(' • ');
    }

    if (statusEl) {
        const statusInfo = getHeroStatusInfo(item);
        if (statusInfo) {
            statusEl.textContent = statusInfo.label;
            statusEl.className = `tvst-hero-status-badge ${statusInfo.className}`;
            statusEl.classList.remove('hidden');
        } else {
            statusEl.textContent = '';
            statusEl.className = 'tvst-hero-status-badge hidden';
        }
    }

    const remainingEl = document.getElementById('modal-hero-remaining');
    if (remainingEl) {
        if (item.tipo === 'tv') {
            const inLibrary = isItemAlreadyAdded('tv', item.id_tmdb);
            const remaining = getShowRemainingTimeInfo(item, { includeDropped: true });
            if (remaining && remaining.remainingEpisodes > 0) {
                const epWord = remaining.remainingEpisodes === 1 ? 'episodio' : 'episodios';
                remainingEl.textContent = inLibrary
                    ? `Tiempo restante: ~${remaining.label} (${remaining.remainingEpisodes} ${epWord})`
                    : `Duración aprox.: ~${remaining.label} (${remaining.remainingEpisodes} ${epWord})`;
                remainingEl.classList.remove('hidden');
            } else {
                remainingEl.textContent = '';
                remainingEl.classList.add('hidden');
            }
        } else {
            remainingEl.textContent = '';
            remainingEl.classList.add('hidden');
        }
    }

    if (pctEl) {
        pctEl.textContent = `${heroStyle.progress}%`;
        pctEl.className = `tvst-hero-pct ${heroStyle.heroClass}`;
    }
    if (fillEl) {
        fillEl.style.width = `${heroStyle.progress}%`;
        fillEl.className = `tvst-hero-progress-fill ${heroStyle.heroClass}`;
    }
    if (trackEl) {
        trackEl.className = `tvst-hero-progress-track ${heroStyle.heroClass}`;
    }

    updateDetailHeroFavorite(item);
    updateDetailAddBar(item);
    updateDetailHeroActions(item);

    const heroTrailerBtn = document.getElementById('modal-hero-trailer-btn');
    if (heroTrailerBtn) {
        const hasVideos = areTrailersEnabled() && getValidItemVideos(item).length > 0;
        heroTrailerBtn.classList.toggle('hidden', !hasVideos);
    }
}

const DETAIL_HERO_ACTION_ICONS = {
    'add-to-list': '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h11M4 12h11M4 18h7"/><path d="M17 14v6M14 17h6"/></svg>',
    pending: '<svg viewBox="0 0 24 24" aria-hidden="true" data-fill="1"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
    standby: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    dropped: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    resume: '<svg viewBox="0 0 24 24" aria-hidden="true" data-fill="1"><path d="M8 5v14l11-7z"/></svg>',
    remove: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 12a2 2 0 002 2h6a2 2 0 002-2l1-12"/><path d="M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2"/></svg>',
    'movie-watch': '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>',
    'movie-unwatch': '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/></svg>',
    rewatch: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
    'cancel-rewatch': '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};

function buildDetailHeroActionList(item) {
    if (!item || !isItemAlreadyAdded(item.tipo, item.id_tmdb)) return [];

    const st = normalizeStatus(item.estado);
    const watchedCount = item.tipo === 'tv'
        ? (item.capitulos_vistos?.length || item.episodios_vistos_count || 0)
        : 0;

    const actions = [
        { id: 'add-to-list', label: 'Añadir a lista' },
        { id: 'pending', label: 'Marcar como pendiente' },
        { id: 'standby', label: 'Ver en otro momento' },
        { id: 'remove', label: 'Eliminar', danger: true },
    ];

    if (st === 'pending') {
        actions.splice(actions.findIndex(a => a.id === 'pending'), 1);
    }
    if (st === 'standby') {
        actions.splice(actions.findIndex(a => a.id === 'standby'), 1);
    }

    if (item.tipo === 'movie') {
        if (st === 'completed') {
            actions.splice(3, 0, { id: 'movie-unwatch', label: 'Marcar como no vista' });
            actions.splice(4, 0, { id: 'rewatch', label: 'Volver a ver' });
        } else {
            actions.splice(3, 0, { id: 'movie-watch', label: 'Marcar como vista' });
        }
    } else if (item.tipo === 'tv') {
        if (st === 'dropped') {
            if (watchedCount > 0) {
                actions.splice(3, 0, { id: 'resume', label: 'Seguir viendo' });
            }
        } else if (watchedCount > 0) {
            actions.splice(3, 0, { id: 'dropped', label: 'Dejar de ver' });
        }
    }

    return actions;
}

function updateDetailHeroActions(item) {
    const container = document.getElementById('modal-hero-actions');
    if (!container) return;

    const actions = buildDetailHeroActionList(item);
    if (!actions.length) {
        container.innerHTML = '';
        return;
    }

    container.innerHTML = actions.map((action) => `
        <button type="button"
            class="tvst-hero-action-btn${action.danger ? ' is-danger' : ''}"
            onclick="runDetailMenuAction('${escapeHtml(action.id)}')"
            aria-label="${escapeHtml(action.label)}"
            title="${escapeHtml(action.label)}">${DETAIL_HERO_ACTION_ICONS[action.id] || '•'}</button>
    `).join('');
}

async function openEpisodeDetail(id_tmdb, episodeId) {
    const numericId = Number(id_tmdb);
    let show = AppState.shows.find(s => Number(s.id_tmdb) === numericId);
    if (!show && AppState.selectedItem?.tipo === 'tv' && Number(AppState.selectedItem.id_tmdb) === numericId) {
        show = AppState.selectedItem;
    }

    showLoading(true);
    try {
        if (!show && typeof getTVDetails === 'function' && Number.isFinite(numericId) && numericId > 0) {
            show = await getTVDetails(numericId);
        }
        if (!show) {
            showToast('Serie no encontrada', 'error');
            return;
        }

        const episodes = await getOrderedEpisodes(show, { includeSpecials: true });
        const episode = episodes.find(ep => ep.id === episodeId);
        if (!episode) {
            showToast('Episodio no encontrado', 'error');
            return;
        }

        const seasonEpisodes = episodes
            .filter(ep => ep.seasonNumber === episode.seasonNumber)
            .sort((a, b) => a.episodeNumber - b.episodeNumber);

        AppState.selectedEpisode = {
            showId: numericId,
            episodeId,
            episode,
            show,
            seasonEpisodes,
        };

        paintEpisodeModal();
        document.getElementById('episode-modal')?.classList.remove('hidden');
        syncHashForAppState();
    } catch (error) {
        console.error('[App] Error abriendo episodio:', error);
        showToast('Error al cargar el episodio', 'error');
    } finally {
        showLoading(false);
    }
}

function paintEpisodeModal() {
    const ctx = AppState.selectedEpisode;
    if (!ctx?.episode || !ctx.show) return;

    const { show, episode, episodeId, seasonEpisodes = [] } = ctx;
    const stillEl = document.getElementById('episode-still');
    const pill = document.getElementById('episode-show-pill');
    const codeEl = document.getElementById('episode-code');
    const titleEl = document.getElementById('episode-title');
    const airEl = document.getElementById('episode-air-date');
    const overviewEl = document.getElementById('episode-overview');
    const watchBtn = document.getElementById('episode-watch-btn');
    const prevBtn = document.getElementById('episode-nav-prev');
    const nextBtn = document.getElementById('episode-nav-next');

    const rawStillUrl = episode.still_path
        ? (String(episode.still_path).startsWith('http') ? episode.still_path : getImageUrl(episode.still_path, 'w780'))
        : (show.backdrop || show.portada);
    const stillUrl = safeUrl(rawStillUrl);

    const libraryShow = AppState.shows.find(s => Number(s.id_tmdb) === Number(ctx.showId));
    const liveShow = libraryShow || show;
    const inLibrary = Boolean(libraryShow);
    const revealKey = `${ctx.showId}:${episodeId}`;
    const hideSpoiler = shouldMaskEpisodeSpoilers(liveShow, episodeId) && !AppState.revealedSpoilerEpisodeKeys[revealKey];
    const spoilerBtn = document.getElementById('episode-spoiler-btn');

    if (stillEl) {
        stillEl.classList.toggle('is-spoiler-blur', hideSpoiler && Boolean(episode.still_path));
        stillEl.innerHTML = stillUrl
            ? `<img src="${escapeHtml(stillUrl)}" alt="">`
            : `<div class="tvst-episode-still-fallback">${UI_ICONS.tv}</div>`;
    }

    if (pill) {
        pill.innerHTML = `<span>${escapeHtml(show.titulo || 'Serie')}</span>${UI_ICONS.chevronRight}`;
        pill.onclick = (e) => {
            e.preventDefault();
            closeEpisodeModal();
            openDetail('tv', ctx.showId);
        };
    }

    if (codeEl) codeEl.textContent = formatEpisodeLabel(episode.seasonNumber, episode.episodeNumber);
    if (titleEl) {
        titleEl.textContent = hideSpoiler ? 'Episodio oculto' : (episode.name || 'Episodio');
        titleEl.classList.toggle('tvst-spoiler-mask', hideSpoiler);
    }
    if (airEl) {
        airEl.textContent = episode.air_date
            ? `Emisión: ${formatAirDateShort(episode.air_date)}`
            : 'Fecha de emisión desconocida';
    }
    if (overviewEl) {
        overviewEl.textContent = hideSpoiler
            ? 'Detalles ocultos por el modo sin spoilers.'
            : (episode.overview || 'Sin descripción');
        overviewEl.classList.toggle('tvst-spoiler-mask', hideSpoiler);
    }
    if (spoilerBtn) {
        spoilerBtn.classList.toggle('hidden', !hideSpoiler);
    }

    const watchCount = getEpisodeWatchCount(liveShow, episodeId);
    const watched = watchCount > 0;
    const skipped = isEpisodeSkipped(liveShow, episodeId);
    if (watchBtn) {
        watchBtn.classList.toggle('is-watched', Boolean(watched));
        watchBtn.classList.toggle('has-repeat', watchCount >= 2);
        watchBtn.classList.toggle('is-muted', !inLibrary);
        watchBtn.innerHTML = getEpisodeCheckCellHtml(watchCount);
        watchBtn.setAttribute('aria-label', inLibrary ? (watched ? (watchCount >= 2 ? `Visto ${watchCount} veces` : 'Opciones de episodio visto') : 'Marcar visto') : 'Añade la serie para marcar visto');
    }
    const skipBtn = document.getElementById('episode-skip-btn');
    if (skipBtn) {
        skipBtn.classList.toggle('is-skipped', Boolean(skipped));
        skipBtn.innerHTML = `${UI_ICONS.skip}<span>${skipped ? 'Quitar salto' : 'Saltar'}</span>`;
        skipBtn.setAttribute('aria-label', skipped ? 'Quitar salto' : 'Saltar episodio');
        const aired = isEpisodeAired(episode);
        skipBtn.disabled = !aired || !inLibrary;
    }

    const idx = seasonEpisodes.findIndex(ep => ep.id === episodeId);
    if (prevBtn) prevBtn.disabled = idx <= 0;
    if (nextBtn) nextBtn.disabled = idx < 0 || idx >= seasonEpisodes.length - 1;
}

function revealCurrentEpisodeSpoilers() {
    const ctx = AppState.selectedEpisode;
    if (!ctx) return;
    AppState.revealedSpoilerEpisodeKeys[`${ctx.showId}:${ctx.episodeId}`] = true;
    paintEpisodeModal();
}

function navigateEpisode(delta) {
    const ctx = AppState.selectedEpisode;
    if (!ctx?.seasonEpisodes?.length) return;
    const idx = ctx.seasonEpisodes.findIndex(ep => ep.id === ctx.episodeId);
    const nextIdx = idx + Number(delta);
    if (idx < 0 || nextIdx < 0 || nextIdx >= ctx.seasonEpisodes.length) return;

    const episode = ctx.seasonEpisodes[nextIdx];
    AppState.selectedEpisode = {
        ...ctx,
        episodeId: episode.id,
        episode,
    };
    paintEpisodeModal();
    syncHashForAppState({ replace: true });

    const scroll = document.querySelector('#episode-modal .tvst-modal-scroll');
    if (scroll) scroll.scrollTop = 0;
}

function closeEpisodeModal() {
    document.getElementById('episode-modal')?.classList.add('hidden');
    AppState.selectedEpisode = null;
    syncHashForAppState();
}

function refreshEpisodeModalWatchState() {
    paintEpisodeModal();
}

async function toggleEpisodeFromDetail() {
    const ctx = AppState.selectedEpisode;
    if (!ctx) return;
    const inLibrary = AppState.shows.some(s => Number(s.id_tmdb) === Number(ctx.showId));
    if (!inLibrary) {
        showToast('Añade la serie a tu lista para marcar episodios', 'info');
        return;
    }
    await toggleEpisode(ctx.showId, ctx.episodeId);
    paintEpisodeModal();
}

async function toggleEpisodeSkippedFromDetail() {
    const ctx = AppState.selectedEpisode;
    if (!ctx) return;
    const inLibrary = AppState.shows.some(s => Number(s.id_tmdb) === Number(ctx.showId));
    if (!inLibrary) {
        showToast('Añade la serie a tu lista para saltar episodios', 'info');
        return;
    }
    await toggleEpisodeSkipped(ctx.showId, ctx.episodeId);
}

async function openPersonDetail(personId) {
    const id = Number(personId);
    if (!Number.isFinite(id) || id <= 0) return;
    if (typeof getPersonDetails !== 'function') {
        showToast('TMDB no disponible', 'error');
        return;
    }

    showLoading(true);
    try {
        const [details, credits] = await Promise.all([
            getPersonDetails(id),
            typeof getPersonCredits === 'function' ? getPersonCredits(id) : Promise.resolve([]),
        ]);

        AppState.selectedPerson = { ...details, id, credits };

        const modal = document.getElementById('person-modal');
        const photoEl = document.getElementById('person-photo');
        const nameEl = document.getElementById('person-name');
        const metaEl = document.getElementById('person-meta');
        const bioEl = document.getElementById('person-bio');
        const linkEl = document.getElementById('person-tmdb-link');
        const creditsEl = document.getElementById('person-credits');

        const profileUrl = safeUrl(details.profile_path);
        if (photoEl) {
            photoEl.innerHTML = profileUrl
                ? `<img src="${escapeHtml(profileUrl)}" alt="">`
                : `<div class="tvst-person-photo-fallback">${UI_ICONS.person}</div>`;
        }
        if (nameEl) nameEl.textContent = details.name || 'Sin nombre';
        if (metaEl) {
            const bits = [
                details.known_for_department,
                details.birthday ? `Nac. ${details.birthday}` : '',
                details.place_of_birth,
            ].filter(Boolean);
            metaEl.textContent = bits.join(' · ');
        }
        if (bioEl) {
            const bio = String(details.biography || '').trim();
            bioEl.textContent = bio || 'Sin biografía disponible.';
        }
        if (linkEl) {
            linkEl.href = `https://www.themoviedb.org/person/${id}`;
        }
        if (creditsEl) {
            if (!credits.length) {
                creditsEl.innerHTML = '<p class="text-sm text-gray-500">No hay filmografía disponible.</p>';
            } else {
                creditsEl.innerHTML = credits.map(item => {
                    const creditTipo = item.tipo === 'tv' ? 'tv' : 'movie';
                    const creditId = Number(item.id_tmdb) || 0;
                    const creditPoster = safeUrl(item.portada);
                    return `
                    <article class="tvst-person-credit-card" onclick="openDetailFromPerson('${creditTipo}', ${creditId})">
                        ${creditPoster
                            ? `<img src="${escapeHtml(creditPoster)}" alt="">`
                            : `<div class="tvst-person-credit-fallback">${UI_ICONS.film}</div>`}
                        <div class="tvst-person-credit-meta">
                            <p class="tvst-person-credit-title">${escapeHtml(item.titulo || '')}</p>
                            <p class="tvst-person-credit-sub">${escapeHtml([item.year, creditTipo === 'tv' ? 'Serie' : 'Película', item.character].filter(Boolean).join(' · '))}</p>
                        </div>
                    </article>`;
                }).join('');
            }
        }

        modal?.classList.remove('hidden');
        syncHashForAppState();
        const scroll = modal?.querySelector('.tvst-modal-scroll');
        if (scroll) scroll.scrollTop = 0;
    } catch (error) {
        console.error('[App] Error abriendo persona:', error);
        showToast('Error al cargar el actor', 'error');
    } finally {
        showLoading(false);
    }
}

function closePersonModal() {
    document.getElementById('person-modal')?.classList.add('hidden');
    AppState.selectedPerson = null;
    syncHashForAppState();
}

function openDetailFromPerson(tipo, id_tmdb) {
    closePersonModal();
    openDetail(tipo, id_tmdb);
}

async function openDetail(type, id_tmdb) {
    const modal = document.getElementById('detail-modal');
    modal.classList.remove('hidden');
    document.getElementById('modal-actions')?.classList.add('hidden');
    AppState.detailCriticaEditing = false;
    AppState.activeTrailerKey = null;

    showLoading(true);

    try {
        const libraryItem = type === 'movie'
            ? AppState.movies.find(m => m.id_tmdb === id_tmdb)
            : AppState.shows.find(s => s.id_tmdb === id_tmdb);
        let item = libraryItem;

        const castMissingIds = Array.isArray(item?.credits?.cast)
            && item.credits.cast.length > 0
            && !item.credits.cast.some(p => Number(p.id) > 0);
        const currentCountry = getPreferredProviderCountry();
        const needsCollectibleFields = !Array.isArray(item?.paises) || (type === 'movie' && item?.coleccion === undefined);
        const needsFreshDetails = !item?.overview || !item?.credits?.cast?.length || castMissingIds || !item?.recommendations?.length || !item?.backdrop || needsCollectibleFields;
        const needsProviders = !item?.watch_providers?.length;
        const needsVideos = areTrailersEnabled() && !Array.isArray(item?.videos);
        const needsReleaseDate = type === 'movie' && Boolean(libraryItem) && libraryItem.release_date_country !== currentCountry;

        const [fresh, watchProviders, fetchedVideos, fetchedRelease] = await Promise.all([
            needsFreshDetails
                ? (type === 'movie' ? getMovieDetails(id_tmdb) : getTVDetails(id_tmdb))
                : Promise.resolve(null),
            !needsFreshDetails && needsProviders && typeof window.getWatchProviders === 'function'
                ? window.getWatchProviders(type === 'movie' ? 'movie' : 'tv', id_tmdb)
                : Promise.resolve(null),
            !needsFreshDetails && needsVideos && typeof window.getTitleVideos === 'function'
                ? window.getTitleVideos(type === 'movie' ? 'movie' : 'tv', id_tmdb)
                : Promise.resolve(null),
            !needsFreshDetails && needsReleaseDate && typeof window.getMovieRegionalReleaseDate === 'function'
                ? window.getMovieRegionalReleaseDate(id_tmdb, currentCountry)
                : Promise.resolve(null),
        ]);

        if (fresh) {
            const merged = mergeDetailItem(libraryItem, fresh);
            if (libraryItem) {
                Object.assign(libraryItem, merged);
                item = libraryItem;
            } else {
                item = merged;
            }
        }

        if (watchProviders?.length) {
            item.watch_providers = watchProviders;
            if (libraryItem) libraryItem.watch_providers = watchProviders;
        }
        if (Array.isArray(fetchedVideos)) {
            item.videos = fetchedVideos;
            if (libraryItem) libraryItem.videos = fetchedVideos;
        }
        if (fetchedRelease && type === 'movie') {
            let releaseMetaChanged = false;
            if (fetchedRelease.fecha_estreno && fetchedRelease.fecha_estreno !== item.fecha_estreno) {
                item.fecha_estreno = fetchedRelease.fecha_estreno;
                if (libraryItem) libraryItem.fecha_estreno = fetchedRelease.fecha_estreno;
                releaseMetaChanged = true;
            }
            if (item.release_date_country !== currentCountry) {
                item.release_date_country = currentCountry;
                if (libraryItem) libraryItem.release_date_country = currentCountry;
                releaseMetaChanged = true;
            }
            if (releaseMetaChanged && libraryItem) {
                saveLocalData();
            }
        }

        if (type === 'tv' && libraryItem) {
            const beforeEstado = normalizeStatus(libraryItem.estado);
            await refreshShowStatus(libraryItem);
            const afterEstado = normalizeStatus(libraryItem.estado);
            if (beforeEstado === 'completed' && afterEstado === 'watching') {
                applyContinueBoost(libraryItem, 'detalle reopen');
                invalidateOrderedEpisodesCache(libraryItem.id_tmdb);
                invalidateTimelineCaches();
                saveLocalData();
                syncToDrive();
                showToast(`Nueva temporada: ${libraryItem.titulo || 'Serie'}`, 'info');
            } else if (beforeEstado !== afterEstado) {
                touchUpdatedAt(libraryItem);
                saveLocalData();
                syncToDrive();
            }
            item = libraryItem;
        }

        AppState.selectedItem = { ...item, tipo: type };
        if (type === 'tv') {
            syncEpisodeChartStateForItem(AppState.selectedItem, { forceReset: true });
        } else {
            resetEpisodeChartState();
        }
        closeDetailMenu();

        updateDetailHero(AppState.selectedItem);

        renderDetailInfo(AppState.selectedItem);

        if (type === 'tv') {
            document.getElementById('detail-tabs').classList.remove('hidden');
            document.getElementById('detail-episodes-tab').classList.remove('hidden');
            switchDetailTab('info', { skipHashSync: true });
            scheduleSyncMobileChromeHeights();
            // Info visible ya; episodios en background sin bloquear el modal
            void renderEpisodes(AppState.selectedItem);
        } else {
            document.getElementById('detail-tabs').classList.add('hidden');
            document.getElementById('detail-episodes-tab').classList.add('hidden');
            document.getElementById('modal-episodes').classList.add('hidden');
            switchDetailTab('info', { skipHashSync: true });
        }
        syncHashForAppState();
    } catch (error) {
        console.error('[App] Error abriendo detalle:', error);
        showToast('Error al cargar detalles', 'error');
    } finally {
        showLoading(false);
    }
}

/**
 * Cierra el modal
 */
function closeModal() {
    document.getElementById('detail-modal').classList.add('hidden');
    document.getElementById('modal-add-bar')?.classList.add('hidden');
    document.querySelector('.tvst-modal-scroll')?.classList.remove('has-add-bar');
    closeDetailMenu();
    AppState.detailCriticaEditing = false;
    AppState.activeTrailerKey = null;
    resetEpisodeChartState();
    const activeTrailerFrame = document.querySelector('#detail-info-panel .tvst-trailer-frame-wrap');
    if (activeTrailerFrame) activeTrailerFrame.remove();
    AppState.selectedItem = null;
    syncHashForAppState();
    if (AppState.currentTab === 'explore') {
        void renderExplore();
    }
}

/**
 * Elimina el contenido actual y deja la ficha abierta con «Añadir»
 */
async function removeContent() {
    if (!AppState.selectedItem) return;

    const item = AppState.selectedItem;
    const tipo = item.tipo;
    const id_tmdb = item.id_tmdb;

    const confirmed = await showConfirmDialog({
        title: 'Eliminar título',
        message: `¿Estás seguro de eliminar "${item.titulo || 'este título'}"?`,
        confirmText: 'Eliminar',
        danger: true,
    });
    if (!confirmed) return;

    if (tipo === 'movie') {
        removeMovie(id_tmdb);
    } else {
        removeShow(id_tmdb);
    }

    // Mantener ficha abierta (fuera de biblioteca) → barra Añadir
    closeDetailMenu();
    await openDetail(tipo, id_tmdb);
}

// ============================================
// BÚSQUEDA
// ============================================

/**
 * Maneja el evento de búsqueda
 * @param {Event} event - Evento del input
 */
function handleSearch(event) {
    syncExploreSearchClearButton();
    const rawValue = event?.target?.value ?? document.getElementById('search-input')?.value ?? '';
    const query = rawValue.trim();

    if (!query.length) {
        if (typeof cancelSearchDebounce === 'function') {
            cancelSearchDebounce();
        }
        AppState.lastSearchResults = [];
        void renderExplore();
        return;
    }

    if (query.length < 2) {
        if (typeof cancelSearchDebounce === 'function') {
            cancelSearchDebounce();
        }
        AppState.lastSearchResults = [];
        setExploreTrendingTabsVisible(false);
        setExploreFiltersBarVisible(false);
        const list = document.getElementById('search-results');
        if (list) {
            list.className = 'tvst-search-list';
            list.innerHTML = emptyState(
                'search',
                'Sigue escribiendo',
                { subtitle: 'Escribe al menos 2 caracteres para buscar series o películas.' },
            );
        }
        return;
    }

    setExploreTrendingTabsVisible(false);
    setExploreFiltersBarVisible(false);
    const list = document.getElementById('search-results');
    if (list) {
        list.className = 'tvst-search-list';
        list.innerHTML = renderSkeletonList(4, 'episodes');
    }

    searchWithDebounce(query, (results) => {
        const liveQuery = (document.getElementById('search-input')?.value || '').trim();
        if (liveQuery !== query || liveQuery.length < 2) return;
        renderSearchResults(results);
    });
}

function refreshExploreVisibleState() {
    const query = (document.getElementById('search-input')?.value || '').trim();
    if (!query.length) {
        void renderExplore();
    } else if (query.length >= 2) {
        renderSearchResults(AppState.lastSearchResults);
    }
}

/**
 * Añade un item desde la búsqueda
 * @param {string} type - 'movie' o 'tv'
 * @param {number} id_tmdb - ID de TMDB
 */
async function addItem(type, id_tmdb) {
    const item = type === 'movie'
        ? AppState.movies.find(m => m.id_tmdb === id_tmdb)
        : AppState.shows.find(s => s.id_tmdb === id_tmdb);

    if (item) {
        showToast('Ya está en tu lista', 'info');
        refreshExploreVisibleState();
        return false;
    }

    if (type === 'movie') {
        await addMovie({ id_tmdb, tipo: 'movie' });
    } else {
        await addShow({ id_tmdb, tipo: 'tv' });
    }

    refreshExploreVisibleState();
    return true;
}

async function addFromDetail() {
    const item = AppState.selectedItem;
    if (!item?.id_tmdb) return;

    const added = await addItem(item.tipo, item.id_tmdb);
    if (added) {
        await openDetail(item.tipo, item.id_tmdb);
    } else {
        updateDetailAddBar(item);
    }
}

// ============================================
// DRIVE
// ============================================

/**
 * Conecta a Google Drive
 */
async function connectDrive() {
    console.log('[App] === connectDrive iniciado ===');
    const configError = getConfigSetupError();
    if (configError) {
        showToast(configError, 'error');
        return;
    }

    try {
        if (typeof hasGoogleConfig === 'function' && !hasGoogleConfig()) {
            throw new Error('CONFIG_MISSING');
        }
        if (typeof isDriveServiceReady === 'function' && isDriveServiceReady()) {
            await authenticate();
        } else {
            await initDriveService();
            await authenticate();
        }
        updateDriveStatus(true);
        showToast('Conectado a Google Drive', 'success');
        await enterAppAfterDrive();
    } catch (error) {
        console.error('[App] Error conectando Drive:', error);
        updateDriveStatus(false);
        const msg = typeof formatDriveError === 'function'
            ? formatDriveError(error)
            : String(error?.error || error?.message || error || '');
        if (msg.includes('CONFIG_MISSING') || msg.includes('CONFIG_TMDB')) {
            showToast(getConfigSetupError() || 'Falta configuración de Google Drive', 'error');
        } else if (msg.includes('origin_mismatch')) {
            showToast(`Error OAuth: origen no autorizado (${window.location.origin})`, 'error');
        } else if (msg.includes('popup_closed') || msg.includes('access_denied')) {
            showToast('Inicio de sesión cancelado', 'info');
        } else if (msg.includes('popup_failed') || msg.includes('popup_timeout') || msg.toLowerCase().includes('popup')) {
            showToast('El navegador bloqueó el popup de Google. Permite popups para este sitio.', 'error');
        } else {
            showToast(msg ? `Error al conectar Google Drive: ${msg}` : 'Error al conectar Google Drive', 'error');
        }
    }
}

/**
 * Desconecta de Google Drive
 */
function disconnectDrive() {
    const prevUserId = AppState.driveUserId;
    signOut();
    AppState.driveReady = false;
    AppState.driveLoadOk = false;
    AppState.syncDirty = false;
    clearTimeout(syncToDriveTimeout);
    setPendingDriveSync(false, prevUserId);
    setPendingDriveSync(false, null);
    clearLibraryState();
    setStoredDriveUser(null);
    updateDriveStatus(false);
    setDriveGateVisible(true);
    updateSyncStatusBanner();
    showToast('Desconectado de Google Drive', 'info');
}

/**
 * Actualiza el estado de conexión a Drive en la UI
 * @param {boolean} connected - Estado de conexión
 */
function updateDriveStatus(connected) {
    AppState.isDriveConnected = !!connected;
    updateSyncStatusBanner();

    const statusDiv = document.getElementById('drive-status');
    const originHint = document.getElementById('drive-origin-hint');
    const connectBtn = document.getElementById('btn-connect-drive');
    const disconnectBtn = document.getElementById('btn-disconnect-drive');
    const syncBtn = document.getElementById('btn-sync-drive');

    if (!statusDiv || !connectBtn || !disconnectBtn) {
        console.warn('[App] No se encontraron elementos de UI de Drive');
        return;
    }

    const origin = window.location.origin;
    if (originHint) {
        originHint.textContent = `Origen actual: ${origin} — debe coincidir con un origen autorizado en Google Cloud Console.`;
    }

    if (connected) {
        statusDiv.innerHTML = `
            <span class="tvst-drive-badge is-connected">
                ${UI_ICONS.check}
                <span>Conectado — los cambios se sincronizan automáticamente</span>
            </span>
        `;
        connectBtn.classList.add('hidden');
        disconnectBtn.classList.remove('hidden');
        syncBtn?.classList.remove('hidden');
    } else {
        statusDiv.innerHTML = `
            <span class="tvst-drive-badge is-disconnected">
                ${UI_ICONS.alert}
                <span>No conectado</span>
            </span>
        `;
        connectBtn.classList.remove('hidden');
        disconnectBtn.classList.add('hidden');
        syncBtn?.classList.add('hidden');
    }
}

// ============================================
// GESTIÓN DE DATOS
// ============================================

/**
 * Exporta los datos a un archivo JSON
 */
function exportData() {
    const data = {
        movies: AppState.movies,
        shows: AppState.shows,
        lists: AppState.lists,
        selectorItems: AppState.selectorItems,
        deletedIds: AppState.deletedIds,
        deletedListIds: AppState.deletedListIds,
        deletedSelectorKeys: AppState.deletedSelectorKeys,
        preferences: getPreferences(),
        gamification: getGamificationState(),
        exportDate: new Date().toISOString(),
    };
    
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `seenit_backup_${new Date().toISOString().split('T')[0]}.json`;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    
    showToast('Datos exportados', 'success');
}

/**
 * Importa datos desde un archivo JSON
 */
function importData() {
    if (typeof window.openUniversalImportModal === 'function') {
        window.openUniversalImportModal();
        return;
    }
    document.getElementById('import-file').click();
}

let migrationScriptLoadPromise = null;

function ensureMigrationServiceLoaded() {
    if (window.SeenItMigration && typeof window.SeenItMigration.openUniversalImportModal === 'function') {
        return Promise.resolve(true);
    }
    if (migrationScriptLoadPromise) return migrationScriptLoadPromise;

    migrationScriptLoadPromise = new Promise((resolve) => {
        const script = document.createElement('script');
        script.src = `migration-service.js?v=${Date.now()}`;
        script.async = true;
        script.onload = () => {
            const loaded = Boolean(window.SeenItMigration && typeof window.SeenItMigration.openUniversalImportModal === 'function');
            if (!loaded) migrationScriptLoadPromise = null;
            resolve(loaded);
        };
        script.onerror = () => {
            migrationScriptLoadPromise = null;
            resolve(false);
        };
        document.head.appendChild(script);
    });
    return migrationScriptLoadPromise;
}

async function openUniversalImportModal() {
    if (window.SeenItMigration && typeof window.SeenItMigration.openUniversalImportModal === 'function') {
        window.SeenItMigration.openUniversalImportModal();
        return;
    }
    const ok = await ensureMigrationServiceLoaded();
    if (ok && window.SeenItMigration?.openUniversalImportModal) {
        window.SeenItMigration.openUniversalImportModal();
        return;
    }
    showToast('No se pudo cargar el módulo de importación (migration-service.js)', 'error');
}

function closeUniversalImportModal() {
    if (window.SeenItMigration && typeof window.SeenItMigration.closeUniversalImportModal === 'function') {
        window.SeenItMigration.closeUniversalImportModal();
        return;
    }
    const modal = document.getElementById('universal-import-modal');
    if (modal) modal.classList.add('hidden');
    document.body.classList.remove('modal-open');
}

async function openUniversalExportModal() {
    if (window.SeenItMigration && typeof window.SeenItMigration.openUniversalExportModal === 'function') {
        window.SeenItMigration.openUniversalExportModal();
        return;
    }
    const ok = await ensureMigrationServiceLoaded();
    if (ok && window.SeenItMigration?.openUniversalExportModal) {
        window.SeenItMigration.openUniversalExportModal();
        return;
    }
    exportData();
}

function closeUniversalExportModal() {
    if (window.SeenItMigration && typeof window.SeenItMigration.closeUniversalExportModal === 'function') {
        window.SeenItMigration.closeUniversalExportModal();
        return;
    }
    const modal = document.getElementById('universal-export-modal');
    if (modal) modal.classList.add('hidden');
    document.body.classList.remove('modal-open');
}


/**
 * Maneja la importación de datos
 * @param {Event} event - Evento del input file
 */
function handleImport(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
        try {
            const data = JSON.parse(e.target.result);

            if (data.movies || data.shows || data.lists || data.selectorItems || data.preferences || data.gamification) {
                if (typeof window.closeUniversalImportModal === 'function') {
                    window.closeUniversalImportModal();
                }
                closeListPicker();
                closeListModal();
                closeCollectibleModal();
                closeEpisodeModal();
                closePersonModal();
                closeModal();
                AppState.selectedItem = null;
                AppState.selectedListId = null;
                AppState.selectedEpisode = null;
                AppState.selectedPerson = null;
                AppState.selectorWinnerKey = null;
                AppState.ticketsExpanded = false;
                failedProviderFetchKeys.clear();
                attemptedMovieFilterMetaIds.clear();

                AppState.movies = (data.movies || []).map(normalizeStoredMovie);
                AppState.shows = (data.shows || []).map(normalizeStoredShow);
                AppState.lists = (data.lists || []).map(normalizeStoredList);
                AppState.selectorItems = (data.selectorItems || []).map(normalizeStoredSelectorItem).filter(Boolean);
                AppState.deletedIds = normalizeDeletedIds(data.deletedIds);
                AppState.deletedListIds = normalizeDeletedListIds(data.deletedListIds);
                AppState.deletedSelectorKeys = normalizeDeletedSelectorKeys(data.deletedSelectorKeys);
                if (data.preferences) {
                    AppState.preferences = normalizePreferences(data.preferences);
                    if (typeof window.clearWatchProvidersCache === 'function') {
                        window.clearWatchProvidersCache();
                    }
                }
                AppState.gamification = normalizeGamificationState(data.gamification);
                evaluateGamification({ silent: true, skipSave: true });
                applyGamificationAppearance();
                invalidateTimelineCaches();
                flushSaveLocalData();
                saveLocalDataImmediate();
                await syncToDriveNow({ skipGateOnAuthError: true });
                await renderCurrentView();
                showToast('Datos importados correctamente', 'success');
            } else {
                showToast('Formato de archivo inválido', 'error');
            }
        } catch (error) {
            console.error('[App] Error importando datos:', error);
            showToast('Error al importar datos', 'error');
        }
    };
    reader.readAsText(file);

    // Limpiar input
    event.target.value = '';
}

/**
 * Borra todos los datos
 */
async function clearAllData() {
    const confirmed = await showConfirmDialog({
        title: 'Borrar todos los datos',
        message: '¿Estás seguro de borrar todos los datos? Esta acción no se puede deshacer.',
        confirmText: 'Borrar todo',
        danger: true,
    });
    if (!confirmed) return;

    AppState.movies.forEach(m => recordItemTombstone('movie', m.id_tmdb));
    AppState.shows.forEach(s => recordItemTombstone('tv', s.id_tmdb));
    AppState.lists.forEach(l => recordListTombstone(l.id));
    (AppState.selectorItems || []).forEach(s => recordSelectorTombstone(s.tipo, s.id_tmdb));

    closeListPicker();
    closeListModal();
    closeCollectibleModal();
    closeEpisodeModal();
    closePersonModal();
    closeModal();

    AppState.movies = [];
    AppState.shows = [];
    AppState.lists = [];
    AppState.selectorItems = [];
    AppState.selectorWinnerKey = null;
    AppState.gamification = normalizeGamificationState();
    AppState.achievementsFilter = 'all';
    AppState.ticketsExpanded = false;
    AppState.ticketsGenreFilter = 'all';
    AppState.ticketsStatusFilter = 'all';
    clearGamificationToastQueue();
    applyGamificationAppearance();
    AppState.selectedItem = null;
    AppState.selectedListId = null;
    AppState.selectedEpisode = null;
    AppState.selectedPerson = null;
    failedProviderFetchKeys.clear();
    attemptedMovieFilterMetaIds.clear();

    invalidateTimelineCaches();
    flushSaveLocalData();
    saveLocalDataImmediate();
    await syncToDriveNow();
    await renderCurrentView();
    showToast('Todos los datos han sido borrados', 'success');
}

// ============================================
// UTILIDADES
// ============================================

const UI_ICONS = {
    check: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    skip: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 6l8 6-8 6V6z"/><path d="M18 6v12"/></svg>',
    plus: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    closeSm: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    star: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5L2.6 9.3l6.5-.9L12 2.5z"/></svg>',
    starSm: '<svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor" aria-hidden="true"><path d="M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5L2.6 9.3l6.5-.9L12 2.5z"/></svg>',
    film: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/></svg>',
    tv: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="2"/><path d="M8 3l4 3 4-3"/></svg>',
    person: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c1.6-3.4 4.1-5 7-5s5.4 1.6 7 5"/></svg>',
    chevronDown: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
    chevronRight: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
    alert: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v4.5M12 16h.01"/></svg>',
    dice: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1" fill="currentColor" stroke="none"/><circle cx="15" cy="9" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="9" cy="15" r="1" fill="currentColor" stroke="none"/><circle cx="15" cy="15" r="1" fill="currentColor" stroke="none"/></svg>',
};

function renderSkeletonList(count = 4, variant = 'episodes') {
    const items = Array.from({ length: count }, (_, idx) => `
        <div class="tvst-skeleton-row" aria-hidden="true">
            <div class="tvst-skeleton-poster"></div>
            <div class="tvst-skeleton-lines">
                <span class="tvst-skeleton-line is-sm" style="width:${idx % 2 === 0 ? '42%' : '34%'}"></span>
                <span class="tvst-skeleton-line is-md" style="width:${idx % 2 === 0 ? '68%' : '56%'}"></span>
                <span class="tvst-skeleton-line is-xs" style="width:52%"></span>
            </div>
            ${variant === 'upcoming'
                ? '<div class="tvst-skeleton-pill"></div>'
                : '<div class="tvst-skeleton-circle"></div>'}
        </div>
    `).join('');
    return `<div class="tvst-skeleton-list" role="status" aria-label="Cargando">${items}</div>`;
}

const EMPTY_ICONS = {
    episodes: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M8 9h8M8 13h5"/><path d="M10 2.5l2 2.5 2-2.5"/></svg>',
    calendar: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/><circle cx="12" cy="15" r="1.25" fill="currentColor" stroke="none"/></svg>',
    film: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9.5"/></svg>',
    search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16.5 16.5L21 21"/></svg>',
    spark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.2 5.2L18 9.5l-4.2 2.3L12 17l-1.8-5.2L6 9.5l4.8-1.3L12 3z"/><path d="M19 14l.6 2.4L22 17l-2.1 1.1L19 20.5l-.9-2.4L16 17l2.4-.6L19 14z"/></svg>',
};

/**
 * Empty / loading state markup with SVG icons.
 * @param {'episodes'|'calendar'|'film'|'check'|'search'|'spark'} icon
 * @param {string} title
 * @param {{ subtitle?: string, loading?: boolean, grid?: boolean }} [opts]
 */
function emptyState(icon, title, opts = {}) {
    const svg = EMPTY_ICONS[icon] || EMPTY_ICONS.spark;
    const loadingClass = opts.loading ? ' is-loading' : '';
    const gridStyle = opts.grid ? ' style="grid-column: 1 / -1;"' : '';
    const subtitle = opts.subtitle
        ? `<p class="tvst-empty-text">${escapeHtml(opts.subtitle)}</p>`
        : '';
    const action = (opts.actionLabel && opts.actionOnClick)
        ? `<button type="button" class="tvst-empty-action" onclick="${escapeHtml(opts.actionOnClick)}">${escapeHtml(opts.actionLabel)}</button>`
        : '';
    return `
        <div class="tvst-empty"${gridStyle}>
            <div class="tvst-empty-icon${loadingClass}">${svg}</div>
            <p class="tvst-empty-title">${escapeHtml(title)}</p>
            ${subtitle}
            ${action}
        </div>`;
}

/**
 * Muestra un toast notification vistoso
 * @param {string} message
 * @param {'success'|'error'|'info'} [type='info']
 */
function triggerToastAction() {
    const fn = activeToastActionCallback;
    activeToastActionCallback = null;
    const actionBtn = document.getElementById('toast-action');
    actionBtn?.classList.add('hidden');
    const toast = document.getElementById('toast');
    clearTimeout(window.__seenitToastTimer);
    clearTimeout(window.__seenitToastHideTimer);
    if (toast) {
        toast.classList.add('hidden');
        toast.classList.remove('is-visible', 'is-leaving', 'is-success', 'is-error', 'is-info');
    }
    if (typeof fn === 'function') {
        void fn();
    }
}

function showToast(message, type = 'info', options = {}) {
    const toast = document.getElementById('toast');
    const msgEl = document.getElementById('toast-message');
    const actionBtn = document.getElementById('toast-action');
    if (!toast || !msgEl) return;

    const resolved = type === 'success' || type === 'error' || type === 'info'
        ? type
        : 'info';

    msgEl.textContent = message;
    if (actionBtn) {
        if (typeof options?.onAction === 'function') {
            activeToastActionCallback = options.onAction;
            actionBtn.textContent = options.actionLabel || 'Deshacer';
            actionBtn.classList.remove('hidden');
        } else {
            activeToastActionCallback = null;
            actionBtn.classList.add('hidden');
        }
    }

    toast.classList.remove('hidden', 'is-success', 'is-error', 'is-info', 'is-leaving');
    toast.classList.add(`is-${resolved}`, 'is-visible');

    const durationMs = Math.max(1800, Number(options?.durationMs) || 3200);
    clearTimeout(window.__seenitToastTimer);
    clearTimeout(window.__seenitToastHideTimer);
    window.__seenitToastTimer = setTimeout(() => {
        toast.classList.add('is-leaving');
        window.__seenitToastHideTimer = setTimeout(() => {
            activeToastActionCallback = null;
            actionBtn?.classList.add('hidden');
            toast.classList.add('hidden');
            toast.classList.remove('is-visible', 'is-leaving', 'is-success', 'is-error', 'is-info');
        }, 220);
    }, durationMs);
}

/**
 * Muestra/oculta el loading overlay
 * @param {boolean} show - Mostrar u ocultar
 */
function showLoading(show) {
    const overlay = document.getElementById('loading-overlay');
    if (show) {
        overlay.classList.remove('hidden');
    } else {
        overlay.classList.add('hidden');
    }
}

/**
 * Obtiene el badge de estado
 * @param {string} status - Estado
 * @returns {string} HTML del badge
 */
function getStatusBadge(status) {
    const normalized = normalizeStatus(status);
    const badges = {
        'pending': '<span class="tvst-status-badge tvst-status-pending">Pendiente</span>',
        'watching': '<span class="tvst-status-badge tvst-status-watching">Viendo</span>',
        'completed': '<span class="tvst-status-badge tvst-status-completed">Completado</span>',
        'dropped': '<span class="tvst-status-badge tvst-status-dropped">Abandonado</span>',
        'standby': '<span class="tvst-status-badge tvst-status-standby">En espera</span>',
    };

    return badges[normalized] || badges['pending'];
}

/**
 * Configura los event listeners
 */
function setupEventListeners() {
    syncMobileChromeHeights();
    window.addEventListener('resize', () => {
        clearTimeout(chromeResizeTimer);
        chromeResizeTimer = setTimeout(syncMobileChromeHeights, 100);
    });
    if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', () => {
            clearTimeout(chromeResizeTimer);
            chromeResizeTimer = setTimeout(syncMobileChromeHeights, 100);
        });
    }
    window.addEventListener('popstate', () => {
        const gate = document.getElementById('drive-gate');
        if (!appInitialized || (gate && !gate.classList.contains('hidden'))) return;
        void applyHashRoute(window.location.hash);
    });
    window.addEventListener('hashchange', () => {
        const gate = document.getElementById('drive-gate');
        if (!appInitialized || (gate && !gate.classList.contains('hidden'))) return;
        void applyHashRoute(window.location.hash);
    });
    window.addEventListener('online', () => {
        updateSyncStatusBanner();
        if (AppState.pendingDriveSync
            && !AppState.isSyncing
            && typeof isDriveServiceReady === 'function'
            && isDriveServiceReady()
            && typeof isAuthenticated === 'function'
            && isAuthenticated()) {
            void syncToDriveNow();
        }
    });
    window.addEventListener('offline', () => {
        updateSyncStatusBanner();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        if (!document.getElementById('episode-rewatch-modal')?.classList.contains('hidden')) {
            resolveWatchedEpisodeModal('cancel');
            return;
        }
        if (!document.getElementById('app-dialog-modal')?.classList.contains('hidden')) return;
        if (!document.getElementById('selector-winner-modal')?.classList.contains('hidden')) {
            closeSelectorWinnerModal();
            return;
        }
        if (!document.getElementById('universal-import-modal')?.classList.contains('hidden')) {
            if (typeof window.closeUniversalImportModal === 'function') {
                window.closeUniversalImportModal();
            }
            return;
        }
        if (!document.getElementById('universal-export-modal')?.classList.contains('hidden')) {
            if (typeof window.closeUniversalExportModal === 'function') {
                window.closeUniversalExportModal();
            }
            return;
        }
        if (!document.getElementById('wrapped-modal')?.classList.contains('hidden')) {
            closeWrappedModal();
            return;
        }
        if (!document.getElementById('collectible-modal')?.classList.contains('hidden')) {
            closeCollectibleModal();
            return;
        }
        if (!document.getElementById('list-picker-modal')?.classList.contains('hidden')) {
            closeListPicker();
            return;
        }
        if (!document.getElementById('list-modal')?.classList.contains('hidden')) {
            closeListModal();
            return;
        }
        if (!document.getElementById('episode-modal')?.classList.contains('hidden')) {
            closeEpisodeModal();
            return;
        }
        if (!document.getElementById('person-modal')?.classList.contains('hidden')) {
            closePersonModal();
            return;
        }
        if (!document.getElementById('detail-modal')?.classList.contains('hidden')) {
            closeModal();
        }
    });
    console.log('[App] Event listeners configurados');
}

// ============================================
// GAMIFICACIÓN (LOGROS, NIVELES Y RECOMPENSAS)
// ============================================

const GAMIFICATION_RANKS = [
    {
        minLevel: 1,
        title: 'Espectador Casual',
        frame: 'bronze',
        animalId: 'cat',
        animalName: 'Gato Curioso',
        animalIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 10L4 4l5 3a7.5 7.5 0 016 0l5-3-1 6a7.5 7.5 0 01-7 10 7.5 7.5 0 01-7-10z"/><circle cx="9.5" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="14.5" cy="12" r="1" fill="currentColor" stroke="none"/><path d="M11 15h2l-1 1.2L11 15zM3 13h3M18 13h3M3.5 16l2.5-.5M20.5 16l-2.5-.5"/></svg>',
    },
    {
        minLevel: 5,
        title: 'Devorador de Palomitas',
        frame: 'bronze',
        animalId: 'fox',
        animalName: 'Zorro Astuto',
        animalIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4l4.5 3.5h7L20 4l-1.5 8L12 20 5.5 12 4 4z"/><path d="M8.5 11.5l1.5.7M15.5 11.5l-1.5.7"/><circle cx="12" cy="16.5" r="1" fill="currentColor" stroke="none"/><path d="M5.5 12l4 2.5M18.5 12l-4 2.5"/></svg>',
    },
    {
        minLevel: 10,
        title: 'Seriéfilo Nocturno',
        frame: 'silver',
        animalId: 'owl',
        animalName: 'Búho Real',
        animalIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 5l3.5 2.5a8 8 0 017 0L19 5l-.8 5.2A7 7 0 0112 20a7 7 0 01-6.2-9.8L5 5z"/><circle cx="9.2" cy="11.5" r="2.1"/><circle cx="14.8" cy="11.5" r="2.1"/><circle cx="9.2" cy="11.5" r="0.8" fill="currentColor" stroke="none"/><circle cx="14.8" cy="11.5" r="0.8" fill="currentColor" stroke="none"/><path d="M11 14.5l1 2 1-2z"/></svg>',
    },
    {
        minLevel: 15,
        title: 'Crítico de Butaca',
        frame: 'silver',
        animalId: 'falcon',
        animalName: 'Halcón Cazador',
        animalIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 19c1.5-6 4.5-12 10-14l4-1-1.5 2.5 4.5 1.5c.8 1.5.2 3.2-1.8 3.6l-1.8.4c.6 1.2.4 2.8-.8 3.8L12 14l-2 5H3z"/><path d="M12.5 8.5l2.5-.6"/><circle cx="13.8" cy="9.6" r="0.9" fill="currentColor" stroke="none"/></svg>',
    },
    {
        minLevel: 20,
        title: 'Cazador de Estrenos',
        frame: 'gold',
        animalId: 'wolf',
        animalName: 'Lobo Alfa',
        animalIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3l3.8 4.2h6.4L19 3l-.5 6.5 2.5 2.5-3 3L15.5 20h-7L6 15l-3-3 2.5-2.5L5 3z"/><path d="M8 10.5l2.2 1.2M16 10.5l-2.2 1.2M10.5 16.5h3l-1.5 1.8-1.5-1.8z"/></svg>',
    },
    {
        minLevel: 30,
        title: 'Cinéfilo de Culto',
        frame: 'gold',
        animalId: 'panther',
        animalName: 'Pantera Negra',
        animalIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 7.5L6 4l4 2.5h4L18 4l1.5 3.5L21 12l-2.5 5.5L15 20.5H9l-3.5-3L3 12l1.5-4.5z"/><path d="M7.5 10.5l3 1.3M16.5 10.5l-3 1.3M9 16.5l1.2-1.5h3.6l1.2 1.5M10 17.5v1.5M14 17.5v1.5"/></svg>',
    },
    {
        minLevel: 40,
        title: 'Maestro del Maratón',
        frame: 'emerald',
        animalId: 'bear',
        animalName: 'Oso Grizzly',
        animalIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 6a2.5 2.5 0 11-3.2 2.4A7.5 7.5 0 0112 5a7.5 7.5 0 018.2 3.4A2.5 2.5 0 1117 6"/><path d="M4.5 10.5C3.8 14.5 5.5 19.5 12 20.5c6.5-1 8.2-6 7.5-10"/><path d="M8 10.5l2 .8M16 10.5l-2 .8"/><path d="M9.5 15.5a2.5 2.5 0 015 0v1.5a2.5 2.5 0 01-5 0v-1.5z"/><path d="M11 14.5h2"/></svg>',
    },
    {
        minLevel: 50,
        title: 'Leyenda del Séptimo Arte',
        frame: 'platinum',
        animalId: 'tiger',
        animalName: 'Tigre de Bengala',
        animalIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7l1.5-3.5 3.2 2a8.5 8.5 0 014.6 0l3.2-2L19 7l2 5.5-2.5 5.5-6.5 3-6.5-3L3 12.5 5 7z"/><path d="M12 5v2.5M9.5 5.5l.8 2M14.5 5.5l-.8 2M4.5 12l2.5.4M19.5 12l-2.5.4M7.5 10l2.5 1M16.5 10l-2.5 1M9.5 16.5l2.5-1.2 2.5 1.2M10.2 17.2v1.6M13.8 17.2v1.6"/></svg>',
    },
    {
        minLevel: 60,
        title: 'Cronista del Celuloide',
        frame: 'crimson',
        animalId: 'lion',
        animalName: 'León Soberano',
        animalIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l2.2 2.2 3-.6.8 3 2.8 1.3-.9 2.9 1.6 2.6-2.2 2.1.3 3-2.9.8L15 22l-3-1.2L9 22l-1.7-2.7-2.9-.8.3-3L2.5 13.4l1.6-2.6-.9-2.9L6 6.6l.8-3 3 .6L12 2z"/><path d="M8 10.5l2.2 1M16 10.5l-2.2 1M10.5 15.5h3l-1.5 1.5-1.5-1.5z"/></svg>',
    },
    {
        minLevel: 75,
        title: 'Oráculo de la Pantalla',
        frame: 'prism',
        animalId: 'shark',
        animalName: 'Tiburón Blanco',
        animalIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 15c2.5-3.5 5.5-5.5 9-6L12.5 3l3 5.5c3.5.8 5.8 3 6.5 5.5l-4.8 1.5 3.3 2c-2.5 1.6-6 2.3-9.5 2-3.2-.3-6-1.5-9-4.5z"/><circle cx="16.2" cy="11.5" r="0.9" fill="currentColor" stroke="none"/><path d="M11 12.5v2.5M13 12.8v2.2"/></svg>',
    },
    {
        minLevel: 90,
        title: 'Eterno de Filmoteca',
        frame: 'celestial',
        animalId: 'trex',
        animalName: 'Tiranosaurio',
        animalIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11l2-5.5L11 3h6.5a2.5 2.5 0 012.5 2.5V8l-6 .5v2l5 .5v2.5h-5.5l-2 4.5-3.5 3L5 19l1-4.5L4 11z"/><circle cx="14.5" cy="5.8" r="0.9" fill="currentColor" stroke="none"/><path d="M13.5 11v1.3M15.5 11v1.4M17.5 11v1.4"/></svg>',
    },
    {
        minLevel: 100,
        title: 'Inmortal de la Gran Pantalla',
        frame: 'immortal',
        animalId: 'dragon',
        animalName: 'Dragón Inmortal',
        animalIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3l3 4 3-3 3 3 3-4-1 5.5 3.5 2.5-2.5 3 2 3-4.5 2L12 21.5 7.5 19 3 17l2-3-2.5-3L6 8.5 6 3z"/><path d="M8 11.5l2.5 1.2M16 11.5l-2.5 1.2M9.5 16.5l2.5 1.5 2.5-1.5M10 17v2M14 17v2"/></svg>',
    },
];

const GAMIFICATION_BADGE_ICONS = {
    film: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/></svg>',
    tv: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="13" rx="2"/><path d="M8 3l4 3 4-3"/></svg>',
    trophy: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4h12v5a6 6 0 01-12 0V4z"/><path d="M6 6H4a2 2 0 00-2 2v1a3 3 0 003 3h1M18 6h2a2 2 0 012 2v1a3 3 0 01-3 3h-1"/><path d="M12 15v4M8 21h8"/></svg>',
    flame: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2c1.5 3.2 4.5 5 4.5 9a4.5 4.5 0 11-9 0c0-2.1.8-4 2.2-5.4.2 1.6 1 2.7 2.3 3.4-.5-2-.3-4.6 0-7z"/></svg>',
    clock: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    pen: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>',
    star: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"><path d="M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5L2.6 9.3l6.5-.9L12 2.5z"/></svg>',
    layers: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 12l10 5 10-5"/><path d="M2 17l10 5 10-5"/></svg>',
    moon: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/></svg>',
    dice: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1" fill="currentColor" stroke="none"/><circle cx="15" cy="9" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="9" cy="15" r="1" fill="currentColor" stroke="none"/><circle cx="15" cy="15" r="1" fill="currentColor" stroke="none"/></svg>',
    compass: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polygon points="15.5,8.5 13.5,13.5 8.5,15.5 10.5,10.5" fill="currentColor" stroke="none"/></svg>',
    scale: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18M5 21h14M4 7h16"/><path d="M4 7l-2 6h4l-2-6zM20 7l-2 6h4l-2-6z"/></svg>',
    heart: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M20.8 5.6a5.2 5.2 0 00-7.4 0L12 7l-1.4-1.4a5.2 5.2 0 00-7.4 7.4l1.4 1.4L12 21l7.4-6.6 1.4-1.4a5.2 5.2 0 000-7.4z"/></svg>',
    crown: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M3 18h18l-1.5-10-4.5 4-3-6-3 6-4.5-4L3 18z"/><path d="M5 21h14"/></svg>',
    hourglass: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12M6 21h12"/><path d="M7 3v3c0 2.5 5 4.5 5 6s-5 3.5-5 6v3M17 3v3c0 2.5-5 4.5-5 6s5 3.5 5 6v3"/></svg>',
    bookmark: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12a1 1 0 011 1v17l-7-4-7 4V4a1 1 0 011-1z"/></svg>',
    coffee: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M17 8h1a4 4 0 110 8h-1"/><path d="M3 8h14v9a4 4 0 01-4 4H7a4 4 0 01-4-4V8z"/><path d="M6 2v3M10 2v3M14 2v3"/></svg>',
    sparkles: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6L12 3z"/><path d="M5 16l.8 2.2L8 19l-2.2.8L5 22l-.8-2.2L2 19l2.2-.8L5 16z"/></svg>',
    ticket: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9V7a2 2 0 012-2h14a2 2 0 012 2v2a2.5 2.5 0 000 5v2a2 2 0 01-2 2H5a2 2 0 01-2-2v-2a2.5 2.5 0 000-5z"/><path d="M15 5v2M15 11v2M15 17v2"/></svg>',
};

const ACHIEVEMENTS_CATALOG = [
    // ── CINE (27) ──
    {
        id: 'first_movie',
        title: 'Primera sesión',
        desc: 'Marca tu primera película como vista.',
        category: 'movies',
        categoryLabel: 'Cine',
        icon: 'film',
        xp: 10,
        target: 1,
        value: m => m.watchedMovies,
    },
    {
        id: 'ten_movies',
        title: 'Cinéfilo de finde',
        desc: 'Completa 10 películas vistas.',
        category: 'movies',
        categoryLabel: 'Cine',
        icon: 'film',
        xp: 30,
        target: 10,
        value: m => m.watchedMovies,
    },
    {
        id: 'twentyfive_movies',
        title: 'Butaca fija',
        desc: 'La fila 7, asiento 12 ya lleva tu nombre (25 pelis).',
        category: 'movies',
        categoryLabel: 'Cine',
        icon: 'film',
        xp: 50,
        target: 25,
        value: m => m.watchedMovies,
    },
    {
        id: 'fifty_movies',
        title: 'Sala llena',
        desc: 'Completa 50 películas en tu historial.',
        category: 'movies',
        categoryLabel: 'Cine',
        icon: 'trophy',
        xp: 75,
        target: 50,
        value: m => m.watchedMovies,
    },
    {
        id: 'hundred_movies',
        title: 'Club del Siglo',
        desc: 'Alcanza las 100 películas vistas.',
        category: 'movies',
        categoryLabel: 'Cine',
        icon: 'trophy',
        xp: 120,
        target: 100,
        value: m => m.watchedMovies,
    },
    {
        id: 'twofifty_movies',
        title: 'Filmoteca viva',
        desc: 'Alcanza las 250 películas vistas.',
        category: 'movies',
        categoryLabel: 'Cine',
        icon: 'crown',
        xp: 200,
        target: 250,
        value: m => m.watchedMovies,
    },
    {
        id: 'fivehundred_movies',
        title: 'Archivo Nacional',
        desc: 'Alcanza las 500 películas vistas.',
        category: 'movies',
        categoryLabel: 'Cine',
        icon: 'crown',
        xp: 320,
        target: 500,
        value: m => m.watchedMovies,
    },
    {
        id: 'thousand_movies',
        title: '¿Duermes entre créditos?',
        desc: 'Alcanza las 1.000 películas vistas.',
        category: 'movies',
        categoryLabel: 'Cine',
        icon: 'crown',
        xp: 480,
        target: 1000,
        value: m => m.watchedMovies,
    },
    {
        id: 'short_and_sweet',
        title: 'Cortita y al pie',
        desc: 'Ve una película de 85 minutos o menos. Ideal si tienes sueño.',
        category: 'movies',
        categoryLabel: 'Cine',
        icon: 'clock',
        xp: 20,
        target: 1,
        value: m => m.shortMoviesCount,
    },
    {
        id: 'long_haul_cinema',
        title: 'Metraje épico',
        desc: 'Ve 5 películas de 150 minutos o más.',
        category: 'movies',
        categoryLabel: 'Cine',
        icon: 'hourglass',
        xp: 60,
        target: 5,
        value: m => m.longMoviesCount,
    },
    {
        id: 'bladder_test',
        title: 'Prueba de vejiga',
        desc: 'Sobrevive a una película de 3 horas o más sin pausa.',
        category: 'movies',
        categoryLabel: 'Cine',
        icon: 'hourglass',
        xp: 55,
        target: 1,
        value: m => m.epicRuntimeMoviesCount,
    },
    {
        id: 'classic_archaeologist',
        title: 'Arqueólogo del cine',
        desc: 'Ve 5 películas estrenadas antes de 1990.',
        category: 'movies',
        categoryLabel: 'Cine',
        icon: 'clock',
        xp: 45,
        target: 5,
        value: m => m.classicMoviesCount,
    },
    {
        id: 'classic_curator',
        title: 'Guardián del celuloide',
        desc: 'Ve 20 películas estrenadas antes de 1990.',
        category: 'movies',
        categoryLabel: 'Cine',
        icon: 'clock',
        xp: 100,
        target: 20,
        value: m => m.classicMoviesCount,
    },
    {
        id: 'golden_age',
        title: 'Edad de Oro',
        desc: 'Ve 3 clásicos estrenados antes de 1970.',
        category: 'movies',
        categoryLabel: 'Cine',
        icon: 'film',
        xp: 70,
        target: 3,
        value: m => m.goldenAgeMoviesCount,
    },
    {
        id: 'black_and_white',
        title: 'Cuando no había 4K',
        desc: 'Ve una película anterior a 1960.',
        category: 'movies',
        categoryLabel: 'Cine',
        icon: 'film',
        xp: 50,
        target: 1,
        value: m => m.pre1960MoviesCount,
    },
    {
        id: 'decade_traveler',
        title: 'Viajero entre décadas',
        desc: 'Ve películas estrenadas en 4 décadas distintas.',
        category: 'movies',
        categoryLabel: 'Cine',
        icon: 'compass',
        xp: 70,
        target: 4,
        value: m => m.movieDecadesCount,
    },
    {
        id: 'six_decades',
        title: 'Máquina del tiempo',
        desc: 'De tus abuelos a tu algoritmo: 6 décadas vistas.',
        category: 'movies',
        categoryLabel: 'Cine',
        icon: 'compass',
        xp: 120,
        target: 6,
        value: m => m.movieDecadesCount,
    },
    {
        id: 'cinema_hours_100',
        title: 'Cien horas a oscuras',
        desc: 'Acumula 100 horas viendo películas.',
        category: 'movies',
        categoryLabel: 'Cine',
        icon: 'hourglass',
        xp: 110,
        target: 100,
        value: m => m.movieHoursWatched,
    },
    {
        id: 'animation_fan',
        title: 'No es solo para niños',
        desc: 'Ve 10 títulos de Animación (también hacen llorar).',
        category: 'movies',
        categoryLabel: 'Cine',
        icon: 'sparkles',
        xp: 45,
        target: 10,
        value: m => m.genreCounts.animation,
    },
    {
        id: 'horror_fan',
        title: 'Con la luz encendida',
        desc: 'Ve 10 títulos de Terror y luego mira debajo de la cama.',
        category: 'movies',
        categoryLabel: 'Cine',
        icon: 'moon',
        xp: 45,
        target: 10,
        value: m => m.genreCounts.horror,
    },
    {
        id: 'scifi_fan',
        title: 'Pasaporte galáctico',
        desc: 'Ve 10 títulos de Ciencia ficción. Más en el espacio que en casa.',
        category: 'movies',
        categoryLabel: 'Cine',
        icon: 'compass',
        xp: 45,
        target: 10,
        value: m => m.genreCounts.scifi,
    },
    {
        id: 'comedy_fan',
        title: 'Terapia de risa',
        desc: 'Ve 15 comedias. Receta médica sin cita previa.',
        category: 'movies',
        categoryLabel: 'Cine',
        icon: 'sparkles',
        xp: 55,
        target: 15,
        value: m => m.genreCounts.comedy,
    },
    {
        id: 'doc_fan',
        title: 'Modo documental',
        desc: 'Ve 5 documentales para aprender algo mientras cenas.',
        category: 'movies',
        categoryLabel: 'Cine',
        icon: 'bookmark',
        xp: 40,
        target: 5,
        value: m => m.genreCounts.documentary,
    },

    {
        id: 'action_fan',
        title: 'Adrenalina pura',
        desc: 'Disfruta de 10 títulos del género Acción.',
        category: 'movies',
        categoryLabel: 'Cine',
        icon: 'flame',
        xp: 45,
        target: 10,
        value: m => m.genreCounts.action || 0,
    },
    {
        id: 'thriller_fan',
        title: 'En vilo hasta los créditos',
        desc: 'Ve 10 películas o títulos de Suspense o Misterio.',
        category: 'movies',
        categoryLabel: 'Cine',
        icon: 'compass',
        xp: 45,
        target: 10,
        value: m => m.genreCounts.thriller || 0,
    },
    {
        id: 'cinema_hours_250',
        title: 'Doble sesión perpetua',
        desc: 'Acumula más de 250 horas dedicadas a ver cine.',
        category: 'movies',
        categoryLabel: 'Cine',
        icon: 'clock',
        xp: 110,
        target: 250,
        value: m => m.movieHoursWatched,
    },
    {
        id: 'eight_decades',
        title: 'Viajero del siglo',
        desc: 'Mira películas estrenadas en al menos 8 décadas diferentes.',
        category: 'movies',
        categoryLabel: 'Cine',
        icon: 'hourglass',
        xp: 150,
        target: 8,
        value: m => m.movieDecadesCount,
    },
    // ── SERIES (26) ──
    {
        id: 'first_episode',
        title: 'Piloto aprobado',
        desc: 'Marca tu primer episodio como visto.',
        category: 'tv',
        categoryLabel: 'Series',
        icon: 'tv',
        xp: 10,
        target: 1,
        value: m => m.watchedEpisodes,
    },
    {
        id: 'fifty_episodes',
        title: 'Enganche oficial',
        desc: 'Supera los 50 episodios vistos.',
        category: 'tv',
        categoryLabel: 'Series',
        icon: 'tv',
        xp: 30,
        target: 50,
        value: m => m.watchedEpisodes,
    },
    {
        id: 'hundred_episodes',
        title: 'Cien capítulos',
        desc: 'Supera los 100 episodios vistos.',
        category: 'tv',
        categoryLabel: 'Series',
        icon: 'tv',
        xp: 50,
        target: 100,
        value: m => m.watchedEpisodes,
    },
    {
        id: 'five_hundred_episodes',
        title: 'Maratón sin fin',
        desc: 'Alcanza los 500 episodios vistos.',
        category: 'tv',
        categoryLabel: 'Series',
        icon: 'flame',
        xp: 95,
        target: 500,
        value: m => m.watchedEpisodes,
    },
    {
        id: 'thousand_episodes',
        title: 'Mil noches de serie',
        desc: 'Alcanza los 1.000 episodios vistos.',
        category: 'tv',
        categoryLabel: 'Series',
        icon: 'trophy',
        xp: 165,
        target: 1000,
        value: m => m.watchedEpisodes,
    },
    {
        id: 'two_thousand_episodes',
        title: 'Leyenda televisiva',
        desc: 'Alcanza los 2.500 episodios vistos.',
        category: 'tv',
        categoryLabel: 'Series',
        icon: 'crown',
        xp: 255,
        target: 2500,
        value: m => m.watchedEpisodes,
    },
    {
        id: 'five_thousand_episodes',
        title: 'Señor del Mando',
        desc: 'Alcanza los 5.000 episodios vistos.',
        category: 'tv',
        categoryLabel: 'Series',
        icon: 'crown',
        xp: 380,
        target: 5000,
        value: m => m.watchedEpisodes,
    },
    {
        id: 'ten_thousand_eps',
        title: 'Ya sales en los créditos',
        desc: 'Alcanza los 10.000 episodios vistos.',
        category: 'tv',
        categoryLabel: 'Series',
        icon: 'crown',
        xp: 530,
        target: 10000,
        value: m => m.watchedEpisodes,
    },
    {
        id: 'binge_five',
        title: 'Maratoniano',
        desc: 'Ve 5 o más episodios de una serie en un día.',
        category: 'tv',
        categoryLabel: 'Series',
        icon: 'flame',
        xp: 40,
        target: 5,
        value: m => m.maxSameDayBinge,
    },
    {
        id: 'binge_ten',
        title: 'Modo bucle',
        desc: 'El botón de «Siguiente episodio» echa humo (10+ en un día).',
        category: 'tv',
        categoryLabel: 'Series',
        icon: 'flame',
        xp: 95,
        target: 10,
        value: m => m.maxSameDayBinge,
    },
    {
        id: 'first_series_done',
        title: 'Temporada cerrada',
        desc: 'Completa tu primera serie entera.',
        category: 'tv',
        categoryLabel: 'Series',
        icon: 'tv',
        xp: 35,
        target: 1,
        value: m => m.completedShows,
    },
    {
        id: 'ten_series_done',
        title: 'Devora-series',
        desc: 'Completa 10 series en tu historial.',
        category: 'tv',
        categoryLabel: 'Series',
        icon: 'trophy',
        xp: 90,
        target: 10,
        value: m => m.completedShows,
    },
    {
        id: 'twentyfive_series_done',
        title: 'Catálogo dominado',
        desc: 'Completa 25 series enteras.',
        category: 'tv',
        categoryLabel: 'Series',
        icon: 'crown',
        xp: 170,
        target: 25,
        value: m => m.completedShows,
    },
    {
        id: 'mini_series_sprint',
        title: 'De una sentada',
        desc: 'Completa una miniserie de 1 temporada y ≤10 capítulos.',
        category: 'tv',
        categoryLabel: 'Series',
        icon: 'flame',
        xp: 35,
        target: 1,
        value: m => m.miniSeriesCompleted,
    },
    {
        id: 'long_series_done',
        title: 'A contracorriente',
        desc: 'Completa una serie de 4 o más temporadas.',
        category: 'tv',
        categoryLabel: 'Series',
        icon: 'trophy',
        xp: 65,
        target: 1,
        value: m => m.longCompletedShows,
    },
    {
        id: 'epic_series_done',
        title: 'Saga interminable',
        desc: 'Completa 3 series de 5 o más temporadas.',
        category: 'tv',
        categoryLabel: 'Series',
        icon: 'crown',
        xp: 135,
        target: 3,
        value: m => m.epicCompletedShows,
    },
    {
        id: 'five_shows_watching',
        title: 'Malabarista de tramas',
        desc: 'Ten 5 o más series «Viendo» a la vez. ¿De qué iba esta?',
        category: 'tv',
        categoryLabel: 'Series',
        icon: 'tv',
        xp: 35,
        target: 5,
        value: m => m.watchingShowsCount,
    },
    {
        id: 'ten_shows_watching',
        title: 'Multiverso propio',
        desc: 'Ten 10 series «Viendo» a la vez y confunde los personajes.',
        category: 'tv',
        categoryLabel: 'Series',
        icon: 'tv',
        xp: 75,
        target: 10,
        value: m => m.watchingShowsCount,
    },
    {
        id: 'standby_hoarder',
        title: 'Algún día volveré',
        desc: 'Deja 5 o más series «En espera». Promesa solemne.',
        category: 'tv',
        categoryLabel: 'Series',
        icon: 'clock',
        xp: 25,
        target: 5,
        value: m => m.standbyShowsCount,
    },
    {
        id: 'dropped_one',
        title: 'Mejor dejarlo a tiempo',
        desc: 'Abandona tu primera serie. La vida es corta para relleno.',
        category: 'tv',
        categoryLabel: 'Series',
        icon: 'tv',
        xp: 15,
        target: 1,
        value: m => m.droppedShowsCount,
    },
    {
        id: 'serial_dropper',
        title: 'Sin piedad con el piloto',
        desc: 'Abandona 5 series. Si no engancha en 20 minutos, puerta.',
        category: 'tv',
        categoryLabel: 'Series',
        icon: 'scale',
        xp: 55,
        target: 5,
        value: m => m.droppedShowsCount,
    },
    {
        id: 'skipped_episode',
        title: 'Esto no ha pasado',
        desc: 'Salta un episodio de relleno o especial en cualquier serie.',
        category: 'tv',
        categoryLabel: 'Series',
        icon: 'tv',
        xp: 15,
        target: 1,
        value: m => m.skippedEpisodesCount,
    },

    {
        id: 'two_hundred_fifty_eps',
        title: 'Media temporada',
        desc: 'Alcanza 250 episodios vistos.',
        category: 'tv',
        categoryLabel: 'Series',
        icon: 'tv',
        xp: 50,
        target: 250,
        value: m => m.watchedEpisodes,
    },
    {
        id: 'five_series_done',
        title: 'Racha de finales',
        desc: 'Completa al 100% 5 series diferentes.',
        category: 'tv',
        categoryLabel: 'Series',
        icon: 'trophy',
        xp: 60,
        target: 5,
        value: m => m.completedShows,
    },
    {
        id: 'binge_fifteen',
        title: 'Maratón olímpico',
        desc: 'Devora 15 o más episodios en un solo día.',
        category: 'tv',
        categoryLabel: 'Series',
        icon: 'flame',
        xp: 110,
        target: 15,
        value: m => m.maxSameDayBinge,
    },
    {
        id: 'twenty_shows_watching',
        title: 'Heredero de tramas',
        desc: 'Mantén 20 series simultáneamente en tu lista de Viendo.',
        category: 'tv',
        categoryLabel: 'Series',
        icon: 'layers',
        xp: 85,
        target: 20,
        value: m => m.watchingShowsCount,
    },
    // ── COLECCIÓN Y CRÍTICA (26) ──
    {
        id: 'genre_explorer',
        title: 'Paladar ecléctico',
        desc: 'Ve títulos de al menos 6 géneros distintos.',
        category: 'critic',
        categoryLabel: 'Colección',
        icon: 'compass',
        xp: 35,
        target: 6,
        value: m => m.distinctWatchedGenres,
    },
    {
        id: 'genre_master',
        title: 'Omnívoro cultural',
        desc: 'Ve títulos de al menos 12 géneros distintos.',
        category: 'critic',
        categoryLabel: 'Colección',
        icon: 'compass',
        xp: 95,
        target: 12,
        value: m => m.distinctWatchedGenres,
    },
    {
        id: 'first_favorite',
        title: 'Amor a primera vista',
        desc: 'Marca tu primer título favorito.',
        category: 'critic',
        categoryLabel: 'Colección',
        icon: 'heart',
        xp: 10,
        target: 1,
        value: m => m.favoritesCount,
    },
    {
        id: 'fifteen_favorites',
        title: 'Altar cinéfilo',
        desc: 'Reúne 15 títulos en tus favoritos.',
        category: 'critic',
        categoryLabel: 'Colección',
        icon: 'heart',
        xp: 55,
        target: 15,
        value: m => m.favoritesCount,
    },
    {
        id: 'sharp_pen',
        title: 'Pluma afilada',
        desc: 'Escribe 5 críticas personales.',
        category: 'critic',
        categoryLabel: 'Colección',
        icon: 'pen',
        xp: 40,
        target: 5,
        value: m => m.reviewsWritten,
    },
    {
        id: 'essayist',
        title: 'Cronista oficial',
        desc: 'Escribe 20 críticas personales.',
        category: 'critic',
        categoryLabel: 'Colección',
        icon: 'pen',
        xp: 110,
        target: 20,
        value: m => m.reviewsWritten,
    },
    {
        id: 'wordy_critic',
        title: 'Crítica con tesis',
        desc: 'Escribe una crítica personal de 200 caracteres o más.',
        category: 'critic',
        categoryLabel: 'Colección',
        icon: 'pen',
        xp: 35,
        target: 1,
        value: m => m.longReviewsCount,
    },
    {
        id: 'fair_judge',
        title: 'Crítico de butaca',
        desc: 'Puntúa 15 títulos entre películas y series.',
        category: 'critic',
        categoryLabel: 'Colección',
        icon: 'star',
        xp: 35,
        target: 15,
        value: m => m.ratedItems,
    },
    {
        id: 'veteran_judge',
        title: 'Jurado del festival',
        desc: 'Puntúa 75 títulos entre películas y series.',
        category: 'critic',
        categoryLabel: 'Colección',
        icon: 'star',
        xp: 100,
        target: 75,
        value: m => m.ratedItems,
    },
    {
        id: 'centurion_judge',
        title: 'Academia privada',
        desc: 'Puntúa 200 títulos en tu biblioteca.',
        category: 'critic',
        categoryLabel: 'Colección',
        icon: 'crown',
        xp: 190,
        target: 200,
        value: m => m.ratedItems,
    },
    {
        id: 'perfectionist_ten',
        title: 'Obra maestra absoluta',
        desc: 'Otorga un 10 redondo a un título. Cine con mayúsculas.',
        category: 'critic',
        categoryLabel: 'Colección',
        icon: 'sparkles',
        xp: 25,
        target: 1,
        value: m => m.tenRatingsCount,
    },
    {
        id: 'zero_mercy',
        title: 'Devolver la entrada',
        desc: 'Puntúa con 2 o menos un título que no te devolvió esas horas.',
        category: 'critic',
        categoryLabel: 'Colección',
        icon: 'scale',
        xp: 25,
        target: 1,
        value: m => m.brutalRatingsCount,
    },
    {
        id: 'optimist_critic',
        title: 'Entusiasta nato',
        desc: 'Puntúa 20 títulos con un 8 o más. Todo te flipa, qué bien.',
        category: 'critic',
        categoryLabel: 'Colección',
        icon: 'star',
        xp: 55,
        target: 20,
        value: m => m.highRatingsCount,
    },
    {
        id: 'harsh_critic',
        title: 'Paladar exigente',
        desc: 'Puntúa 10 títulos con un 5 o menos. Aprobar contigo cuesta.',
        category: 'critic',
        categoryLabel: 'Colección',
        icon: 'scale',
        xp: 55,
        target: 10,
        value: m => m.lowRatingsCount,
    },
    {
        id: 'guilty_pleasure',
        title: 'Placer culpable',
        desc: 'Pon ≥8 a un título con menos de 6,0 en TMDB. A mucha honra.',
        category: 'critic',
        categoryLabel: 'Colección',
        icon: 'heart',
        xp: 45,
        target: 1,
        value: m => m.guiltyPleasureCount,
    },
    {
        id: 'contrarian',
        title: 'A contracorriente total',
        desc: 'Pon ≤4 a un título con ≥8,0 en TMDB. Contigo no cuela el hype.',
        category: 'critic',
        categoryLabel: 'Colección',
        icon: 'scale',
        xp: 45,
        target: 1,
        value: m => m.contrarianCount,
    },
    {
        id: 'curator',
        title: 'Comisario de cine',
        desc: 'Crea 3 listas personalizadas.',
        category: 'critic',
        categoryLabel: 'Colección',
        icon: 'layers',
        xp: 30,
        target: 3,
        value: m => m.customLists,
    },
    {
        id: 'archivist',
        title: 'Gran archivista',
        desc: 'Crea 8 listas personalizadas.',
        category: 'critic',
        categoryLabel: 'Colección',
        icon: 'layers',
        xp: 85,
        target: 8,
        value: m => m.customLists,
    },
    {
        id: 'packed_list',
        title: 'Lista de referencia',
        desc: 'Reúne al menos 15 títulos en una misma lista.',
        category: 'critic',
        categoryLabel: 'Colección',
        icon: 'bookmark',
        xp: 60,
        target: 15,
        value: m => m.maxListSize,
    },
    {
        id: 'mega_list',
        title: 'Enciclopedia viviente',
        desc: 'Reúne 30 o más títulos dentro de una sola lista.',
        category: 'critic',
        categoryLabel: 'Colección',
        icon: 'bookmark',
        xp: 100,
        target: 30,
        value: m => m.maxListSize,
    },
    {
        id: 'saga_ticket_1',
        title: 'Coleccionista de taquilla',
        desc: 'Completa todas las entregas estrenadas de una saga cinematográfica.',
        category: 'critic',
        categoryLabel: 'Colección',
        icon: 'ticket',
        xp: 60,
        target: 1,
        value: m => m.completedSagasCount,
    },
    {
        id: 'saga_ticket_3',
        title: 'Trilogías en vena',
        desc: 'Completa 3 colecciones cinematográficas enteras.',
        category: 'critic',
        categoryLabel: 'Colección',
        icon: 'ticket',
        xp: 150,
        target: 3,
        value: m => m.completedSagasCount,
    },

    {
        id: 'fifty_ratings',
        title: 'Cincuenta veredictos',
        desc: 'Puntúa 50 títulos en tu filmoteca.',
        category: 'critic',
        categoryLabel: 'Colección',
        icon: 'star',
        xp: 60,
        target: 50,
        value: m => m.ratedItems,
    },
    {
        id: 'thirty_favorites',
        title: 'Panteón de favoritos',
        desc: 'Guarda 30 títulos en tu lista de favoritos.',
        category: 'critic',
        categoryLabel: 'Colección',
        icon: 'heart',
        xp: 80,
        target: 30,
        value: m => m.favoritesCount,
    },
    {
        id: 'saga_ticket_5',
        title: 'Maestro de sagas',
        desc: 'Completa 5 colecciones cinematográficas enteras en Colecciones.',
        category: 'critic',
        categoryLabel: 'Colección',
        icon: 'ticket',
        xp: 160,
        target: 5,
        value: m => m.completedSagasCount,
    },
    {
        id: 'ten_reviews',
        title: 'Columnista habitual',
        desc: 'Escribe al menos 10 críticas o notas en tus títulos.',
        category: 'critic',
        categoryLabel: 'Colección',
        icon: 'pen',
        xp: 70,
        target: 10,
        value: m => m.reviewsWritten,
    },
    // ── HÁBITOS Y SELECTOR (21) ──
    {
        id: 'midnight_snack',
        title: 'Solo un capítulo más...',
        desc: 'Registra actividad entre las 00:00 y las 01:59. Spoiler: nunca es uno.',
        category: 'habits',
        categoryLabel: 'Hábitos',
        icon: 'moon',
        xp: 25,
        target: 1,
        value: m => m.midnightSnackCount,
    },
    {
        id: 'night_owl',
        title: 'Noctámbulo',
        desc: 'Registra un episodio o película entre la 01:00 y las 05:59.',
        category: 'habits',
        categoryLabel: 'Hábitos',
        icon: 'moon',
        xp: 30,
        target: 1,
        value: m => m.nightOwlCount,
    },
    {
        id: 'night_owl_habit',
        title: 'Vampiro de sofá',
        desc: 'Registra contenido de madrugada 5 veces.',
        category: 'habits',
        categoryLabel: 'Hábitos',
        icon: 'moon',
        xp: 80,
        target: 5,
        value: m => m.nightOwlCount,
    },
    {
        id: 'early_bird',
        title: 'Con el café en la mano',
        desc: 'Marca contenido entre las 06:00 y las 08:59 antes de empezar el día.',
        category: 'habits',
        categoryLabel: 'Hábitos',
        icon: 'coffee',
        xp: 35,
        target: 1,
        value: m => m.earlyBirdCount,
    },
    {
        id: 'backlog_mountain',
        title: 'Síndrome de Diógenes',
        desc: 'Acumula 50 pendientes y sigue diciendo «no hay nada que ver».',
        category: 'habits',
        categoryLabel: 'Hábitos',
        icon: 'layers',
        xp: 40,
        target: 50,
        value: m => m.pendingItemsCount,
    },
    {
        id: 'backlog_abyss',
        title: 'Lista sin fondo',
        desc: 'Acumula 150 títulos pendientes. Necesitas tres vidas.',
        category: 'habits',
        categoryLabel: 'Hábitos',
        icon: 'layers',
        xp: 90,
        target: 150,
        value: m => m.pendingItemsCount,
    },
    {
        id: 'indecisive_pro',
        title: 'Duda crónica',
        desc: 'Ten 10 títulos metidos en la ruleta del Selector.',
        category: 'habits',
        categoryLabel: 'Hábitos',
        icon: 'dice',
        xp: 30,
        target: 10,
        value: m => m.selectorPoolSize,
    },
    {
        id: 'selector_first_spin',
        title: 'Mano inocente',
        desc: 'Usa la ruleta del Selector por primera vez.',
        category: 'habits',
        categoryLabel: 'Hábitos',
        icon: 'dice',
        xp: 15,
        target: 1,
        value: m => m.selectorSpins,
    },
    {
        id: 'selector_ten_spins',
        title: 'En manos del azar',
        desc: 'Realiza 10 sorteos en el Selector.',
        category: 'habits',
        categoryLabel: 'Hábitos',
        icon: 'dice',
        xp: 55,
        target: 10,
        value: m => m.selectorSpins,
    },
    {
        id: 'selector_twentyfive',
        title: 'Adicto a la ruleta',
        desc: 'Gira el Selector 25 veces para que decida por ti.',
        category: 'habits',
        categoryLabel: 'Hábitos',
        icon: 'dice',
        xp: 100,
        target: 25,
        value: m => m.selectorSpins,
    },
    {
        id: 'destiny_fulfilled',
        title: 'Destino cumplido',
        desc: 'Completa un título elegido al azar por el Selector.',
        category: 'habits',
        categoryLabel: 'Hábitos',
        icon: 'dice',
        xp: 35,
        target: 1,
        value: m => m.selectorCompletedCount,
    },
    {
        id: 'destiny_master',
        title: 'Oráculo del Selector',
        desc: 'Completa 5 títulos elegidos por el Selector.',
        category: 'habits',
        categoryLabel: 'Hábitos',
        icon: 'crown',
        xp: 110,
        target: 5,
        value: m => m.selectorCompletedCount,
    },
    {
        id: 'polar_judge',
        title: 'Juez implacable',
        desc: 'Puntúa un título con ≤3 y otro con ≥9 el mismo día.',
        category: 'habits',
        categoryLabel: 'Hábitos',
        icon: 'scale',
        xp: 40,
        target: 1,
        value: m => (m.twoExtremesAchieved ? 1 : 0),
    },
    {
        id: 'total_hours_500',
        title: 'Medio millar de horas',
        desc: 'Acumula 500 horas totales entre series y películas.',
        category: 'habits',
        categoryLabel: 'Hábitos',
        icon: 'hourglass',
        xp: 140,
        target: 500,
        value: m => m.totalHoursWatched,
    },
    {
        id: 'total_hours_1000',
        title: 'Mil horas de pantalla',
        desc: 'Más de 41 días seguidos viendo historias sin parpadear.',
        category: 'habits',
        categoryLabel: 'Hábitos',
        icon: 'crown',
        xp: 240,
        target: 1000,
        value: m => m.totalHoursWatched,
    },
    {
        id: 'selector_fifty_spins',
        title: 'Ludopatía cinéfila',
        desc: 'Gira la ruleta del Selector al menos 50 veces.',
        category: 'habits',
        categoryLabel: 'Hábitos',
        icon: 'dice',
        xp: 100,
        target: 50,
        value: m => m.selectorSpins,
    },
    {
        id: 'selector_five_fulfilled',
        title: 'Destino quintuplicado',
        desc: 'Completa 5 títulos elegidos al azar en el Selector.',
        category: 'habits',
        categoryLabel: 'Hábitos',
        icon: 'sparkles',
        xp: 90,
        target: 5,
        value: m => m.selectorCompletedCount,
    },
    {
        id: 'backlog_everest',
        title: 'El Everest de pendientes',
        desc: 'Acumula más de 200 títulos en tu lista de pendientes.',
        category: 'habits',
        categoryLabel: 'Hábitos',
        icon: 'bookmark',
        xp: 100,
        target: 200,
        value: m => m.pendingItemsCount,
    },
    {
        id: 'total_hours_2000',
        title: 'Dos mil horas de viaje',
        desc: 'Alcanza 2.000 horas consumidas entre cine y series.',
        category: 'habits',
        categoryLabel: 'Hábitos',
        icon: 'crown',
        xp: 260,
        target: 2000,
        value: m => m.totalHoursWatched,
    },
    {
        id: 'night_owl_legend',
        title: 'Señor de la Madrugada',
        desc: 'Mira 15 episodios de madrugada (entre la 1:00 y las 6:00).',
        category: 'habits',
        categoryLabel: 'Hábitos',
        icon: 'moon',
        xp: 80,
        target: 15,
        value: m => m.nightOwlCount,
    },
    {
        id: 'early_bird_champion',
        title: 'Cine matinal pro',
        desc: 'Mira 10 episodios o sesiones a primera hora (6:00 a 9:00 AM).',
        category: 'habits',
        categoryLabel: 'Hábitos',
        icon: 'coffee',
        xp: 70,
        target: 10,
        value: m => m.earlyBirdCount,
    },
];

const GAMIFICATION_THEMES = [
    {
        id: 'default',
        label: 'Obsidiana',
        swatch: '#facc15',
        bgSwatch: '#070709',
        metaColor: '#070709',
        unlockLabel: 'Incluido',
        isUnlocked: () => true,
    },
    {
        id: 'oled',
        label: 'OLED Puro',
        swatch: '#facc15',
        bgSwatch: '#000000',
        metaColor: '#000000',
        unlockLabel: 'Nivel 10',
        isUnlocked: (summary) => summary.level >= 10,
    },
    {
        id: 'cinema',
        label: 'Cine Clásico',
        swatch: '#e5b869',
        bgSwatch: '#0d0a08',
        metaColor: '#0d0a08',
        unlockLabel: 'Nivel 20',
        isUnlocked: (summary) => summary.level >= 20,
    },
    {
        id: 'neon',
        label: 'Medianoche Neón',
        swatch: '#38bdf8',
        bgSwatch: '#060912',
        metaColor: '#060912',
        unlockLabel: 'Nivel 30',
        isUnlocked: (summary) => summary.level >= 30,
    },
    {
        id: 'emerald',
        label: 'Bosque Esmeralda',
        swatch: '#34d399',
        bgSwatch: '#050b09',
        metaColor: '#050b09',
        unlockLabel: 'Nivel 40',
        isUnlocked: (summary) => summary.level >= 40,
    },
    {
        id: 'terracotta',
        label: 'Ámbar Terracota',
        swatch: '#fb923c',
        bgSwatch: '#0f0805',
        metaColor: '#0f0805',
        unlockLabel: 'Nivel 50',
        isUnlocked: (summary) => summary.level >= 50,
    },
    {
        id: 'crimson',
        label: 'Terciopelo Carmesí',
        swatch: '#fb7185',
        bgSwatch: '#0e0609',
        metaColor: '#0e0609',
        unlockLabel: 'Nivel 60',
        isUnlocked: (summary) => summary.level >= 60,
    },
    {
        id: 'royal',
        label: 'Púrpura Imperial',
        swatch: '#a78bfa',
        bgSwatch: '#080612',
        metaColor: '#080612',
        unlockLabel: 'Nivel 70',
        isUnlocked: (summary) => summary.level >= 70,
    },
    {
        id: 'solaris',
        label: 'Oro de Festival',
        swatch: '#fbbf24',
        bgSwatch: '#0b0905',
        metaColor: '#0b0905',
        unlockLabel: 'Nivel 80',
        isUnlocked: (summary) => summary.level >= 80,
    },
    {
        id: 'platinum',
        label: 'Platino Glacial',
        swatch: '#bae6fd',
        bgSwatch: '#06090e',
        metaColor: '#06090e',
        unlockLabel: 'Nivel 90',
        isUnlocked: (summary) => summary.level >= 90,
    },
    {
        id: 'imperial',
        label: 'Champán Real',
        swatch: '#f5c478',
        bgSwatch: '#09060b',
        metaColor: '#09060b',
        unlockLabel: 'Nivel 100',
        isUnlocked: (summary) => summary.level >= 100,
    },
];

const GAMIFICATION_POSTER_STYLES = [
    {
        id: 'default',
        label: 'Estándar',
        swatch: '#71717a',
        unlockLabel: 'Incluido',
        isUnlocked: () => true,
    },
    {
        id: 'glass',
        label: 'Cristal pulido',
        swatch: '#e2e8f0',
        unlockLabel: 'Nivel 10',
        isUnlocked: (summary) => summary.level >= 10,
    },
    {
        id: 'cinema_glow',
        label: 'Brillo de Cartelera',
        swatch: '#38bdf8',
        unlockLabel: 'Nivel 20',
        isUnlocked: (summary) => summary.level >= 20,
    },
    {
        id: 'matte_film',
        label: 'Mate 35mm',
        swatch: '#e5b869',
        unlockLabel: 'Nivel 30',
        isUnlocked: (summary) => summary.level >= 30,
    },
    {
        id: 'collector',
        label: 'Edición Coleccionista',
        swatch: '#facc15',
        unlockLabel: 'Nivel 45',
        isUnlocked: (summary) => summary.level >= 45,
    },
    {
        id: 'holo_foil',
        label: 'Borde Prismático',
        swatch: '#a78bfa',
        unlockLabel: 'Nivel 60',
        isUnlocked: (summary) => summary.level >= 60,
    },
    {
        id: 'legend',
        label: 'Cartel de Gala',
        swatch: '#fb7185',
        unlockLabel: 'Nivel 80',
        isUnlocked: (summary) => summary.level >= 80,
    },
    {
        id: 'archive_gold',
        label: 'Edición de Archivo',
        swatch: '#f5c478',
        unlockLabel: 'Nivel 100',
        isUnlocked: (summary) => summary.level >= 100,
    },
];

function getLocalDateKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function getGamificationState() {
    if (!AppState.gamification) {
        AppState.gamification = normalizeGamificationState();
    }
    return AppState.gamification;
}

function recordGamificationTimeHabits(date = new Date()) {
    const hour = date.getHours();
    const g = getGamificationState();
    let changed = false;
    if (hour >= 1 && hour < 6) {
        g.counters.nightOwlCount = Math.max(1, (g.counters.nightOwlCount || 0) + 1);
        changed = true;
    }
    if (hour >= 0 && hour < 2) {
        g.counters.midnightSnackCount = Math.max(1, (g.counters.midnightSnackCount || 0) + 1);
        changed = true;
    }
    if (hour >= 6 && hour < 9) {
        g.counters.earlyBirdCount = Math.max(1, (g.counters.earlyBirdCount || 0) + 1);
        changed = true;
    }
    if (changed) {
        g.updatedAt = nowIso();
    }
}

function recordGamificationEpisodeActivity(show, newlyWatchedCount = 1) {
    const g = getGamificationState();
    recordGamificationTimeHabits();
    if (show?.capitulos_vistos_fecha && typeof show.capitulos_vistos_fecha === 'object') {
        const perDay = new Map();
        for (const iso of Object.values(show.capitulos_vistos_fecha)) {
            if (!iso) continue;
            const d = new Date(iso);
            if (Number.isNaN(d.getTime())) continue;
            const key = getLocalDateKey(d);
            perDay.set(key, (perDay.get(key) || 0) + 1);
        }
        let maxDay = 0;
        for (const count of perDay.values()) {
            if (count > maxDay) maxDay = count;
        }
        if (maxDay > g.counters.maxSameDayBinge) {
            g.counters.maxSameDayBinge = maxDay;
        }
    }
    if (newlyWatchedCount > g.counters.maxSameDayBinge) {
        g.counters.maxSameDayBinge = newlyWatchedCount;
    }
    g.updatedAt = nowIso();
}

function recordGamificationCompletion(tipo, id_tmdb) {
    const g = getGamificationState();
    recordGamificationTimeHabits();
    const key = getSelectorItemKey(tipo, id_tmdb);
    if ((g.counters.selectorWins || []).includes(key) && !(g.counters.selectorCompletedKeys || []).includes(key)) {
        g.counters.selectorCompletedKeys.push(key);
    }
    g.updatedAt = nowIso();
}

function recordGamificationRating(score) {
    const num = Number(score);
    if (!Number.isFinite(num) || num <= 0) return;
    const g = getGamificationState();
    const today = getLocalDateKey();
    if (g.counters.ratingExtremes.date !== today) {
        g.counters.ratingExtremes = { date: today, hasLow: false, hasHigh: false };
    }
    if (num <= 3) g.counters.ratingExtremes.hasLow = true;
    if (num >= 9) g.counters.ratingExtremes.hasHigh = true;
    if (g.counters.ratingExtremes.hasLow && g.counters.ratingExtremes.hasHigh) {
        g.counters.twoExtremesAchieved = true;
    }
    g.updatedAt = nowIso();
}

function recordGamificationSelectorWin(key) {
    const g = getGamificationState();
    g.counters.selectorSpins = (g.counters.selectorSpins || 0) + 1;
    if (key && !(g.counters.selectorWins || []).includes(key)) {
        g.counters.selectorWins.push(key);
    }
    g.updatedAt = nowIso();
    saveLocalData();
    evaluateGamification();
    syncToDrive();
}

function normalizeGamificationGenre(raw) {
    return String(raw || '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
}

const SAGA_COLLECTIONS_STORAGE_KEY = 'seenit_saga_collections_v1';
const SAGA_COLLECTIONS_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const collectibleMetaAttemptCounts = new Map();
let collectibleHydrationPromise = null;
let collectibleHydrationTimer = null;
let sagaCollectionsMemoryCache = null;

function canAttemptCollectibleKey(key) {
    return (collectibleMetaAttemptCounts.get(key) || 0) < 3;
}

function loadSagaCollectionsCache() {
    if (sagaCollectionsMemoryCache) return sagaCollectionsMemoryCache;
    try {
        const raw = localStorage.getItem(SAGA_COLLECTIONS_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        sagaCollectionsMemoryCache = (parsed && typeof parsed === 'object') ? parsed : {};
    } catch (_) {
        sagaCollectionsMemoryCache = {};
    }
    return sagaCollectionsMemoryCache;
}

function saveSagaCollectionsCache(cacheObj) {
    try {
        const entries = Object.entries(cacheObj || {})
            .sort((a, b) => (Number(b[1]?.fetchedAt) || 0) - (Number(a[1]?.fetchedAt) || 0))
            .slice(0, 220);
        const trimmed = Object.fromEntries(entries);
        sagaCollectionsMemoryCache = trimmed;
        localStorage.setItem(SAGA_COLLECTIONS_STORAGE_KEY, JSON.stringify(trimmed));
    } catch (_) {}
}

function getCachedSagaCollection(collectionId) {
    const id = Number(collectionId);
    if (!Number.isFinite(id) || id <= 0) return null;
    const cache = loadSagaCollectionsCache();
    const entry = cache[String(id)];
    if (!entry || typeof entry !== 'object') return null;
    return entry;
}

function setCachedSagaCollection(collectionData) {
    const id = Number(collectionData?.id);
    if (!Number.isFinite(id) || id <= 0) return;
    const cache = loadSagaCollectionsCache();
    cache[String(id)] = {
        id,
        name: String(collectionData.name || 'Saga').trim(),
        poster: collectionData.poster || null,
        backdrop: collectionData.backdrop || null,
        parts: Array.isArray(collectionData.parts) ? collectionData.parts : [],
        fetchedAt: Date.now(),
    };
    saveSagaCollectionsCache(cache);
}

function formatSagaRuntimeLabel(totalMinutes) {
    const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
    if (!mins) return '';
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h > 0 && m > 0) return `${h}h ${m}m`;
    if (h > 0) return `${h}h`;
    return `${m}m`;
}

function computeVintageTicketsProgress() {
    const todayIso = getLocalDateKey(new Date());
    const movies = AppState.movies || [];
    const moviesById = new Map();
    const groupsByCollectionId = new Map();

    for (const m of movies) {
        const id = Number(m.id_tmdb);
        if (Number.isFinite(id) && id > 0) moviesById.set(id, m);
        const colId = Number(m.coleccion?.id);
        if (!Number.isFinite(colId) || colId <= 0) continue;
        if (!groupsByCollectionId.has(colId)) {
            groupsByCollectionId.set(colId, {
                id: colId,
                meta: m.coleccion,
                libraryMovies: [],
            });
        }
        groupsByCollectionId.get(colId).libraryMovies.push(m);
    }

    const completedTickets = [];
    const inProgressTickets = [];
    const pendingCollectionFetchIds = [];

    for (const [colId, group] of groupsByCollectionId.entries()) {
        const cached = getCachedSagaCollection(colId);
        if (!cached || (Date.now() - (Number(cached.fetchedAt) || 0) > SAGA_COLLECTIONS_TTL_MS)) {
            if (canAttemptCollectibleKey(`col:${colId}`)) {
                pendingCollectionFetchIds.push(colId);
            }
        }
        if (!cached || !Array.isArray(cached.parts) || !cached.parts.length) continue;

        const allParts = cached.parts;
        const releasedParts = allParts.filter((part) => {
            const libMovie = moviesById.get(Number(part.id_tmdb));
            const isWatched = libMovie && normalizeStatus(libMovie.estado) === 'completed';
            if (isWatched) return true;
            if (!part.fecha_estreno) return false;
            return String(part.fecha_estreno).slice(0, 10) <= todayIso;
        });

        if (releasedParts.length < 2) continue;

        let watchedCount = 0;
        let totalRuntime = 0;
        let ratedSum = 0;
        let ratedCount = 0;
        let latestActivity = 0;
        const genresSet = new Set();

        const enrichedParts = releasedParts.map((part) => {
            const libMovie = moviesById.get(Number(part.id_tmdb)) || null;
            const st = libMovie ? normalizeStatus(libMovie.estado) : null;
            const isWatched = st === 'completed';
            if (libMovie) {
                if (isWatched) {
                    watchedCount += 1;
                    const rt = Number(libMovie.runtime);
                    if (Number.isFinite(rt) && rt > 0) totalRuntime += rt;
                    const actMs = Date.parse(libMovie.updatedAt || libMovie.lastModified || libMovie.fecha_estreno || 0);
                    if (Number.isFinite(actMs) && actMs > latestActivity) latestActivity = actMs;
                }
                const score = Number(libMovie.puntuacion);
                if (Number.isFinite(score) && score > 0) {
                    ratedSum += score;
                    ratedCount += 1;
                }
                if (Array.isArray(libMovie.generos)) {
                    for (const g of libMovie.generos) {
                        const clean = String(g || '').trim();
                        if (clean) genresSet.add(clean);
                    }
                }
            }
            return {
                ...part,
                inLibrary: Boolean(libMovie),
                estado: st,
                isWatched,
                puntuacion: libMovie ? (Number(libMovie.puntuacion) || 0) : 0,
            };
        });

        if (watchedCount === 0) continue;

        for (const lm of group.libraryMovies) {
            if (Array.isArray(lm.generos)) {
                for (const g of lm.generos) {
                    const clean = String(g || '').trim();
                    if (clean) genresSet.add(clean);
                }
            }
            const actMs = Date.parse(lm.updatedAt || lm.lastModified || lm.fecha_estreno || 0);
            if (Number.isFinite(actMs) && actMs > latestActivity) latestActivity = actMs;
        }
        const generos = [...genresSet].sort((a, b) => a.localeCompare(b, 'es'));

        const futureParts = allParts
            .filter(p => !releasedParts.some(rp => rp.id_tmdb === p.id_tmdb))
            .map(p => ({ ...p, inLibrary: moviesById.has(Number(p.id_tmdb)), estado: null, isWatched: false, isFuture: true }));

        const isCompleted = watchedCount >= releasedParts.length;
        const ticket = {
            id: colId,
            name: cached.name || group.meta?.name || 'Saga cinematográfica',
            poster: cached.poster || group.meta?.poster || null,
            backdrop: cached.backdrop || group.meta?.backdrop || null,
            serialCode: `SN-${String(colId).slice(-4).padStart(4, '0')}`,
            parts: enrichedParts,
            futureParts,
            watchedCount,
            totalReleased: releasedParts.length,
            remainingCount: Math.max(0, releasedParts.length - watchedCount),
            totalRuntimeLabel: formatSagaRuntimeLabel(totalRuntime),
            avgRatingLabel: ratedCount > 0 ? (ratedSum / ratedCount).toFixed(1) : '',
            isCompleted,
            generos,
            latestActivity: latestActivity || colId,
        };

        if (isCompleted) {
            completedTickets.push(ticket);
        } else {
            inProgressTickets.push(ticket);
        }
    }

    completedTickets.sort((a, b) => {
        if (b.latestActivity !== a.latestActivity) {
            return b.latestActivity - a.latestActivity;
        }
        return a.name.localeCompare(b.name, 'es');
    });
    inProgressTickets.sort((a, b) => {
        if (a.remainingCount !== b.remainingCount) return a.remainingCount - b.remainingCount;
        const aRatio = a.watchedCount / Math.max(1, a.totalReleased);
        const bRatio = b.watchedCount / Math.max(1, b.totalReleased);
        if (bRatio !== aRatio) return bRatio - aRatio;
        return a.name.localeCompare(b.name, 'es');
    });

    return {
        completedTickets,
        inProgressTickets,
        allTickets: [...completedTickets, ...inProgressTickets],
        completedSagasCount: completedTickets.length,
        inProgressCount: inProgressTickets.length,
        pendingCollectionFetchIds,
    };
}

function getPendingCollectibleHydrationTargets() {
    const moviesNeedingMeta = (AppState.movies || []).filter((m) => {
        if (normalizeStatus(m.estado) !== 'completed') return false;
        if (!canAttemptCollectibleKey(`movie:${m.id_tmdb}`)) return false;
        return m.coleccion === undefined;
    });

    const seenColIds = new Set();
    const collectionsNeedingDetails = [];
    for (const m of (AppState.movies || [])) {
        if (normalizeStatus(m.estado) !== 'completed') continue;
        const colId = Number(m.coleccion?.id);
        if (!Number.isFinite(colId) || colId <= 0 || seenColIds.has(colId)) continue;
        seenColIds.add(colId);
        if (!canAttemptCollectibleKey(`col:${colId}`)) continue;
        const cached = getCachedSagaCollection(colId);
        if (!cached || (Date.now() - (Number(cached.fetchedAt) || 0) > SAGA_COLLECTIONS_TTL_MS)) {
            collectionsNeedingDetails.push(colId);
        }
    }

    return { moviesNeedingMeta, collectionsNeedingDetails };
}

function hasAnyPendingCollectibleMeta() {
    const { moviesNeedingMeta, collectionsNeedingDetails } = getPendingCollectibleHydrationTargets();
    return moviesNeedingMeta.length > 0 || collectionsNeedingDetails.length > 0;
}

function scheduleCollectibleMetaHydration(delayMs = 250) {
    if (collectibleHydrationTimer) {
        clearTimeout(collectibleHydrationTimer);
    }
    collectibleHydrationTimer = setTimeout(() => {
        collectibleHydrationTimer = null;
        void ensureGamificationCollectibleMeta();
    }, delayMs);
}

async function ensureGamificationCollectibleMeta() {
    if (collectibleHydrationPromise) return collectibleHydrationPromise;
    if (typeof getMovieFilterMeta !== 'function' && typeof getCollectionDetails !== 'function') return false;

    const targets = getPendingCollectibleHydrationTargets();
    if (!targets.moviesNeedingMeta.length && !targets.collectionsNeedingDetails.length) {
        const g = getGamificationState();
        if (!g.counters.ticketsSeeded) {
            evaluateGamification({ skipCollectibleToasts: true });
        }
        return false;
    }

    collectibleHydrationPromise = (async () => {
        let libraryChanged = false;
        let cacheChanged = false;

        const movieBatch = targets.moviesNeedingMeta.slice(0, 24);
        if (movieBatch.length && typeof getMovieFilterMeta === 'function') {
            await mapPool(movieBatch, 5, async (movie) => {
                const key = `movie:${movie.id_tmdb}`;
                try {
                    const meta = await getMovieFilterMeta(movie.id_tmdb);
                    collectibleMetaAttemptCounts.set(key, 3);
                    if (Array.isArray(meta?.paises) && !Array.isArray(movie.paises)) {
                        movie.paises = [...meta.paises];
                        libraryChanged = true;
                    }
                    if (meta && 'coleccion' in meta && movie.coleccion === undefined) {
                        movie.coleccion = meta.coleccion ?? null;
                        libraryChanged = true;
                    }
                    if (Array.isArray(meta?.generos) && meta.generos.length && !movie.generos?.length) {
                        movie.generos = meta.generos;
                        libraryChanged = true;
                    }
                    if (Number(meta?.runtime) > 0 && !(Number(movie.runtime) > 0)) {
                        movie.runtime = Number(meta.runtime);
                        libraryChanged = true;
                    }
                } catch (err) {
                    const nextTries = err?.status === 404 ? 3 : ((collectibleMetaAttemptCounts.get(key) || 0) + 1);
                    collectibleMetaAttemptCounts.set(key, nextTries);
                    console.warn('[App] Meta saga película:', movie.titulo, err);
                }
            });
        }

        // Incluir las colecciones recién descubiertas en el lote de películas
        const refreshedTargets = getPendingCollectibleHydrationTargets();
        const colBatch = refreshedTargets.collectionsNeedingDetails.slice(0, 12);
        if (colBatch.length && typeof getCollectionDetails === 'function') {
            await mapPool(colBatch, 5, async (colId) => {
                const key = `col:${colId}`;
                try {
                    const col = await getCollectionDetails(colId);
                    collectibleMetaAttemptCounts.set(key, 3);
                    if (col && Number(col.id) > 0) {
                        setCachedSagaCollection(col);
                        cacheChanged = true;
                    }
                } catch (err) {
                    const nextTries = err?.status === 404 ? 3 : ((collectibleMetaAttemptCounts.get(key) || 0) + 1);
                    collectibleMetaAttemptCounts.set(key, nextTries);
                    console.warn('[App] Meta saga TMDB:', colId, err);
                }
            });
        }

        if (libraryChanged) {
            saveLocalData();
        }
        if (libraryChanged || cacheChanged) {
            const g = getGamificationState();
            const isInitialBackfill = !g.counters.ticketsSeeded;
            evaluateGamification({
                silent: isInitialBackfill,
                skipCollectibleToasts: isInitialBackfill,
            });
            if (AppState.currentTab === 'profile' && AppState.currentProfileTab === 'achievements' && isGamificationEnabled()) {
                renderProfileAchievements();
            }
            if (AppState.collectibleModalState?.kind === 'ticket') {
                openVintageTicketModal(AppState.collectibleModalState.id);
            }
        } else {
            const g = getGamificationState();
            if (!g.counters.ticketsSeeded && !hasAnyPendingCollectibleMeta()) {
                evaluateGamification({ silent: true, skipCollectibleToasts: true });
            }
            if (AppState.currentTab === 'profile' && AppState.currentProfileTab === 'achievements' && isGamificationEnabled()) {
                renderProfileAchievements();
            }
        }

        if (hasAnyPendingCollectibleMeta()) {
            const isViewingAchievements = AppState.currentTab === 'profile' && AppState.currentProfileTab === 'achievements';
            scheduleCollectibleMetaHydration(isViewingAchievements ? 250 : 900);
        }
        return libraryChanged || cacheChanged;
    })().finally(() => {
        collectibleHydrationPromise = null;
    });

    return collectibleHydrationPromise;
}

async function recheckVintageSagas() {
    collectibleMetaAttemptCounts.clear();
    const cache = loadSagaCollectionsCache();
    for (const entry of Object.values(cache)) {
        if (entry && typeof entry === 'object') {
            entry.fetchedAt = 0;
        }
    }
    saveSagaCollectionsCache(cache);

    let resetNullCount = 0;
    for (const m of (AppState.movies || [])) {
        if (normalizeStatus(m.estado) !== 'completed') continue;
        if (m.coleccion === null) {
            delete m.coleccion;
            resetNullCount += 1;
        }
    }
    if (resetNullCount > 0) {
        saveLocalData();
    }

    if (AppState.currentTab === 'profile' && AppState.currentProfileTab === 'achievements' && isGamificationEnabled()) {
        renderProfileAchievements();
    }
    await ensureGamificationCollectibleMeta();
    if (hasAnyPendingCollectibleMeta()) {
        showToast('Analizando sagas de tu videoteca…', 'info');
    } else {
        showToast('Sagas cinematográficas actualizadas', 'success');
    }
}

function computeGamificationMetrics() {
    const g = getGamificationState();
    const movies = AppState.movies || [];
    const shows = AppState.shows || [];
    const lists = AppState.lists || [];

    let watchedMovies = 0;
    let classicMoviesCount = 0;
    let goldenAgeMoviesCount = 0;
    let pre1960MoviesCount = 0;
    let shortMoviesCount = 0;
    let longMoviesCount = 0;
    let epicRuntimeMoviesCount = 0;
    let movieMinutesWatched = 0;
    let reviewsWritten = 0;
    let longReviewsCount = 0;
    let ratedItems = 0;
    let tenRatingsCount = 0;
    let brutalRatingsCount = 0;
    let highRatingsCount = 0;
    let lowRatingsCount = 0;
    let guiltyPleasureCount = 0;
    let contrarianCount = 0;
    let favoritesCount = 0;
    let pendingItemsCount = 0;
    const genreSet = new Set();
    const movieDecades = new Set();
    const genreCounts = {
        animation: 0,
        horror: 0,
        scifi: 0,
        comedy: 0,
        documentary: 0,
        action: 0,
        thriller: 0,
    };

    const tallyGenreHits = (rawGenres) => {
        const seen = new Set();
        for (const rawGenre of (Array.isArray(rawGenres) ? rawGenres : [])) {
            const norm = normalizeGamificationGenre(rawGenre);
            if (!norm) continue;
            genreSet.add(norm);
            if (seen.has(norm)) continue;
            seen.add(norm);
            if (norm.includes('animac') || norm.includes('animation')) genreCounts.animation += 1;
            if (norm.includes('terror') || norm.includes('horror')) genreCounts.horror += 1;
            if (norm.includes('ciencia ficc') || norm.includes('sci-fi') || norm.includes('science fiction')) genreCounts.scifi += 1;
            if (norm.includes('comedia') || norm.includes('comedy')) genreCounts.comedy += 1;
            if (norm.includes('documental') || norm.includes('documentary')) genreCounts.documentary += 1;
            if (norm.includes('acci') || norm.includes('action')) genreCounts.action += 1;
            if (norm.includes('suspens') || norm.includes('thriller') || norm.includes('misteri')) genreCounts.thriller += 1;
        }
    };

    const tallyRatingAndReview = (item) => {
        const rev = String(item.critica || '').trim();
        if (rev) {
            reviewsWritten += 1;
            if (rev.length >= 200) longReviewsCount += 1;
        }
        const score = Number(item.puntuacion);
        const tmdb = Number(item.vote_average);
        if (score > 0) {
            ratedItems += 1;
            if (score >= 10) tenRatingsCount += 1;
            if (score <= 2) brutalRatingsCount += 1;
            if (score >= 8) highRatingsCount += 1;
            if (score <= 5) lowRatingsCount += 1;
            if (tmdb > 0 && tmdb < 6.0 && score >= 8) guiltyPleasureCount += 1;
            if (tmdb >= 8.0 && score <= 4) contrarianCount += 1;
        }
        if (item.favorito) favoritesCount += 1;
    };

    for (const m of movies) {
        const st = normalizeStatus(m.estado);
        if (st === 'pending') pendingItemsCount += 1;
        const isDone = st === 'completed';
        const runtime = Number(m.runtime);
        if (isDone) {
            watchedMovies += 1;
            movieMinutesWatched += runtime > 0 ? runtime : 100;
            if (runtime > 0 && runtime <= 85) shortMoviesCount += 1;
            if (runtime >= 150) longMoviesCount += 1;
            if (runtime >= 180) epicRuntimeMoviesCount += 1;
            const year = Number(getItemYearString(m));
            if (Number.isFinite(year) && year > 1880) {
                if (year < 1990) classicMoviesCount += 1;
                if (year < 1970) goldenAgeMoviesCount += 1;
                if (year < 1960) pre1960MoviesCount += 1;
                movieDecades.add(Math.floor(year / 10) * 10);
            }
            tallyGenreHits(m.generos);
        }
        tallyRatingAndReview(m);
    }

    let watchedEpisodes = 0;
    let skippedEpisodesCount = 0;
    let completedShows = 0;
    let miniSeriesCompleted = 0;
    let longCompletedShows = 0;
    let epicCompletedShows = 0;
    let watchingShowsCount = 0;
    let standbyShowsCount = 0;
    let droppedShowsCount = 0;
    let seriesMinutesWatched = 0;
    let maxHistoricalBinge = g.counters.maxSameDayBinge || 0;
    let historicalNightOwls = g.counters.nightOwlCount || 0;
    let historicalMidnight = g.counters.midnightSnackCount || 0;
    let historicalEarly = g.counters.earlyBirdCount || 0;

    for (const s of shows) {
        const eps = Array.isArray(s.capitulos_vistos) ? s.capitulos_vistos : [];
        const skipped = Array.isArray(s.capitulos_saltados) ? s.capitulos_saltados : [];
        watchedEpisodes += eps.length;
        skippedEpisodesCount += skipped.length;
        seriesMinutesWatched += eps.length * getShowEpisodeRuntimeMinutes(s);
        const st = normalizeStatus(s.estado);
        if (st === 'pending') pendingItemsCount += 1;
        if (st === 'watching') watchingShowsCount += 1;
        if (st === 'standby') standbyShowsCount += 1;
        if (st === 'dropped') droppedShowsCount += 1;
        const isDone = st === 'completed';
        if (isDone) {
            completedShows += 1;
            const regularSeasonsList = Array.isArray(s.temporadas)
                ? s.temporadas.filter(t => !t.especial && Number(t.numero) > 0)
                : [];
            const regularSeasons = regularSeasonsList.length;
            const totalRegularEps = regularSeasonsList.reduce(
                (acc, t) => acc + (Number(t.episodio_count ?? t.episode_count) || 0),
                0,
            );
            if (regularSeasons === 1 && ((totalRegularEps > 0 && totalRegularEps <= 10) || (totalRegularEps === 0 && eps.length > 0 && eps.length <= 10))) {
                miniSeriesCompleted += 1;
            }
            if (regularSeasons >= 4) {
                longCompletedShows += 1;
            }
            if (regularSeasons >= 5) {
                epicCompletedShows += 1;
            }
        }
        if (isDone || eps.length > 0) {
            tallyGenreHits(s.generos);
        }
        tallyRatingAndReview(s);

        if (s.capitulos_vistos_fecha && typeof s.capitulos_vistos_fecha === 'object') {
            const perDay = new Map();
            let nightOwlInShow = 0;
            let midnightInShow = 0;
            let earlyInShow = 0;
            for (const iso of Object.values(s.capitulos_vistos_fecha)) {
                if (!iso) continue;
                const d = new Date(iso);
                if (Number.isNaN(d.getTime())) continue;
                const dayKey = getLocalDateKey(d);
                perDay.set(dayKey, (perDay.get(dayKey) || 0) + 1);
                const h = d.getHours();
                if (h >= 1 && h < 6) nightOwlInShow += 1;
                if (h >= 0 && h < 2) midnightInShow += 1;
                if (h >= 6 && h < 9) earlyInShow += 1;
            }
            historicalNightOwls = Math.max(historicalNightOwls, nightOwlInShow);
            historicalMidnight = Math.max(historicalMidnight, midnightInShow);
            historicalEarly = Math.max(historicalEarly, earlyInShow);
            for (const c of perDay.values()) {
                if (c > maxHistoricalBinge) maxHistoricalBinge = c;
            }
        }
    }

    let maxListSize = 0;
    for (const lst of lists) {
        const len = Array.isArray(lst?.itemIds) ? lst.itemIds.length : 0;
        if (len > maxListSize) maxListSize = len;
    }

    // Sincronizar también selectorCompletedKeys si un título ganador del Selector ya estaba completado
    const winSet = new Set(g.counters.selectorWins || []);
    const completedWinSet = new Set(g.counters.selectorCompletedKeys || []);
    for (const key of winSet) {
        const [tipo, idStr] = key.split(':');
        const item = getLibraryItem(tipo, Number(idStr));
        if (item && normalizeStatus(item.estado) === 'completed') {
            completedWinSet.add(key);
        }
    }

    return {
        watchedMovies,
        classicMoviesCount,
        goldenAgeMoviesCount,
        pre1960MoviesCount,
        shortMoviesCount,
        longMoviesCount,
        epicRuntimeMoviesCount,
        movieDecadesCount: movieDecades.size,
        movieHoursWatched: Math.floor(movieMinutesWatched / 60),
        totalHoursWatched: Math.floor((movieMinutesWatched + seriesMinutesWatched) / 60),
        genreCounts,
        watchedEpisodes,
        skippedEpisodesCount,
        completedShows,
        miniSeriesCompleted,
        longCompletedShows,
        epicCompletedShows,
        watchingShowsCount,
        standbyShowsCount,
        droppedShowsCount,
        reviewsWritten,
        longReviewsCount,
        ratedItems,
        tenRatingsCount,
        brutalRatingsCount,
        highRatingsCount,
        lowRatingsCount,
        guiltyPleasureCount,
        contrarianCount,
        favoritesCount,
        pendingItemsCount,
        customLists: lists.length,
        maxListSize,
        distinctWatchedGenres: genreSet.size,
        maxSameDayBinge: maxHistoricalBinge,
        nightOwlCount: historicalNightOwls,
        midnightSnackCount: historicalMidnight,
        earlyBirdCount: historicalEarly,
        selectorPoolSize: (AppState.selectorItems || []).length,
        selectorSpins: Math.max(0, Number(g.counters.selectorSpins) || 0),
        selectorCompletedCount: completedWinSet.size,
        twoExtremesAchieved: Boolean(g.counters.twoExtremesAchieved),
        completedSagasCount: computeVintageTicketsProgress().completedSagasCount,
    };
}

function getXpGapForLevel(level) {
    const l = Math.max(1, Number(level) || 1);
    return 160 + (l - 1) * 45 + Math.round(Math.pow(l - 1, 1.32) * 8);
}

function computeGamificationSummary(metrics = computeGamificationMetrics()) {
    const g = getGamificationState();
    const unlocked = g.unlockedAchievements || {};

    let achievementXp = 0;
    for (const ach of ACHIEVEMENTS_CATALOG) {
        if (unlocked[ach.id]) {
            achievementXp += ach.xp;
        }
    }

    const breakdown = {
        episodes: metrics.watchedEpisodes * 10,
        movies: metrics.watchedMovies * 20,
        completedShows: metrics.completedShows * 50,
        reviews: metrics.reviewsWritten * 10,
        ratings: metrics.ratedItems * 5,
        lists: metrics.customLists * 15,
        achievements: achievementXp,
    };

    const totalXp = Object.values(breakdown).reduce((sum, v) => sum + v, 0);

    let level = 1;
    let remaining = totalXp;
    let nextLevelXp = getXpGapForLevel(level);
    while (remaining >= nextLevelXp && level < 250) {
        remaining -= nextLevelXp;
        level += 1;
        nextLevelXp = getXpGapForLevel(level);
    }

    let rank = GAMIFICATION_RANKS[0];
    let nextRank = null;
    for (let i = 0; i < GAMIFICATION_RANKS.length; i += 1) {
        const candidate = GAMIFICATION_RANKS[i];
        if (level >= candidate.minLevel) {
            rank = candidate;
            nextRank = GAMIFICATION_RANKS[i + 1] || null;
        }
    }

    const pct = nextLevelXp > 0 ? Math.min(100, Math.round((remaining / nextLevelXp) * 100)) : 100;
    const animal = {
        id: rank.animalId,
        name: rank.animalName,
        icon: rank.animalIcon,
    };

    return {
        totalXp,
        level,
        rank: rank.title,
        rankMinLevel: rank.minLevel,
        nextRank,
        frameTier: rank.frame,
        animal,
        currentLevelXp: remaining,
        nextLevelXp,
        xpToNext: Math.max(0, nextLevelXp - remaining),
        pct,
        breakdown,
        metrics,
    };
}

const gamificationToastQueue = [];
let gamificationToastActive = false;
let gamificationToastHideTimer = null;
let gamificationToastGapTimer = null;

function clearGamificationToastQueue() {
    gamificationToastQueue.length = 0;
    gamificationToastActive = false;
    clearTimeout(gamificationToastHideTimer);
    clearTimeout(gamificationToastGapTimer);
    const toast = document.getElementById('gamif-toast');
    if (toast) {
        toast.classList.add('hidden');
        toast.classList.remove('is-visible', 'is-leaving', 'is-celebrate', 'is-levelup');
    }
}

function queueGamificationToast(payload) {
    if (!isGamificationEnabled()) return;
    gamificationToastQueue.push(payload);
    if (!gamificationToastActive) {
        drainGamificationToastQueue();
    }
}

function drainGamificationToastQueue() {
    if (!isGamificationEnabled() || !gamificationToastQueue.length) {
        gamificationToastActive = false;
        return;
    }
    gamificationToastActive = true;
    const item = gamificationToastQueue.shift();
    const toast = document.getElementById('gamif-toast');
    const iconEl = document.getElementById('gamif-toast-icon');
    const kickerEl = document.getElementById('gamif-toast-kicker');
    const titleEl = document.getElementById('gamif-toast-title');
    const subEl = document.getElementById('gamif-toast-sub');
    if (!toast || !iconEl || !kickerEl || !titleEl || !subEl) {
        gamificationToastActive = false;
        return;
    }

    iconEl.innerHTML = item.iconHtml || GAMIFICATION_BADGE_ICONS.trophy;
    kickerEl.textContent = item.kicker || 'Logro desbloqueado';
    titleEl.textContent = item.title || '';
    subEl.textContent = item.subtitle || '';

    toast.classList.remove('hidden', 'is-visible', 'is-leaving', 'is-celebrate', 'is-levelup');
    if (item.kind === 'level') toast.classList.add('is-levelup');
    if (areCelebrationEffectsEnabled()) toast.classList.add('is-celebrate');

    requestAnimationFrame(() => {
        toast.classList.add('is-visible');
    });

    clearTimeout(gamificationToastHideTimer);
    gamificationToastHideTimer = setTimeout(() => {
        toast.classList.add('is-leaving');
        setTimeout(() => {
            toast.classList.add('hidden');
            toast.classList.remove('is-visible', 'is-leaving', 'is-celebrate', 'is-levelup');
            gamificationToastGapTimer = setTimeout(() => {
                drainGamificationToastQueue();
            }, 260);
        }, 220);
    }, 3900);
}

function onGamificationToastClick() {
    clearTimeout(gamificationToastHideTimer);
    const toast = document.getElementById('gamif-toast');
    if (toast) {
        toast.classList.add('hidden');
        toast.classList.remove('is-visible', 'is-leaving', 'is-celebrate', 'is-levelup');
    }
    gamificationToastActive = false;
    if (gamificationToastQueue.length) {
        gamificationToastGapTimer = setTimeout(drainGamificationToastQueue, 200);
    }
    if (isGamificationEnabled()) {
        AppState.currentProfileTab = 'achievements';
        switchTab('profile');
    }
}

function getEffectiveGamificationTheme(summary = computeGamificationSummary()) {
    if (!isGamificationEnabled()) return 'default';
    const desired = getPreferences().gamificationTheme || 'default';
    const unlocked = getGamificationState().unlockedAchievements || {};
    const themeObj = GAMIFICATION_THEMES.find(t => t.id === desired);
    if (themeObj && themeObj.isUnlocked(summary, unlocked)) {
        return themeObj.id;
    }
    return 'default';
}

function getEffectivePosterStyle(summary = computeGamificationSummary()) {
    if (!isGamificationEnabled()) return 'default';
    const desired = getPreferences().posterStyle || 'default';
    const unlocked = getGamificationState().unlockedAchievements || {};
    const styleObj = GAMIFICATION_POSTER_STYLES.find(s => s.id === desired);
    if (styleObj && styleObj.isUnlocked(summary, unlocked)) {
        return styleObj.id;
    }
    return 'default';
}

function applyGamificationAppearance() {
    const summary = computeGamificationSummary();
    const themeId = getEffectiveGamificationTheme(summary);
    const posterStyleId = getEffectivePosterStyle(summary);
    const root = document.documentElement;

    if (themeId === 'default') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', themeId);

    if (posterStyleId === 'default') root.removeAttribute('data-poster-style');
    else root.setAttribute('data-poster-style', posterStyleId);

    root.removeAttribute('data-detail-style');

    const themeObj = GAMIFICATION_THEMES.find(t => t.id === themeId) || GAMIFICATION_THEMES[0];
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme && themeObj?.metaColor) {
        metaTheme.setAttribute('content', themeObj.metaColor);
    }
    applySelectorSkinClass();
}

function applySelectorSkinClass() {
    const pickerEl = document.getElementById('profile-picker-content');
    if (!pickerEl) return;
    pickerEl.removeAttribute('data-selector-skin');
    pickerEl.classList.toggle('is-celebrating', areCelebrationEffectsEnabled());
}

function evaluateGamification(options = {}) {
    const silent = Boolean(options.silent);
    const skipSave = Boolean(options.skipSave);
    const skipCollectibleToasts = Boolean(options.skipCollectibleToasts);
    const g = getGamificationState();
    const ticketsProgress = computeVintageTicketsProgress();
    const metrics = computeGamificationMetrics();
    const prevSummary = computeGamificationSummary(metrics);
    const prevUnlockedThemes = new Set(
        GAMIFICATION_THEMES.filter(t => t.isUnlocked(prevSummary, g.unlockedAchievements)).map(t => t.id),
    );
    const prevUnlockedPosters = new Set(
        GAMIFICATION_POSTER_STYLES.filter(p => p.isUnlocked(prevSummary, g.unlockedAchievements)).map(p => p.id),
    );
    const prevUnlockedWrapped = new Set(
        WRAPPED_STYLE_TIERS.filter(w => w.isUnlocked(prevSummary)).map(w => w.id),
    );

    const prevSagaSet = new Set(g.counters.completedSagas || []);
    const newlyCompletedSagas = [];
    let collectiblesChanged = false;

    for (const ticket of ticketsProgress.completedTickets) {
        if (!prevSagaSet.has(ticket.id)) {
            prevSagaSet.add(ticket.id);
            newlyCompletedSagas.push(ticket);
            collectiblesChanged = true;
        }
    }

    const wasSeeded = Boolean(g.counters.ticketsSeeded);
    if (collectiblesChanged) {
        g.counters.completedSagas = [...prevSagaSet].slice(0, 250);
    }
    if (!wasSeeded && !hasAnyPendingCollectibleMeta()) {
        g.counters.ticketsSeeded = true;
        collectiblesChanged = true;
    }

    const newlyUnlocked = [];
    const ts = nowIso();
    for (const ach of ACHIEVEMENTS_CATALOG) {
        if (g.unlockedAchievements[ach.id]) continue;
        const val = ach.value(metrics);
        if (val >= ach.target) {
            g.unlockedAchievements[ach.id] = ts;
            newlyUnlocked.push(ach);
        }
    }

    const nextSummary = computeGamificationSummary(metrics);
    const prevLevel = Math.max(1, Number(g.lastKnownLevel) || 1);
    const leveledUp = nextSummary.level > prevLevel;

    if (newlyUnlocked.length > 0 || collectiblesChanged || nextSummary.level !== g.lastKnownLevel) {
        g.lastKnownLevel = nextSummary.level;
        g.updatedAt = ts;
        if (!skipSave) {
            saveLocalData();
        }
    }

    if (!silent && !skipCollectibleToasts && hasAnyPendingCollectibleMeta()) {
        scheduleCollectibleMetaHydration(200);
    }

    if (!silent && isGamificationEnabled()) {
        if (wasSeeded && !skipCollectibleToasts) {
            for (const ticket of newlyCompletedSagas.slice(0, 2)) {
                queueGamificationToast({
                    kind: 'achievement',
                    iconHtml: GAMIFICATION_BADGE_ICONS.ticket,
                    kicker: 'Colección completada',
                    title: ticket.name,
                    subtitle: `Colección completada (${ticket.watchedCount}/${ticket.totalReleased})`,
                });
            }
        }

        for (const ach of newlyUnlocked) {
            queueGamificationToast({
                kind: 'achievement',
                iconHtml: GAMIFICATION_BADGE_ICONS[ach.icon] || GAMIFICATION_BADGE_ICONS.trophy,
                kicker: `Logro desbloqueado · +${ach.xp} XP`,
                title: ach.title,
                subtitle: ach.desc,
            });
        }

        if (leveledUp) {
            const newTheme = GAMIFICATION_THEMES.find(
                t => !prevUnlockedThemes.has(t.id) && t.isUnlocked(nextSummary, g.unlockedAchievements),
            );
            const newPoster = GAMIFICATION_POSTER_STYLES.find(
                p => !prevUnlockedPosters.has(p.id) && p.isUnlocked(nextSummary, g.unlockedAchievements),
            );
            const newWrapped = WRAPPED_STYLE_TIERS.find(
                w => !prevUnlockedWrapped.has(w.id) && w.isUnlocked(nextSummary),
            );
            const animalChanged = nextSummary.animal?.id !== prevSummary.animal?.id;
            const rewardNote = animalChanged
                ? `Nuevo rango y bestia: ${nextSummary.animal.name}`
                : (newTheme
                    ? `Nuevo tema: ${newTheme.label}`
                    : (newPoster
                        ? `Nuevo acabado de pósters: ${newPoster.label}`
                        : (newWrapped
                            ? `Nuevo estilo Wrapped: ${newWrapped.label}`
                            : nextSummary.rank)));

            queueGamificationToast({
                kind: 'level',
                iconHtml: nextSummary.animal?.icon || GAMIFICATION_BADGE_ICONS.star,
                kicker: `Nivel ${nextSummary.level} · ${nextSummary.animal?.name || ''}`,
                title: nextSummary.rank,
                subtitle: rewardNote,
            });
        }
    }

    if (AppState.currentTab === 'profile' && AppState.currentProfileTab === 'achievements' && isGamificationEnabled()) {
        renderProfileAchievements();
    }
    return nextSummary;
}

function selectGamificationTheme(themeId) {
    if (!isGamificationEnabled()) return;
    const summary = computeGamificationSummary();
    const unlocked = getGamificationState().unlockedAchievements || {};
    const themeObj = GAMIFICATION_THEMES.find(t => t.id === themeId);
    if (!themeObj) return;
    if (!themeObj.isUnlocked(summary, unlocked)) {
        showToast(`Se desbloquea con: ${themeObj.unlockLabel}`, 'info');
        return;
    }
    updatePreference('gamificationTheme', themeObj.id);
    showToast(`Tema aplicado: ${themeObj.label}`, 'success');
}

function selectPosterStyle(styleId) {
    if (!isGamificationEnabled()) return;
    const summary = computeGamificationSummary();
    const unlocked = getGamificationState().unlockedAchievements || {};
    const styleObj = GAMIFICATION_POSTER_STYLES.find(s => s.id === styleId);
    if (!styleObj) return;
    if (!styleObj.isUnlocked(summary, unlocked)) {
        showToast(`Se desbloquea con: ${styleObj.unlockLabel}`, 'info');
        return;
    }
    updatePreference('posterStyle', styleObj.id);
    showToast(`Acabado de pósters: ${styleObj.label}`, 'success');
}

function setAchievementsFilter(filter) {
    const valid = filter === 'unlocked' || filter === 'locked' ? filter : 'all';
    AppState.achievementsFilter = valid;
    AppState.achievementsExpanded = false;
    renderProfileAchievements();
}

function setAchievementsCategory(category) {
    const valid = ['all', 'movies', 'tv', 'critic', 'habits'].includes(category) ? category : 'all';
    AppState.achievementsCategory = valid;
    AppState.achievementsExpanded = false;
    renderProfileAchievements();
}

function toggleAchievementsExpanded() {
    AppState.achievementsExpanded = !Boolean(AppState.achievementsExpanded);
    renderProfileAchievements();
}

function toggleRewardsExpanded() {
    AppState.rewardsExpanded = !Boolean(AppState.rewardsExpanded);
    if (AppState.currentTab === 'profile' && AppState.currentProfileTab === 'achievements') {
        renderProfileAchievements();
    }
    if (AppState.currentTab === 'profile' && AppState.currentProfileTab === 'settings') {
        renderSettings();
    }
}

function toggleTicketsExpanded() {
    AppState.ticketsExpanded = !Boolean(AppState.ticketsExpanded);
    renderProfileAchievements();
}

function toggleWrappedExpanded() {
    AppState.wrappedExpanded = !Boolean(AppState.wrappedExpanded);
    renderProfileAchievements();
}

function openWrappedSectionFromStats() {
    openWrappedGenerator({ focus: 'overview' });
}

// ── ESTUDIOS Y NIVELES DE PERSONALIZACIÓN WRAPPED ──
const WRAPPED_STYLE_TIERS = [
    {
        id: 'simple',
        label: 'Esencial',
        kicker: 'Diseño simple',
        desc: 'Fondo oscuro limpio, tipografía clara y cifras directas.',
        minLevel: 1,
        unlockLabel: 'Incluido',
        supportsBanner: false,
        swatch: { bg1: '#111216', bg2: '#0c0d10', accent: '#e4e4e7', accent2: '#71717a' },
        isUnlocked: () => true,
    },
    {
        id: 'editorial',
        label: 'Editorial',
        kicker: 'Doble tono',
        desc: 'Cabecera enmarcada, acento de color y bloques simétricos.',
        minLevel: 15,
        unlockLabel: 'Nivel 15',
        supportsBanner: false,
        swatch: { bg1: '#161b26', bg2: '#0b0e14', accent: '#38bdf8', accent2: '#94a3b8' },
        isUnlocked: summary => summary.level >= 15,
    },
    {
        id: 'kinetic',
        label: 'Cinético',
        kicker: 'Estilo festival',
        desc: 'Curvas dinámicas, focos radiales y trama de puntos.',
        minLevel: 30,
        unlockLabel: 'Nivel 30',
        supportsBanner: false,
        swatch: { bg1: '#1a0814', bg2: '#310f28', accent: '#fb7185', accent2: '#c084fc' },
        isUnlocked: summary => summary.level >= 30,
    },
    {
        id: 'prisma',
        label: 'Prisma',
        kicker: 'Cristal aurora',
        desc: 'Degradado multicapa brillante con paneles translúcidos.',
        minLevel: 50,
        unlockLabel: 'Nivel 50',
        supportsBanner: false,
        swatch: { bg1: '#051a16', bg2: '#131036', accent: '#34d399', accent2: '#38bdf8' },
        isUnlocked: summary => summary.level >= 50,
    },
    {
        id: 'banner',
        label: 'Cine Banner',
        kicker: 'Fondo personalizado',
        desc: 'Coloca el banner oficial de tu serie o película favorita.',
        minLevel: 70,
        unlockLabel: 'Nivel 70',
        supportsBanner: true,
        swatch: { bg1: '#1c1008', bg2: '#2c150c', accent: '#fbbf24', accent2: '#fb7185' },
        isUnlocked: summary => summary.level >= 70,
    },
    {
        id: 'legend_banner',
        label: 'Edición Leyenda',
        kicker: 'Banner + Oro',
        desc: 'Banner cinematográfico con doble marco oro y platino.',
        minLevel: 100,
        unlockLabel: 'Nivel 100',
        supportsBanner: true,
        swatch: { bg1: '#120b1d', bg2: '#241738', accent: '#f5c478', accent2: '#bae6fd' },
        isUnlocked: summary => summary.level >= 100,
    },
];

const WRAPPED_FOCUS_OPTIONS = [
    { id: 'overview', label: 'Resumen', title: 'Tu Resumen en Pantalla', kicker: 'Resumen general' },
    { id: 'series', label: 'Series', title: 'Modo Maratón', kicker: 'Universo series' },
    { id: 'cinema', label: 'Cine', title: 'Gran Pantalla', kicker: 'Tu filmoteca' },
    { id: 'genres', label: 'Géneros', title: 'ADN Cinéfilo', kicker: 'Géneros y épocas' },
    { id: 'critic', label: 'Crítica', title: 'Paladar de Crítico', kicker: 'Criterio y gustos' },
    { id: 'legend', label: 'Trayectoria', title: 'Edición Leyenda', kicker: 'Progreso y logros' },
];

const WRAPPED_PALETTES = [
    { id: 'graphite', label: 'Grafito', minLevel: 1, bg1: '#121318', bg2: '#090a0d', accent: '#f4f4f5', accent2: '#a1a1aa' },
    { id: 'lime', label: 'Lima', minLevel: 1, bg1: '#0b140d', bg2: '#152a16', accent: '#bef264', accent2: '#22c55e' },
    { id: 'crimson', label: 'Carmesí', minLevel: 15, bg1: '#1a0814', bg2: '#310f28', accent: '#fb7185', accent2: '#c084fc' },
    { id: 'electric', label: 'Eléctrico', minLevel: 15, bg1: '#061120', bg2: '#0b2540', accent: '#38bdf8', accent2: '#2dd4bf' },
    { id: 'emerald', label: 'Esmeralda', minLevel: 30, bg1: '#051510', bg2: '#0a2920', accent: '#34d399', accent2: '#a3e635' },
    { id: 'imperial', label: 'Oro Real', minLevel: 50, bg1: '#0e0918', bg2: '#221536', accent: '#f5c478', accent2: '#bae6fd' },
];

let activeWrappedModalState = null;
const wrappedImageCache = new Map();
const wrappedBannerCandidatesMap = new Map();
let wrappedBannerSearchTimer = null;
let wrappedRenderSeq = 0;

function extractTmdbImagePath(url) {
    const raw = String(url || '').trim();
    if (!raw) return '';
    const match = raw.match(/https?:\/\/image\.tmdb\.org\/t\/p\/(?:w\d+|original)(\/[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp))/i);
    if (match) return match[1];
    if (/^\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/i.test(raw)) return raw;
    return '';
}

function getWrappedBannerProxyUrl(rawUrl, size = 'w1280') {
    const tmdbPath = extractTmdbImagePath(rawUrl);
    if (tmdbPath) {
        return `/api/tmdb-image?path=${encodeURIComponent(tmdbPath)}&size=${encodeURIComponent(size)}`;
    }
    return safeUrl(rawUrl);
}

function loadWrappedBannerImage(bannerObj) {
    const rawUrl = bannerObj?.backdrop || bannerObj?.portada || '';
    if (!rawUrl) return Promise.resolve(null);
    const preferredSize = bannerObj?.backdrop ? 'w1280' : 'w780';
    const proxyUrl = getWrappedBannerProxyUrl(rawUrl, preferredSize);
    if (!proxyUrl) return Promise.resolve(null);

    if (wrappedImageCache.has(proxyUrl)) {
        return wrappedImageCache.get(proxyUrl);
    }

    const loadSingle = (src, useCors) => new Promise((resolve) => {
        const img = new Image();
        if (useCors) img.crossOrigin = 'anonymous';
        const timer = setTimeout(() => resolve(null), 9000);
        img.onload = () => {
            clearTimeout(timer);
            resolve(img.naturalWidth > 0 ? img : null);
        };
        img.onerror = () => {
            clearTimeout(timer);
            resolve(null);
        };
        img.src = src;
    });

    const promise = (async () => {
        const proxied = await loadSingle(proxyUrl, false);
        if (proxied) return proxied;
        const directUrl = safeUrl(rawUrl);
        if (directUrl && directUrl !== proxyUrl) {
            return loadSingle(directUrl, true);
        }
        return null;
    })();

    wrappedImageCache.set(proxyUrl, promise);
    return promise;
}

function drawCoverImage(ctx, img, dx, dy, dw, dh) {
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    if (!iw || !ih) return;
    const targetRatio = dw / dh;
    const imgRatio = iw / ih;
    let sx = 0;
    let sy = 0;
    let sw = iw;
    let sh = ih;
    if (imgRatio > targetRatio) {
        sw = ih * targetRatio;
        sx = (iw - sw) / 2;
    } else {
        sh = iw / targetRatio;
        sy = (ih - sh) * 0.35;
    }
    ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function getWrappedLibraryBannerCandidates(query = '') {
    const q = normalizeSearchText(query);
    const combined = [
        ...(AppState.shows || []).map(item => ({ ...item, tipo: 'tv' })),
        ...(AppState.movies || []).map(item => ({ ...item, tipo: 'movie' })),
    ];

    const list = [];
    for (const item of combined) {
        const img = item.backdrop || item.portada;
        if (!img) continue;
        const title = String(item.titulo || item.nombre || '').trim();
        if (!title) continue;
        if (q && !normalizeSearchText(title).includes(q)) continue;
        const st = normalizeStatus(item.estado);
        const score = (item.favorito ? 100 : 0)
            + (item.backdrop ? 40 : 0)
            + (Number(item.puntuacion) || 0) * 3
            + (st === 'completed' || st === 'watching' ? 15 : 0);
        const key = `${item.tipo}:${item.id_tmdb}`;
        const entry = {
            key,
            id_tmdb: Number(item.id_tmdb),
            tipo: item.tipo,
            title,
            backdrop: item.backdrop || null,
            portada: item.portada || null,
            thumb: getWrappedBannerProxyUrl(item.backdrop || item.portada, 'w500') || safeUrl(item.backdrop || item.portada),
            score,
            source: 'library',
        };
        wrappedBannerCandidatesMap.set(key, entry);
        list.push(entry);
    }

    list.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, 'es'));
    return list;
}

function isIsoDateInYear(iso, targetYear) {
    if (!iso) return false;
    const d = new Date(iso);
    return !Number.isNaN(d.getTime()) && d.getFullYear() === targetYear;
}

function computeWrappedStatsData(period = 'year') {
    const normalizedPeriod = period === 'all' ? 'all' : 'year';
    const isYearMode = normalizedPeriod === 'year';
    const metrics = computeGamificationMetrics();
    const summary = computeGamificationSummary(metrics);
    const unlockedMap = getGamificationState().unlockedAchievements || {};
    const unlockedBadges = ACHIEVEMENTS_CATALOG.filter(a => Boolean(unlockedMap[a.id])).length;
    const totalBadges = ACHIEVEMENTS_CATALOG.length;
    const now = new Date();
    const curYear = now.getFullYear();

    let seriesMinutes = 0;
    let watchedEpisodes = 0;
    let epsThisYear = 0;
    let completedShows = 0;
    let activeShowsCount = 0;
    let maxSameDayBingeThisYear = 0;
    const bingeDayCounts = new Map();

    let watchedMovies = 0;
    const watchedMovieIdsInPeriod = new Set();
    let movieMinutes = 0;
    let movieRuntimeSum = 0;
    let movieRuntimeCount = 0;

    let scoreSum = 0;
    let scoreCount = 0;
    let ratedItems = 0;
    let tenRatingsCount = 0;
    let reviewsWritten = 0;
    let favoritesCount = 0;

    const genreCounts = new Map();
    const decadeCounts = new Map();

    const addGenres = (rawList) => {
        for (const g of (Array.isArray(rawList) ? rawList : [])) {
            const name = String(g?.name || g || '').trim();
            if (!name) continue;
            genreCounts.set(name, (genreCounts.get(name) || 0) + 1);
        }
    };

    const tallyCriticStats = (item) => {
        const sc = Number(item.puntuacion);
        if (Number.isFinite(sc) && sc > 0) {
            scoreSum += sc;
            scoreCount += 1;
            ratedItems += 1;
            if (sc >= 10) tenRatingsCount += 1;
        }
        if (String(item.critica || '').trim()) {
            reviewsWritten += 1;
        }
        if (item.favorito) {
            favoritesCount += 1;
        }
    };

    for (const s of (AppState.shows || [])) {
        const eps = Array.isArray(s.capitulos_vistos) ? s.capitulos_vistos : [];
        const datesMap = (s.capitulos_vistos_fecha && typeof s.capitulos_vistos_fecha === 'object')
            ? s.capitulos_vistos_fecha
            : {};
        const datedKeys = Object.keys(datesMap);
        const hasEpisodeDates = datedKeys.length > 0;
        const runtime = getShowEpisodeRuntimeMinutes(s);
        const isShowCompleted = normalizeStatus(s.estado) === 'completed';

        let epsInCurYearForShow = 0;
        let latestEpMs = 0;

        if (hasEpisodeDates) {
            for (const epId of eps) {
                const iso = datesMap[epId];
                if (!iso) continue;
                const d = new Date(iso);
                const ms = d.getTime();
                if (Number.isNaN(ms)) continue;
                if (ms > latestEpMs) latestEpMs = ms;
                if (d.getFullYear() === curYear) {
                    epsInCurYearForShow += 1;
                    epsThisYear += 1;
                    const dayKey = getLocalDateKey(d);
                    if (dayKey) {
                        const nextCount = (bingeDayCounts.get(dayKey) || 0) + 1;
                        bingeDayCounts.set(dayKey, nextCount);
                        if (nextCount > maxSameDayBingeThisYear) {
                            maxSameDayBingeThisYear = nextCount;
                        }
                    }
                }
            }
        } else if (eps.length > 0 && isIsoDateInYear(s.updatedAt, curYear)) {
            epsInCurYearForShow = eps.length;
            epsThisYear += eps.length;
        }

        const epsCount = isYearMode ? epsInCurYearForShow : eps.length;
        watchedEpisodes += epsCount;
        seriesMinutes += epsCount * runtime;

        const completedInCurYear = isShowCompleted && (
            hasEpisodeDates
                ? (latestEpMs > 0 ? new Date(latestEpMs).getFullYear() === curYear : isIsoDateInYear(s.updatedAt, curYear))
                : isIsoDateInYear(s.updatedAt, curYear)
        );
        const showCompletedInPeriod = isYearMode ? completedInCurYear : isShowCompleted;
        if (showCompletedInPeriod) completedShows += 1;

        const showActiveInPeriod = !isYearMode
            ? (isShowCompleted || eps.length > 0)
            : (epsInCurYearForShow > 0 || completedInCurYear);

        if (showActiveInPeriod) {
            activeShowsCount += 1;
            addGenres(s.generos);
        }

        if (!isYearMode || showActiveInPeriod || isIsoDateInYear(s.updatedAt, curYear)) {
            tallyCriticStats(s);
        }
    }

    for (const m of (AppState.movies || [])) {
        const isCompleted = normalizeStatus(m.estado) === 'completed';
        const watchIso = m.fecha_visto || m.updatedAt;
        const watchedInPeriod = isCompleted && (!isYearMode || isIsoDateInYear(watchIso, curYear));

        if (watchedInPeriod) {
            watchedMovies += 1;
            if (Number(m.id_tmdb) > 0) watchedMovieIdsInPeriod.add(Number(m.id_tmdb));
            const rt = Number(m.runtime);
            movieMinutes += rt > 0 ? rt : 100;
            if (rt > 0) {
                movieRuntimeSum += rt;
                movieRuntimeCount += 1;
            }
            addGenres(m.generos);
            const yNum = Number(getItemYearString(m));
            if (Number.isFinite(yNum) && yNum >= 1900) {
                const dec = Math.floor(yNum / 10) * 10;
                decadeCounts.set(dec, (decadeCounts.get(dec) || 0) + 1);
            }
        }

        if (!isYearMode || watchedInPeriod || isIsoDateInYear(m.updatedAt, curYear)) {
            tallyCriticStats(m);
        }
    }

    let completedSagasCount = metrics.completedSagasCount;
    if (isYearMode) {
        const { completedTickets } = computeVintageTicketsProgress();
        completedSagasCount = (completedTickets || []).filter(ticket =>
            (ticket.parts || []).some(part => watchedMovieIdsInPeriod.has(Number(part.id_tmdb))),
        ).length;
    }

    const totalMinutes = seriesMinutes + movieMinutes;
    const totalHours = Math.floor(totalMinutes / 60);
    const movieHours = Math.floor(movieMinutes / 60);
    const seriesHours = Math.floor(seriesMinutes / 60);
    const avgMovieRuntime = movieRuntimeCount > 0
        ? Math.round(movieRuntimeSum / movieRuntimeCount)
        : (watchedMovies > 0 ? Math.round(movieMinutes / watchedMovies) : 0);

    const topGenres = [...genreCounts.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'))
        .slice(0, 4);
    const topGenreName = topGenres[0]?.[0] || '';
    const topDecadeEntry = [...decadeCounts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
    const topDecadeLabel = topDecadeEntry ? `${topDecadeEntry[0]}s` : '';
    const avgRatingLabel = scoreCount > 0 ? (scoreSum / scoreCount).toFixed(1) : '';
    const maxSameDayBinge = isYearMode ? maxSameDayBingeThisYear : metrics.maxSameDayBinge;

    return {
        year: curYear,
        period: normalizedPeriod,
        totalHours,
        totalDays: Math.max(0, Math.round(totalHours / 24)),
        totalDurationLabel: formatWatchDuration(totalMinutes),
        movieHours,
        seriesHours,
        watchedMovies,
        watchedEpisodes,
        completedShows,
        activeShowsCount,
        epsThisYear,
        maxSameDayBinge,
        avgMovieRuntime,
        completedSagasCount,
        topGenres,
        topGenreName,
        topDecadeLabel,
        distinctGenres: isYearMode ? genreCounts.size : metrics.distinctWatchedGenres,
        avgRatingLabel,
        ratedItems,
        reviewsWritten,
        favoritesCount,
        tenRatingsCount,
        level: summary.level,
        rank: summary.rank,
        animalName: summary.animal?.name || '',
        totalXp: summary.totalXp,
        unlockedBadges,
        totalBadges,
    };
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
}

function fitCanvasFontSize(ctx, text, maxWidth, startSize, minSize, weight = '800', family = '"Plus Jakarta Sans", system-ui, sans-serif') {
    let size = startSize;
    while (size > minSize) {
        ctx.font = `${weight} ${size}px ${family}`;
        if (ctx.measureText(text).width <= maxWidth) return size;
        size -= 4;
    }
    return minSize;
}

function buildWrappedContentPayload(focusId, data) {
    const focus = WRAPPED_FOCUS_OPTIONS.find(f => f.id === focusId) || WRAPPED_FOCUS_OPTIONS[0];
    const isYear = data.period !== 'all';
    const scopeTag = isYear ? `en ${data.year}` : 'en total';
    let heroText = '';
    let heroLabel = '';
    let rows = [];
    let genreBars = null;

    if (focus.id === 'overview') {
        heroText = `${data.totalHours.toLocaleString('es-ES')} h`;
        heroLabel = isYear
            ? `En pantalla en ${data.year} (${data.totalDays} días completos)`
            : `En pantalla (${data.totalDays} días completos viendo cine y series)`;
        rows = [
            { label: 'Películas vistas', val: `${data.watchedMovies.toLocaleString('es-ES')}` },
            { label: 'Episodios vistos', val: `${data.watchedEpisodes.toLocaleString('es-ES')}` },
            { label: 'Series completadas', val: `${data.completedShows.toLocaleString('es-ES')}` },
            { label: 'Experiencia acumulada', val: `${data.totalXp.toLocaleString('es-ES')} XP` },
        ];
    } else if (focus.id === 'genres') {
        heroText = data.topGenreName || 'Sin datos';
        heroLabel = `Tu género #1 ${scopeTag} · ${data.distinctGenres} géneros explorados`;
        genreBars = data.topGenres;
        rows = [
            { label: 'Década favorita', val: data.topDecadeLabel || 'Variada' },
            { label: 'Colecciones completadas', val: `${data.completedSagasCount}` },
        ];
    } else if (focus.id === 'series') {
        heroText = `${data.watchedEpisodes.toLocaleString('es-ES')}`;
        heroLabel = `Episodios vistos ${scopeTag} · ${data.seriesHours.toLocaleString('es-ES')} horas en series`;
        rows = [
            { label: 'Series completadas al 100%', val: `${data.completedShows}` },
            isYear
                ? { label: `Series vistas en ${data.year}`, val: `${data.activeShowsCount}` }
                : { label: `Episodios vistos en ${data.year}`, val: `${data.epsThisYear.toLocaleString('es-ES')}` },
            { label: 'Récord en un solo día', val: `${data.maxSameDayBinge} ep.` },
            { label: 'Tiempo dedicado', val: `${data.seriesHours.toLocaleString('es-ES')} h` },
        ];
    } else if (focus.id === 'cinema') {
        heroText = `${data.watchedMovies.toLocaleString('es-ES')}`;
        heroLabel = `Películas vistas ${scopeTag} · ${data.movieHours.toLocaleString('es-ES')} horas de cine`;
        rows = [
            { label: 'Duración media', val: data.avgMovieRuntime > 0 ? `${data.avgMovieRuntime} min` : '—' },
            { label: 'Colecciones completadas', val: `${data.completedSagasCount}` },
            { label: 'Década predilecta', val: data.topDecadeLabel || '—' },
            { label: 'Horas de proyección', val: `${data.movieHours.toLocaleString('es-ES')} h` },
        ];
    } else if (focus.id === 'critic') {
        heroText = data.avgRatingLabel ? `${data.avgRatingLabel} ★` : '—';
        heroLabel = isYear
            ? `Tu nota media en ${data.year} entre películas y series`
            : 'Tu nota media global entre películas y series';
        rows = [
            { label: 'Títulos puntuados', val: `${data.ratedItems}` },
            { label: 'Obras maestras (10★)', val: `${data.tenRatingsCount}` },
            { label: 'Reseñas y notas escritas', val: `${data.reviewsWritten}` },
            { label: 'Favoritos guardados', val: `${data.favoritesCount}` },
        ];
    } else {
        heroText = `Nivel ${data.level}`;
        heroLabel = `${data.rank} · ${data.animalName}`;
        rows = [
            { label: isYear ? `Horas en pantalla (${data.year})` : 'Horas totales en pantalla', val: `${data.totalHours.toLocaleString('es-ES')} h` },
            { label: 'Insignias desbloqueadas', val: `${data.unlockedBadges}/${data.totalBadges}` },
            { label: isYear ? `Películas + Series (${data.year})` : 'Películas + Series cerradas', val: `${data.watchedMovies + data.completedShows}` },
            { label: 'Puntos de experiencia', val: `${data.totalXp.toLocaleString('es-ES')} XP` },
        ];
    }

    return { focus, heroText, heroLabel, rows, genreBars };
}

async function renderWrappedCardCanvas(options, data) {
    const W = 1080;
    const H = 1440;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    const styleTier = WRAPPED_STYLE_TIERS.find(s => s.id === options.styleId) || WRAPPED_STYLE_TIERS[0];
    const palette = WRAPPED_PALETTES.find(p => p.id === options.paletteId) || WRAPPED_PALETTES[0];
    const { focus, heroText, heroLabel, rows, genreBars } = buildWrappedContentPayload(options.focusId, data);
    const fontSans = '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    const fontMono = '"JetBrains Mono", ui-monospace, monospace';

    const styleId = styleTier.id;
    const isSimple = styleId === 'simple';
    const isEditorial = styleId === 'editorial';
    const isKinetic = styleId === 'kinetic';
    const isPrisma = styleId === 'prisma';
    const isBannerStyle = styleTier.supportsBanner;
    const isLegendBanner = styleId === 'legend_banner';

    let bannerImg = null;
    if (isBannerStyle && options.banner) {
        bannerImg = await loadWrappedBannerImage(options.banner);
    }

    // ── 1. BACKGROUND LAYER (evoluciona drásticamente del nivel 1 al 100) ──
    if (isSimple) {
        ctx.fillStyle = palette.id === 'lime' ? '#0b120c' : '#111216';
        ctx.fillRect(0, 0, W, H);
    } else if (isEditorial) {
        const g = ctx.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, palette.bg1);
        g.addColorStop(1, '#09090c');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
    } else {
        const g = ctx.createLinearGradient(0, 0, W, H);
        g.addColorStop(0, palette.bg1);
        g.addColorStop(0.55, palette.bg2);
        g.addColorStop(1, '#070709');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
    }

    // Visual effects by tier
    if (isKinetic || isPrisma) {
        ctx.save();
        const orb1 = ctx.createRadialGradient(W * 0.85, H * 0.16, 40, W * 0.85, H * 0.16, 560);
        orb1.addColorStop(0, palette.accent);
        orb1.addColorStop(1, 'transparent');
        ctx.globalAlpha = isPrisma ? 0.34 : 0.26;
        ctx.fillStyle = orb1;
        ctx.fillRect(0, 0, W, H);

        const orb2 = ctx.createRadialGradient(W * 0.14, H * 0.78, 30, W * 0.14, H * 0.78, 540);
        orb2.addColorStop(0, palette.accent2);
        orb2.addColorStop(1, 'transparent');
        ctx.globalAlpha = isPrisma ? 0.3 : 0.22;
        ctx.fillStyle = orb2;
        ctx.fillRect(0, 0, W, H);

        // Sweeping Bezier curves
        ctx.globalAlpha = isPrisma ? 0.2 : 0.16;
        ctx.strokeStyle = palette.accent;
        ctx.lineWidth = isPrisma ? 54 : 44;
        ctx.beginPath();
        ctx.moveTo(-80, H * 0.34);
        ctx.bezierCurveTo(W * 0.32, H * 0.14, W * 0.65, H * 0.56, W + 80, H * 0.32);
        ctx.stroke();

        ctx.globalAlpha = isPrisma ? 0.16 : 0.12;
        ctx.strokeStyle = palette.accent2;
        ctx.lineWidth = 28;
        ctx.beginPath();
        ctx.moveTo(-80, H * 0.72);
        ctx.bezierCurveTo(W * 0.38, H * 0.88, W * 0.62, H * 0.58, W + 80, H * 0.76);
        ctx.stroke();
        ctx.restore();

        // Dot matrix
        ctx.save();
        ctx.fillStyle = palette.accent;
        ctx.globalAlpha = 0.16;
        for (let gx = 740; gx <= 990; gx += 30) {
            for (let gy = 86; gy <= 236; gy += 30) {
                ctx.beginPath();
                ctx.arc(gx, gy, 3, 0, Math.PI * 2);
                ctx.fill();
            }
        }
        ctx.restore();
    }

    if (isPrisma) {
        // Angled translucent aurora shards
        ctx.save();
        ctx.translate(W * 0.5, H * 0.42);
        ctx.rotate(-0.28);
        const prismGrad = ctx.createLinearGradient(-600, -180, 600, 180);
        prismGrad.addColorStop(0, 'rgba(255,255,255,0)');
        prismGrad.addColorStop(0.5, 'rgba(255,255,255,0.09)');
        prismGrad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = prismGrad;
        ctx.fillRect(-750, -140, 1500, 280);
        ctx.restore();
    }

    // Banner layer (Nv. 70 & Nv. 100)
    if (isBannerStyle) {
        const bannerMode = options.bannerLayout === 'full' ? 'full' : 'hero';
        if (bannerImg) {
            ctx.save();
            if (bannerMode === 'full') {
                drawCoverImage(ctx, bannerImg, 0, 0, W, H);
                const fullScrim = ctx.createLinearGradient(0, 0, 0, H);
                fullScrim.addColorStop(0, 'rgba(7, 7, 10, 0.52)');
                fullScrim.addColorStop(0.45, 'rgba(7, 7, 10, 0.72)');
                fullScrim.addColorStop(1, 'rgba(7, 7, 10, 0.94)');
                ctx.fillStyle = fullScrim;
                ctx.fillRect(0, 0, W, H);
            } else {
                const heroStageH = Math.round(H * 0.52);
                drawCoverImage(ctx, bannerImg, 0, 0, W, heroStageH);
                const stageScrim = ctx.createLinearGradient(0, 0, 0, heroStageH + 40);
                stageScrim.addColorStop(0, 'rgba(7, 7, 10, 0.48)');
                stageScrim.addColorStop(0.42, 'rgba(7, 7, 10, 0.58)');
                stageScrim.addColorStop(0.86, palette.bg1);
                stageScrim.addColorStop(1, palette.bg1);
                ctx.fillStyle = stageScrim;
                ctx.fillRect(0, 0, W, heroStageH + 44);
            }
            ctx.restore();
        } else {
            // Subtle atmospheric theater glow when banner is empty/fallback
            ctx.save();
            const curtain = ctx.createRadialGradient(W * 0.5, H * 0.22, 40, W * 0.5, H * 0.22, 620);
            curtain.addColorStop(0, palette.accent);
            curtain.addColorStop(1, 'transparent');
            ctx.globalAlpha = 0.22;
            ctx.fillStyle = curtain;
            ctx.fillRect(0, 0, W, H);
            ctx.restore();
        }

        if (isLegendBanner) {
            // Luminous gold/platinum halo + radial sheen
            ctx.save();
            const halo = ctx.createRadialGradient(W * 0.5, H * 0.34, 40, W * 0.5, H * 0.34, 640);
            halo.addColorStop(0, 'rgba(245, 196, 120, 0.2)');
            halo.addColorStop(0.6, 'rgba(186, 230, 253, 0.08)');
            halo.addColorStop(1, 'transparent');
            ctx.fillStyle = halo;
            ctx.fillRect(0, 0, W, H);
            ctx.restore();
        }
    }

    // ── 2. FRAME LAYER ──
    if (isLegendBanner) {
        ctx.save();
        ctx.strokeStyle = 'rgba(245, 196, 120, 0.68)';
        ctx.lineWidth = 3;
        drawRoundedRectPath(ctx, 32, 32, W - 64, H - 64, 40);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(186, 230, 253, 0.32)';
        ctx.lineWidth = 1.5;
        drawRoundedRectPath(ctx, 48, 48, W - 96, H - 96, 30);
        ctx.stroke();
        ctx.restore();
    } else if (!isSimple) {
        ctx.save();
        ctx.strokeStyle = isBannerStyle ? 'rgba(255, 255, 255, 0.18)' : 'rgba(255, 255, 255, 0.12)';
        ctx.lineWidth = 2;
        drawRoundedRectPath(ctx, 36, 36, W - 72, H - 72, 42);
        ctx.stroke();
        ctx.restore();
    } else {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.lineWidth = 2;
        drawRoundedRectPath(ctx, 28, 28, W - 56, H - 56, 28);
        ctx.stroke();
        ctx.restore();
    }

    const padX = 88;
    const innerW = W - padX * 2;
    const accentColor = isLegendBanner ? '#f5c478' : palette.accent;

    // ── 3. HEADER ROW ──
    ctx.fillStyle = isSimple ? 'rgba(255, 255, 255, 0.65)' : accentColor;
    ctx.font = `800 26px ${fontMono}`;
    ctx.fillText('SEENIT WRAPPED', padX, 118);

    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.font = `700 26px ${fontMono}`;
    ctx.fillText(data.period === 'year' ? String(data.year) : 'HISTÓRICO', W - padX, 118);
    ctx.textAlign = 'left';

    // Kicker & Title
    ctx.fillStyle = isSimple ? 'rgba(255, 255, 255, 0.56)' : 'rgba(255, 255, 255, 0.78)';
    ctx.font = `700 28px ${fontSans}`;
    ctx.fillText(focus.kicker.toUpperCase(), padX, 204);

    const titleSize = fitCanvasFontSize(ctx, focus.title, innerW, 64, 42, '800', fontSans);
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${titleSize}px ${fontSans}`;
    ctx.fillText(focus.title, padX, 276);

    if (!isSimple) {
        ctx.fillStyle = accentColor;
        ctx.fillRect(padX, 314, isEditorial ? 90 : 128, 6);
    } else {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.fillRect(padX, 314, innerW, 2);
    }

    // ── 4. HERO METRIC ──
    const heroFontSize = fitCanvasFontSize(ctx, heroText, innerW, isSimple ? 116 : 138, 60, '800', fontSans);
    ctx.fillStyle = isSimple ? '#ffffff' : accentColor;
    ctx.font = `800 ${heroFontSize}px ${fontSans}`;
    ctx.fillText(heroText, padX, 492);

    ctx.fillStyle = 'rgba(244, 244, 245, 0.86)';
    ctx.font = `600 30px ${fontSans}`;
    ctx.fillText(heroLabel, padX, 554, innerW);

    // ── 5. GENRE BARS & STAT BLOCKS ──
    let cursorY = 630;
    if (genreBars && genreBars.length) {
        const maxVal = Math.max(1, genreBars[0][1]);
        for (let i = 0; i < genreBars.length; i += 1) {
            const [gName, gCount] = genreBars[i];
            const ratio = Math.max(0.14, gCount / maxVal);
            ctx.fillStyle = isSimple ? 'rgba(255, 255, 255, 0.05)' : 'rgba(255, 255, 255, 0.09)';
            drawRoundedRectPath(ctx, padX, cursorY, innerW, 74, isSimple ? 10 : 18);
            ctx.fill();

            ctx.fillStyle = isSimple
                ? (i === 0 ? 'rgba(255, 255, 255, 0.22)' : 'rgba(255, 255, 255, 0.1)')
                : (i === 0 ? accentColor : palette.accent2);
            ctx.globalAlpha = isSimple ? 1 : (i === 0 ? 0.92 : 0.72);
            drawRoundedRectPath(ctx, padX, cursorY, Math.round(innerW * ratio), 74, isSimple ? 10 : 18);
            ctx.fill();
            ctx.globalAlpha = 1;

            ctx.fillStyle = (!isSimple && i === 0) ? '#070709' : '#ffffff';
            ctx.font = `800 28px ${fontSans}`;
            ctx.fillText(`${i + 1}. ${gName}`, padX + 26, cursorY + 47, innerW - 180);

            ctx.textAlign = 'right';
            ctx.fillStyle = '#ffffff';
            ctx.font = `800 28px ${fontMono}`;
            ctx.fillText(`${gCount}`, padX + innerW - 24, cursorY + 47);
            ctx.textAlign = 'left';

            cursorY += 94;
        }
        cursorY += 18;
    }

    if (isSimple) {
        // Clean flat list rows (deliberately simple at Level 1)
        const listRowH = genreBars ? 92 : 128;
        for (let i = 0; i < rows.length; i += 1) {
            const ry = cursorY + i * listRowH;
            ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
            ctx.font = `600 26px ${fontSans}`;
            ctx.fillText(rows[i].label, padX, ry + 54, innerW * 0.56);

            ctx.textAlign = 'right';
            ctx.fillStyle = '#ffffff';
            ctx.font = `800 40px ${fontSans}`;
            ctx.fillText(rows[i].val, W - padX, ry + 58, innerW * 0.42);
            ctx.textAlign = 'left';

            if (i < rows.length - 1) {
                ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
                ctx.fillRect(padX, ry + listRowH - 18, innerW, 1.5);
            }
        }
    } else {
        const cardGap = 24;
        const colW = (innerW - cardGap) / 2;
        const rowH = genreBars ? 140 : 182;

        for (let i = 0; i < rows.length; i += 1) {
            const col = i % 2;
            const row = Math.floor(i / 2);
            const rx = padX + col * (colW + cardGap);
            const ry = cursorY + row * (rowH + cardGap);

            ctx.save();
            ctx.fillStyle = isBannerStyle
                ? 'rgba(10, 10, 14, 0.68)'
                : (isPrisma ? 'rgba(255, 255, 255, 0.085)' : 'rgba(255, 255, 255, 0.06)');
            ctx.strokeStyle = isLegendBanner
                ? 'rgba(245, 196, 120, 0.36)'
                : (isPrisma ? 'rgba(255, 255, 255, 0.2)' : 'rgba(255, 255, 255, 0.13)');
            ctx.lineWidth = 2;
            drawRoundedRectPath(ctx, rx, ry, colW, rowH, isEditorial ? 16 : 24);
            ctx.fill();
            ctx.stroke();

            if (isPrisma || isLegendBanner) {
                ctx.fillStyle = isLegendBanner ? 'rgba(245, 196, 120, 0.4)' : 'rgba(255, 255, 255, 0.28)';
                ctx.fillRect(rx + 28, ry + 2, colW - 56, 2);
            }
            ctx.restore();

            ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
            ctx.font = `600 24px ${fontSans}`;
            ctx.fillText(rows[i].label, rx + 28, ry + 54, colW - 56);

            const valSize = fitCanvasFontSize(ctx, rows[i].val, colW - 56, 52, 30, '800', fontSans);
            ctx.fillStyle = '#ffffff';
            ctx.font = `800 ${valSize}px ${fontSans}`;
            ctx.fillText(rows[i].val, rx + 28, ry + (genreBars ? 110 : 132), colW - 56);
        }
    }

    // ── 6. FOOTER STRIP ──
    const footerTopY = H - 154;
    ctx.strokeStyle = isLegendBanner ? 'rgba(245, 196, 120, 0.32)' : 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(padX, footerTopY);
    ctx.lineTo(W - padX, footerTopY);
    ctx.stroke();

    if (isBannerStyle && options.banner?.title) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.74)';
        ctx.font = `600 22px ${fontSans}`;
        ctx.fillText(`Con fondo de ${options.banner.title}`, padX, H - 178, innerW);
    }

    ctx.fillStyle = isSimple ? 'rgba(255, 255, 255, 0.85)' : accentColor;
    ctx.font = `800 28px ${fontSans}`;
    ctx.fillText(`Nivel ${data.level} · ${data.rank}`, padX, H - 96, innerW - 240);

    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.76)';
    ctx.font = `800 26px ${fontMono}`;
    ctx.fillText('seenit.app', W - padX, H - 96);
    ctx.textAlign = 'left';

    return canvas;
}

function getHighestUnlockedWrappedStyleId(summary) {
    for (let i = WRAPPED_STYLE_TIERS.length - 1; i >= 0; i -= 1) {
        if (WRAPPED_STYLE_TIERS[i].isUnlocked(summary)) {
            return WRAPPED_STYLE_TIERS[i].id;
        }
    }
    return WRAPPED_STYLE_TIERS[0].id;
}

function getEffectiveWrappedPaletteId(desiredId, summary) {
    const found = WRAPPED_PALETTES.find(p => p.id === desiredId);
    if (found && summary.level >= found.minLevel) return found.id;
    const unlocked = WRAPPED_PALETTES.filter(p => summary.level >= p.minLevel);
    return unlocked[unlocked.length - 1]?.id || 'graphite';
}

function renderWrappedStudioControls() {
    const container = document.getElementById('wrapped-studio-controls');
    if (!container || !activeWrappedModalState) return;

    const { summary, data, period, focusId, styleId, paletteId, banner, bannerLayout, bannerQuery, tmdbBannerResults, bannerSearchLoading } = activeWrappedModalState;
    const currentStyle = WRAPPED_STYLE_TIERS.find(s => s.id === styleId) || WRAPPED_STYLE_TIERS[0];
    const bannerTierUnlocked = summary.level >= 70;
    const showBannerPicker = bannerTierUnlocked && currentStyle.supportsBanner;

    const localCandidates = getWrappedLibraryBannerCandidates(bannerQuery).slice(0, 12);
    const localKeys = new Set(localCandidates.map(c => c.key));
    const mergedCandidates = [
        ...localCandidates,
        ...(tmdbBannerResults || []).filter(t => !localKeys.has(t.key)),
    ].slice(0, 16);

    container.innerHTML = `
        <div class="tvst-wrapped-control-group">
            <div class="tvst-wrapped-control-head">
                <span class="tvst-wrapped-control-label">Periodo</span>
                <span class="tvst-wrapped-control-meta">${period === 'year' ? `Solo contenido de ${data.year}` : 'Toda tu biblioteca'}</span>
            </div>
            <div class="tvst-wrapped-chip-row" role="tablist" aria-label="Periodo del Wrapped">
                <button type="button"
                    class="tvst-wrapped-chip${period === 'year' ? ' is-active' : ''}"
                    onclick="setWrappedStudioPeriod('year')">Este año (${data.year})</button>
                <button type="button"
                    class="tvst-wrapped-chip${period === 'all' ? ' is-active' : ''}"
                    onclick="setWrappedStudioPeriod('all')">Histórico</button>
            </div>
        </div>

        <div class="tvst-wrapped-control-group">
            <div class="tvst-wrapped-control-head">
                <span class="tvst-wrapped-control-label">Contenido</span>
                <span class="tvst-wrapped-control-meta">Qué estadística destacar</span>
            </div>
            <div class="tvst-wrapped-chip-row" role="tablist" aria-label="Contenido de tarjeta Wrapped">
                ${WRAPPED_FOCUS_OPTIONS.map(opt => `
                    <button type="button"
                        class="tvst-wrapped-chip${focusId === opt.id ? ' is-active' : ''}"
                        onclick="setWrappedStudioFocus('${opt.id}')">${escapeHtml(opt.label)}</button>
                `).join('')}
            </div>
        </div>

        <div class="tvst-wrapped-control-group">
            <div class="tvst-wrapped-control-head">
                <span class="tvst-wrapped-control-label">Estilo por nivel</span>
                <span class="tvst-wrapped-control-meta">Nivel actual: ${summary.level}</span>
            </div>
            <div class="tvst-wrapped-tier-row">
                ${WRAPPED_STYLE_TIERS.map(tier => {
                    const unlocked = tier.isUnlocked(summary);
                    const isSelected = styleId === tier.id;
                    return `
                        <button type="button"
                            class="tvst-wrapped-tier-btn${isSelected ? ' is-active' : ''}${unlocked ? '' : ' is-locked'}"
                            onclick="setWrappedStudioStyle('${tier.id}')">
                            <span class="tvst-wrapped-tier-dot" style="--s-bg1:${tier.swatch.bg1};--s-bg2:${tier.swatch.bg2};--s-accent:${tier.swatch.accent};"></span>
                            <span class="tvst-wrapped-tier-copy">
                                <strong>${escapeHtml(tier.label)}</strong>
                                <small>${unlocked ? escapeHtml(tier.kicker) : escapeHtml(tier.unlockLabel)}</small>
                            </span>
                            ${unlocked ? '' : `<svg class="tvst-wrapped-tier-lock" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`}
                        </button>
                    `;
                }).join('')}
            </div>
        </div>

        <div class="tvst-wrapped-control-group">
            <div class="tvst-wrapped-control-head">
                <span class="tvst-wrapped-control-label">Paleta de color</span>
                <span class="tvst-wrapped-control-meta">${summary.level < 15 ? 'Más colores en Nivel 15' : 'Desbloqueadas'}</span>
            </div>
            <div class="tvst-wrapped-palette-row">
                ${WRAPPED_PALETTES.map(pal => {
                    const unlocked = summary.level >= pal.minLevel;
                    const isSelected = paletteId === pal.id;
                    return `
                        <button type="button"
                            class="tvst-wrapped-palette-btn${isSelected ? ' is-active' : ''}${unlocked ? '' : ' is-locked'}"
                            title="${escapeHtml(pal.label)}${unlocked ? '' : ` (Nivel ${pal.minLevel})`}"
                            onclick="setWrappedStudioPalette('${pal.id}')">
                            <span class="tvst-wrapped-palette-swatch" style="background:linear-gradient(135deg, ${pal.bg1} 0%, ${pal.accent} 100%);"></span>
                            <span>${escapeHtml(pal.label)}${unlocked ? '' : ` · Nv.${pal.minLevel}`}</span>
                        </button>
                    `;
                }).join('')}
            </div>
        </div>

        <div class="tvst-wrapped-control-group">
            <div class="tvst-wrapped-control-head">
                <span class="tvst-wrapped-control-label">Banner de serie o película</span>
                <span class="tvst-wrapped-control-meta">${bannerTierUnlocked ? 'Disponible' : 'Se desbloquea en Nivel 70'}</span>
            </div>
            ${!bannerTierUnlocked ? `
                <div class="tvst-wrapped-banner-locked">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                    <span>Alcanza el <strong>Nivel 70</strong> para poner el banner oficial de cualquier serie o película en tu Wrapped.</span>
                </div>
            ` : (!showBannerPicker ? `
                <div class="tvst-wrapped-banner-locked">
                    <span>Selecciona el estilo <strong>Cine Banner</strong> o <strong>Edición Leyenda</strong> para activar el fondo de serie o película.</span>
                </div>
            ` : `
                <div class="tvst-wrapped-banner-tools">
                    <input type="text"
                        id="wrapped-banner-search-input"
                        class="tvst-wrapped-banner-search"
                        value="${escapeHtml(bannerQuery || '')}"
                        placeholder="Buscar serie o película…"
                        oninput="onWrappedBannerSearchInput(this.value)"
                        autocomplete="off">
                    <button type="button" class="tvst-wrapped-mini-btn" onclick="pickRandomWrappedBanner()">Aleatorio</button>
                    ${banner ? `<button type="button" class="tvst-wrapped-mini-btn" onclick="clearWrappedStudioBanner()">Quitar</button>` : ''}
                </div>
                <div class="tvst-wrapped-banner-layout-row">
                    <button type="button" class="tvst-wrapped-chip${bannerLayout === 'hero' ? ' is-active' : ''}" onclick="setWrappedBannerLayout('hero')">Panorámico</button>
                    <button type="button" class="tvst-wrapped-chip${bannerLayout === 'full' ? ' is-active' : ''}" onclick="setWrappedBannerLayout('full')">Fondo completo</button>
                    ${banner?.title ? `<span class="tvst-wrapped-banner-selected">Fondo: <strong>${escapeHtml(banner.title)}</strong></span>` : ''}
                </div>
                <div class="tvst-wrapped-banner-rail">
                    ${mergedCandidates.length ? mergedCandidates.map(item => {
                        const isSel = banner?.key === item.key;
                        return `
                            <button type="button"
                                class="tvst-wrapped-banner-thumb${isSel ? ' is-active' : ''}"
                                onclick="selectWrappedBannerByKey('${escapeHtml(item.key)}')">
                                ${item.thumb
                                    ? `<img src="${escapeHtml(item.thumb)}" alt="${escapeHtml(item.title)}" loading="lazy">`
                                    : `<span class="tvst-wrapped-banner-thumb-fallback"></span>`}
                                <span class="tvst-wrapped-banner-thumb-title">${escapeHtml(item.title)}</span>
                            </button>
                        `;
                    }).join('') : `<p class="tvst-wrapped-banner-empty">${bannerSearchLoading ? 'Buscando en TMDB…' : 'Añade series o películas o busca un título arriba.'}</p>`}
                </div>
            `)}
        </div>
    `;
}

async function refreshWrappedStudioPreview() {
    if (!activeWrappedModalState) return;
    const seq = ++wrappedRenderSeq;
    const loadingEl = document.getElementById('wrapped-preview-loading');
    const imgEl = document.getElementById('wrapped-preview-img');
    const titleEl = document.getElementById('wrapped-modal-title');
    const subEl = document.getElementById('wrapped-modal-subtitle');

    if (loadingEl) loadingEl.classList.remove('hidden');

    const { focusId, styleId, paletteId, banner, bannerLayout, data, summary } = activeWrappedModalState;
    const styleObj = WRAPPED_STYLE_TIERS.find(s => s.id === styleId) || WRAPPED_STYLE_TIERS[0];
    const focusObj = WRAPPED_FOCUS_OPTIONS.find(f => f.id === focusId) || WRAPPED_FOCUS_OPTIONS[0];
    const periodLabel = data.period === 'year' ? String(data.year) : 'Histórico';
    if (titleEl) titleEl.textContent = focusObj.title;
    if (subEl) subEl.textContent = `${periodLabel} · Estilo ${styleObj.label} · Nivel ${summary.level}`;

    const canvas = await renderWrappedCardCanvas({
        focusId,
        styleId,
        paletteId,
        banner,
        bannerLayout,
    }, data);

    if (seq !== wrappedRenderSeq || !activeWrappedModalState) return;
    const dataUrl = canvas.toDataURL('image/png');
    activeWrappedModalState.canvas = canvas;
    activeWrappedModalState.dataUrl = dataUrl;

    if (imgEl) {
        imgEl.src = dataUrl;
        imgEl.alt = `SeenIt Wrapped ${periodLabel} — ${focusObj.title}`;
    }
    if (loadingEl) loadingEl.classList.add('hidden');
}

function openWrappedGenerator(options = {}) {
    if (!isGamificationEnabled()) {
        showToast('Activa la gamificación en Ajustes para generar tu Wrapped', 'info');
        return;
    }
    const period = options.period === 'all' ? 'all' : 'year';
    const summary = computeGamificationSummary();
    const data = computeWrappedStatsData(period);

    const focusId = WRAPPED_FOCUS_OPTIONS.some(f => f.id === options.focus)
        ? options.focus
        : 'overview';

    const requestedStyle = WRAPPED_STYLE_TIERS.find(s => s.id === options.styleId);
    const styleId = (requestedStyle && requestedStyle.isUnlocked(summary))
        ? requestedStyle.id
        : getHighestUnlockedWrappedStyleId(summary);

    const paletteId = getEffectiveWrappedPaletteId(options.paletteId || 'lime', summary);
    const defaultCandidates = getWrappedLibraryBannerCandidates('');
    const initialBanner = summary.level >= 70 ? (defaultCandidates[0] || null) : null;

    activeWrappedModalState = {
        summary,
        data,
        period,
        focusId,
        styleId,
        paletteId,
        banner: initialBanner,
        bannerLayout: 'hero',
        bannerQuery: '',
        tmdbBannerResults: [],
        bannerSearchLoading: false,
        canvas: null,
        dataUrl: '',
    };

    const modal = document.getElementById('wrapped-modal');
    const shareBtn = document.getElementById('wrapped-share-btn');
    if (!modal) return;

    if (shareBtn) {
        const supportsShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof navigator.canShare === 'function';
        shareBtn.classList.toggle('hidden', !supportsShare);
    }

    renderWrappedStudioControls();
    modal.classList.remove('hidden');
    refreshWrappedStudioPreview();
}

function openWrappedCardModal(styleOrCardId) {
    const isStyle = WRAPPED_STYLE_TIERS.some(s => s.id === styleOrCardId);
    if (isStyle) {
        const style = WRAPPED_STYLE_TIERS.find(s => s.id === styleOrCardId);
        const summary = computeGamificationSummary();
        if (style && !style.isUnlocked(summary)) {
            showToast(`Estilo ${style.label}: se desbloquea en el ${style.unlockLabel}`, 'info');
            return;
        }
        openWrappedGenerator({ styleId: styleOrCardId });
        return;
    }
    openWrappedGenerator({ focus: 'overview' });
}

function setWrappedStudioPeriod(period) {
    if (!activeWrappedModalState) return;
    const nextPeriod = period === 'all' ? 'all' : 'year';
    if (activeWrappedModalState.period === nextPeriod) return;
    activeWrappedModalState.period = nextPeriod;
    activeWrappedModalState.data = computeWrappedStatsData(nextPeriod);
    renderWrappedStudioControls();
    refreshWrappedStudioPreview();
}

function setWrappedStudioFocus(focusId) {
    if (!activeWrappedModalState) return;
    if (!WRAPPED_FOCUS_OPTIONS.some(f => f.id === focusId)) return;
    activeWrappedModalState.focusId = focusId;
    renderWrappedStudioControls();
    refreshWrappedStudioPreview();
}

function setWrappedStudioStyle(styleId) {
    if (!activeWrappedModalState) return;
    const tier = WRAPPED_STYLE_TIERS.find(t => t.id === styleId);
    if (!tier) return;
    if (!tier.isUnlocked(activeWrappedModalState.summary)) {
        showToast(`Se desbloquea al alcanzar el ${tier.unlockLabel}`, 'info');
        return;
    }
    activeWrappedModalState.styleId = tier.id;
    if (tier.supportsBanner && !activeWrappedModalState.banner) {
        const candidates = getWrappedLibraryBannerCandidates('');
        activeWrappedModalState.banner = candidates[0] || null;
    }
    renderWrappedStudioControls();
    refreshWrappedStudioPreview();
}

function setWrappedStudioPalette(paletteId) {
    if (!activeWrappedModalState) return;
    const pal = WRAPPED_PALETTES.find(p => p.id === paletteId);
    if (!pal) return;
    if (activeWrappedModalState.summary.level < pal.minLevel) {
        showToast(`Paleta ${pal.label}: se desbloquea en el Nivel ${pal.minLevel}`, 'info');
        return;
    }
    activeWrappedModalState.paletteId = pal.id;
    renderWrappedStudioControls();
    refreshWrappedStudioPreview();
}

async function selectWrappedBannerByKey(key) {
    if (!activeWrappedModalState) return;
    const entry = wrappedBannerCandidatesMap.get(key);
    if (!entry) return;
    activeWrappedModalState.banner = entry;
    renderWrappedStudioControls();
    refreshWrappedStudioPreview();

    // Si es de la biblioteca y no tenía backdrop widescreen guardado, intentar resolverlo vía detalle TMDB
    if (!entry.backdrop && hasTmdbConfig()) {
        try {
            const detail = entry.tipo === 'movie'
                ? await getMovieDetails(entry.id_tmdb)
                : await getTVDetails(entry.id_tmdb);
            if (detail?.backdrop && activeWrappedModalState?.banner?.key === key) {
                entry.backdrop = detail.backdrop;
                entry.thumb = getWrappedBannerProxyUrl(detail.backdrop, 'w500') || detail.backdrop;
                refreshWrappedStudioPreview();
            }
        } catch (_) {
            // Mantener portada como respaldo
        }
    }
}

function clearWrappedStudioBanner() {
    if (!activeWrappedModalState) return;
    activeWrappedModalState.banner = null;
    renderWrappedStudioControls();
    refreshWrappedStudioPreview();
}

function pickRandomWrappedBanner() {
    if (!activeWrappedModalState) return;
    const list = getWrappedLibraryBannerCandidates('');
    if (!list.length) {
        showToast('Añade alguna serie o película para elegir un banner aleatorio', 'info');
        return;
    }
    const pool = list.filter(item => item.key !== activeWrappedModalState.banner?.key);
    const chosen = (pool.length ? pool : list)[Math.floor(Math.random() * (pool.length ? pool.length : list.length))];
    if (chosen) {
        selectWrappedBannerByKey(chosen.key);
    }
}

function setWrappedBannerLayout(layout) {
    if (!activeWrappedModalState) return;
    activeWrappedModalState.bannerLayout = layout === 'full' ? 'full' : 'hero';
    renderWrappedStudioControls();
    refreshWrappedStudioPreview();
}

function onWrappedBannerSearchInput(rawVal) {
    if (!activeWrappedModalState) return;
    const query = String(rawVal || '');
    activeWrappedModalState.bannerQuery = query;

    clearTimeout(wrappedBannerSearchTimer);
    const trimmed = query.trim();

    if (trimmed.length < 2 || !hasTmdbConfig()) {
        activeWrappedModalState.tmdbBannerResults = [];
        activeWrappedModalState.bannerSearchLoading = false;
        renderWrappedStudioControls();
        const inp = document.getElementById('wrapped-banner-search-input');
        if (inp) {
            inp.focus();
            inp.setSelectionRange(inp.value.length, inp.value.length);
        }
        return;
    }

    activeWrappedModalState.bannerSearchLoading = true;
    renderWrappedStudioControls();
    const inp = document.getElementById('wrapped-banner-search-input');
    if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
    }

    wrappedBannerSearchTimer = setTimeout(async () => {
        if (!activeWrappedModalState || activeWrappedModalState.bannerQuery.trim() !== trimmed) return;
        try {
            const results = await searchMulti(trimmed);
            const mapped = [];
            for (const r of (Array.isArray(results) ? results : [])) {
                const tipo = r.media_type === 'movie' || r.tipo === 'movie' ? 'movie' : (r.media_type === 'tv' || r.tipo === 'tv' ? 'tv' : '');
                if (!tipo) continue;
                const backdrop = r.backdrop_path ? getImageUrl(r.backdrop_path, 'w780') : (r.backdrop || null);
                const portada = r.poster_path ? getImageUrl(r.poster_path, 'w500') : (r.portada || null);
                if (!backdrop && !portada) continue;
                const key = `${tipo}:${r.id}`;
                const entry = {
                    key,
                    id_tmdb: Number(r.id),
                    tipo,
                    title: String(r.title || r.name || r.titulo || 'Título').trim(),
                    backdrop,
                    portada,
                    thumb: getWrappedBannerProxyUrl(backdrop || portada, 'w500') || safeUrl(backdrop || portada),
                    score: 0,
                    source: 'tmdb',
                };
                wrappedBannerCandidatesMap.set(key, entry);
                mapped.push(entry);
                if (mapped.length >= 10) break;
            }
            if (activeWrappedModalState && activeWrappedModalState.bannerQuery.trim() === trimmed) {
                activeWrappedModalState.tmdbBannerResults = mapped;
            }
        } catch (_) {
            if (activeWrappedModalState) activeWrappedModalState.tmdbBannerResults = [];
        } finally {
            if (activeWrappedModalState) {
                activeWrappedModalState.bannerSearchLoading = false;
                renderWrappedStudioControls();
                const focusInp = document.getElementById('wrapped-banner-search-input');
                if (focusInp) {
                    focusInp.focus();
                    focusInp.setSelectionRange(focusInp.value.length, focusInp.value.length);
                }
            }
        }
    }, 320);
}

function closeWrappedModal() {
    clearTimeout(wrappedBannerSearchTimer);
    wrappedRenderSeq += 1;
    document.getElementById('wrapped-modal')?.classList.add('hidden');
    activeWrappedModalState = null;
}

function getWrappedCanvasBlob(canvas) {
    return new Promise((resolve, reject) => {
        if (!canvas || typeof canvas.toBlob !== 'function') {
            reject(new Error('Canvas no disponible'));
            return;
        }
        canvas.toBlob((blob) => {
            if (blob) resolve(blob);
            else reject(new Error('No se pudo generar la imagen PNG'));
        }, 'image/png');
    });
}

async function copyWrappedImage() {
    if (!activeWrappedModalState?.canvas) return;
    try {
        const blob = await getWrappedCanvasBlob(activeWrappedModalState.canvas);
        if (navigator.clipboard && typeof navigator.clipboard.write === 'function' && typeof ClipboardItem === 'function') {
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
            showToast('Imagen copiada al portapapeles', 'success');
            return;
        }
    } catch (_) {
        // Fallback to download if clipboard image write is blocked
    }
    downloadWrappedImage(true);
}

async function downloadWrappedImage(fromClipboardFallback = false) {
    if (!activeWrappedModalState?.canvas) return;
    try {
        const blob = await getWrappedCanvasBlob(activeWrappedModalState.canvas);
        const url = URL.createObjectURL(blob);
        const periodTag = activeWrappedModalState.data.period === 'year' ? activeWrappedModalState.data.year : 'historico';
        const a = document.createElement('a');
        a.href = url;
        a.download = `seenit-wrapped-${activeWrappedModalState.focusId}-${activeWrappedModalState.styleId}-${periodTag}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        showToast(
            fromClipboardFallback
                ? 'Tu navegador restringe copiar imágenes: tarjeta descargada en PNG'
                : 'Tarjeta guardada en PNG',
            'success',
        );
    } catch (_) {
        showToast('No se pudo exportar la imagen', 'error');
    }
}

async function shareWrappedImage() {
    if (!activeWrappedModalState?.canvas) return;
    try {
        const blob = await getWrappedCanvasBlob(activeWrappedModalState.canvas);
        const periodTag = activeWrappedModalState.data.period === 'year' ? activeWrappedModalState.data.year : 'historico';
        const periodTitle = activeWrappedModalState.data.period === 'year' ? String(activeWrappedModalState.data.year) : 'Histórico';
        const file = new File(
            [blob],
            `seenit-wrapped-${activeWrappedModalState.focusId}-${periodTag}.png`,
            { type: 'image/png' },
        );
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({
                title: `SeenIt Wrapped ${periodTitle}`,
                files: [file],
            });
            return;
        }
    } catch (err) {
        if (err && err.name === 'AbortError') return;
    }
    downloadWrappedImage(false);
}

function setTicketsGenreFilter(genre) {
    AppState.ticketsGenreFilter = String(genre || 'all').trim();
    renderProfileAchievements();
}

function setTicketsStatusFilter(status) {
    AppState.ticketsStatusFilter = ['all', 'completed', 'in-progress'].includes(status) ? status : 'all';
    renderProfileAchievements();
}

function closeCollectibleModal() {
    document.getElementById('collectible-modal')?.classList.add('hidden');
    AppState.collectibleModalState = null;
}

function openCollectibleLibraryDetail(tipo, idTmdb) {
    closeCollectibleModal();
    openDetail(tipo === 'tv' ? 'tv' : 'movie', Number(idTmdb));
}

async function addSagaPartFromTicket(movieId, collectionId) {
    const safeMovieId = Number(movieId);
    if (!Number.isFinite(safeMovieId) || safeMovieId <= 0) return;
    await addItem('movie', safeMovieId);
    if (!document.getElementById('collectible-modal')?.classList.contains('hidden')) {
        await openVintageTicketModal(Number(collectionId));
    }
    if (AppState.currentTab === 'profile' && AppState.currentProfileTab === 'achievements') {
        renderProfileAchievements();
    }
}

async function openVintageTicketModal(collectionId) {
    const safeColId = Number(collectionId);
    if (!Number.isFinite(safeColId) || safeColId <= 0) return;

    if (!getCachedSagaCollection(safeColId) && typeof getCollectionDetails === 'function') {
        try {
            const fetched = await getCollectionDetails(safeColId);
            if (fetched) setCachedSagaCollection(fetched);
        } catch (_) {}
    }

    const progress = computeVintageTicketsProgress();
    const ticket = progress.allTickets.find(t => t.id === safeColId);
    const modal = document.getElementById('collectible-modal');
    const titleEl = document.getElementById('collectible-modal-title');
    const bodyEl = document.getElementById('collectible-modal-body');
    if (!modal || !titleEl || !bodyEl) return;
    if (!ticket) {
        showToast('No se pudo cargar el detalle de esta saga', 'info');
        return;
    }

    AppState.collectibleModalState = { kind: 'ticket', id: safeColId };
    titleEl.textContent = ticket.name;

    const metaBits = [
        `${ticket.watchedCount}/${ticket.totalReleased} entregas vistas`,
        ticket.totalRuntimeLabel || '',
        ticket.avgRatingLabel ? `Media ${ticket.avgRatingLabel}★` : '',
    ].filter(Boolean);

    const statusMap = {
        completed: 'Vista',
        pending: 'Pendiente',
        standby: 'En espera',
        watching: 'Viendo',
        dropped: 'Abandonada',
    };

    const partsHtml = ticket.parts.map((part, idx) => {
        const poster = safeUrl(part.portada);
        const year = part.fecha_estreno ? String(part.fecha_estreno).slice(0, 4) : '';
        const actionOrBadge = part.inLibrary
            ? `<span class="tvst-collectible-item-badge ${part.isWatched ? 'is-done' : 'is-pending'}">${escapeHtml(statusMap[part.estado] || 'Pendiente')}</span>`
            : `<button type="button" class="tvst-saga-part-add-btn" onclick="event.stopPropagation(); addSagaPartFromTicket(${Number(part.id_tmdb)}, ${safeColId})">+ Añadir</button>`;
        return `
            <div class="tvst-collectible-item-row" role="button" tabindex="0" onclick="openCollectibleLibraryDetail('movie', ${Number(part.id_tmdb)})" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openCollectibleLibraryDetail('movie', ${Number(part.id_tmdb)});}">
                ${poster
                    ? `<img class="tvst-collectible-item-poster" src="${escapeHtml(poster)}" alt="">`
                    : `<span class="tvst-collectible-item-fallback">${UI_ICONS.film}</span>`}
                <span class="tvst-collectible-item-meta">
                    <span class="tvst-collectible-item-title">${idx + 1}. ${escapeHtml(part.titulo)}</span>
                    <span class="tvst-collectible-item-sub">${escapeHtml(year || 'Fecha por confirmar')}${part.puntuacion > 0 ? ` · ${part.puntuacion}★` : ''}</span>
                </span>
                ${actionOrBadge}
            </div>
        `;
    }).join('');

    const futureHtml = ticket.futureParts.length
        ? `
            <div class="tvst-collectible-future-note">
                Próximas entregas anunciadas (no necesarias para completar la entrada):
                ${ticket.futureParts.map((fp) => {
                    const fpYear = fp.fecha_estreno ? String(fp.fecha_estreno).slice(0, 4) : '';
                    return escapeHtml(fpYear ? `${fp.titulo} (${fpYear})` : fp.titulo);
                }).join(', ')}
            </div>
        `
        : '';

    const backdropUrl = ticket.backdrop || ticket.poster || '';
    bodyEl.innerHTML = `
        <div class="tvst-ticket-stub tvst-ticket-stub-modal${ticket.isCompleted ? ' is-issued' : ' is-in-progress'}">
            ${backdropUrl ? `
                <div class="tvst-ticket-backdrop" style="background-image: url('${escapeHtml(safeUrl(backdropUrl))}');" aria-hidden="true"></div>
                <div class="tvst-ticket-scrim" aria-hidden="true"></div>
            ` : ''}
            <div class="tvst-ticket-stub-left">
                <span class="tvst-ticket-admit">ADMIT ONE</span>
                <span class="tvst-ticket-serial">${escapeHtml(ticket.serialCode)}</span>
            </div>
            <div class="tvst-ticket-tear" aria-hidden="true"></div>
            <div class="tvst-ticket-stub-main">
                <h4 class="tvst-ticket-title">${escapeHtml(ticket.name)}</h4>
                <p class="tvst-ticket-meta">${escapeHtml(metaBits.join(' · '))}</p>
            </div>
            ${ticket.isCompleted ? '<span class="tvst-ticket-ink-stamp">COMPLETADA</span>' : ''}
        </div>
        <div class="tvst-collectible-items-list">${partsHtml}</div>
        ${futureHtml}
    `;

    modal.classList.remove('hidden');
}

function isGamificationDesktopViewport() {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
    return window.matchMedia('(min-width: 768px)').matches;
}

function getPreviewRewardsSlice(items, activeId, limit, expanded) {
    if (expanded || items.length <= limit) {
        return { visible: items, hidden: 0 };
    }
    const activeIdx = items.findIndex(item => item.id === activeId);
    const visible = activeIdx >= limit
        ? [...items.slice(0, Math.max(0, limit - 1)), items[activeIdx]]
        : items.slice(0, limit);
    return {
        visible,
        hidden: Math.max(0, items.length - visible.length),
    };
}

function renderRewardSwatchesHtml(summary, unlockedMap, options = {}) {
    const activeTheme = getEffectiveGamificationTheme(summary);
    const activePoster = getEffectivePosterStyle(summary);
    const expanded = Boolean(options.expanded ?? AppState.rewardsExpanded);
    const perGroupLimit = isGamificationDesktopViewport() ? 4 : 2;

    const themeSlice = getPreviewRewardsSlice(GAMIFICATION_THEMES, activeTheme, perGroupLimit, expanded);
    const posterSlice = getPreviewRewardsSlice(GAMIFICATION_POSTER_STYLES, activePoster, perGroupLimit, expanded);

    const themeCards = themeSlice.visible.map((t) => {
        const unlocked = t.isUnlocked(summary, unlockedMap);
        const active = activeTheme === t.id;
        return `
            <button type="button"
                class="tvst-reward-tile${active ? ' is-active' : ''}${!unlocked ? ' is-locked' : ''}"
                onclick="selectGamificationTheme('${t.id}')"
                aria-pressed="${active ? 'true' : 'false'}">
                <span class="tvst-reward-swatch" style="--swatch-bg:${t.bgSwatch}; --swatch-accent:${t.swatch}"></span>
                <span class="tvst-reward-copy">
                    <span class="tvst-reward-name">${escapeHtml(t.label)}</span>
                    <span class="tvst-reward-meta">${unlocked ? (active ? 'Activo' : 'Disponible') : escapeHtml(t.unlockLabel)}</span>
                </span>
            </button>
        `;
    }).join('');

    const posterCards = posterSlice.visible.map((p) => {
        const unlocked = p.isUnlocked(summary, unlockedMap);
        const active = activePoster === p.id;
        return `
            <button type="button"
                class="tvst-reward-tile${active ? ' is-active' : ''}${!unlocked ? ' is-locked' : ''}"
                onclick="selectPosterStyle('${p.id}')"
                aria-pressed="${active ? 'true' : 'false'}">
                <span class="tvst-reward-swatch is-poster-preview" style="--swatch-accent:${p.swatch}"></span>
                <span class="tvst-reward-copy">
                    <span class="tvst-reward-name">${escapeHtml(p.label)}</span>
                    <span class="tvst-reward-meta">${unlocked ? (active ? 'Activo' : 'Disponible') : escapeHtml(p.unlockLabel)}</span>
                </span>
            </button>
        `;
    }).join('');

    const hiddenCount = themeSlice.hidden + posterSlice.hidden;
    const totalCount = GAMIFICATION_THEMES.length + GAMIFICATION_POSTER_STYLES.length;
    const hasMore = hiddenCount > 0 || (expanded && totalCount > perGroupLimit * 2);

    return { themeCards, posterCards, hiddenCount, hasMore };
}

function renderGamifSectionToggleBtn(isExpanded, onClickFn, expandLabel, collapseLabel, countBadge = '') {
    const label = isExpanded ? 'Colapsar' : `Ver todas${countBadge ? ` (${countBadge})` : ''}`;
    const aria = isExpanded ? collapseLabel : expandLabel;
    return `
        <button type="button"
            class="tvst-tickets-toggle-btn${isExpanded ? ' is-expanded' : ''}"
            onclick="${onClickFn}()"
            aria-expanded="${isExpanded ? 'true' : 'false'}"
            aria-label="${escapeHtml(aria)}"
            title="${escapeHtml(aria)}">
            <span class="tvst-tickets-toggle-label">${escapeHtml(label)}</span>
            <svg class="tvst-tickets-toggle-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                ${isExpanded
                    ? '<polyline points="18 15 12 9 6 15"></polyline>'
                    : '<polyline points="6 9 12 15 18 9"></polyline>'}
            </svg>
        </button>
    `;
}

function renderSettingsGamificationRewardsRows() {
    const summary = computeGamificationSummary();
    const unlockedMap = getGamificationState().unlockedAchievements || {};
    const expanded = Boolean(AppState.rewardsExpanded);
    const { themeCards, posterCards, hasMore } = renderRewardSwatchesHtml(summary, unlockedMap, { expanded });
    const totalRewardsCount = GAMIFICATION_THEMES.length + GAMIFICATION_POSTER_STYLES.length;
    return `
        <div class="tvst-setting-row is-stacked">
            <div class="tvst-gamif-section-head">
                <div class="tvst-setting-copy">
                    <span class="tvst-setting-label">Tema visual de la app</span>
                    <p class="tvst-setting-hint">Nivel ${summary.level} · ${escapeHtml(summary.rank)}</p>
                </div>
                ${hasMore ? renderGamifSectionToggleBtn(
                    expanded,
                    'toggleRewardsExpanded',
                    'Ver todas las recompensas',
                    'Colapsar recompensas',
                    `${totalRewardsCount}`,
                ) : ''}
            </div>
            <div class="tvst-reward-grid">${themeCards}</div>
        </div>
        <div class="tvst-setting-row is-stacked">
            <div class="tvst-setting-copy">
                <span class="tvst-setting-label">Acabado de pósters</span>
                <p class="tvst-setting-hint">Aplica marcos y brillos sutiles a tus carátulas según tu nivel.</p>
            </div>
            <div class="tvst-reward-grid">${posterCards}</div>
        </div>
    `;
}

function renderProfileAchievements() {
    const root = document.getElementById('profile-achievements-root');
    if (!root) return;

    if (!isGamificationEnabled()) {
        root.innerHTML = '';
        return;
    }

    const g = getGamificationState();
    const metrics = computeGamificationMetrics();
    const summary = computeGamificationSummary(metrics);
    const unlockedMap = g.unlockedAchievements || {};
    const totalCount = ACHIEVEMENTS_CATALOG.length;
    const unlockedCount = ACHIEVEMENTS_CATALOG.filter(a => Boolean(unlockedMap[a.id])).length;
    const filter = AppState.achievementsFilter === 'unlocked' || AppState.achievementsFilter === 'locked'
        ? AppState.achievementsFilter
        : 'all';
    const category = ['all', 'movies', 'tv', 'critic', 'habits'].includes(AppState.achievementsCategory)
        ? AppState.achievementsCategory
        : 'all';

    const filteredAchievements = ACHIEVEMENTS_CATALOG.filter((ach) => {
        if (category !== 'all' && ach.category !== category) return false;
        const isUnlocked = Boolean(unlockedMap[ach.id]);
        if (filter === 'unlocked') return isUnlocked;
        if (filter === 'locked') return !isUnlocked;
        return true;
    }).sort((a, b) => {
        const aUnl = unlockedMap[a.id] ? 1 : 0;
        const bUnl = unlockedMap[b.id] ? 1 : 0;
        if (filter === 'all' && aUnl !== bUnl) return bUnl - aUnl;
        if (aUnl === 0 && bUnl === 0) {
            const aRatio = Math.min(1, (Number(a.value(metrics)) || 0) / a.target);
            const bRatio = Math.min(1, (Number(b.value(metrics)) || 0) / b.target);
            if (bRatio !== aRatio) return bRatio - aRatio;
        }
        return 0;
    });

    const isDesktop = isGamificationDesktopViewport();
    const badgesPreviewLimit = isDesktop ? 6 : 4;
    const badgesExpanded = Boolean(AppState.achievementsExpanded);
    const visibleAchievements = badgesExpanded
        ? filteredAchievements
        : filteredAchievements.slice(0, badgesPreviewLimit);

    const rewardsExpanded = Boolean(AppState.rewardsExpanded);
    const { themeCards, posterCards, hasMore: hasMoreRewards } = renderRewardSwatchesHtml(
        summary,
        unlockedMap,
        { expanded: rewardsExpanded },
    );

    const nextRankNote = summary.nextRank
        ? `Próximo rango: ${summary.nextRank.title} · ${summary.nextRank.animalName} (Nivel ${summary.nextRank.minLevel})`
        : 'Rango y bestia máximos alcanzados · Maestría continua hasta Nivel 250';

    const totalRewardsCount = GAMIFICATION_THEMES.length + GAMIFICATION_POSTER_STYLES.length;
    const unlockedRewardsCount =
        GAMIFICATION_THEMES.filter(t => t.isUnlocked(summary, unlockedMap)).length +
        GAMIFICATION_POSTER_STYLES.filter(p => p.isUnlocked(summary, unlockedMap)).length;

    const categoryTabs = [
        { id: 'all', label: 'Todas' },
        { id: 'movies', label: 'Cine' },
        { id: 'tv', label: 'Series' },
        { id: 'critic', label: 'Colección' },
        { id: 'habits', label: 'Hábitos' },
    ];

    const pendingTargets = getPendingCollectibleHydrationTargets();
    const pendingHydrationCount = pendingTargets.moviesNeedingMeta.length + pendingTargets.collectionsNeedingDetails.length;
    const isHydratingSagas = pendingHydrationCount > 0;
    if (isHydratingSagas) {
        scheduleCollectibleMetaHydration(150);
    }

    const ticketsData = computeVintageTicketsProgress();
    const ticketsExpanded = Boolean(AppState.ticketsExpanded);
    const ticketsPreviewLimit = isDesktop ? 4 : 2;

    const genreCounts = new Map();
    for (const t of ticketsData.allTickets) {
        if (Array.isArray(t.generos) && t.generos.length) {
            for (const g of t.generos) {
                genreCounts.set(g, (genreCounts.get(g) || 0) + 1);
            }
        } else {
            genreCounts.set('Otras', (genreCounts.get('Otras') || 0) + 1);
        }
    }
    const availableGenres = [...genreCounts.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'))
        .map(([name, count]) => ({ name, count }));

    const activeGenre = AppState.ticketsGenreFilter || 'all';
    const activeStatus = AppState.ticketsStatusFilter || 'all';

    const matchesGenre = (t) => {
        if (activeGenre === 'all') return true;
        if (activeGenre === 'Otras') return !t.generos || !t.generos.length;
        return Array.isArray(t.generos) && t.generos.includes(activeGenre);
    };

    let visibleTickets = [];

    if (!ticketsExpanded) {
        if (ticketsData.completedTickets.length > 0) {
            visibleTickets = ticketsData.completedTickets.slice(0, ticketsPreviewLimit);
        } else if (ticketsData.inProgressTickets.length > 0) {
            visibleTickets = ticketsData.inProgressTickets.slice(0, ticketsPreviewLimit);
        } else {
            visibleTickets = [];
        }
    } else {
        let list = ticketsData.allTickets.filter(matchesGenre);
        if (activeStatus === 'completed') {
            list = list.filter(t => t.isCompleted);
        } else if (activeStatus === 'in-progress') {
            list = list.filter(t => !t.isCompleted);
        }
        visibleTickets = list;
    }

    const genreFilteredTotal = ticketsData.allTickets.filter(matchesGenre).length;
    const genreFilteredCompleted = ticketsData.allTickets.filter(t => t.isCompleted && matchesGenre(t)).length;
    const genreFilteredInProgress = ticketsData.allTickets.filter(t => !t.isCompleted && matchesGenre(t)).length;
    const ticketsHasToggle = ticketsData.allTickets.length > ticketsPreviewLimit || ticketsExpanded;
    const badgesHasToggle = filteredAchievements.length > badgesPreviewLimit || badgesExpanded;
    const ticketsSubText = `${ticketsData.completedSagasCount} ${ticketsData.completedSagasCount === 1 ? 'completada' : 'completadas'} · ${ticketsData.inProgressCount} en curso${isHydratingSagas ? ` · analizando (${pendingHydrationCount})…` : ''}`;

    root.innerHTML = `
        <section class="tvst-section-card tvst-gamif-hero is-frame-${summary.frameTier}">
            <div class="tvst-gamif-hero-top">
                <div class="tvst-gamif-emblem is-frame-${summary.frameTier}" aria-hidden="true">
                    <span class="tvst-gamif-emblem-animal">${summary.animal?.icon || GAMIFICATION_BADGE_ICONS.trophy}</span>
                    <span class="tvst-gamif-emblem-lv">${summary.level}</span>
                </div>
                <div class="tvst-gamif-hero-copy">
                    <span class="tvst-gamif-kicker">Nivel ${summary.level} · ${escapeHtml(summary.animal?.name || '')} · ${unlockedCount}/${totalCount} logros</span>
                    <h2 class="tvst-gamif-rank">${escapeHtml(summary.rank)}</h2>
                    <p class="tvst-gamif-xp-meta">${summary.totalXp.toLocaleString('es-ES')} XP totales · faltan ${summary.xpToNext.toLocaleString('es-ES')} XP para Nivel ${summary.level + 1}</p>
                </div>
            </div>
            <div class="tvst-gamif-xp-bar" role="progressbar" aria-valuenow="${summary.pct}" aria-valuemin="0" aria-valuemax="100">
                <div class="tvst-gamif-xp-fill" style="width:${summary.pct}%"></div>
            </div>
            <div class="tvst-gamif-xp-sources">
                <span>Episodios ${summary.breakdown.episodes.toLocaleString('es-ES')} XP</span>
                <span>·</span>
                <span>Películas ${summary.breakdown.movies.toLocaleString('es-ES')} XP</span>
                <span>·</span>
                <span>Logros ${summary.breakdown.achievements.toLocaleString('es-ES')} XP</span>
            </div>
            <div class="tvst-gamif-next-rank">${escapeHtml(nextRankNote)}</div>
            <details class="tvst-gamif-ranks-details">
                <summary class="tvst-gamif-ranks-summary">Escalafón y bestiario (${GAMIFICATION_RANKS.length})</summary>
                <div class="tvst-gamif-ranks-grid">
                    ${GAMIFICATION_RANKS.map((r) => {
                        const reached = summary.level >= r.minLevel;
                        const current = summary.rankMinLevel === r.minLevel;
                        return `
                            <div class="tvst-gamif-rank-chip${reached ? ' is-reached' : ''}${current ? ' is-current' : ''}">
                                <span class="tvst-gamif-animal-mini" aria-hidden="true">${r.animalIcon}</span>
                                <div class="tvst-gamif-rank-copy">
                                    <div class="tvst-gamif-rank-top">
                                        <span class="tvst-gamif-rank-lv">Nv.${r.minLevel}</span>
                                        <span class="tvst-gamif-rank-beast">${escapeHtml(r.animalName)}</span>
                                    </div>
                                    <span class="tvst-gamif-rank-name">${escapeHtml(r.title)}</span>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            </details>
        </section>

        <section class="tvst-section-card tvst-tickets-card${ticketsExpanded ? ' is-expanded' : ''}">
            <div class="tvst-tickets-sticky-top${ticketsExpanded ? ' is-sticky' : ''}">
                <div class="tvst-tickets-head">
                    <div class="tvst-tickets-head-copy">
                        <h3 class="tvst-gamif-section-title">Colecciones</h3>
                        <p class="tvst-gamif-card-sub">${escapeHtml(ticketsSubText)}</p>
                    </div>
                    <div class="tvst-tickets-head-actions">
                        <button type="button" class="tvst-tickets-refresh-btn" onclick="recheckVintageSagas()" title="Reanalizar colecciones de TMDB" aria-label="Reanalizar colecciones de TMDB">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>
                        </button>
                        ${ticketsHasToggle ? renderGamifSectionToggleBtn(
                            ticketsExpanded,
                            'toggleTicketsExpanded',
                            'Ver todas las colecciones',
                            'Colapsar colecciones',
                            `${ticketsData.allTickets.length}`,
                        ) : ''}
                    </div>
                </div>

                ${ticketsExpanded ? `
                    <div class="tvst-tickets-filter-wrap">
                        <div class="tvst-tickets-genre-bar" role="tablist" aria-label="Filtrar colecciones por género">
                            <button type="button"
                                class="tvst-tickets-genre-tab${activeGenre === 'all' ? ' is-active' : ''}"
                                onclick="setTicketsGenreFilter('all')">
                                <span>Todos los géneros</span>
                                <span class="tvst-genre-count">(${ticketsData.allTickets.length})</span>
                            </button>
                            ${availableGenres.map(g => `
                                <button type="button"
                                    class="tvst-tickets-genre-tab${activeGenre === g.name ? ' is-active' : ''}"
                                    onclick="setTicketsGenreFilter('${escapeHtml(g.name)}')">
                                    <span>${escapeHtml(g.name)}</span>
                                    <span class="tvst-genre-count">(${g.count})</span>
                                </button>
                            `).join('')}
                        </div>
                        <div class="tvst-tickets-subfilter-bar">
                            <div class="tvst-tickets-status-pills" role="radiogroup" aria-label="Filtrar por estado">
                                <button type="button"
                                    class="tvst-tickets-status-pill${activeStatus === 'all' ? ' is-active' : ''}"
                                    onclick="setTicketsStatusFilter('all')">
                                    Todas (${genreFilteredTotal})
                                </button>
                                <button type="button"
                                    class="tvst-tickets-status-pill${activeStatus === 'completed' ? ' is-active' : ''}"
                                    onclick="setTicketsStatusFilter('completed')">
                                    Completadas (${genreFilteredCompleted})
                                </button>
                                <button type="button"
                                    class="tvst-tickets-status-pill${activeStatus === 'in-progress' ? ' is-active' : ''}"
                                    onclick="setTicketsStatusFilter('in-progress')">
                                    En curso (${genreFilteredInProgress})
                                </button>
                            </div>
                            <span class="tvst-tickets-count-note">${visibleTickets.length} de ${ticketsData.allTickets.length}</span>
                        </div>
                    </div>
                ` : ''}
            </div>

            ${visibleTickets.length ? `
                <div class="tvst-tickets-grid">
                    ${visibleTickets.map((ticket) => {
                        const backdropUrl = ticket.backdrop || ticket.poster || '';
                        const hasBanner = Boolean(backdropUrl);
                        const metaParts = [`${ticket.watchedCount}/${ticket.totalReleased} películas`];
                        if (ticket.isCompleted) {
                            if (ticket.totalRuntimeLabel) metaParts.push(ticket.totalRuntimeLabel);
                            if (ticket.avgRatingLabel) metaParts.push(`${ticket.avgRatingLabel}★`);
                        } else {
                            metaParts.push(ticket.remainingCount === 1 ? 'Falta 1 entrega' : `Faltan ${ticket.remainingCount}`);
                        }
                        const pct = Math.min(100, Math.round((ticket.watchedCount / Math.max(1, ticket.totalReleased)) * 100));
                        return `
                            <button type="button"
                                class="tvst-ticket-stub${ticket.isCompleted ? ' is-issued' : ' is-in-progress'}"
                                onclick="openVintageTicketModal(${Number(ticket.id)})">
                                ${hasBanner ? `
                                    <div class="tvst-ticket-backdrop" style="background-image: url('${escapeHtml(safeUrl(backdropUrl))}');" aria-hidden="true"></div>
                                    <div class="tvst-ticket-scrim" aria-hidden="true"></div>
                                ` : ''}
                                <div class="tvst-ticket-stub-left">
                                    <span class="tvst-ticket-admit">ADMIT ONE</span>
                                    <span class="tvst-ticket-serial">${escapeHtml(ticket.serialCode)}</span>
                                </div>
                                <div class="tvst-ticket-tear" aria-hidden="true"></div>
                                <div class="tvst-ticket-stub-main">
                                    <span class="tvst-ticket-title">${escapeHtml(ticket.name)}</span>
                                    <span class="tvst-ticket-meta">${escapeHtml(metaParts.join(' · '))}</span>
                                    ${!ticket.isCompleted ? `
                                        <span class="tvst-ticket-progress-track">
                                            <span class="tvst-ticket-progress-fill" style="width:${pct}%"></span>
                                        </span>
                                    ` : ''}
                                </div>
                                ${ticket.isCompleted ? '<span class="tvst-ticket-ink-stamp">COMPLETADA</span>' : ''}
                            </button>
                        `;
                    }).join('')}
                </div>
            ` : `
                <p class="tvst-gamif-empty-msg">${isHydratingSagas
                    ? 'Analizando colecciones de tu videoteca…'
                    : (ticketsExpanded && (activeGenre !== 'all' || activeStatus !== 'all')
                        ? 'No hay colecciones que coincidan con los filtros seleccionados.'
                        : 'Completa sagas y colecciones de 2 o más películas para desbloquear tus colecciones.')}</p>
            `}
        </section>

        <section class="tvst-section-card tvst-gamif-rewards-card${rewardsExpanded ? ' is-expanded' : ''}">
            <div class="tvst-gamif-card-sticky-head${rewardsExpanded ? ' is-sticky' : ''}">
                <div class="tvst-gamif-section-head">
                    <div class="tvst-tickets-head-copy">
                        <h3 class="tvst-gamif-section-title">Recompensas</h3>
                        <p class="tvst-gamif-card-sub">${unlockedRewardsCount}/${totalRewardsCount} desbloqueadas</p>
                    </div>
                    ${hasMoreRewards ? renderGamifSectionToggleBtn(
                        rewardsExpanded,
                        'toggleRewardsExpanded',
                        'Ver todas las recompensas',
                        'Colapsar recompensas',
                        `${totalRewardsCount}`,
                    ) : ''}
                </div>
            </div>
            <div class="tvst-gamif-reward-group">
                <span class="tvst-gamif-group-label">Tema de la app</span>
                <div class="tvst-reward-grid">${themeCards}</div>
            </div>
            <div class="tvst-gamif-reward-group">
                <span class="tvst-gamif-group-label">Acabado de pósters</span>
                <div class="tvst-reward-grid">${posterCards}</div>
            </div>
        </section>

        <section id="wrapped-stats-section" class="tvst-section-card tvst-wrapped-section-card">
            <div class="tvst-gamif-section-head">
                <div class="tvst-tickets-head-copy">
                    <h3 class="tvst-gamif-section-title">Generador de Wrapped</h3>
                    <p class="tvst-gamif-card-sub">Crea tu tarjeta personalizada según tu nivel (Nv. ${summary.level})</p>
                </div>
                <button type="button" class="tvst-wrapped-trigger-btn" onclick="openWrappedGenerator({ focus: 'overview' })">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 16v-4"/><path d="M12 16V8"/><path d="M16 16v-6"/></svg>
                    <span>Generar Wrapped</span>
                </button>
            </div>
        </section>

        <section class="tvst-gamif-badges-section${badgesExpanded ? ' is-expanded' : ''}">
            <div class="tvst-gamif-badges-sticky${badgesExpanded ? ' is-sticky' : ''}">
                <div class="tvst-gamif-section-head">
                    <div class="tvst-tickets-head-copy">
                        <h3 class="tvst-lists-title">Insignias</h3>
                        <p class="tvst-gamif-card-sub">${unlockedCount}/${totalCount} conseguidas</p>
                    </div>
                    ${badgesHasToggle ? renderGamifSectionToggleBtn(
                        badgesExpanded,
                        'toggleAchievementsExpanded',
                        'Ver todas las insignias',
                        'Colapsar insignias',
                        `${filteredAchievements.length}`,
                    ) : ''}
                </div>
                <div class="tvst-gamif-badges-filters">
                    <div class="tvst-picker-type-pills" role="tablist" aria-label="Filtrar estado de logros">
                        <button type="button" class="tvst-picker-pill${filter === 'all' ? ' is-active' : ''}" onclick="setAchievementsFilter('all')">Todos</button>
                        <button type="button" class="tvst-picker-pill${filter === 'unlocked' ? ' is-active' : ''}" onclick="setAchievementsFilter('unlocked')">Conseguidos</button>
                        <button type="button" class="tvst-picker-pill${filter === 'locked' ? ' is-active' : ''}" onclick="setAchievementsFilter('locked')">Pendientes</button>
                    </div>
                    <div class="tvst-gamif-cat-row" role="tablist" aria-label="Filtrar categoría de logros">
                        ${categoryTabs.map(c => `
                            <button type="button"
                                class="tvst-gamif-cat-pill${category === c.id ? ' is-active' : ''}"
                                onclick="setAchievementsCategory('${c.id}')">${escapeHtml(c.label)}</button>
                        `).join('')}
                    </div>
                </div>
            </div>
            <div class="tvst-gamif-badges-grid">
                ${visibleAchievements.length
                    ? visibleAchievements.map((ach) => {
                        const unlockedAt = unlockedMap[ach.id];
                        const isUnlocked = Boolean(unlockedAt);
                        const rawCurrent = Math.max(0, Number(ach.value(metrics)) || 0);
                        const current = isUnlocked ? ach.target : Math.min(ach.target, rawCurrent);
                        const pct = Math.min(100, Math.round((current / ach.target) * 100));
                        const iconSvg = GAMIFICATION_BADGE_ICONS[ach.icon] || GAMIFICATION_BADGE_ICONS.trophy;
                        return `
                            <article class="tvst-badge-card${isUnlocked ? ' is-unlocked' : ' is-locked'}">
                                <div class="tvst-badge-icon">${iconSvg}</div>
                                <div class="tvst-badge-body">
                                    <div class="tvst-badge-head">
                                        <h4 class="tvst-badge-title">${escapeHtml(ach.title)}</h4>
                                        <span class="tvst-badge-xp">+${ach.xp} XP</span>
                                    </div>
                                    <p class="tvst-badge-desc">${escapeHtml(ach.desc)}</p>
                                    <div class="tvst-badge-foot">
                                        <div class="tvst-badge-track">
                                            <div class="tvst-badge-fill" style="width:${pct}%"></div>
                                        </div>
                                        <span class="tvst-badge-progress">${isUnlocked ? 'Completado' : `${current}/${ach.target}`}</span>
                                    </div>
                                </div>
                            </article>
                        `;
                    }).join('')
                    : `<p class="tvst-gamif-empty-msg">No hay logros en esta categoría todavía.</p>`}
            </div>
        </section>
    `;
}

// ============================================
// EXPORTACIONES
// ============================================

// Hacer funciones disponibles globalmente
window.App = {
    initApp,
    addMovie,
    addShow,
    removeMovie,
    removeShow,
    updateRating,
    updateStatus,
    toggleEpisode,
    toggleSeasonWatched,
    toggleEpisodeAndUpdateSeason,
    switchTab,
    switchSubTab,
    switchMoviesSubTab,
    switchProfileTab,
    switchSettingsSubTab,
    scrollToNowAnchor,
    switchDetailTab,
    openDetail,
    closeModal,
    removeContent,
    handleSearch,
    addItem,
    connectDrive,
    disconnectDrive,
    exportData,
    importData,
    handleImport,
    clearAllData,
};

// También exportar individualmente
window.switchTab = switchTab;
window.switchSubTab = switchSubTab;
window.switchMoviesSubTab = switchMoviesSubTab;
window.switchProfileTab = switchProfileTab;
window.switchSettingsSubTab = switchSettingsSubTab;
window.toggleProfileExpanded = toggleProfileExpanded;
window.renderProfileView = renderProfileView;
window.onProfileSearchInput = onProfileSearchInput;
window.clearProfileSearch = clearProfileSearch;
window.resetProfileFilters = resetProfileFilters;
window.loadFromDrive = loadFromDrive;
window.scrollToNowAnchor = scrollToNowAnchor;
window.switchDetailTab = switchDetailTab;
window.openDetail = openDetail;
window.openEpisodeDetail = openEpisodeDetail;
window.closeEpisodeModal = closeEpisodeModal;
window.navigateEpisode = navigateEpisode;
window.toggleEpisodeFromDetail = toggleEpisodeFromDetail;
window.toggleEpisodeSkippedFromDetail = toggleEpisodeSkippedFromDetail;
window.openPersonDetail = openPersonDetail;
window.closePersonModal = closePersonModal;
window.openDetailFromPerson = openDetailFromPerson;
window.handleCastImgError = handleCastImgError;
window.closeModal = closeModal;
window.removeContent = removeContent;
window.setPersonalRating = setPersonalRating;
window.setMoviesPendingSort = setMoviesPendingSort;
window.toggleMoviesPendingGenre = toggleMoviesPendingGenre;
window.toggleMoviesPendingPlatform = toggleMoviesPendingPlatform;
window.setMoviesPendingMaxRuntime = setMoviesPendingMaxRuntime;
window.toggleMoviesPendingFilters = toggleMoviesPendingFilters;
window.resetMoviesPendingFilters = resetMoviesPendingFilters;
window.pickRandomPendingMovie = pickRandomPendingMovie;
window.startEditCritica = startEditCritica;
window.saveItemCritica = saveItemCritica;
window.handleEpisodeRowKeydown = handleEpisodeRowKeydown;
window.toggleDetailMenu = toggleDetailMenu;
window.runDetailMenuAction = runDetailMenuAction;
window.closeDetailMenu = closeDetailMenu;
window.handleSearch = handleSearch;
window.clearExploreSearch = clearExploreSearch;
window.renderExplore = renderExplore;
window.addItem = addItem;
window.addFromDetail = addFromDetail;
window.connectDrive = connectDrive;
window.connectDriveFromGate = connectDriveFromGate;
window.continueWithoutDrive = continueWithoutDrive;
window.disconnectDrive = disconnectDrive;
window.exportData = exportData;
window.importData = importData;
window.openUniversalImportModal = openUniversalImportModal;
window.closeUniversalImportModal = closeUniversalImportModal;
window.openUniversalExportModal = openUniversalExportModal;
window.closeUniversalExportModal = closeUniversalExportModal;
window.handleImport = handleImport;
window.clearAllData = clearAllData;
window.createProfileList = createProfileList;
window.openListModal = openListModal;
window.closeListModal = closeListModal;
window.renameSelectedList = renameSelectedList;
window.deleteSelectedList = deleteSelectedList;
window.exportSelectedList = exportSelectedList;
window.removeItemFromList = removeItemFromList;
window.openDetailFromList = openDetailFromList;
window.onListItemClick = onListItemClick;
window.toggleListCoverPickMode = toggleListCoverPickMode;
window.setListCover = setListCover;
window.toggleFavorite = toggleFavorite;
window.toggleFavoriteFromHero = toggleFavoriteFromHero;
window.toggleFavoriteFromCard = toggleFavoriteFromCard;
window.onListSortChange = onListSortChange;
window.onProfilePlatformChange = onProfilePlatformChange;
window.openListPicker = openListPicker;
window.closeListPicker = closeListPicker;
window.toggleSelectedInList = toggleSelectedInList;
window.createListFromPicker = createListFromPicker;
window.toggleEpisode = toggleEpisode;
window.toggleEpisodeSkipped = toggleEpisodeSkipped;
window.toggleSeasonSkipped = toggleSeasonSkipped;
window.toggleMovieWatched = toggleMovieWatched;
window.toggleSeasonWatched = toggleSeasonWatched;
window.toggleSeasonAccordion = toggleSeasonAccordion;
window.toggleEpisodeAndUpdateSeason = toggleEpisodeAndUpdateSeason;
window.resolveAppDialog = resolveAppDialog;
window.updatePreference = updatePreference;
window.toggleSubscriptionPreference = toggleSubscriptionPreference;
window.clearTmdbCachesFromSettings = clearTmdbCachesFromSettings;
window.revealCurrentEpisodeSpoilers = revealCurrentEpisodeSpoilers;
window.getPreferredProviderCountry = getPreferredProviderCountry;
window.switchExploreTrendingTab = switchExploreTrendingTab;
window.playDetailTrailer = playDetailTrailer;
window.stopDetailTrailer = stopDetailTrailer;
window.jumpToDetailTrailer = jumpToDetailTrailer;
window.shiftUpcomingCalendarWeek = shiftUpcomingCalendarWeek;
window.selectUpcomingCalendarDate = selectUpcomingCalendarDate;
window.resetUpcomingCalendar = resetUpcomingCalendar;
window.jumpToUpcomingCalendarDate = jumpToUpcomingCalendarDate;
window.setSelectorFilter = setSelectorFilter;
window.spinSelectorPicker = spinSelectorPicker;
window.closeSelectorWinnerModal = closeSelectorWinnerModal;
window.openSelectorWinnerModal = openSelectorWinnerModal;
window.openDetailFromSelectorModal = openDetailFromSelectorModal;
window.discardFromSelectorModal = discardFromSelectorModal;
window.dismissSelectorWinnerToast = closeSelectorWinnerModal;
window.toggleSelectorSuggestions = toggleSelectorSuggestions;
window.onSelectorSearchInput = onSelectorSearchInput;
window.clearSelectorSearch = clearSelectorSearch;
window.addToSelectorFromSearch = addToSelectorFromSearch;
window.removeFromSelector = removeFromSelector;
window.clearSelectorItems = clearSelectorItems;
window.toggleItemInSelector = toggleItemInSelector;
window.toggleNotificationsPreference = toggleNotificationsPreference;
window.sendTestNotificationFromSettings = sendTestNotificationFromSettings;
window.getCachedShowEpisodesMap = getCachedShowEpisodesMap;
window.selectGamificationTheme = selectGamificationTheme;
window.selectPosterStyle = selectPosterStyle;
window.setAchievementsFilter = setAchievementsFilter;
window.setAchievementsCategory = setAchievementsCategory;
window.toggleAchievementsExpanded = toggleAchievementsExpanded;
window.toggleRewardsExpanded = toggleRewardsExpanded;
window.toggleTicketsExpanded = toggleTicketsExpanded;
window.toggleWrappedExpanded = toggleWrappedExpanded;
window.openWrappedSectionFromStats = openWrappedSectionFromStats;
window.openWrappedGenerator = openWrappedGenerator;
window.openWrappedCardModal = openWrappedCardModal;
window.setWrappedStudioPeriod = setWrappedStudioPeriod;
window.setWrappedStudioFocus = setWrappedStudioFocus;
window.setWrappedStudioStyle = setWrappedStudioStyle;
window.setWrappedStudioPalette = setWrappedStudioPalette;
window.selectWrappedBannerByKey = selectWrappedBannerByKey;
window.clearWrappedStudioBanner = clearWrappedStudioBanner;
window.pickRandomWrappedBanner = pickRandomWrappedBanner;
window.setWrappedBannerLayout = setWrappedBannerLayout;
window.onWrappedBannerSearchInput = onWrappedBannerSearchInput;
window.closeWrappedModal = closeWrappedModal;
window.copyWrappedImage = copyWrappedImage;
window.downloadWrappedImage = downloadWrappedImage;
window.shareWrappedImage = shareWrappedImage;
window.setTicketsGenreFilter = setTicketsGenreFilter;
window.setTicketsStatusFilter = setTicketsStatusFilter;
window.recheckVintageSagas = recheckVintageSagas;
window.openVintageTicketModal = openVintageTicketModal;
window.closeCollectibleModal = closeCollectibleModal;
window.openCollectibleLibraryDetail = openCollectibleLibraryDetail;
window.addSagaPartFromTicket = addSagaPartFromTicket;
window.onGamificationToastClick = onGamificationToastClick;
window.AppState = AppState;
window.normalizeStatus = normalizeStatus;
window.normalizeStoredMovie = normalizeStoredMovie;
window.normalizeStoredShow = normalizeStoredShow;
window.normalizeStoredList = normalizeStoredList;
window.normalizeStoredSelectorItem = normalizeStoredSelectorItem;
window.normalizeDeletedIds = normalizeDeletedIds;
window.normalizeDeletedListIds = normalizeDeletedListIds;
window.normalizeDeletedSelectorKeys = normalizeDeletedSelectorKeys;
window.normalizePreferences = normalizePreferences;
window.normalizeGamificationState = normalizeGamificationState;
window.getPreferences = getPreferences;
window.getGamificationState = getGamificationState;
window.touchUpdatedAt = touchUpdatedAt;
window.isEpisodeAired = isEpisodeAired;
window.escapeHtml = escapeHtml;
window.invalidateTimelineCaches = invalidateTimelineCaches;
window.showToast = showToast;
window.triggerToastAction = triggerToastAction;
window.reconnectDriveFromBanner = reconnectDriveFromBanner;
window.resolveWatchedEpisodeModal = resolveWatchedEpisodeModal;
window.registerMovieRewatch = registerMovieRewatch;
window.toggleExploreFilters = toggleExploreFilters;
window.onExploreFilterChange = onExploreFilterChange;
window.toggleExploreSubsFilter = toggleExploreSubsFilter;
window.resetExploreFilters = resetExploreFilters;
window.onListSearchInput = onListSearchInput;
window.onListStatusFilterChange = onListStatusFilterChange;
window.mergeLibraries = mergeLibraries;
window.applyGamificationAppearance = applyGamificationAppearance;
window.clearItemTombstone = clearItemTombstone;
window.flushSaveLocalData = flushSaveLocalData;
window.saveLocalDataImmediate = saveLocalDataImmediate;
window.syncToDriveNow = syncToDriveNow;
window.evaluateGamification = evaluateGamification;
window.renderCurrentView = renderCurrentView;
window.getOrderedEpisodes = getOrderedEpisodes;
window.shouldIncludeSpecials = shouldIncludeSpecials;
window.nowIso = nowIso;
window.recordEpisodesWatched = recordEpisodesWatched;
window.refreshShowStatus = refreshShowStatus;
window.showConfirmDialog = showConfirmDialog;

function resetEpisodeChartState() {
    AppState.episodeChartState = {
        showId: null,
        expanded: false,
        selectedSeason: 'all',
        inspectedId: null,
        loading: false,
        error: '',
        touchArmedId: null,
    };
}

function getEpisodeChartDisplayMode() {
    const mode = getPreferences().episodeRatingsChartDisplay;
    if (mode === 'expanded' || mode === 'hidden') return mode;
    return 'collapsed';
}

function syncEpisodeChartStateForItem(item, options = {}) {
    if (!item || item.tipo !== 'tv') {
        resetEpisodeChartState();
        return AppState.episodeChartState;
    }
    const mode = getEpisodeChartDisplayMode();
    const cur = AppState.episodeChartState || {};
    if (options.forceReset || Number(cur.showId) !== Number(item.id_tmdb)) {
        AppState.episodeChartState = {
            showId: Number(item.id_tmdb),
            expanded: mode === 'expanded',
            selectedSeason: 'all',
            inspectedId: null,
            loading: false,
            error: '',
            touchArmedId: null,
        };
    }
    return AppState.episodeChartState;
}

function getChartSeasonsForShow(item) {
    return getChartSeasonsForShowCore(item, shouldIncludeSpecials());
}

function checkSeasonsRatingsReady(showId, seasons) {
    if (typeof seasonDetailsCache === 'undefined') return false;
    const hasRatingsCheck = typeof window.seasonPayloadHasRatings === 'function'
        ? window.seasonPayloadHasRatings
        : (d) => Boolean(d && Array.isArray(d.episodes) && (!d.episodes.length || d.episodes.every(ep => Object.prototype.hasOwnProperty.call(ep, 'vote_average'))));

    return seasons.every((season) => {
        const cached = seasonDetailsCache.get(`${showId}:${season.numero}`);
        return Boolean(cached && hasRatingsCheck(cached));
    });
}

function refreshEpisodeRatingsChartSection() {
    const root = document.getElementById('episode-ratings-chart-root');
    const item = AppState.selectedItem;
    if (!root || !item || item.tipo !== 'tv') return;
    const scrollWrap = root.querySelector('.tvst-epchart-scroll');
    const prevScrollLeft = scrollWrap ? scrollWrap.scrollLeft : 0;
    root.innerHTML = renderEpisodeRatingsChartSection(item);
    const nextScrollWrap = root.querySelector('.tvst-epchart-scroll');
    if (nextScrollWrap && prevScrollLeft > 0) {
        nextScrollWrap.scrollLeft = prevScrollLeft;
    }
}

async function ensureEpisodeChartDataLoaded(item, options = {}) {
    if (!item || item.tipo !== 'tv') return;
    const showId = Number(item.id_tmdb);
    const seasons = getChartSeasonsForShow(item);
    if (!seasons.length) return;

    const state = syncEpisodeChartStateForItem(item);
    if (!options.force && checkSeasonsRatingsReady(showId, seasons)) {
        state.loading = false;
        state.error = '';
        return;
    }
    if (state.loading) return;

    state.loading = true;
    state.error = '';
    refreshEpisodeRatingsChartSection();

    try {
        const seasonNums = seasons.map(s => Number(s.numero)).filter(n => Number.isFinite(n));
        if (typeof getSeasonsBatch === 'function') {
            await getSeasonsBatch(showId, seasonNums, { requireRatings: true });
        }
        invalidateOrderedEpisodesCache(showId);
        if (AppState.selectedItem?.tipo === 'tv' && Number(AppState.selectedItem.id_tmdb) === showId) {
            state.loading = false;
            state.error = '';
            refreshEpisodeRatingsChartSection();
        }
    } catch (error) {
        console.warn('[App] Error cargando valoraciones de episodios:', error);
        if (AppState.selectedItem?.tipo === 'tv' && Number(AppState.selectedItem.id_tmdb) === showId) {
            state.loading = false;
            state.error = 'No se pudieron cargar las calificaciones de TMDB.';
            refreshEpisodeRatingsChartSection();
        }
    }
}

function toggleEpisodeRatingsChart(showId) {
    const item = AppState.selectedItem;
    if (!item || item.tipo !== 'tv' || Number(item.id_tmdb) !== Number(showId)) return;
    const state = syncEpisodeChartStateForItem(item);
    state.expanded = !state.expanded;
    state.touchArmedId = null;
    if (state.expanded) {
        const seasons = getChartSeasonsForShow(item);
        if (seasons.length && !checkSeasonsRatingsReady(Number(showId), seasons)) {
            void ensureEpisodeChartDataLoaded(item);
        }
    }
    refreshEpisodeRatingsChartSection();
}

function selectEpisodeChartSeason(showId, seasonKey) {
    const item = AppState.selectedItem;
    if (!item || item.tipo !== 'tv' || Number(item.id_tmdb) !== Number(showId)) return;
    const state = syncEpisodeChartStateForItem(item);
    state.selectedSeason = seasonKey === 'all' ? 'all' : Number(seasonKey);
    state.inspectedId = null;
    state.touchArmedId = null;
    refreshEpisodeRatingsChartSection();
}

function retryEpisodeRatingsChart(showId) {
    const item = AppState.selectedItem;
    if (!item || item.tipo !== 'tv' || Number(item.id_tmdb) !== Number(showId)) return;
    const state = syncEpisodeChartStateForItem(item);
    state.error = '';
    void ensureEpisodeChartDataLoaded(item, { force: true });
}

function buildEpisodeChartDataset(item, selectedSeason = 'all') {
    return buildEpisodeChartDatasetCore(item, selectedSeason, {
        shows: AppState.shows,
        includeSpecials: shouldIncludeSpecials(),
        spoilerFree: isSpoilerFreeEnabled(),
        getSeasonDetails: (showId, seasonNum) => (typeof seasonDetailsCache !== 'undefined'
            ? seasonDetailsCache.get(`${showId}:${seasonNum}`)
            : null),
    });
}

function renderEpisodeChartInspectorMarkup(dataset, inspectedId, showId) {
    const point = dataset.points.find(p => p.id === inspectedId);
    if (!point) {
        const hint = dataset.spoilerFree
            ? 'Toca o pasa el cursor por un punto. Los episodios no vistos permanecen ocultos.'
            : 'Toca o pasa el cursor por un punto para ver el detalle del episodio.';
        return `<p class="tvst-epchart-inspector-empty">${escapeHtml(hint)}</p>`;
    }

    const titleText = point.masked
        ? 'Episodio oculto (Sin spoilers)'
        : point.name;
    const scoreText = point.masked
        ? 'Nota oculta'
        : (point.rating !== null ? `★ ${point.rating.toFixed(1)}` : 'Sin nota');
    const votesText = point.masked ? '' : formatChartVotes(point.votes);
    const statusBadge = !point.masked && point.isBest
        ? '<span class="tvst-epchart-tag is-best">Mejor</span>'
        : (!point.masked && point.isWorst ? '<span class="tvst-epchart-tag is-worst">Peor</span>' : '');

    return `
        <div class="tvst-epchart-inspector-main">
            <div class="tvst-epchart-inspector-top">
                <span class="tvst-epchart-inspector-code">${escapeHtml(point.code)}</span>
                <span class="tvst-epchart-inspector-title">${escapeHtml(titleText)}</span>
                ${statusBadge}
            </div>
            <div class="tvst-epchart-inspector-meta">
                <span class="${point.masked ? 'is-masked' : (point.isBest ? 'is-best' : (point.isWorst ? 'is-worst' : 'is-score'))}">${escapeHtml(scoreText)}</span>
                ${votesText ? `<span aria-hidden="true">·</span><span>${escapeHtml(votesText)}</span>` : ''}
                ${point.consumed ? '<span aria-hidden="true">·</span><span class="is-watched">Visto</span>' : ''}
            </div>
        </div>
        <button type="button" class="tvst-epchart-open-btn" onclick="openEpisodeDetail(${showId}, '${escapeHtml(point.id)}')">Ver episodio</button>
    `;
}

function updateEpisodeChartInspectorDom(showId, episodeId) {
    const item = AppState.selectedItem;
    if (!item || item.tipo !== 'tv' || Number(item.id_tmdb) !== Number(showId)) return;
    const state = syncEpisodeChartStateForItem(item);
    state.inspectedId = episodeId;

    const dataset = buildEpisodeChartDataset(item, state.selectedSeason);
    const inspectorEl = document.getElementById(`tvst-epchart-inspector-${showId}`);
    if (inspectorEl) {
        inspectorEl.innerHTML = renderEpisodeChartInspectorMarkup(dataset, episodeId, showId);
    }

    const root = document.getElementById('episode-ratings-chart-root');
    if (!root) return;
    const svg = root.querySelector('.tvst-epchart-svg');
    if (!svg) return;

    const nodes = svg.querySelectorAll('.tvst-chart-node');
    let activeX = null;
    nodes.forEach((node) => {
        const match = node.getAttribute('data-ep-id') === episodeId;
        node.classList.toggle('is-active', match);
        if (match) {
            activeX = node.getAttribute('data-x');
        }
    });

    const crosshair = svg.querySelector('.tvst-chart-crosshair');
    if (crosshair) {
        if (activeX !== null) {
            crosshair.setAttribute('x1', activeX);
            crosshair.setAttribute('x2', activeX);
            crosshair.classList.remove('hidden');
        } else {
            crosshair.classList.add('hidden');
        }
    }
}

function onEpisodeChartPointEnter(event, showId, episodeId) {
    if (event?.pointerType === 'touch') return;
    updateEpisodeChartInspectorDom(showId, episodeId);
}

function onEpisodeChartPointFocus(showId, episodeId) {
    updateEpisodeChartInspectorDom(showId, episodeId);
}

function onEpisodeChartPointClick(event, showId, episodeId) {
    const item = AppState.selectedItem;
    if (!item || item.tipo !== 'tv' || Number(item.id_tmdb) !== Number(showId)) return;
    const state = syncEpisodeChartStateForItem(item);
    const isTouchLike = event?.pointerType === 'touch'
        || (typeof window.matchMedia === 'function' && window.matchMedia('(hover: none) and (pointer: coarse)').matches && event?.pointerType !== 'mouse');

    if (isTouchLike) {
        if (state.touchArmedId === episodeId && state.inspectedId === episodeId) {
            state.touchArmedId = null;
            void openEpisodeDetail(showId, episodeId);
            return;
        }
        state.touchArmedId = episodeId;
        updateEpisodeChartInspectorDom(showId, episodeId);
        return;
    }

    updateEpisodeChartInspectorDom(showId, episodeId);
    void openEpisodeDetail(showId, episodeId);
}

function renderEpisodeRatingsSvg(dataset, state, showId) {
    const { points, avgRating } = dataset;
    const n = points.length;
    const padTop = 26;
    const plotHeight = 148;
    const padBottom = 34;
    const svgHeight = padTop + plotHeight + padBottom;
    const baselineY = padTop + plotHeight;
    const maskedY = baselineY - 6;

    const isAllView = state.selectedSeason === 'all';
    const padX = 24;
    const stepX = n <= 10 ? 34 : n <= 18 ? 28 : n <= 40 ? 22 : 18;
    const svgWidth = Math.max(300, padX * 2 + Math.max(0, n - 1) * stepX);

    const xOf = (idx) => {
        if (n <= 1) return svgWidth / 2;
        return padX + idx * ((svgWidth - padX * 2) / (n - 1));
    };
    const yOf = (rating) => {
        const clamped = Math.max(0, Math.min(10, Number(rating) || 0));
        return padTop + ((10 - clamped) / 10) * plotHeight;
    };

    const yTicks = [10, 8, 6, 4, 2, 0];
    const gradId = `tvst-epchart-grad-${showId}-${String(state.selectedSeason).replace(/[^a-z0-9_-]/gi, '')}`;

    // Season bands & dividers for "Todas"
    let seasonDecorHtml = '';
    if (isAllView && n > 0) {
        const groups = [];
        points.forEach((p, idx) => {
            const last = groups[groups.length - 1];
            if (!last || last.seasonNumber !== p.seasonNumber) {
                groups.push({ seasonNumber: p.seasonNumber, startIdx: idx, endIdx: idx });
            } else {
                last.endIdx = idx;
            }
        });
        seasonDecorHtml = groups.map((g, gIdx) => {
            const xStart = gIdx === 0 ? 0 : (xOf(g.startIdx - 1) + xOf(g.startIdx)) / 2;
            const xEnd = gIdx === groups.length - 1 ? svgWidth : (xOf(g.endIdx) + xOf(g.endIdx + 1)) / 2;
            const centerX = (xStart + xEnd) / 2;
            const label = g.seasonNumber === 0 ? 'Esp.' : `T${g.seasonNumber}`;
            const bandClass = gIdx % 2 === 1 ? 'tvst-chart-season-band' : 'tvst-chart-season-band-alt';
            const divider = gIdx > 0
                ? `<line x1="${xStart.toFixed(1)}" y1="${padTop}" x2="${xStart.toFixed(1)}" y2="${(baselineY + 18).toFixed(1)}" class="tvst-chart-season-divider" />`
                : '';
            const bandW = Math.max(0, xEnd - xStart);
            return `
                <rect x="${xStart.toFixed(1)}" y="${padTop}" width="${bandW.toFixed(1)}" height="${plotHeight}" class="${bandClass}" />
                ${divider}
                ${bandW >= 20 ? `<text x="${centerX.toFixed(1)}" y="${(baselineY + 21).toFixed(1)}" text-anchor="middle" class="tvst-chart-x-season-label">${escapeHtml(label)}</text>` : ''}
            `;
        }).join('');
    } else if (n > 0) {
        const labelStep = n <= 14 ? 1 : n <= 26 ? 2 : n <= 50 ? 5 : 10;
        seasonDecorHtml = points.map((p, idx) => {
            const showTick = idx === 0 || idx === n - 1 || p.episodeNumber % labelStep === 0;
            if (!showTick) return '';
            const cx = xOf(idx);
            return `<text x="${cx.toFixed(1)}" y="${(baselineY + 21).toFixed(1)}" text-anchor="middle" class="tvst-chart-x-ep-label">E${p.episodeNumber}</text>`;
        }).join('');
    }

    // Horizontal grid lines
    const gridHtml = yTicks.map((val) => {
        const y = yOf(val);
        return `<line x1="0" y1="${y.toFixed(1)}" x2="${svgWidth}" y2="${y.toFixed(1)}" class="tvst-chart-grid-line${val === 0 ? ' is-base' : ''}" />`;
    }).join('');

    // Average line
    const avgHtml = avgRating > 0 ? (() => {
        const avgY = yOf(avgRating);
        return `
            <line x1="0" y1="${avgY.toFixed(1)}" x2="${svgWidth}" y2="${avgY.toFixed(1)}" class="tvst-chart-avg-line" />
            <text x="${(svgWidth - 6).toFixed(1)}" y="${Math.max(padTop + 10, avgY - 4).toFixed(1)}" text-anchor="end" class="tvst-chart-avg-label">Media ${avgRating.toFixed(1)}</text>
        `;
    })() : '';

    // Contiguous curve segments across unmasked rated episodes
    const runs = [];
    let currentRun = [];
    points.forEach((p, idx) => {
        if (!p.masked && p.rating !== null) {
            currentRun.push({ x: xOf(idx), y: yOf(p.rating) });
        } else if (currentRun.length) {
            runs.push(currentRun);
            currentRun = [];
        }
    });
    if (currentRun.length) runs.push(currentRun);

    const curvesHtml = runs.map((run) => {
        if (run.length < 2) return '';
        const lineD = buildMonotoneCurvePath(run, padTop, baselineY);
        const first = run[0];
        const last = run[run.length - 1];
        const areaD = `${lineD} L ${last.x.toFixed(1)} ${baselineY.toFixed(1)} L ${first.x.toFixed(1)} ${baselineY.toFixed(1)} Z`;
        return `
            <path d="${areaD}" fill="url(#${gradId})" class="tvst-chart-area" />
            <path d="${lineD}" class="tvst-chart-line" />
        `;
    }).join('');

    // Inspected point crosshair
    const inspectedIdx = points.findIndex(p => p.id === state.inspectedId);
    const crosshairX = inspectedIdx >= 0 ? xOf(inspectedIdx) : 0;
    const crosshairHtml = `<line x1="${crosshairX.toFixed(1)}" y1="${padTop}" x2="${crosshairX.toFixed(1)}" y2="${baselineY}" class="tvst-chart-crosshair${inspectedIdx >= 0 ? '' : ' hidden'}" />`;

    // Interactive points
    const nodesHtml = points.map((p, idx) => {
        const cx = xOf(idx);
        const hasVisibleScore = !p.masked && p.rating !== null;
        const cy = hasVisibleScore ? yOf(p.rating) : maskedY;
        const isActive = state.inspectedId === p.id;
        const dotR = (p.isBest || p.isWorst) ? 5.5 : (hasVisibleScore ? 3.8 : 3.2);
        const stateClasses = [
            'tvst-chart-node',
            p.masked ? 'is-masked' : (p.rating === null ? 'is-unrated' : 'is-rated'),
            p.consumed ? 'is-consumed' : '',
            p.isBest ? 'is-best' : '',
            p.isWorst ? 'is-worst' : '',
            isActive ? 'is-active' : '',
        ].filter(Boolean).join(' ');

        let callout = '';
        if (p.isBest && hasVisibleScore) {
            const labelY = cy - 11 < padTop + 10 ? cy + 17 : cy - 11;
            callout = `<text x="${cx.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" class="tvst-chart-peak-label is-best">Máx ${p.rating.toFixed(1)}</text>`;
        } else if (p.isWorst && hasVisibleScore) {
            const labelY = cy + 17 > baselineY - 4 ? cy - 11 : cy + 17;
            callout = `<text x="${cx.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" class="tvst-chart-peak-label is-worst">Mín ${p.rating.toFixed(1)}</text>`;
        }

        const ariaDesc = p.masked
            ? `${p.code}: Episodio oculto por modo sin spoilers`
            : `${p.code} ${p.name}: ${p.rating !== null ? p.rating.toFixed(1) : 'Sin nota'}`;

        return `
            <g class="${stateClasses}" data-ep-id="${escapeHtml(p.id)}" data-x="${cx.toFixed(1)}">
                ${(p.isBest || p.isWorst) ? `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="9.5" class="tvst-chart-halo" />` : ''}
                <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="7.5" class="tvst-chart-active-ring" />
                <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${dotR}" class="tvst-chart-dot" />
                ${callout}
                <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="15"
                    class="tvst-chart-hitbox"
                    tabindex="0"
                    role="button"
                    aria-label="${escapeHtml(ariaDesc)}"
                    onpointerenter="onEpisodeChartPointEnter(event, ${showId}, '${escapeHtml(p.id)}')"
                    onfocus="onEpisodeChartPointFocus(${showId}, '${escapeHtml(p.id)}')"
                    onclick="onEpisodeChartPointClick(event, ${showId}, '${escapeHtml(p.id)}')"
                    onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();onEpisodeChartPointClick(event, ${showId}, '${escapeHtml(p.id)}');}" />
            </g>
        `;
    }).join('');

    const yAxisLabelsHtml = yTicks.map((val) => {
        const topPct = (yOf(val) / svgHeight) * 100;
        return `<span class="tvst-epchart-y-tick" style="top:${topPct.toFixed(2)}%">${val}</span>`;
    }).join('');

    return `
        <div class="tvst-epchart-frame">
            <div class="tvst-epchart-y-axis" style="height:${svgHeight}px" aria-hidden="true">
                ${yAxisLabelsHtml}
            </div>
            <div class="tvst-epchart-scroll">
                <svg class="tvst-epchart-svg" width="${svgWidth}" height="${svgHeight}" viewBox="0 0 ${svgWidth} ${svgHeight}" role="img" aria-label="Gráfica de valoraciones por episodio">
                    <defs>
                        <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stop-color="var(--tvst-accent)" stop-opacity="0.24" />
                            <stop offset="100%" stop-color="var(--tvst-accent)" stop-opacity="0.01" />
                        </linearGradient>
                    </defs>
                    ${seasonDecorHtml}
                    ${gridHtml}
                    ${avgHtml}
                    ${crosshairHtml}
                    ${curvesHtml}
                    ${nodesHtml}
                </svg>
            </div>
        </div>
    `;
}

function renderEpisodeRatingsChartSection(item) {
    if (!item || item.tipo !== 'tv') return '';
    const displayMode = getEpisodeChartDisplayMode();
    if (displayMode === 'hidden') return '';

    const showId = Number(item.id_tmdb);
    const state = syncEpisodeChartStateForItem(item);
    const chevronDown = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>`;
    const chevronUp = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 15l-6-6-6 6"/></svg>`;
    const chartIcon = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18"/><path d="M7 14l4-4 4 3 5-6"/></svg>`;

    if (!state.expanded) {
        return `
            <div class="tvst-info-section tvst-epchart-section">
                <button type="button" class="tvst-epchart-toggle" aria-expanded="false" onclick="toggleEpisodeRatingsChart(${showId})">
                    <span class="tvst-epchart-toggle-label">
                        ${chartIcon}
                        <span>Calificaciones por episodio</span>
                    </span>
                    <span class="tvst-epchart-toggle-action">
                        <span>Ampliar</span>
                        ${chevronDown}
                    </span>
                </button>
            </div>
        `;
    }

    const seasons = getChartSeasonsForShow(item);
    if (!seasons.length) {
        return `
            <div class="tvst-info-section tvst-epchart-section">
                <button type="button" class="tvst-epchart-toggle is-expanded" aria-expanded="true" onclick="toggleEpisodeRatingsChart(${showId})">
                    <span class="tvst-epchart-toggle-label">${chartIcon}<span>Calificaciones por episodio</span></span>
                    <span class="tvst-epchart-toggle-action"><span>Ocultar</span>${chevronUp}</span>
                </button>
                <div class="tvst-epchart-panel">
                    <p class="tvst-epchart-empty">No hay temporadas disponibles para esta serie.</p>
                </div>
            </div>
        `;
    }

    const ready = checkSeasonsRatingsReady(showId, seasons);
    if (!ready && !state.error) {
        if (!state.loading) {
            queueMicrotask(() => {
                if (AppState.selectedItem?.tipo === 'tv' && Number(AppState.selectedItem.id_tmdb) === showId) {
                    void ensureEpisodeChartDataLoaded(AppState.selectedItem);
                }
            });
        }
        return `
            <div class="tvst-info-section tvst-epchart-section">
                <button type="button" class="tvst-epchart-toggle is-expanded" aria-expanded="true" onclick="toggleEpisodeRatingsChart(${showId})">
                    <span class="tvst-epchart-toggle-label">${chartIcon}<span>Calificaciones por episodio</span></span>
                    <span class="tvst-epchart-toggle-action"><span>Ocultar</span>${chevronUp}</span>
                </button>
                <div class="tvst-epchart-panel">
                    <div class="tvst-epchart-skeleton" aria-busy="true" aria-label="Cargando gráfica de calificaciones">
                        <div class="tvst-epchart-skel-line"></div>
                        <div class="tvst-epchart-skel-canvas"></div>
                        <p class="tvst-epchart-loading-text">Cargando valoraciones de TMDB…</p>
                    </div>
                </div>
            </div>
        `;
    }

    if (state.error) {
        return `
            <div class="tvst-info-section tvst-epchart-section">
                <button type="button" class="tvst-epchart-toggle is-expanded" aria-expanded="true" onclick="toggleEpisodeRatingsChart(${showId})">
                    <span class="tvst-epchart-toggle-label">${chartIcon}<span>Calificaciones por episodio</span></span>
                    <span class="tvst-epchart-toggle-action"><span>Ocultar</span>${chevronUp}</span>
                </button>
                <div class="tvst-epchart-panel">
                    <div class="tvst-epchart-error">
                        <p>${escapeHtml(state.error)}</p>
                        <button type="button" class="tvst-epchart-retry-btn" onclick="retryEpisodeRatingsChart(${showId})">Reintentar</button>
                    </div>
                </div>
            </div>
        `;
    }

    const dataset = buildEpisodeChartDataset(item, state.selectedSeason);
    const { seasonTabs, points, visibleRated, avgRating, bestEp, worstEp, spoilerFree, maskedCount } = dataset;

    let metricsHtml = '';
    if (visibleRated.length) {
        const parts = [
            `<span>Media <strong>${avgRating.toFixed(1)}</strong></span>`,
            bestEp ? `<span class="tvst-epchart-metric-best">Mejor ${escapeHtml(bestEp.code)} (${bestEp.rating.toFixed(1)})</span>` : '',
            worstEp ? `<span class="tvst-epchart-metric-worst">Peor ${escapeHtml(worstEp.code)} (${worstEp.rating.toFixed(1)})</span>` : '',
            `<span>${visibleRated.length} puntuados</span>`,
        ].filter(Boolean);
        metricsHtml = parts.join('<span aria-hidden="true"> · </span>');
    } else if (spoilerFree && maskedCount > 0) {
        metricsHtml = `<span>${maskedCount} episodios ocultos por Modo sin spoilers</span>`;
    } else {
        metricsHtml = '<span>Sin valoraciones disponibles todavía</span>';
    }

    const tabsHtml = `
        <div class="tvst-epchart-seasons" role="tablist" aria-label="Filtrar gráfica por temporada">
            ${seasonTabs.map((tab) => {
                const isActive = String(state.selectedSeason) === String(tab.key);
                return `<button type="button" role="tab" aria-selected="${isActive ? 'true' : 'false'}" class="tvst-epchart-season-btn${isActive ? ' is-active' : ''}" onclick="selectEpisodeChartSeason(${showId}, '${escapeHtml(tab.key)}')">${escapeHtml(tab.label)}</button>`;
            }).join('')}
        </div>
    `;

    const hasAnyRenderablePoints = points.length > 0 && (visibleRated.length > 0 || (spoilerFree && maskedCount > 0));

    return `
        <div class="tvst-info-section tvst-epchart-section">
            <button type="button" class="tvst-epchart-toggle is-expanded" aria-expanded="true" onclick="toggleEpisodeRatingsChart(${showId})">
                <span class="tvst-epchart-toggle-label">${chartIcon}<span>Calificaciones por episodio</span></span>
                <span class="tvst-epchart-toggle-action"><span>Ocultar</span>${chevronUp}</span>
            </button>
            <div class="tvst-epchart-panel">
                <div class="tvst-epchart-metrics">${metricsHtml}</div>
                ${tabsHtml}
                ${hasAnyRenderablePoints ? `
                    ${renderEpisodeRatingsSvg(dataset, state, showId)}
                    <div id="tvst-epchart-inspector-${showId}" class="tvst-epchart-inspector">
                        ${renderEpisodeChartInspectorMarkup(dataset, state.inspectedId, showId)}
                    </div>
                    <div class="tvst-epchart-legend">
                        <span class="tvst-epchart-legend-item"><span class="tvst-epchart-dot-sample is-accent"></span>Curva de notas</span>
                        <span class="tvst-epchart-legend-item"><span class="tvst-epchart-dot-sample is-best"></span>Mejor episodio</span>
                        <span class="tvst-epchart-legend-item"><span class="tvst-epchart-dot-sample is-worst"></span>Peor episodio</span>
                        ${spoilerFree && maskedCount > 0 ? '<span class="tvst-epchart-legend-item"><span class="tvst-epchart-dot-sample is-masked"></span>Oculto (sin spoilers)</span>' : ''}
                    </div>
                ` : `
                    <p class="tvst-epchart-empty">Esta serie aún no tiene suficientes calificaciones por episodio en TMDB.</p>
                `}
            </div>
        </div>
    `;
}

window.toggleEpisodeRatingsChart = toggleEpisodeRatingsChart;
window.selectEpisodeChartSeason = selectEpisodeChartSeason;
window.retryEpisodeRatingsChart = retryEpisodeRatingsChart;
window.onEpisodeChartPointEnter = onEpisodeChartPointEnter;
window.onEpisodeChartPointFocus = onEpisodeChartPointFocus;
window.onEpisodeChartPointClick = onEpisodeChartPointClick;

console.log('[App] app.js cargado');
