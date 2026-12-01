import { describe, expect, it } from 'vitest';
import {
    buildRecordsFromCsvRows,
    detectCsvDelimiter,
    detectCsvSource,
    isSeriesGuideJsonShape,
    isTraktJsonShape,
    parseCsv,
    parseSeriesGuideJsonPayload,
    parseTraktJsonPayload,
    scoreTitleMatch,
} from '../../src/core/migration-parsers.js';

describe('CSV parsing (RFC 4180 & delimiters)', () => {
    it('strips UTF-8 BOM and handles quoted commas and escaped quotes', () => {
        const csv = '\uFEFFName,Year,Review\n"Matrix, The",1999,"Una ""joya"" absoluta"\nInception,2010,"Gran final"';
        const { headers, rows } = parseCsv(csv);
        expect(headers).toEqual(['Name', 'Year', 'Review']);
        expect(rows).toHaveLength(2);
        expect(rows[0]).toEqual({
            Name: 'Matrix, The',
            Year: '1999',
            Review: 'Una "joya" absoluta',
        });
    });

    it('detects semicolon and tab delimiters automatically', () => {
        expect(detectCsvDelimiter('Title;Year;Rating\nDune;2021;9')).toBe(';');
        expect(detectCsvDelimiter('Title\tYear\tRating\nDune\t2021\t9')).toBe('\t');
    });
});

describe('Source detection & CSV record builders', () => {
    it('parses Letterboxd CSV scaling 0.5-5.0 ratings to 1-10 and marks watchlist as pending', () => {
        const watchedCsv = 'Date,Name,Year,Letterboxd URI,Rating,WatchedDate\n2026-01-10,Parasite,2019,https://boxd.it/1,4.5,2026-01-10';
        const { headers, rows } = parseCsv(watchedCsv);
        expect(detectCsvSource(headers, 'ratings.csv')).toBe('letterboxd');

        const built = buildRecordsFromCsvRows('letterboxd', headers, rows, null, { fileName: 'ratings.csv' });
        expect(built.records).toHaveLength(1);
        expect(built.records[0]).toMatchObject({
            tipo: 'movie',
            title: 'Parasite',
            year: 2019,
            status: 'completed',
            rating10: 9,
        });

        const watchlistCsv = 'Date,Name,Year,Letterboxd URI\n2026-01-10,Dune: Part Two,2024,https://boxd.it/2';
        const wlParsed = parseCsv(watchlistCsv);
        const wlBuilt = buildRecordsFromCsvRows('letterboxd', wlParsed.headers, wlParsed.rows, null, { fileName: 'watchlist.csv' });
        expect(wlBuilt.records[0].status).toBe('pending');
    });

    it('parses IMDb CSV with Const tt-id and Title Type', () => {
        const imdbCsv = 'Const,Your Rating,Date Rated,Title,Title Type,Year\ntt0903747,10,2026-02-01,Breaking Bad,tvSeries,2008\ntt1375666,9,2026-02-02,Inception,movie,2010';
        const { headers, rows } = parseCsv(imdbCsv);
        expect(detectCsvSource(headers, 'imdb_ratings.csv')).toBe('imdb');

        const built = buildRecordsFromCsvRows('imdb', headers, rows, null, { fileName: 'imdb_ratings.csv' });
        expect(built.records).toHaveLength(2);
        expect(built.records[0]).toMatchObject({
            tipo: 'tv',
            imdbId: 'tt0903747',
            title: 'Breaking Bad',
            year: 2008,
            rating10: 10,
        });
        expect(built.records[1]).toMatchObject({
            tipo: 'movie',
            imdbId: 'tt1375666',
            rating10: 9,
        });
    });

    it('aggregates TV Time CSV episode rows into one show record by tvdbId', () => {
        const tvTimeCsv = [
            'tvdb_id,series_name,episode_season_number,episode_number,updated_at',
            '81189,Breaking Bad,1,1,2026-01-01 20:00:00',
            '81189,Breaking Bad,1,2,2026-01-01 21:00:00',
            '81189,Breaking Bad,1,2,2026-01-01 21:00:00',
        ].join('\n');
        const { headers, rows } = parseCsv(tvTimeCsv);
        expect(detectCsvSource(headers, 'tracking-prod-records.csv')).toBe('tvtime_csv');

        const built = buildRecordsFromCsvRows('tvtime_csv', headers, rows, null, { fileName: 'tracking-prod-records.csv' });
        expect(built.records).toHaveLength(1);
        expect(built.records[0].tipo).toBe('tv');
        expect(built.records[0].tvdbId).toBe(81189);
        expect(built.records[0].status).toBe('watching');
        expect(built.records[0].episodes).toHaveLength(2);
    });

    it('parses SeenIt Universal CSV including episode codes and favorites', () => {
        const csv = 'Title,Type,Year,TmdbId,ImdbId,Status,Rating10,Favorite,WatchedAt,Review,WatchedEpisodes\nThe Bear,tv,2022,136315,tt14452776,watching,9,true,2026-03-01,Brutal,S01E01 S01E02';
        const { headers, rows } = parseCsv(csv);
        expect(detectCsvSource(headers, 'seenit.csv')).toBe('universal_csv');

        const built = buildRecordsFromCsvRows('universal_csv', headers, rows);
        expect(built.records[0]).toMatchObject({
            tipo: 'tv',
            tmdbId: 136315,
            imdbId: 'tt14452776',
            status: 'watching',
            rating10: 9,
            favorite: true,
        });
        expect(built.records[0].episodes).toEqual([
            { season: 1, episode: 1, watchedAt: null },
            { season: 1, episode: 2, watchedAt: null },
        ]);
    });
});

