import { isEpisodeAired, isEpisodeConsumed } from './progress.js';

export function getChartSeasonsForShow(item, includeSpecials = false) {
    return [...(item?.temporadas || [])]
        .filter(s => includeSpecials || (!s.especial && Number(s.numero) !== 0))
        .sort((a, b) => {
            const na = Number(a.numero);
            const nb = Number(b.numero);
            if (na === 0 && nb !== 0) return 1;
            if (nb === 0 && na !== 0) return -1;
            return na - nb;
        });
}

export function buildEpisodeChartDataset(item, selectedSeason = 'all', options = {}) {
    const showId = Number(item.id_tmdb);
    const shows = Array.isArray(options.shows) ? options.shows : [];
    const liveShow = shows.find(s => Number(s.id_tmdb) === showId) || item;
    const includeSpecials = Boolean(options.includeSpecials);
    const spoilerFree = Boolean(options.spoilerFree);
    const getSeasonDetails = typeof options.getSeasonDetails === 'function' ? options.getSeasonDetails : () => null;
    const nowDate = options.nowDate instanceof Date ? options.nowDate : undefined;

    const seasons = getChartSeasonsForShow(item, includeSpecials);

    const seasonTabs = [
        { key: 'all', label: 'Todas' },
        ...seasons.map(s => ({
            key: String(s.numero),
            label: Number(s.numero) === 0 ? 'Esp.' : `T${Number(s.numero)}`,
            seasonNumber: Number(s.numero),
        })),
    ];

    const filteredSeasons = selectedSeason === 'all'
        ? seasons
        : seasons.filter(s => Number(s.numero) === Number(selectedSeason));

    const points = [];
    for (const season of filteredSeasons) {
        const sNum = Number(season.numero);
        const cached = getSeasonDetails(showId, sNum);
        const eps = [...(cached?.episodes || [])].sort((a, b) => Number(a.episode_number) - Number(b.episode_number));
        for (const ep of eps) {
            const epNum = Number(ep.episode_number);
            if (!Number.isFinite(epNum) || epNum <= 0) continue;
            const id = `S${String(sNum).padStart(2, '0')}E${String(epNum).padStart(2, '0')}`;
            const rawVote = Number(ep.vote_average);
            const rating = Number.isFinite(rawVote) && rawVote > 0 ? Math.round(rawVote * 10) / 10 : null;
            const votes = Number(ep.vote_count) || 0;
            const consumed = isEpisodeConsumed(liveShow, id);
            const masked = spoilerFree && !consumed;
            points.push({
                id,
                code: id,
                seasonNumber: sNum,
                episodeNumber: epNum,
                name: ep.name || `Episodio ${epNum}`,
                rating,
                votes,
                consumed,
                masked,
                aired: isEpisodeAired({ air_date: ep.air_date }, nowDate),
                isBest: false,
                isWorst: false,
            });
        }
    }

    const visibleRated = points.filter(p => !p.masked && p.rating !== null);
    const avgRating = visibleRated.length
        ? visibleRated.reduce((acc, p) => acc + p.rating, 0) / visibleRated.length
        : 0;

    let bestEp = null;
    let worstEp = null;
    if (visibleRated.length) {
        bestEp = visibleRated.reduce((best, p) => (p.rating > best.rating ? p : best), visibleRated[0]);
        const minEp = visibleRated.reduce((worst, p) => (p.rating < worst.rating ? p : worst), visibleRated[0]);
        if (visibleRated.length > 1 && minEp.rating < bestEp.rating) {
            worstEp = minEp;
        }
    }

    if (bestEp) bestEp.isBest = true;
    if (worstEp) worstEp.isWorst = true;

    const totalRatedCount = points.filter(p => p.rating !== null).length;
    const maskedCount = points.filter(p => p.masked).length;

    return {
        seasons,
        seasonTabs,
        points,
        visibleRated,
        avgRating,
        bestEp,
        worstEp,
        totalRatedCount,
        maskedCount,
        spoilerFree,
    };
}

export function buildMonotoneCurvePath(coords, minY, maxY) {
    if (!coords.length) return '';
    if (coords.length === 1) return `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
    const clampY = (y) => Math.max(minY, Math.min(maxY, y));
    const n = coords.length;
    const dxs = [];
    const dys = [];
    const slopes = [];
    for (let i = 0; i < n - 1; i += 1) {
        const dx = coords[i + 1].x - coords[i].x;
        const dy = coords[i + 1].y - coords[i].y;
        dxs.push(dx);
        dys.push(dy);
        slopes.push(dx !== 0 ? dy / dx : 0);
    }

    const tangents = new Array(n).fill(0);
    tangents[0] = slopes[0];
    tangents[n - 1] = slopes[n - 2];
    for (let i = 1; i < n - 1; i += 1) {
        if (slopes[i - 1] * slopes[i] <= 0) {
            tangents[i] = 0;
        } else {
            const dxPrev = dxs[i - 1];
            const dxNext = dxs[i];
            const common = dxPrev + dxNext;
            tangents[i] = (3 * common) / ((common + dxNext) / slopes[i - 1] + (common + dxPrev) / slopes[i]);
        }
    }

    let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
    for (let i = 0; i < n - 1; i += 1) {
        const p0 = coords[i];
        const p1 = coords[i + 1];
        const dx = dxs[i] / 3;
        const cp1x = p0.x + dx;
        const cp1y = clampY(p0.y + tangents[i] * dx);
        const cp2x = p1.x - dx;
        const cp2y = clampY(p1.y - tangents[i + 1] * dx);
        d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }
    return d;
}

export function formatChartVotes(votes) {
    const n = Number(votes) || 0;
    if (n <= 0) return '';
    if (n >= 1000) return `${(n / 1000).toFixed(1)}k votos`;
    return `${n} votos`;
}
