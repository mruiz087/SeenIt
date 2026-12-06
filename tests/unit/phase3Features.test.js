import { describe, expect, it } from 'vitest';
import {
    MAX_CUSTOM_TAG_LENGTH,
    MAX_CUSTOM_TAGS_PER_ITEM,
    collectLibraryCustomTags,
    itemHasCustomTag,
    normalizeCustomTag,
    normalizeCustomTags,
    normalizeStoredMovie,
    normalizeStoredShow,
} from '../../src/core/normalizers.js';
import { mergeMovieOrShow } from '../../src/core/merge.js';
import {
    extractDetailGenres,
    formatDetailHeaderGenres,
} from '../../src/core/detail-meta.js';

describe('Phase 3: custom tags normalization, aggregation & LWW sync', () => {
    it('normalizes individual tags by trimming, stripping #, collapsing whitespace, and capping length', () => {
        expect(normalizeCustomTag('  ##Navidad   2026  ')).toBe('Navidad 2026');
        expect(normalizeCustomTag('   ')).toBe('');
        expect(normalizeCustomTag(null)).toBe('');
        const overlong = 'a'.repeat(MAX_CUSTOM_TAG_LENGTH + 15);
        expect(normalizeCustomTag(overlong)).toHaveLength(MAX_CUSTOM_TAG_LENGTH);
    });

    it('deduplicates tags case-insensitively and enforces per-item limit', () => {
        const result = normalizeCustomTags(['Navidad', 'navidad', '#NAVIDAD ', 'Con pareja', '  ', 'Con   pareja']);
        expect(result).toEqual(['Navidad', 'Con pareja']);

        const many = Array.from({ length: MAX_CUSTOM_TAGS_PER_ITEM + 10 }, (_, idx) => `Tag ${idx + 1}`);
        expect(normalizeCustomTags(many)).toHaveLength(MAX_CUSTOM_TAGS_PER_ITEM);
    });

    it('normalizes tags inside stored movies and shows', () => {
        const movie = normalizeStoredMovie({
            id_tmdb: 550,
            titulo: 'El club de la lucha',
            tags: ['Clásico', '#clásico', 'Fin de semana'],
        });
        expect(movie.tags).toEqual(['Clásico', 'Fin de semana']);

        const show = normalizeStoredShow({
            id_tmdb: 1396,
            titulo: 'Breaking Bad',
            tags: ['Top', 'top ', 'Maratón'],
        });
        expect(show.tags).toEqual(['Top', 'Maratón']);
    });

    it('collects unique tags sorted by usage frequency and checks item membership case-insensitively', () => {
        const movies = [
            { id_tmdb: 1, tags: ['Navidad', 'Familiar'] },
            { id_tmdb: 2, tags: ['navidad', 'Clásico'] },
        ];
        const shows = [
            { id_tmdb: 10, tags: ['Navidad', 'Maratón'] },
        ];
        const collected = collectLibraryCustomTags(movies, shows);
        expect(collected[0]).toEqual({ tag: 'Navidad', key: 'navidad', count: 3 });
        expect(collected.map(entry => entry.tag)).toContain('Familiar');
        expect(collected.map(entry => entry.tag)).toContain('Clásico');
        expect(collected.map(entry => entry.tag)).toContain('Maratón');

        expect(itemHasCustomTag(movies[1], 'NAVIDAD')).toBe(true);
        expect(itemHasCustomTag(movies[1], 'Maratón')).toBe(false);
    });

    it('preserves LWW tag additions and removals during Drive merge', () => {
        const older = {
            id_tmdb: 550,
            titulo: 'Fight Club',
            estado: 'pending',
            tags: ['Clásico', 'Oscura'],
            updatedAt: '2026-06-01T10:00:00.000Z',
        };
        const newerWithRemoval = {
            id_tmdb: 550,
            titulo: 'Fight Club',
            estado: 'pending',
            tags: ['Clásico'],
            updatedAt: '2026-06-02T10:00:00.000Z',
        };
        const merged = mergeMovieOrShow(older, newerWithRemoval, 'movie');
        expect(merged.tags).toEqual(['Clásico']);
    });
});

describe('Phase 3: detail modal header genres & genre_ids fallback', () => {
    it('extracts Spanish genres from genre_ids when generos/genres are missing', () => {
        const item = {
            id_tmdb: 99,
            titulo: 'Aventura Espacial',
            genre_ids: [878, 12, 18, 53],
        };
        expect(extractDetailGenres(item)).toEqual([
            'Ciencia ficción',
            'Aventura',
            'Drama',
            'Suspense',
        ]);
        expect(formatDetailHeaderGenres(item, 3)).toBe('Ciencia ficción · Aventura · Drama');
    });

    it('prefers translated generos when available and respects max count in header line', () => {
        const item = {
            generos: ['Action & Adventure', 'Sci-Fi & Fantasy', 'Drama', 'Comedy', 'Mystery'],
        };
        expect(formatDetailHeaderGenres(item, 4)).toBe(
            'Acción y Aventura · Ciencia ficción y Fantasía · Drama · Comedia',
        );
    });
});
