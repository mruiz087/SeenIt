import { describe, expect, it } from 'vitest';
import {
    mergeGamificationState,
    mergeLibraries,
    mergeMovieOrShow,
    mergePreferencesLww,
} from '../../src/core/merge.js';
import {
    VALID_COLOR_MODES,
    normalizePreferences,
    resolveColorMode,
} from '../../src/core/normalizers.js';

describe('mergeMovieOrShow (LWW conflict resolution)', () => {
    it('keeps the item with newer updatedAt without losing episode progress', () => {
        const localShow = {
            id_tmdb: 1396,
            titulo: 'Breaking Bad',
            estado: 'watching',
            capitulos_vistos: ['S01E01', 'S01E02'],
            episodios_vistos_count: 2,
            paises: ['US'],
            updatedAt: '2026-05-01T10:00:00.000Z',
        };
        const remoteShow = {
            id_tmdb: 1396,
            titulo: 'Breaking Bad',
            estado: 'completed',
            capitulos_vistos: ['S01E01', 'S01E02', 'S01E03'],
            episodios_vistos_count: 3,
            updatedAt: '2026-05-02T12:00:00.000Z',
        };

        const merged = mergeMovieOrShow(localShow, remoteShow, 'tv');
        expect(merged.estado).toBe('completed');
        expect(merged.capitulos_vistos).toEqual(['S01E01', 'S01E02', 'S01E03']);
        // Preserva metadata faltante del perdedor
        expect(merged.paises).toEqual(['US']);
    });

    it('breaks equal updatedAt ties in favor of more watched episodes', () => {
        const ts = '2026-05-01T10:00:00.000Z';
        const localShow = {
            id_tmdb: 100,
            capitulos_vistos: ['S01E01'],
            updatedAt: ts,
        };
        const remoteShow = {
            id_tmdb: 100,
            capitulos_vistos: ['S01E01', 'S01E02', 'S01E03'],
            updatedAt: ts,
        };

        const merged = mergeMovieOrShow(localShow, remoteShow, 'tv');
        expect(merged.capitulos_vistos).toHaveLength(3);
    });

    it('preserves movie saga coleccion metadata if winner does not have it', () => {
        const localMovie = {
            id_tmdb: 11,
            titulo: 'Star Wars',
            estado: 'completed',
            puntuacion: 9,
            updatedAt: '2026-05-05T10:00:00.000Z',
        };
        const remoteMovie = {
            id_tmdb: 11,
            titulo: 'Star Wars',
            estado: 'pending',
            coleccion: { id: 10, name: 'Star Wars Collection', poster: '/p.jpg' },
            updatedAt: '2026-05-01T10:00:00.000Z',
        };

        const merged = mergeMovieOrShow(localMovie, remoteMovie, 'movie');
        expect(merged.puntuacion).toBe(9);
        expect(merged.estado).toBe('completed');
        expect(merged.coleccion?.id).toBe(10);
    });

    it('preserves vote_count from loser and normalizes per-episode capitulos_visionados & movie watchHistory', () => {
        const localShow = {
            id_tmdb: 1396,
            titulo: 'Breaking Bad',
            estado: 'completed',
            capitulos_vistos: ['S01E01', 'S01E02', 'S01E03'],
            capitulos_visionados: {
                S01E01: 3,
                S01E02: 1, // por debajo de 2 se omite
                S01E99: 4, // episodio no visto se descarta
            },
            updatedAt: '2026-05-10T10:00:00.000Z',
        };
        const remoteShow = {
            id_tmdb: 1396,
            titulo: 'Breaking Bad',
            estado: 'completed',
            vote_count: 14500,
            capitulos_vistos: ['S01E01', 'S01E02', 'S01E03'],
            updatedAt: '2026-05-01T10:00:00.000Z',
        };

        const mergedShow = mergeMovieOrShow(localShow, remoteShow, 'tv');
        expect(mergedShow.vote_count).toBe(14500);
        expect(mergedShow.capitulos_visionados).toEqual({ S01E01: 3 });
        expect(mergedShow.capitulos_vistos).toHaveLength(3);

        const localMovie = {
            id_tmdb: 27205,
            titulo: 'Inception',
            estado: 'completed',
            fecha_visto: '2026-05-11T20:00:00.000Z',
            watchHistory: ['2024-01-10T20:00:00.000Z', '2026-05-11T20:00:00.000Z'],
            updatedAt: '2026-05-11T20:00:00.000Z',
        };
        const remoteMovie = {
            id_tmdb: 27205,
            titulo: 'Inception',
            vote_count: 35000,
            updatedAt: '2026-05-01T10:00:00.000Z',
        };
        const mergedMovie = mergeMovieOrShow(localMovie, remoteMovie, 'movie');
        expect(mergedMovie.vote_count).toBe(35000);
        expect(mergedMovie.watchHistory).toEqual(['2024-01-10T20:00:00.000Z', '2026-05-11T20:00:00.000Z']);
        expect(mergedMovie.rewatchCount).toBe(1);
    });
});

