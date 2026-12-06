export const VALID_START_TABS = new Set(['series', 'movies', 'explore', 'profile']);
export const VALID_INACTIVITY_DAYS = new Set([7, 14, 30, 60]);
export const VALID_PREV_EP_RULES = new Set(['ask', 'always', 'never']);
export const VALID_NOTIFY_HOURS = new Set(['08:00', '10:00', '12:00', '15:00', '18:00', '20:00']);
export const VALID_COLOR_MODES = new Set(['auto', 'light', 'dark']);
export const VALID_GAMIF_THEMES = new Set(['default', 'oled', 'cinema', 'neon', 'emerald', 'terracotta', 'crimson', 'royal', 'solaris', 'platinum', 'imperial']);
export const VALID_POSTER_STYLES = new Set([
    'default',
    'glass',
    'cinema_glow',
    'matte_film',
    'collector',
    'holo_foil',
    'legend',
    'archive_gold',
]);
export const PROVIDER_COUNTRIES = [
    { code: 'ES', label: 'España (ES)' },
    { code: 'MX', label: 'México (MX)' },
    { code: 'AR', label: 'Argentina (AR)' },
    { code: 'CO', label: 'Colombia (CO)' },
    { code: 'CL', label: 'Chile (CL)' },
    { code: 'US', label: 'EE. UU. (US)' },
];
export const VALID_PROVIDER_COUNTRIES = new Set(PROVIDER_COUNTRIES.map(c => c.code));

export const FEATURED_PROVIDERS = [
    'Netflix',
    'Prime Video',
    'Disney+',
    'Max',
    'Movistar Plus+',
    'Apple TV',
    'SkyShowtime',
    'RTVE',
    'Atresplayer',
    'Filmin',
    'Rakuten',
];
export const PROVIDER_OTHER = 'Otros';

export const DEFAULT_PREFERENCES = {
    startTab: 'series',
    spoilerFree: false,
    includeSpecials: false,
    inactivityDays: 14,
    previousEpisodesRule: 'ask',
    showMoviePosterTitles: false,
    showMoviePosterRatings: false,
    providerCountry: 'ES',
    mySubscriptions: [],
    showTrailers: true,
    showUpcomingMiniCalendar: true,
    notificationsEnabled: false,
    notifyEpisodeReleases: true,
    notifyMovieReleases: true,
    notifyHour: '10:00',
    gamificationEnabled: true,
    colorMode: 'auto',
    gamificationTheme: 'default',
    posterStyle: 'default',
    celebrationEffects: true,
    episodeRatingsChartDisplay: 'collapsed',
    updatedAt: '',
};

export function resolveColorMode(colorMode = 'auto', prefersLight = null) {
    const normalized = String(colorMode || '').trim().toLowerCase();
    if (normalized === 'light' || normalized === 'dark') {
        return normalized;
    }
    if (typeof prefersLight === 'boolean') {
        return prefersLight ? 'light' : 'dark';
    }
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
        return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    }
    return 'dark';
}

export function nowIso() {
    return new Date().toISOString();
}

export function normalizeStatus(status) {
    const normalized = (status || 'pending').toLowerCase();
    if (normalized === 'siguiendo') return 'watching';
    if (normalized === 'terminada') return 'completed';
    if (normalized === 'pendiente') return 'pending';
    if (normalized === 'abandonado') return 'dropped';
    if (normalized === 'completado') return 'completed';
    if (normalized === 'vista') return 'completed';
    if (normalized === 'standby' || normalized === 'ver en otro momento') return 'standby';
    return normalized;
}

export function normalizeProviderName(raw) {
    const name = String(raw || '').trim();
    if (!name) return '';
    const lower = name.toLowerCase();

    if (/netflix/.test(lower)) return 'Netflix';
    if (!/amazon\s*channel/.test(lower) && /amazon\s*prime|prime\s*video|^amazon(\s+video)?$/.test(lower)) {
        return 'Prime Video';
    }
    if (/disney/.test(lower)) return 'Disney+';
    if (!/channel/.test(lower) && /\bhbo\b|hbo max|\bmax\b/.test(lower)) return 'Max';
    if (/movistar/.test(lower)) return 'Movistar Plus+';
    if (!/channel/.test(lower) && /apple\s*tv/.test(lower)) return 'Apple TV';
    if (!/channel/.test(lower) && /skyshowtime|sky showtime/.test(lower)) return 'SkyShowtime';
    if (/rtve/.test(lower)) return 'RTVE';
    if (!/channel/.test(lower) && /atresplayer|atresmedia|atres media/.test(lower)) return 'Atresplayer';
    if (!/channel/.test(lower) && /filmin/.test(lower)) return 'Filmin';
    if (!/channel/.test(lower) && /rakuten/.test(lower)) return 'Rakuten';

    return name;
}

