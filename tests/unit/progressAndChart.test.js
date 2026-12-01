import { describe, expect, it } from 'vitest';
import {
    buildEpisodeChartDataset,
    buildMonotoneCurvePath,
    formatChartVotes,
} from '../../src/core/episode-chart.js';
import { normalizeStatus } from '../../src/core/normalizers.js';
import {
    getEpisodeWatchCount,
    getShowProgressInfo,
    isEpisodeAired,
    isEpisodeConsumed,
    isEpisodeSkipped,
    isEpisodeWatched,
    needsProfileStatusReconcile,
} from '../../src/core/progress.js';

describe('Status & aired helpers', () => {
    it('normalizes Spanish and English status aliases', () => {
        expect(normalizeStatus('siguiendo')).toBe('watching');
        expect(normalizeStatus('terminada')).toBe('completed');
        expect(normalizeStatus('vista')).toBe('completed');
        expect(normalizeStatus('abandonado')).toBe('dropped');
        expect(normalizeStatus('ver en otro momento')).toBe('standby');
        expect(normalizeStatus(undefined)).toBe('pending');
    });

    it('evaluates isEpisodeAired deterministically against air_date', () => {
        const refNow = new Date('2026-05-15T14:30:00');
        expect(isEpisodeAired({ air_date: null }, refNow)).toBe(false);
        expect(isEpisodeAired({ air_date: '2026-05-15' }, refNow)).toBe(true);
        expect(isEpisodeAired({ air_date: '2026-05-14' }, refNow)).toBe(true);
        expect(isEpisodeAired({ air_date: '2026-05-16' }, refNow)).toBe(false);
    });

    it('works safely when passed directly as Array.prototype.filter callback', () => {
        const list = [
            { id: 'S01E01', air_date: '2020-01-01' },
            { id: 'S01E02', air_date: '2099-12-31' },
            { id: 'S01E03', air_date: null },
        ];
        expect(() => list.filter(isEpisodeAired)).not.toThrow();
        expect(list.filter(isEpisodeAired).map(e => e.id)).toEqual(['S01E01']);
    });
});

describe('getShowProgressInfo & needsProfileStatusReconcile', () => {
    it('assigns purple progress when completed and officially Ended', () => {
        const info = getShowProgressInfo({
            estado: 'completed',
            status: 'Ended',
            episodios_emitidos: 62,
            episodios_vistos_count: 62,
        });
        expect(info.progress).toBe(100);
        expect(info.colorClass).toBe('tvst-progress-purple');
        expect(info.label).toBe('100%');
    });

    it('uses episodios_consumidos_count including skipped episodes and green for active shows', () => {
        const info = getShowProgressInfo({
            estado: 'watching',
            status: 'Returning Series',
            episodios_emitidos: 10,
            episodios_vistos_count: 5,
            episodios_consumidos_count: 8,
        });
        expect(info.progress).toBe(80);
        expect(info.colorClass).toBe('tvst-progress-green');
    });

    it('assigns red for dropped and amber for standby', () => {
        expect(getShowProgressInfo({ estado: 'dropped', episodios_emitidos: 10, episodios_vistos_count: 2 }).colorClass)
            .toBe('tvst-progress-red');
        expect(getShowProgressInfo({ estado: 'standby', episodios_emitidos: 10, episodios_vistos_count: 4 }).colorClass)
            .toBe('tvst-progress-amber');
    });

    it('tracks per-episode repeat counts without altering unique completion progress', () => {
        const show = {
            tipo: 'tv',
            estado: 'watching',
            status: 'Ended',
            capitulos_vistos: ['S01E01', 'S01E02'],
            capitulos_saltados: ['S01E03'],
            capitulos_visionados: {
                S01E01: 3,
                S01E04: 2, // ignorado si no está en capitulos_vistos
            },
            episodios_emitidos: 4,
            episodios_vistos_count: 2,
            episodios_consumidos_count: 3,
        };

        expect(isEpisodeWatched(show, 'S01E01')).toBe(true);
        expect(getEpisodeWatchCount(show, 'S01E01')).toBe(3);
        expect(getEpisodeWatchCount(show, 'S01E02')).toBe(1);
        expect(isEpisodeSkipped(show, 'S01E03')).toBe(true);
        expect(getEpisodeWatchCount(show, 'S01E03')).toBe(0);
        expect(getEpisodeWatchCount(show, 'S01E04')).toBe(0);
        expect(isEpisodeConsumed(show, 'S01E04')).toBe(false);

        const info = getShowProgressInfo(show);
        expect(info.progress).toBe(75);
        expect(info.colorClass).toBe('tvst-progress-green');
        expect(needsProfileStatusReconcile(show)).toBe(false);
    });

    it('detects desynchronized show states requiring reconcile', () => {
        expect(needsProfileStatusReconcile({
            tipo: 'tv',
            estado: 'pending',
            capitulos_vistos: ['S01E01'],
        })).toBe(true);
        expect(needsProfileStatusReconcile({
            tipo: 'tv',
            estado: 'watching',
            episodios_emitidos: 10,
            episodios_consumidos_count: 10,
        })).toBe(true);
        expect(needsProfileStatusReconcile({
            tipo: 'tv',
            estado: 'dropped',
            capitulos_vistos: ['S01E01'],
        })).toBe(false);
    });
});

