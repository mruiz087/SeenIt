export function detectCsvDelimiter(text) {
    const firstLines = String(text || '').split(/\r?\n/).slice(0, 5).join('\n');
    const countChar = (ch) => {
        let count = 0;
        let inQuotes = false;
        for (let i = 0; i < firstLines.length; i += 1) {
            const c = firstLines[i];
            if (c === '"') inQuotes = !inQuotes;
            else if (!inQuotes && c === ch) count += 1;
        }
        return count;
    };
    const commas = countChar(',');
    const semis = countChar(';');
    const tabs = countChar('\t');
    if (tabs > commas && tabs > semis) return '\t';
    if (semis > commas) return ';';
    return ',';
}

export function parseCsv(text) {
    const clean = String(text || '').replace(/^\uFEFF/, '');
    if (!clean.trim()) return { headers: [], rows: [] };

    const delimiter = detectCsvDelimiter(clean);
    const rows = [];
    let currentRow = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < clean.length; i += 1) {
        const ch = clean[i];
        if (inQuotes) {
            if (ch === '"') {
                if (clean[i + 1] === '"') {
                    field += '"';
                    i += 1;
                } else {
                    inQuotes = false;
                }
            } else {
                field += ch;
            }
        } else if (ch === '"') {
            inQuotes = true;
        } else if (ch === delimiter) {
            currentRow.push(field.trim());
            field = '';
        } else if (ch === '\r') {
            if (clean[i + 1] === '\n') i += 1;
            currentRow.push(field.trim());
            if (currentRow.some(cell => cell !== '')) rows.push(currentRow);
            currentRow = [];
            field = '';
        } else if (ch === '\n') {
            currentRow.push(field.trim());
            if (currentRow.some(cell => cell !== '')) rows.push(currentRow);
            currentRow = [];
            field = '';
        } else {
            field += ch;
        }
    }
    currentRow.push(field.trim());
    if (currentRow.some(cell => cell !== '')) rows.push(currentRow);

    if (rows.length === 0) return { headers: [], rows: [] };
    const headers = rows[0].map((h, idx) => h || `Columna ${idx + 1}`);
    const objects = rows.slice(1).map((cells) => {
        const obj = {};
        headers.forEach((h, idx) => {
            obj[h] = cells[idx] ?? '';
        });
        return obj;
    });
    return { headers, rows: objects };
}