describe('Trakt & SeriesGuide JSON parsers + title scoring', () => {
    it('parses Trakt JSON movies, shows with seasons, and watchlist', () => {
        const payload = {
            movies: [{ plays: 1, rating: 8, movie: { title: 'Heat', year: 1995, ids: { tmdb: 949, imdb: 'tt0113277' } } }],
            shows: [{
                show: { title: 'Severance', year: 2022, ids: { tmdb: 95396 } },
                seasons: [{ number: 1, episodes: [{ number: 1 }, { number: 2 }] }],
            }],
            watchlist: [{ movie: { title: 'Dune', year: 2021, ids: { tmdb: 438631 } } }],
        };
        expect(isTraktJsonShape(payload)).toBe(true);

        const res = parseTraktJsonPayload(payload);
        expect(res.records).toHaveLength(3);
        const severance = res.records.find(r => r.tmdbId === 95396);
        expect(severance.episodes).toHaveLength(2);
        const dune = res.records.find(r => r.tmdbId === 438631);
        expect(dune.status).toBe('pending');
    });

    it('parses SeriesGuide JSON shows and movies skipping skipped episodes and resolving years', () => {
        const sgShowsPayload = [{
            tmdb_id: 1399,
            title: 'Game of Thrones',
            favorite: true,
            seasons: [{
                season: 1,
                episodes: [
                    { episode: 1, watched: true },
                    { episode: 2, watched: true, skipped: true },
                ],
            }],
        }];
        const sgMoviesPayload = [{
            tmdb_id: 27205,
            title: 'Inception',
            watched: false,
            in_watchlist: true,
            released_utc_ms: Date.UTC(2010, 6, 16),
        }];
        expect(isSeriesGuideJsonShape(sgShowsPayload, 'sg-shows.json')).toBe(true);
        expect(isSeriesGuideJsonShape(sgMoviesPayload, 'sg-movies.json')).toBe(true);

        const showsRes = parseSeriesGuideJsonPayload(sgShowsPayload, 'sg-shows.json');
        expect(showsRes.records).toHaveLength(1);
        expect(showsRes.records[0].episodes).toHaveLength(1);
        expect(showsRes.records[0].favorite).toBe(true);

        const moviesRes = parseSeriesGuideJsonPayload(sgMoviesPayload, 'sg-movies.json');
        expect(moviesRes.records).toHaveLength(1);
        expect(moviesRes.records[0]).toMatchObject({
            tipo: 'movie',
            tmdbId: 27205,
            year: 2010,
            status: 'pending',
        });
    });

    it('scores exact title + year matches higher than distant remakes', () => {
        const exact = scoreTitleMatch('Dune', 'Dune', 'Dune', 2021, '2021-09-15');
        const oldRemake = scoreTitleMatch('Dune', 'Dune', 'Dune', 2021, '1984-12-14');
        expect(exact).toBeGreaterThan(120);
        expect(oldRemake).toBeLessThan(70);
    });
});
