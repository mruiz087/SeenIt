import { describe, expect, it } from 'vitest';
import {
    getGenreIdsForSpanishName,
    buildExcludedIdSet,
    buildUserTasteProfile,
    getCandidateMatchedPlatforms,
    formatRecommendationReason,
    rankCrossRecommendations,
} from '../../src/core/recommendations.js';
import {
    SHARED_LIST_FORMAT,
    toBase64Url,
    fromBase64Url,
    buildCompactSharedListPayload,
    encodeSharedListToken,
    encodeSharedListTokenSync,
    decodeSharedListToken,
    buildSharedListUrl,
    extractSharedListTokenFromInput,
    parseImportedListData,
} from '../../src/core/shared-lists.js';

describe('recommendations: taste profile & cross-platform ranking', () => {
    it('maps Spanish genre names to expected TMDB IDs for movies and shows', () => {
        expect(getGenreIdsForSpanishName('Drama', 'tv')).toEqual([18]);
        expect(getGenreIdsForSpanishName('Ciencia ficción', 'movie')).toEqual([878]);
        expect(getGenreIdsForSpanishName('Ciencia ficción y Fantasía', 'tv')).toEqual([10765]);
        expect(getGenreIdsForSpanishName('Desconocido', 'tv')).toEqual([]);
    });

    it('builds excluded ID set combining active library items and tombstones', () => {
        const excludedTv = buildExcludedIdSet(
            [{ id_tmdb: 10 }],
            [{ id_tmdb: 1396 }, { id_tmdb: 66732 }],
            { tv: [{ id: 999 }], movie: [888] },
            'tv',
        );
        expect(excludedTv.has(1396)).toBe(true);
        expect(excludedTv.has(66732)).toBe(true);
        expect(excludedTv.has(999)).toBe(true);
        expect(excludedTv.has(10)).toBe(false);
        expect(excludedTv.has(888)).toBe(false);
    });

    it('learns genre weights and seed recommendations while penalizing dropped/low-rated genres', () => {
        const shows = [
            {
                id_tmdb: 1396,
                titulo: 'Breaking Bad',
                estado: 'completed',
                favorito: true,
                puntuacion: 10,
                generos: ['Drama', 'Crimen'],
                recommendations: [
                    { id_tmdb: 60059, tipo: 'tv', titulo: 'Better Call Saul', vote_average: 8.7, generos: ['Drama', 'Crimen'] },
                ],
            },
            {
                id_tmdb: 55,
                titulo: 'Show Abandonado',
                estado: 'dropped',
                puntuacion: 2,
                generos: ['Reality'],
            },
        ];

        const profile = buildUserTasteProfile([], shows, 'tv');
        expect(profile.hasSignals).toBe(true);
        expect(profile.topGenreNames).toContain('Drama');
        expect(profile.topGenreIds).toContain(18);
        expect((profile.genreScoreMap.get('Reality') || 0)).toBeLessThan(0);
        expect(profile.seedMap.get(60059)?.sourceTitle).toBe('Breaking Bad');
    });

    it('canonicalizes provider aliases like HBO Max -> Max and matches streaming platforms', () => {
        const candidate = {
            id_tmdb: 60059,
            watch_providers: [
                { provider_name: 'HBO Max', types: ['flatrate'] },
                { provider_name: 'Apple TV', types: ['buy'] },
            ],
        };
        expect(getCandidateMatchedPlatforms(candidate, ['Max'])).toEqual(['Max']);
        expect(getCandidateMatchedPlatforms(candidate, ['Apple TV'])).toEqual([]);

        const noTypesCandidate = {
            id_tmdb: 700,
            watch_providers: [{ provider_name: 'Netflix' }],
        };
        expect(getCandidateMatchedPlatforms(noTypesCandidate, ['Netflix'])).toEqual(['Netflix']);
    });

    it('ranks candidates prioritizing user platforms, seed matches, and taste alignment', () => {
        const shows = [
            {
                id_tmdb: 1396,
                titulo: 'Breaking Bad',
                estado: 'completed',
                favorito: true,
                puntuacion: 10,
                generos: ['Drama', 'Crimen'],
                recommendations: [
                    { id_tmdb: 60059, tipo: 'tv', titulo: 'Better Call Saul', vote_average: 8.7, generos: ['Drama', 'Crimen'] },
                ],
            },
        ];
        const profile = buildUserTasteProfile([], shows, 'tv');
        const excluded = buildExcludedIdSet([], shows, { tv: [500] }, 'tv');

        const discoverPool = [
            { id_tmdb: 1396, tipo: 'tv', titulo: 'Breaking Bad', vote_average: 9.0, generos: ['Drama'] },
            { id_tmdb: 500, tipo: 'tv', titulo: 'Ya Eliminada', vote_average: 8.9, generos: ['Drama'] },
            {
                id_tmdb: 800,
                tipo: 'tv',
                titulo: 'Solo Max o Movistar',
                vote_average: 8.8,
                generos: ['Drama'],
                watch_providers: [
                    { provider_name: 'HBO Max', types: ['flatrate'] },
                    { provider_name: 'Movistar Plus+', types: ['flatrate'] },
                ],
            },
            {
                id_tmdb: 801,
                tipo: 'tv',
                titulo: 'Sin proveedores verificados',
                vote_average: 8.6,
                generos: ['Drama'],
            },
            {
                id_tmdb: 802,
                tipo: 'tv',
                titulo: 'Serie en Prime',
                vote_average: 8.4,
                generos: ['Drama'],
                watch_providers: [{ provider_name: 'Amazon Prime Video', types: ['flatrate'] }],
            },
            {
                id_tmdb: 60059,
                tipo: 'tv',
                titulo: 'Better Call Saul',
                vote_average: 8.7,
                generos: ['Drama', 'Crimen'],
                watch_providers: [{ provider_name: 'Netflix', types: ['flatrate'] }],
            },
        ];

        const rankedWithSubs = rankCrossRecommendations({
            discoverPool,
            tasteProfile: profile,
            mySubscriptions: ['Netflix', 'Prime Video'],
            excludedIds: excluded,
            mediaType: 'tv',
            limit: 10,
        });

        expect(rankedWithSubs.map(r => r.id_tmdb)).toEqual([60059, 802]);
        expect(rankedWithSubs[0]._reason).toBe('Netflix · Por «Breaking Bad»');
        expect(rankedWithSubs[1]._reason).toBe('Prime Video · Drama');

        const rankedNoSubs = rankCrossRecommendations({
            discoverPool,
            tasteProfile: profile,
            mySubscriptions: [],
            excludedIds: excluded,
            mediaType: 'tv',
            limit: 10,
        });
        expect(rankedNoSubs.map(r => r.id_tmdb)).toEqual([60059, 800, 801, 802]);
        expect(formatRecommendationReason(rankedNoSubs[1], { matchedGenres: ['Drama'] })).toBe('Drama');
    });
});

