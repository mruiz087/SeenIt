import {
    getSelectorItemKey,
    normalizeDeletedIds,
    normalizeDeletedListIds,
    normalizeDeletedSelectorKeys,
    normalizeGamificationState,
    normalizePreferences,
    normalizeStoredList,
    normalizeStoredMovie,
    normalizeStoredSelectorItem,
    normalizeStoredShow,
} from './normalizers.js';

export function libraryItemCount(lib) {
    return (lib?.movies?.length || 0)
        + (lib?.shows?.length || 0)
        + (lib?.lists?.length || 0)
        + (lib?.selectorItems?.length || 0);
}

export function parseModifiedMs(value) {
    if (!value) return 0;
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : 0;
}

export function itemUpdatedMs(item) {
    return parseModifiedMs(item?.updatedAt || item?.lastModified);
}

export function pickNewerByUpdatedAt(a, b) {
    const aMs = itemUpdatedMs(a);
    const bMs = itemUpdatedMs(b);
    if (bMs > aMs) return b;
    if (aMs > bMs) return a;
    const aWatched = Array.isArray(a?.capitulos_vistos) ? a.capitulos_vistos.length : 0;
    const bWatched = Array.isArray(b?.capitulos_vistos) ? b.capitulos_vistos.length : 0;
    if (bWatched > aWatched) return b;
    return a;
}

/**
 * LWW por updatedAt: gana el ítem más reciente (sin unión ciega de episodios/favoritos).
 */
export function mergeMovieOrShow(localItem, remoteItem, kind) {
    const a = kind === 'movie' ? normalizeStoredMovie(localItem) : normalizeStoredShow(localItem);
    const b = kind === 'movie' ? normalizeStoredMovie(remoteItem) : normalizeStoredShow(remoteItem);
    const winner = pickNewerByUpdatedAt(a, b);
    const loser = winner === a ? b : a;
    const merged = { ...winner };
    if (kind === 'movie') {
        if (!(merged.coleccion && Number(merged.coleccion.id) > 0) && loser.coleccion && Number(loser.coleccion.id) > 0) {
            merged.coleccion = loser.coleccion;
        }
    }
    if ((!Array.isArray(merged.paises) || !merged.paises.length) && Array.isArray(loser.paises) && loser.paises.length) {
        merged.paises = loser.paises;
    }
    if (!merged.vote_count && loser.vote_count) {
        merged.vote_count = loser.vote_count;
    }
    return kind === 'movie' ? normalizeStoredMovie(merged) : normalizeStoredShow(merged);
}

export function mergeTombstoneLists(aList, bList) {
    const map = new Map();
    for (const entry of [...(aList || []), ...(bList || [])]) {
        if (!entry || entry.id == null) continue;
        const key = String(entry.id);
        const prev = map.get(key);
        if (!prev || parseModifiedMs(entry.deletedAt) >= parseModifiedMs(prev.deletedAt)) {
            map.set(key, { ...entry });
        }
    }
    return [...map.values()];
}

export function mergeDeletedIds(localDel, remoteDel) {
    const local = normalizeDeletedIds(localDel);
    const remote = normalizeDeletedIds(remoteDel);
    return {
        movie: mergeTombstoneLists(local.movie, remote.movie).map(e => ({ id: Number(e.id), deletedAt: e.deletedAt })),
        tv: mergeTombstoneLists(local.tv, remote.tv).map(e => ({ id: Number(e.id), deletedAt: e.deletedAt })),
    };
}

export function isItemTombstoned(id, tombstones, itemUpdatedAt) {
    const idNum = Number(id);
    const entry = (tombstones || []).find(e => Number(e.id) === idNum);
    if (!entry) return false;
    return parseModifiedMs(entry.deletedAt) >= itemUpdatedMs({ updatedAt: itemUpdatedAt });
}

export function isListTombstoned(id, tombstones, listUpdatedAt) {
    const idStr = String(id);
    const entry = (tombstones || []).find(e => String(e.id) === idStr);
    if (!entry) return false;
    return parseModifiedMs(entry.deletedAt) >= itemUpdatedMs({ updatedAt: listUpdatedAt });
}