export const WATCH_PROVIDER_TYPES = ['flatrate', 'rent', 'buy'];

export function extractProviderTypes(provider) {
    if (!Array.isArray(provider?.types)) return [];
    const normalized = [];
    for (const rawType of provider.types) {
        const type = String(rawType || '').trim().toLowerCase();
        const mapped = (type === 'free' || type === 'ads') ? 'flatrate' : type;
        if (WATCH_PROVIDER_TYPES.includes(mapped) && !normalized.includes(mapped)) {
            normalized.push(mapped);
        }
    }
    return normalized;
}

export function isStreamingProviderEntry(provider) {
    return extractProviderTypes(provider).includes('flatrate');
}

export function itemNeedsWatchProvidersRefresh(item) {
    if (!Array.isArray(item?.watch_providers)) return true;
    return item.watch_providers.some(p => !Array.isArray(p?.types) || !p.types.length);
}

const streamingProviderNamesCache = new WeakMap();
const FEATURED_PROVIDER_SET = new Set(FEATURED_PROVIDERS);

export function getStreamingProviderNames(item) {
    const raw = item?.watch_providers;
    if (!Array.isArray(raw) || raw.length === 0) return [];

    const cached = streamingProviderNamesCache.get(raw);
    if (cached && cached.length === raw.length) {
        return cached.names;
    }

    const names = [...new Set(raw
        .filter(isStreamingProviderEntry)
        .map(p => normalizeProviderName(p.provider_name))
        .filter(Boolean))];

    streamingProviderNamesCache.set(raw, { length: raw.length, names });
    return names;
}

export function collectGroupedProviders(items = []) {
    const present = new Set();
    let hasOther = false;
    for (const item of items || []) {
        const names = getStreamingProviderNames(item);
        for (const name of names) {
            if (FEATURED_PROVIDER_SET.has(name)) {
                present.add(name);
            } else {
                hasOther = true;
            }
        }
    }
    const featured = FEATURED_PROVIDERS.filter(name => present.has(name));
    const options = hasOther ? [...featured, PROVIDER_OTHER] : featured;
    return { featured, hasOther, options };
}

export function matchesGroupedPlatform(item, platform) {
    if (!platform || platform === 'all') return true;
    const names = getStreamingProviderNames(item);
    if (!names.length) return false;
    if (platform === PROVIDER_OTHER) {
        return names.some(name => !FEATURED_PROVIDER_SET.has(name));
    }
    return names.includes(platform);
}

