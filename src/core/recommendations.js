import { extractDetailGenres } from './detail-meta.js';
import {
    isStreamingProviderEntry,
    normalizeProviderName,
    normalizeStatus,
} from './normalizers.js';

const MOVIE_GENRE_NAME_TO_IDS = {
    'acción': [28],
    'aventura': [12],
    'acción y aventura': [28, 12],
    'animación': [16],
    'comedia': [35],
    'crimen': [80],
    'documental': [99],
    'drama': [18],
    'familia': [10751],
    'fantasía': [14],
    'ciencia ficción y fantasía': [878, 14],
    'historia': [36],
    'terror': [27],
    'música': [10402],
    'musical': [10402],
    'misterio': [9648],
    'romance': [10749],
    'ciencia ficción': [878],
    'película de tv': [10770],
    'suspense': [53],
    'bélica': [10752],
    'bélica y política': [10752],
    'wéstern': [37],
};

const TV_GENRE_NAME_TO_IDS = {
    'acción': [10759],
    'aventura': [10759],
    'acción y aventura': [10759],
    'animación': [16],
    'comedia': [35],
    'crimen': [80],
    'documental': [99],
    'drama': [18],
    'familia': [10751],
    'fantasía': [10765],
    'ciencia ficción': [10765],
    'ciencia ficción y fantasía': [10765],
    'infantil': [10762],
    'misterio': [9648],
    'noticias': [10763],
    'reality': [10764],
    'telenovela': [10766],
    'talk show': [10767],
    'bélica': [10768],
    'bélica y política': [10768],
    'wéstern': [37],
    'suspense': [9648, 80],
    'romance': [18, 10749],
    'historia': [99, 18],
    'terror': [9648, 10765],
};

export function getGenreIdsForSpanishName(name, mediaType = 'tv') {
    const key = String(name || '').trim().toLowerCase();
    if (!key) return [];
    const table = mediaType === 'movie' ? MOVIE_GENRE_NAME_TO_IDS : TV_GENRE_NAME_TO_IDS;
    return Array.isArray(table[key]) ? table[key] : [];
}

export function buildExcludedIdSet(movies = [], shows = [], deletedIds = null, mediaType = 'tv') {
    const excluded = new Set();
    const sourceList = mediaType === 'movie' ? movies : shows;
    for (const item of (Array.isArray(sourceList) ? sourceList : [])) {
        const id = Number(item?.id_tmdb);
        if (Number.isFinite(id) && id > 0) excluded.add(id);
    }
    const tombstones = mediaType === 'movie'
        ? (deletedIds?.movie || deletedIds?.movies)
        : (deletedIds?.tv || deletedIds?.shows);
    for (const entry of (Array.isArray(tombstones) ? tombstones : [])) {
        const id = typeof entry === 'object' && entry !== null ? Number(entry.id) : Number(entry);
        if (Number.isFinite(id) && id > 0) excluded.add(id);
    }
    return excluded;
}