export function isSelectorTombstoned(key, tombstones, itemUpdatedAt) {
    const entry = (tombstones || []).find(e => String(e.key) === String(key));
    if (!entry) return false;
    return parseModifiedMs(entry.deletedAt) >= itemUpdatedMs({ updatedAt: itemUpdatedAt });
}

export function mergePreferencesLww(localPrefsRaw, remotePrefsRaw) {
    const localPrefs = normalizePreferences(localPrefsRaw);
    const remotePrefs = normalizePreferences(remotePrefsRaw);
    const localMs = parseModifiedMs(localPrefs.updatedAt);
    const remoteMs = parseModifiedMs(remotePrefs.updatedAt);
    if (remoteMs > localMs) return remotePrefs;
    if (localMs > remoteMs) return localPrefs;
    if (remotePrefs.updatedAt && !localPrefs.updatedAt) return remotePrefs;
    return localPrefs;
}

export function mergeGamificationState(localRaw, remoteRaw) {
    const a = normalizeGamificationState(localRaw);
    const b = normalizeGamificationState(remoteRaw);
    const unlockedAchievements = { ...b.unlockedAchievements };
    for (const [id, ts] of Object.entries(a.unlockedAchievements)) {
        if (!unlockedAchievements[id] || parseModifiedMs(ts) < parseModifiedMs(unlockedAchievements[id])) {
            unlockedAchievements[id] = ts;
        }
    }
    const selectorWins = [...new Set([...b.counters.selectorWins, ...a.counters.selectorWins])].slice(0, 250);
    const selectorCompletedKeys = [...new Set([...b.counters.selectorCompletedKeys, ...a.counters.selectorCompletedKeys])].slice(0, 250);
    const completedSagas = [...new Set([...b.counters.completedSagas, ...a.counters.completedSagas])].slice(0, 250);
    let ratingExtremes = a.counters.ratingExtremes;
    if (b.counters.ratingExtremes.date && a.counters.ratingExtremes.date === b.counters.ratingExtremes.date) {
        ratingExtremes = {
            date: a.counters.ratingExtremes.date,
            hasLow: a.counters.ratingExtremes.hasLow || b.counters.ratingExtremes.hasLow,
            hasHigh: a.counters.ratingExtremes.hasHigh || b.counters.ratingExtremes.hasHigh,
        };
    } else if (b.counters.ratingExtremes.date > a.counters.ratingExtremes.date) {
        ratingExtremes = { ...b.counters.ratingExtremes };
    }
    const updatedAt = parseModifiedMs(b.updatedAt) > parseModifiedMs(a.updatedAt) ? b.updatedAt : a.updatedAt;
    return normalizeGamificationState({
        unlockedAchievements,
        counters: {
            selectorSpins: Math.max(a.counters.selectorSpins, b.counters.selectorSpins),
            selectorWins,
            selectorCompletedKeys,
            nightOwlCount: Math.max(a.counters.nightOwlCount, b.counters.nightOwlCount),
            midnightSnackCount: Math.max(a.counters.midnightSnackCount, b.counters.midnightSnackCount),
            earlyBirdCount: Math.max(a.counters.earlyBirdCount, b.counters.earlyBirdCount),
            maxSameDayBinge: Math.max(a.counters.maxSameDayBinge, b.counters.maxSameDayBinge),
            ratingExtremes,
            twoExtremesAchieved: a.counters.twoExtremesAchieved || b.counters.twoExtremesAchieved,
            completedSagas,
            ticketsSeeded: a.counters.ticketsSeeded || b.counters.ticketsSeeded,
        },
        lastKnownLevel: Math.max(a.lastKnownLevel, b.lastKnownLevel),
        updatedAt,
    });
}