describe('mergeLibraries (Drive sync & data-loss prevention)', () => {
    it('merges disjoint movies, shows, lists, and selector items without dropping data', () => {
        const localLib = {
            movies: [{ id_tmdb: 1, titulo: 'Local Movie', estado: 'completed', updatedAt: '2026-05-01T08:00:00.000Z' }],
            shows: [{ id_tmdb: 10, titulo: 'Local Show', estado: 'watching', updatedAt: '2026-05-01T08:00:00.000Z' }],
            lists: [{ id: 'lst_1', name: 'Favoritas', tipo: 'movie', itemIds: [1], updatedAt: '2026-05-01T08:00:00.000Z' }],
            selectorItems: [{ id_tmdb: 1, tipo: 'movie', titulo: 'Local Movie', updatedAt: '2026-05-01T08:00:00.000Z' }],
        };
        const remoteLib = {
            movies: [{ id_tmdb: 2, titulo: 'Remote Movie', estado: 'pending', updatedAt: '2026-05-01T09:00:00.000Z' }],
            shows: [{ id_tmdb: 20, titulo: 'Remote Show', estado: 'completed', updatedAt: '2026-05-01T09:00:00.000Z' }],
            lists: [{ id: 'lst_2', name: 'Pendientes', tipo: 'tv', itemIds: [20], updatedAt: '2026-05-01T09:00:00.000Z' }],
            selectorItems: [{ id_tmdb: 20, tipo: 'tv', titulo: 'Remote Show', updatedAt: '2026-05-01T09:00:00.000Z' }],
        };

        const merged = mergeLibraries(localLib, remoteLib);
        expect(merged.movies.map(m => m.id_tmdb).sort()).toEqual([1, 2]);
        expect(merged.shows.map(s => s.id_tmdb).sort()).toEqual([10, 20]);
        expect(merged.lists).toHaveLength(2);
        expect(merged.selectorItems).toHaveLength(2);
    });

    it('prevents zombie resurrection when remote/local tombstone is newer than item updatedAt', () => {
        const localLib = {
            movies: [],
            shows: [],
            deletedIds: {
                movie: [{ id: 550, deletedAt: '2026-05-10T12:00:00.000Z' }],
                tv: [],
            },
            deletedListIds: [{ id: 'lst_old', deletedAt: '2026-05-10T12:00:00.000Z' }],
            deletedSelectorKeys: [{ key: 'movie:550', deletedAt: '2026-05-10T12:00:00.000Z' }],
        };
        const remoteLib = {
            movies: [{ id_tmdb: 550, titulo: 'Fight Club', updatedAt: '2026-05-09T12:00:00.000Z' }],
            lists: [{ id: 'lst_old', name: 'Borrada', tipo: 'movie', itemIds: [550], updatedAt: '2026-05-09T12:00:00.000Z' }],
            selectorItems: [{ id_tmdb: 550, tipo: 'movie', titulo: 'Fight Club', updatedAt: '2026-05-09T12:00:00.000Z' }],
        };

        const merged = mergeLibraries(localLib, remoteLib);
        expect(merged.movies).toHaveLength(0);
        expect(merged.lists).toHaveLength(0);
        expect(merged.selectorItems).toHaveLength(0);
    });

    it('allows re-adding a previously deleted item when updatedAt is newer than tombstone', () => {
        const localLib = {
            movies: [{ id_tmdb: 550, titulo: 'Fight Club', updatedAt: '2026-05-11T12:00:00.000Z' }],
            deletedIds: { movie: [], tv: [] },
        };
        const remoteLib = {
            movies: [],
            deletedIds: {
                movie: [{ id: 550, deletedAt: '2026-05-10T12:00:00.000Z' }],
                tv: [],
            },
        };

        const merged = mergeLibraries(localLib, remoteLib);
        expect(merged.movies).toHaveLength(1);
        expect(merged.movies[0].id_tmdb).toBe(550);
    });

    it('deduplicates lists with the same type and case-insensitive name keeping newer', () => {
        const localLib = {
            lists: [{ id: 'lst_a', name: 'Ciencia Ficción', tipo: 'movie', itemIds: [1], updatedAt: '2026-05-01T10:00:00.000Z' }],
        };
        const remoteLib = {
            lists: [{ id: 'lst_b', name: 'ciencia ficción', tipo: 'movie', itemIds: [1, 2], updatedAt: '2026-05-03T10:00:00.000Z' }],
        };

        const merged = mergeLibraries(localLib, remoteLib);
        expect(merged.lists).toHaveLength(1);
        expect(merged.lists[0].id).toBe('lst_b');
        expect(merged.lists[0].itemIds).toEqual([1, 2]);
    });
});