export function resolvePosterProviderBadge(item, mySubscriptions = []) {
    const rawProviders = Array.isArray(item?.watch_providers) ? item.watch_providers : [];
    if (!rawProviders.length) return null;

    const subscribedSet = new Set(
        (Array.isArray(mySubscriptions) ? mySubscriptions : [])
            .map(s => normalizeProviderName(s).toLowerCase())
            .filter(Boolean),
    );
    const featuredOrder = new Map(FEATURED_PROVIDERS.map((name, idx) => [name.toLowerCase(), idx]));
    const streamingByKey = new Map();
    const rentBuyNames = [];
    const seenRentBuy = new Set();
    let hasRentOrBuy = false;

    for (const provider of rawProviders) {
        const canonical = normalizeProviderName(provider?.provider_name);
        if (!canonical) continue;
        const key = canonical.toLowerCase();
        const types = extractProviderTypes(provider);
        if (!types.length) continue;

        if (types.includes('rent') || types.includes('buy')) {
            hasRentOrBuy = true;
            if (!seenRentBuy.has(key)) {
                seenRentBuy.add(key);
                rentBuyNames.push(canonical);
            }
        }

        if (!types.includes('flatrate')) continue;

        const isAdVariant = /\bwith\s*ads\b|\bads\b|\bstore\b/i.test(String(provider?.provider_name || ''));
        const existing = streamingByKey.get(key);
        if (!existing) {
            streamingByKey.set(key, {
                provider_name: canonical,
                logo_path: provider?.logo_path || null,
                isAdVariant,
                subscribed: subscribedSet.has(key),
                order: streamingByKey.size,
            });
        } else if ((!existing.logo_path && provider?.logo_path) || (existing.isAdVariant && !isAdVariant && provider?.logo_path)) {
            existing.logo_path = provider.logo_path;
            existing.isAdVariant = isAdVariant;
        }
    }

    if (streamingByKey.size > 0) {
        const sorted = [...streamingByKey.values()].sort((a, b) => {
            const subDiff = Number(b.subscribed) - Number(a.subscribed);
            if (subDiff !== 0) return subDiff;
            const fa = featuredOrder.has(a.provider_name.toLowerCase()) ? featuredOrder.get(a.provider_name.toLowerCase()) : 999;
            const fb = featuredOrder.has(b.provider_name.toLowerCase()) ? featuredOrder.get(b.provider_name.toLowerCase()) : 999;
            if (fa !== fb) return fa - fb;
            return a.order - b.order;
        });
        const primary = sorted[0];
        return {
            mode: 'streaming',
            primary: {
                provider_name: primary.provider_name,
                logo_path: primary.logo_path,
                subscribed: primary.subscribed,
            },
            extraCount: Math.max(0, sorted.length - 1),
            providers: sorted.map(({ provider_name, logo_path, subscribed }) => ({
                provider_name,
                logo_path,
                subscribed,
            })),
        };
    }

    if (hasRentOrBuy) {
        return {
            mode: 'rent_buy',
            providers: rentBuyNames,
        };
    }

    return null;
}

export function normalizePreferences(raw = null) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const startTab = VALID_START_TABS.has(src.startTab) ? src.startTab : DEFAULT_PREFERENCES.startTab;
    const inactivityNum = Number(src.inactivityDays);
    const inactivityDays = VALID_INACTIVITY_DAYS.has(inactivityNum) ? inactivityNum : DEFAULT_PREFERENCES.inactivityDays;
    const prevRule = VALID_PREV_EP_RULES.has(src.previousEpisodesRule) ? src.previousEpisodesRule : DEFAULT_PREFERENCES.previousEpisodesRule;
    const countryRaw = String(src.providerCountry || DEFAULT_PREFERENCES.providerCountry).trim().toUpperCase();
    const providerCountry = VALID_PROVIDER_COUNTRIES.has(countryRaw) ? countryRaw : DEFAULT_PREFERENCES.providerCountry;
    const subs = Array.isArray(src.mySubscriptions)
        ? [...new Set(src.mySubscriptions.map(s => normalizeProviderName(String(s || '').replace(/\s*\(Con anuncios\)$/i, '').trim())).filter(Boolean))]
        : [];
    const colorModeRaw = String(src.colorMode || '').trim().toLowerCase();
    const colorMode = VALID_COLOR_MODES.has(colorModeRaw)
        ? colorModeRaw
        : DEFAULT_PREFERENCES.colorMode;
    const gamificationTheme = VALID_GAMIF_THEMES.has(src.gamificationTheme)
        ? src.gamificationTheme
        : DEFAULT_PREFERENCES.gamificationTheme;
    const posterStyle = VALID_POSTER_STYLES.has(src.posterStyle)
        ? src.posterStyle
        : DEFAULT_PREFERENCES.posterStyle;
    const notifyHour = VALID_NOTIFY_HOURS.has(src.notifyHour)
        ? src.notifyHour
        : DEFAULT_PREFERENCES.notifyHour;
    const validChartDisplay = new Set(['collapsed', 'expanded', 'hidden']);
    const episodeRatingsChartDisplay = validChartDisplay.has(src.episodeRatingsChartDisplay)
        ? src.episodeRatingsChartDisplay
        : DEFAULT_PREFERENCES.episodeRatingsChartDisplay;
    return {
        startTab,
        spoilerFree: Boolean(src.spoilerFree),
        includeSpecials: Boolean(src.includeSpecials),
        inactivityDays,
        previousEpisodesRule: prevRule,
        showMoviePosterTitles: Boolean(src.showMoviePosterTitles),
        showMoviePosterRatings: Boolean(src.showMoviePosterRatings),
        providerCountry,
        mySubscriptions: subs,
        showTrailers: src.showTrailers === undefined ? DEFAULT_PREFERENCES.showTrailers : Boolean(src.showTrailers),
        showUpcomingMiniCalendar: src.showUpcomingMiniCalendar === undefined ? DEFAULT_PREFERENCES.showUpcomingMiniCalendar : Boolean(src.showUpcomingMiniCalendar),
        notificationsEnabled: Boolean(src.notificationsEnabled),
        notifyEpisodeReleases: src.notifyEpisodeReleases === undefined ? DEFAULT_PREFERENCES.notifyEpisodeReleases : Boolean(src.notifyEpisodeReleases),
        notifyMovieReleases: src.notifyMovieReleases === undefined ? DEFAULT_PREFERENCES.notifyMovieReleases : Boolean(src.notifyMovieReleases),
        notifyHour,
        gamificationEnabled: src.gamificationEnabled === undefined ? DEFAULT_PREFERENCES.gamificationEnabled : Boolean(src.gamificationEnabled),
        colorMode,
        gamificationTheme,
        posterStyle,
        celebrationEffects: src.celebrationEffects === undefined ? DEFAULT_PREFERENCES.celebrationEffects : Boolean(src.celebrationEffects),
        episodeRatingsChartDisplay,
        updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt : '',
    };
}