export function mergeLibraries(localLib, remoteLib) {
    const deletedIds = mergeDeletedIds(localLib?.deletedIds, remoteLib?.deletedIds);
    const deletedListIds = mergeTombstoneLists(
        normalizeDeletedListIds(localLib?.deletedListIds),
        normalizeDeletedListIds(remoteLib?.deletedListIds),
    );
    const deletedSelectorKeys = (() => {
        const map = new Map();
        for (const entry of [
            ...normalizeDeletedSelectorKeys(localLib?.deletedSelectorKeys),
            ...normalizeDeletedSelectorKeys(remoteLib?.deletedSelectorKeys),
        ]) {
            if (!entry?.key) continue;
            const prev = map.get(entry.key);
            if (!prev || parseModifiedMs(entry.deletedAt) >= parseModifiedMs(prev.deletedAt)) {
                map.set(entry.key, { ...entry });
            }
        }
        return [...map.values()];
    })();

    const movieMap = new Map();
    for (const m of remoteLib?.movies || []) movieMap.set(Number(m.id_tmdb), normalizeStoredMovie(m));
    for (const m of localLib?.movies || []) {
        const id = Number(m.id_tmdb);
        movieMap.set(id, movieMap.has(id) ? mergeMovieOrShow(m, movieMap.get(id), 'movie') : normalizeStoredMovie(m));
    }
    const movies = [...movieMap.values()].filter(m => !isItemTombstoned(m.id_tmdb, deletedIds.movie, m.updatedAt));

    const showMap = new Map();
    for (const s of remoteLib?.shows || []) showMap.set(Number(s.id_tmdb), normalizeStoredShow(s));
    for (const s of localLib?.shows || []) {
        const id = Number(s.id_tmdb);
        showMap.set(id, showMap.has(id) ? mergeMovieOrShow(s, showMap.get(id), 'tv') : normalizeStoredShow(s));
    }
    const shows = [...showMap.values()].filter(s => !isItemTombstoned(s.id_tmdb, deletedIds.tv, s.updatedAt));

    const byId = new Map();
    const byNameKey = new Map();
    const listKey = (l) => `${l.tipo}::${String(l.name || '').toLowerCase()}`;

    const considerList = (raw) => {
        const normalized = normalizeStoredList(raw);
        if (isListTombstoned(normalized.id, deletedListIds, normalized.updatedAt)) return;

        if (byId.has(normalized.id)) {
            const prev = byId.get(normalized.id);
            const winner = itemUpdatedMs(normalized) >= itemUpdatedMs(prev) ? normalized : prev;
            byId.set(normalized.id, winner);
            return;
        }

        const key = listKey(normalized);
        if (byNameKey.has(key)) {
            const prevId = byNameKey.get(key);
            const prev = byId.get(prevId);
            if (prev) {
                const winner = itemUpdatedMs(normalized) >= itemUpdatedMs(prev) ? normalized : prev;
                byId.delete(prevId);
                byId.set(winner.id, winner);
                byNameKey.set(key, winner.id);
                return;
            }
        }

        byId.set(normalized.id, normalized);
        byNameKey.set(key, normalized.id);
    };

    for (const l of [...(remoteLib?.lists || []), ...(localLib?.lists || [])]) {
        considerList(l);
    }

    const selectorMap = new Map();
    for (const raw of [...(remoteLib?.selectorItems || []), ...(localLib?.selectorItems || [])]) {
        const norm = normalizeStoredSelectorItem(raw);
        if (!norm) continue;
        const key = getSelectorItemKey(norm.tipo, norm.id_tmdb);
        if (isSelectorTombstoned(key, deletedSelectorKeys, norm.updatedAt)) continue;
        const prev = selectorMap.get(key);
        if (!prev || itemUpdatedMs(norm) >= itemUpdatedMs(prev)) {
            selectorMap.set(key, norm);
        }
    }

    return {
        movies,
        shows,
        lists: [...byId.values()],
        selectorItems: [...selectorMap.values()],
        deletedIds,
        deletedListIds,
        deletedSelectorKeys,
        preferences: mergePreferencesLww(localLib?.preferences, remoteLib?.preferences),
        gamification: mergeGamificationState(localLib?.gamification, remoteLib?.gamification),
    };
}