describe('mergePreferencesLww & mergeGamificationState', () => {
    it('picks newer preferences via LWW and normalizes defaults including colorMode', () => {
        const localPrefs = {
            spoilerFree: false,
            providerCountry: 'ES',
            colorMode: 'dark',
            updatedAt: '2026-05-01T09:00:00.000Z',
        };
        const remotePrefs = {
            spoilerFree: true,
            providerCountry: 'MX',
            episodeRatingsChartDisplay: 'expanded',
            colorMode: 'light',
            updatedAt: '2026-05-02T09:00:00.000Z',
        };

        const merged = mergePreferencesLww(localPrefs, remotePrefs);
        expect(merged.spoilerFree).toBe(true);
        expect(merged.providerCountry).toBe('MX');
        expect(merged.episodeRatingsChartDisplay).toBe('expanded');
        expect(merged.colorMode).toBe('light');
    });

    it('normalizes and resolves colorMode preference across auto, light, and dark', () => {
        expect([...VALID_COLOR_MODES]).toEqual(['auto', 'light', 'dark']);
        expect(normalizePreferences().colorMode).toBe('auto');
        expect(normalizePreferences({ colorMode: 'invalid' }).colorMode).toBe('auto');
        expect(normalizePreferences({ colorMode: 'LIGHT' }).colorMode).toBe('light');
        expect(normalizePreferences({ colorMode: 'dark' }).colorMode).toBe('dark');

        expect(resolveColorMode('light', false)).toBe('light');
        expect(resolveColorMode('dark', true)).toBe('dark');
        expect(resolveColorMode('auto', true)).toBe('light');
        expect(resolveColorMode('auto', false)).toBe('dark');
    });

    it('unions unlocked achievements keeping earliest date and max counters', () => {
        const localG = {
            unlockedAchievements: {
                first_movie: '2026-04-01T10:00:00.000Z',
                critic_1: '2026-05-01T10:00:00.000Z',
            },
            counters: { selectorSpins: 3, maxSameDayBinge: 4, completedSagas: [10] },
            lastKnownLevel: 3,
        };
        const remoteG = {
            unlockedAchievements: {
                first_movie: '2026-04-10T10:00:00.000Z',
                binge_5: '2026-05-02T10:00:00.000Z',
            },
            counters: { selectorSpins: 7, maxSameDayBinge: 2, completedSagas: [10, 20] },
            lastKnownLevel: 5,
        };

        const merged = mergeGamificationState(localG, remoteG);
        expect(merged.unlockedAchievements).toEqual({
            first_movie: '2026-04-01T10:00:00.000Z',
            critic_1: '2026-05-01T10:00:00.000Z',
            binge_5: '2026-05-02T10:00:00.000Z',
        });
        expect(merged.counters.selectorSpins).toBe(7);
        expect(merged.counters.maxSameDayBinge).toBe(4);
        expect(merged.counters.completedSagas.sort((a, b) => a - b)).toEqual([10, 20]);
        expect(merged.lastKnownLevel).toBe(5);
    });
});