export const MAX_CUSTOM_TAGS_PER_ITEM = 20;
export const MAX_CUSTOM_TAG_LENGTH = 36;

export function normalizeCustomTag(raw) {
    if (typeof raw !== 'string') return '';
    const cleaned = raw
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^#+/, '')
        .trim();
    if (!cleaned) return '';
    return cleaned.slice(0, MAX_CUSTOM_TAG_LENGTH).trim();
}

export function normalizeCustomTags(rawTags) {
    if (!Array.isArray(rawTags)) return [];
    const seen = new Set();
    const out = [];
    for (const raw of rawTags) {
        const tag = normalizeCustomTag(raw);
        if (!tag) continue;
        const key = tag.toLocaleLowerCase('es');
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(tag);
        if (out.length >= MAX_CUSTOM_TAGS_PER_ITEM) break;
    }
    return out;
}

export function itemHasCustomTag(item, tagOrKey) {
    const targetKey = normalizeCustomTag(tagOrKey).toLocaleLowerCase('es');
    if (!targetKey || !Array.isArray(item?.tags) || !item.tags.length) return false;
    return item.tags.some(t => normalizeCustomTag(t).toLocaleLowerCase('es') === targetKey);
}

export function collectLibraryCustomTags(movies = [], shows = []) {
    const byKey = new Map();
    const scan = (items) => {
        if (!Array.isArray(items)) return;
        for (const item of items) {
            const tags = normalizeCustomTags(item?.tags);
            for (const tag of tags) {
                const key = tag.toLocaleLowerCase('es');
                const entry = byKey.get(key);
                if (entry) {
                    entry.count += 1;
                } else {
                    byKey.set(key, { key, tag, count: 1 });
                }
            }
        }
    };
    scan(shows);
    scan(movies);
    return [...byKey.values()].sort(
        (a, b) => (b.count - a.count) || a.tag.localeCompare(b.tag, 'es', { sensitivity: 'base' }),
    );
}

export function normalizeDeletedIds(raw) {
    const toEntries = (arr) => {
        if (!Array.isArray(arr)) return [];
        return arr.map((entry) => {
            if (entry && typeof entry === 'object' && entry.id != null) {
                const id = Number(entry.id);
                if (!Number.isFinite(id) || id <= 0) return null;
                return { id, deletedAt: entry.deletedAt || nowIso() };
            }
            const id = Number(entry);
            if (!Number.isFinite(id) || id <= 0) return null;
            return { id, deletedAt: nowIso() };
        }).filter(Boolean);
    };
    return {
        movie: toEntries(raw?.movie),
        tv: toEntries(raw?.tv),
    };
}