export function buildUserTasteProfile(movies = [], shows = [], mediaType = 'tv') {
    const type = mediaType === 'movie' ? 'movie' : 'tv';
    const items = Array.isArray(type === 'movie' ? movies : shows)
        ? (type === 'movie' ? movies : shows)
        : [];

    const genreScoreMap = new Map();
    const seedMap = new Map();
    let likedCount = 0;

    for (const item of items) {
        if (!item) continue;
        const status = normalizeStatus(item.estado);
        const rating = Number(item.puntuacion) || 0;
        const isFav = Boolean(item.favorito);
        const genres = extractDetailGenres(item);

        if (status === 'dropped' || (rating > 0 && rating <= 4)) {
            for (const g of genres) {
                genreScoreMap.set(g, (genreScoreMap.get(g) || 0) - 1.5);
            }
            continue;
        }

        let weight = 0;
        if (isFav) weight += 4;
        if (rating >= 8) weight += (rating - 4);
        else if (rating >= 7) weight += 2.5;
        else if (rating >= 6) weight += 1;
        if (status === 'completed') weight += 1;

        if (weight <= 0) continue;
        likedCount += 1;

        for (const g of genres) {
            genreScoreMap.set(g, (genreScoreMap.get(g) || 0) + weight);
        }

        const recs = Array.isArray(item.recommendations) ? item.recommendations : [];
        for (const rec of recs) {
            const recId = Number(rec?.id_tmdb);
            const recType = rec?.tipo === 'movie' ? 'movie' : (rec?.tipo === 'tv' ? 'tv' : type);
            if (!Number.isFinite(recId) || recId <= 0 || recType !== type) continue;
            const existing = seedMap.get(recId);
            if (!existing || weight > existing.sourceWeight) {
                seedMap.set(recId, {
                    item: { ...rec, id_tmdb: recId, tipo: type },
                    sourceTitle: String(item.titulo || '').trim(),
                    sourceWeight: weight,
                });
            }
        }
    }

    const sortedGenres = [...genreScoreMap.entries()]
        .filter(([, score]) => score > 0)
        .sort((a, b) => b[1] - a[1]);

    const topGenreNames = sortedGenres.slice(0, 3).map(([name]) => name);
    const idScores = new Map();
    for (const [name, score] of sortedGenres) {
        for (const gid of getGenreIdsForSpanishName(name, type)) {
            idScores.set(gid, (idScores.get(gid) || 0) + score);
        }
    }
    const topGenreIds = [...idScores.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([gid]) => gid);

    return {
        mediaType: type,
        likedCount,
        hasSignals: topGenreNames.length > 0 || seedMap.size > 0,
        topGenreNames,
        topGenreIds,
        genreScoreMap,
        seedMap,
    };
}

export function getCandidateMatchedPlatforms(candidate, mySubscriptions = []) {
    const subs = Array.isArray(mySubscriptions) ? mySubscriptions : [];
    if (!subs.length) return [];
    const subSet = new Set(subs.map(s => normalizeProviderName(s)).filter(Boolean));
    if (!subSet.size) return [];

    const matched = [];
    const seen = new Set();
    for (const p of (Array.isArray(candidate?.watch_providers) ? candidate.watch_providers : [])) {
        if (Array.isArray(p?.types) && p.types.length > 0 && !isStreamingProviderEntry(p)) continue;
        const cleanName = normalizeProviderName(p?.provider_name);
        if (cleanName && subSet.has(cleanName) && !seen.has(cleanName)) {
            seen.add(cleanName);
            matched.push(cleanName);
        }
    }
    return matched;
}

export function formatRecommendationReason(candidate, {
    matchedPlatforms = [],
    onUserPlatform = false,
    seedTitle = '',
    matchedGenres = [],
    genres = [],
} = {}) {
    const reasonParts = [];
    if (matchedPlatforms.length) {
        reasonParts.push(matchedPlatforms[0]);
    } else if (onUserPlatform) {
        reasonParts.push('En tus plataformas');
    }
    if (seedTitle) {
        reasonParts.push(`Por «${seedTitle}»`);
    } else if (matchedGenres.length) {
        reasonParts.push(matchedGenres[0]);
    } else if (genres.length) {
        reasonParts.push(genres[0]);
    }
    return reasonParts.slice(0, 2).join(' · ') || 'Recomendado para ti';
}

