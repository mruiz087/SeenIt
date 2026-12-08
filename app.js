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
    VALID_COLOR_MODES,
    VALID_GAMIF_THEMES,
    VALID_POSTER_STYLES,
    PROVIDER_COUNTRIES,
    VALID_PROVIDER_COUNTRIES,
    FEATURED_PROVIDERS,
    PROVIDER_OTHER,
    DEFAULT_PREFERENCES,
    resolveColorMode,
    nowIso,
    normalizeStatus,
    normalizeProviderName,
    extractProviderTypes,
    itemNeedsWatchProvidersRefresh,
    getStreamingProviderNames,
    collectGroupedProviders,
    matchesGroupedPlatform,
    resolvePosterProviderBadge,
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
    MAX_CUSTOM_TAG_LENGTH,
    normalizeCustomTag,
    normalizeCustomTags,
    itemHasCustomTag,
    collectLibraryCustomTags,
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
import { formatChartVotes } from './src/core/episode-chart.js';
import { registerAppRuntime } from './src/app/runtime.js';
import { renderIncrementalGrid } from './src/app/incremental-grid.js';
import {
    initModalFocusManager,
    activateModalFocus,
    deactivateModalFocus,
    KNOWN_MODAL_IDS,
} from './src/app/focus-manager.js';
import {
    renderEpisodeRowsSkeleton,
    renderExploreTrendingSkeleton,
    renderExploreRowsSkeleton,
    renderDetailInfoSkeleton,
    renderDetailEpisodesSkeleton,
} from './src/app/skeletons.js';
import {
    extractDetailGenres,
    formatDetailHeaderGenres,
    renderDetailReleaseDateMarkup,
    translateGenreToSpanish,
} from './src/core/detail-meta.js';
import {
    buildUserTasteProfile,
    buildExcludedIdSet,
    getCandidateMatchedPlatforms,
    formatRecommendationReason,
    rankCrossRecommendations,
} from './src/core/recommendations.js';
import {
    buildCompactSharedListPayload,
    encodeSharedListToken,
    buildSharedListUrl,
    parseImportedListData,
} from './src/core/shared-lists.js';
import { createProviderHydrationQueue } from './src/app/provider-queue.js';
import { reconcileKeyedChildren } from './src/app/dom-reconcile.js';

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
    profileSeriesTag: 'all',
    profileMoviesTag: 'all',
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
    moviesPendingTags: [],
    moviesPendingMaxRuntime: null,
    moviesPendingMySubsOnly: false,
    moviesPendingFiltersOpen: false,
    selectorFilter: 'all',
    selectorWinnerKey: null,
    selectorIsSpinning: false,
    selectorSuggestionsOpen: false,
    selectorRecsOpen: false,
    selectorSearchQuery: '',
    selectorSearchResults: [],
    selectorSearchLoading: false,
    lastSearchResults: [],
    exploreTrendingTab: 'tv',
    trendingCache: { tv: [], movie: [] },
    forYouCache: { tv: null, movie: null },
    activeSharedListImport: null,
    exploreFilters: { platform: '', platformKey: '', subsOnly: false, genre: '', genreKey: '', year: '', minRating: '', sort: 'popularity' },
    exploreFiltersOpen: false,
    exploreGenresCache: {},
    exploreProvidersCache: {},
    exploreProviderIdsByOption: {},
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
    libraryRevision: 0,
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
const DRIVE_CONNECTED_STORAGE_KEY = 'seenit_drive_connected';
const LEGACY_DATA_KEY = 'seenit_data';
const IDB_META_STORAGE_PREFIX = 'seenit_idb_meta__';
const PENDING_SYNC_STORAGE_PREFIX = 'seenit_pending_drive_sync';
const INITIAL_URL_HASH = typeof window !== 'undefined' ? String(window.location.hash || '') : '';

let appInitialized = false;
let syncToDriveTimeout = null;
let syncFlushBound = false;
let saveLocalDataTimeout = null;
let saveLocalFlushBound = false;
let silentDriveReconnectBound = false;
let lastSilentReconnectAttemptAt = 0;
let silentReconnectInFlight = null;
let profileSearchDebounceTimer = null;
let moviesPendingSearchDebounceTimer = null;
let isApplyingHashRoute = false;
let activeToastActionCallback = null;
let activeWatchedEpisodeResolve = null;
let forceAccountPickerOnNextConnect = false;
let exploreRenderGen = 0;
let profileProviderHydrationGen = 0;
const lastLoadedModifiedByKey = new Map();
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

function getColorModePreference() {
    const mode = getPreferences().colorMode;
    return VALID_COLOR_MODES.has(mode) ? mode : 'auto';
}

function getResolvedColorMode() {
    return resolveColorMode(getColorModePreference());
}

function persistColorAppearanceCache(colorMode = getColorModePreference(), themeId = getPreferences().gamificationTheme || 'default') {
    try {
        localStorage.setItem('seenit_color_mode', VALID_COLOR_MODES.has(colorMode) ? colorMode : 'auto');
        localStorage.setItem('seenit_color_theme', VALID_GAMIF_THEMES.has(themeId) ? themeId : 'default');
    } catch (_) {
        /* ignore */
    }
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

function isPersistedDriveConnected() {
    try {
        return localStorage.getItem(DRIVE_CONNECTED_STORAGE_KEY) === '1';
    } catch (_) {
        return false;
    }
}

function setPersistedDriveConnected(connected) {
    try {
        if (connected) {
            localStorage.setItem(DRIVE_CONNECTED_STORAGE_KEY, '1');
        } else {
            localStorage.removeItem(DRIVE_CONNECTED_STORAGE_KEY);
        }
    } catch (_) { /* ignore */ }
}

function hasFreshPersistedDriveToken() {
    try {
        const raw = localStorage.getItem('seenit_drive_token');
        if (!raw) return false;
        const parsed = JSON.parse(raw);
        return Boolean(parsed?.accessToken && Number(parsed?.expiresAt) > (Date.now() + 60_000));
    } catch (_) {
        return false;
    }
}

function scheduleBootIdleTasks() {
    const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 800));
    idle(() => {
        prefetchTimelineSeasons()
            .then(() => scheduleNotifSyncToSw({ checkNow: true }))
            .catch(() => {});
        scheduleCollectibleMetaHydration();
        scheduleBackgroundProviderHydration();
        prefetchIdleModules();
    });
}

async function enterAppWithCachedDriveSession() {
    AppState.driveLoadOk = false;
    AppState.driveReady = true;
    updateDriveStatus(false);
    setDriveGateStatus('');
    setDriveGateVisible(false);
    updateSyncStatusBanner();

    await openInitialRouteAfterBoot();
    applyGamificationAppearance();
    scheduleSyncMobileChromeHeights();
    initPwaNotificationLifecycle();
    handlePendingNotificationOpenFromUrl();
    scheduleBootIdleTasks();
}

/**
 * Inicializa la aplicación (Drive-first con bypass automático si hay conexión guardada)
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
        if (typeof window.setDriveCacheNamespace === 'function') {
            window.setDriveCacheNamespace(storedUser.id);
        }
        if (storedUser.email && typeof window.setDriveLoginHint === 'function') {
            window.setDriveLoginHint(storedUser.email);
        }
    }
    loadPendingDriveSync(AppState.driveUserId);
    syncRuntimeBridge();
    loadLocalData();
    await loadLocalDataAsync(AppState.driveUserId);
    setupEventListeners();
    bindSyncFlushListeners();
    bindSilentDriveReconnectHooks();
    updateSyncStatusBanner();

    const configError = getConfigSetupError();
    if (configError) {
        setDriveGateStatus('');
        setDriveGateVisible(true, configError);
        const btn = document.getElementById('btn-drive-gate-connect');
        if (btn) btn.disabled = true;
        console.warn('[App]', configError);
        return;
    }

    const persistedConnected = isPersistedDriveConnected() && Boolean(storedUser?.id);
    const hasFreshToken = hasFreshPersistedDriveToken();
    const shouldAutoBypassGate = persistedConnected || hasFreshToken;

    if (shouldAutoBypassGate) {
        setDriveGateStatus('');
        setDriveGateVisible(false);
    } else {
        setDriveGateVisible(true);
        setDriveGateStatus('Preparando…');
    }

    try {
        await initDriveService();
        console.log('[App] Drive service inicializado');
        setDriveGateStatus('');

        if (isAuthenticated()) {
            if (!shouldAutoBypassGate) {
                setDriveGateStatus('Cargando tu biblioteca…');
            }
            await enterAppAfterDrive();
        } else if (persistedConnected) {
            await enterAppWithCachedDriveSession();
        } else {
            updateDriveStatus(false);
            setDriveGateStatus('');
            setDriveGateVisible(true);
        }
    } catch (error) {
        console.warn('[App] No se pudo inicializar Drive service:', error);
        if (persistedConnected) {
            await enterAppWithCachedDriveSession();
            console.log('[App] Aplicación inicializada en modo local con sesión Drive en caché');
            return;
        }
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
        setPersistedDriveConnected(true);
        forceAccountPickerOnNextConnect = false;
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
        if (userId) {
            setPersistedDriveConnected(true);
            forceAccountPickerOnNextConnect = false;
        }
        const authLost = (typeof window.isAuthDriveError === 'function' && window.isAuthDriveError(error))
            || !(typeof isAuthenticated === 'function' && isAuthenticated());
        AppState.driveLoadOk = false;
        AppState.driveReady = true;
        updateDriveStatus(!authLost && Boolean(userId));
        setDriveGateStatus('');
        setDriveGateVisible(false);
        updateSyncStatusBanner();
        showToast(
            authLost
                ? 'Sesión de Drive caducada; cambios guardados localmente hasta reconectar'
                : 'No se pudo contactar con Drive; trabajando con tu copia local',
            'info',
        );
    }

    await openInitialRouteAfterBoot();
    applyGamificationAppearance();
    scheduleSyncMobileChromeHeights();
    initPwaNotificationLifecycle();
    handlePendingNotificationOpenFromUrl();
    scheduleBootIdleTasks();
}

async function continueWithoutDrive() {
    setDriveGateStatus('Iniciando en modo local…');
    setDriveGateVisible(false);
    loadLocalData();
    await loadLocalDataAsync();
    updateSyncStatusBanner();
    await openInitialRouteAfterBoot();
    applyGamificationAppearance();
    scheduleSyncMobileChromeHeights();
    initPwaNotificationLifecycle();
    handlePendingNotificationOpenFromUrl();
    setTimeout(() => {
        void syncNotificationsScheduleToSw({ checkNow: true });
    }, 900);
    const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 1200));
    idle(() => {
        prefetchIdleModules();
    });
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

    const authOptions = forceAccountPickerOnNextConnect
        ? { prompt: 'select_account', force: true }
        : {};

    try {
        if (typeof hasGoogleConfig === 'function' && !hasGoogleConfig()) {
            throw new Error('CONFIG_MISSING');
        }
        // Si GIS ya está listo, llamar authenticate() sin await previo para mantener
        // el gesto de usuario (user activation) y evitar bloqueo de popups en iframe.
        if (typeof isDriveServiceReady === 'function' && isDriveServiceReady()) {
            await authenticate(authOptions);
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
            await authenticate(authOptions);
        }
        setPersistedDriveConnected(true);
        forceAccountPickerOnNextConnect = false;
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
        if (typeof window.setDriveCacheNamespace === 'function') {
            window.setDriveCacheNamespace('');
        }
        if (typeof window.clearDriveLoginHint === 'function') {
            window.clearDriveLoginHint();
        }
        return;
    }
    const payload = {
        id: String(user.id),
        email: user.email || '',
        name: user.name || '',
    };
    localStorage.setItem(DRIVE_USER_STORAGE_KEY, JSON.stringify(payload));
    AppState.driveUserId = payload.id;
    if (typeof window.setDriveCacheNamespace === 'function') {
        window.setDriveCacheNamespace(payload.id);
    }
    if (payload.email && typeof window.setDriveLoginHint === 'function') {
        window.setDriveLoginHint(payload.email);
    }
}

function getDataStorageKey(userId = AppState.driveUserId) {
    if (userId) return `seenit_data__${userId}`;
    return LEGACY_DATA_KEY;
}

function getIdbMetaKey(storageKey) {
    return `${IDB_META_STORAGE_PREFIX}${storageKey}`;
}

function getStoredIdbMetaLastModified(storageKey) {
    try {
        return localStorage.getItem(getIdbMetaKey(storageKey)) || null;
    } catch (_) {
        return null;
    }
}

function setStoredIdbMetaLastModified(storageKey, iso) {
    if (!storageKey || !iso) return;
    try {
        localStorage.setItem(getIdbMetaKey(storageKey), String(iso));
    } catch (_) { /* ignore */ }
}

function removeLegacyLocalStorageBlob(storageKey) {
    if (!storageKey) return;
    try {
        localStorage.removeItem(storageKey);
    } catch (_) { /* ignore */ }
}

function migrateLegacyDataIfNeeded(userId) {
    if (!userId) return;
    const userKey = getDataStorageKey(userId);
    if (localStorage.getItem(userKey) || getStoredIdbMetaLastModified(userKey)) return;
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
    AppState.moviesPendingTags = [];
    AppState.profileSeriesTag = 'all';
    AppState.profileMoviesTag = 'all';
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

function applyParsedLocalData(data, storageKey = null) {
    AppState.movies = (data.movies || []).map(normalizeStoredMovie);
    AppState.shows = (data.shows || []).map(normalizeStoredShow);
    AppState.lists = (data.lists || []).map(normalizeStoredList);
    AppState.selectorItems = (data.selectorItems || []).map(normalizeStoredSelectorItem).filter(Boolean);
    AppState.deletedIds = normalizeDeletedIds(data.deletedIds);
    AppState.deletedListIds = normalizeDeletedListIds(data.deletedListIds);
    AppState.deletedSelectorKeys = normalizeDeletedSelectorKeys(data.deletedSelectorKeys);
    AppState.preferences = normalizePreferences(data.preferences);
    AppState.gamification = normalizeGamificationState(data.gamification);
    if (storageKey && data?.lastModified) {
        lastLoadedModifiedByKey.set(storageKey, data.lastModified);
    }
    evaluateGamification({ silent: true, skipSave: true });
    applyGamificationAppearance();
}

/**
 * Carga inicial síncrona de fallback desde localStorage si existe copia legacy/semilla.
 * La persistencia principal reside en IndexedDB y se restaura en loadLocalDataAsync().
 */
function loadLocalData(userId = AppState.driveUserId) {
    try {
        if (userId) migrateLegacyDataIfNeeded(userId);
        const key = getDataStorageKey(userId);
        const savedData = localStorage.getItem(key);
        if (savedData) {
            applyParsedLocalData(JSON.parse(savedData), key);
            console.log('[App] Datos locales cargados desde respaldo localStorage', key);
        } else {
            clearLibraryState();
        }
    } catch (error) {
        console.error('[App] Error cargando datos locales:', error);
    }
}

async function loadLocalDataAsync(userId = AppState.driveUserId) {
    try {
        const key = getDataStorageKey(userId);
        const rawLs = localStorage.getItem(key);
        let parsedLs = null;
        if (rawLs) {
            try {
                parsedLs = JSON.parse(rawLs);
            } catch (_) {
                parsedLs = null;
            }
        }
        const lsLastModified = parseModifiedMs(parsedLs?.lastModified);

        let idbData = await idbGet(key);
        if (!idbData && userId) {
            const legacyIdb = await idbGet(LEGACY_DATA_KEY);
            if (legacyIdb && typeof legacyIdb === 'object') {
                await idbSet(key, legacyIdb);
                idbData = legacyIdb;
            }
        }

        const idbLastModified = parseModifiedMs(idbData?.lastModified);

        if (parsedLs && (!idbData || lsLastModified > idbLastModified)) {
            applyParsedLocalData(parsedLs, key);
            const migrated = await idbSet(key, parsedLs);
            if (migrated) {
                setStoredIdbMetaLastModified(key, parsedLs.lastModified || nowIso());
                removeLegacyLocalStorageBlob(key);
                evictNonEssentialLocalStorage(key);
                console.log('[App] Datos migrados de localStorage a IndexedDB', key);
            }
            return;
        }

        if (idbData && typeof idbData === 'object') {
            applyParsedLocalData(idbData, key);
            if (idbData.lastModified) {
                setStoredIdbMetaLastModified(key, idbData.lastModified);
            }
            if (rawLs) {
                removeLegacyLocalStorageBlob(key);
                evictNonEssentialLocalStorage(key);
            }
            console.log('[App] Datos locales restaurados desde IndexedDB', key);
        }
    } catch (error) {
        console.warn('[App] Error cargando datos desde IndexedDB:', error);
    }
}

function evictNonEssentialLocalStorage(currentKey) {
    try { localStorage.removeItem('seenit_tmdb_seasons_v1'); } catch (_) { /* ignore */ }
    try { localStorage.removeItem('seenit_data_backup'); } catch (_) { /* ignore */ }
    try { localStorage.removeItem('seenit_saga_collections_v1'); } catch (_) { /* ignore */ }
    if (AppState.driveUserId && currentKey !== LEGACY_DATA_KEY) {
        try { localStorage.removeItem(LEGACY_DATA_KEY); } catch (_) { /* ignore */ }
    }
}

/**
 * Guarda datos principalmente en IndexedDB (asíncrono y sin límite de 5MB).
 * Solo usa localStorage como respaldo si IndexedDB no está disponible.
 */
function saveLocalDataImmediate() {
    AppState.libraryRevision = (Number(AppState.libraryRevision) || 0) + 1;
    const key = getDataStorageKey();
    const lastModified = nowIso();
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
        lastModified,
    };

    lastLoadedModifiedByKey.set(key, lastModified);
    setStoredIdbMetaLastModified(key, lastModified);

    void idbSet(key, data).then((savedToIdb) => {
        if (savedToIdb) {
            removeLegacyLocalStorageBlob(key);
            evictNonEssentialLocalStorage(key);
            return;
        }
        try {
            localStorage.setItem(key, JSON.stringify(data));
        } catch (error) {
            evictNonEssentialLocalStorage(key);
            try {
                localStorage.setItem(key, JSON.stringify(data));
            } catch (retryError) {
                console.warn('[App] No se pudo guardar respaldo localStorage:', retryError?.name || retryError);
            }
        }
    });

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
    AppState.libraryRevision = (Number(AppState.libraryRevision) || 0) + 1;
    bindSaveLocalFlushListeners();
    clearTimeout(saveLocalDataTimeout);
    saveLocalDataTimeout = setTimeout(() => {
        saveLocalDataTimeout = null;
        saveLocalDataImmediate();
    }, SAVE_LOCAL_DEBOUNCE_MS);
}