export function normalizeDeletedListIds(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.map((entry) => {
        if (entry && typeof entry === 'object' && entry.id != null) {
            return { id: String(entry.id), deletedAt: entry.deletedAt || nowIso() };
        }
        if (entry == null || entry === '') return null;
        return { id: String(entry), deletedAt: nowIso() };
    }).filter(Boolean);
}

export function getSelectorItemKey(tipo, id_tmdb) {
    const type = tipo === 'movie' ? 'movie' : 'tv';
    return `${type}:${Number(id_tmdb)}`;
}

export function normalizeDeletedSelectorKeys(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.map((entry) => {
        if (entry && typeof entry === 'object' && entry.key) {
            return { key: String(entry.key), deletedAt: entry.deletedAt || nowIso() };
        }
        if (typeof entry === 'string' && entry) {
            return { key: entry, deletedAt: nowIso() };
        }
        return null;
    }).filter(Boolean);
}

export function normalizeShowRewatch(raw = null) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const activeEpisodes = Array.isArray(src.activeEpisodes)
        ? [...new Set(src.activeEpisodes.map(v => String(v || '').trim()).filter(Boolean))]
        : [];
    const activeSkipped = Array.isArray(src.activeSkipped)
        ? [...new Set(src.activeSkipped.map(v => String(v || '').trim()).filter(Boolean))]
        : [];
    const activeDates = {};
    if (src.activeDates && typeof src.activeDates === 'object') {
        for (const [epId, ts] of Object.entries(src.activeDates)) {
            if (epId && typeof ts === 'string' && ts) {
                activeDates[epId] = ts;
            }
        }
    }
    const history = Array.isArray(src.history)
        ? src.history
            .filter(entry => entry && typeof entry === 'object')
            .map((entry, idx) => ({
                cycle: Math.max(1, Number(entry.cycle) || (idx + 1)),
                startedAt: typeof entry.startedAt === 'string' ? entry.startedAt : '',
                completedAt: typeof entry.completedAt === 'string' ? entry.completedAt : '',
                watchedCount: Math.max(0, Number(entry.watchedCount) || 0),
            }))
        : [];
    const count = Math.max(0, Number(src.count) || 0, history.length);
    return {
        count,
        active: Boolean(src.active),
        startedAt: typeof src.startedAt === 'string' ? src.startedAt : '',
        activeEpisodes,
        activeSkipped,
        activeDates,
        history,
    };
}

export function normalizeStoredMovie(movie) {
    const normalized = { ...movie };
    normalized.tipo = 'movie';
    normalized.estado = normalizeStatus(normalized.estado);
    normalized.capitulos_vistos = Array.isArray(normalized.capitulos_vistos) ? normalized.capitulos_vistos : [];
    normalized.favorito = Boolean(normalized.favorito);
    const score = Number(normalized.puntuacion);
    normalized.puntuacion = Number.isFinite(score) && score > 0 ? Math.min(10, score) : 0;
    normalized.critica = typeof normalized.critica === 'string' ? normalized.critica : '';
    normalized.tags = normalizeCustomTags(movie?.tags);
    if (normalized.vote_count != null) {
        normalized.vote_count = Math.max(0, Number(normalized.vote_count) || 0);
    }
    if (normalized.release_date_country) {
        normalized.release_date_country = String(normalized.release_date_country).trim().toUpperCase();
    }
    if (Array.isArray(movie?.paises)) {
        normalized.paises = [...new Set(
            movie.paises.map(c => String(c || '').trim().toUpperCase()).filter(c => /^[A-Z]{2}$/.test(c)),
        )];
    }
    if (movie && 'coleccion' in movie) {
        normalized.coleccion = (movie.coleccion && typeof movie.coleccion === 'object' && Number(movie.coleccion.id) > 0)
            ? {
                id: Number(movie.coleccion.id),
                name: String(movie.coleccion.name || 'Saga').trim(),
                poster: movie.coleccion.poster || null,
                backdrop: movie.coleccion.backdrop || null,
            }
            : null;
    }
    normalized.fecha_visto = typeof normalized.fecha_visto === 'string' && normalized.fecha_visto
        ? normalized.fecha_visto
        : null;
    const rawHistory = Array.isArray(movie?.watchHistory)
        ? movie.watchHistory.filter(ts => typeof ts === 'string' && ts.trim()).map(ts => ts.trim())
        : [];
    const watchHistorySet = new Set(rawHistory);
    if (normalized.fecha_visto) {
        watchHistorySet.add(normalized.fecha_visto);
    }
    normalized.watchHistory = [...watchHistorySet].sort((a, b) => a.localeCompare(b));
    normalized.rewatchCount = Math.max(
        0,
        Number(movie?.rewatchCount) || 0,
        Math.max(0, normalized.watchHistory.length - 1),
    );
    normalized.updatedAt = normalized.updatedAt || normalized.lastModified || nowIso();
    return normalized;
}