export function normalizeHeaderKey(h) {
    return String(h || '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '');
}

export function normalizeTitleForCompare(str) {
    return String(str || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

export function parseYear(val) {
    const match = String(val ?? '').match(/\b(18\d{2}|19\d{2}|20\d{2}|21\d{2})\b/);
    return match ? Number(match[1]) : null;
}

export function parsePositiveInt(val) {
    const n = Number(String(val ?? '').trim());
    return Number.isInteger(n) && n > 0 ? n : null;
}

export function parseNonNegativeInt(val) {
    const raw = String(val ?? '').trim();
    if (!raw) return null;
    const n = Number(raw);
    return Number.isInteger(n) && n >= 0 ? n : null;
}

export function parseImdbId(val) {
    const match = String(val ?? '').trim().match(/tt\d{5,10}/i);
    return match ? match[0].toLowerCase() : null;
}

export function parseIsoDate(val) {
    const s = String(val ?? '').trim();
    if (!s) return null;
    const d = new Date(s.includes(' ') && !s.includes('T') ? s.replace(' ', 'T') : s);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function parseRating(val, scale = '10') {
    const s = String(val ?? '').replace(',', '.').trim();
    if (!s) return 0;
    const num = Number(s);
    if (!Number.isFinite(num) || num <= 0) return 0;
    if (scale === '5') {
        return Math.min(10, Math.max(1, Math.round(num * 2)));
    }
    return Math.min(10, Math.max(1, Math.round(num)));
}

export function parseBooleanFlag(val) {
    const s = String(val ?? '').trim().toLowerCase();
    return s === 'true' || s === '1' || s === 'yes' || s === 'si' || s === 'sí';
}

export function parseTypeValue(raw) {
    const s = String(raw ?? '').trim().toLowerCase();
    if (!s) return { tipo: 'unknown', unsupported: null };
    if (s === 'movie' || s === 'film' || s === 'pelicula' || s === 'película' || s === 'tvmovie' || s === 'tv special' || s === 'tvspecial' || s === 'short' || s === 'video') {
        return { tipo: 'movie', unsupported: null };
    }
    if (s === 'tv' || s === 'show' || s === 'series' || s === 'serie' || s === 'tvseries' || s === 'tvminiseries' || s === 'tv series' || s === 'tv mini series' || s === 'anime') {
        return { tipo: 'tv', unsupported: null };
    }
    if (s.includes('game') || s.includes('podcast') || s.includes('episode')) {
        return { tipo: 'unsupported', unsupported: String(raw) };
    }
    return { tipo: 'unknown', unsupported: null };
}

export function parseStatusValue(raw, fallback = 'completed') {
    const s = String(raw ?? '').trim().toLowerCase();
    if (!s) return fallback;
    if (s === 'pending' || s === 'pendiente' || s === 'watchlist' || s === 'to_watch' || s === 'plan_to_watch' || s === 'planned' || s === 'not_started') {
        return 'pending';
    }
    if (s === 'standby' || s === 'en espera' || s === 'on_hold' || s === 'paused') {
        return 'standby';
    }
    if (s === 'dropped' || s === 'abandonada' || s === 'abandoned' || s === 'cancelada') {
        return 'dropped';
    }
    if (s === 'watching' || s === 'viendo' || s === 'in_progress' || s === 'current') {
        return 'watching';
    }
    if (s === 'completed' || s === 'vista' || s === 'visto' || s === 'watched' || s === 'finished' || s === 'done') {
        return 'completed';
    }
    return fallback;
}

export function findHeader(headers, candidates) {
    const normalizedMap = new Map(headers.map(h => [normalizeHeaderKey(h), h]));
    for (const cand of candidates) {
        const key = normalizeHeaderKey(cand);
        if (normalizedMap.has(key)) return normalizedMap.get(key);
    }
    return '';
}

export function detectRatingScaleFromSamples(headers, rows, ratingCol) {
    if (!ratingCol) return '10';
    const normCol = normalizeHeaderKey(ratingCol);
    if (normCol === 'rating10' || normCol === 'your_rating' || normCol === 'puntuacion' || normCol === 'score') {
        return '10';
    }
    if (normCol === 'stars') return '5';
    const keySet = new Set(headers.map(normalizeHeaderKey));
    if (keySet.has('letterboxd_uri')) return '5';

    let maxVal = 0;
    let hasHalfStarDecimal = false;
    const limit = Math.min(rows.length, 200);
    for (let i = 0; i < limit; i += 1) {
        const raw = String(rows[i]?.[ratingCol] ?? '').replace(',', '.').trim();
        if (!raw) continue;
        const num = Number(raw);
        if (!Number.isFinite(num) || num <= 0) continue;
        if (num > maxVal) maxVal = num;
        if (num <= 5 && Math.abs((num * 2) - Math.round(num * 2)) < 0.01 && Math.abs(num - Math.round(num)) > 0.01) {
            hasHalfStarDecimal = true;
        }
    }
    if (maxVal > 5) return '10';
    if (hasHalfStarDecimal) return '5';
    return '10';
}

export function guessMappingFromHeaders(headers, rows = []) {
    const title = findHeader(headers, ['title', 'titulo', 'name', 'nombre', 'show_name', 'series_name', 'tv_show_name', 'show_title', 'series_title', 'movie_title', 'movie_name', 'original_title', 'pelicula', 'serie']);
    const typeCol = findHeader(headers, ['type', 'tipo', 'title_type', 'media_type', 'kind', 'category']);
    const year = findHeader(headers, ['year', 'ano', 'release_year', 'first_air_year', 'release_date']);
    const tmdbCol = findHeader(headers, ['tmdbid', 'tmdb_id', 'tmdb', 'id_tmdb']);
    const imdbCol = findHeader(headers, ['imdbid', 'imdb_id', 'imdb', 'const']);
    const tvdbCol = findHeader(headers, ['tvdbid', 'tvdb_id', 'tvdb', 'series_id']);
    const externalId = tmdbCol || imdbCol || tvdbCol;
    const externalIdKind = tmdbCol ? 'tmdb' : (imdbCol ? 'imdb' : (tvdbCol ? 'tvdb' : 'auto'));
    const statusCol = findHeader(headers, ['status', 'estado', 'state', 'watch_status']);
    const rating10Col = findHeader(headers, ['rating10', 'your_rating', 'puntuacion', 'score', 'user_rating', 'rating_user', 'rating']);
    const ratingCol = rating10Col || findHeader(headers, ['rating', 'stars']);
    const review = findHeader(headers, ['review', 'critica', 'notes', 'comment', 'resena']);
    const season = findHeader(headers, ['season', 'season_number', 'episode_season_number', 'temporada', 's']);
    const episode = findHeader(headers, ['episode', 'episode_number', 'episodio', 'capitulo', 'e']);
    const watchedAt = findHeader(headers, ['watcheddate', 'watched_date', 'watched_at', 'watchedat', 'fecha_visto', 'last_watched_at', 'date_rated', 'updated_at', 'updatedat', 'created_at', 'date']);

    return {
        title,
        typeMode: typeCol ? 'column' : 'auto',
        typeCol,
        year,
        externalId,
        externalIdKind,
        statusMode: statusCol ? 'column' : 'completed',
        statusCol,
        rating: ratingCol,
        ratingScale: detectRatingScaleFromSamples(headers, rows, ratingCol),
        review,
        season,
        episode,
        watchedAt,
    };
}

export function detectCsvSource(headers, fileName) {
    const keySet = new Set(headers.map(normalizeHeaderKey));
    const lowerName = String(fileName || '').toLowerCase();

    if (keySet.has('title') && keySet.has('type') && keySet.has('tmdbid') && keySet.has('status') && keySet.has('rating10')) {
        return 'universal_csv';
    }
    if (keySet.has('const') && (keySet.has('title_type') || keySet.has('your_rating') || keySet.has('title'))) {
        return 'imdb';
    }
    if (
        keySet.has('letterboxd_uri')
        || ((keySet.has('name') || keySet.has('title')) && keySet.has('year') && (keySet.has('watcheddate') || keySet.has('rating') || keySet.has('rating10') || lowerName.includes('letterboxd') || lowerName.includes('watchlist') || lowerName.includes('ratings') || lowerName.includes('watched') || lowerName.includes('diary')))
    ) {
        if (!keySet.has('type') && !keySet.has('media_type') && !keySet.has('season') && !keySet.has('tvdb_id') && !keySet.has('const')) {
            return 'letterboxd';
        }
    }
    if (
        (keySet.has('tvdb_id') || keySet.has('series_id') || lowerName.includes('tracking-prod') || lowerName.includes('followed_tv_show') || lowerName.includes('tvtime'))
        && (keySet.has('season') || keySet.has('season_number') || keySet.has('episode_season_number') || keySet.has('episode') || keySet.has('episode_number') || keySet.has('series_name') || keySet.has('tv_show_name') || keySet.has('movie_name') || keySet.has('tvdb_id'))
    ) {
        return 'tvtime_csv';
    }
    if ((keySet.has('trakt') || keySet.has('tmdb') || keySet.has('imdb') || keySet.has('imdb_id')) && (keySet.has('title') || keySet.has('name')) && (keySet.has('type') || keySet.has('media_type') || keySet.has('watched_at'))) {
        return 'trakt_csv';
    }
    return 'custom_csv';
}

export function createGroupKey(rec) {
    if (rec.tmdbId) return `${rec.tipo}:tmdb:${rec.tmdbId}`;
    if (rec.imdbId) return `${rec.tipo}:imdb:${rec.imdbId}`;
    if (rec.tvdbId) return `tv:tvdb:${rec.tvdbId}`;
    const normTitle = normalizeTitleForCompare(rec.title);
    if (normTitle) return `${rec.tipo}:title:${normTitle}:${rec.year || ''}`;
    return null;
}

export function mergeRawRecords(records) {
    const grouped = new Map();
    const invalidIssues = [];

    for (const raw of records) {
        if (raw.unsupportedType) {
            invalidIssues.push({
                title: raw.title || raw.imdbId || raw.tvdbId || 'Registro sin nombre',
                year: raw.year || null,
                tipo: 'unknown',
                reason: `Tipo no compatible (${raw.unsupportedType})`,
                searchableTitle: '',
            });
            continue;
        }

        const key = createGroupKey(raw);
        if (!key) {
            invalidIssues.push({
                title: raw.title || 'Fila vacía o sin identificador',
                year: raw.year || null,
                tipo: raw.tipo || 'unknown',
                reason: 'Falta título e identificador válido',
                searchableTitle: '',
            });
            continue;
        }

        if (!grouped.has(key)) {
            grouped.set(key, {
                tipo: raw.tipo || 'unknown',
                tmdbId: raw.tmdbId || null,
                imdbId: raw.imdbId || null,
                tvdbId: raw.tvdbId || null,
                title: raw.title || '',
                year: raw.year || null,
                status: raw.status || 'completed',
                rating10: raw.rating10 || 0,
                favorite: Boolean(raw.favorite),
                review: raw.review || '',
                watchedAt: raw.watchedAt || null,
                episodes: [],
                episodeSet: new Set(),
            });
        }

        const entry = grouped.get(key);
        if (!entry.tmdbId && raw.tmdbId) entry.tmdbId = raw.tmdbId;
        if (!entry.imdbId && raw.imdbId) entry.imdbId = raw.imdbId;
        if (!entry.tvdbId && raw.tvdbId) entry.tvdbId = raw.tvdbId;
        if (!entry.title && raw.title) entry.title = raw.title;
        if (!entry.year && raw.year) entry.year = raw.year;
        if (raw.rating10 > entry.rating10) entry.rating10 = raw.rating10;
        if (raw.favorite) entry.favorite = true;
        if (!entry.review && raw.review) entry.review = raw.review;
        if (!entry.watchedAt && raw.watchedAt) entry.watchedAt = raw.watchedAt;
        if (raw.status === 'completed' || (raw.status === 'watching' && entry.status === 'pending')) {
            entry.status = raw.status;
        }

        if (Array.isArray(raw.episodes)) {
            for (const ep of raw.episodes) {
                const epKey = `${ep.season}:${ep.episode}`;
                if (!entry.episodeSet.has(epKey)) {
                    entry.episodeSet.add(epKey);
                    entry.episodes.push(ep);
                }
            }
        }
    }

    return {
        records: [...grouped.values()].map(({ episodeSet, ...rest }) => rest),
        invalidIssues,
    };
}

export function parseEpisodeCodeList(rawList) {
    if (!rawList) return [];
    const eps = [];
    const matches = String(rawList).matchAll(/S(\d+)[\s_]*E(\d+)/gi);
    for (const m of matches) {
        const season = Number(m[1]);
        const episode = Number(m[2]);
        if (Number.isInteger(season) && season >= 0 && Number.isInteger(episode) && episode > 0) {
            eps.push({ season, episode, watchedAt: null });
        }
    }
    return eps;
}

export function buildRecordsFromCsvRows(sourceId, headers, rows, customMapping = null, options = {}) {
    const lowerName = String(options.fileName || '').toLowerCase();
    const isWatchlistFile = lowerName.includes('watchlist');
    const map = customMapping || guessMappingFromHeaders(headers, rows);

    const rawRecords = [];
    for (const row of rows) {
        if (sourceId === 'universal_csv') {
            const typeParsed = parseTypeValue(row[findHeader(headers, ['type'])]);
            const epList = parseEpisodeCodeList(row[findHeader(headers, ['watchedepisodes', 'watched_episodes'])]);
            const watchedCol = findHeader(headers, ['watchedat', 'watched_at', 'watcheddate', 'watched_date', 'fecha_visto', 'updatedat', 'updated_at']);
            rawRecords.push({
                tipo: typeParsed.tipo,
                unsupportedType: typeParsed.unsupported,
                tmdbId: parsePositiveInt(row[findHeader(headers, ['tmdbid'])]),
                imdbId: parseImdbId(row[findHeader(headers, ['imdbid'])]),
                tvdbId: null,
                title: row[findHeader(headers, ['title'])] || '',
                year: parseYear(row[findHeader(headers, ['year'])]),
                status: parseStatusValue(row[findHeader(headers, ['status'])], 'completed'),
                rating10: parseRating(row[findHeader(headers, ['rating10'])], '10'),
                favorite: parseBooleanFlag(row[findHeader(headers, ['favorite'])]),
                review: row[findHeader(headers, ['review'])] || '',
                watchedAt: watchedCol ? parseIsoDate(row[watchedCol]) : null,
                episodes: epList,
            });
            continue;
        }

        if (sourceId === 'letterboxd') {
            const titleCol = findHeader(headers, ['name', 'title']);
            const yearCol = findHeader(headers, ['year']);
            const r10Col = findHeader(headers, ['rating10']);
            const r5Col = findHeader(headers, ['rating']);
            const reviewCol = findHeader(headers, ['review']);
            const tmdbCol = findHeader(headers, ['tmdbid', 'tmdb_id']);
            const imdbCol = findHeader(headers, ['imdbid', 'imdb_id']);
            const dateCol = findHeader(headers, ['watcheddate', 'watched_date', 'date']);
            rawRecords.push({
                tipo: 'movie',
                tmdbId: tmdbCol ? parsePositiveInt(row[tmdbCol]) : null,
                imdbId: imdbCol ? parseImdbId(row[imdbCol]) : null,
                tvdbId: null,
                title: titleCol ? row[titleCol] : '',
                year: yearCol ? parseYear(row[yearCol]) : null,
                status: isWatchlistFile ? 'pending' : 'completed',
                rating10: r10Col ? parseRating(row[r10Col], '10') : (r5Col ? parseRating(row[r5Col], '5') : 0),
                favorite: false,
                review: reviewCol ? row[reviewCol] : '',
                watchedAt: dateCol ? parseIsoDate(row[dateCol]) : null,
                episodes: [],
            });
            continue;
        }

        if (sourceId === 'imdb') {
            const constCol = findHeader(headers, ['const', 'imdbid', 'imdb_id']);
            const titleCol = findHeader(headers, ['title', 'name']);
            const typeCol = findHeader(headers, ['title_type', 'type']);
            const yearCol = findHeader(headers, ['year']);
            const ratingCol = findHeader(headers, ['your_rating', 'rating']);
            const dateCol = findHeader(headers, ['date_rated', 'created', 'modified']);
            const typeParsed = typeCol ? parseTypeValue(row[typeCol]) : { tipo: 'unknown', unsupported: null };
            const rating10 = ratingCol ? parseRating(row[ratingCol], '10') : 0;
            rawRecords.push({
                tipo: typeParsed.tipo,
                unsupportedType: typeParsed.unsupported,
                tmdbId: null,
                imdbId: constCol ? parseImdbId(row[constCol]) : null,
                tvdbId: null,
                title: titleCol ? row[titleCol] : '',
                year: yearCol ? parseYear(row[yearCol]) : null,
                status: isWatchlistFile && rating10 === 0 ? 'pending' : 'completed',
                rating10,
                favorite: false,
                review: '',
                watchedAt: dateCol ? parseIsoDate(row[dateCol]) : null,
                episodes: [],
            });
            continue;
        }

        if (sourceId === 'tvtime_csv') {
            const tvdbCol = findHeader(headers, ['tvdb_id', 'series_id', 'show_id']);
            const tmdbCol = findHeader(headers, ['tmdb_id', 'tmdbid']);
            const imdbCol = findHeader(headers, ['imdb_id', 'imdbid']);
            const titleCol = findHeader(headers, ['series_name', 'tv_show_name', 'show_name', 'show_title', 'series_title', 'title', 'name', 'movie_name']);
            const seasonCol = findHeader(headers, ['season', 'season_number', 'episode_season_number']);
            const episodeCol = findHeader(headers, ['episode', 'episode_number']);
            const dateCol = findHeader(headers, ['updated_at', 'watched_at', 'created_at', 'date']);
            const ratingCol = findHeader(headers, ['rating', 'score']);
            const statusCol = findHeader(headers, ['status', 'state']);
            const typeCol = findHeader(headers, ['type', 'media_type']);

            const seasonNum = seasonCol ? parseNonNegativeInt(row[seasonCol]) : null;
            const epNum = episodeCol ? parsePositiveInt(row[episodeCol]) : null;
            const watchedAt = dateCol ? parseIsoDate(row[dateCol]) : null;
            const episodes = seasonNum != null && epNum != null
                ? [{ season: seasonNum, episode: epNum, watchedAt }]
                : [];

            let tipo = typeCol ? parseTypeValue(row[typeCol]).tipo : 'tv';
            const hasMovieTitleOnly = Boolean(findHeader(headers, ['movie_name'])) && !findHeader(headers, ['series_name', 'show_name', 'tv_show_name']);
            if ((lowerName.includes('movie') || hasMovieTitleOnly) && !episodes.length && !tvdbCol) {
                tipo = 'movie';
            }

            rawRecords.push({
                tipo: tipo === 'unknown' ? 'tv' : tipo,
                tmdbId: tmdbCol ? parsePositiveInt(row[tmdbCol]) : null,
                imdbId: imdbCol ? parseImdbId(row[imdbCol]) : null,
                tvdbId: tvdbCol ? parsePositiveInt(row[tvdbCol]) : null,
                title: titleCol ? row[titleCol] : '',
                year: null,
                status: episodes.length
                    ? 'watching'
                    : parseStatusValue(statusCol ? row[statusCol] : '', isWatchlistFile ? 'pending' : 'watching'),
                rating10: ratingCol ? parseRating(row[ratingCol], '10') : 0,
                favorite: false,
                review: '',
                watchedAt,
                episodes,
            });
            continue;
        }

        // Trakt CSV o CSV personalizado usando el mapeo del usuario
        const rawExt = map.externalId ? row[map.externalId] : '';
        let tmdbId = null;
        let imdbId = null;
        let tvdbId = null;
        if (rawExt) {
            if (map.externalIdKind === 'imdb' || /^tt\d+/i.test(String(rawExt).trim())) {
                imdbId = parseImdbId(rawExt);
            } else if (map.externalIdKind === 'tvdb') {
                tvdbId = parsePositiveInt(rawExt);
            } else {
                tmdbId = parsePositiveInt(rawExt);
            }
        }
        if (!tmdbId) {
            const extraTmdb = findHeader(headers, ['tmdbid', 'tmdb_id', 'tmdb']);
            if (extraTmdb) tmdbId = parsePositiveInt(row[extraTmdb]);
        }
        if (!imdbId) {
            const extraImdb = findHeader(headers, ['imdbid', 'imdb_id', 'imdb', 'const']);
            if (extraImdb) imdbId = parseImdbId(row[extraImdb]);
        }
        if (!tvdbId) {
            const extraTvdb = findHeader(headers, ['tvdbid', 'tvdb_id', 'tvdb']);
            if (extraTvdb) tvdbId = parsePositiveInt(row[extraTvdb]);
        }

        let tipo = 'unknown';
        let unsupportedType = null;
        if (map.typeMode === 'movie') tipo = 'movie';
        else if (map.typeMode === 'tv') tipo = 'tv';
        else if (map.typeMode === 'column' && map.typeCol) {
            const parsed = parseTypeValue(row[map.typeCol]);
            tipo = parsed.tipo;
            unsupportedType = parsed.unsupported;
        }

        const seasonNum = map.season ? parseNonNegativeInt(row[map.season]) : null;
        const epNum = map.episode ? parsePositiveInt(row[map.episode]) : null;
        if (tipo === 'unknown' && seasonNum != null && epNum != null) {
            tipo = 'tv';
        }

        const watchedAt = map.watchedAt ? parseIsoDate(row[map.watchedAt]) : null;
        const episodes = seasonNum != null && epNum != null
            ? [{ season: seasonNum, episode: epNum, watchedAt }]
            : [];

        const statusFallback = isWatchlistFile ? 'pending' : (episodes.length ? 'watching' : 'completed');
        const status = map.statusMode === 'column' && map.statusCol
            ? parseStatusValue(row[map.statusCol], statusFallback)
            : (map.statusMode === 'pending' ? 'pending' : statusFallback);

        rawRecords.push({
            tipo,
            unsupportedType,
            tmdbId,
            imdbId,
            tvdbId,
            title: map.title ? (row[map.title] || '') : '',
            year: map.year ? parseYear(row[map.year]) : null,
            status,
            rating10: map.rating ? parseRating(row[map.rating], map.ratingScale || '10') : 0,
            favorite: false,
            review: map.review ? (row[map.review] || '') : '',
            watchedAt,
            episodes,
        });
    }

    return mergeRawRecords(rawRecords);
}

export function extractTraktIds(idsObj) {
    if (!idsObj || typeof idsObj !== 'object') return { tmdbId: null, imdbId: null, tvdbId: null };
    return {
        tmdbId: parsePositiveInt(idsObj.tmdb),
        imdbId: parseImdbId(idsObj.imdb),
        tvdbId: parsePositiveInt(idsObj.tvdb),
    };
}

export function parseTraktJsonPayload(parsed, fileName = '') {
    const lowerName = String(fileName || '').toLowerCase();
    const isWatchlist = lowerName.includes('watchlist');
    const entries = [];

    const pushItem = (item, forcedType = null, fallbackStatus = null) => {
        if (!item || typeof item !== 'object') return;
        const movieNode = item.movie || (forcedType === 'movie' && item.ids ? item : null);
        const showNode = item.show || (forcedType === 'tv' && item.ids ? item : null);

        if (movieNode) {
            const ids = extractTraktIds(movieNode.ids);
            const watchedAt = parseIsoDate(item.last_watched_at || item.watched_at || item.rated_at || item.listed_at);
            const hasWatchedSignal = Number(item.plays) > 0 || Boolean(item.last_watched_at || item.watched_at);
            const isExplicitPending = (item.watchlist === true && !hasWatchedSignal)
                || (item.plays === 0 && !item.last_watched_at && !item.watched_at)
                || (isWatchlist && !hasWatchedSignal && !item.rating);
            entries.push({
                tipo: 'movie',
                ...ids,
                title: movieNode.title || '',
                year: parseYear(movieNode.year),
                status: fallbackStatus || (isExplicitPending ? 'pending' : 'completed'),
                rating10: parseRating(item.rating, '10'),
                favorite: false,
                review: '',
                watchedAt,
                episodes: [],
            });
            return;
        }

        if (showNode) {
            const ids = extractTraktIds(showNode.ids);
            const episodes = [];
            if (Array.isArray(item.seasons)) {
                for (const s of item.seasons) {
                    const sNum = parseNonNegativeInt(s?.number);
                    if (sNum == null || !Array.isArray(s?.episodes)) continue;
                    for (const ep of s.episodes) {
                        const eNum = parsePositiveInt(ep?.number);
                        if (eNum == null) continue;
                        episodes.push({
                            season: sNum,
                            episode: eNum,
                            watchedAt: parseIsoDate(ep?.last_watched_at || ep?.watched_at),
                        });
                    }
                }
            } else if (item.episode && typeof item.episode === 'object') {
                const sNum = parseNonNegativeInt(item.episode.season);
                const eNum = parsePositiveInt(item.episode.number);
                if (sNum != null && eNum != null) {
                    episodes.push({
                        season: sNum,
                        episode: eNum,
                        watchedAt: parseIsoDate(item.watched_at || item.last_watched_at || item.rated_at),
                    });
                }
            }

            const watchedAt = parseIsoDate(item.last_watched_at || item.watched_at || item.rated_at || item.listed_at);
            const isExplicitPendingShow = item.watchlist === true
                || (Array.isArray(item.seasons) && item.seasons.length === 0 && !item.last_watched_at && !item.watched_at && !(Number(item.plays) > 0));
            entries.push({
                tipo: 'tv',
                ...ids,
                title: showNode.title || '',
                year: parseYear(showNode.year),
                status: fallbackStatus || (episodes.length ? 'watching' : ((isWatchlist || isExplicitPendingShow) ? 'pending' : 'completed')),
                rating10: parseRating(item.rating, '10'),
                favorite: false,
                review: '',
                watchedAt,
                episodes,
            });
        }
    };

    if (Array.isArray(parsed)) {
        parsed.forEach(item => pushItem(item));
    } else if (parsed && typeof parsed === 'object') {
        if (Array.isArray(parsed.movies)) parsed.movies.forEach(m => pushItem(m, 'movie'));
        if (Array.isArray(parsed.shows)) parsed.shows.forEach(s => pushItem(s, 'tv'));
        if (Array.isArray(parsed.watchlist)) parsed.watchlist.forEach(w => pushItem(w, null, 'pending'));
        if (Array.isArray(parsed.history)) parsed.history.forEach(h => pushItem(h));
    }

    return mergeRawRecords(entries);
}

export function isTraktJsonShape(parsed) {
    if (Array.isArray(parsed)) {
        return parsed.some(item => item && typeof item === 'object' && (item.movie || item.show));
    }
    if (parsed && typeof parsed === 'object') {
        if (parsed.source === 'seenit' && parsed.exported_at && (Array.isArray(parsed.movies) || Array.isArray(parsed.shows))) {
            return true;
        }
        if (Array.isArray(parsed.movies) && parsed.movies.some(m => m?.ids || m?.movie)) return true;
        if (Array.isArray(parsed.shows) && parsed.shows.some(s => s?.ids || s?.show || Array.isArray(s?.seasons))) return true;
        if (Array.isArray(parsed.watchlist) && parsed.watchlist.some(w => w?.ids || w?.movie || w?.show)) return true;
        if (Array.isArray(parsed.history) && parsed.history.some(h => h?.movie || h?.show)) return true;
    }
    return false;
}

export function isSeenItBackupShape(parsed) {
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
    const hasSeenItArrays = Array.isArray(parsed.movies) || Array.isArray(parsed.shows) || Array.isArray(parsed.lists) || Array.isArray(parsed.selectorItems);
    const hasSeenItMeta = Boolean(parsed.exportDate || parsed.preferences || parsed.gamification || parsed.deletedIds);
    if (!hasSeenItArrays && !hasSeenItMeta) return false;
    if (isTraktJsonShape(parsed)) return false;
    const firstMovie = Array.isArray(parsed.movies) ? parsed.movies[0] : null;
    const firstShow = Array.isArray(parsed.shows) ? parsed.shows[0] : null;
    if (firstMovie && firstMovie.ids && !('id_tmdb' in firstMovie)) return false;
    if (firstShow && firstShow.ids && !('id_tmdb' in firstShow)) return false;
    if (firstMovie && !('id_tmdb' in firstMovie) && ('tmdb_id' in firstMovie || 'in_watchlist' in firstMovie)) return false;
    if (firstShow && !('id_tmdb' in firstShow) && ('tmdb_id' in firstShow || 'tvdb_id' in firstShow)) return false;
    return true;
}

export function isSeriesGuideShowItem(item) {
    if (!item || typeof item !== 'object') return false;
    if ('id_tmdb' in item || item.ids || item.show) return false;
    const hasId = Boolean(item.tmdb_id || item.tvdb_id);
    const hasSeasons = Array.isArray(item.seasons)
        && (item.seasons.length === 0 || item.seasons.some(s => s && typeof s === 'object' && ('season' in s || Array.isArray(s.episodes))));
    return hasId && hasSeasons;
}

export function isSeriesGuideMovieItem(item) {
    if (!item || typeof item !== 'object') return false;
    if ('id_tmdb' in item || item.ids || item.movie || Array.isArray(item.seasons)) return false;
    const hasId = Boolean(item.tmdb_id || item.imdb_id);
    const hasSgMovieKeys = 'in_watchlist' in item || 'in_collection' in item || 'released_utc_ms' in item || 'rating_user' in item || 'watched' in item;
    return hasId && hasSgMovieKeys;
}

export function isSeriesGuideJsonShape(parsed, fileName = '') {
    if (!parsed || typeof parsed !== 'object') return false;
    if (isTraktJsonShape(parsed) || isSeenItBackupShape(parsed)) return false;
    const lowerName = String(fileName || '').toLowerCase();
    const list = Array.isArray(parsed)
        ? parsed
        : (Array.isArray(parsed.shows) ? parsed.shows : (Array.isArray(parsed.movies) ? parsed.movies : []));
    if (list.some(isSeriesGuideShowItem) || list.some(isSeriesGuideMovieItem)) return true;
    if ((lowerName.includes('sg-shows') || lowerName.includes('sg-movies') || lowerName.includes('seriesguide')) && Array.isArray(list)) {
        return true;
    }
    return false;
}

export function parseMsToIso(ms) {
    const n = Number(ms);
    if (!Number.isFinite(n) || n <= 0) return null;
    const d = new Date(n);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function parseSeriesGuideJsonPayload(parsed, fileName = '') {
    const lowerName = String(fileName || '').toLowerCase();
    const entries = [];

    const pushShow = (s) => {
        if (!s || typeof s !== 'object') return;
        const episodes = [];
        if (Array.isArray(s.seasons)) {
            for (const season of s.seasons) {
                const sNum = parseNonNegativeInt(season?.season ?? season?.number);
                if (sNum == null || !Array.isArray(season?.episodes)) continue;
                for (const ep of season.episodes) {
                    const eNum = parsePositiveInt(ep?.episode ?? ep?.number);
                    if (eNum == null) continue;
                    if (ep?.skipped) continue;
                    if (ep?.watched === true || Number(ep?.plays) > 0) {
                        episodes.push({
                            season: sNum,
                            episode: eNum,
                            watchedAt: parseMsToIso(ep?.last_watched_ms) || parseIsoDate(ep?.watched_at),
                        });
                    }
                }
            }
        }

        entries.push({
            tipo: 'tv',
            tmdbId: parsePositiveInt(s.tmdb_id),
            imdbId: parseImdbId(s.imdb_id),
            tvdbId: parsePositiveInt(s.tvdb_id),
            title: s.title || s.name || '',
            year: parseYear(s.first_aired || s.year || s.release_year),
            status: episodes.length > 0 ? 'watching' : 'pending',
            rating10: parseRating(s.rating_user ?? s.rating, '10'),
            favorite: Boolean(s.favorite),
            review: '',
            watchedAt: parseMsToIso(s.last_watched_ms) || parseIsoDate(s.last_watched_at),
            episodes,
        });
    };

    const pushMovie = (m) => {
        if (!m || typeof m !== 'object') return;
        let year = parseYear(m.release_date || m.year);
        if (!year && Number(m.released_utc_ms) > 0) {
            const d = new Date(Number(m.released_utc_ms));
            if (!Number.isNaN(d.getTime())) year = d.getUTCFullYear();
        }
        const watched = m.watched === true || Number(m.plays) > 0;
        entries.push({
            tipo: 'movie',
            tmdbId: parsePositiveInt(m.tmdb_id),
            imdbId: parseImdbId(m.imdb_id),
            tvdbId: null,
            title: m.title || m.name || '',
            year,
            status: watched ? 'completed' : 'pending',
            rating10: parseRating(m.rating_user ?? m.rating, '10'),
            favorite: false,
            review: '',
            watchedAt: parseMsToIso(m.last_updated_ms) || parseIsoDate(m.watched_at),
            episodes: [],
        });
    };

    if (Array.isArray(parsed)) {
        for (const item of parsed) {
            if (isSeriesGuideShowItem(item) || (lowerName.includes('show') && !isSeriesGuideMovieItem(item))) {
                pushShow(item);
            } else {
                pushMovie(item);
            }
        }
    } else if (parsed && typeof parsed === 'object') {
        if (Array.isArray(parsed.shows)) parsed.shows.forEach(pushShow);
        if (Array.isArray(parsed.movies)) parsed.movies.forEach(pushMovie);
    }

    return mergeRawRecords(entries);
}

export function flattenJsonRows(parsed) {
    const list = Array.isArray(parsed)
        ? parsed
        : (Array.isArray(parsed?.items) ? parsed.items : (Array.isArray(parsed?.data) ? parsed.data : []));
    const headerSet = new Set();
    const rows = [];
    for (const item of list) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
        const flat = {};
        for (const [k, v] of Object.entries(item)) {
            if (v == null || typeof v === 'object') continue;
            headerSet.add(k);
            flat[k] = String(v);
        }
        if (Object.keys(flat).length) rows.push(flat);
    }
    return { headers: [...headerSet], rows };
}

export function scoreTitleMatch(queryTitle, candidateTitle, candidateOrigTitle, targetYear, candidateDate) {
    const q = normalizeTitleForCompare(queryTitle);
    const c1 = normalizeTitleForCompare(candidateTitle);
    const c2 = normalizeTitleForCompare(candidateOrigTitle);
    if (!q) return 0;

    let titleScore = 0;
    if (c1 === q || c2 === q) titleScore = 100;
    else if ((c1 && (c1.startsWith(q) || q.startsWith(c1))) || (c2 && (c2.startsWith(q) || q.startsWith(c2)))) titleScore = 76;
    else {
        const qWords = new Set(q.split(' ').filter(Boolean));
        const cWords = new Set((c1 || c2).split(' ').filter(Boolean));
        let overlap = 0;
        for (const w of qWords) if (cWords.has(w)) overlap += 1;
        const union = new Set([...qWords, ...cWords]).size || 1;
        titleScore = Math.round((overlap / union) * 70);
    }

    const cYear = parseYear(candidateDate);
    let yearBonus = 0;
    if (targetYear && cYear) {
        const diff = Math.abs(targetYear - cYear);
        if (diff === 0) yearBonus = 30;
        else if (diff === 1) yearBonus = 18;
        else if (diff <= 2) yearBonus = 4;
        else yearBonus = -45;
    }

    return titleScore + yearBonus;
}