function getStoredLastModified(userId = AppState.driveUserId) {
    const key = getDataStorageKey(userId);
    const inMemory = lastLoadedModifiedByKey.get(key);
    if (inMemory) return inMemory;
    const meta = getStoredIdbMetaLastModified(key);
    if (meta) return meta;
    try {
        const raw = localStorage.getItem(key);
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
    pruneStaleTagFilters();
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
    pruneStaleTagFilters();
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
    deactivateModalFocus('episode-rewatch-modal');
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
        modal.classList.remove('hidden');
        activateModalFocus('episode-rewatch-modal', {
            initialFocusEl: repeatBtn,
            onClose: () => resolveWatchedEpisodeModal('cancel'),
        });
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
    const needsAuth = hasDriveAccount && !authed;
    const needsInitialSync = hasDriveAccount && authed && !AppState.driveLoadOk;
    const hasPendingSync = Boolean(AppState.pendingDriveSync && hasDriveAccount);

    if (!offline && !(hasDriveAccount && (hasPendingSync || needsAuth || needsInitialSync))) {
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
    } else if (needsAuth) {
        banner.classList.remove('is-offline');
        textEl.textContent = hasPendingSync
            ? 'Cambios pendientes por subir a Drive · sesión caducada'
            : 'Sesión de Drive caducada · reconecta para sincronizar';
        actionBtn.textContent = 'Reconectar';
        actionBtn.classList.remove('hidden');
    } else {
        banner.classList.remove('is-offline');
        textEl.textContent = needsInitialSync
            ? 'Sincronización con Drive pendiente de reintento'
            : 'Cambios locales pendientes de subir a Drive';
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
        if (typeof isAuthenticated === 'function' && isAuthenticated()) {
            if (!AppState.driveLoadOk) {
                await loadFromDrive({ silent: true });
            }
            if (AppState.pendingDriveSync || AppState.driveLoadOk) {
                await syncToDriveNow({ skipGateOnAuthError: true });
            }
            if (!AppState.pendingDriveSync && AppState.driveLoadOk) {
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
        setPersistedDriveConnected(true);
        forceAccountPickerOnNextConnect = false;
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

async function attemptSilentDriveRecovery({ reloadIfNeeded = false } = {}) {
    if (silentReconnectInFlight) return silentReconnectInFlight;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    if (!isPersistedDriveConnected() || !AppState.driveUserId || forceAccountPickerOnNextConnect) {
        return false;
    }
    if (typeof window.trySilentTokenRefresh !== 'function') return false;

    const needsRenew = !(typeof isAuthenticated === 'function' && isAuthenticated())
        || (typeof window.isTokenNearExpiry === 'function' && window.isTokenNearExpiry());
    if (!needsRenew && AppState.driveLoadOk) return true;

    silentReconnectInFlight = (async () => {
        try {
            const ok = await window.trySilentTokenRefresh();
            if (!ok) return false;

            updateDriveStatus(true);
            if (reloadIfNeeded && !AppState.driveLoadOk) {
                try {
                    await loadFromDrive({ silent: true });
                } catch (_) { /* kept local */ }
            }
            if (AppState.pendingDriveSync && AppState.driveLoadOk) {
                await syncToDriveNow({ silent: true, skipGateOnAuthError: true });
            }
            updateSyncStatusBanner();
            return true;
        } finally {
            silentReconnectInFlight = null;
        }
    })();

    return silentReconnectInFlight;
}

function bindSilentDriveReconnectHooks() {
    if (silentDriveReconnectBound || typeof document === 'undefined') return;
    silentDriveReconnectBound = true;

    const onUserGesture = (event) => {
        if (!appInitialized || !AppState.driveUserId || !isPersistedDriveConnected()) return;
        if (forceAccountPickerOnNextConnect) return;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
        if (event?.target?.closest?.('#btn-connect-drive, #btn-switch-drive-account, #btn-disconnect-drive, #sync-status-banner-action, #btn-drive-gate-connect')) {
            return;
        }
        const now = Date.now();
        if ((now - lastSilentReconnectAttemptAt) < 10000) return;

        const authed = typeof isAuthenticated === 'function' && isAuthenticated();
        const nearExpiry = typeof window.isTokenNearExpiry === 'function' && window.isTokenNearExpiry();
        if (authed && !nearExpiry && AppState.driveLoadOk) return;

        lastSilentReconnectAttemptAt = now;
        void attemptSilentDriveRecovery({ reloadIfNeeded: !AppState.driveLoadOk });
    };

    document.addEventListener('pointerdown', onUserGesture, { capture: true, passive: true });
    document.addEventListener('keydown', onUserGesture, { capture: true, passive: true });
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

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return;
    }

    clearTimeout(syncToDriveTimeout);
    syncToDriveTimeout = setTimeout(async () => {
        if (!(typeof isAuthenticated === 'function' && isAuthenticated()) || !AppState.driveLoadOk) {
            const recovered = await attemptSilentDriveRecovery({ reloadIfNeeded: !AppState.driveLoadOk });
            if (!recovered) return;
        }
        void syncToDriveNow({ silent: true, skipGateOnAuthError: true });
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
        syncToDriveNow({ keepalive, silent: true, skipGateOnAuthError: true });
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

    if (!isAuthenticated()) {
        const recovered = await attemptSilentDriveRecovery({ reloadIfNeeded: !AppState.driveLoadOk });
        if (!recovered) {
            updateDriveStatus(false);
            setPendingDriveSync(true);
            if (!options.silent) {
                showToast('Guardado localmente. Reconecta Drive cuando quieras subir cambios.', 'info');
            }
            return;
        }
    }

    if (!AppState.driveLoadOk) {
        if (hasDriveAccount) setPendingDriveSync(true);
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
        } catch (_) { /* handled below */ }

        await saveUserData(buildDrivePayload(), { keepalive });
        setPendingDriveSync(false);
        updateDriveStatus(true);
        console.log('[App] Datos sincronizados con Drive');
    } catch (error) {
        console.error('[App] Error sincronizando con Drive:', error);
        setPendingDriveSync(true);
        const authErr = (typeof window.isAuthDriveError === 'function' && window.isAuthDriveError(error))
            || !(typeof isAuthenticated === 'function' && isAuthenticated());
        if (authErr) {
            updateDriveStatus(false);
        }
        updateSyncStatusBanner();
    } finally {
        AppState.isSyncing = false;
        if (AppState.syncDirty) {
            AppState.syncDirty = false;
            syncToDriveNow({ silent: true, skipGateOnAuthError: true });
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
    if (clean.toLowerCase().startsWith('share-list=')) return true;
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

        if (clean.toLowerCase().startsWith('share-list=')) {
            const rawToken = clean.slice('share-list='.length).trim();
            if (!document.getElementById('episode-modal')?.classList.contains('hidden')) closeEpisodeModal();
            if (!document.getElementById('person-modal')?.classList.contains('hidden')) closePersonModal();
            if (!document.getElementById('list-modal')?.classList.contains('hidden')) closeListModal();
            if (!document.getElementById('detail-modal')?.classList.contains('hidden')) closeModal();
            if (AppState.currentTab !== 'profile') {
                switchTab('profile', { skipHashSync: true });
            }
            await openSharedListPreviewFromToken(rawToken);
            return;
        }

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
                const canShowEpisodes = isItemAlreadyAdded('tv', mediaId);
                switchDetailTab(canShowEpisodes && parts[2] === 'episodes' ? 'episodes' : 'info');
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
        if (!document.getElementById('shared-list-modal')?.classList.contains('hidden')) closeSharedListModal();
        if (!document.getElementById('detail-modal')?.classList.contains('hidden')) closeModal();

        if (head === 'movies') {
            const sub = parts[1] === 'upcoming' ? 'upcoming' : 'pending-list';
            if (AppState.currentTab !== 'movies') {
                AppState.currentMoviesSubTab = sub;
                document.querySelectorAll('#content-movies .tvst-subnav-tab').forEach(btn => btn.classList.remove('is-active'));
                document.getElementById(`movies-subtab-${sub}`)?.classList.add('is-active');
                document.querySelectorAll('#content-movies .tvst-tab-panel').forEach(el => el.classList.add('hidden'));
                document.getElementById(`movies-subtab-content-${sub}`)?.classList.remove('hidden');
                switchTab('movies', { skipHashSync: true, preserveSubTab: true });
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
                switchTab('profile', { skipHashSync: true, preserveSubTab: true });
            } else {
                switchProfileTab(pTab);
            }
            return;
        }

        if (head === 'settings') {
            const sTab = ['general', 'guide', 'legal'].includes(parts[1]) ? parts[1] : 'general';
            syncSettingsSubTabDom(sTab);
            if (AppState.currentTab !== 'settings') {
                switchTab('settings', { skipHashSync: true, preserveSubTab: true });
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
                switchTab('series', { skipHashSync: true, preserveSubTab: true });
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
        const cleanRaw = INITIAL_URL_HASH.replace(/^#\/?/, '');
        const cleanHead = cleanRaw.split('/')[0].toLowerCase();
        const isModalRoute = ['tv', 'movie', 'person', 'list'].includes(cleanHead)
            || cleanRaw.toLowerCase().startsWith('share-list=');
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
 * Cierra todos los modales abiertos de la aplicación y restaura el estado
 */
function closeAllOpenModals() {
    if (typeof closeModal === 'function' && !document.getElementById('detail-modal')?.classList.contains('hidden')) {
        closeModal();
    }
    if (typeof closeEpisodeModal === 'function' && !document.getElementById('episode-modal')?.classList.contains('hidden')) {
        closeEpisodeModal();
    }
    if (typeof closePersonModal === 'function' && !document.getElementById('person-modal')?.classList.contains('hidden')) {
        closePersonModal();
    }
    if (typeof closeListModal === 'function' && !document.getElementById('list-modal')?.classList.contains('hidden')) {
        closeListModal();
    }
    if (typeof closeSharedListModal === 'function' && !document.getElementById('shared-list-modal')?.classList.contains('hidden')) {
        closeSharedListModal();
    }
    if (typeof closeListPicker === 'function' && !document.getElementById('list-picker-modal')?.classList.contains('hidden')) {
        closeListPicker();
    }
    if (typeof closeCollectibleModal === 'function' && !document.getElementById('collectible-modal')?.classList.contains('hidden')) {
        closeCollectibleModal();
    }
    if (typeof closeWrappedModal === 'function' && !document.getElementById('wrapped-modal')?.classList.contains('hidden')) {
        closeWrappedModal();
    }
    if (!document.getElementById('universal-import-modal')?.classList.contains('hidden')) {
        if (typeof window.closeUniversalImportModal === 'function') window.closeUniversalImportModal();
        else if (typeof closeUniversalImportModal === 'function') closeUniversalImportModal();
        else document.getElementById('universal-import-modal')?.classList.add('hidden');
    }
    if (!document.getElementById('universal-export-modal')?.classList.contains('hidden')) {
        if (typeof window.closeUniversalExportModal === 'function') window.closeUniversalExportModal();
        else if (typeof closeUniversalExportModal === 'function') closeUniversalExportModal();
        else document.getElementById('universal-export-modal')?.classList.add('hidden');
    }
    if (typeof closeSelectorWinnerModal === 'function' && !document.getElementById('selector-winner-modal')?.classList.contains('hidden')) {
        closeSelectorWinnerModal();
    }
    if (typeof resolveAppDialog === 'function' && !document.getElementById('app-dialog-modal')?.classList.contains('hidden')) {
        resolveAppDialog(null);
    }
    if (typeof resolveWatchedEpisodeModal === 'function' && !document.getElementById('episode-rewatch-modal')?.classList.contains('hidden')) {
        resolveWatchedEpisodeModal('cancel');
    }
    if (Array.isArray(KNOWN_MODAL_IDS)) {
        for (const id of KNOWN_MODAL_IDS) {
            const el = document.getElementById(id);
            if (el && !el.classList.contains('hidden')) {
                el.classList.add('hidden');
                deactivateModalFocus(id, { restoreFocus: false });
            }
        }
    }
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
        closeAllOpenModals();
    } finally {
        isApplyingHashRoute = prevApplying;
    }

    AppState.currentTab = tab;

    if (tab === 'series') {
        if (!options.preserveSubTab) {
            AppState.currentSubTab = 'pending-list';
            document.querySelectorAll('#content-series .tvst-subnav-tab').forEach(btn => btn.classList.remove('is-active'));
            document.getElementById('series-subtab-pending-list')?.classList.add('is-active');
            document.querySelectorAll('#content-series .tvst-tab-panel').forEach(el => el.classList.add('hidden'));
            document.getElementById('subtab-content-pending-list')?.classList.remove('hidden');
        }

        // Al entrar: historial oculto; la vista arranca en «Ver a continuación»
        AppState.timelineHistoryVisible['pending-list'] = 0;
        AppState.timelineHistoryVisible['upcoming'] = 4;
        window.__seenitHistoryLoadReady = false;
    } else if (tab === 'movies' && !options.preserveSubTab) {
        AppState.currentMoviesSubTab = 'pending-list';
        document.querySelectorAll('#content-movies .tvst-subnav-tab').forEach(btn => btn.classList.remove('is-active'));
        document.getElementById('movies-subtab-pending-list')?.classList.add('is-active');
        document.querySelectorAll('#content-movies .tvst-tab-panel').forEach(el => el.classList.add('hidden'));
        document.getElementById('movies-subtab-content-pending-list')?.classList.remove('hidden');
    } else if (tab === 'profile' && !options.preserveSubTab) {
        AppState.currentProfileTab = 'series';
        document.querySelectorAll('.tvst-profile-tab').forEach(btn => btn.classList.remove('is-active'));
        document.getElementById('profile-tab-series')?.classList.add('is-active');
        document.getElementById('profile-series-content')?.classList.remove('hidden');
        document.getElementById('profile-movies-content')?.classList.add('hidden');
        document.getElementById('profile-picker-content')?.classList.add('hidden');
        document.getElementById('profile-achievements-content')?.classList.add('hidden');
    } else if (tab === 'settings' && !options.preserveSubTab) {
        AppState.currentSettingsSubTab = 'general';
        syncSettingsSubTabDom('general');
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
        if (tab === 'profile' || tab === 'explore' || tab === 'movies') {
            setScrollTop(0, 'auto');
        } else if (tab === 'settings') {
            setScrollTop(0, 'auto');
            document.getElementById('content-settings')?.scrollTo?.({ top: 0, behavior: 'auto' });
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
    return renderMoviePosterCardsMarkup(movies, { showCountdown, showWatchToggle });
}

const RENT_BUY_ICON_SVG = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8h12l-1 12H7L6 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>';

let activeExploreProviderHydrationGen = 0;
const activeLibraryProviderHydrationKeys = new Set();

function getItemWatchProvidersForBadge(item, tipo) {
    const type = tipo === 'tv' ? 'tv' : 'movie';
    const idTmdb = Number(item?.id_tmdb);
    if (Array.isArray(item?.watch_providers) && item.watch_providers.length) {
        return item.watch_providers;
    }
    if (Number.isFinite(idTmdb) && idTmdb > 0) {
        const libItem = getLibraryItem(type, idTmdb);
        if (Array.isArray(libItem?.watch_providers) && libItem.watch_providers.length) {
            return libItem.watch_providers;
        }
        if (typeof window.getCachedWatchProviders === 'function') {
            const cached = window.getCachedWatchProviders(type, idTmdb);
            if (Array.isArray(cached) && cached.length) {
                return cached;
            }
        }
    }
    return Array.isArray(item?.watch_providers) ? item.watch_providers : [];
}

function renderPosterProviderBadgeMarkup(item, { tipo, variant = 'poster' } = {}) {
    const safeTipo = tipo === 'tv' ? 'tv' : 'movie';
    const providers = getItemWatchProvidersForBadge(item, safeTipo);
    const badge = resolvePosterProviderBadge({ watch_providers: providers }, getMySubscriptions());
    if (!badge) return '';

    if (badge.mode === 'streaming' && badge.primary) {
        const primary = badge.primary;
        const logoUrl = primary.logo_path && typeof window.getImageUrl === 'function'
            ? safeUrl(window.getImageUrl(primary.logo_path, 'w92'))
            : '';
        const initials = (primary.provider_name || '?')
            .replace(/[^A-Za-z0-9+]/g, '')
            .slice(0, 2)
            .toUpperCase() || '?';
        const namesList = badge.providers.map(entry => entry.provider_name).join(', ');
        const label = badge.extraCount > 0 ? `Streaming en ${namesList}` : `Streaming en ${primary.provider_name}`;
        const subClass = primary.subscribed ? ' is-subscribed' : '';
        const fallbackClass = logoUrl ? '' : ' is-fallback';
        const extraHtml = (badge.extraCount > 0 && variant !== 'compact')
            ? `<span class="tvst-poster-provider-more" aria-hidden="true">+${badge.extraCount}</span>`
            : '';

        return `<span class="tvst-poster-provider is-streaming${subClass}${fallbackClass}" data-provider-badge="streaming" data-provider-name="${escapeHtml(primary.provider_name)}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}">${logoUrl ? `<img class="tvst-poster-provider-logo" src="${escapeHtml(logoUrl)}" alt="" loading="lazy" onerror="const wrap=this.closest('.tvst-poster-provider');if(wrap){wrap.classList.add('is-fallback');}this.remove();">` : ''}<span class="tvst-poster-provider-fallback" aria-hidden="true">${escapeHtml(initials)}</span>${extraHtml}</span>`;
    }

    if (badge.mode === 'rent_buy') {
        const label = badge.providers?.length
            ? `Disponible en alquiler o compra (${badge.providers.join(', ')})`
            : 'Disponible en alquiler o compra';
        return `<span class="tvst-poster-provider is-rent-buy" data-provider-badge="rent-buy" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}">${RENT_BUY_ICON_SVG}</span>`;
    }

    return '';
}

function renderPosterProviderSlotMarkup(item, { tipo, variant = 'poster', placement = 'bottom-left' } = {}) {
    const safeTipo = tipo === 'tv' ? 'tv' : 'movie';
    const safeId = Number(item?.id_tmdb) || 0;
    const inner = renderPosterProviderBadgeMarkup(item, { tipo: safeTipo, variant });
    return `<div class="tvst-poster-provider-slot is-${escapeHtml(placement)} is-${escapeHtml(variant)}" data-provider-slot="${safeTipo}:${safeId}" data-provider-variant="${escapeHtml(variant)}">${inner}</div>`;
}

function updateProviderBadgeSlotsInDom(tipo, idTmdb, itemWithProviders) {
    const safeTipo = tipo === 'tv' ? 'tv' : 'movie';
    const safeId = Number(idTmdb) || 0;
    if (!safeId || typeof document === 'undefined') return;
    const slots = document.querySelectorAll(`[data-provider-slot="${safeTipo}:${safeId}"]`);
    slots.forEach((slot) => {
        const variant = slot.getAttribute('data-provider-variant') || 'poster';
        const nextHtml = renderPosterProviderBadgeMarkup(itemWithProviders, { tipo: safeTipo, variant });
        if (slot.innerHTML !== nextHtml) {
            slot.innerHTML = nextHtml;
        }
    });
    const subs = getPreferences().mySubscriptions || [];
    const providersKnown = Array.isArray(itemWithProviders?.watch_providers);
    const matchedPlatforms = getCandidateMatchedPlatforms(itemWithProviders, subs);

    if (subs.length > 0 && providersKnown && matchedPlatforms.length === 0) {
        const cachedItems = AppState.forYouCache?.[safeTipo]?.items;
        if (Array.isArray(cachedItems)) {
            const target = cachedItems.find(i => Number(i?.id_tmdb) === safeId);
            if (target) {
                target.watch_providers = itemWithProviders.watch_providers;
            }
        }
        const forYouSection = document.getElementById('explore-for-you-section');
        if (forYouSection) {
            const invalidCards = forYouSection.querySelectorAll(`[data-for-you-id="${safeTipo}:${safeId}"]`);
            if (invalidCards.length) {
                invalidCards.forEach(card => card.remove());
                const remaining = forYouSection.querySelectorAll('.tvst-for-you-card').length;
                if (remaining === 0) {
                    forYouSection.remove();
                } else {
                    const badgeEl = forYouSection.querySelector('.tvst-explore-section-badge');
                    if (badgeEl) {
                        badgeEl.textContent = `${remaining} ${remaining === 1 ? 'sugerencia' : 'sugerencias'}`;
                    }
                }
            }
        }
    }

    const reasonEls = document.querySelectorAll(`[data-for-you-reason="${safeTipo}:${safeId}"]`);
    if (reasonEls.length) {
        reasonEls.forEach((el) => {
            const seedTitle = el.getAttribute('data-seed-title') || '';
            const matchedGenresRaw = el.getAttribute('data-matched-genres') || '';
            const matchedGenres = matchedGenresRaw ? matchedGenresRaw.split('|').filter(Boolean) : [];
            const genresRaw = el.getAttribute('data-genres') || '';
            const genres = genresRaw ? genresRaw.split('|').filter(Boolean) : [];
            const onUserPlatform = matchedPlatforms.length > 0 || el.getAttribute('data-on-user-platform') === '1';
            const nextReason = formatRecommendationReason(itemWithProviders, {
                matchedPlatforms,
                onUserPlatform,
                seedTitle,
                matchedGenres,
                genres,
            });
            if (el.textContent !== nextReason) {
                el.textContent = nextReason;
            }
        });
    }
}

let providerHydrationQueueInstance = null;

function getProviderHydrationQueue() {
    if (providerHydrationQueueInstance) return providerHydrationQueueInstance;
    providerHydrationQueueInstance = createProviderHydrationQueue({
        mapPool,
        shouldSkipKey: (key) => failedProviderFetchKeys.has(key),
        fetchItemProviders: async (target) => {
            if (typeof window.getWatchProviders !== 'function') return false;
            const { tipo, idTmdb, key } = target;
            const libItem = getLibraryItem(tipo, idTmdb) || target.item;
            if (!libItem || !itemNeedsWatchProvidersRefresh(libItem)) return false;

            activeLibraryProviderHydrationKeys.add(key);
            try {
                const providers = await window.getWatchProviders(tipo, idTmdb);
                libItem.watch_providers = Array.isArray(providers) ? providers : [];
                failedProviderFetchKeys.delete(key);
                target.item = libItem;
                return true;
            } catch (_) {
                failedProviderFetchKeys.add(key);
                return false;
            } finally {
                activeLibraryProviderHydrationKeys.delete(key);
            }
        },
        onItemHydrated: (target) => {
            if (target?.item) {
                updateProviderBadgeSlotsInDom(target.tipo, target.idTmdb, target.item);
            }
        },
        onBatchComplete: ({ fetchedCount, tipoSet }) => {
            if (fetchedCount <= 0) return;
            saveLocalData();

            if (tipoSet.has('movie')
                && AppState.currentTab === 'movies'
                && AppState.currentMoviesSubTab === 'pending-list') {
                const pending = getMoviesPendingBaseList();
                renderMoviesPendingFilters(pending);
                if ((AppState.moviesPendingPlatforms || []).length > 0 || AppState.moviesPendingMySubsOnly) {
                    applyMoviesPendingFilters(pending);
                }
            }

            if (AppState.currentTab === 'profile') {
                populatePlatformFilters();
                if (tipoSet.has('tv') && AppState.profileSeriesPlatform !== 'all') {
                    paintProfileLibrary({ onlyLibrary: true, targetKind: 'series' });
                }
                if (tipoSet.has('movie') && AppState.profileMoviesPlatform !== 'all') {
                    paintProfileLibrary({ onlyLibrary: true, targetKind: 'movies' });
                }
            }
        },
    });
    return providerHydrationQueueInstance;
}

function enqueueProviderHydrationTargets(tipo, items = [], { limit = 20, priority = 'high' } = {}) {
    if (typeof window.getWatchProviders !== 'function') return 0;
    if (typeof hasTmdbConfig === 'function' && !hasTmdbConfig()) return 0;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return 0;

    const safeTipo = tipo === 'tv' ? 'tv' : 'movie';
    const seenIds = new Set();
    const targets = [];
    let cachedDirty = false;
    const maxCount = Math.max(0, Number(limit) || 0);

    for (const rawItem of items || []) {
        const idTmdb = Number(rawItem?.id_tmdb);
        if (!Number.isFinite(idTmdb) || idTmdb <= 0 || seenIds.has(idTmdb)) continue;
        seenIds.add(idTmdb);

        const libItem = getLibraryItem(safeTipo, idTmdb) || rawItem;
        const key = `${safeTipo}:${idTmdb}`;
        if (!itemNeedsWatchProvidersRefresh(libItem)) continue;
        if (failedProviderFetchKeys.has(key) || activeLibraryProviderHydrationKeys.has(key)) continue;

        const cached = typeof window.getCachedWatchProviders === 'function'
            ? window.getCachedWatchProviders(safeTipo, idTmdb)
            : null;
        if (Array.isArray(cached)) {
            libItem.watch_providers = cached;
            cachedDirty = true;
            updateProviderBadgeSlotsInDom(safeTipo, idTmdb, libItem);
            continue;
        }

        targets.push({ tipo: safeTipo, idTmdb, key, item: libItem });
        if (maxCount > 0 && targets.length >= maxCount) break;
    }

    if (cachedDirty) {
        saveLocalData();
    }
    if (!targets.length) return 0;
    return getProviderHydrationQueue().enqueue(targets, { priority });
}

function scheduleBackgroundProviderHydration() {
    if (typeof window.getWatchProviders !== 'function') return;
    if (typeof hasTmdbConfig === 'function' && !hasTmdbConfig()) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    const pendingMovies = (AppState.movies || []).filter(m => (
        itemNeedsWatchProvidersRefresh(m) && !failedProviderFetchKeys.has(`movie:${m.id_tmdb}`)
    ));
    const pendingShows = (AppState.shows || []).filter(s => (
        itemNeedsWatchProvidersRefresh(s) && !failedProviderFetchKeys.has(`tv:${s.id_tmdb}`)
    ));
    if (pendingMovies.length) {
        enqueueProviderHydrationTargets('movie', pendingMovies, { limit: pendingMovies.length, priority: 'idle' });
    }
    if (pendingShows.length) {
        enqueueProviderHydrationTargets('tv', pendingShows, { limit: pendingShows.length, priority: 'idle' });
    }
}

async function hydrateLibraryItemsProviderBadges(tipo, items = [], { limit = 20, priority = 'high' } = {}) {
    enqueueProviderHydrationTargets(tipo, items, { limit, priority });
}

async function hydrateExploreProviderBadges(items = [], { limit = 20 } = {}) {
    const gen = ++activeExploreProviderHydrationGen;
    if (typeof window.getWatchProviders !== 'function') return;
    if (typeof hasTmdbConfig === 'function' && !hasTmdbConfig()) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    const seenKeys = new Set();
    const targets = [];

    for (const item of items || []) {
        const tipo = item?.tipo === 'tv' ? 'tv' : 'movie';
        const idTmdb = Number(item?.id_tmdb);
        if (!Number.isFinite(idTmdb) || idTmdb <= 0) continue;
        const key = `${tipo}:${idTmdb}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);

        const libItem = getLibraryItem(tipo, idTmdb);
        if (libItem && !itemNeedsWatchProvidersRefresh(libItem)) continue;
        if (failedProviderFetchKeys.has(key)) continue;

        const cached = typeof window.getCachedWatchProviders === 'function'
            ? window.getCachedWatchProviders(tipo, idTmdb)
            : null;
        if (Array.isArray(cached)) continue;

        targets.push({ tipo, idTmdb, key });
        if (targets.length >= limit) break;
    }

    if (!targets.length) return;

    await mapPool(targets, 4, async ({ tipo, idTmdb, key }) => {
        if (gen !== activeExploreProviderHydrationGen) return;
        try {
            const providers = await window.getWatchProviders(tipo, idTmdb);
            if (gen !== activeExploreProviderHydrationGen) return;
            const normalizedProviders = Array.isArray(providers) ? providers : [];
            const libItem = getLibraryItem(tipo, idTmdb);
            if (libItem) {
                libItem.watch_providers = normalizedProviders;
            }
            updateProviderBadgeSlotsInDom(tipo, idTmdb, { watch_providers: normalizedProviders });
        } catch (_) {
            failedProviderFetchKeys.add(key);
        }
    });
}

function renderMoviePosterCardsMarkup(movies, { showCountdown = false, showWatchToggle = false } = {}) {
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
        const badgeSlot = renderPosterProviderSlotMarkup(movie, {
            tipo: 'movie',
            variant: 'poster',
            placement: showCountdown && countdown ? 'above-countdown' : 'bottom-left',
        });
        const innerPoster = `
            ${poster
                ? `<img src="${escapeHtml(poster)}" alt="${escapeHtml(movie.titulo || '')}">`
                : `<div class="tvst-poster-fallback">${UI_ICONS.film}</div>`}
            ${hasTmdbScore ? `<span class="tvst-poster-score is-tmdb">${UI_ICONS.starSm} ${tmdbScore.toFixed(1)}</span>` : ''}
            ${badgeSlot}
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

    if (AppState.currentTab === 'movies' && AppState.currentMoviesSubTab === 'pending-list') {
        const container = document.getElementById('movies-pending-list-container');
        const cardEl = !isCompleted ? container?.querySelector(`.tvst-poster-cell[data-tmdb-id="${Number(id_tmdb)}"]`) : null;
        if (cardEl && container) {
            cardEl.remove();
            const pending = getMoviesPendingBaseList();
            renderMoviesPendingFilters(pending);
            const remainingCards = container.querySelectorAll('.tvst-poster-cell').length;
            const filteredRemaining = pending.filter(movieMatchesPendingFilters).length;
            if (remainingCards === 0 || (filteredRemaining === 0 && pending.length > 0) || !pending.length) {
                applyMoviesPendingFilters(pending);
            }
            showToast(isCompleted ? 'Película marcada como pendiente' : 'Película marcada como vista', 'success');
            return;
        }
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
        const types = extractProviderTypes(provider);
        const existing = byName.get(key);
        if (!existing) {
            byName.set(key, {
                provider_name: canonical,
                logo_path: provider?.logo_path || null,
                isAdVariant,
                types: [...types],
            });
        } else {
            for (const type of types) {
                if (!existing.types.includes(type)) existing.types.push(type);
            }
            if ((!existing.logo_path && provider?.logo_path) || (existing.isAdVariant && !isAdVariant && provider?.logo_path)) {
                existing.logo_path = provider.logo_path;
                existing.isAdVariant = isAdVariant;
            }
        }
    }
    const typeRank = (item) => {
        if (item.types.includes('flatrate')) return 0;
        if (item.types.includes('rent')) return 1;
        if (item.types.includes('buy')) return 2;
        return 3;
    };
    return [...byName.values()]
        .map(({ provider_name, logo_path, types }) => ({ provider_name, logo_path, types }))
        .sort((a, b) => {
            const subDiff = Number(isSubscribedProvider(b.provider_name)) - Number(isSubscribedProvider(a.provider_name));
            if (subDiff !== 0) return subDiff;
            return typeRank(a) - typeRank(b);
        });
}

function groupWatchProvidersByCategory(rawProviders = []) {
    const normalized = getNormalizedDisplayProviders(rawProviders);
    if (!normalized.length) return [];

    const hasCategorized = normalized.some(p => p.types.length > 0);
    if (!hasCategorized) {
        return [{ key: 'legacy', label: 'Disponible en', providers: normalized }];
    }

    const categories = [
        { key: 'flatrate', label: 'Streaming' },
        { key: 'rent', label: 'Alquiler' },
        { key: 'buy', label: 'Compra' },
    ];
    const groups = [];
    for (const cat of categories) {
        const items = normalized.filter(p => p.types.includes(cat.key));
        if (items.length) {
            groups.push({ key: cat.key, label: cat.label, providers: items });
        }
    }
    const uncategorized = normalized.filter(p => p.types.length === 0);
    if (uncategorized.length) {
        groups.push({ key: 'other', label: 'Otros', providers: uncategorized });
    }
    return groups;
}

function isFeaturedProvider(name) {
    return FEATURED_PROVIDERS.includes(name);
}

function getMovieProviderNames(movie) {
    return getStreamingProviderNames(movie);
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

    const selectedTags = AppState.moviesPendingTags || [];
    if (selectedTags.length) {
        if (!selectedTags.some(tag => itemHasCustomTag(movie, tag))) return false;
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
    if ((AppState.moviesPendingTags || []).length) count += AppState.moviesPendingTags.length;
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
                <input type="text" inputmode="search" id="movies-pending-search" class="tvst-profile-search" placeholder="Buscar película, género, etiqueta o año…" autocomplete="off">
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
        else if (key === 'tag') toggleMoviesPendingTag(value);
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
    for (const t of (AppState.moviesPendingTags || [])) {
        pills.push(`<button type="button" class="tvst-active-chip" data-remove-active="tag" data-remove-value="${escapeHtml(t)}">${escapeHtml(t)} ${UI_ICONS.closeSm}</button>`);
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
    } else if (kind === 'tag') {
        const key = normalizeCustomTag(value).toLocaleLowerCase('es');
        AppState.moviesPendingTags = (AppState.moviesPendingTags || []).filter(
            t => normalizeCustomTag(t).toLocaleLowerCase('es') !== key,
        );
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
    AppState.moviesPendingTags = [];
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
            const existingQuickBtn = quickBar.querySelector('[data-my-subs-toggle]');
            const nextQuickText = `Solo mis plataformas (${mySubs.length})`;
            if (existingQuickBtn) {
                existingQuickBtn.classList.toggle('is-active', Boolean(AppState.moviesPendingMySubsOnly));
                if (existingQuickBtn.textContent !== nextQuickText) {
                    existingQuickBtn.textContent = nextQuickText;
                }
            } else {
                quickBar.innerHTML = `<button type="button" class="tvst-movies-quick-pill${AppState.moviesPendingMySubsOnly ? ' is-active' : ''}" data-my-subs-toggle="1">${nextQuickText}</button>`;
            }
        } else {
            AppState.moviesPendingMySubsOnly = false;
            quickBar.classList.add('hidden');
            if (quickBar.innerHTML !== '') quickBar.innerHTML = '';
        }
    }

    const availableGenres = new Set(pending.flatMap(m => m.generos || []).filter(Boolean));
    AppState.moviesPendingGenres = (AppState.moviesPendingGenres || []).filter(g => availableGenres.has(g));
    const availablePlatforms = new Set(getPendingPlatformChipValues(pending));
    AppState.moviesPendingPlatforms = (AppState.moviesPendingPlatforms || [])
        .map(p => (p === PROVIDER_OTHER ? p : normalizeProviderName(p)))
        .filter(p => availablePlatforms.has(p));

    const availableTagEntries = collectLibraryCustomTags(pending, []);
    const availableTagByKey = new Map(availableTagEntries.map(t => [t.key, t.tag]));
    AppState.moviesPendingTags = (AppState.moviesPendingTags || [])
        .map(t => availableTagByKey.get(normalizeCustomTag(t).toLocaleLowerCase('es')) || null)
        .filter(Boolean);

    const genres = orderFilterChipValues([...availableGenres], AppState.moviesPendingGenres);
    const platforms = orderFilterChipValues([...availablePlatforms], AppState.moviesPendingPlatforms);
    const tags = orderFilterChipValues(availableTagEntries.map(t => t.tag), AppState.moviesPendingTags);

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
        const sortedTagsSig = availableTagEntries.map(t => t.tag).sort().join('|');
        const optionsSig = `${[...availableGenres].sort().join('|')}::${[...availablePlatforms].sort().join('|')}::${sortedTagsSig}::${sliderMin}::${sliderMax}`;
        if (panelEl.dataset.optionsSig !== optionsSig) {
            panelEl.dataset.optionsSig = optionsSig;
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
                ${tags.length ? `
                <div class="tvst-filter-row" aria-label="Etiqueta">
                    <span class="tvst-filter-row-label">Etiqueta (multiselección)</span>
                    <div class="tvst-filter-chips" data-filter-group="tag">
                        ${chip('Todas', !(AppState.moviesPendingTags || []).length, 'tag', 'all')}
                        ${tags.map(t => chip(t, AppState.moviesPendingTags.includes(t), 'tag', t)).join('')}
                    </div>
                </div>` : ''}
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
        } else {
            const activeGenresSet = new Set(AppState.moviesPendingGenres || []);
            const activePlatformsSet = new Set(AppState.moviesPendingPlatforms || []);
            const activeTagsSet = new Set(AppState.moviesPendingTags || []);
            panelEl.querySelectorAll('.tvst-filter-chip').forEach((btn) => {
                const key = btn.dataset.filterKey;
                const val = btn.dataset.filterValue;
                let active = false;
                if (key === 'sort') active = val === sortMode;
                else if (key === 'genre') active = val === 'all' ? activeGenresSet.size === 0 : activeGenresSet.has(val);
                else if (key === 'platform') active = val === 'all' ? activePlatformsSet.size === 0 : activePlatformsSet.has(val);
                else if (key === 'tag') active = val === 'all' ? activeTagsSet.size === 0 : activeTagsSet.has(val);
                else if (key === 'runtime-preset') active = val === 'all' ? maxRuntime == null : maxRuntime === Number(val);
                btn.classList.toggle('is-active', active);
            });

            const reorderGroup = (groupKey, orderedValues) => {
                const groupEl = panelEl.querySelector(`[data-filter-group="${groupKey}"]`);
                if (!groupEl) return;
                const byValue = new Map();
                for (const btn of groupEl.children) {
                    byValue.set(btn.dataset.filterValue, btn);
                }
                const targetNodes = orderedValues.map(v => byValue.get(v)).filter(Boolean);
                let alreadyOrdered = targetNodes.length === groupEl.children.length;
                if (alreadyOrdered) {
                    for (let i = 0; i < targetNodes.length; i += 1) {
                        if (groupEl.children[i] !== targetNodes[i]) {
                            alreadyOrdered = false;
                            break;
                        }
                    }
                }
                if (!alreadyOrdered) {
                    for (const node of targetNodes) {
                        groupEl.appendChild(node);
                    }
                }
            };
            reorderGroup('genre', ['all', ...genres]);
            reorderGroup('platform', ['all', ...platforms]);
            if (tags.length) reorderGroup('tag', ['all', ...tags]);

            const rangeEl = document.getElementById('movies-pending-runtime-range');
            if (rangeEl) rangeEl.value = String(sliderValue);
            const labelEl = document.getElementById('movies-pending-runtime-label');
            if (labelEl) labelEl.textContent = runtimeLabel;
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

function toggleMoviesPendingTag(tag) {
    if (!tag || tag === 'all') {
        AppState.moviesPendingTags = [];
    } else {
        const key = normalizeCustomTag(tag).toLocaleLowerCase('es');
        const current = AppState.moviesPendingTags || [];
        const exists = current.some(t => normalizeCustomTag(t).toLocaleLowerCase('es') === key);
        AppState.moviesPendingTags = exists
            ? current.filter(t => normalizeCustomTag(t).toLocaleLowerCase('es') !== key)
            : [...current, tag];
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

    const candidates = getMoviesPendingBaseList().filter(movieMatchesPendingFilters);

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
    const emptyHtml = !pending.length
        ? emptyState(
            'film',
            'No hay películas pendientes',
            {
                grid: true,
                subtitle: 'Añade películas desde Explorar.',
                actionLabel: 'Explorar',
                actionOnClick: "switchTab('explore')",
            },
        )
        : emptyState('film', 'Ninguna película con estos filtros', {
            grid: true,
            subtitle: 'Prueba a cambiar búsqueda, género, plataforma o duración.',
            actionLabel: 'Limpiar filtros',
            actionOnClick: 'resetMoviesPendingFilters()',
        });

    renderIncrementalGrid({
        key: 'movies-pending',
        container,
        items: filtered,
        emptyHtml,
        horizontal: false,
        renderBatchHtml: (batch) => renderMoviePosterCardsMarkup(batch, { showWatchToggle: true }),
    });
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

    // Hidratar géneros/runtime en una pasada acotada y plataformas vía cola con prioridad + idle
    if (pending.length) {
        enqueueProviderHydrationTargets('movie', pending.slice(0, 12), { limit: 12, priority: 'high' });
        if (pending.length > 12) {
            enqueueProviderHydrationTargets('movie', pending.slice(12), { limit: pending.length - 12, priority: 'idle' });
        }
    }

    if (!window.__seenitMoviesFilterMetaHydrating) {
        const needsMeta = pending.some(m => (
            !attemptedMovieFilterMetaIds.has(m.id_tmdb)
            && (!Array.isArray(m.generos) || !m.generos.length || !(Number(m.runtime) > 0))
        ));
        if (needsMeta) {
            window.__seenitMoviesFilterMetaHydrating = true;
            void (async () => {
                try {
                    const metaChanged = await ensureMovieFilterMeta(pending);
                    if (metaChanged
                        && AppState.currentTab === 'movies'
                        && AppState.currentMoviesSubTab === 'pending-list') {
                        const freshPending = getMoviesPendingBaseList();
                        renderMoviesPendingFilters(freshPending);
                        if ((AppState.moviesPendingGenres || []).length > 0
                            || AppState.moviesPendingMaxRuntime != null
                            || (AppState.moviesPendingSort || 'name') === 'runtime-asc') {
                            applyMoviesPendingFilters(freshPending);
                        }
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

    void hydrateLibraryItemsProviderBadges('movie', visibleMovies, { limit: 20 });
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
    const badgeSlot = renderPosterProviderSlotMarkup(show, {
        tipo: 'tv',
        variant: 'compact',
        placement: 'bottom-left',
    });
    return `
        <article class="tvst-episode-row${variant === 'history' ? ' is-history' : ''}${normalizeStatus(show.estado) === 'standby' ? ' is-standby' : ''}${hasSeriesProgress ? ' has-series-progress' : ''}"
            data-show-id="${show.id_tmdb}"
            data-episode-id="${epIdAttr}"
            onclick="openEpisodeDetail(${show.id_tmdb}, '${epIdAttr}')"
            onkeydown="handleEpisodeRowKeydown(event, ${show.id_tmdb}, '${epIdAttr}')"
            role="button" tabindex="0">
            <div class="tvst-episode-poster">${poster}${badgeSlot}</div>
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

function computeTimelineEpisodeRowSig({ show, episode, variant, allAiredEpisodes = [], remainingCount = 0 }) {
    const watchCount = getEpisodeWatchCount(show, episode.id);
    const hideSpoiler = shouldMaskEpisodeSpoilers(show, episode.id) ? 1 : 0;
    const progressInfo = variant === 'pending' ? getShowProgressInfo(show) : null;
    const badges = (variant === 'pending' || variant === 'upcoming')
        ? getEpisodeBadges(show, episode, allAiredEpisodes).map(b => b.label).join(',')
        : '';
    return [
        variant,
        Number(show?.id_tmdb) || 0,
        show?.titulo || '',
        normalizeStatus(show?.estado),
        show?.portada || '',
        String(episode?.id || ''),
        episode?.name || '',
        episode?.air_date || '',
        watchCount,
        hideSpoiler,
        Number(remainingCount) || 0,
        progressInfo ? `${progressInfo.progress}:${progressInfo.colorClass}:${progressInfo.airedCount}` : '',
        badges,
    ].join('|');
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

    const timelineEntries = [];
    if (visibleHistory.length) {
        if (hasMoreHistory) {
            timelineEntries.push({
                key: 'history-sentinel',
                sig: 'sentinel',
                html: `
                    <div id="pending-history-sentinel" class="tvst-history-sentinel" aria-hidden="true">
                        <span class="tvst-history-pull-label">Cargar más historial</span>
                    </div>
                `,
            });
        }
        for (const { show, episode, airedEpisodes } of visibleHistory) {
            timelineEntries.push({
                key: `h:${Number(show.id_tmdb)}:${String(episode.id || '')}`,
                sig: computeTimelineEpisodeRowSig({
                    show,
                    episode,
                    variant: 'history',
                    allAiredEpisodes: airedEpisodes || [],
                }),
                html: createEpisodeCardMarkup({
                    show,
                    episode,
                    variant: 'history',
                    allAiredEpisodes: airedEpisodes || [],
                    showAction: false,
                }),
            });
        }
    } else {
        timelineEntries.push({
            key: 'history-pull',
            sig: hasMoreHistory ? 'more' : 'empty',
            html: `
                <div class="tvst-history-pull is-empty" aria-hidden="true">
                    ${hasMoreHistory ? '<span class="tvst-history-pull-label">Desliza hacia arriba para el historial</span>' : ''}
                </div>
            `,
        });
    }

    timelineEntries.push({
        key: 'anchor-continue',
        sig: 'anchor-continue',
        html: '<div data-timeline-anchor="pending-list" class="tvst-timeline-marker">Ver a continuación</div>',
    });

    if (continueWatching.length) {
        for (const { show, episode, airedEpisodes, remainingCount } of continueWatching) {
            timelineEntries.push({
                key: `p:${Number(show.id_tmdb)}:${String(episode.id || '')}`,
                sig: computeTimelineEpisodeRowSig({
                    show,
                    episode,
                    variant: 'pending',
                    allAiredEpisodes: airedEpisodes,
                    remainingCount,
                }),
                html: createEpisodeCardMarkup({
                    show,
                    episode,
                    variant: 'pending',
                    allAiredEpisodes: airedEpisodes,
                    remainingCount,
                    showAction: true,
                }),
            });
        }
    } else {
        timelineEntries.push({
            key: 'empty-continue',
            sig: options.loadingPending ? 'loading' : 'idle',
            html: emptyState('episodes', options.loadingPending ? 'Cargando pendientes...' : 'No hay episodios recientes por ver'),
        });
    }

    if (staleWatching.length) {
        timelineEntries.push({
            key: 'marker-stale',
            sig: 'marker-stale',
            html: '<div class="tvst-timeline-marker">Sin ver por un tiempo</div>',
        });
        for (const { show, episode, airedEpisodes, remainingCount } of staleWatching) {
            timelineEntries.push({
                key: `s:${Number(show.id_tmdb)}:${String(episode.id || '')}`,
                sig: computeTimelineEpisodeRowSig({
                    show,
                    episode,
                    variant: 'pending',
                    allAiredEpisodes: airedEpisodes,
                    remainingCount,
                }),
                html: createEpisodeCardMarkup({
                    show,
                    episode,
                    variant: 'pending',
                    allAiredEpisodes: airedEpisodes,
                    remainingCount,
                    showAction: true,
                }),
            });
        }
    }

    timelineEntries.push({
        key: 'timeline-spacer',
        sig: 'spacer',
        html: '<div class="tvst-timeline-spacer" aria-hidden="true"></div>',
    });

    container.className = 'tvst-episode-list';
    reconcileKeyedChildren(container, timelineEntries);

    attachTimelineScrollPersistence();
    attachPendingHistoryObserver();

    const visibleShows = [
        ...continueWatching.map(entry => entry.show),
        ...staleWatching.map(entry => entry.show),
        ...visibleHistory.map(entry => entry.show),
    ];
    void hydrateLibraryItemsProviderBadges('tv', visibleShows, { limit: 20 });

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
    void hydrateLibraryItemsProviderBadges('tv', visibleEpisodes.map(entry => entry.show), { limit: 20 });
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
    const tagEl = document.getElementById(isMovies ? 'profile-movies-tag' : 'profile-series-tag');
    if (searchEl) searchEl.value = '';
    if (filterEl) filterEl.value = 'all';
    if (platformEl) platformEl.value = 'all';
    if (tagEl) tagEl.value = 'all';
    if (isMovies) {
        AppState.profileMoviesSearch = '';
        AppState.profileMoviesFilter = 'all';
        AppState.profileMoviesPlatform = 'all';
        AppState.profileMoviesTag = 'all';
    } else {
        AppState.profileSeriesSearch = '';
        AppState.profileSeriesFilter = 'all';
        AppState.profileSeriesPlatform = 'all';
        AppState.profileSeriesTag = 'all';
    }
    syncProfileSearchClearButton(kind);
    paintProfileLibrary({ onlyLibrary: true, targetKind: kind });
}

function onProfileTagChange(kind) {
    const isMovies = kind === 'movies';
    const selectId = isMovies ? 'profile-movies-tag' : 'profile-series-tag';
    const value = document.getElementById(selectId)?.value || 'all';
    if (isMovies) {
        AppState.profileMoviesTag = value;
    } else {
        AppState.profileSeriesTag = value;
    }
    paintProfileLibrary({ onlyLibrary: true, targetKind: kind });
}

function onProfileLibraryFilterChange(kind) {
    const isMovies = kind === 'movies';
    if (isMovies) {
        AppState.profileMoviesFilter = document.getElementById('profile-movies-filter')?.value || 'all';
        AppState.profileMoviesSort = document.getElementById('profile-movies-sort')?.value || 'name';
    } else {
        AppState.profileSeriesFilter = document.getElementById('profile-series-filter')?.value || 'all';
        AppState.profileSeriesSort = document.getElementById('profile-series-sort')?.value || 'name';
    }
    paintProfileLibrary({ onlyLibrary: true, targetKind: kind });
}

async function renderProfileView() {
    AppState.profileSeriesFilter = document.getElementById('profile-series-filter')?.value || AppState.profileSeriesFilter;
    AppState.profileMoviesFilter = document.getElementById('profile-movies-filter')?.value || AppState.profileMoviesFilter;
    AppState.profileSeriesSearch = document.getElementById('profile-series-search')?.value || '';
    AppState.profileMoviesSearch = document.getElementById('profile-movies-search')?.value || '';
    AppState.profileSeriesPlatform = document.getElementById('profile-series-platform')?.value || AppState.profileSeriesPlatform;
    AppState.profileMoviesPlatform = document.getElementById('profile-movies-platform')?.value || AppState.profileMoviesPlatform;
    AppState.profileSeriesTag = document.getElementById('profile-series-tag')?.value || AppState.profileSeriesTag || 'all';
    AppState.profileMoviesTag = document.getElementById('profile-movies-tag')?.value || AppState.profileMoviesTag || 'all';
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
    populateTagFilters();

    paintProfileLibrary();
    void refreshProfileProgressInBackground();

    if (typeof window.getWatchProviders === 'function') {
        const targetType = activeProfileTab === 'movies' ? 'movie' : 'tv';
        const targetItems = targetType === 'movie' ? AppState.movies : AppState.shows;
        const legacyProviders = targetItems.filter(item => (
            Array.isArray(item?.watch_providers)
            && item.watch_providers.length > 0
            && itemNeedsWatchProvidersRefresh(item)
            && !failedProviderFetchKeys.has(`${targetType}:${item.id_tmdb}`)
        ));
        if (legacyProviders.length) {
            enqueueProviderHydrationTargets(targetType, legacyProviders, {
                limit: legacyProviders.length,
                priority: 'idle',
            });
        }
    }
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
        || getLibraryItem(type, id)
        || (AppState.trendingCache?.[type] || []).find(r => Number(r.id_tmdb) === id)
        || (AppState.forYouCache?.[type]?.items || []).find(r => Number(r.id_tmdb) === id)
        || (AppState.lastSearchResults || []).find(r => r.tipo === type && Number(r.id_tmdb) === id);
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

function syncSelectorQuickButtons() {
    const listBtn = document.getElementById('picker-quick-library-btn');
    if (listBtn) {
        listBtn.textContent = AppState.selectorSuggestionsOpen ? 'Ocultar lista' : 'Desde mi lista';
        listBtn.classList.toggle('is-active', Boolean(AppState.selectorSuggestionsOpen));
    }
    const recsBtn = document.getElementById('picker-quick-recs-btn');
    if (recsBtn) {
        recsBtn.textContent = AppState.selectorRecsOpen ? 'Ocultar recomendadas' : 'Recomendadas';
        recsBtn.classList.toggle('is-active', Boolean(AppState.selectorRecsOpen));
    }
}

function toggleSelectorSuggestions() {
    AppState.selectorSuggestionsOpen = !AppState.selectorSuggestionsOpen;
    if (AppState.selectorSuggestionsOpen) {
        AppState.selectorRecsOpen = false;
    }
    syncSelectorQuickButtons();
    renderSelectorSuggestions();
}

function toggleSelectorRecSuggestions() {
    AppState.selectorRecsOpen = !AppState.selectorRecsOpen;
    if (AppState.selectorRecsOpen) {
        AppState.selectorSuggestionsOpen = false;
    }
    syncSelectorQuickButtons();
    renderSelectorSuggestions();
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

function getSelectorRecommendedCandidates(filter = 'all', { limit = 16 } = {}) {
    const targetTypes = filter === 'movie' ? ['movie'] : (filter === 'tv' ? ['tv'] : ['tv', 'movie']);
    const subs = getPreferences().mySubscriptions || [];
    const selectorIdsByType = {
        tv: new Set((AppState.selectorItems || []).filter(i => i.tipo === 'tv').map(i => Number(i.id_tmdb))),
        movie: new Set((AppState.selectorItems || []).filter(i => i.tipo === 'movie').map(i => Number(i.id_tmdb))),
    };

    const collected = [];
    for (const mType of targetTypes) {
        const tasteProfile = buildUserTasteProfile(AppState.movies, AppState.shows, mType);
        if (!tasteProfile.hasSignals && !subs.length) continue;

        const excludedIds = buildExcludedIdSet(AppState.movies, AppState.shows, AppState.deletedIds, mType);
        for (const sid of selectorIdsByType[mType]) {
            excludedIds.add(sid);
        }

        const rawPool = [
            ...(AppState.forYouCache?.[mType]?.items || []),
            ...(AppState.trendingCache?.[mType] || []),
            ...(AppState.lastSearchResults || []).filter(r => r.tipo === mType),
        ];
        const enrichedPool = rawPool.map((item) => {
            const id = Number(item?.id_tmdb);
            if (!id) return item;
            if (Array.isArray(item.watch_providers) && item.watch_providers.length) return item;
            const cached = typeof window.getCachedWatchProviders === 'function'
                ? window.getCachedWatchProviders(mType, id)
                : null;
            return Array.isArray(cached) ? { ...item, watch_providers: cached } : item;
        });

        const ranked = rankCrossRecommendations({
            discoverPool: enrichedPool,
            tasteProfile,
            mySubscriptions: subs,
            excludedIds,
            mediaType: mType,
            limit,
            discoverCameFromUserSubs: Boolean(AppState.forYouCache?.[mType]?.discoverCameFromUserSubs),
        });
        collected.push(...ranked);
    }

    collected.sort((a, b) => (
        (Number(b._affinityScore) || 0) - (Number(a._affinityScore) || 0)
        || (Number(b.vote_average) || 0) - (Number(a.vote_average) || 0)
    ));
    return collected.slice(0, limit);
}

function renderSelectorSuggestions() {
    const wrap = document.getElementById('picker-suggestions-wrap');
    if (!wrap) return;

    if (!AppState.selectorSuggestionsOpen && !AppState.selectorRecsOpen) {
        wrap.classList.add('hidden');
        wrap.innerHTML = '';
        return;
    }

    const filter = AppState.selectorFilter;

    if (AppState.selectorRecsOpen) {
        const targetTypes = filter === 'movie' ? ['movie'] : (filter === 'tv' ? ['tv'] : ['tv', 'movie']);
        targetTypes.forEach((mType) => {
            if (!AppState.forYouCache?.[mType]) {
                void ensureForYouDiscoverPool(mType).then((changed) => {
                    if (changed && AppState.selectorRecsOpen && AppState.currentTab === 'profile' && AppState.currentProfileTab === 'picker') {
                        renderSelectorSuggestions();
                    }
                });
            }
        });

        const recs = getSelectorRecommendedCandidates(filter, { limit: 16 });
        wrap.classList.remove('hidden');
        if (!recs.length) {
            wrap.innerHTML = '<p class="tvst-picker-search-msg">Valora o marca como favoritas algunas series o películas para ver recomendaciones aquí.</p>';
            return;
        }

        wrap.innerHTML = `
            <div class="tvst-picker-suggestions-rail">
                ${recs.map((item) => {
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
        return;
    }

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
    deactivateModalFocus('selector-winner-modal');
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
    activateModalFocus('selector-winner-modal');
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

    syncSelectorQuickButtons();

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

function updateProfileFavoriteButtonsInDom(tipo, id_tmdb, isFav) {
    const safeType = tipo === 'tv' ? 'tv' : 'movie';
    const safeId = Number(id_tmdb) || 0;
    if (!safeId || typeof document === 'undefined') return;
    const selector = `.tvst-card-fav[data-fav-target="${safeType}:${safeId}"]`;
    document.querySelectorAll(selector).forEach((btn) => {
        btn.classList.toggle('is-active', Boolean(isFav));
        btn.title = isFav ? 'Quitar de favoritos' : 'Añadir a favoritos';
    });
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
    updateProfileFavoriteButtonsInDom(tipo, id_tmdb, item.favorito);
    renderProfileFavorites();
    if (AppState.currentTab === 'profile') {
        updateProfileHeroMeta();
        renderWatchStats();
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
    activateModalFocus('list-modal');
    syncHashForAppState();
}

function closeListModal() {
    AppState.selectedListId = null;
    AppState.listCoverPickMode = false;
    document.getElementById('list-modal')?.classList.remove('is-cover-pick');
    document.getElementById('list-cover-hint')?.classList.add('hidden');
    document.getElementById('list-modal')?.classList.add('hidden');
    deactivateModalFocus('list-modal');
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

async function copyTextWithFallback(text) {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch (_) {
            // Fallback below
        }
    }
    if (typeof document !== 'undefined') {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        let copied = false;
        try {
            copied = document.execCommand('copy');
        } catch (_) {
            copied = false;
        }
        ta.remove();
        return copied;
    }
    return false;
}

async function shareSelectedList() {
    const list = AppState.lists.find(l => l.id === AppState.selectedListId);
    if (!list) {
        showToast('Abre una lista primero', 'info');
        return;
    }
    if (!(list.itemIds || []).length) {
        showToast('Añade al menos un título para compartir', 'info');
        return;
    }

    try {
        const token = await encodeSharedListToken(list, getLibraryItem);
        const url = buildSharedListUrl(token);

        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
            try {
                await navigator.share({
                    title: `${list.name} · SeenIt`,
                    text: `Mira mi lista «${list.name}» en SeenIt`,
                    url,
                });
                return;
            } catch (err) {
                if (err?.name === 'AbortError') return;
            }
        }

        const copied = await copyTextWithFallback(url);
        if (copied) {
            showToast('Enlace de lista copiado al portapapeles', 'success');
        } else {
            await showPromptDialog({
                title: 'Compartir enlace',
                defaultValue: url,
                placeholder: url,
                confirmText: 'Cerrar',
            });
        }
    } catch (error) {
        console.error('[Lists] Error compartiendo lista:', error);
        showToast('No se pudo generar el enlace compartido', 'error');
    }
}

function openSharedListImportPrompt(preferredTipo = 'tv') {
    const modal = document.getElementById('shared-list-modal');
    const content = document.getElementById('shared-list-modal-content');
    const titleEl = document.getElementById('shared-list-modal-title');
    if (!modal || !content) return;

    AppState.activeSharedListImport = {
        step: 'prompt',
        preferredTipo: preferredTipo === 'movie' ? 'movie' : 'tv',
        parsed: null,
    };
    if (titleEl) titleEl.textContent = 'Importar lista';

    content.innerHTML = `
        <div class="tvst-shared-list-prompt-box">
            <p class="tvst-shared-list-instructions">Pega el enlace compartido de SeenIt o el contenido de un archivo JSON exportado de lista, o selecciona el archivo directamente.</p>
            <textarea id="shared-list-paste-input" class="tvst-shared-list-textarea" placeholder="Pega aquí el enlace (#share-list=...) o JSON de lista…" aria-label="Enlace o JSON de lista"></textarea>
            <input type="file" id="shared-list-file-input" accept=".json,application/json" class="hidden" onchange="handleSharedListFileSelect(event)">
            <div class="tvst-shared-list-actions">
                <button type="button" class="tvst-shared-list-file-btn" onclick="document.getElementById('shared-list-file-input')?.click()">Elegir archivo JSON</button>
                <button type="button" id="shared-list-preview-btn" class="tvst-shared-list-import-btn" onclick="submitSharedListPromptInput()">Previsualizar</button>
            </div>
        </div>
    `;
    modal.classList.remove('hidden');
    activateModalFocus('shared-list-modal');
}

function closeSharedListModal() {
    document.getElementById('shared-list-modal')?.classList.add('hidden');
    AppState.activeSharedListImport = null;
    deactivateModalFocus('shared-list-modal');
}

async function submitSharedListPromptInput() {
    const input = document.getElementById('shared-list-paste-input');
    const raw = input?.value || '';
    try {
        const parsed = await parseImportedListData(raw);
        renderSharedListPreview(parsed);
    } catch (error) {
        showToast(error?.message || 'No se pudo leer la lista', 'error');
    }
}

async function handleSharedListFileSelect(event) {
    const file = event?.target?.files?.[0];
    if (!file) return;
    try {
        const text = await file.text();
        const parsed = await parseImportedListData(text);
        renderSharedListPreview(parsed);
    } catch (error) {
        showToast(error?.message || 'Archivo JSON inválido', 'error');
    } finally {
        if (event?.target) event.target.value = '';
    }
}

async function openSharedListPreviewFromToken(rawToken) {
    try {
        const parsed = await parseImportedListData(`#share-list=${rawToken}`);
        renderSharedListPreview(parsed);
        const modal = document.getElementById('shared-list-modal');
        if (modal) {
            modal.classList.remove('hidden');
            activateModalFocus('shared-list-modal');
        }
    } catch (error) {
        showToast(error?.message || 'El enlace compartido no es válido', 'error');
    }
}

function renderSharedListPreview(parsedData, { skipHydrate = false } = {}) {
    const modal = document.getElementById('shared-list-modal');
    const content = document.getElementById('shared-list-modal-content');
    const titleEl = document.getElementById('shared-list-modal-title');
    if (!modal || !content || !parsedData) return;

    const previewItems = (parsedData.items || []).map((entry) => {
        const lib = getLibraryItem(parsedData.tipo, entry.id_tmdb);
        return {
            ...entry,
            titulo: lib?.titulo || entry.titulo || `TMDB #${entry.id_tmdb}`,
            portada: lib?.portada || lib?.poster || entry.portada || null,
            fecha_estreno: lib?.fecha_estreno || entry.fecha_estreno || null,
            vote_average: lib?.vote_average ?? entry.vote_average ?? null,
            inLibrary: Boolean(lib),
        };
    });

    const normalizedPreview = {
        ...parsedData,
        items: previewItems,
    };

    AppState.activeSharedListImport = {
        step: 'preview',
        preferredTipo: parsedData.tipo,
        parsed: normalizedPreview,
    };

    const typeLabel = parsedData.tipo === 'movie' ? 'Películas' : 'Series';
    const inLibCount = previewItems.filter(i => i.inLibrary).length;
    const newCount = previewItems.length - inLibCount;
    if (titleEl) titleEl.textContent = 'Vista previa de lista';

    content.innerHTML = `
        <div class="tvst-shared-list-preview">
            <div class="tvst-shared-list-summary">
                <span class="tvst-shared-list-type-badge">Lista compartida · ${escapeHtml(typeLabel)}</span>
                <h3 class="tvst-shared-list-name">${escapeHtml(parsedData.name)}</h3>
                <p class="tvst-shared-list-counts">${previewItems.length} ${previewItems.length === 1 ? 'título' : 'títulos'} · ${newCount} ${newCount === 1 ? 'nuevo' : 'nuevos'} · ${inLibCount} ya en tu biblioteca</p>
            </div>
            <div class="tvst-shared-list-items-scroll">
                ${previewItems.map((entry) => {
                    const poster = safeUrl(entry.portada);
                    const year = getItemYearString(entry);
                    return `
                        <div class="tvst-shared-list-item-row" data-shared-tmdb-id="${Number(entry.id_tmdb)}">
                            <div class="tvst-shared-list-item-thumb">
                                ${poster
                                    ? `<img src="${escapeHtml(poster)}" alt="" loading="lazy">`
                                    : `<div class="tvst-poster-fallback">${escapeHtml((entry.titulo || '?').slice(0, 1))}</div>`}
                            </div>
                            <div class="tvst-shared-list-item-info">
                                <span class="tvst-shared-list-item-title">${escapeHtml(entry.titulo)}</span>
                                ${year ? `<span class="tvst-shared-list-item-meta">${escapeHtml(year)}</span>` : ''}
                            </div>
                            <span class="tvst-shared-list-badge ${entry.inLibrary ? 'is-in' : 'is-new'}">
                                ${entry.inLibrary ? 'En tu lista' : '+ Nuevo'}
                            </span>
                        </div>
                    `;
                }).join('')}
            </div>
            <div class="tvst-shared-list-actions">
                <button type="button" class="tvst-shared-list-file-btn" onclick="closeSharedListModal()">Cancelar</button>
                <button type="button" id="shared-list-confirm-import-btn" class="tvst-shared-list-import-btn" onclick="confirmImportSharedList()">Importar lista</button>
            </div>
        </div>
    `;

    modal.classList.remove('hidden');
    if (!skipHydrate && (typeof hasTmdbConfig !== 'function' || hasTmdbConfig())) {
        const missingPoster = previewItems.filter(i => !i.inLibrary && (!i.portada || i.titulo.startsWith('TMDB #'))).slice(0, 10);
        if (missingPoster.length) {
            void hydrateSharedListPreviewItems(normalizedPreview, missingPoster);
        }
    }
}

async function hydrateSharedListPreviewItems(previewData, missingItems) {
    const fetchFn = previewData.tipo === 'movie'
        ? (typeof getMovieDetails === 'function' ? getMovieDetails : null)
        : (typeof getTVDetails === 'function' ? getTVDetails : null);
    if (!fetchFn) return;

    let changed = false;
    await mapPool(missingItems, 3, async (entry) => {
        try {
            const details = await fetchFn(entry.id_tmdb);
            if (!details) return;
            if (details.titulo) entry.titulo = details.titulo;
            if (details.portada) entry.portada = details.portada;
            if (details.fecha_estreno) entry.fecha_estreno = details.fecha_estreno;
            if (details.vote_average != null) entry.vote_average = details.vote_average;
            entry._hydratedDetails = details;
            changed = true;
        } catch (_) {
            // Keep basic fallback metadata
        }
    });

    if (changed
        && AppState.activeSharedListImport?.step === 'preview'
        && AppState.activeSharedListImport?.parsed?.name === previewData.name) {
        renderSharedListPreview(previewData, { skipHydrate: true });
    }
}

async function confirmImportSharedList() {
    const parsed = AppState.activeSharedListImport?.parsed;
    if (!parsed) return;

    const btn = document.getElementById('shared-list-confirm-import-btn');
    if (btn) {
        btn.disabled = true;
        btn.textContent = 'Importando…';
    }

    try {
        const tipo = parsed.tipo === 'movie' ? 'movie' : 'tv';
        const itemsToImport = parsed.items || [];
        const newList = createList(parsed.name, tipo);
        let addedToLibCount = 0;

        const missingItems = itemsToImport.filter(entry => !getLibraryItem(tipo, entry.id_tmdb));
        const fetchFn = (typeof hasTmdbConfig !== 'function' || hasTmdbConfig())
            ? (tipo === 'movie'
                ? (typeof getMovieDetails === 'function' ? getMovieDetails : null)
                : (typeof getTVDetails === 'function' ? getTVDetails : null))
            : null;

        await mapPool(missingItems, 4, async (entry) => {
            let details = entry._hydratedDetails || null;
            if (!details && fetchFn) {
                try {
                    details = await fetchFn(entry.id_tmdb);
                } catch (_) {
                    details = null;
                }
            }
            const base = details || {
                id_tmdb: entry.id_tmdb,
                tipo,
                titulo: entry.titulo || `TMDB #${entry.id_tmdb}`,
                portada: entry.portada || null,
                fecha_estreno: entry.fecha_estreno || null,
                vote_average: entry.vote_average ?? null,
            };
            base.estado = 'pending';
            const normalized = touchUpdatedAt(
                tipo === 'movie' ? normalizeStoredMovie(base) : normalizeStoredShow(base),
            );
            clearItemTombstone(tipo, normalized.id_tmdb);
            if (tipo === 'movie') {
                if (!AppState.movies.some(m => Number(m.id_tmdb) === normalized.id_tmdb)) {
                    AppState.movies.push(normalized);
                    addedToLibCount += 1;
                }
            } else if (!AppState.shows.some(s => Number(s.id_tmdb) === normalized.id_tmdb)) {
                AppState.shows.push(normalized);
                addedToLibCount += 1;
            }
        });

        newList.itemIds = itemsToImport
            .map(entry => Number(entry.id_tmdb))
            .filter(id => Number.isFinite(id) && id > 0 && Boolean(getLibraryItem(tipo, id)));
        newList.coverId = newList.itemIds.includes(Number(parsed.coverId))
            ? Number(parsed.coverId)
            : (newList.itemIds[0] || null);
        touchUpdatedAt(newList);

        invalidateTimelineCaches();
        saveLocalData();
        evaluateGamification();
        syncToDrive();
        closeSharedListModal();

        if (AppState.currentTab !== 'profile') {
            switchTab('profile', { skipHashSync: true });
        }
        switchProfileTab(tipo === 'movie' ? 'movies' : 'series');
        renderProfileLists();
        renderCurrentView();
        showToast(
            addedToLibCount > 0
                ? `Lista «${newList.name}» importada (${addedToLibCount} nuevos títulos)`
                : `Lista «${newList.name}» importada`,
            'success',
        );
    } catch (error) {
        console.error('[Lists] Error importando lista compartida:', error);
        showToast('No se pudo importar la lista', 'error');
        if (btn) {
            btn.disabled = false;
            btn.textContent = 'Importar lista';
        }
    }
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
    activateModalFocus('list-picker-modal');
}

function closeListPicker() {
    document.getElementById('list-picker-modal')?.classList.add('hidden');
    deactivateModalFocus('list-picker-modal');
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
    deactivateModalFocus('app-dialog-modal');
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
            }
        };

        modal.classList.remove('hidden');
        activateModalFocus('app-dialog-modal', {
            initialFocusEl: isPrompt ? inputEl : confirmBtn,
            onClose: () => resolveAppDialog(isPrompt || allowDismiss ? null : false),
        });
        if (isPrompt) {
            requestAnimationFrame(() => inputEl.select());
        }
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

    const targetKind = options.targetKind === 'movies' || options.targetKind === 'series'
        ? options.targetKind
        : null;
    const collapsedLimit = window.matchMedia('(min-width: 768px)').matches ? 5 : 3;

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

    if (targetKind !== 'movies') {
        populateTagFilters({ targetKind: 'series' });
        const hasSeriesFilter = Boolean(AppState.profileSeriesSearch.trim())
            || AppState.profileSeriesFilter !== 'all'
            || AppState.profileSeriesPlatform !== 'all'
            || (AppState.profileSeriesTag && AppState.profileSeriesTag !== 'all');

        const filteredSeries = sortProfileLibraryItems(
            AppState.shows
                .filter(show => filterProfileSeries(show))
                .filter(show => matchesProfileSearch(show, AppState.profileSeriesSearch))
                .filter(show => matchesProfilePlatform(show, AppState.profileSeriesPlatform))
                .filter(show => matchesProfileTag(show, AppState.profileSeriesTag)),
            AppState.profileSeriesSort,
            'tv',
        );

        const seriesExpanded = Boolean(AppState.profileExpanded.series) || hasSeriesFilter;
        seriesContainer.className = `tvst-profile-rail${seriesExpanded ? ' is-expanded' : ''}`;

        const seriesMoreBtn = document.getElementById('profile-series-more');
        if (seriesMoreBtn) {
            seriesMoreBtn.classList.toggle('hidden', hasSeriesFilter || filteredSeries.length <= collapsedLimit);
            seriesMoreBtn.textContent = AppState.profileExpanded.series ? 'Mostrar menos' : 'Mostrar más';
        }

        updateMeta('profile-series-meta', filteredSeries.length, AppState.shows.length, 'series', hasSeriesFilter);

        renderIncrementalGrid({
            key: 'profile-series',
            container: seriesContainer,
            items: filteredSeries,
            horizontal: !seriesExpanded,
            emptyHtml: getProfileCardsEmptyHtml('tv', {
                filtered: hasSeriesFilter,
                hasLibraryItems: AppState.shows.length > 0,
            }),
            renderBatchHtml: (batch) => renderProfileCardsMarkup(batch, 'tv'),
        });

        if (AppState.currentProfileTab !== 'movies' && AppState.currentProfileTab !== 'picker' && AppState.currentProfileTab !== 'achievements') {
            void hydrateLibraryItemsProviderBadges('tv', filteredSeries.slice(0, 20), { limit: 20 });
        }
    }

    if (targetKind !== 'series') {
        populateTagFilters({ targetKind: 'movies' });
        const hasMoviesFilter = Boolean(AppState.profileMoviesSearch.trim())
            || AppState.profileMoviesFilter !== 'all'
            || AppState.profileMoviesPlatform !== 'all'
            || (AppState.profileMoviesTag && AppState.profileMoviesTag !== 'all');

        const filteredMovies = sortProfileLibraryItems(
            AppState.movies
                .filter(movie => filterProfileMovies(movie))
                .filter(movie => matchesProfileSearch(movie, AppState.profileMoviesSearch))
                .filter(movie => matchesProfilePlatform(movie, AppState.profileMoviesPlatform))
                .filter(movie => matchesProfileTag(movie, AppState.profileMoviesTag)),
            AppState.profileMoviesSort,
            'movie',
        );

        const moviesExpanded = Boolean(AppState.profileExpanded.movies) || hasMoviesFilter;
        moviesContainer.className = `tvst-profile-rail${moviesExpanded ? ' is-expanded' : ''}`;

        const moviesMoreBtn = document.getElementById('profile-movies-more');
        if (moviesMoreBtn) {
            moviesMoreBtn.classList.toggle('hidden', hasMoviesFilter || filteredMovies.length <= collapsedLimit);
            moviesMoreBtn.textContent = AppState.profileExpanded.movies ? 'Mostrar menos' : 'Mostrar más';
        }

        updateMeta('profile-movies-meta', filteredMovies.length, AppState.movies.length, 'movies', hasMoviesFilter);

        renderIncrementalGrid({
            key: 'profile-movies',
            container: moviesContainer,
            items: filteredMovies,
            horizontal: !moviesExpanded,
            emptyHtml: getProfileCardsEmptyHtml('movie', {
                filtered: hasMoviesFilter,
                hasLibraryItems: AppState.movies.length > 0,
            }),
            renderBatchHtml: (batch) => renderProfileCardsMarkup(batch, 'movie'),
        });

        if (AppState.currentProfileTab === 'movies') {
            void hydrateLibraryItemsProviderBadges('movie', filteredMovies.slice(0, 20), { limit: 20 });
        }
    }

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
        Array.isArray(item.tags) ? item.tags.join(' ') : '',
        getItemYearString(item),
    ].filter(Boolean).join(' '));
    return tokens.every(token => haystack.includes(token));
}

function matchesProfilePlatform(item, platform) {
    return matchesGroupedPlatform(item, platform);
}

function matchesProfileTag(item, tagKey) {
    if (!tagKey || tagKey === 'all') return true;
    return itemHasCustomTag(item, tagKey);
}

function pruneStaleTagFilters() {
    const allMovieTags = new Set(collectLibraryCustomTags(AppState.movies, []).map(t => t.key));
    const allShowTags = new Set(collectLibraryCustomTags([], AppState.shows).map(t => t.key));
    const pendingMovies = getMoviesPendingBaseList();
    const pendingTagByKey = new Map(collectLibraryCustomTags(pendingMovies, []).map(t => [t.key, t.tag]));

    AppState.moviesPendingTags = (AppState.moviesPendingTags || [])
        .map(t => pendingTagByKey.get(normalizeCustomTag(t).toLocaleLowerCase('es')) || null)
        .filter(Boolean);

    if (AppState.profileMoviesTag && AppState.profileMoviesTag !== 'all') {
        const mKey = normalizeCustomTag(AppState.profileMoviesTag).toLocaleLowerCase('es');
        if (!allMovieTags.has(mKey)) AppState.profileMoviesTag = 'all';
    }
    if (AppState.profileSeriesTag && AppState.profileSeriesTag !== 'all') {
        const sKey = normalizeCustomTag(AppState.profileSeriesTag).toLocaleLowerCase('es');
        if (!allShowTags.has(sKey)) AppState.profileSeriesTag = 'all';
    }
}

function populateTagSelect(selectId, tagEntries, selectedKey) {
    const el = document.getElementById(selectId);
    if (!el) return 'all';
    const currentKey = selectedKey && selectedKey !== 'all'
        ? normalizeCustomTag(selectedKey).toLocaleLowerCase('es')
        : 'all';
    const options = ['<option value="all">Todas las etiquetas</option>'];
    for (const entry of tagEntries) {
        options.push(`<option value="${escapeHtml(entry.key)}">${escapeHtml(entry.tag)} (${entry.count})</option>`);
    }
    const nextHtml = options.join('');
    if (el.dataset.seenitTagOptionsHtml !== nextHtml) {
        el.innerHTML = nextHtml;
        el.dataset.seenitTagOptionsHtml = nextHtml;
    }
    const validKey = currentKey !== 'all' && tagEntries.some(e => e.key === currentKey) ? currentKey : 'all';
    if (el.value !== validKey) {
        el.value = validKey;
    }
    el.disabled = tagEntries.length === 0;
    return validKey;
}

function populateTagFilters(options = {}) {
    const target = options.targetKind === 'movies' || options.targetKind === 'series'
        ? options.targetKind
        : null;
    if (target !== 'movies') {
        const seriesTags = collectLibraryCustomTags([], AppState.shows);
        AppState.profileSeriesTag = populateTagSelect('profile-series-tag', seriesTags, AppState.profileSeriesTag);
    }
    if (target !== 'series') {
        const movieTags = collectLibraryCustomTags(AppState.movies, []);
        AppState.profileMoviesTag = populateTagSelect('profile-movies-tag', movieTags, AppState.profileMoviesTag);
    }
}

function collectUniqueProviders(items) {
    return collectGroupedProviders(items).options;
}

function renderGroupedPlatformSelectOptions(grouped) {
    const { featured, hasOther } = grouped;
    const parts = ['<option value="all">Todas las plataformas</option>'];
    if (featured.length) {
        parts.push(
            `<optgroup label="Principales">${featured.map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('')}</optgroup>`,
        );
    }
    if (hasOther) {
        parts.push(`<option value="${escapeHtml(PROVIDER_OTHER)}">${escapeHtml(PROVIDER_OTHER)}</option>`);
    }
    return parts.join('');
}

function populatePlatformSelect(selectId, groupedOrItems, selected) {
    const el = document.getElementById(selectId);
    if (!el) return;
    const grouped = Array.isArray(groupedOrItems)
        ? collectGroupedProviders(groupedOrItems)
        : groupedOrItems;
    const providers = grouped?.options || [];
    const current = selected || 'all';
    const nextHtml = renderGroupedPlatformSelectOptions(grouped || { featured: [], hasOther: false });
    if (el.dataset.seenitOptionsHtml !== nextHtml) {
        el.innerHTML = nextHtml;
        el.dataset.seenitOptionsHtml = nextHtml;
    }
    const resolved = providers.includes(current) || current === 'all' ? current : 'all';
    if (el.value !== resolved) {
        el.value = resolved;
    }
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
    // Lista unificada entre Series y Películas para que ambos selectores ofrezcan las mismas plataformas agrupadas
    const unifiedGrouped = collectGroupedProviders([...AppState.shows, ...AppState.movies]);
    populatePlatformSelect('profile-series-platform', unifiedGrouped, AppState.profileSeriesPlatform);
    populatePlatformSelect('profile-movies-platform', unifiedGrouped, AppState.profileMoviesPlatform);
    AppState.profileSeriesPlatform = document.getElementById('profile-series-platform')?.value || 'all';
    AppState.profileMoviesPlatform = document.getElementById('profile-movies-platform')?.value || 'all';
}

async function ensureProvidersForLibrary(tipo) {
    const items = tipo === 'movie' ? AppState.movies : AppState.shows;
    const prefix = tipo === 'movie' ? 'movie' : 'tv';
    const missing = items.filter(item => (
        itemNeedsWatchProvidersRefresh(item)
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

function scheduleProfileProviderHydration(targetType) {
    if (typeof window.getWatchProviders !== 'function') return;
    if (typeof hasTmdbConfig === 'function' && !hasTmdbConfig()) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    const targetItems = targetType === 'movie' ? AppState.movies : AppState.shows;
    const missing = targetItems.filter(item => (
        itemNeedsWatchProvidersRefresh(item)
        && !failedProviderFetchKeys.has(`${targetType}:${item.id_tmdb}`)
    ));
    if (!missing.length) return;

    enqueueProviderHydrationTargets(targetType, missing.slice(0, 12), { limit: 12, priority: 'high' });
    if (missing.length > 12) {
        enqueueProviderHydrationTargets(targetType, missing.slice(12), { limit: missing.length - 12, priority: 'idle' });
    }
}

async function onProfilePlatformChange(kind) {
    const selectId = kind === 'movies' ? 'profile-movies-platform' : 'profile-series-platform';
    const value = document.getElementById(selectId)?.value || 'all';
    if (kind === 'movies') {
        AppState.profileMoviesPlatform = value;
    } else {
        AppState.profileSeriesPlatform = value;
    }

    // Filtrado instantáneo con los datos ya cargados (sin bloquear la UI)
    paintProfileLibrary({ onlyLibrary: true, targetKind: kind });

    if (value !== 'all') {
        scheduleProfileProviderHydration(kind === 'movies' ? 'movie' : 'tv');
    }
}

function getProfileCardsEmptyHtml(type, options = {}) {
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

function renderProfileCards(items, type, options = {}) {
    if (items.length === 0) {
        return getProfileCardsEmptyHtml(type, options);
    }
    return renderProfileCardsMarkup(items, type);
}

function renderProfileCardsMarkup(items, type) {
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
        const badgeSlot = renderPosterProviderSlotMarkup(item, {
            tipo: type,
            variant: 'poster',
            placement: 'bottom-left',
        });

        return `
        <div class="profile-card cursor-pointer flex flex-col${normalizeStatus(item.estado) === 'standby' ? ' is-standby' : ''}" data-profile-card="${safeType}:${Number(item.id_tmdb)}" onclick="openDetail('${safeType}', ${Number(item.id_tmdb)})">
            <div class="tvst-profile-poster-wrap">
                ${poster ? `<img src="${escapeHtml(poster)}" alt="${escapeHtml(item.titulo || '')}" class="w-full h-full object-cover">` : `<div class="tvst-poster-fallback">${UI_ICONS.film}</div>`}
                ${tmdbRating !== null ? `<div class="tvst-poster-score is-tmdb">${tmdbRating.toFixed(1)}</div>` : ''}
                ${personalRating !== null ? `<div class="tvst-poster-score is-user">${UI_ICONS.starSm}<span>${personalRating.toFixed(1)}</span></div>` : ''}
                ${badgeSlot}
                <button type="button" class="tvst-card-fav${isFav ? ' is-active' : ''}" data-fav-target="${safeType}:${Number(item.id_tmdb)}" onclick="toggleFavoriteFromCard(event, '${safeType}', ${Number(item.id_tmdb)})" aria-label="Favorito" title="${isFav ? 'Quitar de favoritos' : 'Añadir a favoritos'}">${UI_ICONS.star}</button>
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

const detailSagaCache = new Map();

function getDetailTagSuggestions(item, query = '') {
    const currentKeys = new Set(
        normalizeCustomTags(item?.tags).map(t => t.toLocaleLowerCase('es')),
    );
    const allTags = collectLibraryCustomTags(AppState.movies, AppState.shows)
        .filter(entry => !currentKeys.has(entry.key));
    const q = normalizeSearchText(query || '');
    if (!q) return allTags.slice(0, 8);
    return allTags
        .filter(entry => normalizeSearchText(entry.tag).includes(q))
        .slice(0, 8);
}

function renderDetailTagSuggestionsHtml(item, query = '') {
    const suggestions = getDetailTagSuggestions(item, query);
    if (!suggestions.length) return '';
    return `
        <span class="tvst-tag-suggestions-label">Sugerencias:</span>
        ${suggestions.map(entry => `
            <button type="button"
                class="tvst-tag-suggestion-btn"
                data-tag-suggest="${escapeHtml(entry.tag)}"
                onclick="addTagToDetailItem(this.dataset.tagSuggest)">+ ${escapeHtml(entry.tag)}</button>
        `).join('')}
    `;
}

function renderDetailTagsSection(item, inLibrary) {
    if (!inLibrary || !item) return '';
    const tags = normalizeCustomTags(item.tags);
    const suggestionsHtml = renderDetailTagSuggestionsHtml(item, '');
    return `
        <div class="tvst-info-section tvst-tags-section">
            <div class="tvst-tags-head">
                <h3>Etiquetas</h3>
                ${tags.length ? `<span class="tvst-tags-count">${tags.length}</span>` : ''}
            </div>
            ${tags.length ? `
                <div id="detail-tags-active" class="tvst-tags-active" role="list" aria-label="Etiquetas asignadas">
                    ${tags.map(tag => `
                        <button type="button"
                            class="tvst-user-tag-btn"
                            data-tag-remove="${escapeHtml(tag)}"
                            onclick="removeTagFromDetailItem(this.dataset.tagRemove)"
                            aria-label="Quitar etiqueta ${escapeHtml(tag)}">
                            <span>${escapeHtml(tag)}</span>
                            <span class="tvst-user-tag-x" aria-hidden="true">×</span>
                        </button>
                    `).join('')}
                </div>` : ''}
            <div class="tvst-tag-input-row">
                <input type="text"
                    id="detail-tag-input"
                    class="tvst-field-input tvst-tag-input"
                    placeholder="Añadir etiqueta (ej. Navidad, Con pareja)…"
                    maxlength="${MAX_CUSTOM_TAG_LENGTH}"
                    autocomplete="off"
                    oninput="onDetailTagInput()"
                    onkeydown="if(event.key==='Enter'){event.preventDefault();submitDetailTagInput();}">
                <button type="button" class="tvst-tag-add-btn" onclick="submitDetailTagInput()">Añadir</button>
            </div>
            <div id="detail-tag-suggestions" class="tvst-tag-suggestions${suggestionsHtml ? '' : ' hidden'}">${suggestionsHtml}</div>
        </div>
    `;
}

function updateDetailTagsSection(options = {}) {
    const root = document.getElementById('detail-tags-root');
    const item = AppState.selectedItem;
    if (!root || !item) return;
    const inLibrary = isItemAlreadyAdded(item.tipo, item.id_tmdb);
    root.innerHTML = renderDetailTagsSection(item, inLibrary);
    if (options.focusInput) {
        requestAnimationFrame(() => {
            document.getElementById('detail-tag-input')?.focus();
        });
    }
}

function onDetailTagInput() {
    const input = document.getElementById('detail-tag-input');
    const container = document.getElementById('detail-tag-suggestions');
    const item = AppState.selectedItem;
    if (!input || !container || !item) return;
    const html = renderDetailTagSuggestionsHtml(item, input.value || '');
    container.innerHTML = html;
    container.classList.toggle('hidden', !html);
}

function submitDetailTagInput() {
    const input = document.getElementById('detail-tag-input');
    if (!input) return;
    const raw = input.value || '';
    if (!normalizeCustomTag(raw)) return;
    const ok = addTagToDetailItem(raw, { focusInput: true });
    if (ok) {
        const freshInput = document.getElementById('detail-tag-input');
        if (freshInput) freshInput.value = '';
    }
}

function addTagToDetailItem(rawTag, options = {}) {
    const item = AppState.selectedItem;
    if (!item || !isItemAlreadyAdded(item.tipo, item.id_tmdb)) {
        showToast('Añade el título a tu biblioteca para etiquetarlo', 'info');
        return false;
    }
    const clean = normalizeCustomTag(rawTag);
    if (!clean) return false;
    const libItem = getLibraryItem(item.tipo, item.id_tmdb);
    if (!libItem) return false;

    const current = normalizeCustomTags(libItem.tags);
    const key = clean.toLocaleLowerCase('es');
    if (current.some(t => t.toLocaleLowerCase('es') === key)) {
        showToast(`La etiqueta «${clean}» ya está asignada`, 'info');
        return false;
    }
    if (current.length >= 20) {
        showToast('Máximo 20 etiquetas por título', 'info');
        return false;
    }

    const nextTags = normalizeCustomTags([...current, clean]);
    libItem.tags = nextTags;
    touchUpdatedAt(libItem);
    AppState.selectedItem = { ...item, tags: nextTags };
    saveLocalData();
    syncToDrive();
    updateDetailTagsSection({ focusInput: Boolean(options.focusInput) });
    if (AppState.currentTab === 'movies' || AppState.currentTab === 'profile') {
        renderCurrentView();
    }
    return true;
}

function removeTagFromDetailItem(rawTag) {
    const item = AppState.selectedItem;
    if (!item || !isItemAlreadyAdded(item.tipo, item.id_tmdb)) return false;
    const libItem = getLibraryItem(item.tipo, item.id_tmdb);
    if (!libItem) return false;
    const key = normalizeCustomTag(rawTag).toLocaleLowerCase('es');
    if (!key) return false;

    const nextTags = normalizeCustomTags(libItem.tags).filter(
        t => t.toLocaleLowerCase('es') !== key,
    );
    libItem.tags = nextTags;
    touchUpdatedAt(libItem);
    AppState.selectedItem = { ...item, tags: nextTags };
    pruneStaleTagFilters();
    saveLocalData();
    syncToDrive();
    updateDetailTagsSection();
    if (AppState.currentTab === 'movies' || AppState.currentTab === 'profile') {
        renderCurrentView();
    }
    return true;
}

function getCachedSagaForDetail(collectionId) {
    const colId = Number(collectionId);
    if (!Number.isFinite(colId) || colId <= 0) return null;
    const mem = detailSagaCache.get(colId);
    if (mem) return mem;
    if (typeof window.getCachedCollectionDetails === 'function') {
        const svcCached = window.getCachedCollectionDetails(colId);
        if (svcCached && Array.isArray(svcCached.parts)) {
            detailSagaCache.set(colId, svcCached);
            return svcCached;
        }
    }
    return null;
}

function renderDetailSagaSection(item, collectionData = null) {
    if (!item || item.tipo !== 'movie') return '';
    const colId = Number(item?.coleccion?.id);
    if (!Number.isFinite(colId) || colId <= 0) return '';

    const col = collectionData || getCachedSagaForDetail(colId);
    const colTitle = String(col?.name || item.coleccion?.name || 'Saga').trim();
    if (!col) {
        return `
            <div class="tvst-info-section tvst-saga-section">
                <div class="tvst-saga-head">
                    <h3>${escapeHtml(colTitle)}</h3>
                </div>
                <p class="tvst-saga-loading">Cargando entregas de la saga…</p>
            </div>
        `;
    }

    const parts = Array.isArray(col.parts) ? [...col.parts] : [];
    if (!parts.length) return '';

    parts.sort((a, b) => {
        const da = a.fecha_estreno || '9999-12-31';
        const db = b.fecha_estreno || '9999-12-31';
        return da.localeCompare(db) || (Number(a.id_tmdb) - Number(b.id_tmdb));
    });

    const moviesById = new Map((AppState.movies || []).map(m => [Number(m.id_tmdb), m]));
    const totalCount = parts.length;
    const watchedCount = parts.filter((p) => {
        const lib = moviesById.get(Number(p.id_tmdb));
        return lib && normalizeStatus(lib.estado) === 'completed';
    }).length;

    return `
        <div class="tvst-info-section tvst-saga-section">
            <div class="tvst-saga-head">
                <h3>${escapeHtml(colTitle)}</h3>
                <span class="tvst-saga-progress">${watchedCount} de ${totalCount} ${totalCount === 1 ? 'vista' : 'vistas'}</span>
            </div>
            <div class="tvst-saga-rail">
                ${parts.map((part) => {
                    const partId = Number(part.id_tmdb);
                    const libMovie = moviesById.get(partId);
                    const isCurrent = partId === Number(item.id_tmdb);
                    const isAdded = Boolean(libMovie);
                    const isWatched = Boolean(libMovie && normalizeStatus(libMovie.estado) === 'completed');
                    const year = part.fecha_estreno ? String(part.fecha_estreno).slice(0, 4) : '';
                    const statusLabel = isWatched ? 'Vista' : (isAdded ? 'Pendiente' : 'No añadida');
                    const statusClass = isWatched ? 'is-watched' : (isAdded ? 'is-pending' : 'is-missing');
                    const poster = safeUrl(part.portada);
                    const metaText = [year, statusLabel].filter(Boolean).join(' · ');

                    return `
                    <article class="tvst-saga-card${isCurrent ? ' is-current' : ''} ${statusClass}"
                        ${isCurrent ? '' : `onclick="openDetail('movie', ${partId})"`}
                        data-saga-part-id="${partId}">
                        <div class="tvst-saga-poster-wrap">
                            ${poster
                                ? `<img src="${escapeHtml(poster)}" alt="${escapeHtml(part.titulo || '')}" loading="lazy">`
                                : `<div class="tvst-rec-fallback">${UI_ICONS.film}</div>`}
                            ${!isAdded ? `
                                <button type="button"
                                    onclick="addSagaPartFromDetail(event, ${partId}, ${colId})"
                                    class="tvst-add-btn"
                                    aria-label="Añadir ${escapeHtml(part.titulo || 'película')}">${UI_ICONS.plus}</button>
                            ` : `
                                <span class="tvst-saga-state-mark ${statusClass}" aria-hidden="true">${isWatched ? UI_ICONS.check : UI_ICONS.clock}</span>
                            `}
                        </div>
                        <p class="tvst-rec-title">${escapeHtml(part.titulo || '')}</p>
                        <p class="tvst-saga-card-meta ${statusClass}">${escapeHtml(metaText)}</p>
                    </article>`;
                }).join('')}
            </div>
        </div>
    `;
}

function updateDetailSagaSection() {
    const root = document.getElementById('detail-saga-root');
    const item = AppState.selectedItem;
    if (!root || !item || item.tipo !== 'movie') return;
    root.innerHTML = renderDetailSagaSection(item);
}

async function hydrateDetailMovieSaga(collectionId, movieId) {
    const colId = Number(collectionId);
    const targetMovieId = Number(movieId);
    if (!Number.isFinite(colId) || colId <= 0) return;
    if (getCachedSagaForDetail(colId)) {
        updateDetailSagaSection();
        return;
    }
    if (typeof getCollectionDetails !== 'function') return;
    try {
        const colData = await getCollectionDetails(colId);
        if (colData && Number(colData.id) > 0) {
            detailSagaCache.set(colId, colData);
        }
        const selected = AppState.selectedItem;
        if (selected?.tipo === 'movie'
            && Number(selected.id_tmdb) === targetMovieId
            && Number(selected.coleccion?.id) === colId) {
            updateDetailSagaSection();
        }
    } catch (error) {
        console.warn('[App] No se pudo hidratar la saga en ficha:', colId, error);
        const root = document.getElementById('detail-saga-root');
        if (root && Number(root.dataset.collectionId) === colId) {
            root.innerHTML = '';
        }
    }
}

async function addSagaPartFromDetail(event, movieId, collectionId) {
    event?.stopPropagation?.();
    const id = Number(movieId);
    if (!Number.isFinite(id) || id <= 0) return;
    await addMovie({ id_tmdb: id, tipo: 'movie' });
    const selected = AppState.selectedItem;
    if (selected?.tipo === 'movie' && Number(selected.coleccion?.id) === Number(collectionId)) {
        if (Number(selected.id_tmdb) === id) {
            const added = AppState.movies.find(m => Number(m.id_tmdb) === id);
            if (added) {
                AppState.selectedItem = { ...added, tipo: 'movie' };
                updateDetailHero(AppState.selectedItem);
                renderDetailInfo(AppState.selectedItem);
                return;
            }
        }
        updateDetailSagaSection();
    }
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
    const sagaColId = item?.tipo === 'movie' ? Number(item?.coleccion?.id) : 0;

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
            ${renderDetailReleaseDateMarkup(item, { defaultCountry: getPreferredProviderCountry() })}
        </div>
        <div id="detail-tags-root">${renderDetailTagsSection(item, inLibrary)}</div>
        ${item?.tipo === 'tv' ? `<div id="episode-ratings-chart-root">${renderEpisodeRatingsChartSection(item)}</div>` : ''}
        ${renderDetailTrailerSection(item)}
        ${(() => {
            const providerGroups = groupWatchProvidersByCategory(providers);
            if (!providerGroups.length) return '';
            return `
            <div class="tvst-info-section">
                <h3>Dónde ver (${escapeHtml(getPreferredProviderCountry())})</h3>
                <div class="tvst-providers-groups">
                    ${providerGroups.map(group => `
                    <div class="tvst-provider-group" data-provider-type="${escapeHtml(group.key)}">
                        <h4 class="tvst-provider-group-label">${escapeHtml(group.label)}</h4>
                        <div class="tvst-providers-row">
                            ${group.providers.map(provider => {
                                const logoUrl = provider.logo_path ? safeUrl(window.getImageUrl(provider.logo_path, 'w92')) : '';
                                const subscribed = (group.key === 'flatrate' || group.key === 'legacy') && isSubscribedProvider(provider.provider_name);
                                return `
                                <span class="tvst-provider-chip${subscribed ? ' is-subscribed' : ''}">
                                    ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="">` : ''}
                                    <span>${escapeHtml(provider.provider_name || '')}</span>
                                    ${subscribed ? '<span class="tvst-provider-chip-badge">Tuya</span>' : ''}
                                </span>
                            `;
                            }).join('')}
                        </div>
                    </div>`).join('')}
                </div>
            </div>`;
        })()}
        ${sagaColId > 0 ? `<div id="detail-saga-root" data-collection-id="${sagaColId}">${renderDetailSagaSection(item)}</div>` : ''}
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

    if (sagaColId > 0 && !getCachedSagaForDetail(sagaColId)) {
        void hydrateDetailMovieSaga(sagaColId, item.id_tmdb);
    }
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

    const canShowEpisodes = AppState.selectedItem?.tipo === 'tv' && isItemAlreadyAdded('tv', AppState.selectedItem?.id_tmdb);
    const nextTab = tab === 'episodes' && canShowEpisodes ? 'episodes' : 'info';

    if (nextTab === 'episodes') {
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
    } else if (key === 'colorMode') {
        persistColorAppearanceCache(next.colorMode, next.gamificationTheme);
        applyGamificationAppearance();
        wrappedModule?.onColorModeChanged?.();
        if (AppState.currentTab === 'profile' && AppState.currentProfileTab === 'achievements') {
            renderProfileAchievements();
        }
    } else if (key === 'gamificationTheme' || key === 'posterStyle' || key === 'celebrationEffects') {
        if (key === 'gamificationTheme') {
            persistColorAppearanceCache(next.colorMode, next.gamificationTheme);
        }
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
    if (gamificationModule?.clearSagaCollectionsCache) {
        gamificationModule.clearSagaCollectionsCache();
    } else {
        void idbSet('seenit_saga_collections_v1', {});
        try { localStorage.removeItem('seenit_saga_collections_v1'); } catch (_) { /* ignore */ }
    }
    providerHydrationQueueInstance?.clear?.();
    detailSagaCache.clear();
    failedProviderFetchKeys.clear();
    attemptedMovieFilterMetaIds.clear();
    AppState.shows.forEach((s) => {
        s.metaCheckedAt = '';
        s.episodios_emitidos = null;
        s.episodios_vistos_count = null;
        s.episodios_consumidos_count = null;
    });
    if (typeof navigator !== 'undefined' && navigator.serviceWorker?.controller) {
        try {
            navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_TMDB_IMAGE_CACHE' });
        } catch (_) { /* ignore */ }
    } else if (typeof caches !== 'undefined') {
        void caches.delete('seenit-tmdb-images-v1').catch(() => {});
    }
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
    const colorMode = getColorModePreference();
    const resolvedColorMode = getResolvedColorMode();
    const colorModeOptions = [
        { value: 'auto', label: 'Automático' },
        { value: 'light', label: 'Claro' },
        { value: 'dark', label: 'Oscuro' },
    ];
    const colorModeHint = colorMode === 'auto'
        ? `Sigue la apariencia de tu dispositivo (actualmente ${resolvedColorMode === 'light' ? 'Claro' : 'Oscuro'}).`
        : (colorMode === 'light'
            ? 'Modo claro con acento azul vibrante y fondos tintados.'
            : 'Modo oscuro cinematográfico.');

    container.innerHTML = `
        <div class="tvst-section-card">
            <h3 class="tvst-settings-card-title">Apariencia</h3>
            <div class="tvst-settings-group-list">
                <div class="tvst-setting-row is-stacked">
                    <div class="tvst-setting-copy">
                        <span class="tvst-setting-label">Modo de color</span>
                        <p class="tvst-setting-hint">${escapeHtml(colorModeHint)}</p>
                    </div>
                    <div class="tvst-appearance-segmented" role="radiogroup" aria-label="Modo de color">
                        ${colorModeOptions.map(opt => {
                            const isActive = colorMode === opt.value;
                            return `<button type="button"
                                role="radio"
                                aria-checked="${isActive ? 'true' : 'false'}"
                                data-color-mode-option="${escapeHtml(opt.value)}"
                                class="tvst-appearance-opt${isActive ? ' is-active' : ''}"
                                onclick="updatePreference('colorMode', '${escapeHtml(opt.value)}')">${escapeHtml(opt.label)}</button>`;
                        }).join('')}
                    </div>
                </div>
            </div>
        </div>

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
                    <div id="settings-gamif-rewards-root">${renderSettingsGamificationRewardsRows()}</div>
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
    const hasPlatform = Boolean(filters.platform || filters.subsOnly);
    const hasGenre = Boolean(filters.genre);
    const hasYear = Boolean(filters.year);
    const hasMinRating = Boolean(filters.minRating);
    const hasSort = Boolean(filters.sort && filters.sort !== 'popularity');
    return [hasPlatform, hasGenre, hasYear, hasMinRating, hasSort].filter(Boolean).length;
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

const EXPLORE_EXCLUDED_RENT_BUY_KEYS = new Set([
    'google play movies',
    'google play peliculas',
    'microsoft store',
    'youtube',
    'youtube premium',
    'chili',
]);

const EXPLORE_PREFERRED_PROVIDER_IDS = {
    netflix: 8,
    'prime video': 119,
    'disney+': 337,
    max: 1899,
    'apple tv': 350,
    'movistar plus+': 149,
    skyshowtime: 1773,
    filmin: 63,
    atresplayer: 62,
    rtve: 541,
};

const EXPLORE_CROSS_TYPE_GENRE_MAP = {
    tv: {
        28: 10759,     // Acción -> Acción y Aventura
        12: 10759,     // Aventura -> Acción y Aventura
        878: 10765,    // Ciencia ficción -> Sci-Fi & Fantasy
        14: 10765,     // Fantasía -> Sci-Fi & Fantasy
        10752: 10768,  // Bélica -> Guerra y Política
    },
    movie: {
        10759: 28,     // Acción y Aventura -> Acción
        10765: 878,    // Sci-Fi & Fantasy -> Ciencia ficción
        10768: 10752,  // Guerra y Política -> Bélica
    },
};

function groupExploreDirectoryProviders(providers = []) {
    const groupsByKey = new Map();
    for (const p of providers || []) {
        const id = Number(p?.provider_id);
        const rawName = String(p?.provider_name || '').trim();
        if (!id || !rawName) continue;
        const normalizedKey = String(p?.normalizedKey || rawName).trim().toLowerCase();
        if (EXPLORE_EXCLUDED_RENT_BUY_KEYS.has(normalizedKey)) continue;

        const canonicalName = normalizeProviderName(rawName) || rawName;
        let group = groupsByKey.get(normalizedKey);
        if (!group) {
            group = {
                key: normalizedKey,
                name: canonicalName,
                ids: [],
                rawEntries: [],
            };
            groupsByKey.set(normalizedKey, group);
        }
        if (!group.ids.includes(id)) {
            group.ids.push(id);
            group.rawEntries.push({ id, rawName });
        }
    }

    const grouped = [];
    for (const group of groupsByKey.values()) {
        const preferredId = EXPLORE_PREFERRED_PROVIDER_IDS[group.key];
        let primary = preferredId && group.ids.includes(preferredId) ? preferredId : null;
        if (!primary) {
            const nonAds = group.rawEntries.find(e => !/\bads\b|\bwith ads\b|\bchannel\b|\bstore\b|\bvideo\b$/i.test(e.rawName));
            primary = nonAds ? nonAds.id : group.ids[0];
        }
        grouped.push({
            provider_id: primary,
            provider_name: group.name,
            normalizedKey: group.key,
            allIds: group.ids,
        });
    }

    grouped.sort((a, b) => (a.provider_name || '').localeCompare(b.provider_name || '', 'es'));
    return grouped;
}

async function ensureExplorePlatformOptions(mediaType = AppState.exploreTrendingTab) {
    const type = mediaType === 'movie' ? 'movie' : 'tv';
    const country = getPreferredProviderCountry();
    const cacheKey = `${type}:${country}`;
    const select = document.getElementById('explore-filter-platform');
    if (!select) return;

    let providers = AppState.exploreProvidersCache?.[cacheKey];
    if (!Array.isArray(providers) && typeof window.getWatchProviderDirectory === 'function') {
        try {
            providers = await window.getWatchProviderDirectory(type, country);
            if (!AppState.exploreProvidersCache || typeof AppState.exploreProvidersCache !== 'object') {
                AppState.exploreProvidersCache = {};
            }
            AppState.exploreProvidersCache[cacheKey] = providers;
        } catch (err) {
            console.warn('[Explore] No se pudieron cargar los proveedores:', err);
            providers = [];
        }
    }

    const list = groupExploreDirectoryProviders(Array.isArray(providers) ? providers : []);
    if (!AppState.exploreProviderIdsByOption || typeof AppState.exploreProviderIdsByOption !== 'object') {
        AppState.exploreProviderIdsByOption = {};
    }
    const idMap = {};
    for (const entry of list) {
        idMap[String(entry.provider_id)] = entry.allIds;
    }
    AppState.exploreProviderIdsByOption[cacheKey] = idMap;

    let currentPlatform = String(AppState.exploreFilters?.platform || (AppState.exploreFilters?.subsOnly ? 'subs' : ''));
    const currentKey = String(AppState.exploreFilters?.platformKey || '').trim().toLowerCase();
    let matchedEntry = currentPlatform && currentPlatform !== 'subs'
        ? list.find(p => String(p.provider_id) === currentPlatform || p.allIds.includes(Number(currentPlatform)))
        : null;
    if (!matchedEntry && currentKey) {
        matchedEntry = list.find(p => p.normalizedKey === currentKey) || null;
    }

    const isValid = !currentPlatform || currentPlatform === 'subs' || Boolean(matchedEntry);
    if (matchedEntry) {
        currentPlatform = String(matchedEntry.provider_id);
        if (AppState.exploreFilters) {
            AppState.exploreFilters.platform = currentPlatform;
            AppState.exploreFilters.platformKey = matchedEntry.normalizedKey;
        }
    } else if (!isValid && AppState.exploreFilters) {
        AppState.exploreFilters.platform = '';
        AppState.exploreFilters.platformKey = '';
        AppState.exploreFilters.subsOnly = false;
        currentPlatform = '';
    }

    select.innerHTML = [
        '<option value="">Todas las plataformas</option>',
        '<option value="subs">Mis plataformas</option>',
        ...list.map(p => `<option value="${Number(p.provider_id)}">${escapeHtml(p.provider_name || '')}</option>`),
    ].join('');
    select.value = isValid ? currentPlatform : '';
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
                AppState.exploreGenresCache = {};
            }
            AppState.exploreGenresCache[type] = genres;
        } catch (err) {
            console.warn('[Explore] No se pudieron cargar los géneros:', err);
            genres = [];
        }
    }

    const rawList = Array.isArray(genres) ? genres : [];
    const list = rawList.map(g => ({
        id: Number(g.id),
        name: typeof translateGenreToSpanish === 'function' ? translateGenreToSpanish(g.name || '', g.id) : (g.name || ''),
    }));
    list.sort((a, b) => a.name.localeCompare(b.name, 'es'));

    let currentGenre = String(AppState.exploreFilters?.genre || '');
    let matchedGenre = currentGenre ? list.find(g => String(g.id) === currentGenre) : null;
    if (!matchedGenre && currentGenre) {
        const mappedId = EXPLORE_CROSS_TYPE_GENRE_MAP[type]?.[Number(currentGenre)];
        if (mappedId) {
            matchedGenre = list.find(g => g.id === mappedId) || null;
        }
        if (!matchedGenre && AppState.exploreFilters?.genreKey) {
            const gKey = String(AppState.exploreFilters.genreKey).toLowerCase();
            matchedGenre = list.find(g => g.name.toLowerCase() === gKey) || null;
        }
    }

    const stillValid = !currentGenre || Boolean(matchedGenre);
    if (matchedGenre) {
        currentGenre = String(matchedGenre.id);
        if (AppState.exploreFilters) {
            AppState.exploreFilters.genre = currentGenre;
            AppState.exploreFilters.genreKey = matchedGenre.name.toLowerCase();
        }
    } else if (!stillValid && AppState.exploreFilters) {
        AppState.exploreFilters.genre = '';
        AppState.exploreFilters.genreKey = '';
        currentGenre = '';
    }

    select.innerHTML = [
        '<option value="">Todos los géneros</option>',
        ...list.map(g => `<option value="${Number(g.id)}">${escapeHtml(g.name || '')}</option>`),
    ].join('');
    select.value = stillValid ? currentGenre : '';
}

function syncExploreFilterControls() {
    const filters = AppState.exploreFilters || { platform: '', platformKey: '', subsOnly: false, genre: '', genreKey: '', year: '', minRating: '', sort: 'popularity' };
    const isOpen = Boolean(AppState.exploreFiltersOpen);
    const activeCount = getActiveExploreFilterCount(filters);
    const bar = document.getElementById('explore-filters-bar');
    const panel = document.getElementById('explore-filters-panel');
    const toggleBtn = document.getElementById('explore-filters-toggle');
    const toggleLabel = document.getElementById('explore-filters-toggle-label');
    const platformSel = document.getElementById('explore-filter-platform');
    const genreSel = document.getElementById('explore-filter-genre');
    const yearSel = document.getElementById('explore-filter-year');
    const ratingSel = document.getElementById('explore-filter-rating');
    const sortSel = document.getElementById('explore-filter-sort');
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
    const currentPlatformVal = filters.platform || (filters.subsOnly ? 'subs' : '');
    if (platformSel && platformSel.value !== String(currentPlatformVal)) {
        platformSel.value = String(currentPlatformVal);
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
    if (sortSel && sortSel.value !== String(filters.sort || 'popularity')) {
        sortSel.value = String(filters.sort || 'popularity');
    }
    if (resetBtn) {
        resetBtn.classList.toggle('hidden', activeCount === 0);
    }
}

function onExploreFilterChange() {
    const platformSel = document.getElementById('explore-filter-platform');
    const genreSel = document.getElementById('explore-filter-genre');
    const platform = platformSel?.value || '';
    const platformLabel = platform && platform !== 'subs'
        ? (platformSel?.selectedOptions?.[0]?.textContent || '')
        : '';
    const platformKey = platformLabel ? (normalizeProviderName(platformLabel) || platformLabel).toLowerCase() : '';
    const genre = genreSel?.value || '';
    const genreLabel = genre ? (genreSel?.selectedOptions?.[0]?.textContent || '') : '';
    const year = document.getElementById('explore-filter-year')?.value || '';
    const minRating = document.getElementById('explore-filter-rating')?.value || '';
    const sort = document.getElementById('explore-filter-sort')?.value || 'popularity';
    AppState.exploreFilters = {
        ...AppState.exploreFilters,
        platform,
        platformKey,
        subsOnly: platform === 'subs',
        genre,
        genreKey: genreLabel.toLowerCase(),
        year,
        minRating,
        sort,
    };
    syncExploreFilterControls();
    setScrollTop(0, 'auto');
    void renderExplore();
}

function toggleExploreSubsFilter() {
    const nextSubsOnly = !AppState.exploreFilters?.subsOnly;
    AppState.exploreFilters = {
        ...AppState.exploreFilters,
        subsOnly: nextSubsOnly,
        platform: nextSubsOnly ? 'subs' : '',
        platformKey: '',
    };
    syncExploreFilterControls();
    setScrollTop(0, 'auto');
    void renderExplore();
}

function resetExploreFilters() {
    AppState.exploreFilters = { platform: '', platformKey: '', subsOnly: false, genre: '', genreKey: '', year: '', minRating: '', sort: 'popularity' };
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

    const heroBadgeSlot = renderPosterProviderSlotMarkup(hero, {
        tipo: heroType,
        variant: 'poster',
        placement: 'hero-corner',
    });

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
            ${heroBadgeSlot}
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
                const cardBadgeSlot = renderPosterProviderSlotMarkup(item, {
                    tipo,
                    variant: 'poster',
                    placement: 'above-meta',
                });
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
                        ${cardBadgeSlot}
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

const forYouFetchInflight = { tv: null, movie: null };

function getForYouPlatformSignature(mediaType = 'tv') {
    const type = mediaType === 'movie' ? 'movie' : 'tv';
    const subs = (getPreferences().mySubscriptions || []).join(',');
    return `${type}:${subs}:${getPreferredProviderCountry()}`;
}

function getForYouCacheSignature(mediaType = 'tv') {
    return `${getForYouPlatformSignature(mediaType)}:${AppState.libraryRevision}`;
}

async function ensureForYouDiscoverPool(mediaType = 'tv') {
    const type = mediaType === 'movie' ? 'movie' : 'tv';
    if (typeof window.discoverMedia !== 'function' || (typeof hasTmdbConfig === 'function' && !hasTmdbConfig())) {
        return false;
    }

    const sig = getForYouCacheSignature(type);
    const platformSig = getForYouPlatformSignature(type);
    if (AppState.forYouCache?.[type]?.sig === sig) {
        return false;
    }

    const tasteProfile = buildUserTasteProfile(AppState.movies, AppState.shows, type);
    const subs = getPreferences().mySubscriptions || [];
    if (!tasteProfile.hasSignals && !subs.length) {
        AppState.forYouCache[type] = { sig, platformSig, items: [], discoverCameFromUserSubs: false };
        return false;
    }

    if (forYouFetchInflight[type]) {
        return forYouFetchInflight[type];
    }

    forYouFetchInflight[type] = (async () => {
        try {
            const country = getPreferredProviderCountry();
            let providerIds = [];
            if (subs.length) {
                if (typeof window.resolveSubscriptionProviderIds === 'function') {
                    providerIds = await window.resolveSubscriptionProviderIds(subs, type, country);
                }
                if (!providerIds.length) {
                    if (!AppState.forYouCache || typeof AppState.forYouCache !== 'object') {
                        AppState.forYouCache = { tv: null, movie: null };
                    }
                    AppState.forYouCache[type] = { sig: getForYouCacheSignature(type), platformSig, items: [], discoverCameFromUserSubs: false };
                    return true;
                }
            }

            const genreId = tasteProfile.topGenreIds?.[0] || '';
            const primaryResp = await window.discoverMedia(type, {
                genreId,
                providerIds,
                watchRegion: country,
                minRating: 6.5,
                sortBy: 'popularity',
                limit: 20,
            });
            const primaryItems = Array.isArray(primaryResp?.results) ? primaryResp.results : [];
            let merged = primaryItems.map(item => ({ ...item, _fromSubsDiscover: providerIds.length > 0 }));

            if (genreId && merged.length < 6) {
                try {
                    const fallbackResp = await window.discoverMedia(type, {
                        providerIds,
                        watchRegion: country,
                        minRating: 6.0,
                        sortBy: 'popularity',
                        limit: 20,
                    });
                    const extraItems = Array.isArray(fallbackResp?.results) ? fallbackResp.results : [];
                    const seenIds = new Set(merged.map(i => Number(i.id_tmdb)));
                    for (const extra of extraItems) {
                        const eid = Number(extra?.id_tmdb);
                        if (!eid || seenIds.has(eid)) continue;
                        seenIds.add(eid);
                        merged.push({ ...extra, _fromSubsDiscover: providerIds.length > 0 });
                    }
                } catch (_) {
                    // Ignore fallback failure
                }
            }

            if (subs.length && tasteProfile.seedMap instanceof Map && tasteProfile.seedMap.size > 0 && typeof window.getWatchProviders === 'function') {
                const excludedIds = buildExcludedIdSet(AppState.movies, AppState.shows, AppState.deletedIds, type);
                const mergedIds = new Set(merged.map(i => Number(i.id_tmdb)));
                const topSeeds = [...tasteProfile.seedMap.values()]
                    .sort((a, b) => (b.sourceWeight || 0) - (a.sourceWeight || 0))
                    .map(entry => entry.item)
                    .filter(item => item && !excludedIds.has(Number(item.id_tmdb)) && !mergedIds.has(Number(item.id_tmdb)))
                    .slice(0, 6);

                if (topSeeds.length) {
                    await mapPool(topSeeds, 3, async (seedItem) => {
                        const sid = Number(seedItem.id_tmdb);
                        let providers = typeof window.getCachedWatchProviders === 'function'
                            ? window.getCachedWatchProviders(type, sid)
                            : null;
                        if (!Array.isArray(providers)) {
                            try {
                                providers = await window.getWatchProviders(type, sid);
                            } catch (_) {
                                providers = null;
                            }
                        }
                        if (Array.isArray(providers)) {
                            const withProviders = { ...seedItem, watch_providers: providers };
                            if (getCandidateMatchedPlatforms(withProviders, subs).length > 0) {
                                merged.push(withProviders);
                            }
                        }
                    });
                }
            }

            if (!AppState.forYouCache || typeof AppState.forYouCache !== 'object') {
                AppState.forYouCache = { tv: null, movie: null };
            }
            AppState.forYouCache[type] = {
                sig: getForYouCacheSignature(type),
                platformSig,
                items: merged,
                discoverCameFromUserSubs: providerIds.length > 0,
            };
            return true;
        } catch (_) {
            return false;
        } finally {
            forYouFetchInflight[type] = null;
        }
    })();

    return forYouFetchInflight[type];
}

function getExploreForYouRecommendations(mediaType = 'tv', { limit = 12 } = {}) {
    const type = mediaType === 'movie' ? 'movie' : 'tv';
    const tasteProfile = buildUserTasteProfile(AppState.movies, AppState.shows, type);
    const subs = getPreferences().mySubscriptions || [];
    if (!tasteProfile.hasSignals && !subs.length) return [];

    const platformSig = getForYouPlatformSignature(type);
    const validCache = AppState.forYouCache?.[type]?.platformSig === platformSig ? AppState.forYouCache[type] : null;
    const excludedIds = buildExcludedIdSet(AppState.movies, AppState.shows, AppState.deletedIds, type);
    const rawPool = [
        ...(validCache?.items || []),
        ...(AppState.trendingCache?.[type] || []),
    ];
    const enrichedPool = rawPool.map((item) => {
        const id = Number(item?.id_tmdb);
        if (!id) return item;
        if (Array.isArray(item.watch_providers)) return item;
        const cached = typeof window.getCachedWatchProviders === 'function'
            ? window.getCachedWatchProviders(type, id)
            : null;
        return Array.isArray(cached) ? { ...item, watch_providers: cached } : item;
    });

    return rankCrossRecommendations({
        discoverPool: enrichedPool,
        tasteProfile,
        mySubscriptions: subs,
        excludedIds,
        mediaType: type,
        limit,
        discoverCameFromUserSubs: Boolean(validCache?.discoverCameFromUserSubs),
    });
}

function renderForYouSectionMarkup(recs = [], mediaType = 'tv') {
    if (!Array.isArray(recs) || !recs.length) return '';
    return `
        <section class="tvst-for-you-section" id="explore-for-you-section" aria-label="Para ti en tus plataformas">
            <div class="tvst-explore-section-head">
                <h2 class="tvst-explore-section-title">Para ti en tus plataformas</h2>
                <span class="tvst-explore-section-badge">${recs.length} sugerencias</span>
            </div>
            <div class="tvst-for-you-rail">
                ${recs.map((item) => {
                    const tipo = item.tipo === 'movie' ? 'movie' : 'tv';
                    const idTmdb = Number(item.id_tmdb) || 0;
                    const added = isItemAlreadyAdded(tipo, idTmdb);
                    const posterUrl = safeUrl(item.portada || item.backdrop);
                    const slotHtml = renderPosterProviderSlotMarkup(item, {
                        tipo,
                        variant: 'compact',
                        placement: 'bottom-left',
                    });
                    const genresAttr = escapeHtml(extractDetailGenres(item).join('|'));
                    const matchedGenresAttr = escapeHtml((item._matchedGenres || []).join('|'));
                    return `
                        <article class="tvst-for-you-card" data-for-you-id="${tipo}:${idTmdb}" onclick="openDetail('${tipo}', ${idTmdb})">
                            <div class="tvst-for-you-poster-wrap">
                                ${posterUrl
                                    ? `<img src="${escapeHtml(posterUrl)}" alt="${escapeHtml(item.titulo || '')}" loading="lazy">`
                                    : `<div class="tvst-poster-fallback">${tipo === 'movie' ? UI_ICONS.film : UI_ICONS.tv}</div>`}
                                <button type="button"
                                    class="tvst-add-btn${added ? ' is-added' : ''}"
                                    ${added ? 'disabled' : ''}
                                    onclick="event.stopPropagation();${added ? '' : `addItem('${tipo}', ${idTmdb})`}"
                                    aria-label="${added ? 'Ya añadido' : 'Añadir'}">${added ? UI_ICONS.check : UI_ICONS.plus}</button>
                                ${slotHtml}
                            </div>
                            <p class="tvst-for-you-reason"
                                data-for-you-reason="${tipo}:${idTmdb}"
                                data-seed-title="${escapeHtml(item._seedTitle || '')}"
                                data-matched-genres="${matchedGenresAttr}"
                                data-genres="${genresAttr}"
                                data-on-user-platform="${item._onUserPlatform ? '1' : '0'}">${escapeHtml(item._reason || 'Recomendado para ti')}</p>
                            <h3 class="tvst-for-you-title">${escapeHtml(item.titulo || 'Sin título')}</h3>
                        </article>
                    `;
                }).join('')}
            </div>
        </section>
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

    const renderGen = ++exploreRenderGen;
    setExploreTrendingTabsVisible(true);
    setExploreFiltersBarVisible(true);
    initExploreYearOptions();
    syncExploreFilterControls();
    await Promise.all([
        ensureExplorePlatformOptions(mediaType),
        ensureExploreGenreOptions(mediaType),
    ]);
    if (renderGen !== exploreRenderGen) return;
    syncExploreFilterControls();

    const filters = AppState.exploreFilters || {};
    if (hasActiveExploreFilters(filters) && typeof window.discoverMedia === 'function') {
        const typeLabel = mediaType === 'movie' ? 'Películas' : 'Series';
        list.className = 'tvst-search-list';
        list.innerHTML = `
            <div class="tvst-explore-section-head">
                <h2 class="tvst-explore-section-title">Descubrir · ${escapeHtml(typeLabel)}</h2>
                <span class="tvst-explore-section-badge">TMDB Discover</span>
            </div>
            ${renderExploreRowsSkeleton(5)}
        `;

        try {
            let providerIds = [];
            if (filters.platform === 'subs' || filters.subsOnly) {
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
            } else if (filters.platform) {
                const pid = Number(filters.platform);
                if (pid > 0) {
                    const cacheKey = `${mediaType}:${getPreferredProviderCountry()}`;
                    const groupIds = AppState.exploreProviderIdsByOption?.[cacheKey]?.[String(pid)];
                    providerIds = Array.isArray(groupIds) && groupIds.length ? groupIds : [pid];
                }
            }

            const payload = await window.discoverMedia(mediaType, {
                genreId: filters.genre || '',
                providerIds,
                watchRegion: getPreferredProviderCountry(),
                year: filters.year || '',
                minRating: filters.minRating || '',
                sortBy: filters.sort || 'popularity',
                limit: 20,
            });

            const liveQuery = (document.getElementById('search-input')?.value || '').trim();
            if (renderGen !== exploreRenderGen || liveQuery.length > 0 || AppState.exploreTrendingTab !== mediaType || !hasActiveExploreFilters(AppState.exploreFilters)) {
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
            void hydrateExploreProviderBadges(results, { limit: 20 });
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

    const triggerBackgroundForYou = () => {
        if (AppState.forYouCache?.[mediaType]?.sig === getForYouCacheSignature(mediaType)) return;
        void ensureForYouDiscoverPool(mediaType).then((updated) => {
            if (!updated) return;
            const liveQuery = (document.getElementById('search-input')?.value || '').trim();
            if (AppState.currentTab !== 'explore' || liveQuery.length > 0 || AppState.exploreTrendingTab !== mediaType || hasActiveExploreFilters(AppState.exploreFilters)) {
                return;
            }
            const nextTrending = AppState.trendingCache?.[mediaType] || [];
            const nextRecs = getExploreForYouRecommendations(mediaType);
            if (!nextTrending.length && !nextRecs.length) return;
            const nextForYouHtml = renderForYouSectionMarkup(nextRecs, mediaType);
            list.className = 'tvst-trending-view';
            list.innerHTML = `${renderTrendingShowcase(nextTrending, { mediaType })}${nextForYouHtml}`;
            void hydrateExploreProviderBadges([...nextTrending, ...nextRecs], { limit: 20 });
        });
    };

    const cachedList = AppState.trendingCache?.[mediaType] || [];
    if (cachedList.length) {
        const forYouRecs = getExploreForYouRecommendations(mediaType);
        const forYouHtml = renderForYouSectionMarkup(forYouRecs, mediaType);
        list.className = 'tvst-trending-view';
        list.innerHTML = `${renderTrendingShowcase(cachedList, { mediaType })}${forYouHtml}`;
        void hydrateExploreProviderBadges([...cachedList, ...forYouRecs], { limit: 20 });
        triggerBackgroundForYou();
        return;
    }

    const sectionTitle = mediaType === 'movie' ? 'Tendencias hoy · Películas' : 'Tendencias hoy · Series';
    const initialForYouRecs = getExploreForYouRecommendations(mediaType);
    const initialForYouHtml = renderForYouSectionMarkup(initialForYouRecs, mediaType);
    list.className = 'tvst-trending-view';
    list.innerHTML = `
        <div class="tvst-explore-section-head">
            <h2 class="tvst-explore-section-title">${escapeHtml(sectionTitle)}</h2>
            <span class="tvst-explore-section-badge">Top 10 · TMDB</span>
        </div>
        ${renderExploreTrendingSkeleton({ gridCount: 6 })}
        ${initialForYouHtml}
    `;

    try {
        if (!trendingFetchInflight[mediaType]) {
            trendingFetchInflight[mediaType] = window.getTrendingSuggestions(mediaType, 10).finally(() => {
                trendingFetchInflight[mediaType] = null;
            });
        }
        const [trending] = await Promise.all([
            trendingFetchInflight[mediaType],
            ensureForYouDiscoverPool(mediaType),
        ]);
        const normalized = Array.isArray(trending) ? trending.slice(0, 10) : [];
        if (!AppState.trendingCache || typeof AppState.trendingCache !== 'object') {
            AppState.trendingCache = { tv: [], movie: [] };
        }
        AppState.trendingCache[mediaType] = normalized;

        const liveQuery = (document.getElementById('search-input')?.value || '').trim();
        if (liveQuery.length > 0 || AppState.exploreTrendingTab !== mediaType || hasActiveExploreFilters(AppState.exploreFilters)) return;

        const forYouRecs = getExploreForYouRecommendations(mediaType);
        const forYouHtml = renderForYouSectionMarkup(forYouRecs, mediaType);

        if (normalized.length || forYouRecs.length) {
            list.className = 'tvst-trending-view';
            list.innerHTML = `${renderTrendingShowcase(normalized, { mediaType })}${forYouHtml}`;
            void hydrateExploreProviderBadges([...normalized, ...forYouRecs], { limit: 20 });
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

function invalidateOrderedEpisodesCache(tvId = null, options = {}) {
    const clearSeasons = options?.clearSeasons !== false;
    if (tvId == null) {
        orderedEpisodesCache.clear();
        orderedEpisodesInflight.clear();
        if (clearSeasons && typeof clearSeasonDetailsCache === 'function') clearSeasonDetailsCache();
        return;
    }
    const prefix = `${tvId}:`;
    for (const key of [...orderedEpisodesCache.keys()]) {
        if (key.startsWith(prefix)) orderedEpisodesCache.delete(key);
    }
    for (const key of [...orderedEpisodesInflight.keys()]) {
        if (key.startsWith(prefix)) orderedEpisodesInflight.delete(key);
    }
    if (clearSeasons && typeof clearSeasonDetailsCache === 'function') clearSeasonDetailsCache(tvId);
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

        const badgeSlot = renderPosterProviderSlotMarkup(item, {
            tipo,
            variant: 'compact',
            placement: 'bottom-left',
        });

        return `
        <article class="tvst-search-row" onclick="openDetail('${tipo}', ${idTmdb})">
            <div class="tvst-search-poster">
                ${posterUrl
                    ? `<img src="${escapeHtml(posterUrl)}" alt="">`
                    : `<div class="tvst-poster-fallback">${UI_ICONS.film}</div>`}
                ${showRank ? `<span class="tvst-trending-rank">#${idx + 1}</span>` : ''}
                ${badgeSlot}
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
    void hydrateExploreProviderBadges(AppState.lastSearchResults, { limit: 20 });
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
    container.innerHTML = renderDetailEpisodesSkeleton(3);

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
        tags: normalizeCustomTags(existingItem.tags),
        generos: (() => {
            const freshGenres = extractDetailGenres(freshDetails);
            if (freshGenres.length) return freshGenres;
            return extractDetailGenres(existingItem);
        })(),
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
        recommendations: (Array.isArray(freshDetails?.recommendations) && freshDetails.recommendations.length)
            ? freshDetails.recommendations
            : (Array.isArray(existingItem?.recommendations) ? existingItem.recommendations : []),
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

    const heroGenresEl = document.getElementById('modal-hero-genres');
    if (heroGenresEl) {
        const genresLine = formatDetailHeaderGenres(item, 4);
        heroGenresEl.textContent = genresLine;
        heroGenresEl.classList.toggle('hidden', !genresLine);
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
        activateModalFocus('episode-modal');
        const scroll = document.querySelector('#episode-modal .tvst-modal-scroll');
        if (scroll) {
            scroll.scrollTop = 0;
            requestAnimationFrame(() => { scroll.scrollTop = 0; });
        }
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
    deactivateModalFocus('episode-modal');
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
        activateModalFocus('person-modal');
        syncHashForAppState();
        const scroll = modal?.querySelector('.tvst-modal-scroll');
        if (scroll) {
            scroll.scrollTop = 0;
            requestAnimationFrame(() => { scroll.scrollTop = 0; });
        }
    } catch (error) {
        console.error('[App] Error abriendo persona:', error);
        showToast('Error al cargar el actor', 'error');
    } finally {
        showLoading(false);
    }
}

function closePersonModal() {
    document.getElementById('person-modal')?.classList.add('hidden');
    deactivateModalFocus('person-modal');
    AppState.selectedPerson = null;
    syncHashForAppState();
}

function openDetailFromPerson(tipo, id_tmdb) {
    closePersonModal();
    openDetail(tipo, id_tmdb);
}

function prepareDetailModalSkeleton(type, libraryItem) {
    const hero = document.getElementById('modal-hero');
    const detailTabs = document.getElementById('detail-tabs');
    const episodesTab = document.getElementById('detail-episodes-tab');
    const episodesPanel = document.getElementById('modal-episodes');
    const infoPanel = document.getElementById('detail-info-panel');
    const episodesList = document.getElementById('episodes-list');
    const addBar = document.getElementById('modal-add-bar');

    if (libraryItem) {
        hero?.classList.remove('is-skeleton');
        updateDetailHero({ ...libraryItem, tipo: type });
    } else {
        if (hero) {
            hero.classList.add('is-skeleton');
            hero.style.backgroundImage = 'none';
        }
        const titleEl = document.getElementById('modal-title');
        if (titleEl) titleEl.textContent = '';
        const metaEl = document.getElementById('modal-hero-meta');
        if (metaEl) metaEl.textContent = '';
        const pctEl = document.getElementById('modal-hero-progress-label');
        if (pctEl) pctEl.textContent = '';
        const fillEl = document.getElementById('modal-hero-progress');
        if (fillEl) fillEl.style.width = '0%';
        const ratingEl = document.getElementById('modal-hero-tmdb-rating');
        if (ratingEl) {
            ratingEl.innerHTML = '';
            ratingEl.classList.add('hidden');
        }
        document.getElementById('modal-hero-status')?.classList.add('hidden');
        const heroGenresEl = document.getElementById('modal-hero-genres');
        if (heroGenresEl) {
            heroGenresEl.textContent = '';
            heroGenresEl.classList.add('hidden');
        }
        document.getElementById('modal-hero-remaining')?.classList.add('hidden');
        document.getElementById('modal-hero-trailer-btn')?.classList.add('hidden');
        const actionsEl = document.getElementById('modal-hero-actions');
        if (actionsEl) actionsEl.innerHTML = '';
        addBar?.classList.add('hidden');
    }

    const isTvAdded = type === 'tv' && Boolean(libraryItem);
    if (detailTabs && episodesTab && episodesPanel) {
        if (isTvAdded) {
            detailTabs.classList.remove('hidden');
            episodesTab.classList.remove('hidden');
        } else {
            detailTabs.classList.add('hidden');
            episodesTab.classList.add('hidden');
            episodesPanel.classList.add('hidden');
        }
    }
    switchDetailTab('info', { skipHashSync: true });
    if (infoPanel) infoPanel.innerHTML = renderDetailInfoSkeleton(type);
    if (isTvAdded && episodesList) {
        episodesList.innerHTML = renderDetailEpisodesSkeleton(3);
    }
}

async function openDetail(type, id_tmdb) {
    const modal = document.getElementById('detail-modal');
    modal.classList.remove('hidden');
    activateModalFocus('detail-modal');
    const scrollEl = modal.querySelector('.tvst-modal-scroll');
    if (scrollEl) scrollEl.scrollTop = 0;
    document.getElementById('modal-actions')?.classList.add('hidden');
    AppState.detailCriticaEditing = false;
    AppState.activeTrailerKey = null;
    closeDetailMenu();

    try {
        const libraryItem = type === 'movie'
            ? AppState.movies.find(m => m.id_tmdb === id_tmdb)
            : AppState.shows.find(s => s.id_tmdb === id_tmdb);
        let item = libraryItem;

        const castMissingIds = Array.isArray(item?.credits?.cast)
            && item.credits.cast.length > 0
            && !item.credits.cast.some(p => Number(p.id) > 0);
        const currentCountry = getPreferredProviderCountry();
        const resolvedGenres = extractDetailGenres(item);
        const needsGenresHydration = !resolvedGenres.length;
        const needsCollectibleFields = !Array.isArray(item?.paises) || (type === 'movie' && item?.coleccion === undefined);
        const needsFreshDetails = !item?.overview || !item?.credits?.cast?.length || castMissingIds || !item?.recommendations?.length || !item?.backdrop || needsCollectibleFields || needsGenresHydration;
        const needsProviders = !item?.watch_providers?.length || itemNeedsWatchProvidersRefresh(item);
        const needsVideos = areTrailersEnabled() && !Array.isArray(item?.videos);
        const needsReleaseDate = type === 'movie' && Boolean(libraryItem) && libraryItem.release_date_country !== currentCountry;

        if (needsFreshDetails) {
            prepareDetailModalSkeleton(type, libraryItem);
        }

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
                saveLocalData();
            } else {
                item = merged;
            }
        } else if (libraryItem && (!Array.isArray(libraryItem.generos) || !libraryItem.generos.length) && resolvedGenres.length) {
            libraryItem.generos = resolvedGenres;
            item = libraryItem;
            saveLocalData();
        }

        if (watchProviders?.length) {
            item.watch_providers = watchProviders;
            if (libraryItem) {
                libraryItem.watch_providers = watchProviders;
                saveLocalData();
            }
        }
        if (Array.isArray(item?.watch_providers)) {
            updateProviderBadgeSlotsInDom(type, id_tmdb, item);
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
        document.getElementById('modal-hero')?.classList.remove('is-skeleton');

        updateDetailHero(AppState.selectedItem);

        renderDetailInfo(AppState.selectedItem);

        const isTvAdded = type === 'tv' && isItemAlreadyAdded('tv', AppState.selectedItem?.id_tmdb);
        if (isTvAdded) {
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
            document.getElementById('detail-info-panel')?.classList.remove('hidden');
            switchDetailTab('info', { skipHashSync: true });
        }
        if (scrollEl) {
            scrollEl.scrollTop = 0;
            requestAnimationFrame(() => { scrollEl.scrollTop = 0; });
        }
        syncHashForAppState();
    } catch (error) {
        console.error('[App] Error abriendo detalle:', error);
        document.getElementById('modal-hero')?.classList.remove('is-skeleton');
        const infoPanel = document.getElementById('detail-info-panel');
        if (infoPanel && infoPanel.querySelector('.tvst-detail-skeleton')) {
            infoPanel.innerHTML = emptyState('film', 'No se pudo cargar la ficha', {
                subtitle: 'Comprueba tu conexión e inténtalo de nuevo.',
            });
        }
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
    deactivateModalFocus('detail-modal');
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
        list.innerHTML = renderExploreRowsSkeleton(4);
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

    const authOptions = forceAccountPickerOnNextConnect
        ? { prompt: 'select_account', force: true }
        : {};

    try {
        if (typeof hasGoogleConfig === 'function' && !hasGoogleConfig()) {
            throw new Error('CONFIG_MISSING');
        }
        if (typeof isDriveServiceReady === 'function' && isDriveServiceReady()) {
            await authenticate(authOptions);
        } else {
            await initDriveService();
            await authenticate(authOptions);
        }
        setPersistedDriveConnected(true);
        forceAccountPickerOnNextConnect = false;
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
 * Cambia a otra cuenta de Google Drive limpiando caché de sesión/archivo y forzando el selector de cuenta.
 */
async function switchDriveAccount() {
    const configError = getConfigSetupError();
    if (configError) {
        showToast(configError, 'error');
        return;
    }

    // Guardar copia local de la cuenta actual antes de abrir el selector (sincrono para preservar user activation)
    if (AppState.driveUserId) {
        flushSaveLocalData();
        saveLocalDataImmediate();
    }

    try {
        if (typeof hasGoogleConfig === 'function' && !hasGoogleConfig()) {
            throw new Error('CONFIG_MISSING');
        }
        if (typeof isDriveServiceReady === 'function' && isDriveServiceReady()) {
            await authenticate({ prompt: 'select_account', force: true });
        } else {
            await initDriveService();
            await authenticate({ prompt: 'select_account', force: true });
        }

        if (typeof resetDriveDataFileCache === 'function') {
            resetDriveDataFileCache();
        }
        clearTimeout(syncToDriveTimeout);
        AppState.syncDirty = false;
        AppState.driveLoadOk = false;
        setPersistedDriveConnected(true);
        forceAccountPickerOnNextConnect = false;

        await enterAppAfterDrive();
        renderCurrentView();
        renderSettings();
        const activeUser = getStoredDriveUser();
        const label = activeUser?.email || activeUser?.name || '';
        showToast(label ? `Cuenta cambiada a ${label}` : 'Cuenta de Google cambiada', 'success');
    } catch (error) {
        console.error('[App] Error cambiando de cuenta Google:', error);
        const msg = typeof formatDriveError === 'function'
            ? formatDriveError(error)
            : String(error?.error || error?.message || error || '');
        if (msg.includes('popup_closed') || msg.includes('access_denied')) {
            showToast('Cambio de cuenta cancelado', 'info');
        } else if (msg.includes('popup_failed') || msg.includes('popup_timeout') || msg.toLowerCase().includes('popup')) {
            showToast('El navegador bloqueó el popup de Google. Permite popups para este sitio.', 'error');
        } else {
            showToast(msg ? `No se pudo cambiar de cuenta: ${msg}` : 'No se pudo cambiar de cuenta', 'error');
        }
    }
}

/**
 * Desconecta de Google Drive
 */
function disconnectDrive() {
    const prevUserId = AppState.driveUserId;
    signOut();
    setPersistedDriveConnected(false);
    forceAccountPickerOnNextConnect = true;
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
    const switchAccountBtn = document.getElementById('btn-switch-drive-account');
    const syncBtn = document.getElementById('btn-sync-drive');

    if (!statusDiv || !connectBtn || !disconnectBtn) {
        console.warn('[App] No se encontraron elementos de UI de Drive');
        return;
    }

    const origin = window.location.origin;
    if (originHint) {
        originHint.textContent = `Origen actual: ${origin} — debe coincidir con un origen autorizado en Google Cloud Console.`;
    }

    const storedUser = getStoredDriveUser();
    const userLabel = storedUser?.email || storedUser?.name || '';
    const hasCachedAccount = Boolean(connected || AppState.driveUserId || storedUser?.id);

    if (connected) {
        const accountSuffix = userLabel ? ` (${escapeHtml(userLabel)})` : '';
        statusDiv.innerHTML = `
            <span class="tvst-drive-badge is-connected">
                ${UI_ICONS.check}
                <span>Conectado${accountSuffix} — los cambios se sincronizan automáticamente</span>
            </span>
        `;
        connectBtn.classList.add('hidden');
        disconnectBtn.classList.remove('hidden');
        switchAccountBtn?.classList.remove('hidden');
        syncBtn?.classList.remove('hidden');
    } else if (hasCachedAccount) {
        const accountSuffix = userLabel ? ` (${escapeHtml(userLabel)})` : '';
        statusDiv.innerHTML = `
            <span class="tvst-drive-badge is-disconnected">
                ${UI_ICONS.alert}
                <span>Sesión caducada${accountSuffix} — reconecta para sincronizar</span>
            </span>
        `;
        connectBtn.textContent = 'Reconectar Google Drive';
        connectBtn.classList.remove('hidden');
        disconnectBtn.classList.remove('hidden');
        switchAccountBtn?.classList.remove('hidden');
        syncBtn?.classList.add('hidden');
    } else {
        statusDiv.innerHTML = `
            <span class="tvst-drive-badge is-disconnected">
                ${UI_ICONS.alert}
                <span>No conectado</span>
            </span>
        `;
        connectBtn.textContent = 'Conectar Google Drive';
        connectBtn.classList.remove('hidden');
        disconnectBtn.classList.add('hidden');
        switchAccountBtn?.classList.add('hidden');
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

    migrationScriptLoadPromise = import('./migration-service.js')
        .then(() => {
            const loaded = Boolean(window.SeenItMigration && typeof window.SeenItMigration.openUniversalImportModal === 'function');
            if (!loaded) migrationScriptLoadPromise = null;
            return loaded;
        })
        .catch((err) => {
            console.warn('[App] No se pudo cargar migration-service.js:', err);
            migrationScriptLoadPromise = null;
            return false;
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
    clock: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
};

function renderSkeletonList(count = 4, variant = 'episodes') {
    return renderEpisodeRowsSkeleton(count, variant);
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
        scheduleBackgroundProviderHydration();
        if (!AppState.isSyncing
            && typeof isDriveServiceReady === 'function'
            && isDriveServiceReady()) {
            if (typeof isAuthenticated === 'function' && isAuthenticated()) {
                if (!AppState.driveLoadOk) {
                    void loadFromDrive({ silent: true })
                        .then(() => AppState.pendingDriveSync && syncToDriveNow({ silent: true, skipGateOnAuthError: true }))
                        .catch(() => {});
                } else if (AppState.pendingDriveSync) {
                    void syncToDriveNow({ silent: true, skipGateOnAuthError: true });
                }
            }
        }
    });
    window.addEventListener('offline', () => {
        updateSyncStatusBanner();
    });
    const notifyProviderQueueActivity = () => {
        providerHydrationQueueInstance?.markUserActivity?.();
    };
    document.addEventListener('pointerdown', notifyProviderQueueActivity, { passive: true, capture: true });
    document.addEventListener('keydown', notifyProviderQueueActivity, { passive: true, capture: true });
    document.addEventListener('input', notifyProviderQueueActivity, { passive: true, capture: true });
    document.addEventListener('scroll', notifyProviderQueueActivity, { passive: true, capture: true });
    initModalFocusManager({
        handlers: {
            'detail-menu': () => closeDetailMenu(),
            'detail-modal': () => closeModal(),
            'episode-modal': () => closeEpisodeModal(),
            'person-modal': () => closePersonModal(),
            'list-modal': () => closeListModal(),
            'shared-list-modal': () => closeSharedListModal(),
            'list-picker-modal': () => closeListPicker(),
            'collectible-modal': () => closeCollectibleModal(),
            'wrapped-modal': () => closeWrappedModal(),
            'universal-import-modal': () => {
                if (typeof window.closeUniversalImportModal === 'function') {
                    window.closeUniversalImportModal();
                }
            },
            'universal-export-modal': () => {
                if (typeof window.closeUniversalExportModal === 'function') {
                    window.closeUniversalExportModal();
                }
            },
            'selector-winner-modal': () => closeSelectorWinnerModal(),
            'app-dialog-modal': () => resolveAppDialog(null),
            'episode-rewatch-modal': () => resolveWatchedEpisodeModal('cancel'),
        },
    });
    if (typeof window.matchMedia === 'function') {
        const colorSchemeMq = window.matchMedia('(prefers-color-scheme: light)');
        const onSystemColorSchemeChange = () => {
            if (getColorModePreference() !== 'auto') return;
            applyGamificationAppearance();
            wrappedModule?.onColorModeChanged?.();
            if (AppState.currentTab === 'settings') {
                renderSettings();
            } else if (AppState.currentTab === 'profile' && AppState.currentProfileTab === 'achievements') {
                renderProfileAchievements();
            }
        };
        if (typeof colorSchemeMq.addEventListener === 'function') {
            colorSchemeMq.addEventListener('change', onSystemColorSchemeChange);
        } else if (typeof colorSchemeMq.addListener === 'function') {
            colorSchemeMq.addListener(onSystemColorSchemeChange);
        }
    }
    console.log('[App] Event listeners configurados');
}

// ============================================
// PUENTE RUNTIME Y MÓDULOS DE CARGA DIFERIDA
// ============================================

let gamificationModule = null;
let gamificationModulePromise = null;
let wrappedModule = null;
let wrappedModulePromise = null;
let episodeChartModule = null;
let episodeChartModulePromise = null;
let idlePrefetchStarted = false;
let pendingGamificationEvalOptions = null;

const BOOT_GAMIFICATION_THEMES = [
    { id: 'default', minLevel: 1, metaColor: '#070709', lightMetaColor: '#f4f6fb' },
    { id: 'oled', minLevel: 10, metaColor: '#000000', lightMetaColor: '#ffffff' },
    { id: 'cinema', minLevel: 20, metaColor: '#0d0a08', lightMetaColor: '#faf7f2' },
    { id: 'neon', minLevel: 30, metaColor: '#060912', lightMetaColor: '#f1f8fd' },
    { id: 'emerald', minLevel: 40, metaColor: '#050b09', lightMetaColor: '#f1fbf7' },
    { id: 'terracotta', minLevel: 50, metaColor: '#0f0805', lightMetaColor: '#fbf6f2' },
    { id: 'crimson', minLevel: 60, metaColor: '#0e0609', lightMetaColor: '#fdf3f6' },
    { id: 'royal', minLevel: 70, metaColor: '#080612', lightMetaColor: '#f6f3fe' },
    { id: 'solaris', minLevel: 80, metaColor: '#0b0905', lightMetaColor: '#fcf9ef' },
    { id: 'platinum', minLevel: 90, metaColor: '#06090e', lightMetaColor: '#f3f6fa' },
    { id: 'imperial', minLevel: 100, metaColor: '#09060b', lightMetaColor: '#faf6ee' },
];

const BOOT_POSTER_STYLES = [
    { id: 'default', minLevel: 1 },
    { id: 'glass', minLevel: 10 },
    { id: 'cinema_glow', minLevel: 20 },
    { id: 'matte_film', minLevel: 30 },
    { id: 'collector', minLevel: 45 },
    { id: 'holo_foil', minLevel: 60 },
    { id: 'legend', minLevel: 80 },
    { id: 'archive_gold', minLevel: 100 },
];

function syncRuntimeBridge() {
    registerAppRuntime({
        AppState,
        UI_ICONS,
        escapeHtml,
        safeUrl,
        getImageUrl,
        normalizeSearchText,
        getItemYearString,
        getPreferences,
        updatePreference,
        getColorModePreference,
        getResolvedColorMode,
        persistColorAppearanceCache,
        isGamificationEnabled,
        areCelebrationEffectsEnabled,
        isSpoilerFreeEnabled,
        shouldIncludeSpecials,
        formatWatchDuration,
        getShowEpisodeRuntimeMinutes,
        getLibraryItem,
        invalidateOrderedEpisodesCache,
        mapPool,
        saveLocalData,
        idbGet,
        idbSet,
        showToast,
        switchTab,
        renderSettings,
        openDetail,
        openEpisodeDetail,
        addItem,
    });
}

function loadGamificationModule() {
    if (gamificationModule) return Promise.resolve(gamificationModule);
    if (gamificationModulePromise) return gamificationModulePromise;
    syncRuntimeBridge();
    gamificationModulePromise = import('./src/features/gamification.js')
        .then((mod) => {
            gamificationModule = mod;
            if (pendingGamificationEvalOptions) {
                const queued = pendingGamificationEvalOptions;
                pendingGamificationEvalOptions = null;
                mod.evaluateGamification(queued);
            }
            mod.applyGamificationAppearance();
            return mod;
        })
        .catch((err) => {
            console.warn('[App] No se pudo cargar src/features/gamification.js:', err);
            gamificationModulePromise = null;
            return null;
        });
    return gamificationModulePromise;
}

function loadWrappedModule() {
    if (wrappedModule) return Promise.resolve(wrappedModule);
    if (wrappedModulePromise) return wrappedModulePromise;
    syncRuntimeBridge();
    wrappedModulePromise = Promise.all([
        loadGamificationModule(),
        import('./src/features/wrapped.js'),
    ])
        .then(([, mod]) => {
            wrappedModule = mod;
            return mod;
        })
        .catch((err) => {
            console.warn('[App] No se pudo cargar src/features/wrapped.js:', err);
            wrappedModulePromise = null;
            return null;
        });
    return wrappedModulePromise;
}

function loadEpisodeChartModule() {
    if (episodeChartModule) return Promise.resolve(episodeChartModule);
    if (episodeChartModulePromise) return episodeChartModulePromise;
    syncRuntimeBridge();
    episodeChartModulePromise = import('./src/features/episode-chart.js')
        .then((mod) => {
            episodeChartModule = mod;
            return mod;
        })
        .catch((err) => {
            console.warn('[App] No se pudo cargar src/features/episode-chart.js:', err);
            episodeChartModulePromise = null;
            return null;
        });
    return episodeChartModulePromise;
}

function prefetchIdleModules() {
    if (idlePrefetchStarted) return;
    idlePrefetchStarted = true;
    const scheduleStep = (delayMs, fn) => {
        setTimeout(() => {
            void fn().catch(() => {});
        }, delayMs);
    };
    scheduleStep(120, () => loadGamificationModule());
    scheduleStep(550, () => loadEpisodeChartModule());
    scheduleStep(1000, () => loadWrappedModule());
    scheduleStep(1450, () => ensureMigrationServiceLoaded());
}

function clearGamificationToastQueue() {
    if (gamificationModule) {
        gamificationModule.clearGamificationToastQueue();
        return;
    }
    const toast = document.getElementById('gamif-toast');
    if (toast) {
        toast.classList.add('hidden');
        toast.classList.remove('is-visible', 'is-leaving', 'is-celebrate', 'is-levelup');
    }
}

function applySelectorSkinClass() {
    if (gamificationModule) {
        gamificationModule.applySelectorSkinClass();
        return;
    }
    const pickerEl = document.getElementById('profile-picker-content');
    if (!pickerEl) return;
    pickerEl.removeAttribute('data-selector-skin');
    pickerEl.classList.toggle('is-celebrating', areCelebrationEffectsEnabled());
}

function applyGamificationAppearance() {
    if (gamificationModule) {
        gamificationModule.applyGamificationAppearance();
        return;
    }
    const knownLevel = Math.max(1, Number(getGamificationState().lastKnownLevel) || 1);
    const gamifOn = isGamificationEnabled();
    const prefs = getPreferences();
    const colorModePref = getColorModePreference();
    const resolvedColorMode = getResolvedColorMode();

    const desiredTheme = gamifOn ? (prefs.gamificationTheme || 'default') : 'default';
    const themeObj = BOOT_GAMIFICATION_THEMES.find(t => t.id === desiredTheme && knownLevel >= t.minLevel)
        || BOOT_GAMIFICATION_THEMES[0];

    const desiredPoster = gamifOn ? (prefs.posterStyle || 'default') : 'default';
    const posterObj = BOOT_POSTER_STYLES.find(p => p.id === desiredPoster && knownLevel >= p.minLevel)
        || BOOT_POSTER_STYLES[0];

    const root = document.documentElement;
    root.setAttribute('data-color-mode', resolvedColorMode);
    root.classList.toggle('dark', resolvedColorMode === 'dark');
    root.classList.toggle('light', resolvedColorMode === 'light');
    root.style.colorScheme = resolvedColorMode;

    if (themeObj.id === 'default') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', themeObj.id);

    if (posterObj.id === 'default') root.removeAttribute('data-poster-style');
    else root.setAttribute('data-poster-style', posterObj.id);

    root.removeAttribute('data-detail-style');

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
        const nextMeta = resolvedColorMode === 'light'
            ? (themeObj.lightMetaColor || '#f4f6fb')
            : (themeObj.metaColor || '#070709');
        metaTheme.setAttribute('content', nextMeta);
    }
    persistColorAppearanceCache(colorModePref, themeObj.id);
    applySelectorSkinClass();
}

function evaluateGamification(options = {}) {
    if (gamificationModule) {
        return gamificationModule.evaluateGamification(options);
    }
    if (!pendingGamificationEvalOptions) {
        pendingGamificationEvalOptions = { ...options };
    } else {
        pendingGamificationEvalOptions = {
            silent: Boolean(pendingGamificationEvalOptions.silent) && Boolean(options.silent),
            skipSave: Boolean(pendingGamificationEvalOptions.skipSave) && Boolean(options.skipSave),
            skipCollectibleToasts: Boolean(pendingGamificationEvalOptions.skipCollectibleToasts) && Boolean(options.skipCollectibleToasts),
        };
    }
    if (!(options.silent && options.skipSave)) {
        void loadGamificationModule();
    }
    return null;
}

function scheduleCollectibleMetaHydration(delayMs = 250) {
    if (gamificationModule) {
        gamificationModule.scheduleCollectibleMetaHydration(delayMs);
        return;
    }
    void loadGamificationModule().then(mod => mod?.scheduleCollectibleMetaHydration(delayMs));
}

function onGamificationToastClick() {
    void loadGamificationModule().then(mod => mod?.onGamificationToastClick());
}

function selectGamificationTheme(themeId) {
    void loadGamificationModule().then(mod => mod?.selectGamificationTheme(themeId));
}

function selectPosterStyle(styleId) {
    void loadGamificationModule().then(mod => mod?.selectPosterStyle(styleId));
}

function setAchievementsFilter(filter) {
    void loadGamificationModule().then(mod => mod?.setAchievementsFilter(filter));
}

function setAchievementsCategory(category) {
    void loadGamificationModule().then(mod => mod?.setAchievementsCategory(category));
}

function toggleAchievementsExpanded() {
    void loadGamificationModule().then(mod => mod?.toggleAchievementsExpanded());
}

function toggleRewardsExpanded() {
    void loadGamificationModule().then(mod => mod?.toggleRewardsExpanded());
}

function toggleTicketsExpanded() {
    void loadGamificationModule().then(mod => mod?.toggleTicketsExpanded());
}

function toggleWrappedExpanded() {
    void loadGamificationModule().then(mod => mod?.toggleWrappedExpanded());
}

function setTicketsGenreFilter(genre) {
    void loadGamificationModule().then(mod => mod?.setTicketsGenreFilter(genre));
}

function setTicketsStatusFilter(status) {
    void loadGamificationModule().then(mod => mod?.setTicketsStatusFilter(status));
}

function recheckVintageSagas() {
    return loadGamificationModule().then(mod => mod?.recheckVintageSagas());
}

function openVintageTicketModal(collectionId) {
    return loadGamificationModule().then(mod => mod?.openVintageTicketModal(collectionId));
}

function closeCollectibleModal() {
    if (gamificationModule) {
        gamificationModule.closeCollectibleModal();
        return;
    }
    AppState.collectibleModalState = null;
    document.getElementById('collectible-modal')?.classList.add('hidden');
}

function openCollectibleLibraryDetail(tipo, idTmdb) {
    void loadGamificationModule().then(mod => mod?.openCollectibleLibraryDetail(tipo, idTmdb));
}

function addSagaPartFromTicket(movieId, collectionId) {
    return loadGamificationModule().then(mod => mod?.addSagaPartFromTicket(movieId, collectionId));
}

function renderSettingsGamificationRewardsRows() {
    if (gamificationModule) {
        return gamificationModule.renderSettingsGamificationRewardsRows();
    }
    void loadGamificationModule().then((mod) => {
        if (mod && AppState.currentTab === 'settings') {
            const el = document.getElementById('settings-gamif-rewards-root');
            if (el) el.innerHTML = mod.renderSettingsGamificationRewardsRows();
        }
    });
    return `
        <div class="tvst-setting-row is-stacked">
            <div class="tvst-setting-copy">
                <span class="tvst-setting-label">Recompensas visuales</span>
                <p class="tvst-setting-hint">Cargando temas y acabados de pósters…</p>
            </div>
        </div>
    `;
}

function renderProfileAchievements() {
    if (gamificationModule) {
        gamificationModule.renderProfileAchievements();
        return;
    }
    const root = document.getElementById('profile-achievements-root');
    if (root) {
        if (!isGamificationEnabled()) {
            root.innerHTML = '';
            return;
        }
        root.innerHTML = `
            <section class="tvst-section-card">
                <p class="tvst-gamif-card-sub">Cargando logros y recompensas…</p>
            </section>
        `;
    }
    void loadGamificationModule().then((mod) => {
        if (mod && AppState.currentTab === 'profile' && AppState.currentProfileTab === 'achievements') {
            mod.renderProfileAchievements();
        }
    });
}

function openWrappedSectionFromStats() {
    void loadWrappedModule().then(mod => mod?.openWrappedSectionFromStats());
}

function openWrappedGenerator(options = {}) {
    return loadWrappedModule().then(mod => mod?.openWrappedGenerator(options));
}

function openWrappedCardModal(styleOrCardId) {
    return loadWrappedModule().then(mod => mod?.openWrappedCardModal(styleOrCardId));
}

function setWrappedStudioPeriod(period) {
    void loadWrappedModule().then(mod => mod?.setWrappedStudioPeriod(period));
}

function setWrappedStudioFocus(focusId) {
    void loadWrappedModule().then(mod => mod?.setWrappedStudioFocus(focusId));
}

function setWrappedStudioStyle(styleId) {
    void loadWrappedModule().then(mod => mod?.setWrappedStudioStyle(styleId));
}

function setWrappedStudioPalette(paletteId) {
    void loadWrappedModule().then(mod => mod?.setWrappedStudioPalette(paletteId));
}

function selectWrappedBannerByKey(key) {
    return loadWrappedModule().then(mod => mod?.selectWrappedBannerByKey(key));
}

function clearWrappedStudioBanner() {
    void loadWrappedModule().then(mod => mod?.clearWrappedStudioBanner());
}

function pickRandomWrappedBanner() {
    void loadWrappedModule().then(mod => mod?.pickRandomWrappedBanner());
}

function setWrappedBannerLayout(layout) {
    void loadWrappedModule().then(mod => mod?.setWrappedBannerLayout(layout));
}

function onWrappedBannerSearchInput(rawVal) {
    void loadWrappedModule().then(mod => mod?.onWrappedBannerSearchInput(rawVal));
}

function closeWrappedModal() {
    if (wrappedModule) {
        wrappedModule.closeWrappedModal();
        return;
    }
    document.getElementById('wrapped-modal')?.classList.add('hidden');
    document.body.classList.remove('modal-open');
}

function copyWrappedImage() {
    return loadWrappedModule().then(mod => mod?.copyWrappedImage());
}

function downloadWrappedImage(fromClipboardFallback = false) {
    return loadWrappedModule().then(mod => mod?.downloadWrappedImage(fromClipboardFallback));
}

function shareWrappedImage() {
    return loadWrappedModule().then(mod => mod?.shareWrappedImage());
}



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
    switchDriveAccount,
    disconnectDrive,
    exportData,
    importData,
    handleImport,
    clearAllData,
};

// También exportar individualmente
window.closeAllOpenModals = closeAllOpenModals;
window.switchTab = switchTab;
window.switchSubTab = switchSubTab;
window.switchMoviesSubTab = switchMoviesSubTab;
window.switchProfileTab = switchProfileTab;
window.switchSettingsSubTab = switchSettingsSubTab;
window.toggleProfileExpanded = toggleProfileExpanded;
window.renderProfileView = renderProfileView;
window.onProfileLibraryFilterChange = onProfileLibraryFilterChange;
window.onProfileTagChange = onProfileTagChange;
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
window.toggleMoviesPendingTag = toggleMoviesPendingTag;
window.setMoviesPendingMaxRuntime = setMoviesPendingMaxRuntime;
window.toggleMoviesPendingFilters = toggleMoviesPendingFilters;
window.resetMoviesPendingFilters = resetMoviesPendingFilters;
window.pickRandomPendingMovie = pickRandomPendingMovie;
window.startEditCritica = startEditCritica;
window.saveItemCritica = saveItemCritica;
window.onDetailTagInput = onDetailTagInput;
window.submitDetailTagInput = submitDetailTagInput;
window.addTagToDetailItem = addTagToDetailItem;
window.removeTagFromDetailItem = removeTagFromDetailItem;
window.addSagaPartFromDetail = addSagaPartFromDetail;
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
window.switchDriveAccount = switchDriveAccount;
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
window.shareSelectedList = shareSelectedList;
window.openSharedListImportPrompt = openSharedListImportPrompt;
window.closeSharedListModal = closeSharedListModal;
window.submitSharedListPromptInput = submitSharedListPromptInput;
window.handleSharedListFileSelect = handleSharedListFileSelect;
window.confirmImportSharedList = confirmImportSharedList;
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
window.toggleSelectorRecSuggestions = toggleSelectorRecSuggestions;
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
window.getResolvedColorMode = getResolvedColorMode;
window.resolveColorMode = resolveColorMode;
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

function refreshEpisodeRatingsChartSection() {
    if (episodeChartModule) {
        episodeChartModule.refreshEpisodeRatingsChartSection();
        return;
    }
    const root = document.getElementById('episode-ratings-chart-root');
    const item = AppState.selectedItem;
    if (!root || !item || item.tipo !== 'tv') return;
    root.innerHTML = renderEpisodeRatingsChartSection(item);
}

function toggleEpisodeRatingsChart(showId) {
    if (episodeChartModule) {
        episodeChartModule.toggleEpisodeRatingsChart(showId);
        return;
    }
    const item = AppState.selectedItem;
    if (!item || item.tipo !== 'tv' || Number(item.id_tmdb) !== Number(showId)) return;
    const state = syncEpisodeChartStateForItem(item);
    state.expanded = !state.expanded;
    state.touchArmedId = null;
    refreshEpisodeRatingsChartSection();
    if (state.expanded) {
        void loadEpisodeChartModule().then((mod) => {
            if (mod && AppState.selectedItem?.tipo === 'tv' && Number(AppState.selectedItem.id_tmdb) === Number(showId)) {
                mod.refreshEpisodeRatingsChartSection();
            }
        });
    }
}

function selectEpisodeChartSeason(showId, seasonKey) {
    void loadEpisodeChartModule().then(mod => mod?.selectEpisodeChartSeason(showId, seasonKey));
}

function retryEpisodeRatingsChart(showId) {
    void loadEpisodeChartModule().then(mod => mod?.retryEpisodeRatingsChart(showId));
}

function onEpisodeChartPointEnter(event, showId, episodeId) {
    void loadEpisodeChartModule().then(mod => mod?.onEpisodeChartPointEnter(event, showId, episodeId));
}

function onEpisodeChartPointFocus(showId, episodeId) {
    void loadEpisodeChartModule().then(mod => mod?.onEpisodeChartPointFocus(showId, episodeId));
}

function onEpisodeChartPointClick(event, showId, episodeId) {
    void loadEpisodeChartModule().then(mod => mod?.onEpisodeChartPointClick(event, showId, episodeId));
}

function renderEpisodeRatingsChartSection(item) {
    if (!item || item.tipo !== 'tv') return '';
    if (episodeChartModule) {
        return episodeChartModule.renderEpisodeRatingsChartSection(item);
    }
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

    void loadEpisodeChartModule().then((mod) => {
        if (mod && AppState.selectedItem?.tipo === 'tv' && Number(AppState.selectedItem.id_tmdb) === showId) {
            mod.refreshEpisodeRatingsChartSection();
        }
    });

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

window.toggleEpisodeRatingsChart = toggleEpisodeRatingsChart;
window.selectEpisodeChartSeason = selectEpisodeChartSeason;
window.retryEpisodeRatingsChart = retryEpisodeRatingsChart;
window.onEpisodeChartPointEnter = onEpisodeChartPointEnter;
window.onEpisodeChartPointFocus = onEpisodeChartPointFocus;
window.onEpisodeChartPointClick = onEpisodeChartPointClick;

console.log('[App] app.js cargado');