export function normalizeStoredShow(show) {
    const normalized = { ...show };
    normalized.tipo = 'tv';
    normalized.estado = normalizeStatus(normalized.estado);
    normalized.capitulos_vistos = Array.isArray(normalized.capitulos_vistos) ? normalized.capitulos_vistos : [];
    normalized.capitulos_saltados = Array.isArray(normalized.capitulos_saltados) ? normalized.capitulos_saltados : [];
    normalized.capitulos_vistos_fecha = normalized.capitulos_vistos_fecha && typeof normalized.capitulos_vistos_fecha === 'object'
        ? normalized.capitulos_vistos_fecha
        : {};
    const watchedEpisodeSet = new Set(normalized.capitulos_vistos);
    const normalizedWatchCounts = {};
    if (show?.capitulos_visionados && typeof show.capitulos_visionados === 'object') {
        for (const [epIdRaw, countRaw] of Object.entries(show.capitulos_visionados)) {
            const epId = String(epIdRaw || '').trim();
            const countNum = Math.floor(Number(countRaw));
            if (epId && watchedEpisodeSet.has(epId) && Number.isFinite(countNum) && countNum >= 2) {
                normalizedWatchCounts[epId] = countNum;
            }
        }
    }
    normalized.capitulos_visionados = normalizedWatchCounts;
    normalized.temporadas = Array.isArray(normalized.temporadas) ? normalized.temporadas.map(season => ({
        ...season,
        especial: Boolean(season.especial || season.numero === 0),
    })) : [];
    normalized.status = normalized.status || 'Unknown';
    normalized.episodios_emitidos = Number(normalized.episodios_emitidos) || 0;
    normalized.episodios_vistos_count = Number(normalized.episodios_vistos_count) || normalized.capitulos_vistos.length;
    normalized.episode_run_time = Number(normalized.episode_run_time) || 45;
    normalized.favorito = Boolean(normalized.favorito);
    const score = Number(normalized.puntuacion);
    normalized.puntuacion = Number.isFinite(score) && score > 0 ? Math.min(10, score) : 0;
    normalized.critica = typeof normalized.critica === 'string' ? normalized.critica : '';
    normalized.tags = normalizeCustomTags(show?.tags);
    if (normalized.vote_count != null) {
        normalized.vote_count = Math.max(0, Number(normalized.vote_count) || 0);
    }
    normalized.continueBoostAt = typeof normalized.continueBoostAt === 'string' ? normalized.continueBoostAt : '';
    if (show && 'next_episode_to_air' in show) {
        normalized.next_episode_to_air = show.next_episode_to_air && typeof show.next_episode_to_air === 'object'
            ? show.next_episode_to_air
            : null;
    }
    if (Array.isArray(show?.paises)) {
        normalized.paises = [...new Set(
            show.paises.map(c => String(c || '').trim().toUpperCase()).filter(c => /^[A-Z]{2}$/.test(c)),
        )];
    }
    if (normalized.metaCheckedAt) {
        normalized.metaCheckedAt = String(normalized.metaCheckedAt);
    }
    normalized.updatedAt = normalized.updatedAt || normalized.lastModified || nowIso();
    return normalized;
}

export function normalizeStoredList(list) {
    const tipo = list?.tipo === 'movie' ? 'movie' : 'tv';
    const itemIds = Array.isArray(list?.itemIds)
        ? [...new Set(list.itemIds.map(Number).filter(n => Number.isFinite(n) && n > 0))]
        : [];
    return {
        id: String(list?.id || `lst_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`),
        name: String(list?.name || 'Lista').trim() || 'Lista',
        tipo,
        itemIds,
        coverId: Number(list?.coverId) || itemIds[0] || null,
        updatedAt: list?.updatedAt || list?.lastModified || nowIso(),
    };
}