describe('buildEpisodeChartDataset & SVG math', () => {
    const sampleShow = {
        id_tmdb: 42,
        tipo: 'tv',
        capitulos_vistos: ['S01E01'],
        capitulos_saltados: ['S01E02'],
        temporadas: [
            { numero: 0, especial: true },
            { numero: 1, especial: false },
            { numero: 2, especial: false },
        ],
    };

    const seasonMap = new Map([
        ['42:0', { episodes: [{ episode_number: 1, name: 'Especial Navidad', vote_average: 7.5, vote_count: 120, air_date: '2025-12-25' }] }],
        ['42:1', {
            episodes: [
                { episode_number: 1, name: 'Piloto', vote_average: 8.6, vote_count: 1450, air_date: '2025-01-01' },
                { episode_number: 2, name: 'Relleno', vote_average: 6.2, vote_count: 800, air_date: '2025-01-08' },
            ],
        }],
        ['42:2', {
            episodes: [
                { episode_number: 1, name: 'Clímax', vote_average: 9.4, vote_count: 2500, air_date: '2025-06-01' },
            ],
        }],
    ]);

    const getSeasonDetails = (showId, seasonNum) => seasonMap.get(`${showId}:${seasonNum}`);

    it('computes best, worst, average and hides specials by default', () => {
        const dataset = buildEpisodeChartDataset(sampleShow, 'all', {
            shows: [sampleShow],
            includeSpecials: false,
            spoilerFree: false,
            getSeasonDetails,
            nowDate: new Date('2026-05-01T10:00:00'),
        });

        expect(dataset.seasonTabs.map(t => t.label)).toEqual(['Todas', 'T1', 'T2']);
        expect(dataset.points).toHaveLength(3);
        expect(dataset.bestEp?.code).toBe('S02E01');
        expect(dataset.worstEp?.code).toBe('S01E02');
        expect(dataset.avgRating).toBeCloseTo((8.6 + 6.2 + 9.4) / 3, 4);
    });

    it('masks unwatched/unskipped episodes when spoilerFree is active', () => {
        const dataset = buildEpisodeChartDataset(sampleShow, 'all', {
            shows: [sampleShow],
            includeSpecials: false,
            spoilerFree: true,
            getSeasonDetails,
            nowDate: new Date('2026-05-01T10:00:00'),
        });

        const s2e1 = dataset.points.find(p => p.code === 'S02E01');
        expect(s2e1?.masked).toBe(true);
        // S01E01 watched & S01E02 skipped stay unmasked
        expect(dataset.maskedCount).toBe(1);
        expect(dataset.visibleRated.map(p => p.code)).toEqual(['S01E01', 'S01E02']);
        expect(dataset.bestEp?.code).toBe('S01E01');
        expect(dataset.worstEp?.code).toBe('S01E02');
    });

    it('filters by single season and includes specials when enabled', () => {
        const dataset = buildEpisodeChartDataset(sampleShow, '2', {
            shows: [sampleShow],
            includeSpecials: true,
            spoilerFree: false,
            getSeasonDetails,
        });
        expect(dataset.seasonTabs.map(t => t.label)).toEqual(['Todas', 'T1', 'T2', 'Esp.']);
        expect(dataset.points).toHaveLength(1);
        expect(dataset.points[0].code).toBe('S02E01');
    });

    it('generates smooth cubic bezier curve path clamped inside SVG bounds', () => {
        const d = buildMonotoneCurvePath([
            { x: 24, y: 120 },
            { x: 58, y: 40 },
            { x: 92, y: 95 },
        ], 26, 174);
        expect(d.startsWith('M 24.0 120.0')).toBe(true);
        expect(d.includes(' C ')).toBe(true);
        expect(formatChartVotes(1450)).toBe('1.4k votos');
        expect(formatChartVotes(420)).toBe('420 votos');
    });
});
