import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    discoverMedia,
    extractWatchProvidersFromResponse,
    fetchTMDB,
    getGenres,
    getWatchProviders,
    hasTmdbConfig,
    normalizeMovieData,
    normalizeTVData,
    resetTmdbCachesForTests,
} from '../../src/services/tmdb.js';
import {
    authenticate,
    clearDriveLoginHint,
    ensureValidAccessToken,
    formatDriveError,
    getDriveLoginHint,
    hasGoogleConfig,
    initDriveService,
    isAuthenticated,
    isAuthDriveError,
    isTokenNearExpiry,
    isTransientDriveError,
    loadUserData,
    persistDriveToken,
    resetDriveStateForTests,
    restoreAccessToken,
    setDriveCacheNamespace,
    setDriveLoginHint,
    trySilentTokenRefresh,
} from '../../src/services/drive.js';
import {
    collectGroupedProviders,
    getStreamingProviderNames,
    itemNeedsWatchProvidersRefresh,
    matchesGroupedPlatform,
    resolvePosterProviderBadge,
} from '../../src/core/normalizers.js';

function createMemoryStorage() {
    const store = new Map();
    return {
        getItem: (key) => (store.has(key) ? store.get(key) : null),
        setItem: (key, value) => store.set(key, String(value)),
        removeItem: (key) => store.delete(key),
        clear: () => store.clear(),
    };
}