export function normalizeStoredSelectorItem(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const id_tmdb = Number(raw.id_tmdb ?? raw.id);
    if (!Number.isFinite(id_tmdb) || id_tmdb <= 0) return null;
    const tipo = raw.tipo === 'movie' || raw.media_type === 'movie' ? 'movie' : 'tv';
    const score = Number(raw.vote_average);
    const runtimeNum = Number(raw.runtime);
    return {
        id_tmdb,
        tipo,
        titulo: String(raw.titulo || raw.title || raw.name || 'Sin título').trim() || 'Sin título',
        portada: raw.portada || raw.poster || null,
        backdrop: raw.backdrop || null,
        fecha_estreno: raw.fecha_estreno || raw.release_date || raw.first_air_date || null,
        vote_average: Number.isFinite(score) && score > 0 ? score : 0,
        runtime: Number.isFinite(runtimeNum) && runtimeNum > 0 ? runtimeNum : null,
        generos: Array.isArray(raw.generos) ? raw.generos.filter(Boolean) : [],
        addedAt: raw.addedAt || raw.updatedAt || nowIso(),
        updatedAt: raw.updatedAt || raw.addedAt || nowIso(),
    };
}

export function normalizeGamificationState(raw = null) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const unlockedAchievements = {};
    if (src.unlockedAchievements && typeof src.unlockedAchievements === 'object') {
        for (const [id, ts] of Object.entries(src.unlockedAchievements)) {
            if (id && typeof ts === 'string' && ts) {
                unlockedAchievements[id] = ts;
            }
        }
    }
    const c = src.counters && typeof src.counters === 'object' ? src.counters : {};
    const selectorWins = Array.isArray(c.selectorWins)
        ? [...new Set(c.selectorWins.map(k => String(k || '').trim()).filter(Boolean))].slice(0, 250)
        : [];
    const selectorCompletedKeys = Array.isArray(c.selectorCompletedKeys)
        ? [...new Set(c.selectorCompletedKeys.map(k => String(k || '').trim()).filter(Boolean))].slice(0, 250)
        : [];
    const ratingExtremes = c.ratingExtremes && typeof c.ratingExtremes === 'object'
        ? {
            date: typeof c.ratingExtremes.date === 'string' ? c.ratingExtremes.date : '',
            hasLow: Boolean(c.ratingExtremes.hasLow),
            hasHigh: Boolean(c.ratingExtremes.hasHigh),
        }
        : { date: '', hasLow: false, hasHigh: false };
    const completedSagas = Array.isArray(c.completedSagas)
        ? [...new Set(c.completedSagas.map(Number).filter(id => Number.isFinite(id) && id > 0))].slice(0, 250)
        : [];
    return {
        unlockedAchievements,
        counters: {
            selectorSpins: Math.max(0, Number(c.selectorSpins) || 0),
            selectorWins,
            selectorCompletedKeys,
            nightOwlCount: Math.max(0, Number(c.nightOwlCount) || 0),
            midnightSnackCount: Math.max(0, Number(c.midnightSnackCount) || 0),
            earlyBirdCount: Math.max(0, Number(c.earlyBirdCount) || 0),
            maxSameDayBinge: Math.max(0, Number(c.maxSameDayBinge) || 0),
            ratingExtremes,
            twoExtremesAchieved: Boolean(c.twoExtremesAchieved),
            completedSagas,
            ticketsSeeded: Boolean(c.ticketsSeeded || c.passportSeeded),
        },
        lastKnownLevel: Math.max(1, Number(src.lastKnownLevel) || 1),
        updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt : '',
    };
}

export function cloneGamificationState(state) {
    const norm = normalizeGamificationState(state);
    return {
        unlockedAchievements: { ...norm.unlockedAchievements },
        counters: {
            ...norm.counters,
            selectorWins: [...norm.counters.selectorWins],
            selectorCompletedKeys: [...norm.counters.selectorCompletedKeys],
            ratingExtremes: { ...norm.counters.ratingExtremes },
            completedSagas: [...norm.counters.completedSagas],
        },
        lastKnownLevel: norm.lastKnownLevel,
        updatedAt: norm.updatedAt,
    };
}