describe('shared-lists: shareable links & JSON import/export', () => {
    it('encodes and decodes base64url payloads symmetrically', () => {
        const original = new TextEncoder().encode('SeenIt Lista Compartida ¡Éxito!');
        const b64 = toBase64Url(original);
        expect(b64).not.toMatch(/[+/=]/);
        const restored = new TextDecoder().decode(fromBase64Url(b64));
        expect(restored).toBe('SeenIt Lista Compartida ¡Éxito!');
    });

    it('builds compact payloads and round-trips through shareable URLs', async () => {
        const list = {
            id: 'lst_1',
            name: 'Favoritas Sci-Fi',
            tipo: 'movie',
            coverId: 603,
            itemIds: [603, 157336, 603],
        };
        const lookup = (_tipo, id) => (id === 603 ? { titulo: 'Matrix' } : { titulo: 'Interstellar' });

        const compact = buildCompactSharedListPayload(list, lookup);
        expect(compact).toEqual({
            v: 1,
            n: 'Favoritas Sci-Fi',
            t: 'movie',
            items: [[603, 'Matrix'], [157336, 'Interstellar']],
            c: 603,
        });

        const token = await encodeSharedListToken(list, lookup);
        const url = buildSharedListUrl(token, { origin: 'https://seenit.app', pathname: '/' });
        expect(url.startsWith('https://seenit.app/#share-list=')).toBe(true);
        expect(extractSharedListTokenFromInput(url)).toBe(token);

        const parsed = await parseImportedListData(url);
        expect(parsed.format).toBe(SHARED_LIST_FORMAT);
        expect(parsed.name).toBe('Favoritas Sci-Fi');
        expect(parsed.tipo).toBe('movie');
        expect(parsed.coverId).toBe(603);
        expect(parsed.items.map(i => ({ id: i.id_tmdb, titulo: i.titulo }))).toEqual([
            { id: 603, titulo: 'Matrix' },
            { id: 157336, titulo: 'Interstellar' },
        ]);
    });

    it('parses uncompressed sync token and seenit-list-v1 JSON exports', async () => {
        const tokenSync = encodeSharedListTokenSync({
            name: 'Top Series',
            tipo: 'tv',
            itemIds: [1396, 66732],
        });
        expect(tokenSync.startsWith('u.')).toBe(true);
        const decoded = await decodeSharedListToken(tokenSync);
        expect(decoded.n).toBe('Top Series');

        const jsonExport = JSON.stringify({
            format: SHARED_LIST_FORMAT,
            list: {
                name: 'Clásicos',
                tipo: 'tv',
                coverId: 1396,
                items: [
                    { id_tmdb: 1396, tipo: 'tv', titulo: 'Breaking Bad', portada: '/bb.jpg', vote_average: 8.9 },
                    { id_tmdb: 1399, tipo: 'tv', titulo: 'Game of Thrones', vote_average: 8.4 },
                ],
            },
        });
        const parsedJson = await parseImportedListData(jsonExport);
        expect(parsedJson.name).toBe('Clásicos');
        expect(parsedJson.tipo).toBe('tv');
        expect(parsedJson.items).toHaveLength(2);
        expect(parsedJson.items[0].titulo).toBe('Breaking Bad');
    });

    it('throws clear errors on empty or invalid shared list inputs', async () => {
        await expect(parseImportedListData('')).rejects.toThrow();
        await expect(parseImportedListData('{bad json')).rejects.toThrow();
        await expect(parseImportedListData(JSON.stringify({ name: 'Sin tipo', items: [1] }))).rejects.toThrow();
        await expect(parseImportedListData(JSON.stringify({ name: 'Vacía', tipo: 'tv', items: [] }))).rejects.toThrow();
    });
});