describe('TMDB ES module service', () => {
    beforeEach(() => {
        resetTmdbCachesForTests();
        delete globalThis.CONFIG_TMDB_PROXY;
        delete globalThis.CONFIG_TMDB_CONFIGURED;
        delete globalThis.CONFIG_TMDB_API_KEY;
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        delete globalThis.CONFIG_TMDB_PROXY;
        delete globalThis.CONFIG_TMDB_CONFIGURED;
        delete globalThis.CONFIG_TMDB_API_KEY;
    });

    it('validates proxy and API key config without placeholder false positives', () => {
        expect(hasTmdbConfig()).toBe(false);

        globalThis.CONFIG_TMDB_API_KEY = 'tu_api_key_aqui';
        expect(hasTmdbConfig()).toBe(false);

        globalThis.CONFIG_TMDB_API_KEY = 'valid_tmdb_key_123';
        expect(hasTmdbConfig()).toBe(true);

        delete globalThis.CONFIG_TMDB_API_KEY;
        globalThis.CONFIG_TMDB_PROXY = true;
        globalThis.CONFIG_TMDB_CONFIGURED = false;
        expect(hasTmdbConfig()).toBe(false);

        globalThis.CONFIG_TMDB_CONFIGURED = true;
        expect(hasTmdbConfig()).toBe(true);
    });

    it('deduplicates identical concurrent requests and rejects cleanly when config is missing', async () => {
        await expect(fetchTMDB('/movie/10')).rejects.toThrow('CONFIG_TMDB_MISSING');

        globalThis.CONFIG_TMDB_API_KEY = 'valid_tmdb_key_123';
        let resolveFetch;
        const fetchMock = vi.fn(() => new Promise((resolve) => {
            resolveFetch = () => resolve({
                ok: true,
                status: 200,
                json: async () => ({ id: 10, title: 'Dune' }),
            });
        }));
        vi.stubGlobal('fetch', fetchMock);

        const p1 = fetchTMDB('/movie/10', { language: 'es-ES' });
        const p2 = fetchTMDB('/movie/10', { language: 'es-ES' });
        expect(fetchMock).toHaveBeenCalledTimes(1);

        resolveFetch();
        const [r1, r2] = await Promise.all([p1, p2]);
        expect(r1).toEqual({ id: 10, title: 'Dune' });
        expect(r2).toEqual({ id: 10, title: 'Dune' });
    });

    it('retries once on 429 rate limit and caches discoverMedia responses', async () => {
        globalThis.CONFIG_TMDB_API_KEY = 'valid_tmdb_key_123';
        const fetchMock = vi.fn()
            .mockResolvedValueOnce({
                ok: false,
                status: 429,
                statusText: 'Too Many Requests',
                headers: new Headers({ 'retry-after': '0' }),
            })
            .mockResolvedValueOnce({
                ok: true,
                status: 200,
                json: async () => ({
                    page: 1,
                    total_results: 1,
                    results: [{ id: 550, title: 'Fight Club', release_date: '1999-10-15', vote_average: 8.4 }],
                }),
            });
        vi.stubGlobal('fetch', fetchMock);

        const first = await discoverMedia('movie', { genreId: 18, minRating: 8, limit: 10 });
        const second = await discoverMedia('movie', { genreId: 18, minRating: 8, limit: 10 });

        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect(first.results).toHaveLength(1);
        expect(first.results[0]).toMatchObject({ id_tmdb: 550, tipo: 'movie', titulo: 'Fight Club' });
        expect(second).toBe(first);
    });

    it('translates TMDB genres to Spanish and applies rating/recent discover sort criteria', async () => {
        globalThis.CONFIG_TMDB_API_KEY = 'valid_tmdb_key_123';
        const fetchMock = vi.fn(async (url) => {
            if (String(url).includes('/genre/tv/list')) {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        genres: [
                            { id: 10765, name: 'Sci-Fi & Fantasy' },
                            { id: 10759, name: 'Action & Adventure' },
                        ],
                    }),
                };
            }
            return {
                ok: true,
                status: 200,
                json: async () => ({ page: 1, total_results: 0, results: [] }),
            };
        });
        vi.stubGlobal('fetch', fetchMock);

        const genres = await getGenres('tv');
        expect(genres).toEqual([
            { id: 10759, name: 'Acción y Aventura' },
            { id: 10765, name: 'Ciencia ficción y Fantasía' },
        ]);

        await discoverMedia('tv', { sortBy: 'rating' });
        await discoverMedia('movie', { sortBy: 'recent' });

        const calledUrls = fetchMock.mock.calls.map(([url]) => String(url));
        const ratingCall = calledUrls.find(u => u.includes('/discover/tv'));
        const recentCall = calledUrls.find(u => u.includes('/discover/movie'));
        expect(ratingCall).toContain('sort_by=vote_average.desc');
        expect(ratingCall).toContain('vote_count.gte=40');
        expect(recentCall).toContain('sort_by=primary_release_date.desc');
        expect(recentCall).toContain('primary_release_date.lte=');
    });

    it('normalizes movie and TV payloads with regional dates and episode runtimes', () => {
        vi.stubGlobal('getPreferredProviderCountry', () => 'ES');
        const movie = normalizeMovieData({
            id: 1,
            title: 'Blade Runner',
            original_title: 'Blade Runner',
            release_date: '1982-06-25',
            release_dates: {
                results: [
                    { iso_3166_1: 'ES', release_dates: [{ type: 3, release_date: '1982-08-21T00:00:00.000Z' }] },
                ],
            },
            genres: [{ id: 878, name: 'Ciencia ficción' }],
            production_countries: [{ iso_3166_1: 'US' }],
            vote_average: 8.1,
            vote_count: 14000,
            runtime: 117,
        });
        expect(movie.fecha_estreno).toBe('1982-08-21');
        expect(movie.paises).toEqual(['US']);

        const show = normalizeTVData({
            id: 2,
            name: 'Severance',
            original_name: 'Severance',
            first_air_date: '2022-02-18',
            episode_run_time: [40, 50],
            number_of_seasons: 2,
            seasons: [
                { season_number: 0, name: 'Specials', episode_count: 1 },
                { season_number: 1, name: 'Season 1', episode_count: 9 },
            ],
            status: 'Returning Series',
        });
        expect(show.episode_run_time).toBe(45);
        expect(show.temporadas[0]).toMatchObject({ numero: 0, nombre: 'Especiales', especial: true });
        expect(show.capitulos_vistos).toEqual([]);
    });

    it('preserves streaming, rent, and buy categories when extracting TMDB watch providers', async () => {
        vi.stubGlobal('getPreferredProviderCountry', () => 'ES');
        const payload = {
            results: {
                ES: {
                    flatrate: [{ provider_id: 8, provider_name: 'Netflix', logo_path: '/nf.png' }],
                    free: [{ provider_id: 541, provider_name: 'RTVE Play', logo_path: '/rtve.png' }],
                    rent: [
                        { provider_id: 2, provider_name: 'Apple TV', logo_path: '/atv.png' },
                        { provider_id: 3, provider_name: 'Google Play Movies', logo_path: '/gp.png' },
                    ],
                    buy: [
                        { provider_id: 2, provider_name: 'Apple TV', logo_path: '/atv.png' },
                        { provider_id: 10, provider_name: 'Amazon Video', logo_path: '/amz.png' },
                    ],
                },
            },
        };

        const extracted = extractWatchProvidersFromResponse(payload, 'ES');
        expect(extracted).toEqual([
            { provider_id: 8, provider_name: 'Netflix', logo_path: '/nf.png', types: ['flatrate'] },
            { provider_id: 541, provider_name: 'RTVE Play', logo_path: '/rtve.png', types: ['flatrate'] },
            { provider_id: 2, provider_name: 'Apple TV', logo_path: '/atv.png', types: ['rent', 'buy'] },
            { provider_id: 3, provider_name: 'Google Play Movies', logo_path: '/gp.png', types: ['rent'] },
            { provider_id: 10, provider_name: 'Amazon Video', logo_path: '/amz.png', types: ['buy'] },
        ]);

        globalThis.CONFIG_TMDB_API_KEY = 'valid_tmdb_key_123';
        vi.stubGlobal('fetch', vi.fn(async () => ({
            ok: true,
            status: 200,
            json: async () => payload,
        })));
        const fetched = await getWatchProviders('movie', 777);
        expect(fetched).toEqual(extracted);

        expect(getStreamingProviderNames({
            watch_providers: [
                { provider_id: 8, provider_name: 'Netflix', types: ['flatrate'] },
                { provider_id: 541, provider_name: 'RTVE Play', types: ['free'] },
                { provider_id: 2, provider_name: 'Apple TV', types: ['rent', 'buy'] },
                { provider_id: 10, provider_name: 'Amazon Video', types: ['buy'] },
            ],
        })).toEqual(['Netflix', 'RTVE']);

        expect(itemNeedsWatchProvidersRefresh({ watch_providers: undefined })).toBe(true);
        expect(itemNeedsWatchProvidersRefresh({ watch_providers: [] })).toBe(false);
        expect(itemNeedsWatchProvidersRefresh({
            watch_providers: [{ provider_id: 8, provider_name: 'Netflix' }],
        })).toBe(true);
        expect(itemNeedsWatchProvidersRefresh({
            watch_providers: [{ provider_id: 8, provider_name: 'Netflix', types: ['flatrate'] }],
        })).toBe(false);
    });

    it('resolves poster provider badge prioritizing subscribed streaming, falling back to generic rent/buy', () => {
        // Subscribed streaming provider beats non-subscribed featured streaming + ignores rent/buy when streaming exists
        const streamingBadge = resolvePosterProviderBadge({
            watch_providers: [
                { provider_id: 8, provider_name: 'Netflix', logo_path: '/nf.png', types: ['flatrate'] },
                { provider_id: 119, provider_name: 'Amazon Prime Video', logo_path: '/pv.png', types: ['flatrate'] },
                { provider_id: 2, provider_name: 'Apple TV', logo_path: '/atv.png', types: ['rent', 'buy'] },
            ],
        }, ['Prime Video']);
        expect(streamingBadge).toMatchObject({
            mode: 'streaming',
            primary: { provider_name: 'Prime Video', logo_path: '/pv.png', subscribed: true },
            extraCount: 1,
        });

        // Free/ads count as streaming
        const freeBadge = resolvePosterProviderBadge({
            watch_providers: [
                { provider_id: 541, provider_name: 'RTVE Play', logo_path: '/rtve.png', types: ['free'] },
            ],
        }, []);
        expect(freeBadge).toMatchObject({
            mode: 'streaming',
            primary: { provider_name: 'RTVE', logo_path: '/rtve.png', subscribed: false },
            extraCount: 0,
        });

        // Rent/buy only falls back to generic rent_buy badge even if subscribed to Apple TV
        const rentBuyBadge = resolvePosterProviderBadge({
            watch_providers: [
                { provider_id: 2, provider_name: 'Apple TV', logo_path: '/atv.png', types: ['rent', 'buy'] },
                { provider_id: 10, provider_name: 'Amazon Video', logo_path: '/amz.png', types: ['buy'] },
            ],
        }, ['Apple TV']);
        expect(rentBuyBadge).toEqual({
            mode: 'rent_buy',
            providers: ['Apple TV', 'Prime Video'],
        });

        // Empty or legacy (without types) yields null
        expect(resolvePosterProviderBadge({ watch_providers: [] }, ['Netflix'])).toBeNull();
        expect(resolvePosterProviderBadge({
            watch_providers: [{ provider_id: 8, provider_name: 'Netflix', logo_path: '/nf.png' }],
        }, ['Netflix'])).toBeNull();
    });

    it('groups major streaming providers and collapses non-featured streaming services into Otros', () => {
        const library = [
            {
                watch_providers: [
                    { provider_id: 8, provider_name: 'Netflix Standard with Ads', types: ['flatrate'] },
                    { provider_id: 2, provider_name: 'Apple TV', types: ['rent', 'buy'] },
                ],
            },
            {
                watch_providers: [
                    { provider_id: 337, provider_name: 'Disney Plus', types: ['flatrate'] },
                    { provider_id: 300, provider_name: 'Pluto TV', types: ['free'] },
                ],
            },
        ];

        const grouped = collectGroupedProviders(library);
        expect(grouped).toEqual({
            featured: ['Netflix', 'Disney+'],
            hasOther: true,
            options: ['Netflix', 'Disney+', 'Otros'],
        });

        expect(matchesGroupedPlatform(library[0], 'all')).toBe(true);
        expect(matchesGroupedPlatform(library[0], 'Netflix')).toBe(true);
        expect(matchesGroupedPlatform(library[0], 'Apple TV')).toBe(false);
        expect(matchesGroupedPlatform(library[0], 'Otros')).toBe(false);
        expect(matchesGroupedPlatform(library[1], 'Otros')).toBe(true);
        expect(matchesGroupedPlatform(library[1], 'Disney+')).toBe(true);
    });

    it('filters movie discover requests to streaming monetization types across grouped brand IDs', async () => {
        globalThis.CONFIG_TMDB_API_KEY = 'valid_tmdb_key_123';
        const fetchMock = vi.fn(async () => ({
            ok: true,
            status: 200,
            json: async () => ({ page: 1, total_results: 1, results: [{ id: 101, title: 'Movie A', release_date: '2024-01-01' }] }),
        }));
        vi.stubGlobal('fetch', fetchMock);

        await discoverMedia('movie', { providerIds: [350, 2], watchRegion: 'ES' });
        const calledUrl = String(fetchMock.mock.calls[0][0]);
        expect(calledUrl).toContain('/discover/movie');
        expect(calledUrl).toContain('with_watch_providers=350%7C2');
        expect(calledUrl).toContain('watch_region=ES');
        expect(calledUrl).toContain('with_watch_monetization_types=flatrate%7Cfree%7Cads');
    });
});