export function rankCrossRecommendations({
    discoverPool = [],
    tasteProfile = null,
    mySubscriptions = [],
    excludedIds = new Set(),
    mediaType = 'tv',
    limit = 12,
    discoverCameFromUserSubs = false,
} = {}) {
    const type = mediaType === 'movie' ? 'movie' : 'tv';
    const profile = tasteProfile || { genreScoreMap: new Map(), seedMap: new Map(), topGenreNames: [] };
    const candidates = new Map();

    const mergeCandidate = (raw, extra = {}) => {
        const id = Number(raw?.id_tmdb);
        if (!Number.isFinite(id) || id <= 0) return;
        if (excludedIds && excludedIds.has(id)) return;
        const candType = raw?.tipo === 'movie' ? 'movie' : (raw?.tipo === 'tv' ? 'tv' : type);
        if (candType !== type) return;

        const prev = candidates.get(id) || {};
        candidates.set(id, {
            ...prev,
            ...raw,
            id_tmdb: id,
            tipo: type,
            generos: (Array.isArray(raw?.generos) && raw.generos.length)
                ? raw.generos
                : (prev.generos || []),
            genre_ids: (Array.isArray(raw?.genre_ids) && raw.genre_ids.length)
                ? raw.genre_ids
                : (prev.genre_ids || []),
            watch_providers: Array.isArray(raw?.watch_providers)
                ? raw.watch_providers
                : (Array.isArray(prev.watch_providers) ? prev.watch_providers : undefined),
            _fromSubsDiscover: Boolean(prev._fromSubsDiscover || extra.fromSubsDiscover),
        });
    };

    for (const item of (Array.isArray(discoverPool) ? discoverPool : [])) {
        mergeCandidate(item, { fromSubsDiscover: Boolean(discoverCameFromUserSubs || item?._fromSubsDiscover) });
    }
    if (profile.seedMap instanceof Map) {
        for (const seedEntry of profile.seedMap.values()) {
            mergeCandidate(seedEntry.item);
        }
    }

    const hasSubs = Array.isArray(mySubscriptions) && mySubscriptions.length > 0;
    const scored = [];

    for (const cand of candidates.values()) {
        const providersKnown = Array.isArray(cand.watch_providers);
        const matchedPlatforms = getCandidateMatchedPlatforms(cand, mySubscriptions);
        const onUserPlatform = hasSubs
            ? (providersKnown ? matchedPlatforms.length > 0 : Boolean(cand._fromSubsDiscover))
            : false;

        if (hasSubs && !onUserPlatform) {
            continue;
        }

        const genres = extractDetailGenres(cand);
        const positiveGenreMatches = [];
        let genreOverlapScore = 0;

        for (const g of genres) {
            const gScore = profile.genreScoreMap?.get(g) || 0;
            if (gScore > 0) {
                genreOverlapScore += gScore;
                positiveGenreMatches.push({ name: g, score: gScore });
            } else if (gScore < 0) {
                genreOverlapScore += gScore * 0.5;
            }
        }
        positiveGenreMatches.sort((a, b) => b.score - a.score);
        const matchedGenres = positiveGenreMatches.map(x => x.name);

        const seedInfo = profile.seedMap instanceof Map ? profile.seedMap.get(cand.id_tmdb) : null;
        const voteAvg = Number(cand.vote_average) || 0;

        let affinityScore = 0;
        if (hasSubs && onUserPlatform) affinityScore += 14;
        if (seedInfo) affinityScore += Math.min(12, 4 + (seedInfo.sourceWeight * 1.4));
        if (genreOverlapScore > 0) affinityScore += Math.min(12, genreOverlapScore * 1.35);
        else if (genreOverlapScore < 0) affinityScore += Math.max(-6, genreOverlapScore);
        if (voteAvg > 0) affinityScore += Math.min(4.5, Math.max(0, (voteAvg - 5.2) * 0.95));

        const reason = formatRecommendationReason(cand, {
            matchedPlatforms,
            onUserPlatform,
            seedTitle: seedInfo?.sourceTitle || '',
            matchedGenres,
            genres,
        });

        scored.push({
            ...cand,
            _affinityScore: Number(affinityScore.toFixed(2)),
            _reason: reason,
            _matchedPlatforms: matchedPlatforms,
            _matchedGenres: matchedGenres,
            _onUserPlatform: onUserPlatform,
            _seedTitle: seedInfo?.sourceTitle || '',
        });
    }

    scored.sort((a, b) => (
        b._affinityScore - a._affinityScore
        || (Number(b.vote_average) || 0) - (Number(a.vote_average) || 0)
        || String(a.titulo || '').localeCompare(String(b.titulo || ''), 'es', { sensitivity: 'base' })
    ));

    return scored.slice(0, Math.max(1, Number(limit) || 12));
}
