import { normalizeStatus } from './normalizers.js';

export function getOfficialStatus(show) {
    return String(show?.status || show?.tmdb_status || show?.official_status || 'Unknown')
        .trim()
        .toLowerCase();
}

export function isEpisodeSkipped(show, episodeId) {
    return Boolean(show?.capitulos_saltados?.includes(episodeId));
}

export function isEpisodeWatched(show, episodeId) {
    return Boolean(show?.capitulos_vistos?.includes(episodeId));
}

export function getEpisodeWatchCount(show, episodeId) {
    if (!show || !episodeId || !isEpisodeWatched(show, episodeId)) return 0;
    const raw = Math.floor(Number(show?.capitulos_visionados?.[episodeId]));
    return Number.isFinite(raw) && raw >= 2 ? raw : 1;
}

/** Visto o saltado: ya no pendiente. */
export function isEpisodeConsumed(show, episodeId) {
    return isEpisodeWatched(show, episodeId) || isEpisodeSkipped(show, episodeId);
}

export function isEpisodeAired(episode, nowDate = null) {
    // Sin fecha de emisión no cuenta como emitido (evita TBA en Lista pendiente)
    if (!episode?.air_date) {
        return false;
    }

    const releaseDate = new Date(`${episode.air_date}T00:00:00`);
    if (Number.isNaN(releaseDate.getTime())) return false;
    // Array.prototype.filter(isEpisodeAired) pasa el índice numérico como 2.º argumento
    const baseDate = nowDate instanceof Date && !Number.isNaN(nowDate.getTime())
        ? nowDate
        : new Date();
    const today = new Date(baseDate.getTime());
    today.setHours(0, 0, 0, 0);

    return releaseDate <= today;
}

export function getShowProgressInfo(show) {
    const airedCount = Number(show.episodios_emitidos || 0);
    const normalizedStatus = normalizeStatus(show.estado);
    const officialStatus = getOfficialStatus(show);
    const isOfficialEnded = officialStatus === 'ended' || officialStatus === 'canceled';

    const watchedCount = Number(show.episodios_vistos_count || 0);
    const consumedCount = Number(show.episodios_consumidos_count);
    const progressBase = Number.isFinite(consumedCount) && consumedCount >= 0 && show.episodios_consumidos_count != null
        ? consumedCount
        : watchedCount;
    const progress = airedCount > 0 ? Math.min(100, Math.round((progressBase / airedCount) * 100)) : 0;

    let colorClass = 'tvst-progress-gray';
    if (normalizedStatus === 'dropped') {
        colorClass = 'tvst-progress-red';
    } else if (normalizedStatus === 'standby') {
        colorClass = 'tvst-progress-amber';
    } else if (normalizedStatus === 'completed' && isOfficialEnded) {
        colorClass = 'tvst-progress-purple';
    } else if (normalizedStatus === 'watching' || normalizedStatus === 'completed') {
        colorClass = 'tvst-progress-green';
    } else if (normalizedStatus === 'pending') {
        colorClass = 'tvst-progress-gray';
    }

    return {
        progress,
        colorClass,
        label: `${progress}%`,
        airedCount,
        watchedCount,
    };
}

/** Series con % coherente pero estado desfasado (p. ej. 100% y badge Pendiente). */
export function needsProfileStatusReconcile(show) {
    if (!show || show.tipo === 'movie') return false;
    const st = normalizeStatus(show.estado);
    if (st === 'dropped' || st === 'standby') return false;

    const watchedLen = Array.isArray(show.capitulos_vistos) ? show.capitulos_vistos.length : 0;
    const skippedLen = Array.isArray(show.capitulos_saltados) ? show.capitulos_saltados.length : 0;
    if (st === 'pending' && (watchedLen > 0 || skippedLen > 0)) return true;

    const aired = Number(show.episodios_emitidos || 0);
    const consumed = show.episodios_consumidos_count != null
        ? Number(show.episodios_consumidos_count)
        : Number(show.episodios_vistos_count || 0);
    if (aired > 0 && consumed >= aired && st !== 'completed') return true;

    return false;
}
