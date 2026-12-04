import { describe, expect, it } from 'vitest';
import {
    extractDetailGenres,
    formatDetailReleaseDate,
    parseDetailReleaseDate,
    renderDetailGenreTagsMarkup,
    renderDetailReleaseDateMarkup,
    translateGenreToSpanish,
} from '../../src/core/detail-meta.js';

describe('detail-meta: translateGenreToSpanish & extractDetailGenres', () => {
    it('translates TMDB genre IDs and English aliases into Spanish', () => {
        expect(translateGenreToSpanish('Action & Adventure', 10759)).toBe('Acción y Aventura');
        expect(translateGenreToSpanish('Sci-Fi & Fantasy', 10765)).toBe('Ciencia ficción y Fantasía');
        expect(translateGenreToSpanish('Thriller')).toBe('Suspense');
        expect(translateGenreToSpanish('Documentary')).toBe('Documental');
    });

    it('returns empty array when item has no genres', () => {
        expect(extractDetailGenres(null)).toEqual([]);
        expect(extractDetailGenres({})).toEqual([]);
        expect(extractDetailGenres({ generos: [] })).toEqual([]);
    });

    it('extracts and deduplicates genres from string array in generos', () => {
        const item = {
            generos: ['Acción', 'Aventura', 'Acción', 'Drama', '  '],
        };
        expect(extractDetailGenres(item)).toEqual(['Acción', 'Aventura', 'Drama']);
    });

    it('extracts and translates genres from TMDB-style object array in genres', () => {
        const item = {
            genres: [
                { id: 18, name: 'Drama' },
                { id: 10765, name: 'Sci-Fi & Fantasy' },
            ],
        };
        expect(extractDetailGenres(item)).toEqual(['Drama', 'Ciencia ficción y Fantasía']);
    });
});

describe('detail-meta: parseDetailReleaseDate & formatDetailReleaseDate', () => {
    it('formats ISO YYYY-MM-DD into Spanish localized date', () => {
        const parsed = parseDetailReleaseDate('2024-03-15');
        expect(parsed).not.toBeNull();
        expect(parsed?.year).toBe('2024');
        expect(parsed?.formatted).toContain('2024');
        expect(parsed?.formatted).toContain('marzo');
    });

    it('formats release date for movie including regional country', () => {
        const movie = {
            tipo: 'movie',
            fecha_estreno: '2024-07-26',
            release_date_country: 'ES',
        };
        const info = formatDetailReleaseDate(movie, { defaultCountry: 'ES' });
        expect(info).not.toBeNull();
        expect(info?.country).toBe('ES');
        expect(info?.label).toContain('Fecha de estreno (ES):');
        expect(info?.label).toContain('2024');
    });

    it('formats release date for series using first_air_date without country suffix', () => {
        const show = {
            tipo: 'tv',
            first_air_date: '2011-04-17',
        };
        const info = formatDetailReleaseDate(show, { defaultCountry: 'ES' });
        expect(info).not.toBeNull();
        expect(info?.country).toBe('');
        expect(info?.label).toContain('Fecha de estreno:');
        expect(info?.label).toContain('2011');
        expect(info?.label).not.toContain('(ES)');
    });

    it('handles year-only date strings gracefully', () => {
        const item = {
            tipo: 'movie',
            fecha_estreno: '1999',
        };
        const info = formatDetailReleaseDate(item);
        expect(info).not.toBeNull();
        expect(info?.formattedDate).toBe('1999');
        expect(info?.year).toBe('1999');
    });
});

describe('detail-meta: renderDetailGenreTagsMarkup & renderDetailReleaseDateMarkup', () => {
    it('renders genre tags as badges with proper accessibility attributes', () => {
        const item = {
            generos: ['Comedia', 'Romance'],
        };
        const html = renderDetailGenreTagsMarkup(item);
        expect(html).toContain('class="tvst-info-genres-tags"');
        expect(html).toContain('role="list"');
        expect(html).toContain('class="tvst-genre-tag"');
        expect(html).toContain('Comedia');
        expect(html).toContain('Romance');
    });

    it('returns empty string when there are no genres', () => {
        expect(renderDetailGenreTagsMarkup({ generos: [] })).toBe('');
    });

    it('renders release date line with calendar icon', () => {
        const show = {
            tipo: 'tv',
            fecha_estreno: '2023-11-16',
        };
        const html = renderDetailReleaseDateMarkup(show);
        expect(html).toContain('class="tvst-info-release-date"');
        expect(html).toContain('Fecha de estreno:');
        expect(html).toContain('2023');
        expect(html).toContain('tvst-info-release-icon');
    });
});
