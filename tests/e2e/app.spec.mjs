import { expect, test } from '@playwright/test';

test.describe('SeenIt smoke E2E flow', () => {
    test('boots drive gate, enters local mode, navigates main views & checks legal pages', async ({ page }) => {
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));

        await page.goto('/');

        // 1. Pantalla de bienvenida (#drive-gate) sin subtítulo antiguo y con atribución TMDB
        const gate = page.locator('#drive-gate');
        await expect(gate).toBeVisible();
        await expect(page.locator('.tvst-drive-gate-title')).toHaveText('SeenIt');
        await expect(page.locator('#drive-gate-text')).toHaveCount(0);
        await expect(page.locator('.tvst-drive-gate-legal')).toContainText('TMDB');

        // 2. Entrar en modo local sin cuenta de Drive
        await page.locator('#btn-drive-gate-local').click();
        await expect(gate).toBeHidden();
        await expect(page.locator('nav.tvst-bottom-nav')).toBeVisible();
        await expect(page.locator('#content-series')).toBeVisible();

        // 3. Navegación por pestañas principales
        await page.locator('.tvst-bottom-nav-btn[data-tab="movies"]').click();
        await expect(page.locator('#content-movies')).toBeVisible();

        await page.locator('.tvst-bottom-nav-btn[data-tab="explore"]').click();
        await expect(page.locator('#content-explore')).toBeVisible();

        await page.locator('.tvst-bottom-nav-btn[data-tab="profile"]').click();
        await expect(page.locator('#content-profile')).toBeVisible();

        await page.locator('.tvst-bottom-nav-btn[data-tab="settings"]').click();
        await expect(page.locator('#content-settings')).toBeVisible();

        // 4. Comprobar subpestaña de Preferencias (modo sin spoilers + gráfica de episodios)
        await expect(page.locator('button[role="switch"][aria-label="Modo sin spoilers"]')).toBeVisible();
        await expect(page.locator('#pref-episode-chart-display')).toBeVisible();
        await expect(page.locator('#pref-episode-chart-display')).toHaveValue('collapsed');

        // 5. Comprobar subpestaña Legal y datos
        await page.locator('#settings-subtab-legal').click();
        await expect(page.locator('#settings-subtab-content-legal')).toBeVisible();
        await expect(page.locator('#settings-subtab-content-legal')).toContainText('TMDB');

        // 6. Volver a Series y verificar ausencia de errores JS en ejecución
        await page.locator('.tvst-bottom-nav-btn[data-tab="series"]').click();
        await expect(page.locator('#content-series')).toBeVisible();

        // 7. Rutas legales públicas
        const privacyRes = await page.goto('/privacidad');
        expect(privacyRes?.status()).toBe(200);
        await expect(page.locator('h1')).toContainText('Privacidad');

        const termsRes = await page.goto('/terminos');
        expect(termsRes?.status()).toBe(200);
        await expect(page.locator('h1')).toContainText('Términos');

        expect(pageErrors).toEqual([]);
    });

    test('renders watched episode history in Series timeline and allows marking episodes without errors', async ({ page, context }) => {
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));

        // Mock /config.js y /api/tmdb/* para probar fetch de temporadas e historial sin clave externa
        await context.route('**/config.js', async (route) => route.fulfill({
            status: 200,
            contentType: 'application/javascript',
            body: 'const CONFIG_TMDB_PROXY = true;\nconst CONFIG_TMDB_CONFIGURED = true;\nconst CONFIG_TMDB_API_KEY = "";\nconst CONFIG_GOOGLE_CLIENT_ID = "";\n',
        }));

        await context.route('**/api/tmdb/**', async (route) => {
            const url = route.request().url();
            if (url.includes('/tv/100/season/1')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        season_number: 1,
                        episodes: [
                            { episode_number: 1, name: 'Piloto', air_date: '2024-01-01', vote_average: 8.4, vote_count: 100 },
                            { episode_number: 2, name: 'Segundo paso', air_date: '2024-01-08', vote_average: 8.7, vote_count: 110 },
                            { episode_number: 3, name: 'Siguiente episodio', air_date: '2024-01-15', vote_average: 8.9, vote_count: 95 },
                        ],
                    }),
                });
            }
            if (url.includes('/tv/100')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: 100,
                        name: 'Serie Prueba',
                        status: 'Returning Series',
                        number_of_seasons: 1,
                        seasons: [{ season_number: 1, episode_count: 3, air_date: '2024-01-01' }],
                    }),
                });
            }
            return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ results: [] }) });
        });

        await page.addInitScript(() => {
            const seeded = {
                movies: [],
                shows: [
                    {
                        id_tmdb: 100,
                        tipo: 'tv',
                        titulo: 'Serie Prueba',
                        estado: 'watching',
                        capitulos_vistos: ['S01E01', 'S01E02'],
                        capitulos_saltados: [],
                        capitulos_vistos_fecha: {
                            S01E01: '2026-05-01T18:00:00.000Z',
                            S01E02: '2026-05-02T18:00:00.000Z',
                        },
                        temporadas: [{ numero: 1, especial: false, cantidad_episodios: 3 }],
                        episodios_emitidos: 3,
                        episodios_vistos_count: 2,
                        episode_run_time: 45,
                        status: 'Returning Series',
                        updatedAt: '2026-05-02T18:00:00.000Z',
                    },
                ],
                lists: [],
                selectorItems: [],
                lastModified: '2026-05-02T18:00:00.000Z',
            };
            localStorage.setItem('seenit_data', JSON.stringify(seeded));
        });

        await page.goto('/');
        await page.locator('#btn-drive-gate-local').click();
        await expect(page.locator('#content-series')).toBeVisible();

        // Debe aparecer T01 | E03 como siguiente episodio en la lista y el pull-hint de historial
        await expect(page.locator('#pending-list-container')).toContainText('T01 | E03');
        await expect(page.locator('.tvst-history-pull-label')).toContainText('Desliza hacia arriba para el historial');

        // Al hacer scroll hacia arriba, el historial debe cargar T01 | E01 y T01 | E02
        await page.evaluate(() => {
            const main = document.querySelector('.tvst-main');
            if (main) {
                window.__seenitLastScrollY = 100;
                window.__seenitHistoryLoadReady = true;
                main.scrollTop = 10;
                main.dispatchEvent(new Event('scroll'));
            }
        });

        await expect(page.locator('#pending-list-container .tvst-episode-row.is-history')).toHaveCount(2);
        await expect(page.locator('#pending-list-container')).toContainText('T01 | E01');
        await expect(page.locator('#pending-list-container')).toContainText('T01 | E02');

        // Marcar T01 | E03 visto debe moverlo al historial sin errores
        await page.locator('#pending-list-container .tvst-episode-row:not(.is-history) .tvst-check-btn').click();
        await expect(page.locator('#pending-list-container .tvst-episode-row.is-history')).toHaveCount(3);

        expect(pageErrors).toEqual([]);
    });

    test('does not trigger blocked GIS popup errors on boot when stored Drive token is expired', async ({ page, context }) => {
        const pageErrors = [];
        const consoleErrors = [];
        let requestAccessTokenCalls = 0;

        page.on('pageerror', (err) => pageErrors.push(err.message));
        page.on('console', (msg) => {
            if (msg.type() === 'error') consoleErrors.push(msg.text());
        });

        await context.route('**/config.js', async (route) => route.fulfill({
            status: 200,
            contentType: 'application/javascript',
            body: 'const CONFIG_TMDB_PROXY = true;\nconst CONFIG_TMDB_CONFIGURED = true;\nconst CONFIG_GOOGLE_CLIENT_ID = "test-client-id.apps.googleusercontent.com";\n',
        }));

        await context.route('https://accounts.google.com/gsi/client', async (route) => route.fulfill({
            status: 200,
            contentType: 'application/javascript',
            body: `
                window.google = {
                    accounts: {
                        oauth2: {
                            initTokenClient: (cfg) => ({
                                requestAccessToken: () => {
                                    window.__gisRequestCalls = (window.__gisRequestCalls || 0) + 1;
                                    cfg.error_callback?.(new Error('Failed to open popup window'));
                                },
                            }),
                            revoke: (_token, cb) => cb?.(),
                        },
                    },
                };
            `,
        }));

        await page.addInitScript(() => {
            localStorage.setItem('seenit_drive_user', JSON.stringify({ id: 'u1', email: 'test@example.com' }));
            localStorage.setItem('seenit_drive_token', JSON.stringify({
                accessToken: 'expired-token',
                expiresAt: Date.now() - 60_000,
            }));
        });

        await page.goto('/');
        await expect(page.locator('#drive-gate')).toBeVisible();
        await expect(page.locator('#btn-drive-gate-connect')).toBeEnabled();

        requestAccessTokenCalls = await page.evaluate(() => window.__gisRequestCalls || 0);
        expect(requestAccessTokenCalls).toBe(0);
        expect(consoleErrors).toEqual([]);
        expect(pageErrors).toEqual([]);
    });

    test('supports pending progress bar, 5s undo, TMDB ring, rewatch, offline banner, hash back navigation, explore discover & list filters', async ({ page, context }) => {
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));

        await context.route('**/config.js', async (route) => route.fulfill({
            status: 200,
            contentType: 'application/javascript',
            body: 'const CONFIG_TMDB_PROXY = true;\nconst CONFIG_TMDB_CONFIGURED = true;\nconst CONFIG_TMDB_API_KEY = "";\nconst CONFIG_GOOGLE_CLIENT_ID = "";\n',
        }));

        await context.route('**/api/tmdb/**', async (route) => {
            const url = route.request().url();
            if (url.includes('/tv/100/season/1')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        season_number: 1,
                        episodes: [
                            { episode_number: 1, name: 'Piloto', air_date: '2024-01-01', vote_average: 8.4, vote_count: 100 },
                            { episode_number: 2, name: 'Desenlace', air_date: '2024-01-08', vote_average: 9.0, vote_count: 140 },
                        ],
                    }),
                });
            }
            if (url.includes('/tv/100')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: 100,
                        name: 'Serie Prueba',
                        status: 'Ended',
                        number_of_seasons: 1,
                        vote_average: 8.6,
                        vote_count: 1500,
                        overview: 'Serie de prueba.',
                        genres: [{ id: 18, name: 'Drama' }],
                        seasons: [{ season_number: 1, episode_count: 2, air_date: '2024-01-01' }],
                    }),
                });
            }
            if (url.includes('/movie/200')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: 200,
                        title: 'Película Clásica',
                        release_date: '2020-06-15',
                        vote_average: 8.1,
                        vote_count: 2200,
                        overview: 'Película de prueba.',
                        genres: [{ id: 18, name: 'Drama' }],
                    }),
                });
            }
            if (url.includes('/genre/tv/list')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({ genres: [{ id: 18, name: 'Drama' }, { id: 35, name: 'Comedia' }] }),
                });
            }
            if (url.includes('/discover/tv')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        page: 1,
                        total_results: 1,
                        results: [
                            { id: 300, name: 'Drama Descubierta', first_air_date: '2023-05-10', vote_average: 8.3, vote_count: 420 },
                        ],
                    }),
                });
            }
            if (url.includes('/trending/tv/day')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        results: [
                            { id: 301, name: 'Tendencia Top', first_air_date: '2025-01-01', vote_average: 7.9, vote_count: 300 },
                        ],
                    }),
                });
            }
            return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ results: [] }) });
        });

        await page.addInitScript(() => {
            const seeded = {
                movies: [
                    {
                        id_tmdb: 200,
                        tipo: 'movie',
                        titulo: 'Película Clásica',
                        estado: 'completed',
                        fecha_visto: '2025-04-01T20:00:00.000Z',
                        watchHistory: ['2025-04-01T20:00:00.000Z'],
                        vote_average: 8.1,
                        vote_count: 2200,
                        puntuacion: 9,
                        fecha_estreno: '2020-06-15',
                        updatedAt: '2025-04-01T20:00:00.000Z',
                    },
                ],
                shows: [
                    {
                        id_tmdb: 100,
                        tipo: 'tv',
                        titulo: 'Serie Prueba',
                        estado: 'watching',
                        capitulos_vistos: ['S01E01'],
                        capitulos_saltados: [],
                        capitulos_vistos_fecha: {
                            S01E01: '2026-05-01T18:00:00.000Z',
                        },
                        temporadas: [{ numero: 1, especial: false, episodio_count: 2 }],
                        episodios_emitidos: 2,
                        episodios_vistos_count: 1,
                        episodios_consumidos_count: 1,
                        episode_run_time: 45,
                        status: 'Ended',
                        vote_average: 8.6,
                        vote_count: 1500,
                        overview: 'Serie de prueba.',
                        puntuacion: 8,
                        fecha_estreno: '2024-01-01',
                        updatedAt: '2026-05-01T18:00:00.000Z',
                    },
                ],
                lists: [
                    {
                        id: 'lst_drama',
                        name: 'Favoritas TV',
                        tipo: 'tv',
                        itemIds: [100],
                        coverId: 100,
                        updatedAt: '2026-05-01T18:00:00.000Z',
                    },
                ],
                selectorItems: [],
                lastModified: '2026-05-01T18:00:00.000Z',
            };
            localStorage.setItem('seenit_data', JSON.stringify(seeded));
        });

        // 1. Deep-link + Pending list progress bar & 5s Undo
        await page.goto('/');
        await page.locator('#btn-drive-gate-local').click();
        await expect(page.locator('#pending-list-container')).toContainText('T01 | E02');
        await expect(page.locator('#pending-list-container .tvst-episode-row.has-series-progress .tvst-episode-row-progress-label')).toHaveText('50%');

        // Marcar E02 -> Toast Undo aparece y al pulsar Deshacer vuelve E02 a pendiente
        await page.locator('#pending-list-container .tvst-episode-row:not(.is-history) .tvst-check-btn').click();
        await expect(page.locator('#toast-action')).toBeVisible();
        await expect(page.locator('#toast-action')).toHaveText('Deshacer');
        await page.locator('#toast-action').click();
        await expect(page.locator('#pending-list-container .tvst-episode-row:not(.is-history)')).toContainText('T01 | E02');

        // Completar E02 de verdad para pasar a completed
        await page.locator('#pending-list-container .tvst-episode-row:not(.is-history) .tvst-check-btn').click();
        await expect(page.locator('#pending-list-container .tvst-episode-row:not(.is-history)')).toHaveCount(0);
        await expect(page.locator('#pending-list-container .tvst-episode-row.is-history').last()).toContainText('T01 | E02');

        // 1b. Pulsar episodio ya visto abre el modal de opciones (repeat vs desmarcar) y muestra x2
        const e01HistoryRow = page.locator('#pending-list-container .tvst-episode-row.is-history', { hasText: 'T01 | E01' });
        await e01HistoryRow.locator('.tvst-check-btn').click();
        await expect(page.locator('#episode-rewatch-modal')).toBeVisible();
        await page.locator('#episode-rewatch-repeat-btn').click();
        await expect(page.locator('#episode-rewatch-modal')).toBeHidden();
        await expect(e01HistoryRow.locator('.tvst-check-btn .tvst-check-count')).toHaveText('x2');

        // 2. Abrir ficha de la serie -> Anillo TMDB dentro del banner encima del título, sin botones + Selector / Listas, y Episodios con x2
        await page.evaluate(() => window.openDetail('tv', 100));
        await expect(page.locator('#detail-modal')).toBeVisible();
        await expect.poll(() => page.evaluate(() => window.location.hash)).toBe('#tv/100');
        await expect(page.locator('#modal-hero-tmdb-rating .tvst-tmdb-ring-value')).toHaveText('8.6');
        await expect(page.locator('#modal-hero-tmdb-rating .tvst-tmdb-ring-votes')).toHaveText('1.5k votos');
        await expect(page.locator('#detail-info-panel .tvst-detail-quick-btn')).toHaveCount(0);

        // En Episodios, desplegar Temporada 1: E01 muestra x2 y al pulsar E02 ya visto se puede desmarcar desde el modal
        await page.locator('#detail-episodes-tab').click();
        await page.locator('#episodes-list .tvst-season-header').first().click();
        const detailEpChecks = page.locator('#season-1 .tvst-circle-check');
        await expect(detailEpChecks.first().locator('.tvst-check-count')).toHaveText('x2');
        await detailEpChecks.nth(1).click();
        await expect(page.locator('#episode-rewatch-modal')).toBeVisible();
        await page.locator('#episode-rewatch-unwatch-btn').click();
        await expect(detailEpChecks.nth(1)).not.toHaveClass(/is-watched/);

        // Botón Atrás cierra el modal de detalle y vuelve a #series
        await page.goBack();
        await expect(page.locator('#detail-modal')).toBeHidden();

        // 2b. Rewatch en película completada incrementa x2 y x3
        await page.evaluate(() => window.openDetail('movie', 200));
        await expect(page.locator('#detail-modal')).toBeVisible();
        await page.locator('#detail-info-panel .tvst-movie-rewatch-btn').click();
        await expect(page.locator('#detail-info-panel .tvst-rewatch-count-pill')).toHaveText('x2');
        await page.locator('#detail-info-panel .tvst-movie-rewatch-btn').click();
        await expect(page.locator('#detail-info-panel .tvst-rewatch-count-pill')).toHaveText('x3');
        await page.goBack();
        await expect(page.locator('#detail-modal')).toBeHidden();

        // 3. Indicador Offline condicional
        await expect(page.locator('#sync-status-banner')).toBeHidden();
        await context.setOffline(true);
        await expect(page.locator('#sync-status-banner')).toBeVisible();
        await expect(page.locator('#sync-status-banner-text')).toContainText('Sin conexión');
        await context.setOffline(false);
        await expect(page.locator('#sync-status-banner')).toBeHidden();

        // 4. Explorar con filtros colapsados por defecto y todos visibles al desplegar
        await page.locator('.tvst-bottom-nav-btn[data-tab="explore"]').click();
        await expect(page.locator('#explore-filters-bar')).toBeVisible();
        await expect(page.locator('#explore-filters-toggle')).toHaveAttribute('aria-expanded', 'false');
        await expect(page.locator('#explore-filters-panel')).toBeHidden();
        await page.locator('#explore-filters-toggle').click();
        await expect(page.locator('#explore-filters-toggle')).toHaveAttribute('aria-expanded', 'true');
        await expect(page.locator('#explore-filters-panel')).toBeVisible();
        await expect(page.locator('#explore-filter-subs')).toBeVisible();
        await expect(page.locator('#explore-filter-genre')).toBeVisible();
        await expect(page.locator('#explore-filter-year')).toBeVisible();
        await expect(page.locator('#explore-filter-rating')).toBeVisible();
        await page.locator('#explore-filter-genre').selectOption('18');
        await expect(page.locator('#search-results')).toContainText('Drama Descubierta');
        await page.locator('#explore-filter-reset').click();
        await expect(page.locator('#search-results')).toContainText('Tendencia Top');

        // 5. Lista personalizada: filtro de búsqueda, estado y ordenación
        await page.locator('.tvst-bottom-nav-btn[data-tab="profile"]').click();
        await page.evaluate(() => window.openListModal('lst_drama'));
        await expect(page.locator('#list-modal')).toBeVisible();
        await page.locator('#list-search-input').fill('inexistente');
        await expect(page.locator('#list-modal-grid')).toContainText('No hay títulos que coincidan');
        await page.locator('#list-search-input').fill('');
        await page.locator('#list-sort-select').selectOption('tmdb');
        await expect(page.locator('#list-modal-grid .tvst-list-item')).toHaveCount(1);

        expect(pageErrors).toEqual([]);
    });

    test('boots built dist/ bundle cleanly on a GitHub Pages subpath (/SeenIt/) with static config.js', async ({ page, context }) => {
        const fs = await import('node:fs');
        const path = await import('node:path');
        const distDir = path.resolve(process.cwd(), 'dist');

        const pageErrors = [];
        const failedRequests = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));
        page.on('requestfailed', (req) => failedRequests.push(req.url()));

        const mimeMap = {
            '.html': 'text/html; charset=utf-8',
            '.js': 'application/javascript; charset=utf-8',
            '.css': 'text/css; charset=utf-8',
            '.json': 'application/json; charset=utf-8',
            '.svg': 'image/svg+xml',
            '.png': 'image/png',
        };

        await context.route('http://127.0.0.1:3100/SeenIt/**', async (route) => {
            const reqUrl = new URL(route.request().url());
            let rel = reqUrl.pathname.replace(/^\/SeenIt\/?/, '');
            if (!rel || rel.endsWith('/')) rel = 'index.html';

            if (rel === 'config.js') {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/javascript; charset=utf-8',
                    body: 'const CONFIG_TMDB_API_KEY = "ghpages_test_key";\nconst CONFIG_GOOGLE_CLIENT_ID = "";\nconst CONFIG_GOOGLE_API_KEY = "";\n',
                });
            }

            const targetPath = path.join(distDir, rel);
            if (!fs.existsSync(targetPath) || fs.statSync(targetPath).isDirectory()) {
                return route.fulfill({ status: 404, body: `Not found: ${rel}` });
            }
            const ext = path.extname(targetPath);
            return route.fulfill({
                status: 200,
                contentType: mimeMap[ext] || 'application/octet-stream',
                body: fs.readFileSync(targetPath),
            });
        });

        await page.goto('/SeenIt/');
        await expect(page.locator('#drive-gate')).toBeVisible();
        await expect(page.locator('.tvst-drive-gate-title')).toHaveText('SeenIt');
        await page.locator('#btn-drive-gate-local').click();
        await expect(page.locator('#drive-gate')).toBeHidden();
        await expect(page.locator('#content-series')).toBeVisible();

        // Verificar que barra superior e inferior mantienen backdrop blur y opacidad consistente en dist/
        const barStyles = await page.evaluate(() => {
            const sub = document.querySelector('#content-series .tvst-subnav');
            const bot = document.querySelector('.tvst-bottom-nav');
            const read = (el) => {
                if (!el) return null;
                const cs = getComputedStyle(el);
                return {
                    bg: cs.backgroundColor,
                    blur: cs.backdropFilter || cs.webkitBackdropFilter || '',
                    transform: cs.transform,
                };
            };
            return { sub: read(sub), bot: read(bot) };
        });
        expect(barStyles.sub?.blur).toContain('blur(');
        expect(barStyles.bot?.blur).toContain('blur(');
        expect(barStyles.sub?.bg).toContain('0.88');
        expect(barStyles.bot?.bg).toContain('0.88');

        // Verificar modales rediseñados de Importar y Exportar con iconos de plataformas
        await page.evaluate(() => window.openUniversalImportModal());
        await expect(page.locator('#universal-import-modal')).toBeVisible();
        await expect(page.locator('#universal-import-modal .tvst-platform-card')).toHaveCount(7);
        await expect(page.locator('#universal-import-modal .tvst-platform-icon svg')).toHaveCount(7);
        await page.evaluate(() => window.closeUniversalImportModal());
        await expect(page.locator('#universal-import-modal')).toBeHidden();

        await page.evaluate(() => window.openUniversalExportModal());
        await expect(page.locator('#universal-export-modal')).toBeVisible();
        await expect(page.locator('#universal-export-modal .tvst-export-card')).toHaveCount(5);
        await expect(page.locator('#universal-export-modal .tvst-platform-icon svg')).toHaveCount(5);
        await page.evaluate(() => window.closeUniversalExportModal());
        await expect(page.locator('#universal-export-modal')).toBeHidden();

        expect(failedRequests).toEqual([]);
        expect(pageErrors).toEqual([]);
    });
});
