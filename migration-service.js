/**
 * SeenIt - Importador y Exportador Universal
 * Soporta: SeenIt (.json), Letterboxd (.csv), IMDb (.csv),
 * Trakt.tv (.json/.csv), TV Time (.csv/.json), Simkl y CSV/JSON personalizados.
 */

import {
    parseCsv,
    normalizeHeaderKey,
    normalizeTitleForCompare,
    parseYear,
    parsePositiveInt,
    parseImdbId,
    parseIsoDate,
    guessMappingFromHeaders,
    detectCsvSource,
    buildRecordsFromCsvRows,
    parseTraktJsonPayload,
    isTraktJsonShape,
    isSeenItBackupShape,
    isSeriesGuideJsonShape,
    parseSeriesGuideJsonPayload,
    flattenJsonRows,
    scoreTitleMatch,
} from './src/core/migration-parsers.js';

(function initSeenItMigrationService() {
    const MAX_IMPORT_FILE_BYTES = 25 * 1024 * 1024;
    const IMPORT_TMDB_CONCURRENCY = 4;

    const PLATFORM_VISUALS = {
        seenit: {
            brandClass: 'is-seenit',
            svg: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true"><rect x="2.5" y="4.5" width="19" height="15" rx="4" fill="#facc15" fill-opacity="0.16" stroke="#facc15" stroke-width="1.8"/><path d="M8.5 12.2l2.4 2.4 4.8-5.1" stroke="#facc15" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
        },
        letterboxd: {
            brandClass: 'is-letterboxd',
            svg: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true"><circle cx="6.8" cy="12" r="3.9" fill="#ff8000"/><circle cx="12" cy="12" r="3.9" fill="#00e054" fill-opacity="0.92"/><circle cx="17.2" cy="12" r="3.9" fill="#40bcf4" fill-opacity="0.92"/></svg>',
        },
        trakt: {
            brandClass: 'is-trakt',
            svg: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9.2" stroke="#ed1c24" stroke-width="2"/><path d="M9.6 12.4l2.1 2.1 4.6-4.7" stroke="#ed1c24" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/><path d="M13.5 15.8l3.2-3.2" stroke="#ff6b6b" stroke-width="1.6" stroke-linecap="round"/></svg>',
        },
        imdb: {
            brandClass: 'is-imdb',
            svg: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true"><rect x="2" y="5.5" width="20" height="13" rx="3.2" fill="#f5c518"/><text x="12" y="14.7" text-anchor="middle" fill="#09090b" font-size="8.2" font-weight="900" font-family="system-ui, -apple-system, sans-serif" letter-spacing="-0.4">IMDb</text></svg>',
        },
        tvtime: {
            brandClass: 'is-tvtime',
            svg: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="4" fill="#ffd400"/><path d="M7.2 9.2h9.6M12 9.2v6.2" stroke="#0b0b0e" stroke-width="2.3" stroke-linecap="round"/></svg>',
        },
        seriesguide: {
            brandClass: 'is-seriesguide',
            svg: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true"><rect x="3.2" y="4.2" width="17.6" height="15.6" rx="3.5" fill="#2196f3" fill-opacity="0.18" stroke="#38bdf8" stroke-width="1.8"/><path d="M7.8 9.2h8.4M7.8 12.6h5.5M7.8 16h3.8" stroke="#60a5fa" stroke-width="2" stroke-linecap="round"/><circle cx="16.2" cy="15.3" r="1.6" fill="#38bdf8"/></svg>',
        },
        csv: {
            brandClass: 'is-csv',
            svg: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true"><rect x="3.5" y="4" width="17" height="16" rx="3.2" fill="#10b981" fill-opacity="0.16" stroke="#34d399" stroke-width="1.75"/><path d="M3.8 9.2h16.4M9.5 9.2v10.6M3.8 14.5h16.4" stroke="#34d399" stroke-width="1.6" stroke-linecap="round"/></svg>',
        },
    };

    function getPlatformVisualMeta(sourceOrId) {
        const key = String(sourceOrId || '').toLowerCase();
        if (key === 'seenit') return PLATFORM_VISUALS.seenit;
        if (key === 'letterboxd') return PLATFORM_VISUALS.letterboxd;
        if (key.startsWith('trakt')) return PLATFORM_VISUALS.trakt;
        if (key === 'imdb') return PLATFORM_VISUALS.imdb;
        if (key.startsWith('tvtime')) return PLATFORM_VISUALS.tvtime;
        if (key.startsWith('seriesguide')) return PLATFORM_VISUALS.seriesguide;
        return PLATFORM_VISUALS.csv;
    }

    const PLATFORM_DIRECTORY = [
        {
            id: 'seenit',
            name: 'SeenIt',
            format: 'JSON',
            importLabel: 'Automático',
            exportLabel: 'Copia completa',
            details: 'Películas, series, episodios, listas, selector, ajustes y logros',
        },
        {
            id: 'letterboxd',
            name: 'Letterboxd',
            format: 'CSV',
            importLabel: 'Automático',
            exportLabel: 'Plantilla CSV cine',
            details: 'Películas, año, valoración 0.5–5.0, fecha vista, crítica y tmdbID',
        },
        {
            id: 'trakt',
            name: 'Trakt.tv',
            format: 'JSON / CSV',
            importLabel: 'Automático',
            exportLabel: 'Esquema Trakt JSON',
            details: 'Películas, series, episodios exactos, notas 1–10 e IDs TMDB/IMDb',
        },
        {
            id: 'imdb',
            name: 'IMDb',
            format: 'CSV',
            importLabel: 'Automático',
            exportLabel: 'Vía CSV Universal',
            details: 'Películas y series por ID tt..., notas 1–10 y fecha de valoración',
        },
        {
            id: 'tvtime',
            name: 'TV Time',
            format: 'CSV / JSON',
            importLabel: 'Automático',
            exportLabel: 'Vía CSV Universal',
            details: 'Series por tvdb_id, episodios exactos (S/E) y películas vistas',
        },
        {
            id: 'seriesguide',
            name: 'SeriesGuide',
            format: 'JSON',
            importLabel: 'Automático',
            exportLabel: 'Series + Películas JSON',
            details: 'Copia seriesguide-shows / seriesguide-movies con episodios e IDs TMDB',
        },
        {
            id: 'custom',
            name: 'Simkl / Excel / Otros',
            format: 'CSV / JSON',
            importLabel: 'Mapeador manual',
            exportLabel: 'CSV Universal',
            details: 'Cualquier tabla con columnas asignables manualmente',
        },
    ];

    const SOURCE_LABELS = {
        seenit: 'Copia de seguridad SeenIt (JSON)',
        letterboxd: 'Letterboxd (CSV)',
        imdb: 'IMDb (CSV)',
        trakt_json: 'Trakt.tv (JSON)',
        trakt_csv: 'Trakt.tv / Simkl (CSV)',
        tvtime_csv: 'TV Time (CSV)',
        tvtime_json: 'TV Time (JSON)',
        seriesguide_json: 'SeriesGuide (JSON)',
        universal_csv: 'CSV Universal SeenIt',
        custom_csv: 'CSV personalizado',
        custom_json: 'JSON personalizado',
    };

    const migrationState = {
        step: 'select', // 'select' | 'preview' | 'running' | 'summary'
        fileName: '',
        fileExt: '',
        sourceId: '',
        rawHeaders: [],
        rawRows: [],
        seenitPayload: null,
        seenitMode: 'merge', // 'merge' | 'replace'
        duplicateMode: 'merge', // 'merge' | 'skip_existing'
        mapping: {
            title: '',
            typeMode: 'auto', // 'auto' | 'column' | 'movie' | 'tv'
            typeCol: '',
            year: '',
            externalId: '',
            externalIdKind: 'auto', // 'auto' | 'tmdb' | 'imdb' | 'tvdb'
            statusMode: 'completed', // 'completed' | 'pending' | 'column'
            statusCol: '',
            rating: '',
            ratingScale: '10', // '10' | '5'
            review: '',
            season: '',
            episode: '',
            watchedAt: '',
        },
        records: [],
        cancelled: false,
        running: false,
        progress: {
            processed: 0,
            total: 0,
            addedMovies: 0,
            mergedMovies: 0,
            addedShows: 0,
            mergedShows: 0,
            episodesMarked: 0,
            skippedExisting: 0,
            currentTitle: '',
        },
        issues: [],
    };

    function resetMigrationState() {
        migrationState.step = 'select';
        migrationState.fileName = '';
        migrationState.fileExt = '';
        migrationState.sourceId = '';
        migrationState.rawHeaders = [];
        migrationState.rawRows = [];
        migrationState.seenitPayload = null;
        migrationState.seenitMode = 'merge';
        migrationState.duplicateMode = 'merge';
        migrationState.mapping = {
            title: '',
            typeMode: 'auto',
            typeCol: '',
            year: '',
            externalId: '',
            externalIdKind: 'auto',
            statusMode: 'completed',
            statusCol: '',
            rating: '',
            ratingScale: '10',
            review: '',
            season: '',
            episode: '',
            watchedAt: '',
        };
        migrationState.records = [];
        migrationState.cancelled = false;
        migrationState.running = false;
        migrationState.progress = {
            processed: 0,
            total: 0,
            addedMovies: 0,
            mergedMovies: 0,
            addedShows: 0,
            mergedShows: 0,
            episodesMarked: 0,
            skippedExisting: 0,
            currentTitle: '',
        };
        migrationState.issues = [];
    }

    function esc(str) {
        if (typeof escapeHtml === 'function') return escapeHtml(str);
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    async function resolveRecordToTmdb(rec) {
        // 0. Coincidencia rápida en la biblioteca local para evitar llamadas extra
        const normTitle = normalizeTitleForCompare(rec.title);
        if (!rec.tmdbId && normTitle && (rec.tipo === 'movie' || rec.tipo === 'unknown')) {
            const localMovie = (AppState.movies || []).find((m) => {
                const mTitle = normalizeTitleForCompare(m.titulo || m.title);
                const mOrig = normalizeTitleForCompare(m.titulo_original || m.original_title);
                const mYear = parseYear(m.fecha_estreno);
                const titleOk = mTitle === normTitle || (mOrig && mOrig === normTitle);
                return titleOk && (!rec.year || !mYear || Math.abs(rec.year - mYear) <= 1);
            });
            if (localMovie) return { tipo: 'movie', id_tmdb: localMovie.id_tmdb };
        }
        if (!rec.tmdbId && normTitle && (rec.tipo === 'tv' || rec.tipo === 'unknown')) {
            const localShow = (AppState.shows || []).find((s) => {
                const sTitle = normalizeTitleForCompare(s.titulo || s.name);
                const sOrig = normalizeTitleForCompare(s.titulo_original || s.original_name);
                const sYear = parseYear(s.fecha_estreno);
                const titleOk = sTitle === normTitle || (sOrig && sOrig === normTitle);
                return titleOk && (!rec.year || !sYear || Math.abs(rec.year - sYear) <= 1);
            });
            if (localShow) return { tipo: 'tv', id_tmdb: localShow.id_tmdb };
        }

        // 1. TMDB ID directo
        if (rec.tmdbId) {
            if (rec.tipo === 'movie' || rec.tipo === 'tv') {
                return { tipo: rec.tipo, id_tmdb: rec.tmdbId };
            }
            try {
                await getMovieDetails(rec.tmdbId);
                return { tipo: 'movie', id_tmdb: rec.tmdbId };
            } catch (_) {
                try {
                    await getTVDetails(rec.tmdbId);
                    return { tipo: 'tv', id_tmdb: rec.tmdbId };
                } catch (_) {
                    // Continúa por título o ID externo si el ID no coincide
                }
            }
        }

        // 2. IMDb ID (tt...)
        if (rec.imdbId) {
            const found = await findByExternalId(rec.imdbId, 'imdb_id');
            if (rec.tipo === 'movie' && found.movieId) return { tipo: 'movie', id_tmdb: found.movieId };
            if (rec.tipo === 'tv' && found.tvId) return { tipo: 'tv', id_tmdb: found.tvId };
            if (rec.tipo === 'unknown') {
                if (found.movieId) return { tipo: 'movie', id_tmdb: found.movieId };
                if (found.tvId) return { tipo: 'tv', id_tmdb: found.tvId };
            }
        }

        // 3. TVDB ID (TV Time / Trakt)
        if (rec.tvdbId) {
            const found = await findByExternalId(rec.tvdbId, 'tvdb_id');
            if (found.tvId) return { tipo: 'tv', id_tmdb: found.tvId };
            if (rec.tipo !== 'tv' && found.movieId) return { tipo: 'movie', id_tmdb: found.movieId };
        }

        // 4. Búsqueda estricta por Título + Año
        if (!rec.title) return null;

        if (rec.tipo === 'movie') {
            const res = await searchMovies(rec.title, 1);
            const candidates = (res?.results || []).slice(0, 10);
            let best = null;
            let bestScore = -999;
            for (const c of candidates) {
                const s = scoreTitleMatch(rec.title, c.title, c.original_title, rec.year, c.release_date);
                if (s > bestScore) {
                    bestScore = s;
                    best = c;
                }
            }
            if (best && bestScore >= 60) {
                return { tipo: 'movie', id_tmdb: best.id };
            }
            return null;
        }

        if (rec.tipo === 'tv') {
            const res = await searchTV(rec.title, 1);
            const candidates = (res?.results || []).slice(0, 10);
            let best = null;
            let bestScore = -999;
            for (const c of candidates) {
                const s = scoreTitleMatch(rec.title, c.name, c.original_name, rec.year, c.first_air_date);
                if (s > bestScore) {
                    bestScore = s;
                    best = c;
                }
            }
            if (best && bestScore >= 60) {
                return { tipo: 'tv', id_tmdb: best.id };
            }
            return null;
        }

        const multi = await searchMulti(rec.title, 1);
        const candidates = (multi?.results || []).filter(c => c.media_type === 'movie' || c.media_type === 'tv').slice(0, 12);
        let best = null;
        let bestScore = -999;
        for (const c of candidates) {
            const cTitle = c.media_type === 'movie' ? c.title : c.name;
            const cOrig = c.media_type === 'movie' ? c.original_title : c.original_name;
            const cDate = c.media_type === 'movie' ? c.release_date : c.first_air_date;
            const s = scoreTitleMatch(rec.title, cTitle, cOrig, rec.year, cDate);
            if (s > bestScore) {
                bestScore = s;
                best = c;
            }
        }
        if (best && bestScore >= 60) {
            return { tipo: best.media_type, id_tmdb: best.id };
        }
        return null;
    }

    // ============================================
    // FUSIÓN NO DESTRUCTIVA EN BIBLIOTECA
    // ============================================

    async function applyMovieRecord(idTmdb, rec, mode) {
        const existing = (AppState.movies || []).find(m => Number(m.id_tmdb) === Number(idTmdb));
        if (existing) {
            if (mode === 'skip_existing') {
                return { action: 'skipped_existing' };
            }
            if (normalizeStatus(existing.estado) === 'pending' && rec.status === 'completed') {
                existing.estado = 'completed';
                existing.fecha_visto = rec.watchedAt || existing.fecha_visto || nowIso();
            } else if (rec.status === 'completed' && rec.watchedAt && !existing.fecha_visto) {
                existing.fecha_visto = rec.watchedAt;
            }
            if ((!existing.puntuacion || Number(existing.puntuacion) <= 0) && rec.rating10 > 0) {
                existing.puntuacion = rec.rating10;
            }
            if ((!existing.critica || !existing.critica.trim()) && rec.review) {
                existing.critica = rec.review;
            }
            if (rec.favorite) {
                existing.favorito = true;
            }
            touchUpdatedAt(existing);
            return { action: 'merged' };
        }

        const details = await getMovieDetails(idTmdb);
        details.estado = rec.status === 'completed' ? 'completed' : 'pending';
        details.fecha_visto = details.estado === 'completed' ? (rec.watchedAt || nowIso()) : null;
        details.puntuacion = rec.rating10 > 0 ? rec.rating10 : 0;
        details.critica = rec.review || '';
        details.favorito = Boolean(rec.favorite);
        const normalized = touchUpdatedAt(normalizeStoredMovie(details));
        clearItemTombstone('movie', normalized.id_tmdb);
        AppState.movies.push(normalized);
        return { action: 'added' };
    }

    async function applyShowEpisodes(show, rec, unmatchedIssues) {
        const episodesList = Array.isArray(rec.episodes) ? rec.episodes : [];
        if (episodesList.length === 0) return 0;

        const ordered = await getOrderedEpisodes(show, { includeSpecials: true });
        const validSet = new Set(ordered.map(ep => ep.id));
        if (!Array.isArray(show.capitulos_vistos)) show.capitulos_vistos = [];
        if (!Array.isArray(show.capitulos_saltados)) show.capitulos_saltados = [];
        if (!show.capitulos_vistos_fecha || typeof show.capitulos_vistos_fecha !== 'object') {
            show.capitulos_vistos_fecha = {};
        }

        const watchedSet = new Set(show.capitulos_vistos);
        let newlyMarked = 0;

        for (const ep of episodesList) {
            const epId = `S${String(ep.season).padStart(2, '0')}E${String(ep.episode).padStart(2, '0')}`;
            if (validSet.size > 0 && !validSet.has(epId)) {
                unmatchedIssues.push({
                    title: `${show.titulo || rec.title || `TMDB ${show.id_tmdb}`} (${epId})`,
                    year: rec.year || parseYear(show.fecha_estreno) || null,
                    tipo: 'tv',
                    reason: 'Episodio no localizado en TMDB',
                    searchableTitle: show.titulo || rec.title || '',
                });
                continue;
            }
            if (!watchedSet.has(epId)) {
                watchedSet.add(epId);
                show.capitulos_vistos.push(epId);
                newlyMarked += 1;
            }
            const skipIdx = show.capitulos_saltados.indexOf(epId);
            if (skipIdx > -1) show.capitulos_saltados.splice(skipIdx, 1);

            if (ep.watchedAt && !show.capitulos_vistos_fecha[epId]) {
                show.capitulos_vistos_fecha[epId] = ep.watchedAt;
            } else if (!show.capitulos_vistos_fecha[epId]) {
                show.capitulos_vistos_fecha[epId] = nowIso();
            }
        }

        await refreshShowStatus(show);
        return newlyMarked;
    }

    async function applyShowRecord(idTmdb, rec, mode, unmatchedIssues) {
        const existing = (AppState.shows || []).find(s => Number(s.id_tmdb) === Number(idTmdb));
        if (existing) {
            if (mode === 'skip_existing') {
                return { action: 'skipped_existing', episodesMarked: 0 };
            }
            if ((!existing.puntuacion || Number(existing.puntuacion) <= 0) && rec.rating10 > 0) {
                existing.puntuacion = rec.rating10;
            }
            if ((!existing.critica || !existing.critica.trim()) && rec.review) {
                existing.critica = rec.review;
            }
            if (rec.favorite) {
                existing.favorito = true;
            }

            let episodesMarked = 0;
            if (rec.episodes && rec.episodes.length > 0) {
                episodesMarked = await applyShowEpisodes(existing, rec, unmatchedIssues);
            } else if (rec.status === 'completed' && (!existing.capitulos_vistos || existing.capitulos_vistos.length === 0)) {
                const episodes = await getOrderedEpisodes(existing, { includeSpecials: shouldIncludeSpecials() });
                const airedIds = episodes.filter(isEpisodeAired).map(ep => ep.id);
                existing.capitulos_vistos = [...new Set([...(existing.capitulos_vistos || []), ...airedIds])];
                episodesMarked = airedIds.length;
                if (airedIds.length) recordEpisodesWatched(existing, airedIds);
                await refreshShowStatus(existing);
            }

            touchUpdatedAt(existing);
            return { action: 'merged', episodesMarked };
        }

        const details = await getTVDetails(idTmdb);
        const showObj = normalizeStoredShow(details);
        showObj.puntuacion = rec.rating10 > 0 ? rec.rating10 : 0;
        showObj.critica = rec.review || '';
        showObj.favorito = Boolean(rec.favorite);
        if (rec.status === 'dropped' || rec.status === 'standby') {
            showObj.estado = rec.status;
        }

        let episodesMarked = 0;
        if (rec.episodes && rec.episodes.length > 0) {
            episodesMarked = await applyShowEpisodes(showObj, rec, unmatchedIssues);
            if (rec.status === 'standby' && showObj.estado === 'watching') {
                showObj.estado = 'standby';
            }
        } else if (rec.status === 'completed') {
            const episodes = await getOrderedEpisodes(showObj, { includeSpecials: shouldIncludeSpecials() });
            const airedIds = episodes.filter(isEpisodeAired).map(ep => ep.id);
            showObj.capitulos_vistos = airedIds;
            episodesMarked = airedIds.length;
            if (airedIds.length) recordEpisodesWatched(showObj, airedIds);
            await refreshShowStatus(showObj);
        } else if (rec.status === 'dropped' || rec.status === 'standby' || rec.status === 'watching') {
            showObj.estado = rec.status;
        } else {
            showObj.estado = 'pending';
        }

        touchUpdatedAt(showObj);
        clearItemTombstone('tv', showObj.id_tmdb);
        AppState.shows.push(showObj);
        return { action: 'added', episodesMarked };
    }

    // ============================================
    // IMPORTACIÓN NATIVA SEENIT (FUSIÓN O RESTAURACIÓN)
    // ============================================

    async function executeSeenItImport(data, mode) {
        if (typeof closeListPicker === 'function') closeListPicker();
        if (typeof closeListModal === 'function') closeListModal();
        if (typeof closeCollectibleModal === 'function') closeCollectibleModal();
        if (typeof closeEpisodeModal === 'function') closeEpisodeModal();
        if (typeof closePersonModal === 'function') closePersonModal();
        if (typeof closeModal === 'function') closeModal();
        AppState.selectedItem = null;
        AppState.selectedListId = null;
        AppState.selectedEpisode = null;
        AppState.selectedPerson = null;
        AppState.selectorWinnerKey = null;

        if (mode === 'replace') {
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
            migrationState.progress.addedMovies = AppState.movies.length;
            migrationState.progress.addedShows = AppState.shows.length;
        } else {
            const prevMovieIds = new Set((AppState.movies || []).map(m => Number(m.id_tmdb)));
            const prevShowIds = new Set((AppState.shows || []).map(s => Number(s.id_tmdb)));
            const merged = mergeLibraries(
                {
                    movies: AppState.movies,
                    shows: AppState.shows,
                    lists: AppState.lists,
                    selectorItems: AppState.selectorItems,
                    deletedIds: AppState.deletedIds,
                    deletedListIds: AppState.deletedListIds,
                    deletedSelectorKeys: AppState.deletedSelectorKeys,
                    preferences: getPreferences(),
                    gamification: getGamificationState(),
                },
                {
                    movies: data.movies || [],
                    shows: data.shows || [],
                    lists: data.lists || [],
                    selectorItems: data.selectorItems || [],
                    deletedIds: data.deletedIds,
                    deletedListIds: data.deletedListIds,
                    deletedSelectorKeys: data.deletedSelectorKeys,
                    preferences: data.preferences,
                    gamification: data.gamification,
                },
            );
            AppState.movies = merged.movies;
            AppState.shows = merged.shows;
            AppState.lists = merged.lists;
            AppState.selectorItems = merged.selectorItems;
            AppState.deletedIds = merged.deletedIds;
            AppState.deletedListIds = merged.deletedListIds;
            AppState.deletedSelectorKeys = merged.deletedSelectorKeys;
            AppState.preferences = merged.preferences;
            if (typeof window.clearWatchProvidersCache === 'function') {
                window.clearWatchProvidersCache();
            }
            AppState.gamification = merged.gamification;

            migrationState.progress.addedMovies = AppState.movies.filter(m => !prevMovieIds.has(Number(m.id_tmdb))).length;
            migrationState.progress.mergedMovies = (data.movies || []).filter(m => prevMovieIds.has(Number(m.id_tmdb))).length;
            migrationState.progress.addedShows = AppState.shows.filter(s => !prevShowIds.has(Number(s.id_tmdb))).length;
            migrationState.progress.mergedShows = (data.shows || []).filter(s => prevShowIds.has(Number(s.id_tmdb))).length;
        }

        evaluateGamification({ silent: true, skipSave: true });
        applyGamificationAppearance();
        invalidateTimelineCaches();
        flushSaveLocalData();
        saveLocalDataImmediate();
        try {
            await syncToDriveNow({ skipGateOnAuthError: true });
        } catch (_) {
            /* local save already succeeded */
        }
        await renderCurrentView();
        migrationState.step = 'summary';
        renderUniversalImportModalBody();
    }

    // ============================================
    // PROCESAMIENTO POR LOTES Y CANCELACIÓN
    // ============================================

    function rebuildRecordsFromCurrentMapping() {
        const result = buildRecordsFromCsvRows(
            migrationState.sourceId,
            migrationState.rawHeaders,
            migrationState.rawRows,
            migrationState.mapping,
            { fileName: migrationState.fileName },
        );
        migrationState.records = result.records;
        migrationState.issues = result.invalidIssues;
    }

    async function startUniversalImport() {
        if (migrationState.running) return;

        if (migrationState.sourceId === 'seenit' && migrationState.seenitPayload) {
            await executeSeenItImport(migrationState.seenitPayload, migrationState.seenitMode);
            return;
        }

        if (migrationState.sourceId === 'custom_csv' || migrationState.sourceId === 'custom_json' || migrationState.sourceId === 'trakt_csv') {
            rebuildRecordsFromCurrentMapping();
            if (!migrationState.mapping.title && !migrationState.mapping.externalId) {
                showToast('Selecciona al menos la columna de Título o de ID externo', 'info');
                return;
            }
        }

        const queue = [...migrationState.records];
        const total = queue.length;
        if (total === 0 && migrationState.issues.length === 0) {
            showToast('No hay registros válidos para importar', 'info');
            return;
        }

        migrationState.step = 'running';
        migrationState.running = true;
        migrationState.cancelled = false;
        migrationState.progress = {
            processed: 0,
            total,
            addedMovies: 0,
            mergedMovies: 0,
            addedShows: 0,
            mergedShows: 0,
            episodesMarked: 0,
            skippedExisting: 0,
            currentTitle: '',
        };
        const preIssues = [...migrationState.issues];
        migrationState.issues = preIssues;
        renderUniversalImportModalBody();

        let cursor = 0;
        const applyLocks = new Map();
        const runLockedByKey = async (key, fn) => {
            const prev = applyLocks.get(key) || Promise.resolve();
            const current = prev.then(fn, fn);
            applyLocks.set(key, current);
            try {
                return await current;
            } finally {
                if (applyLocks.get(key) === current) {
                    applyLocks.delete(key);
                }
            }
        };

        async function worker() {
            while (cursor < queue.length && !migrationState.cancelled) {
                const idx = cursor;
                cursor += 1;
                const rec = queue[idx];
                const label = rec.title || (rec.imdbId ? `IMDb ${rec.imdbId}` : (rec.tvdbId ? `TVDB ${rec.tvdbId}` : `TMDB ${rec.tmdbId}`));
                migrationState.progress.currentTitle = label;
                updateImportProgressUi();

                try {
                    const resolved = await resolveRecordToTmdb(rec);
                    if (migrationState.cancelled) {
                        migrationState.issues.push({
                            title: label,
                            year: rec.year || null,
                            tipo: rec.tipo || 'unknown',
                            reason: 'Cancelado antes de completar',
                            searchableTitle: rec.title || '',
                        });
                        break;
                    }

                    if (!resolved) {
                        migrationState.issues.push({
                            title: label,
                            year: rec.year || null,
                            tipo: rec.tipo || 'unknown',
                            reason: 'No encontrado en TMDB',
                            searchableTitle: rec.title || '',
                        });
                    } else if (resolved.tipo === 'movie') {
                        const res = await runLockedByKey(`movie:${resolved.id_tmdb}`, () => applyMovieRecord(resolved.id_tmdb, rec, migrationState.duplicateMode));
                        if (res.action === 'added') migrationState.progress.addedMovies += 1;
                        else if (res.action === 'merged') migrationState.progress.mergedMovies += 1;
                        else if (res.action === 'skipped_existing') migrationState.progress.skippedExisting += 1;
                    } else if (resolved.tipo === 'tv') {
                        const res = await runLockedByKey(`tv:${resolved.id_tmdb}`, () => applyShowRecord(resolved.id_tmdb, rec, migrationState.duplicateMode, migrationState.issues));
                        if (res.action === 'added') migrationState.progress.addedShows += 1;
                        else if (res.action === 'merged') migrationState.progress.mergedShows += 1;
                        else if (res.action === 'skipped_existing') migrationState.progress.skippedExisting += 1;
                        migrationState.progress.episodesMarked += res.episodesMarked || 0;
                    }
                } catch (err) {
                    console.warn('[Migration] Error importando registro:', label, err);
                    const isConfigErr = String(err?.message || '').includes('CONFIG_TMDB_MISSING');
                    migrationState.issues.push({
                        title: label,
                        year: rec.year || null,
                        tipo: rec.tipo || 'unknown',
                        reason: isConfigErr ? 'TMDB no configurado' : 'Error de red o límite de TMDB',
                        searchableTitle: rec.title || '',
                    });
                } finally {
                    migrationState.progress.processed += 1;
                    updateImportProgressUi();
                }
            }
        }

        const workers = [];
        const concurrency = Math.min(IMPORT_TMDB_CONCURRENCY, Math.max(1, total));
        for (let i = 0; i < concurrency; i += 1) {
            workers.push(worker());
        }
        await Promise.all(workers);

        if (migrationState.cancelled && cursor < queue.length) {
            for (let i = cursor; i < queue.length; i += 1) {
                const rec = queue[i];
                const label = rec.title || rec.imdbId || (rec.tvdbId ? `TVDB ${rec.tvdbId}` : `TMDB ${rec.tmdbId}`);
                migrationState.issues.push({
                    title: label,
                    year: rec.year || null,
                    tipo: rec.tipo || 'unknown',
                    reason: 'Cancelado antes de procesarse',
                    searchableTitle: rec.title || '',
                });
            }
        }

        migrationState.running = false;
        evaluateGamification({ silent: true, skipSave: true });
        applyGamificationAppearance();
        invalidateTimelineCaches();
        flushSaveLocalData();
        saveLocalDataImmediate();
        try {
            await syncToDriveNow({ skipGateOnAuthError: true });
        } catch (_) {
            /* sync debounce fallback */
        }
        await renderCurrentView();

        migrationState.step = 'summary';
        renderUniversalImportModalBody();
    }

    function cancelUniversalImport() {
        if (!migrationState.running) {
            closeUniversalImportModal();
            return;
        }
        migrationState.cancelled = true;
        const btn = document.getElementById('univ-import-cancel-btn');
        if (btn) {
            btn.disabled = true;
            btn.textContent = 'Cancelando…';
        }
    }

    // ============================================
    // EXPORTADORES MULTIFORMATO (CON ANTI-FÓRMULA CSV)
    // ============================================

    function sanitizeCsvCell(value) {
        let str = String(value ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
        if (/^[=+\-@\t]/.test(str)) {
            str = `'${str}`;
        }
        if (/[",\n;]/.test(str)) {
            return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
    }

    function downloadTextFile(filename, content, mimeType) {
        const blob = new Blob([content], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
    }

    function exportUniversalCsv() {
        const headers = [
            'Title',
            'Type',
            'Year',
            'tmdbID',
            'Status',
            'Rating10',
            'Favorite',
            'Review',
            'WatchedEpisodes',
            'TotalEpisodes',
            'WatchedAt',
            'UpdatedAt',
        ];
        const lines = [headers.join(',')];

        for (const m of (AppState.movies || [])) {
            const year = parseYear(m.fecha_estreno) || '';
            const status = normalizeStatus(m.estado) === 'completed' ? 'completed' : 'pending';
            const row = [
                m.titulo || m.title || '',
                'movie',
                year,
                m.id_tmdb || '',
                status,
                Number(m.puntuacion) > 0 ? Number(m.puntuacion) : '',
                m.favorito ? 'true' : 'false',
                m.critica || '',
                '',
                '',
                m.fecha_visto || '',
                m.updatedAt || '',
            ];
            lines.push(row.map(sanitizeCsvCell).join(','));
        }

        for (const s of (AppState.shows || [])) {
            const year = parseYear(s.fecha_estreno) || '';
            const status = normalizeStatus(s.estado);
            const watchedEps = Array.isArray(s.capitulos_vistos) ? s.capitulos_vistos.join(' ') : '';
            const row = [
                s.titulo || s.name || '',
                'tv',
                year,
                s.id_tmdb || '',
                status,
                Number(s.puntuacion) > 0 ? Number(s.puntuacion) : '',
                s.favorito ? 'true' : 'false',
                s.critica || '',
                watchedEps,
                Number(s.episodios_emitidos) || '',
                '',
                s.updatedAt || '',
            ];
            lines.push(row.map(sanitizeCsvCell).join(','));
        }

        const dateTag = new Date().toISOString().split('T')[0];
        downloadTextFile(`seenit_universal_${dateTag}.csv`, `\uFEFF${lines.join('\n')}`, 'text/csv;charset=utf-8');
        showToast('CSV Universal exportado', 'success');
    }

    async function exportLetterboxdCsv() {
        const movies = AppState.movies || [];
        const watched = movies.filter(m => normalizeStatus(m.estado) === 'completed' || Number(m.puntuacion) > 0 || Boolean((m.critica || '').trim()));
        const pending = movies.filter(m => normalizeStatus(m.estado) === 'pending' && !(Number(m.puntuacion) > 0) && !((m.critica || '').trim()));

        let exportMode = 'watched';
        if (pending.length > 0 && watched.length > 0) {
            const exportChoice = await showConfirmDialog({
                title: 'Exportar para Letterboxd',
                message: `Tienes ${watched.length} películas vistas/puntuadas y ${pending.length} pendientes. Letterboxd importa vistas y watchlist en archivos separados: ¿qué quieres exportar ahora?`,
                confirmText: `Vistas y notas (${watched.length})`,
                cancelText: `Solo pendientes (${pending.length})`,
                allowDismiss: true,
            });
            if (exportChoice === null) return;
            exportMode = exportChoice ? 'watched' : 'watchlist';
        } else if (watched.length === 0 && pending.length > 0) {
            exportMode = 'watchlist';
        }

        const sourceList = exportMode === 'watchlist' ? pending : watched;
        if (sourceList.length === 0) {
            showToast('No hay películas para exportar a Letterboxd', 'info');
            return;
        }

        const headers = exportMode === 'watchlist'
            ? ['Title', 'Year', 'tmdbID']
            : ['Title', 'Year', 'Rating', 'tmdbID', 'WatchedDate', 'Review', 'Tags'];
        const lines = [headers.join(',')];

        for (const m of sourceList) {
            const year = parseYear(m.fecha_estreno) || '';
            if (exportMode === 'watchlist') {
                lines.push([m.titulo || '', year, m.id_tmdb || ''].map(sanitizeCsvCell).join(','));
            } else {
                const r10 = Number(m.puntuacion) || 0;
                const rating5 = r10 > 0 ? String(Math.round(r10) / 2) : '';
                const watchStamp = m.fecha_visto || m.updatedAt;
                const watchedDate = watchStamp ? String(watchStamp).slice(0, 10) : '';
                const tags = m.favorito ? 'favorite' : '';
                lines.push([
                    m.titulo || '',
                    year,
                    rating5,
                    m.id_tmdb || '',
                    watchedDate,
                    m.critica || '',
                    tags,
                ].map(sanitizeCsvCell).join(','));
            }
        }

        const dateTag = new Date().toISOString().split('T')[0];
        const suffix = exportMode === 'watchlist' ? 'watchlist' : 'watched';
        downloadTextFile(`seenit_letterboxd_${suffix}_${dateTag}.csv`, `\uFEFF${lines.join('\n')}`, 'text/csv;charset=utf-8');
        showToast(`CSV para Letterboxd (${suffix}) exportado`, 'success');
    }

    function exportTraktJson() {
        const movies = (AppState.movies || []).map((m) => {
            const year = parseYear(m.fecha_estreno) || undefined;
            const watched = normalizeStatus(m.estado) === 'completed';
            return {
                title: m.titulo || '',
                year,
                ids: { tmdb: Number(m.id_tmdb) },
                plays: watched ? 1 : 0,
                last_watched_at: watched ? (m.fecha_visto || m.updatedAt || nowIso()) : undefined,
                rating: Number(m.puntuacion) > 0 ? Number(m.puntuacion) : undefined,
                watchlist: !watched,
            };
        });

        const shows = (AppState.shows || []).map((s) => {
            const year = parseYear(s.fecha_estreno) || undefined;
            const bySeason = new Map();
            const datesMap = s.capitulos_vistos_fecha || {};

            for (const epId of (s.capitulos_vistos || [])) {
                const match = String(epId).match(/^S(\d+)E(\d+)$/i);
                if (!match) continue;
                const sNum = Number(match[1]);
                const eNum = Number(match[2]);
                if (!bySeason.has(sNum)) bySeason.set(sNum, []);
                bySeason.get(sNum).push({
                    number: eNum,
                    watched_at: datesMap[epId] || s.updatedAt || nowIso(),
                });
            }

            const seasons = [...bySeason.entries()]
                .sort((a, b) => a[0] - b[0])
                .map(([number, episodes]) => ({
                    number,
                    episodes: episodes.sort((a, b) => a.number - b.number),
                }));

            const watchedCount = Array.isArray(s.capitulos_vistos) ? s.capitulos_vistos.length : 0;
            return {
                title: s.titulo || '',
                year,
                ids: { tmdb: Number(s.id_tmdb) },
                last_watched_at: watchedCount > 0 ? (s.updatedAt || nowIso()) : undefined,
                rating: Number(s.puntuacion) > 0 ? Number(s.puntuacion) : undefined,
                watchlist: normalizeStatus(s.estado) === 'pending' && watchedCount === 0,
                seasons,
            };
        });

        const payload = {
            source: 'seenit',
            exported_at: new Date().toISOString(),
            movies,
            shows,
        };
        const dateTag = new Date().toISOString().split('T')[0];
        downloadTextFile(`seenit_trakt_${dateTag}.json`, JSON.stringify(payload, null, 2), 'application/json');
        showToast('Esquema Trakt JSON exportado', 'success');
    }

    function extractTmdbPosterPath(rawUrl) {
        const url = String(rawUrl || '').trim();
        if (!url) return '';
        const match = url.match(/\/t\/p\/[^/]+(\/[^?#]+)/i);
        if (match) return match[1];
        if (url.startsWith('/')) return url;
        return '';
    }

    function toEpochMs(rawDate) {
        const s = String(rawDate || '').trim();
        if (!s) return 0;
        const normalized = /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T00:00:00Z` : s;
        const ms = Date.parse(normalized);
        return Number.isFinite(ms) && ms > 0 ? ms : 0;
    }

    function toIsoUtcStamp(rawDate) {
        const ms = toEpochMs(rawDate);
        return ms > 0 ? new Date(ms).toISOString().replace('.000Z', 'Z') : '';
    }

    function mapTmdbStatusToSeriesGuide(rawStatus) {
        const s = String(rawStatus || '').trim().toLowerCase();
        if (s === 'ended') return 'ended';
        if (s === 'canceled' || s === 'cancelled') return 'canceled';
        if (s === 'in production' || s === 'planned' || s === 'upcoming') return 'upcoming';
        return 'continuing';
    }

    function exportSeriesGuideJson() {
        const shows = AppState.shows || [];
        const movies = AppState.movies || [];
        if (!shows.length && !movies.length) {
            showToast('No hay series ni películas para exportar', 'info');
            return;
        }

        const getEpMeta = typeof window.getCachedShowEpisodesMap === 'function'
            ? window.getCachedShowEpisodesMap
            : () => new Map();

        const sgShows = shows.map((s) => {
            const idTmdb = Number(s.id_tmdb);
            const watchedSet = new Set(Array.isArray(s.capitulos_vistos) ? s.capitulos_vistos : []);
            const skippedSet = new Set(Array.isArray(s.capitulos_saltados) ? s.capitulos_saltados : []);
            const datesMap = s.capitulos_vistos_fecha && typeof s.capitulos_vistos_fecha === 'object'
                ? s.capitulos_vistos_fecha
                : {};
            const epMetaMap = getEpMeta(idTmdb);

            const seasonCounts = new Map();
            if (Array.isArray(s.temporadas)) {
                for (const t of s.temporadas) {
                    const sNum = Number(t?.numero);
                    if (!Number.isInteger(sNum) || sNum < 0) continue;
                    const count = Math.max(0, Number(t?.episodio_count) || 0);
                    seasonCounts.set(sNum, Math.max(seasonCounts.get(sNum) || 0, count));
                }
            }

            const registerCode = (code) => {
                const m = String(code || '').match(/^S(\d+)E(\d+)$/i);
                if (!m) return;
                const sNum = Number(m[1]);
                const eNum = Number(m[2]);
                if (Number.isInteger(sNum) && sNum >= 0 && Number.isInteger(eNum) && eNum > 0) {
                    seasonCounts.set(sNum, Math.max(seasonCounts.get(sNum) || 0, eNum));
                }
            };
            watchedSet.forEach(registerCode);
            skippedSet.forEach(registerCode);

            if (epMetaMap && typeof epMetaMap.forEach === 'function') {
                epMetaMap.forEach((_, epCode) => registerCode(epCode));
            }

            let showLastWatchedMs = 0;
            for (const val of Object.values(datesMap)) {
                const ms = toEpochMs(val);
                if (ms > showLastWatchedMs) showLastWatchedMs = ms;
            }
            if (!showLastWatchedMs && watchedSet.size > 0) {
                showLastWatchedMs = toEpochMs(s.updatedAt) || Date.now();
            }

            const seasons = [...seasonCounts.entries()]
                .sort((a, b) => a[0] - b[0])
                .map(([seasonNum, epCount]) => {
                    const episodes = [];
                    for (let eNum = 1; eNum <= epCount; eNum += 1) {
                        const epId = `S${String(seasonNum).padStart(2, '0')}E${String(eNum).padStart(2, '0')}`;
                        const isWatched = watchedSet.has(epId);
                        const isSkipped = !isWatched && skippedSet.has(epId);
                        const cached = epMetaMap?.get ? epMetaMap.get(epId) : null;
                        const airMs = cached?.air_date ? toEpochMs(cached.air_date) : 0;
                        const epObj = {
                            collected: false,
                            episode: eNum,
                            first_aired: airMs > 0 ? airMs : -1,
                            plays: isWatched ? 1 : 0,
                            rating_user: 0,
                            skipped: isSkipped,
                            title: cached?.name || '',
                            watched: isWatched,
                        };
                        if (isWatched && datesMap[epId]) {
                            const epWatchedMs = toEpochMs(datesMap[epId]);
                            if (epWatchedMs > 0) epObj.last_watched_ms = epWatchedMs;
                        }
                        episodes.push(epObj);
                    }
                    return {
                        season: seasonNum,
                        episodes,
                    };
                });

            const sgShow = {
                content_rating: '',
                country: Array.isArray(s.paises) && s.paises[0] ? String(s.paises[0]).toLowerCase() : '',
                favorite: Boolean(s.favorito),
                first_aired: toIsoUtcStamp(s.fecha_estreno),
                hidden: normalizeStatus(s.estado) === 'dropped',
                language: 'es-ES',
                last_watched_ms: showLastWatchedMs,
                network: typeof s.network === 'string' ? s.network : '',
                notify: normalizeStatus(s.estado) !== 'dropped',
                poster: extractTmdbPosterPath(s.portada),
                rating_user: Number(s.puntuacion) > 0 ? Math.round(Number(s.puntuacion)) : 0,
                release_time: -1,
                release_timezone: '',
                release_weekday: -1,
                runtime: Number(s.episode_run_time) || 45,
                seasons,
                status: mapTmdbStatusToSeriesGuide(s.status),
                title: s.titulo || s.name || '',
                tmdb_id: idTmdb,
            };
            if (s.imdb_id) sgShow.imdb_id = String(s.imdb_id);
            return sgShow;
        });

        const sgMovies = movies.map((m) => {
            const isWatched = normalizeStatus(m.estado) === 'completed';
            const releaseMs = toEpochMs(m.fecha_estreno);
            const updatedMs = toEpochMs(m.fecha_visto || m.updatedAt);
            const sgMovie = {
                title: m.titulo || m.title || '',
                tmdb_id: Number(m.id_tmdb),
                released_utc_ms: releaseMs > 0 ? releaseMs : 0,
                watched: isWatched,
                plays: isWatched ? 1 : 0,
                in_watchlist: !isWatched && normalizeStatus(m.estado) === 'pending',
                in_collection: false,
                rating_user: Number(m.puntuacion) > 0 ? Math.round(Number(m.puntuacion)) : 0,
                last_updated_ms: updatedMs > 0 ? updatedMs : Date.now(),
                poster: extractTmdbPosterPath(m.portada),
                runtime_min: Number(m.runtime) || 0,
                overview: typeof m.sinopsis === 'string' ? m.sinopsis : '',
            };
            if (m.imdb_id) sgMovie.imdb_id = String(m.imdb_id);
            return sgMovie;
        });

        const dateTag = new Date().toISOString().split('T')[0];
        if (sgShows.length > 0) {
            downloadTextFile(
                `seenit_seriesguide_shows_${dateTag}.json`,
                JSON.stringify(sgShows, null, 2),
                'application/json',
            );
        }
        if (sgMovies.length > 0) {
            const triggerMoviesDownload = () => {
                downloadTextFile(
                    `seenit_seriesguide_movies_${dateTag}.json`,
                    JSON.stringify(sgMovies, null, 2),
                    'application/json',
                );
            };
            if (sgShows.length > 0) {
                setTimeout(triggerMoviesDownload, 280);
            } else {
                triggerMoviesDownload();
            }
        }

        const parts = [];
        if (sgShows.length) parts.push(`${sgShows.length} series`);
        if (sgMovies.length) parts.push(`${sgMovies.length} películas`);
        showToast(`SeriesGuide exportado: ${parts.join(' y ')}`, 'success');
    }

    function exportIssuesCsv() {
        if (!migrationState.issues.length) return;
        const headers = ['Title', 'Year', 'Type', 'Reason'];
        const lines = [headers.join(',')];
        for (const issue of migrationState.issues) {
            lines.push([
                issue.title || '',
                issue.year || '',
                issue.tipo === 'movie' ? 'movie' : (issue.tipo === 'tv' ? 'tv' : 'unknown'),
                issue.reason || '',
            ].map(sanitizeCsvCell).join(','));
        }
        const dateTag = new Date().toISOString().split('T')[0];
        downloadTextFile(`seenit_no_importados_${dateTag}.csv`, `\uFEFF${lines.join('\n')}`, 'text/csv;charset=utf-8');
        showToast('Informe de no importados descargado', 'success');
    }

    async function copyIssuesToClipboard() {
        if (!migrationState.issues.length) return;
        const text = migrationState.issues
            .map(i => `${i.title}${i.year ? ` (${i.year})` : ''} — ${i.reason}`)
            .join('\n');
        try {
            await navigator.clipboard.writeText(text);
            showToast('Listado copiado al portapapeles', 'success');
        } catch (_) {
            showToast('No se pudo copiar automáticamente; usa Descargar informe (.csv)', 'info');
        }
    }

    function searchIssueInExplore(encodedTitle) {
        let query = '';
        try {
            query = decodeURIComponent(encodedTitle || '').trim();
        } catch (_) {
            query = String(encodedTitle || '').trim();
        }
        if (!query) return;
        closeUniversalImportModal();
        switchTab('explore');
        requestAnimationFrame(() => {
            const input = document.getElementById('search-input');
            if (input) {
                input.value = query;
                input.focus();
                handleSearch({ target: input });
            }
        });
    }

    // ============================================
    // CARGA DE ARCHIVO Y RENDER DEL ASISTENTE MODAL
    // ============================================

    function handleUniversalFileSelected(file) {
        if (!file) return;
        const lowerName = String(file.name || '').toLowerCase();

        if (lowerName.endsWith('.zip')) {
            showToast('Descomprime el .zip primero y selecciona el archivo .csv o .json interior', 'info');
            return;
        }
        if (file.size > MAX_IMPORT_FILE_BYTES) {
            showToast('El archivo supera el límite de 25 MB', 'error');
            return;
        }

        const reader = new FileReader();
        reader.onload = (ev) => {
            const text = String(ev?.target?.result || '');
            if (!text.trim()) {
                showToast('El archivo está vacío', 'error');
                return;
            }

            migrationState.fileName = file.name;
            migrationState.fileExt = lowerName.endsWith('.json') ? 'json' : 'csv';
            migrationState.seenitPayload = null;
            migrationState.rawHeaders = [];
            migrationState.rawRows = [];
            migrationState.records = [];
            migrationState.issues = [];

            const looksJson = migrationState.fileExt === 'json' || /^\s*[\[{]/.test(text);
            if (looksJson) {
                try {
                    const parsed = JSON.parse(text);
                    if (isSeenItBackupShape(parsed)) {
                        migrationState.sourceId = 'seenit';
                        migrationState.seenitPayload = parsed;
                        migrationState.step = 'preview';
                        renderUniversalImportModalBody();
                        return;
                    }
                    if (isTraktJsonShape(parsed)) {
                        migrationState.sourceId = 'trakt_json';
                        const res = parseTraktJsonPayload(parsed, file.name);
                        migrationState.records = res.records;
                        migrationState.issues = res.invalidIssues;
                        migrationState.step = 'preview';
                        renderUniversalImportModalBody();
                        return;
                    }
                    if (isSeriesGuideJsonShape(parsed, file.name)) {
                        migrationState.sourceId = 'seriesguide_json';
                        const res = parseSeriesGuideJsonPayload(parsed, file.name);
                        migrationState.records = res.records;
                        migrationState.issues = res.invalidIssues;
                        migrationState.step = 'preview';
                        renderUniversalImportModalBody();
                        return;
                    }
                    const flattened = flattenJsonRows(parsed);
                    if (!flattened.rows.length) {
                        showToast('El JSON no contiene registros reconocibles', 'error');
                        return;
                    }
                    migrationState.sourceId = 'custom_json';
                    migrationState.rawHeaders = flattened.headers;
                    migrationState.rawRows = flattened.rows;
                    migrationState.mapping = guessMappingFromHeaders(flattened.headers, flattened.rows);
                    rebuildRecordsFromCurrentMapping();
                    migrationState.step = 'preview';
                    renderUniversalImportModalBody();
                    return;
                } catch (err) {
                    if (migrationState.fileExt === 'json') {
                        showToast('El archivo JSON no es válido', 'error');
                        return;
                    }
                }
            }

            // Parseo CSV
            const { headers, rows } = parseCsv(text);
            if (!headers.length || !rows.length) {
                showToast('No se encontraron filas válidas en el CSV', 'error');
                return;
            }
            const detected = detectCsvSource(headers, file.name);
            migrationState.sourceId = detected;
            migrationState.rawHeaders = headers;
            migrationState.rawRows = rows;
            migrationState.mapping = guessMappingFromHeaders(headers, rows);

            const built = buildRecordsFromCsvRows(detected, headers, rows, migrationState.mapping, { fileName: migrationState.fileName });
            migrationState.records = built.records;
            migrationState.issues = built.invalidIssues;
            migrationState.step = 'preview';
            renderUniversalImportModalBody();
        };
        reader.onerror = () => {
            showToast('No se pudo leer el archivo seleccionado', 'error');
        };
        reader.readAsText(file);
    }

    function onUniversalFileInputChange(event) {
        const file = event?.target?.files?.[0];
        if (file) handleUniversalFileSelected(file);
        if (event?.target) event.target.value = '';
    }

    function onUniversalMappingChange(field, value) {
        migrationState.mapping[field] = value;
        if (field === 'externalId') {
            const norm = normalizeHeaderKey(value);
            if (norm.includes('imdb') || norm === 'const') migrationState.mapping.externalIdKind = 'imdb';
            else if (norm.includes('tvdb')) migrationState.mapping.externalIdKind = 'tvdb';
            else migrationState.mapping.externalIdKind = 'tmdb';
        }
        rebuildRecordsFromCurrentMapping();
        renderUniversalImportModalBody();
    }

    function setUniversalDuplicateMode(mode) {
        migrationState.duplicateMode = mode === 'skip_existing' ? 'skip_existing' : 'merge';
        renderUniversalImportModalBody();
    }

    function setUniversalSeenItMode(mode) {
        migrationState.seenitMode = mode === 'replace' ? 'replace' : 'merge';
        renderUniversalImportModalBody();
    }

    function updateImportProgressUi() {
        const p = migrationState.progress;
        const pct = p.total > 0 ? Math.min(100, Math.round((p.processed / p.total) * 100)) : 100;
        const bar = document.getElementById('univ-import-bar-fill');
        const label = document.getElementById('univ-import-count-label');
        const current = document.getElementById('univ-import-current-title');
        const addedEl = document.getElementById('univ-stat-added');
        const mergedEl = document.getElementById('univ-stat-merged');
        const issuesEl = document.getElementById('univ-stat-issues');

        if (bar) bar.style.width = `${pct}%`;
        if (label) label.textContent = `${p.processed} / ${p.total} procesados (${pct}%)`;
        if (current) current.textContent = p.currentTitle ? `Procesando: ${p.currentTitle}` : 'Preparando…';
        if (addedEl) addedEl.textContent = String(p.addedMovies + p.addedShows);
        if (mergedEl) mergedEl.textContent = String(p.mergedMovies + p.mergedShows);
        if (issuesEl) issuesEl.textContent = String(migrationState.issues.length);
    }

    function renderUniversalImportModalBody() {
        const body = document.getElementById('universal-import-modal-body');
        if (!body) return;

        if (migrationState.step === 'select') {
            body.innerHTML = `
                <div class="tvst-import-step">
                    <label class="tvst-import-dropzone" id="univ-import-dropzone" for="univ-import-file">
                        <span class="tvst-import-drop-icon" aria-hidden="true">
                            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2"/></svg>
                        </span>
                        <strong class="tvst-import-drop-title">Selecciona o arrastra tu archivo (.csv o .json)</strong>
                        <span class="tvst-import-drop-sub">Si tu copia viene en .zip (Trakt, TV Time o SeriesGuide), extrae el archivo interior antes de subirlo.</span>
                        <input type="file" id="univ-import-file" accept=".csv,.json,text/csv,text/plain,application/json" class="tvst-sr-only-input" onchange="onUniversalFileInputChange(event)">
                    </label>

                    <div class="tvst-import-compat-box">
                        <h3 class="tvst-import-subhead">Servicios y formatos compatibles</h3>
                        <div class="tvst-platform-grid">
                            ${PLATFORM_DIRECTORY.map(p => {
                                const vis = getPlatformVisualMeta(p.id);
                                return `
                                    <button type="button" class="tvst-platform-card" onclick="triggerUniversalFileInput()">
                                        <span class="tvst-platform-icon ${vis.brandClass}" aria-hidden="true">${vis.svg}</span>
                                        <span class="tvst-platform-copy">
                                            <span class="tvst-platform-top">
                                                <strong class="tvst-platform-name">${esc(p.name)}</strong>
                                                <span class="tvst-platform-kicker">${esc(p.format)} · ${esc(p.importLabel)}</span>
                                            </span>
                                            <span class="tvst-platform-desc">${esc(p.details)}</span>
                                        </span>
                                        <svg class="tvst-platform-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>
                                    </button>
                                `;
                            }).join('')}
                        </div>
                    </div>
                </div>
            `;
            bindDropzoneEvents();
            return;
        }

        if (migrationState.step === 'preview') {
            const sourceName = SOURCE_LABELS[migrationState.sourceId] || 'Archivo detectado';
            const detectedVisual = getPlatformVisualMeta(migrationState.sourceId);
            if (migrationState.sourceId === 'seenit' && migrationState.seenitPayload) {
                const d = migrationState.seenitPayload;
                const mCount = Array.isArray(d.movies) ? d.movies.length : 0;
                const sCount = Array.isArray(d.shows) ? d.shows.length : 0;
                const lCount = Array.isArray(d.lists) ? d.lists.length : 0;
                body.innerHTML = `
                    <div class="tvst-import-step">
                        <div class="tvst-import-detected has-icon">
                            <span class="tvst-platform-icon ${detectedVisual.brandClass}" aria-hidden="true">${detectedVisual.svg}</span>
                            <div class="tvst-import-detected-copy">
                                <span class="tvst-import-kicker">Origen detectado</span>
                                <strong class="tvst-import-source">${esc(sourceName)}</strong>
                                <p class="tvst-import-meta-line">${esc(migrationState.fileName)} · ${mCount} películas · ${sCount} series · ${lCount} listas</p>
                            </div>
                        </div>

                        <div class="tvst-import-mode-group">
                            <span class="tvst-import-subhead">¿Cómo quieres aplicarlo?</span>
                            <div class="tvst-import-mode-options">
                                <button type="button" class="tvst-import-mode-btn${migrationState.seenitMode === 'merge' ? ' is-active' : ''}" onclick="setUniversalSeenItMode('merge')">
                                    <strong>Fusionar sin borrar mis datos actuales</strong>
                                    <span>Mantiene tu biblioteca y añade o combina lo que falte.</span>
                                </button>
                                <button type="button" class="tvst-import-mode-btn${migrationState.seenitMode === 'replace' ? ' is-active' : ''}" onclick="setUniversalSeenItMode('replace')">
                                    <strong>Restaurar copia completa</strong>
                                    <span>Reemplaza películas, series, listas y ajustes con este archivo.</span>
                                </button>
                            </div>
                        </div>

                        <div class="tvst-import-footer-actions">
                            <button type="button" class="tvst-settings-btn" onclick="resetUniversalImportWizard()">Elegir otro archivo</button>
                            <button type="button" class="tvst-settings-btn is-primary" onclick="startUniversalImport()">Aplicar copia</button>
                        </div>
                    </div>
                `;
                return;
            }

            const needsMapper = migrationState.sourceId === 'custom_csv' || migrationState.sourceId === 'custom_json' || migrationState.sourceId === 'trakt_csv';
            const totalRecords = migrationState.records.length;
            const movieRecords = migrationState.records.filter(r => r.tipo === 'movie').length;
            const tvRecords = migrationState.records.filter(r => r.tipo === 'tv').length;
            const epRecords = migrationState.records.reduce((acc, r) => acc + (r.episodes?.length || 0), 0);
            const previewItems = migrationState.records.slice(0, 4);

            const colOptions = (selected) => {
                const opts = ['<option value="">No usar</option>'];
                for (const h of migrationState.rawHeaders) {
                    opts.push(`<option value="${esc(h)}"${selected === h ? ' selected' : ''}>${esc(h)}</option>`);
                }
                return opts.join('');
            };

            body.innerHTML = `
                <div class="tvst-import-step">
                    <div class="tvst-import-detected has-icon">
                        <span class="tvst-platform-icon ${detectedVisual.brandClass}" aria-hidden="true">${detectedVisual.svg}</span>
                        <div class="tvst-import-detected-copy">
                            <span class="tvst-import-kicker">Origen detectado</span>
                            <strong class="tvst-import-source">${esc(sourceName)}</strong>
                            <p class="tvst-import-meta-line">${esc(migrationState.fileName)} · ${totalRecords} títulos únicos (${movieRecords} pelis · ${tvRecords} series${epRecords ? ` · ${epRecords} episodios` : ''})</p>
                        </div>
                    </div>

                    ${needsMapper ? `
                        <div class="tvst-import-mapper">
                            <h3 class="tvst-import-subhead">Asignación de columnas</h3>
                            <div class="tvst-import-mapper-grid">
                                <label class="tvst-mapper-field">
                                    <span>Título</span>
                                    <select class="tvst-setting-select" onchange="onUniversalMappingChange('title', this.value)">${colOptions(migrationState.mapping.title)}</select>
                                </label>
                                <label class="tvst-mapper-field">
                                    <span>Año</span>
                                    <select class="tvst-setting-select" onchange="onUniversalMappingChange('year', this.value)">${colOptions(migrationState.mapping.year)}</select>
                                </label>
                                <label class="tvst-mapper-field">
                                    <span>Tipo de contenido</span>
                                    <select class="tvst-setting-select" onchange="onUniversalMappingChange('typeMode', this.value)">
                                        <option value="auto"${migrationState.mapping.typeMode === 'auto' ? ' selected' : ''}>Detectar automáticamente</option>
                                        <option value="column"${migrationState.mapping.typeMode === 'column' ? ' selected' : ''}>Usar columna del archivo</option>
                                        <option value="movie"${migrationState.mapping.typeMode === 'movie' ? ' selected' : ''}>Todo son Películas</option>
                                        <option value="tv"${migrationState.mapping.typeMode === 'tv' ? ' selected' : ''}>Todo son Series</option>
                                    </select>
                                </label>
                                ${migrationState.mapping.typeMode === 'column' ? `
                                    <label class="tvst-mapper-field">
                                        <span>Columna de Tipo</span>
                                        <select class="tvst-setting-select" onchange="onUniversalMappingChange('typeCol', this.value)">${colOptions(migrationState.mapping.typeCol)}</select>
                                    </label>
                                ` : ''}
                                <label class="tvst-mapper-field">
                                    <span>ID externo (TMDB / IMDb / TVDB)</span>
                                    <select class="tvst-setting-select" onchange="onUniversalMappingChange('externalId', this.value)">${colOptions(migrationState.mapping.externalId)}</select>
                                </label>
                                <label class="tvst-mapper-field">
                                    <span>Estado inicial</span>
                                    <select class="tvst-setting-select" onchange="onUniversalMappingChange('statusMode', this.value)">
                                        <option value="completed"${migrationState.mapping.statusMode === 'completed' ? ' selected' : ''}>Marcar como Vista</option>
                                        <option value="pending"${migrationState.mapping.statusMode === 'pending' ? ' selected' : ''}>Marcar como Pendiente</option>
                                        <option value="column"${migrationState.mapping.statusMode === 'column' ? ' selected' : ''}>Usar columna del archivo</option>
                                    </select>
                                </label>
                                ${migrationState.mapping.statusMode === 'column' ? `
                                    <label class="tvst-mapper-field">
                                        <span>Columna de Estado</span>
                                        <select class="tvst-setting-select" onchange="onUniversalMappingChange('statusCol', this.value)">${colOptions(migrationState.mapping.statusCol)}</select>
                                    </label>
                                ` : ''}
                                <label class="tvst-mapper-field">
                                    <span>Puntuación</span>
                                    <select class="tvst-setting-select" onchange="onUniversalMappingChange('rating', this.value)">${colOptions(migrationState.mapping.rating)}</select>
                                </label>
                                ${migrationState.mapping.rating ? `
                                    <label class="tvst-mapper-field">
                                        <span>Escala de nota</span>
                                        <select class="tvst-setting-select" onchange="onUniversalMappingChange('ratingScale', this.value)">
                                            <option value="10"${migrationState.mapping.ratingScale === '10' ? ' selected' : ''}>Sobre 10 (1–10)</option>
                                            <option value="5"${migrationState.mapping.ratingScale === '5' ? ' selected' : ''}>Estrellas (0.5–5)</option>
                                        </select>
                                    </label>
                                ` : ''}
                                <label class="tvst-mapper-field">
                                    <span>Crítica / Reseña</span>
                                    <select class="tvst-setting-select" onchange="onUniversalMappingChange('review', this.value)">${colOptions(migrationState.mapping.review)}</select>
                                </label>
                                <label class="tvst-mapper-field">
                                    <span>Temporada (opcional)</span>
                                    <select class="tvst-setting-select" onchange="onUniversalMappingChange('season', this.value)">${colOptions(migrationState.mapping.season)}</select>
                                </label>
                                <label class="tvst-mapper-field">
                                    <span>Episodio (opcional)</span>
                                    <select class="tvst-setting-select" onchange="onUniversalMappingChange('episode', this.value)">${colOptions(migrationState.mapping.episode)}</select>
                                </label>
                            </div>
                        </div>
                    ` : ''}

                    <div class="tvst-import-mode-group">
                        <span class="tvst-import-subhead">Gestión de duplicados</span>
                        <div class="tvst-import-mode-options">
                            <button type="button" class="tvst-import-mode-btn${migrationState.duplicateMode === 'merge' ? ' is-active' : ''}" onclick="setUniversalDuplicateMode('merge')">
                                <strong>Fusionar sin borrar mis datos actuales</strong>
                                <span>Conserva tus notas, críticas y capítulos ya vistos; completa vacíos y añade episodios nuevos.</span>
                            </button>
                            <button type="button" class="tvst-import-mode-btn${migrationState.duplicateMode === 'skip_existing' ? ' is-active' : ''}" onclick="setUniversalDuplicateMode('skip_existing')">
                                <strong>Solo añadir títulos nuevos</strong>
                                <span>Omite por completo películas o series que ya tengas guardadas.</span>
                            </button>
                        </div>
                    </div>

                    ${previewItems.length ? `
                        <div class="tvst-import-preview-box">
                            <h3 class="tvst-import-subhead">Vista previa</h3>
                            <ul class="tvst-import-preview-list">
                                ${previewItems.map(r => {
                                    const meta = [
                                        r.tipo === 'movie' ? 'Película' : (r.tipo === 'tv' ? 'Serie' : 'Auto'),
                                        r.year || null,
                                        r.imdbId || (r.tvdbId ? `TVDB ${r.tvdbId}` : (r.tmdbId ? `TMDB ${r.tmdbId}` : null)),
                                        r.rating10 > 0 ? `Nota ${r.rating10}/10` : null,
                                        r.episodes?.length ? `${r.episodes.length} eps` : null,
                                    ].filter(Boolean).join(' · ');
                                    return `
                                        <li class="tvst-import-preview-row">
                                            <strong>${esc(r.title || r.imdbId || `TVDB ${r.tvdbId}` || `TMDB ${r.tmdbId}`)}</strong>
                                            <span>${esc(meta)}</span>
                                        </li>
                                    `;
                                }).join('')}
                            </ul>
                        </div>
                    ` : ''}

                    ${migrationState.issues.length ? `
                        <p class="tvst-import-prewarn">${migrationState.issues.length} fila(s) del archivo tienen formato incompleto o tipo incompatible y se detallarán en el informe final.</p>
                    ` : ''}

                    <div class="tvst-import-footer-actions">
                        <button type="button" class="tvst-settings-btn" onclick="resetUniversalImportWizard()">Elegir otro archivo</button>
                        <button type="button" class="tvst-settings-btn is-primary" onclick="startUniversalImport()">Importar ${totalRecords} título(s)</button>
                    </div>
                </div>
            `;
            return;
        }

        if (migrationState.step === 'running') {
            const p = migrationState.progress;
            const pct = p.total > 0 ? Math.min(100, Math.round((p.processed / p.total) * 100)) : 0;
            body.innerHTML = `
                <div class="tvst-import-step">
                    <div class="tvst-import-progress-card">
                        <strong class="tvst-import-progress-title" id="univ-import-count-label">${p.processed} / ${p.total} procesados (${pct}%)</strong>
                        <p class="tvst-import-meta-line" id="univ-import-current-title">Iniciando búsqueda en TMDB…</p>
                        <div class="tvst-gamif-xp-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}">
                            <div id="univ-import-bar-fill" class="tvst-gamif-xp-fill" style="width:${pct}%"></div>
                        </div>
                        <div class="tvst-import-kpi-grid">
                            <div class="tvst-import-kpi">
                                <span>Añadidos</span>
                                <strong id="univ-stat-added">${p.addedMovies + p.addedShows}</strong>
                            </div>
                            <div class="tvst-import-kpi">
                                <span>Fusionados</span>
                                <strong id="univ-stat-merged">${p.mergedMovies + p.mergedShows}</strong>
                            </div>
                            <div class="tvst-import-kpi">
                                <span>No importados</span>
                                <strong id="univ-stat-issues">${migrationState.issues.length}</strong>
                            </div>
                        </div>
                    </div>
                    <div class="tvst-import-footer-actions">
                        <button type="button" id="univ-import-cancel-btn" class="tvst-settings-btn is-danger" onclick="cancelUniversalImport()">Cancelar importación</button>
                    </div>
                </div>
            `;
            return;
        }

        // step === 'summary'
        const p = migrationState.progress;
        const issues = migrationState.issues;
        const hasIssues = issues.length > 0;
        const totalImported = p.addedMovies + p.mergedMovies + p.addedShows + p.mergedShows;

        body.innerHTML = `
            <div class="tvst-import-step">
                <div class="tvst-import-summary-banner${hasIssues ? ' has-warnings' : ''}">
                    <strong>${migrationState.cancelled ? 'Importación cancelada' : 'Importación completada'}</strong>
                    <span>${totalImported} títulos aplicados${p.episodesMarked ? ` · ${p.episodesMarked} episodios marcados` : ''}${p.skippedExisting ? ` · ${p.skippedExisting} ya estaban en tu lista` : ''}.</span>
                </div>

                <div class="tvst-import-kpi-grid is-four">
                    <div class="tvst-import-kpi">
                        <span>Pelis añadidas</span>
                        <strong>${p.addedMovies}</strong>
                    </div>
                    <div class="tvst-import-kpi">
                        <span>Series añadidas</span>
                        <strong>${p.addedShows}</strong>
                    </div>
                    <div class="tvst-import-kpi">
                        <span>Fusionados</span>
                        <strong>${p.mergedMovies + p.mergedShows}</strong>
                    </div>
                    <div class="tvst-import-kpi${hasIssues ? ' is-warn' : ''}">
                        <span>No importados</span>
                        <strong>${issues.length}</strong>
                    </div>
                </div>

                ${hasIssues ? `
                    <div class="tvst-import-issues-box">
                        <div class="tvst-import-issues-head">
                            <h3 class="tvst-import-subhead is-warn">No se pudieron importar (${issues.length})</h3>
                            <div class="tvst-import-issues-tools">
                                <button type="button" class="tvst-settings-btn" onclick="copyIssuesToClipboard()">Copiar lista</button>
                                <button type="button" class="tvst-settings-btn" onclick="exportIssuesCsv()">Descargar informe (.csv)</button>
                            </div>
                        </div>
                        <p class="tvst-import-meta-line">Estos títulos o episodios no se encontraron en TMDB o no eran compatibles. Puedes buscarlos manualmente en Explorar o guardar el listado.</p>
                        <ul class="tvst-import-issues-list">
                            ${issues.map(item => `
                                <li class="tvst-import-issue-row">
                                    <div class="tvst-import-issue-copy">
                                        <strong>${esc(item.title)}${item.year ? ` (${item.year})` : ''}</strong>
                                        <span>${esc(item.reason)}</span>
                                    </div>
                                    ${item.searchableTitle ? `
                                        <button type="button" class="tvst-settings-btn tvst-issue-search-btn" onclick="searchIssueInExplore('${encodeURIComponent(item.searchableTitle)}')">Buscar en Explorar</button>
                                    ` : ''}
                                </li>
                            `).join('')}
                        </ul>
                    </div>
                ` : `
                    <p class="tvst-import-all-ok">Todos los títulos y episodios del archivo se importaron sin incidencias.</p>
                `}

                <div class="tvst-import-footer-actions">
                    <button type="button" class="tvst-settings-btn" onclick="resetUniversalImportWizard()">Importar otro archivo</button>
                    <button type="button" class="tvst-settings-btn is-primary" onclick="closeUniversalImportModal()">Listo</button>
                </div>
            </div>
        `;
    }

    function bindDropzoneEvents() {
        const dz = document.getElementById('univ-import-dropzone');
        if (!dz) return;
        dz.addEventListener('dragover', (e) => {
            e.preventDefault();
            dz.classList.add('is-dragover');
        });
        dz.addEventListener('dragleave', () => {
            dz.classList.remove('is-dragover');
        });
        dz.addEventListener('drop', (e) => {
            e.preventDefault();
            dz.classList.remove('is-dragover');
            const file = e.dataTransfer?.files?.[0];
            if (file) handleUniversalFileSelected(file);
        });
    }

    function triggerUniversalFileInput() {
        const input = document.getElementById('univ-import-file');
        if (input) input.click();
    }

    function openUniversalImportModal() {
        resetMigrationState();
        const modal = document.getElementById('universal-import-modal');
        if (!modal) return;
        modal.classList.remove('hidden');
        document.body.classList.add('modal-open');
        renderUniversalImportModalBody();
    }

    function closeUniversalImportModal() {
        if (migrationState.running) {
            cancelUniversalImport();
            return;
        }
        const modal = document.getElementById('universal-import-modal');
        if (modal) modal.classList.add('hidden');
        if (
            document.getElementById('detail-modal')?.classList.contains('hidden')
            && document.getElementById('list-modal')?.classList.contains('hidden')
            && document.getElementById('collectible-modal')?.classList.contains('hidden')
            && document.getElementById('universal-export-modal')?.classList.contains('hidden')
            && document.getElementById('wrapped-modal')?.classList.contains('hidden')
        ) {
            document.body.classList.remove('modal-open');
        }
    }

    const EXPORT_TARGETS = [
        {
            id: 'seenit',
            name: 'SeenIt',
            format: 'JSON',
            kicker: 'Copia completa · Recomendada',
            featured: true,
            desc: 'Respaldo total de películas, series, episodios vistos con fechas exactas, notas 1–10, reseñas privadas, listas temáticas, selector y logros.',
            btnText: 'Descargar copia SeenIt (.json)',
        },
        {
            id: 'universal_csv',
            name: 'CSV Universal',
            format: 'CSV',
            kicker: 'Excel · Google Sheets · Simkl',
            featured: false,
            desc: 'Tabla estándar con título, tipo, año, ID de TMDB, estado, puntuación, fechas y episodios vistos.',
            btnText: 'Descargar CSV Universal (.csv)',
        },
        {
            id: 'letterboxd',
            name: 'Letterboxd',
            format: 'CSV',
            kicker: 'Plantilla de cine',
            featured: false,
            desc: 'Exporta tus películas vistas con valoración 0.5–5.0 estrellas, fecha y críticas, o tu lista de pendientes.',
            btnText: 'Exportar para Letterboxd (.csv)',
        },
        {
            id: 'trakt',
            name: 'Trakt.tv',
            format: 'JSON',
            kicker: 'Esquema estructurado Trakt',
            featured: false,
            desc: 'JSON con series y películas desglosadas por temporadas, episodios vistos con fechas, notas y enlaces TMDB.',
            btnText: 'Descargar Trakt JSON (.json)',
        },
        {
            id: 'seriesguide',
            name: 'SeriesGuide',
            format: 'JSON',
            kicker: 'Series + Películas',
            featured: false,
            desc: 'Genera los dos archivos JSON nativos de SeriesGuide listos para restaurar en la app o reimportar en SeenIt.',
            btnText: 'Exportar para SeriesGuide (.json)',
        },
    ];

    function renderUniversalExportModalBody() {
        const body = document.getElementById('universal-export-modal-body');
        if (!body) return;
        const downloadIcon = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"/><path d="M7.5 11.5L12 16l4.5-4.5"/><path d="M4 18.5v.5a2 2 0 002 2h12a2 2 0 002-2v-.5"/></svg>';
        body.innerHTML = `
            <div class="tvst-export-cards-grid">
                ${EXPORT_TARGETS.map(item => {
                    const vis = getPlatformVisualMeta(item.id);
                    return `
                        <div class="tvst-export-card${item.featured ? ' is-featured' : ''}">
                            <div class="tvst-export-card-head">
                                <div class="tvst-export-card-title-wrap">
                                    <span class="tvst-platform-icon ${vis.brandClass}" aria-hidden="true">${vis.svg}</span>
                                    <div class="tvst-export-card-titles">
                                        <span class="tvst-export-card-kicker">${esc(item.format)} · ${esc(item.kicker)}</span>
                                        <strong class="tvst-export-card-name">${esc(item.name)}</strong>
                                    </div>
                                </div>
                            </div>
                            <p class="tvst-export-card-desc">${esc(item.desc)}</p>
                            <div class="tvst-export-card-actions">
                                <button type="button" class="tvst-settings-btn ${item.featured ? 'is-primary' : 'tvst-export-btn-outline'}" onclick="triggerExportFromModal('${item.id}')">${downloadIcon}<span>${esc(item.btnText)}</span></button>
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
        `;
    }

    async function triggerExportFromModal(id) {
        try {
            if (id === 'seenit') {
                if (typeof exportData === 'function') exportData();
                closeUniversalExportModal();
            } else if (id === 'universal_csv') {
                exportUniversalCsv();
                closeUniversalExportModal();
            } else if (id === 'letterboxd') {
                closeUniversalExportModal();
                await exportLetterboxdCsv();
            } else if (id === 'trakt') {
                exportTraktJson();
                closeUniversalExportModal();
            } else if (id === 'seriesguide') {
                exportSeriesGuideJson();
                closeUniversalExportModal();
            }
        } catch (err) {
            console.error('[Migration] Error al exportar:', err);
        }
    }

    function openUniversalExportModal() {
        const modal = document.getElementById('universal-export-modal');
        if (!modal) return;
        renderUniversalExportModalBody();
        modal.classList.remove('hidden');
        document.body.classList.add('modal-open');
    }

    function closeUniversalExportModal() {
        const modal = document.getElementById('universal-export-modal');
        if (modal) modal.classList.add('hidden');
        if (
            document.getElementById('detail-modal')?.classList.contains('hidden')
            && document.getElementById('list-modal')?.classList.contains('hidden')
            && document.getElementById('collectible-modal')?.classList.contains('hidden')
            && document.getElementById('universal-import-modal')?.classList.contains('hidden')
            && document.getElementById('wrapped-modal')?.classList.contains('hidden')
        ) {
            document.body.classList.remove('modal-open');
        }
    }

    function resetUniversalImportWizard() {
        if (migrationState.running) return;
        resetMigrationState();
        renderUniversalImportModalBody();
    }

    window.SeenItMigration = {
        PLATFORM_DIRECTORY,
        EXPORT_TARGETS,
        openUniversalImportModal,
        closeUniversalImportModal,
        openUniversalExportModal,
        closeUniversalExportModal,
        triggerUniversalFileInput,
        triggerExportFromModal,
        exportUniversalCsv,
        exportLetterboxdCsv,
        exportTraktJson,
        exportSeriesGuideJson,
    };

    window.openUniversalImportModal = openUniversalImportModal;
    window.closeUniversalImportModal = closeUniversalImportModal;
    window.openUniversalExportModal = openUniversalExportModal;
    window.closeUniversalExportModal = closeUniversalExportModal;
    window.triggerUniversalFileInput = triggerUniversalFileInput;
    window.triggerExportFromModal = triggerExportFromModal;
    window.resetUniversalImportWizard = resetUniversalImportWizard;
    window.onUniversalFileInputChange = onUniversalFileInputChange;
    window.onUniversalMappingChange = onUniversalMappingChange;
    window.setUniversalDuplicateMode = setUniversalDuplicateMode;
    window.setUniversalSeenItMode = setUniversalSeenItMode;
    window.startUniversalImport = startUniversalImport;
    window.cancelUniversalImport = cancelUniversalImport;
    window.exportUniversalCsv = exportUniversalCsv;
    window.exportLetterboxdCsv = exportLetterboxdCsv;
    window.exportTraktJson = exportTraktJson;
    window.exportSeriesGuideJson = exportSeriesGuideJson;
    window.exportIssuesCsv = exportIssuesCsv;
    window.copyIssuesToClipboard = copyIssuesToClipboard;
    window.searchIssueInExplore = searchIssueInExplore;
})();