describe('Drive ES module service', () => {
    beforeEach(() => {
        resetDriveStateForTests();
        vi.stubGlobal('localStorage', createMemoryStorage());
        delete globalThis.CONFIG_GOOGLE_CLIENT_ID;
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        resetDriveStateForTests();
        delete globalThis.CONFIG_GOOGLE_CLIENT_ID;
    });

    it('detects valid Google client ID config and formats nested errors', () => {
        expect(hasGoogleConfig()).toBe(false);
        globalThis.CONFIG_GOOGLE_CLIENT_ID = 'tu_client_id_placeholder';
        expect(hasGoogleConfig()).toBe(false);
        globalThis.CONFIG_GOOGLE_CLIENT_ID = '123456-abc.apps.googleusercontent.com';
        expect(hasGoogleConfig()).toBe(true);

        expect(formatDriveError({ result: { error: { code: 401, message: 'Invalid Credentials' } } }))
            .toBe('Invalid Credentials (401)');
        expect(formatDriveError({ type: 'popup_closed' })).toBe('popup_closed');
    });

    it('restores fresh persisted token and discards expired token without triggering popup', async () => {
        persistDriveToken('fresh-tok', 3600);
        resetDriveStateForTests();

        await restoreAccessToken();
        expect(isAuthenticated()).toBe(true);

        // Guardar token casi expirado (< 60s de margen) y comprobar que se limpia al restaurar
        localStorage.setItem('seenit_drive_token', JSON.stringify({
            accessToken: 'stale-tok',
            expiresAt: Date.now() + 15000,
        }));
        resetDriveStateForTests();
        await restoreAccessToken();
        expect(isAuthenticated()).toBe(false);
        expect(localStorage.getItem('seenit_drive_token')).toBeNull();
    });

    it('throws USER_ACTIVATION_REQUIRED when background sync hits expired token without user gesture', async () => {
        vi.stubGlobal('navigator', { userActivation: { isActive: false } });
        await expect(ensureValidAccessToken({ interactive: false })).rejects.toMatchObject({
            code: 'USER_ACTIVATION_REQUIRED',
        });
    });

    it('forces account picker prompt even with fresh token when switching Drive accounts', async () => {
        globalThis.CONFIG_GOOGLE_CLIENT_ID = '123456-abc.apps.googleusercontent.com';
        persistDriveToken('old-tok', 3600);
        const promptsSeen = [];
        vi.stubGlobal('google', {
            accounts: {
                oauth2: {
                    initTokenClient: (cfg) => ({
                        requestAccessToken: ({ prompt }) => {
                            promptsSeen.push(prompt);
                            cfg.callback({ access_token: 'new-tok', expires_in: 3600 });
                        },
                    }),
                },
            },
        });

        await initDriveService();
        const resp = await authenticate({ prompt: 'select_account', force: true });
        expect(promptsSeen).toEqual(['select_account']);
        expect(resp.access_token).toBe('new-tok');
        expect(JSON.parse(localStorage.getItem('seenit_drive_token')).accessToken).toBe('new-tok');
    });

    it('sends login hint on silent/default auth but omits it on select_account', async () => {
        globalThis.CONFIG_GOOGLE_CLIENT_ID = '123456-abc.apps.googleusercontent.com';
        vi.stubGlobal('navigator', { userActivation: { isActive: true }, onLine: true });
        setDriveLoginHint('cinefilo@example.com');
        expect(getDriveLoginHint()).toBe('cinefilo@example.com');

        const seenRequests = [];
        vi.stubGlobal('google', {
            accounts: {
                oauth2: {
                    initTokenClient: (cfg) => ({
                        requestAccessToken: (opts) => {
                            seenRequests.push({ prompt: opts.prompt, hint: opts.hint });
                            cfg.callback({ access_token: `tok-${opts.prompt || 'default'}`, expires_in: 3600 });
                        },
                    }),
                },
            },
        });

        await initDriveService();
        // Token cerca de expirar (< 12 min) dispara trySilentTokenRefresh con hint
        persistDriveToken('expiring-tok', 300);
        await restoreAccessToken();
        expect(isTokenNearExpiry()).toBe(true);

        const refreshed = await trySilentTokenRefresh();
        expect(refreshed).toBe(true);
        expect(seenRequests[0]).toEqual({ prompt: 'none', hint: 'cinefilo@example.com' });
        expect(isTokenNearExpiry()).toBe(false);

        await authenticate({ prompt: 'select_account', force: true });
        expect(seenRequests[1]).toEqual({ prompt: 'select_account', hint: undefined });

        clearDriveLoginHint();
        expect(getDriveLoginHint()).toBe('');
    });

    it('enters cooldown when silent token refresh fails with interaction_required', async () => {
        globalThis.CONFIG_GOOGLE_CLIENT_ID = '123456-abc.apps.googleusercontent.com';
        vi.stubGlobal('navigator', { userActivation: { isActive: true }, onLine: true });

        let requestCalls = 0;
        vi.stubGlobal('google', {
            accounts: {
                oauth2: {
                    initTokenClient: (cfg) => ({
                        requestAccessToken: () => {
                            requestCalls += 1;
                            cfg.error_callback({ type: 'interaction_required' });
                        },
                    }),
                },
            },
        });

        await initDriveService();
        const firstTry = await trySilentTokenRefresh();
        const secondTry = await trySilentTokenRefresh();
        expect(firstTry).toBe(false);
        expect(secondTry).toBe(false);
        expect(requestCalls).toBe(1);
    });

    it('caches dataFileId per user, recovers on 404, retries transient 503, and classifies errors', async () => {
        globalThis.CONFIG_GOOGLE_CLIENT_ID = '123456-abc.apps.googleusercontent.com';
        vi.stubGlobal('navigator', { userActivation: { isActive: false }, onLine: true });
        vi.stubGlobal('google', {
            accounts: {
                oauth2: {
                    initTokenClient: () => ({ requestAccessToken: () => {} }),
                },
            },
        });
        persistDriveToken('valid-tok', 3600);
        await initDriveService();

        // Pre-seed fileId en caché para el usuario u1 -> evita /files?q= inicialmente
        localStorage.setItem('seenit_drive_file_map', JSON.stringify({ u1: 'stale-file-id' }));
        setDriveCacheNamespace('u1');

        const fetchedUrls = [];
        let mediaAttempts = 0;
        const fetchMock = vi.fn(async (url) => {
            fetchedUrls.push(String(url));
            const sUrl = String(url);
            if (sUrl.includes('/files/stale-file-id?alt=media')) {
                return {
                    ok: false,
                    status: 404,
                    statusText: 'Not Found',
                    json: async () => ({ error: { message: 'File not found' } }),
                };
            }
            if (sUrl.includes('/files?q=')) {
                return {
                    ok: true,
                    status: 200,
                    headers: { get: () => 'application/json' },
                    json: async () => ({ files: [{ id: 'fresh-file-id', name: 'tv_showtime_data.json' }] }),
                };
            }
            if (sUrl.includes('/files/fresh-file-id?alt=media')) {
                mediaAttempts += 1;
                if (mediaAttempts === 1) {
                    return {
                        ok: false,
                        status: 503,
                        statusText: 'Service Unavailable',
                        json: async () => ({ error: { message: 'Backend Error' } }),
                    };
                }
                return {
                    ok: true,
                    status: 200,
                    headers: { get: () => 'application/json' },
                    json: async () => ({ movies: [{ id_tmdb: 55 }], shows: [], lists: [] }),
                };
            }
            return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => ({}) };
        });
        vi.stubGlobal('fetch', fetchMock);

        const loaded = await loadUserData();
        expect(loaded.movies).toEqual([{ id_tmdb: 55 }]);
        expect(fetchedUrls[0]).toContain('/files/stale-file-id?alt=media');
        expect(fetchedUrls.some(u => u.includes('/files?q='))).toBe(true);
        expect(mediaAttempts).toBe(2);
        expect(JSON.parse(localStorage.getItem('seenit_drive_file_map')).u1).toBe('fresh-file-id');

        expect(isTransientDriveError({ status: 503 })).toBe(true);
        expect(isTransientDriveError({ status: 429 })).toBe(true);
        expect(isTransientDriveError(new TypeError('Failed to fetch'))).toBe(true);
        expect(isTransientDriveError({ status: 401 })).toBe(false);
        expect(isAuthDriveError({ status: 401 })).toBe(true);
        expect(isAuthDriveError({ code: 'USER_ACTIVATION_REQUIRED' })).toBe(true);
        expect(isAuthDriveError({ status: 503 })).toBe(false);
    });
});
