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
                    body: JSON.stringify({
                        genres: [
                            { id: 18, name: 'Drama' },
                            { id: 10759, name: 'Action & Adventure' },
                        ],
                    }),
                });
            }
            if (url.includes('/watch/providers/tv')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        results: [
                            { provider_id: 8, provider_name: 'Netflix' },
                            { provider_id: 337, provider_name: 'Disney Plus' },
                        ],
                    }),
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

        // 4. Explorar con filtros colapsados por defecto y todos visibles al desplegar (incluyendo plataforma, ordenación y géneros en castellano)
        await page.locator('.tvst-bottom-nav-btn[data-tab="explore"]').click();
        await expect(page.locator('#explore-filters-bar')).toBeVisible();
        await expect(page.locator('#explore-filters-toggle')).toHaveAttribute('aria-expanded', 'false');
        await expect(page.locator('#explore-filters-panel')).toBeHidden();
        await page.locator('#explore-filters-toggle').click();
        await expect(page.locator('#explore-filters-toggle')).toHaveAttribute('aria-expanded', 'true');
        await expect(page.locator('#explore-filters-panel')).toBeVisible();
        await expect(page.locator('#explore-filter-platform')).toBeVisible();
        await expect(page.locator('#explore-filter-genre')).toBeVisible();
        await expect(page.locator('#explore-filter-year')).toBeVisible();
        await expect(page.locator('#explore-filter-rating')).toBeVisible();
        await expect(page.locator('#explore-filter-sort')).toBeVisible();
        await expect(page.locator('#explore-filter-genre option[value="10759"]')).toHaveText('Acción y Aventura');
        await expect(page.locator('#explore-filter-platform option[value="8"]')).toHaveText('Netflix');
        await page.locator('#explore-filter-sort').selectOption('rating');
        await expect(page.locator('#search-results')).toContainText('Drama Descubierta');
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

    test('renders 40-card incremental batches, traps modal focus across nested layers, and shows Explore/Detail skeletons', async ({ page, context }) => {
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));

        await context.route('**/config.js', async (route) => route.fulfill({
            status: 200,
            contentType: 'application/javascript',
            body: 'const CONFIG_TMDB_PROXY = true;\nconst CONFIG_TMDB_CONFIGURED = true;\nconst CONFIG_TMDB_API_KEY = "";\nconst CONFIG_GOOGLE_CLIENT_ID = "";\n',
        }));

        await context.route('**/api/tmdb/**', async (route) => {
            const url = route.request().url();
            if (url.includes('/trending/tv/day')) {
                await new Promise((r) => setTimeout(r, 220));
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        results: [
                            { id: 901, name: 'Trending Esqueleto', first_air_date: '2025-02-10', vote_average: 8.5, vote_count: 500, overview: 'Resumen.' },
                            { id: 902, name: 'Segunda Tendencia', first_air_date: '2025-01-12', vote_average: 7.9, vote_count: 210 },
                        ],
                    }),
                });
            }
            if (url.includes('/tv/901/season/1')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        season_number: 1,
                        episodes: [
                            { episode_number: 1, name: 'Capítulo Uno', air_date: '2025-02-10', vote_average: 8.2, vote_count: 80 },
                            { episode_number: 2, name: 'Capítulo Dos', air_date: '2025-02-17', vote_average: 8.9, vote_count: 95 },
                        ],
                    }),
                });
            }
            if (url.includes('/tv/901')) {
                await new Promise((r) => setTimeout(r, 220));
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: 901,
                        name: 'Trending Esqueleto',
                        status: 'Returning Series',
                        first_air_date: '2025-02-10',
                        number_of_seasons: 1,
                        vote_average: 8.5,
                        vote_count: 500,
                        overview: 'Descripción completa desde TMDB.',
                        genres: [{ id: 18, name: 'Drama' }],
                        seasons: [{ season_number: 1, episode_count: 2, air_date: '2025-02-10' }],
                        credits: { cast: [{ id: 55, name: 'Actor Demo', character: 'Protagonista' }] },
                        'watch/providers': {
                            results: {
                                ES: {
                                    flatrate: [{ provider_id: 8, provider_name: 'Netflix', logo_path: '/nf.png' }],
                                    rent: [
                                        { provider_id: 2, provider_name: 'Apple TV', logo_path: '/atv.png' },
                                        { provider_id: 3, provider_name: 'Google Play Movies', logo_path: '/gp.png' },
                                    ],
                                    buy: [
                                        { provider_id: 2, provider_name: 'Apple TV', logo_path: '/atv.png' },
                                        { provider_id: 10, provider_name: 'Amazon Video', logo_path: '/amz.png' },
                                    ],
                                },
                            },
                        },
                    }),
                });
            }
            if (url.includes('/tv/1001/season/1')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        season_number: 1,
                        episodes: [
                            { episode_number: 1, name: 'Piloto Foco', air_date: '2024-01-01', vote_average: 8.1, vote_count: 50 },
                        ],
                    }),
                });
            }
            if (url.includes('/tv/1001')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: 1001,
                        name: 'Serie 001',
                        status: 'Returning Series',
                        number_of_seasons: 1,
                        vote_average: 8.1,
                        vote_count: 120,
                        overview: 'Serie de prueba para foco.',
                        genres: [{ id: 18, name: 'Drama' }],
                        seasons: [{ season_number: 1, episode_count: 1, air_date: '2024-01-01' }],
                        credits: { cast: [{ id: 77, name: 'Actriz Demo', character: 'Papel' }] },
                        recommendations: { results: [] },
                    }),
                });
            }
            return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ results: [] }) });
        });

        await page.addInitScript(() => {
            const movies = Array.from({ length: 95 }, (_, idx) => ({
                id_tmdb: 2000 + idx,
                tipo: 'movie',
                titulo: `Película Batch ${String(idx + 1).padStart(3, '0')}`,
                estado: 'pending',
                fecha_estreno: '2022-05-01',
                vote_average: 7.4,
                updatedAt: '2026-05-01T10:00:00.000Z',
            }));
            const shows = Array.from({ length: 55 }, (_, idx) => ({
                id_tmdb: 1001 + idx,
                tipo: 'tv',
                titulo: `Serie ${String(idx + 1).padStart(3, '0')}`,
                estado: 'watching',
                capitulos_vistos: [],
                capitulos_saltados: [],
                temporadas: [{ numero: 1, especial: false, episodio_count: 1 }],
                episodios_emitidos: 1,
                episodios_vistos_count: 0,
                episode_run_time: 45,
                overview: 'Ya cacheada.',
                credits: { cast: [{ id: 77, name: 'Actriz Demo', character: 'Papel' }] },
                recommendations: [{ id_tmdb: 3001, tipo: 'tv', titulo: 'Rec Demo' }],
                backdrop: '/icons/icon.svg',
                paises: ['ES'],
                updatedAt: '2026-05-01T10:00:00.000Z',
            }));
            localStorage.setItem('seenit_data', JSON.stringify({
                movies,
                shows,
                lists: [],
                selectorItems: [],
                lastModified: '2026-05-01T10:00:00.000Z',
            }));
        });

        await page.goto('/');
        await page.locator('#btn-drive-gate-local').click();
        await expect(page.locator('#content-series')).toBeVisible();

        // 1. Películas Pendientes con 95 elementos debe iniciar en 40 tarjetas y cargar más al hacer scroll
        await page.locator('.tvst-bottom-nav-btn[data-tab="movies"]').click();
        await expect(page.locator('#movies-pending-list-container .tvst-poster-cell')).toHaveCount(40);
        await expect(page.locator('#movies-pending-list-container .tvst-incremental-sentinel')).toHaveCount(1);

        await page.evaluate(() => {
            const main = document.querySelector('.tvst-main');
            if (main) main.scrollTop = main.scrollHeight;
        });
        await expect.poll(
            () => page.locator('#movies-pending-list-container .tvst-poster-cell').count(),
            { timeout: 5000 },
        ).toBeGreaterThan(40);

        await page.evaluate(() => {
            const main = document.querySelector('.tvst-main');
            if (main) main.scrollTop = main.scrollHeight;
        });
        await expect(page.locator('#movies-pending-list-container .tvst-poster-cell')).toHaveCount(95);
        await expect(page.locator('#movies-pending-list-container .tvst-incremental-sentinel')).toHaveCount(0);

        // 2. Perfil expandido con 55 series inicia en 40 y completa hasta 55 al hacer scroll
        await page.locator('.tvst-bottom-nav-btn[data-tab="profile"]').click();
        await page.locator('#profile-series-more').click();
        await expect(page.locator('#profile-series-container .profile-card')).toHaveCount(40);
        await page.locator('#profile-series-container .tvst-incremental-sentinel').scrollIntoViewIfNeeded();
        await expect(page.locator('#profile-series-container .profile-card')).toHaveCount(55);

        // 3. Focus Trap + pila anidada (#detail-modal -> #episode-modal) + retorno de foco
        const exploreNavBtn = page.locator('.tvst-bottom-nav-btn[data-tab="explore"]');
        await exploreNavBtn.focus();
        await expect(exploreNavBtn).toBeFocused();

        // Abrir detalle desde teclado / trigger en #app y comprobar focus trap con Tab y Shift+Tab
        await page.evaluate(() => window.openDetail('tv', 1001));
        await expect(page.locator('#detail-modal')).toBeVisible();
        await expect.poll(() => page.evaluate(() => {
            const modal = document.getElementById('detail-modal');
            return Boolean(modal && modal.contains(document.activeElement));
        })).toBe(true);
        await expect(page.locator('#app')).toHaveAttribute('aria-hidden', 'true');

        await page.keyboard.press('Shift+Tab');
        expect(await page.evaluate(() => document.getElementById('detail-modal')?.contains(document.activeElement))).toBe(true);
        await page.keyboard.press('Tab');
        expect(await page.evaluate(() => document.getElementById('detail-modal')?.contains(document.activeElement))).toBe(true);

        // Abrir modal de episodio encima y comprobar que Escape cierra solo la capa superior
        await page.locator('#detail-episodes-tab').click();
        await page.locator('#episodes-list .tvst-continue-card').first().click();
        await expect(page.locator('#episode-modal')).toBeVisible();
        await expect.poll(() => page.evaluate(() => document.getElementById('episode-modal')?.contains(document.activeElement))).toBe(true);

        await page.keyboard.press('Escape');
        await expect(page.locator('#episode-modal')).toBeHidden();
        await expect(page.locator('#detail-modal')).toBeVisible();
        expect(await page.evaluate(() => document.getElementById('detail-modal')?.contains(document.activeElement))).toBe(true);

        await page.keyboard.press('Escape');
        await expect(page.locator('#detail-modal')).toBeHidden();
        await expect(exploreNavBtn).toBeFocused();

        // 4. Explorar muestra skeleton específico de Tendencias y Ficha de detalle muestra skeleton estructural mientras responde TMDB
        await exploreNavBtn.click();
        await expect(page.locator('#search-results .tvst-trending-hero.is-skeleton')).toBeVisible();
        await expect(page.locator('#search-results .tvst-trending-card.is-skeleton')).toHaveCount(6);

        await expect(page.locator('#search-results')).toContainText('Trending Esqueleto');
        await page.locator('#search-results .tvst-trending-hero').click();

        await expect(page.locator('#detail-modal')).toBeVisible();
        await expect(page.locator('#modal-hero.is-skeleton')).toBeVisible();
        await expect(page.locator('#detail-info-panel .tvst-detail-skeleton .tvst-cast-rail')).toBeVisible();

        await expect(page.locator('#modal-title')).toHaveText('Trending Esqueleto');
        await expect(page.locator('#modal-hero')).not.toHaveClass(/is-skeleton/);
        await expect(page.locator('#modal-hero-genres')).toHaveText('Drama');
        await expect(page.locator('#detail-info-panel .tvst-info-genres-tags')).toHaveCount(0);
        await expect(page.locator('#detail-info-panel .tvst-info-release-date')).toContainText('10 de febrero de 2025');

        // 4b. Serie NO añadida (901) oculta pestaña Episodios, arranca arriba (scrollTop === 0) y diferencia Streaming, Alquiler y Compra
        await expect(page.locator('#detail-tabs')).toBeHidden();
        await expect(page.locator('#detail-episodes-tab')).toBeHidden();
        const detailScrollTop = await page.evaluate(() => document.querySelector('#detail-modal .tvst-modal-scroll')?.scrollTop || 0);
        expect(detailScrollTop).toBe(0);

        await expect(page.locator('#detail-info-panel .tvst-provider-group[data-provider-type="flatrate"] .tvst-provider-group-label')).toHaveText('Streaming');
        await expect(page.locator('#detail-info-panel .tvst-provider-group[data-provider-type="flatrate"]')).toContainText('Netflix');
        await expect(page.locator('#detail-info-panel .tvst-provider-group[data-provider-type="rent"] .tvst-provider-group-label')).toHaveText('Alquiler');
        await expect(page.locator('#detail-info-panel .tvst-provider-group[data-provider-type="rent"]')).toContainText('Apple TV');
        await expect(page.locator('#detail-info-panel .tvst-provider-group[data-provider-type="buy"] .tvst-provider-group-label')).toHaveText('Compra');
        await expect(page.locator('#detail-info-panel .tvst-provider-group[data-provider-type="buy"]')).toContainText('Apple TV');

        // 4c. Gráfica de calificación de episodios muestra E1, E2 en el eje X (también en vista "Todas") y está centrada
        const chartToggle = page.locator('#episode-ratings-chart-root .tvst-epchart-toggle');
        await expect(chartToggle).toBeVisible();
        await chartToggle.click();
        await expect(page.locator('#episode-ratings-chart-root .tvst-chart-x-ep-label')).toHaveText(['E1', 'E2']);
        const chartCentered = await page.evaluate(() => {
            const scroller = document.querySelector('#episode-ratings-chart-root .tvst-epchart-scroll');
            const svg = document.querySelector('#episode-ratings-chart-root .tvst-epchart-svg');
            if (!scroller || !svg) return false;
            const sr = scroller.getBoundingClientRect();
            const vr = svg.getBoundingClientRect();
            const leftGap = vr.left - sr.left;
            const rightGap = sr.right - vr.right;
            return Math.abs(leftGap - rightGap) <= 2;
        });
        expect(chartCentered).toBe(true);

        // Hacer scroll hacia abajo en la ficha, cerrarla pulsando una pestaña del menú inferior y verificar vistas por defecto
        await page.evaluate(() => {
            const sc = document.querySelector('#detail-modal .tvst-modal-scroll');
            if (sc) sc.scrollTop = 240;
        });

        // Cambiar a Películas -> Próximamente, luego pulsar Perfil -> Películas, y comprobar que al pulsar el menú inferior vuelve a la vista predeterminada
        await page.locator('.tvst-bottom-nav-btn[data-tab="movies"]').click();
        await expect(page.locator('#detail-modal')).toBeHidden();
        await expect(page.locator('#content-movies')).toBeVisible();
        await expect(page.locator('#movies-subtab-pending-list')).toHaveClass(/is-active/);
        await page.locator('#movies-subtab-upcoming').click();
        await expect(page.locator('#movies-subtab-upcoming')).toHaveClass(/is-active/);

        await page.locator('.tvst-bottom-nav-btn[data-tab="profile"]').click();
        await expect(page.locator('#profile-tab-series')).toHaveClass(/is-active/);
        await page.locator('#profile-tab-movies').click();
        await expect(page.locator('#profile-tab-movies')).toHaveClass(/is-active/);

        // Al pulsar Perfil de nuevo en el menú inferior debe volver a Series
        await page.locator('.tvst-bottom-nav-btn[data-tab="profile"]').click();
        await expect(page.locator('#profile-tab-series')).toHaveClass(/is-active/);

        // Al pulsar Películas en el menú inferior debe volver a Lista Pendiente
        await page.locator('.tvst-bottom-nav-btn[data-tab="movies"]').click();
        await expect(page.locator('#movies-subtab-pending-list')).toHaveClass(/is-active/);

        // Abrir otra ficha con el scroll modificado en Ajustes -> Guía y pulsar Ajustes en el menú inferior
        await page.locator('.tvst-bottom-nav-btn[data-tab="settings"]').click();
        await page.locator('#settings-subtab-guide').click();
        await expect(page.locator('#settings-subtab-guide')).toHaveClass(/is-active/);
        await page.evaluate(() => window.openDetail('tv', 901));
        await expect(page.locator('#detail-modal')).toBeVisible();
        await page.locator('.tvst-bottom-nav-btn[data-tab="settings"]').click();
        await expect(page.locator('#detail-modal')).toBeHidden();
        await expect(page.locator('#settings-subtab-general')).toHaveClass(/is-active/);

        expect(pageErrors).toEqual([]);
    });

    test('filters Movies and Profile libraries by streaming providers only (excluding rent/buy)', async ({ page }) => {
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));

        await page.addInitScript(() => {
            localStorage.setItem('seenit_data', JSON.stringify({
                preferences: {
                    mySubscriptions: ['Apple TV'],
                },
                movies: [
                    {
                        id_tmdb: 501,
                        tipo: 'movie',
                        titulo: 'Película Streaming Netflix',
                        estado: 'pending',
                        fecha_estreno: '2024-03-10',
                        generos: ['Drama'],
                        runtime: 110,
                        watch_providers: [
                            { provider_id: 8, provider_name: 'Netflix', logo_path: '/nf.png', types: ['flatrate'] },
                            { provider_id: 2, provider_name: 'Apple TV', logo_path: '/atv.png', types: ['rent', 'buy'] },
                        ],
                        updatedAt: '2026-05-01T10:00:00.000Z',
                    },
                    {
                        id_tmdb: 502,
                        tipo: 'movie',
                        titulo: 'Película Solo Alquiler',
                        estado: 'pending',
                        fecha_estreno: '2024-04-12',
                        generos: ['Drama'],
                        runtime: 105,
                        watch_providers: [
                            { provider_id: 2, provider_name: 'Apple TV', logo_path: '/atv.png', types: ['rent', 'buy'] },
                            { provider_id: 10, provider_name: 'Amazon Video', logo_path: '/amz.png', types: ['buy'] },
                        ],
                        updatedAt: '2026-05-01T10:00:00.000Z',
                    },
                ],
                shows: [
                    {
                        id_tmdb: 601,
                        tipo: 'tv',
                        titulo: 'Serie Streaming Netflix',
                        estado: 'watching',
                        capitulos_vistos: [],
                        capitulos_saltados: [],
                        temporadas: [{ numero: 1, especial: false, episodio_count: 1 }],
                        episodios_emitidos: 1,
                        episodios_vistos_count: 0,
                        watch_providers: [
                            { provider_id: 8, provider_name: 'Netflix', logo_path: '/nf.png', types: ['flatrate'] },
                        ],
                        updatedAt: '2026-05-01T10:00:00.000Z',
                    },
                    {
                        id_tmdb: 602,
                        tipo: 'tv',
                        titulo: 'Serie Solo Compra',
                        estado: 'watching',
                        capitulos_vistos: [],
                        capitulos_saltados: [],
                        temporadas: [{ numero: 1, especial: false, episodio_count: 1 }],
                        episodios_emitidos: 1,
                        episodios_vistos_count: 0,
                        watch_providers: [
                            { provider_id: 2, provider_name: 'Apple TV', logo_path: '/atv.png', types: ['buy'] },
                        ],
                        updatedAt: '2026-05-01T10:00:00.000Z',
                    },
                ],
                lists: [],
                selectorItems: [],
                lastModified: '2026-05-01T10:00:00.000Z',
            }));
        });

        await page.goto('/');
        await page.locator('#btn-drive-gate-local').click();

        // 1. Películas -> Filtros solo lista Netflix (streaming), no Apple TV / Prime Video (alquiler/compra)
        await page.locator('.tvst-bottom-nav-btn[data-tab="movies"]').click();
        await page.locator('#movies-pending-filters [data-filter-toggle]').click();
        const moviePlatformChips = page.locator('#movies-pending-filters [data-filter-group="platform"] .tvst-filter-chip');
        await expect(moviePlatformChips).toHaveText(['Todas', 'Netflix']);

        // "Solo mis plataformas" (suscrito a Apple TV) no debe incluir películas donde Apple TV es solo alquiler/compra
        await page.locator('#movies-pending-quick-bar [data-my-subs-toggle="1"]').click();
        await expect(page.locator('#movies-pending-list-container .tvst-poster-cell')).toHaveCount(0);
        await page.locator('#movies-pending-quick-bar [data-my-subs-toggle="1"]').click();

        await page.locator('#movies-pending-filters [data-filter-group="platform"] .tvst-filter-chip', { hasText: 'Netflix' }).click();
        await expect(page.locator('#movies-pending-list-container .tvst-poster-cell')).toHaveCount(1);
        await expect(page.locator('#movies-pending-list-container .tvst-poster-cell[data-tmdb-id="501"]')).toBeVisible();

        // 2. Perfil -> Series y Películas solo listan plataformas con streaming y filtran excluyendo alquiler/compra
        await page.locator('.tvst-bottom-nav-btn[data-tab="profile"]').click();
        await expect(page.locator('#profile-series-platform option')).toHaveText(['Todas las plataformas', 'Netflix']);
        await page.locator('#profile-series-platform').selectOption('Netflix');
        await expect(page.locator('#profile-series-container .profile-card')).toHaveCount(1);
        await expect(page.locator('#profile-series-container')).toContainText('Serie Streaming Netflix');

        await page.locator('#profile-tab-movies').click();
        await expect(page.locator('#profile-movies-platform option')).toHaveText(['Todas las plataformas', 'Netflix']);
        await page.locator('#profile-movies-platform').selectOption('Netflix');
        await expect(page.locator('#profile-movies-container .profile-card')).toHaveCount(1);
        await expect(page.locator('#profile-movies-container')).toContainText('Película Streaming Netflix');

        expect(pageErrors).toEqual([]);
    });

    test('renders streaming logo and generic rent/buy corner badges across Series, Movies, and Explore', async ({ page, context }) => {
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));

        await context.route('**/config.js', async (route) => route.fulfill({
            status: 200,
            contentType: 'application/javascript',
            body: 'const CONFIG_TMDB_PROXY = true;\nconst CONFIG_TMDB_CONFIGURED = true;\nconst CONFIG_TMDB_API_KEY = "";\nconst CONFIG_GOOGLE_CLIENT_ID = "";\n',
        }));

        await context.route('**/api/tmdb/**', async (route) => {
            const url = route.request().url();
            if (url.includes('/tv/601/season/1') || url.includes('/tv/602/season/1')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        season_number: 1,
                        episodes: [{ episode_number: 1, name: 'Ep 1', air_date: '2024-01-01', vote_average: 8.0 }],
                    }),
                });
            }
            if (url.includes('/tv/601') || url.includes('/tv/602')) {
                const isFirst = url.includes('/tv/601');
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: isFirst ? 601 : 602,
                        name: isFirst ? 'Serie Streaming' : 'Serie Alquiler',
                        status: 'Returning Series',
                        number_of_seasons: 1,
                        seasons: [{ season_number: 1, episode_count: 1, air_date: '2024-01-01' }],
                    }),
                });
            }
            if (url.includes('/trending/tv/day')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        results: [
                            { id: 951, name: 'Explore Hero Streaming', first_air_date: '2025-02-01', vote_average: 8.6, overview: 'Resumen de prueba.' },
                            { id: 952, name: 'Explore Card RentBuy', first_air_date: '2025-01-15', vote_average: 7.4 },
                        ],
                    }),
                });
            }
            if (url.includes('/tv/951/watch/providers')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        results: {
                            ES: {
                                flatrate: [{ provider_id: 337, provider_name: 'Disney Plus', logo_path: '/dp.png' }],
                                buy: [{ provider_id: 2, provider_name: 'Apple TV', logo_path: '/atv.png' }],
                            },
                        },
                    }),
                });
            }
            if (url.includes('/tv/952/watch/providers')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        results: {
                            ES: {
                                rent: [{ provider_id: 2, provider_name: 'Apple TV', logo_path: '/atv.png' }],
                            },
                        },
                    }),
                });
            }
            return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ results: [] }) });
        });

        await page.addInitScript(() => {
            localStorage.setItem('seenit_data', JSON.stringify({
                preferences: {
                    mySubscriptions: ['Disney+'],
                },
                movies: [
                    {
                        id_tmdb: 501,
                        tipo: 'movie',
                        titulo: 'Película Streaming',
                        estado: 'pending',
                        fecha_estreno: '2024-03-10',
                        watch_providers: [
                            { provider_id: 8, provider_name: 'Netflix', logo_path: '/nf.png', types: ['flatrate'] },
                            { provider_id: 2, provider_name: 'Apple TV', logo_path: '/atv.png', types: ['rent'] },
                        ],
                        updatedAt: '2026-05-01T10:00:00.000Z',
                    },
                    {
                        id_tmdb: 502,
                        tipo: 'movie',
                        titulo: 'Película Solo Alquiler',
                        estado: 'pending',
                        fecha_estreno: '2024-04-12',
                        watch_providers: [
                            { provider_id: 2, provider_name: 'Apple TV', logo_path: '/atv.png', types: ['rent', 'buy'] },
                        ],
                        updatedAt: '2026-05-01T10:00:00.000Z',
                    },
                ],
                shows: [
                    {
                        id_tmdb: 601,
                        tipo: 'tv',
                        titulo: 'Serie Streaming',
                        estado: 'watching',
                        capitulos_vistos: [],
                        capitulos_saltados: [],
                        temporadas: [{ numero: 1, especial: false, episodio_count: 1 }],
                        episodios_emitidos: 1,
                        episodios_vistos_count: 0,
                        watch_providers: [
                            { provider_id: 337, provider_name: 'Disney Plus', logo_path: '/dp.png', types: ['flatrate'] },
                        ],
                        updatedAt: '2026-05-01T10:00:00.000Z',
                    },
                    {
                        id_tmdb: 602,
                        tipo: 'tv',
                        titulo: 'Serie Alquiler',
                        estado: 'watching',
                        capitulos_vistos: [],
                        capitulos_saltados: [],
                        temporadas: [{ numero: 1, especial: false, episodio_count: 1 }],
                        episodios_emitidos: 1,
                        episodios_vistos_count: 0,
                        watch_providers: [
                            { provider_id: 2, provider_name: 'Apple TV', logo_path: '/atv.png', types: ['buy'] },
                        ],
                        updatedAt: '2026-05-01T10:00:00.000Z',
                    },
                ],
                lists: [],
                selectorItems: [],
                lastModified: '2026-05-01T10:00:00.000Z',
            }));
        });

        await page.goto('/');
        await page.locator('#btn-drive-gate-local').click();

        // 1. Series -> carátula muestra logo streaming en 601 y badge genérico alquiler/compra en 602
        const show601Badge = page.locator('#pending-list-container .tvst-episode-row[data-show-id="601"] [data-provider-badge="streaming"]');
        const show602Badge = page.locator('#pending-list-container .tvst-episode-row[data-show-id="602"] [data-provider-badge="rent-buy"]');
        await expect(show601Badge).toHaveAttribute('data-provider-name', 'Disney+');
        await expect(show601Badge).toHaveClass(/is-subscribed/);
        await expect(show602Badge).toBeVisible();

        // 2. Películas -> carátula muestra logo Netflix en 501 y badge genérico alquiler/compra en 502
        await page.locator('.tvst-bottom-nav-btn[data-tab="movies"]').click();
        const movie501Badge = page.locator('#movies-pending-list-container .tvst-poster-cell[data-tmdb-id="501"] [data-provider-badge="streaming"]');
        const movie502Badge = page.locator('#movies-pending-list-container .tvst-poster-cell[data-tmdb-id="502"] [data-provider-badge="rent-buy"]');
        await expect(movie501Badge).toHaveAttribute('data-provider-name', 'Netflix');
        await expect(movie502Badge).toBeVisible();

        // 3. Explorar -> hidrata badges en segundo plano para Hero (#1) y tarjeta grid (#2) sin colisión
        await page.locator('.tvst-bottom-nav-btn[data-tab="explore"]').click();
        const exploreHeroBadge = page.locator('#search-results .tvst-trending-hero [data-provider-badge="streaming"]');
        const exploreCardBadge = page.locator('#search-results .tvst-trending-card [data-provider-badge="rent-buy"]');
        await expect(exploreHeroBadge).toHaveAttribute('data-provider-name', 'Disney+');
        await expect(exploreHeroBadge).toHaveClass(/is-subscribed/);
        await expect(exploreCardBadge).toBeVisible();

        const noOverlap = await page.evaluate(() => {
            const card = document.querySelector('#search-results .tvst-trending-card');
            const badge = card?.querySelector('.tvst-poster-provider');
            const metaText = card?.querySelector('.tvst-trending-poster-meta span');
            if (!badge || !metaText) return false;
            const br = badge.getBoundingClientRect();
            const mr = metaText.getBoundingClientRect();
            return br.bottom <= mr.top + 1;
        });
        expect(noOverlap).toBe(true);

        expect(pageErrors).toEqual([]);
    });

    test('unifies grouped Profile platform lists, filters instantaneously, and fixes Explore movie discover filters', async ({ page, context }) => {
        const pageErrors = [];
        const discoverRequests = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));

        await context.route('**/config.js', async (route) => route.fulfill({
            status: 200,
            contentType: 'application/javascript',
            body: 'const CONFIG_TMDB_PROXY = true;\nconst CONFIG_TMDB_CONFIGURED = true;\nconst CONFIG_TMDB_API_KEY = "";\nconst CONFIG_GOOGLE_CLIENT_ID = "";\n',
        }));

        await context.route('**/api/tmdb/**', async (route) => {
            const url = route.request().url();
            if (url.includes('/genre/tv/list')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        genres: [
                            { id: 10759, name: 'Action & Adventure' },
                            { id: 18, name: 'Drama' },
                        ],
                    }),
                });
            }
            if (url.includes('/genre/movie/list')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        genres: [
                            { id: 28, name: 'Action' },
                            { id: 18, name: 'Drama' },
                        ],
                    }),
                });
            }
            if (url.includes('/watch/providers/tv')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        results: [
                            { provider_id: 8, provider_name: 'Netflix' },
                        ],
                    }),
                });
            }
            if (url.includes('/watch/providers/movie')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        results: [
                            { provider_id: 10, provider_name: 'Amazon Video' },
                            { provider_id: 119, provider_name: 'Amazon Prime Video' },
                            { provider_id: 3, provider_name: 'Google Play Movies' },
                            { provider_id: 8, provider_name: 'Netflix' },
                        ],
                    }),
                });
            }
            if (url.includes('/discover/tv')) {
                discoverRequests.push(url);
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        page: 1,
                        total_results: 1,
                        results: [{ id: 801, name: 'Serie Acción TV', first_air_date: '2024-02-01', vote_average: 8.1 }],
                    }),
                });
            }
            if (url.includes('/discover/movie')) {
                discoverRequests.push(url);
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        page: 1,
                        total_results: 1,
                        results: [{ id: 901, title: 'Película Prime Filtrada', release_date: '2024-03-01', vote_average: 7.9 }],
                    }),
                });
            }
            if (url.includes('/trending/tv/day')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({ results: [{ id: 301, name: 'Tendencia TV', first_air_date: '2025-01-01' }] }),
                });
            }
            if (url.includes('/trending/movie/day')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({ results: [{ id: 302, title: 'Tendencia Cine', release_date: '2025-01-01' }] }),
                });
            }
            return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ results: [] }) });
        });

        await page.addInitScript(() => {
            localStorage.setItem('seenit_data', JSON.stringify({
                movies: [
                    {
                        id_tmdb: 501,
                        tipo: 'movie',
                        titulo: 'Película Netflix',
                        estado: 'completed',
                        fecha_estreno: '2024-01-10',
                        watch_providers: [
                            { provider_id: 8, provider_name: 'Netflix', logo_path: '/nf.png', types: ['flatrate'] },
                        ],
                        updatedAt: '2026-05-01T10:00:00.000Z',
                    },
                    {
                        id_tmdb: 502,
                        tipo: 'movie',
                        titulo: 'Película Pluto',
                        estado: 'pending',
                        fecha_estreno: '2024-02-10',
                        watch_providers: [
                            { provider_id: 300, provider_name: 'Pluto TV', logo_path: '/pluto.png', types: ['free'] },
                        ],
                        updatedAt: '2026-05-01T10:00:00.000Z',
                    },
                ],
                shows: [
                    {
                        id_tmdb: 601,
                        tipo: 'tv',
                        titulo: 'Serie Disney Only',
                        estado: 'watching',
                        capitulos_vistos: [],
                        capitulos_saltados: [],
                        temporadas: [{ numero: 1, especial: false, episodio_count: 1 }],
                        episodios_emitidos: 1,
                        episodios_vistos_count: 0,
                        watch_providers: [
                            { provider_id: 337, provider_name: 'Disney Plus', logo_path: '/dp.png', types: ['flatrate'] },
                        ],
                        updatedAt: '2026-05-01T10:00:00.000Z',
                    },
                ],
                lists: [],
                selectorItems: [],
                lastModified: '2026-05-01T10:00:00.000Z',
            }));
        });

        await page.goto('/');
        await page.locator('#btn-drive-gate-local').click();

        // 1. Perfil: Series y Películas muestran EXACTAMENTE la misma lista agrupada unificada
        await page.locator('.tvst-bottom-nav-btn[data-tab="profile"]').click();
        const expectedUnifiedOptions = ['Todas las plataformas', 'Netflix', 'Disney+', 'Otros'];
        await expect(page.locator('#profile-series-platform option')).toHaveText(expectedUnifiedOptions);
        await expect(page.locator('#profile-movies-platform option')).toHaveText(expectedUnifiedOptions);

        // Filtrado instantáneo sin bloquear UI (#loading oculto)
        await page.locator('#profile-tab-movies').click();
        await page.locator('#profile-movies-platform').selectOption('Otros');
        await expect(page.locator('#loading')).toBeHidden();
        await expect(page.locator('#profile-movies-container .profile-card')).toHaveCount(1);
        await expect(page.locator('#profile-movies-container')).toContainText('Película Pluto');

        // 2. Explorar: filtrar en Películas agrupa marcas streaming y remapea género TV -> Cine sin carreras
        await page.locator('.tvst-bottom-nav-btn[data-tab="explore"]').click();
        await page.locator('#explore-filters-toggle').click();
        await page.locator('#explore-filter-genre').selectOption('10759');
        await expect(page.locator('#search-results')).toContainText('Serie Acción TV');

        await page.locator('#explore-trending-tab-movie').click();
        // Género 10759 (Acción y Aventura) debe haberse remapeado automáticamente a 28 (Acción) antes de /discover/movie
        await expect(page.locator('#explore-filter-genre')).toHaveValue('28');
        await expect(page.locator('#search-results')).toContainText('Película Prime Filtrada');

        // Google Play Movies excluido; Amazon Prime Video + Amazon Video agrupados en Prime Video (value=119)
        await expect(page.locator('#explore-filter-platform option[value="3"]')).toHaveCount(0);
        await expect(page.locator('#explore-filter-platform option[value="119"]')).toHaveText('Prime Video');

        await page.locator('#explore-filter-platform').selectOption('119');
        await expect(page.locator('#search-results')).toContainText('Película Prime Filtrada');

        const lastMovieDiscover = discoverRequests.filter(u => u.includes('/discover/movie')).pop() || '';
        expect(lastMovieDiscover).toContain('with_genres=28');
        expect(decodeURIComponent(lastMovieDiscover)).toContain('with_watch_providers=10|119');

        expect(pageErrors).toEqual([]);
    });

    test('bypasses drive gate when cached Drive connection exists and switches Google account cleanly', async ({ page, context }) => {
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));

        await context.route('**/config.js', async (route) => route.fulfill({
            status: 200,
            contentType: 'application/javascript',
            body: 'const CONFIG_TMDB_PROXY = true;\nconst CONFIG_TMDB_CONFIGURED = true;\nconst CONFIG_GOOGLE_CLIENT_ID = "test-client-id.apps.googleusercontent.com";\n',
        }));

        await context.route('https://accounts.google.com/gsi/client', async (route) => route.fulfill({
            status: 200,
            contentType: 'application/javascript',
            body: `
                window.__gisPrompts = [];
                window.google = {
                    accounts: {
                        oauth2: {
                            initTokenClient: (cfg) => ({
                                requestAccessToken: (opts) => {
                                    window.__gisRequestCalls = (window.__gisRequestCalls || 0) + 1;
                                    window.__gisPrompts.push(opts?.prompt ?? '');
                                    if (opts?.prompt === 'none') {
                                        cfg.error_callback?.({ type: 'interaction_required' });
                                        return;
                                    }
                                    cfg.callback({ access_token: 'token-account-b', expires_in: 3600 });
                                },
                            }),
                            revoke: (_token, cb) => cb?.(),
                        },
                    },
                };
            `,
        }));

        await context.route('https://www.googleapis.com/drive/v3/**', async (route) => {
            const url = route.request().url();
            const auth = route.request().headers().authorization || '';
            if (url.includes('/about')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        user: auth.includes('token-account-b')
                            ? { permissionId: 'uB', emailAddress: 'personaB@example.com', displayName: 'Persona B' }
                            : { permissionId: 'uA', emailAddress: 'personaA@example.com', displayName: 'Persona A' },
                    }),
                });
            }
            if (url.includes('/files?q=')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({ files: [{ id: 'file_b', name: 'tv_showtime_data.json' }] }),
                });
            }
            if (url.includes('/files/file_b?alt=media')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        movies: [
                            {
                                id_tmdb: 777,
                                tipo: 'movie',
                                titulo: 'Película Cuenta B',
                                estado: 'pending',
                                fecha_estreno: '2025-01-01',
                                updatedAt: '2026-06-01T10:00:00.000Z',
                            },
                        ],
                        shows: [],
                        lists: [],
                        lastModified: '2026-06-01T10:00:00.000Z',
                    }),
                });
            }
            return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
        });

        await page.addInitScript(() => {
            localStorage.setItem('seenit_drive_connected', '1');
            localStorage.setItem('seenit_drive_user', JSON.stringify({ id: 'uA', email: 'personaA@example.com', name: 'Persona A' }));
            localStorage.setItem('seenit_drive_token', JSON.stringify({
                accessToken: 'expired-token-a',
                expiresAt: Date.now() - 60_000,
            }));
            localStorage.setItem('seenit_data__uA', JSON.stringify({
                movies: [
                    {
                        id_tmdb: 111,
                        tipo: 'movie',
                        titulo: 'Película Cuenta A',
                        estado: 'pending',
                        fecha_estreno: '2024-01-01',
                        updatedAt: '2026-05-01T10:00:00.000Z',
                    },
                ],
                shows: [],
                lists: [],
                lastModified: '2026-05-01T10:00:00.000Z',
            }));
        });

        await page.goto('/');

        // 1. Se salta el gate inicial automáticamente aunque el token OAuth esté caducado, sin popups automáticos
        await expect(page.locator('#drive-gate')).toBeHidden();
        const bootGisCalls = await page.evaluate(() => window.__gisRequestCalls || 0);
        expect(bootGisCalls).toBe(0);
        await expect(page.locator('#sync-status-banner')).toBeVisible();
        await expect(page.locator('#sync-status-banner-text')).toContainText('Sesión de Drive caducada');

        // Carga los datos cacheados de la Cuenta A
        await page.locator('.tvst-bottom-nav-btn[data-tab="movies"]').click();
        await expect(page.locator('#movies-pending-list-container .tvst-poster-cell[data-tmdb-id="111"]')).toBeVisible();

        // 2. Ajustes muestra Cambiar de cuenta y Desconectar; al cambiar fuerza select_account y carga Cuenta B
        await page.locator('.tvst-bottom-nav-btn[data-tab="settings"]').click();
        await expect(page.locator('#drive-status')).toContainText('personaA@example.com');
        await expect(page.locator('#btn-switch-drive-account')).toBeVisible();
        await expect(page.locator('#btn-disconnect-drive')).toBeVisible();

        await page.locator('#btn-switch-drive-account').click();
        await expect(page.locator('#drive-status')).toContainText('personaB@example.com');
        const prompts = await page.evaluate(() => window.__gisPrompts || []);
        expect(prompts[prompts.length - 1]).toBe('select_account');

        await page.locator('.tvst-bottom-nav-btn[data-tab="movies"]').click();
        await expect(page.locator('#movies-pending-list-container .tvst-poster-cell[data-tmdb-id="777"]')).toBeVisible();
        await expect(page.locator('#movies-pending-list-container .tvst-poster-cell[data-tmdb-id="111"]')).toHaveCount(0);

        expect(pageErrors).toEqual([]);
    });

    test('supports Auto/Light/Dark color mode, tracks OS preference in Auto mode, and adapts gamification & Wrapped', async ({ page }) => {
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));

        // 1. OS en modo claro -> por defecto (Automático) resuelve a claro desde el Gate inicial
        await page.emulateMedia({ colorScheme: 'light' });
        await page.goto('/');

        await expect(page.locator('#drive-gate')).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('data-color-mode', 'light');
        const lightAccent = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--tvst-accent').trim());
        expect(lightAccent.toLowerCase()).toBe('#2563eb');

        // 2. Entrar en local y comprobar selector segmentado en Ajustes -> Preferencias
        await page.locator('#btn-drive-gate-local').click();
        await page.locator('.tvst-bottom-nav-btn[data-tab="settings"]').click();
        await expect(page.locator('.tvst-appearance-segmented')).toBeVisible();
        await expect(page.locator('[data-color-mode-option="auto"]')).toHaveAttribute('aria-checked', 'true');

        // Cambiar OS a oscuro mientras sigue en Automático -> debe cambiar en vivo a oscuro
        await page.emulateMedia({ colorScheme: 'dark' });
        await expect(page.locator('html')).toHaveAttribute('data-color-mode', 'dark');
        const darkAccent = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--tvst-accent').trim());
        expect(darkAccent.toLowerCase()).toBe('#facc15');

        // 3. Seleccionar explícitamente Claro -> persiste aunque OS esté oscuro
        await page.locator('[data-color-mode-option="light"]').click();
        await expect(page.locator('html')).toHaveAttribute('data-color-mode', 'light');
        await expect(page.locator('[data-color-mode-option="light"]')).toHaveAttribute('aria-checked', 'true');
        await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#f4f6fb');
        expect(await page.evaluate(() => localStorage.getItem('seenit_color_mode'))).toBe('light');

        // 3b. El botón "Ver todas" / "Colapsar" de Tema visual de la app en Ajustes expande y colapsa las recompensas
        const settingsRewardsToggle = page.locator('#settings-gamif-rewards-root .tvst-tickets-toggle-btn');
        await expect(settingsRewardsToggle).toBeVisible();
        await expect(settingsRewardsToggle).toHaveAttribute('aria-expanded', 'false');
        const collapsedTileCount = await page.locator('#settings-gamif-rewards-root .tvst-reward-tile').count();
        expect(collapsedTileCount).toBeLessThan(19);
        await settingsRewardsToggle.click();
        await expect(settingsRewardsToggle).toHaveAttribute('aria-expanded', 'true');
        await expect(page.locator('#settings-gamif-rewards-root .tvst-reward-tile')).toHaveCount(19);
        await settingsRewardsToggle.click();
        await expect(settingsRewardsToggle).toHaveAttribute('aria-expanded', 'false');
        await expect(page.locator('#settings-gamif-rewards-root .tvst-reward-tile')).toHaveCount(collapsedTileCount);

        // 4. Perfil -> Logros y Recompensas muestra variantes adaptadas en Claro y abre Estudio Wrapped
        await page.locator('.tvst-bottom-nav-btn[data-tab="profile"]').click();
        await page.locator('#profile-tab-achievements').click();
        await expect(page.locator('#profile-achievements-root')).toContainText('Zafiro Día');

        await page.evaluate(() => window.openWrappedGenerator?.({ focus: 'overview' }));
        await expect(page.locator('#wrapped-modal')).toBeVisible();
        await expect(page.locator('#wrapped-preview-img')).toHaveAttribute('src', /^data:image\/png;base64,/);

        // Cambiar a Oscuro desde API de preferencias mientras Wrapped está abierto también actualiza sin errores
        await page.evaluate(() => window.updatePreference?.('colorMode', 'dark'));
        await expect(page.locator('html')).toHaveAttribute('data-color-mode', 'dark');
        await page.evaluate(() => window.updatePreference?.('colorMode', 'light'));
        await expect(page.locator('html')).toHaveAttribute('data-color-mode', 'light');
        await page.evaluate(() => window.closeWrappedModal?.());

        // 5. Recargar página: sigue arrancando en Claro por preferencia guardada
        await page.reload();
        await expect(page.locator('html')).toHaveAttribute('data-color-mode', 'light');

        expect(pageErrors).toEqual([]);
    });

    test('migrates seeded localStorage library to IndexedDB, prunes bulky localStorage blobs, and reloads from IndexedDB', async ({ page }) => {
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));

        await page.addInitScript(() => {
            if (sessionStorage.getItem('__e2e_idb_seeded')) return;
            sessionStorage.setItem('__e2e_idb_seeded', '1');
            localStorage.setItem('seenit_data', JSON.stringify({
                movies: [
                    {
                        id_tmdb: 550,
                        tipo: 'movie',
                        titulo: 'El club de la lucha',
                        estado: 'pending',
                        fecha_estreno: '1999-10-15',
                        updatedAt: '2026-06-01T12:00:00.000Z',
                    },
                ],
                shows: [],
                lists: [],
                lastModified: '2026-06-01T12:00:00.000Z',
            }));
        });

        await page.goto('/');
        await page.locator('#btn-drive-gate-local').click();

        await page.locator('.tvst-bottom-nav-btn[data-tab="movies"]').click();
        await expect(page.locator('#movies-pending-list-container .tvst-poster-cell[data-tmdb-id="550"]')).toBeVisible();

        // Verifica que localStorage ya no retiene el JSON pesado y que IndexedDB contiene la biblioteca migrada
        const storageState = await page.evaluate(async () => {
            const lsBlob = localStorage.getItem('seenit_data');
            const lsMeta = localStorage.getItem('seenit_idb_meta__seenit_data');
            const idbRecord = await new Promise((resolve) => {
                const req = indexedDB.open('seenit_local_db', 1);
                req.onsuccess = () => {
                    const tx = req.result.transaction('kv', 'readonly');
                    const getReq = tx.objectStore('kv').get('seenit_data');
                    getReq.onsuccess = () => resolve(getReq.result || null);
                    getReq.onerror = () => resolve(null);
                };
                req.onerror = () => resolve(null);
            });
            return { lsBlob, lsMeta, idbMovieCount: idbRecord?.movies?.length || 0 };
        });

        expect(storageState.lsBlob).toBeNull();
        expect(storageState.lsMeta).toBeTruthy();
        expect(storageState.idbMovieCount).toBe(1);

        // Recarga sin volver a sembrar localStorage: debe restaurar directamente desde IndexedDB
        await page.reload();
        await page.locator('#btn-drive-gate-local').click();
        await page.locator('.tvst-bottom-nav-btn[data-tab="movies"]').click();
        await expect(page.locator('#movies-pending-list-container .tvst-poster-cell[data-tmdb-id="550"]')).toBeVisible();
        expect(await page.evaluate(() => localStorage.getItem('seenit_data'))).toBeNull();

        expect(pageErrors).toEqual([]);
    });

    test('silently reconnects expired Drive session on gesture with hint and cached fileId, surviving transient 503', async ({ page, context }) => {
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));

        await context.route('**/config.js', async (route) => route.fulfill({
            status: 200,
            contentType: 'application/javascript',
            body: 'const CONFIG_TMDB_PROXY = true;\nconst CONFIG_TMDB_CONFIGURED = true;\nconst CONFIG_GOOGLE_CLIENT_ID = "test-client-id.apps.googleusercontent.com";\n',
        }));

        await context.route('https://accounts.google.com/gsi/client', async (route) => route.fulfill({
            status: 200,
            contentType: 'application/javascript',
            body: `
                window.__gisRequests = [];
                window.google = {
                    accounts: {
                        oauth2: {
                            initTokenClient: (cfg) => ({
                                requestAccessToken: (opts) => {
                                    window.__gisRequests.push({ prompt: opts?.prompt ?? '', hint: opts?.hint ?? '' });
                                    cfg.callback({ access_token: 'silent-renewed-tok', expires_in: 3600 });
                                },
                            }),
                            revoke: (_token, cb) => cb?.(),
                        },
                    },
                };
            `,
        }));

        let listQueries = 0;
        let patchAttempts = 0;
        await context.route('https://www.googleapis.com/**/drive/v3/**', async (route) => {
            const url = route.request().url();
            const method = route.request().method();
            if (url.includes('/about')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        user: { permissionId: 'u1', emailAddress: 'cine@example.com', displayName: 'Cinéfilo' },
                    }),
                });
            }
            if (url.includes('/files?q=')) {
                listQueries += 1;
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({ files: [{ id: 'cached_file_1', name: 'tv_showtime_data.json' }] }),
                });
            }
            if (url.includes('/files/cached_file_1?alt=media')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        movies: [
                            {
                                id_tmdb: 27205,
                                tipo: 'movie',
                                titulo: 'Origen',
                                estado: 'pending',
                                fecha_estreno: '2010-07-16',
                                updatedAt: '2026-06-01T10:00:00.000Z',
                            },
                        ],
                        shows: [],
                        lists: [],
                        lastModified: '2026-06-01T10:00:00.000Z',
                    }),
                });
            }
            if (method === 'PATCH' && url.includes('/files/cached_file_1')) {
                patchAttempts += 1;
                if (patchAttempts === 1) {
                    return route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
                }
                return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'cached_file_1' }) });
            }
            return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
        });

        await page.addInitScript(() => {
            if (sessionStorage.getItem('__e2e_drive_seeded')) return;
            sessionStorage.setItem('__e2e_drive_seeded', '1');
            localStorage.setItem('seenit_drive_connected', '1');
            localStorage.setItem('seenit_drive_user', JSON.stringify({ id: 'u1', email: 'cine@example.com', name: 'Cinéfilo' }));
            localStorage.setItem('seenit_drive_file_map', JSON.stringify({ u1: 'cached_file_1' }));
            localStorage.setItem('seenit_drive_token', JSON.stringify({
                accessToken: 'expired-tok',
                expiresAt: Date.now() - 60_000,
            }));
        });

        await page.goto('/');
        await expect(page.locator('#drive-gate')).toBeHidden();
        await expect(page.locator('#sync-status-banner')).toBeVisible();
        expect(await page.evaluate(() => window.__gisRequests.length)).toBe(0);

        // Primer gesto real del usuario -> renueva silenciosamente con prompt='none' y hint
        await page.locator('.tvst-bottom-nav-btn[data-tab="movies"]').click();
        await expect(page.locator('#movies-pending-list-container .tvst-poster-cell[data-tmdb-id="27205"]')).toBeVisible();
        await expect(page.locator('#sync-status-banner')).toBeHidden();
        await expect.poll(() => page.evaluate(() => Boolean(window.AppState?.driveLoadOk))).toBe(true);

        const gisRequests = await page.evaluate(() => window.__gisRequests);
        expect(gisRequests).toEqual([{ prompt: 'none', hint: 'cine@example.com' }]);
        expect(listQueries).toBe(0);

        // El primer PATCH sufre 503 transitorio -> reintenta y sincroniza manteniendo estado conectado
        await page.evaluate(() => window.syncToDriveNow?.());
        await expect.poll(() => patchAttempts).toBe(2);
        await expect(page.locator('#sync-status-banner')).toBeHidden();

        expect(pageErrors).toEqual([]);
    });

    test('preserves sibling DOM nodes on episode watch, preserves filter DOM identity, and exposes TMDB SW poster cache', async ({ page, context }) => {
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));

        await context.route('**/config.js', async (route) => route.fulfill({
            status: 200,
            contentType: 'application/javascript',
            body: 'const CONFIG_TMDB_PROXY = true;\nconst CONFIG_TMDB_CONFIGURED = true;\nconst CONFIG_TMDB_API_KEY = "";\nconst CONFIG_GOOGLE_CLIENT_ID = "";\n',
        }));

        await context.route('**/api/tmdb/**', async (route) => {
            const url = route.request().url();
            if (url.includes('/tv/101/season/1')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        season_number: 1,
                        episodes: [
                            { episode_number: 1, name: 'Uno', air_date: '2024-01-01', vote_average: 8.1, vote_count: 80 },
                            { episode_number: 2, name: 'Dos', air_date: '2024-01-08', vote_average: 8.3, vote_count: 85 },
                        ],
                    }),
                });
            }
            if (url.includes('/tv/102/season/1')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        season_number: 1,
                        episodes: [
                            { episode_number: 1, name: 'Alfa', air_date: '2024-01-02', vote_average: 8.4, vote_count: 90 },
                        ],
                    }),
                });
            }
            if (url.includes('/tv/101')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: 101,
                        name: 'Serie Uno',
                        status: 'Returning Series',
                        number_of_seasons: 1,
                        seasons: [{ season_number: 1, episode_count: 2, air_date: '2024-01-01' }],
                    }),
                });
            }
            if (url.includes('/tv/102')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: 102,
                        name: 'Serie Dos',
                        status: 'Returning Series',
                        number_of_seasons: 1,
                        seasons: [{ season_number: 1, episode_count: 1, air_date: '2024-01-02' }],
                    }),
                });
            }
            return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ results: [] }) });
        });

        await page.addInitScript(() => {
            const seeded = {
                movies: [
                    { id_tmdb: 501, tipo: 'movie', titulo: 'Peli A', estado: 'pending', generos: ['Drama'], runtime: 105, updatedAt: '2026-06-01T10:00:00.000Z' },
                    { id_tmdb: 502, tipo: 'movie', titulo: 'Peli B', estado: 'pending', generos: ['Acción'], runtime: 130, updatedAt: '2026-06-01T09:00:00.000Z' },
                ],
                shows: [
                    {
                        id_tmdb: 101,
                        tipo: 'tv',
                        titulo: 'Serie Uno',
                        estado: 'watching',
                        capitulos_vistos: [],
                        capitulos_saltados: [],
                        temporadas: [{ numero: 1, especial: false, cantidad_episodios: 2 }],
                        episodios_emitidos: 2,
                        updatedAt: '2026-06-01T12:00:00.000Z',
                    },
                    {
                        id_tmdb: 102,
                        tipo: 'tv',
                        titulo: 'Serie Dos',
                        estado: 'watching',
                        capitulos_vistos: [],
                        capitulos_saltados: [],
                        temporadas: [{ numero: 1, especial: false, cantidad_episodios: 1 }],
                        episodios_emitidos: 1,
                        updatedAt: '2026-06-01T11:00:00.000Z',
                    },
                ],
                lists: [],
                selectorItems: [],
                lastModified: '2026-06-01T12:00:00.000Z',
            };
            localStorage.setItem('seenit_data', JSON.stringify(seeded));
        });

        await page.goto('/');
        await page.locator('#btn-drive-gate-local').click();

        const row101 = page.locator('#pending-list-container .tvst-episode-row[data-show-id="101"]');
        const row102 = page.locator('#pending-list-container .tvst-episode-row[data-show-id="102"]');
        await expect(row101).toBeVisible();
        await expect(row102).toBeVisible();

        // Guardar referencia exacta al nodo DOM hermano (Serie Dos) antes de marcar episodio en Serie Uno
        await page.evaluate(() => {
            window.__preservedSiblingRow = document.querySelector('#pending-list-container .tvst-episode-row[data-show-id="102"]');
        });

        await row101.locator('.tvst-check-btn').click();
        await expect(row101).toContainText('T01 | E02');

        const isSameNode = await page.evaluate(() => {
            const current = document.querySelector('#pending-list-container .tvst-episode-row[data-show-id="102"]');
            return Boolean(current && window.__preservedSiblingRow && current === window.__preservedSiblingRow);
        });
        expect(isSameNode).toBe(true);

        // En Películas -> Pendientes, alternar chip de género mantiene la misma instancia DOM de búsqueda y chips
        await page.locator('.tvst-bottom-nav-btn[data-tab="movies"]').click();
        await page.locator('#movies-pending-filters [data-filter-toggle]').click();
        await page.evaluate(() => {
            window.__searchInputRef = document.getElementById('movies-pending-search');
            window.__sortChipRef = document.querySelector('#movies-pending-filters [data-filter-key="sort"][data-filter-value="tmdb"]');
        });

        await page.locator('#movies-pending-filters [data-filter-key="genre"][data-filter-value="Drama"]').click();
        await expect(page.locator('#movies-pending-list-container .tvst-poster-cell')).toHaveCount(1);

        const filterIdentityPreserved = await page.evaluate(() => (
            document.getElementById('movies-pending-search') === window.__searchInputRef
            && document.querySelector('#movies-pending-filters [data-filter-key="sort"][data-filter-value="tmdb"]') === window.__sortChipRef
        ));
        expect(filterIdentityPreserved).toBe(true);

        // Verificar que sw.js contiene la caché LRU de pósters TMDB
        const swText = await page.evaluate(async () => (await fetch('/sw.js')).text());
        expect(swText).toContain('seenit-tmdb-images-v1');
        expect(swText).toContain('CLEAR_TMDB_IMAGE_CACHE');

        expect(pageErrors).toEqual([]);
    });

    test('supports custom tags lifecycle without card clutter, modal header genres with hydration, and interactive movie saga strip', async ({ page, context }) => {
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));

        await context.route('**/config.js', async (route) => route.fulfill({
            status: 200,
            contentType: 'application/javascript',
            body: 'const CONFIG_TMDB_PROXY = true;\nconst CONFIG_TMDB_CONFIGURED = true;\nconst CONFIG_TMDB_API_KEY = "";\nconst CONFIG_GOOGLE_CLIENT_ID = "";\n',
        }));

        await context.route('**/api/tmdb/**', async (route) => {
            const url = route.request().url();
            if (url.includes('/collection/10')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: 10,
                        name: 'Trilogía Galáctica',
                        poster_path: '/saga.jpg',
                        parts: [
                            { id: 1003, title: 'Parte III: Horizonte', release_date: '2024-05-10', poster_path: '/p3.jpg', vote_average: 8.3 },
                            { id: 1001, title: 'Parte I: Origen', release_date: '2020-03-01', poster_path: '/p1.jpg', vote_average: 8.6 },
                            { id: 1002, title: 'Parte II: Travesía', release_date: '2022-07-15', poster_path: '/p2.jpg', vote_average: 8.1 },
                        ],
                    }),
                });
            }
            if (url.includes('/movie/1001')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: 1001,
                        title: 'Parte I: Origen',
                        overview: 'Primera entrega de la trilogía.',
                        release_date: '2020-03-01',
                        runtime: 118,
                        vote_average: 8.6,
                        vote_count: 1400,
                        genres: [{ id: 878, name: 'Science Fiction' }, { id: 12, name: 'Adventure' }, { id: 18, name: 'Drama' }],
                        belongs_to_collection: { id: 10, name: 'Trilogía Galáctica', poster_path: '/saga.jpg' },
                        production_countries: [{ iso_3166_1: 'US' }],
                        credits: { cast: [{ id: 11, name: 'Elena Vance', character: 'Capitana' }] },
                        recommendations: { results: [] },
                    }),
                });
            }
            if (url.includes('/movie/1002')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: 1002,
                        title: 'Parte II: Travesía',
                        overview: 'Segunda entrega.',
                        release_date: '2022-07-15',
                        runtime: 124,
                        vote_average: 8.1,
                        vote_count: 900,
                        genres: [{ id: 878, name: 'Science Fiction' }, { id: 28, name: 'Action' }],
                        belongs_to_collection: { id: 10, name: 'Trilogía Galáctica', poster_path: '/saga.jpg' },
                        production_countries: [{ iso_3166_1: 'US' }],
                        credits: { cast: [{ id: 11, name: 'Elena Vance', character: 'Capitana' }] },
                        recommendations: { results: [] },
                    }),
                });
            }
            if (url.includes('/movie/1003')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: 1003,
                        title: 'Parte III: Horizonte',
                        overview: 'Tercera entrega recién añadida.',
                        release_date: '2024-05-10',
                        runtime: 132,
                        vote_average: 8.3,
                        vote_count: 720,
                        genres: [{ id: 878, name: 'Science Fiction' }, { id: 53, name: 'Thriller' }],
                        belongs_to_collection: { id: 10, name: 'Trilogía Galáctica', poster_path: '/saga.jpg' },
                        production_countries: [{ iso_3166_1: 'US' }],
                        credits: { cast: [{ id: 11, name: 'Elena Vance', character: 'Capitana' }] },
                        recommendations: { results: [] },
                    }),
                });
            }
            if (url.includes('/tv/2001/season/1')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        season_number: 1,
                        episodes: [{ episode_number: 1, name: 'Inicio', air_date: '2024-02-01', vote_average: 8.2, vote_count: 60 }],
                    }),
                });
            }
            if (url.includes('/tv/2001')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: 2001,
                        name: 'Crónicas del Norte',
                        overview: 'Serie antigua sin géneros guardados localmente.',
                        first_air_date: '2024-02-01',
                        status: 'Returning Series',
                        number_of_seasons: 1,
                        vote_average: 8.4,
                        vote_count: 350,
                        genres: [{ id: 10765, name: 'Sci-Fi & Fantasy' }, { id: 9648, name: 'Mystery' }],
                        seasons: [{ season_number: 1, episode_count: 1, air_date: '2024-02-01' }],
                        origin_country: ['NO'],
                        credits: { cast: [{ id: 21, name: 'Soren Lind', character: 'Erik' }] },
                        recommendations: { results: [] },
                    }),
                });
            }
            return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ results: [] }) });
        });

        await page.addInitScript(() => {
            const seeded = {
                movies: [
                    {
                        id_tmdb: 1001,
                        tipo: 'movie',
                        titulo: 'Parte I: Origen',
                        estado: 'completed',
                        fecha_visto: '2026-04-10T20:00:00.000Z',
                        fecha_estreno: '2020-03-01',
                        generos: ['Ciencia ficción', 'Aventura', 'Drama'],
                        coleccion: { id: 10, name: 'Trilogía Galáctica', poster: null },
                        paises: ['US'],
                        updatedAt: '2026-06-01T10:00:00.000Z',
                    },
                    {
                        id_tmdb: 1002,
                        tipo: 'movie',
                        titulo: 'Parte II: Travesía',
                        estado: 'pending',
                        fecha_estreno: '2022-07-15',
                        generos: ['Ciencia ficción', 'Acción'],
                        coleccion: { id: 10, name: 'Trilogía Galáctica', poster: null },
                        paises: ['US'],
                        updatedAt: '2026-06-01T09:00:00.000Z',
                    },
                ],
                shows: [
                    {
                        id_tmdb: 2001,
                        tipo: 'tv',
                        titulo: 'Crónicas del Norte',
                        estado: 'watching',
                        capitulos_vistos: [],
                        capitulos_saltados: [],
                        temporadas: [{ numero: 1, especial: false, cantidad_episodios: 1 }],
                        episodios_emitidos: 1,
                        overview: 'Serie antigua sin géneros guardados localmente.',
                        paises: ['NO'],
                        credits: { cast: [{ id: 21, name: 'Soren Lind', character: 'Erik' }] },
                        recommendations: [{ id_tmdb: 99, tipo: 'tv', titulo: 'Otra' }],
                        backdrop: 'https://image.tmdb.org/t/p/w780/bg.jpg',
                        updatedAt: '2026-06-01T08:00:00.000Z',
                    },
                ],
                lists: [],
                selectorItems: [],
                lastModified: '2026-06-01T10:00:00.000Z',
            };
            localStorage.setItem('seenit_data', JSON.stringify(seeded));
        });

        await page.goto('/');
        await page.locator('#btn-drive-gate-local').click();

        // 1. Abrir serie importada/antigua sin géneros -> auto-hidrata desde TMDB y muestra géneros en cabecera
        await page.locator('.tvst-bottom-nav-btn[data-tab="profile"]').click();
        await page.locator('.profile-card[data-profile-card="tv:2001"]').click();
        await expect(page.locator('#modal-hero-genres')).toBeVisible();
        await expect(page.locator('#modal-hero-genres')).toHaveText('Ciencia ficción y Fantasía · Misterio');

        // Añadir etiqueta propia 'Favorita finde' a la serie
        await page.locator('#detail-tag-input').fill('Favorita finde');
        await page.locator('.tvst-tag-add-btn').click();
        await expect(page.locator('#detail-tags-active')).toContainText('Favorita finde');
        await page.locator('#detail-modal .tvst-hero-close').click();

        // Verificar que la tarjeta de Perfil NO muestra etiquetas propias
        await expect(page.locator('.profile-card[data-profile-card="tv:2001"]')).not.toContainText('Favorita finde');

        // Filtrar por etiqueta y buscar por etiqueta en Perfil -> Series
        await page.locator('#profile-series-tag').selectOption('favorita finde');
        await expect(page.locator('.profile-card[data-profile-card="tv:2001"]')).toBeVisible();
        await page.locator('#profile-series-tag').selectOption('all');
        await page.locator('#profile-series-search').fill('Favorita');
        await expect(page.locator('.profile-card[data-profile-card="tv:2001"]')).toBeVisible();

        // 2. Ir a Películas -> Pendientes, abrir Parte II: Travesía (id 1002)
        await page.locator('.tvst-bottom-nav-btn[data-tab="movies"]').click();
        await page.locator('#movies-pending-list-container .tvst-poster-cell[data-tmdb-id="1002"]').click();

        // Cabecera muestra géneros en español
        await expect(page.locator('#modal-hero-genres')).toBeVisible();
        await expect(page.locator('#modal-hero-genres')).toHaveText('Ciencia ficción · Acción');

        // Reutilizar sugerencia 'Favorita finde' y añadir etiqueta exclusiva 'Solo cine'
        await expect(page.locator('#detail-tag-suggestions')).toContainText('Favorita finde');
        await page.locator('#detail-tag-suggestions .tvst-tag-suggestion-btn', { hasText: 'Favorita finde' }).click();
        await expect(page.locator('#detail-tags-active')).toContainText('Favorita finde');

        await page.locator('#detail-tag-input').fill('Solo cine');
        await page.locator('.tvst-tag-add-btn').click();
        await expect(page.locator('#detail-tags-active')).toContainText('Solo cine');

        // 3. Bloque interactivo de Saga ordenado cronológicamente y con progreso 1 de 3 vistas
        const sagaSection = page.locator('.tvst-saga-section');
        await expect(sagaSection).toBeVisible();
        await expect(sagaSection.locator('h3')).toHaveText('Trilogía Galáctica');
        await expect(sagaSection.locator('.tvst-saga-progress')).toHaveText('1 de 3 vistas');

        const sagaPartIds = await sagaSection.locator('.tvst-saga-card').evaluateAll(
            els => els.map(el => el.getAttribute('data-saga-part-id')),
        );
        expect(sagaPartIds).toEqual(['1001', '1002', '1003']);
        await expect(sagaSection.locator('.tvst-saga-card[data-saga-part-id="1001"] .tvst-saga-card-meta')).toContainText('Vista');
        await expect(sagaSection.locator('.tvst-saga-card[data-saga-part-id="1002"] .tvst-saga-card-meta')).toContainText('Pendiente');
        await expect(sagaSection.locator('.tvst-saga-card[data-saga-part-id="1003"] .tvst-saga-card-meta')).toContainText('No añadida');

        // Añadir la tercera parte directamente desde la tira de saga
        await sagaSection.locator('.tvst-saga-card[data-saga-part-id="1003"] .tvst-add-btn').click();
        await expect(sagaSection.locator('.tvst-saga-card[data-saga-part-id="1003"] .tvst-saga-card-meta')).toContainText('Pendiente');

        // Pulsar en Parte I: Origen dentro de la saga para abrir su ficha
        await sagaSection.locator('.tvst-saga-card[data-saga-part-id="1001"]').click();
        await expect(page.locator('#modal-title')).toHaveText('Parte I: Origen');
        await page.locator('#detail-modal .tvst-hero-close').click();

        // 4. Películas -> Pendientes: la carátula NO muestra etiquetas, pero el filtro sí
        await expect(page.locator('#movies-pending-list-container .tvst-poster-cell[data-tmdb-id="1002"]')).not.toContainText('Solo cine');
        await page.locator('#movies-pending-filters [data-filter-toggle]').click();
        await page.locator('#movies-pending-filters [data-filter-key="tag"][data-filter-value="Solo cine"]').click();
        await expect(page.locator('#movies-pending-list-container .tvst-poster-cell')).toHaveCount(1);
        await expect(page.locator('#movies-pending-list-container .tvst-poster-cell[data-tmdb-id="1002"]')).toBeVisible();

        // 5. Eliminar Parte II: Travesía borra su etiqueta exclusiva 'Solo cine' de los filtros y sugerencias
        await page.locator('#movies-pending-list-container .tvst-poster-cell[data-tmdb-id="1002"]').click();
        await page.locator('#modal-hero-actions button[aria-label="Eliminar"]').click();
        await page.locator('#app-dialog-confirm').click();
        await expect(page.locator('#modal-add-bar')).toBeVisible();
        await expect(page.locator('#detail-tags-active')).toHaveCount(0);
        await page.locator('#detail-modal .tvst-hero-close').click();
        await expect(page.locator('#detail-modal')).toBeHidden();

        // El filtro de etiqueta desaparece de Películas y Perfil Películas
        await expect(page.locator('#movies-pending-filters [data-filter-key="tag"][data-filter-value="Solo cine"]')).toHaveCount(0);
        await page.locator('.tvst-bottom-nav-btn[data-tab="profile"]').click();
        await page.locator('#profile-tab-movies').click();
        const profileMovieTagOptions = await page.locator('#profile-movies-tag option').allTextContents();
        expect(profileMovieTagOptions.join(' ')).not.toContain('Solo cine');

        expect(pageErrors).toEqual([]);
    });

    test('phase 4: cross-platform recommendations, selector suggestions, shareable/importable lists & clean detail genres', async ({ page, context }) => {
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));

        await context.route('**/config.js', async (route) => route.fulfill({
            status: 200,
            contentType: 'application/javascript',
            body: 'const CONFIG_TMDB_PROXY = true;\nconst CONFIG_TMDB_CONFIGURED = true;\nconst CONFIG_TMDB_API_KEY = "";\nconst CONFIG_GOOGLE_CLIENT_ID = "";\n',
        }));

        await context.route('**/api/tmdb/**', async (route) => {
            const url = route.request().url();
            if (url.includes('/watch/providers/tv')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        results: [{ provider_id: 8, provider_name: 'Netflix', logo_path: '/nf.png', display_priority: 1 }],
                    }),
                });
            }
            if (url.includes('/genre/tv/list')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({ genres: [{ id: 18, name: 'Drama' }, { id: 80, name: 'Crimen' }] }),
                });
            }
            if (url.includes('/discover/tv')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        page: 1,
                        total_results: 3,
                        results: [
                            {
                                id: 60059,
                                name: 'Better Call Saul',
                                first_air_date: '2015-02-08',
                                vote_average: 8.7,
                                genre_ids: [18, 80],
                                poster_path: '/bcs.jpg',
                            },
                            {
                                id: 60060,
                                name: 'Serie Solo HBO',
                                first_air_date: '2024-04-12',
                                vote_average: 8.5,
                                genre_ids: [18],
                                poster_path: '/hbo.jpg',
                            },
                            {
                                id: 1396,
                                name: 'Breaking Bad',
                                first_air_date: '2008-01-20',
                                vote_average: 8.9,
                                genre_ids: [18, 80],
                                poster_path: '/bb.jpg',
                            },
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
                            {
                                id: 701,
                                name: 'Estreno Trending',
                                first_air_date: '2025-01-10',
                                vote_average: 7.9,
                                genre_ids: [18],
                                poster_path: '/tr.jpg',
                            },
                        ],
                    }),
                });
            }
            if (url.includes('/tv/1396')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: 1396,
                        name: 'Breaking Bad',
                        overview: 'Un profesor de química.',
                        first_air_date: '2008-01-20',
                        vote_average: 8.9,
                        status: 'Ended',
                        number_of_seasons: 1,
                        genres: [{ id: 18, name: 'Drama' }, { id: 80, name: 'Crime' }],
                        seasons: [{ season_number: 1, episode_count: 1, air_date: '2008-01-20' }],
                        recommendations: {
                            results: [
                                {
                                    id: 60059,
                                    name: 'Better Call Saul',
                                    first_air_date: '2015-02-08',
                                    vote_average: 8.7,
                                    genre_ids: [18, 80],
                                    poster_path: '/bcs.jpg',
                                },
                            ],
                        },
                    }),
                });
            }
            if (url.includes('/tv/60060/watch/providers')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        results: {
                            ES: {
                                flatrate: [{ provider_id: 1899, provider_name: 'Max', logo_path: '/max.png' }],
                            },
                        },
                    }),
                });
            }
            if (url.includes('/tv/701/watch/providers')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        results: {
                            ES: {
                                flatrate: [{ provider_id: 149, provider_name: 'Movistar Plus+', logo_path: '/mov.png' }],
                            },
                        },
                    }),
                });
            }
            if (url.includes('/tv/60059/watch/providers')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        results: {
                            ES: {
                                flatrate: [{ provider_id: 8, provider_name: 'Netflix', logo_path: '/nf.png' }],
                            },
                        },
                    }),
                });
            }
            if (url.includes('/tv/60059')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: 60059,
                        name: 'Better Call Saul',
                        overview: 'El ascenso de Jimmy McGill.',
                        first_air_date: '2015-02-08',
                        vote_average: 8.7,
                        status: 'Ended',
                        number_of_seasons: 1,
                        genres: [{ id: 18, name: 'Drama' }, { id: 80, name: 'Crime' }],
                        seasons: [{ season_number: 1, episode_count: 1, air_date: '2015-02-08' }],
                        'watch/providers': {
                            results: {
                                ES: {
                                    flatrate: [{ provider_id: 8, provider_name: 'Netflix', logo_path: '/nf.png' }],
                                },
                            },
                        },
                    }),
                });
            }
            if (url.includes('/tv/702')) {
                return route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        id: 702,
                        name: 'Serie Importada Nueva',
                        overview: 'Nueva serie llegada desde lista compartida.',
                        first_air_date: '2024-03-01',
                        vote_average: 8.2,
                        status: 'Returning Series',
                        number_of_seasons: 1,
                        genres: [{ id: 18, name: 'Drama' }],
                        seasons: [{ season_number: 1, episode_count: 1, air_date: '2024-03-01' }],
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
                        id_tmdb: 1396,
                        tipo: 'tv',
                        titulo: 'Breaking Bad',
                        estado: 'completed',
                        favorito: true,
                        puntuacion: 10,
                        generos: ['Drama', 'Crimen'],
                        recommendations: [
                            { id_tmdb: 60059, tipo: 'tv', titulo: 'Better Call Saul', vote_average: 8.7, generos: ['Drama', 'Crimen'] },
                        ],
                        capitulos_vistos: ['S01E01'],
                        capitulos_saltados: [],
                        temporadas: [{ numero: 1, especial: false, cantidad_episodios: 1 }],
                        episodios_emitidos: 1,
                        updatedAt: '2026-06-01T10:00:00.000Z',
                    },
                ],
                lists: [
                    {
                        id: 'lst_seed_1',
                        name: 'Imprescindibles',
                        tipo: 'tv',
                        itemIds: [1396],
                        coverId: 1396,
                        updatedAt: '2026-06-01T10:00:00.000Z',
                    },
                ],
                selectorItems: [],
                preferences: {
                    mySubscriptions: ['Netflix'],
                    providerCountry: 'ES',
                },
                lastModified: '2026-06-01T10:00:00.000Z',
            };
            localStorage.setItem('seenit_data', JSON.stringify(seeded));
        });

        await page.goto('/');
        await page.locator('#btn-drive-gate-local').click();

        // 1. Ficha muestra géneros en cabecera pero NO debajo de la descripción, y en móvil la nota TMDB va bajo el estado a la derecha sin solapar el botón de cerrar
        await page.locator('.tvst-bottom-nav-btn[data-tab="profile"]').click();
        await page.setViewportSize({ width: 375, height: 812 });
        await page.locator('.profile-card[data-profile-card="tv:1396"]').click();
        await expect(page.locator('#modal-hero-genres')).toHaveText('Drama · Crimen');
        await expect(page.locator('#detail-info-panel .tvst-info-genres-tags')).toHaveCount(0);
        const heroLayoutCheck = await page.evaluate(() => {
            const closeBtn = document.querySelector('#detail-modal .tvst-hero-close');
            const ratingEl = document.getElementById('modal-hero-tmdb-rating');
            const statusEl = document.getElementById('modal-hero-status');
            const genresEl = document.getElementById('modal-hero-genres');
            if (!closeBtn || !ratingEl || !statusEl || !genresEl) return { ok: false, reason: 'missing-el' };
            const closeRect = closeBtn.getBoundingClientRect();
            const ratingRect = ratingEl.getBoundingClientRect();
            const statusRect = statusEl.getBoundingClientRect();
            const genresRect = genresEl.getBoundingClientRect();
            const overlapsClose = !(
                ratingRect.right <= closeRect.left ||
                ratingRect.left >= closeRect.right ||
                ratingRect.bottom <= closeRect.top ||
                ratingRect.top >= closeRect.bottom
            );
            return {
                ok: !overlapsClose
                    && ratingRect.top >= statusRect.bottom - 1
                    && ratingRect.left > genresRect.left
                    && statusRect.left > genresRect.left,
                overlapsClose,
                ratingTop: ratingRect.top,
                statusBottom: statusRect.bottom,
                ratingLeft: ratingRect.left,
                genresLeft: genresRect.left,
            };
        });
        expect(heroLayoutCheck.ok).toBe(true);
        await page.setViewportSize({ width: 1280, height: 720 });
        await page.locator('#detail-modal .tvst-hero-close').click();

        // 2. Explorar muestra «Para ti en tus plataformas» DEBAJO de «Tendencias hoy» y filtrando realmente por plataformas del usuario
        await page.locator('.tvst-bottom-nav-btn[data-tab="explore"]').click();
        const forYouSection = page.locator('#explore-for-you-section');
        await expect(forYouSection).toBeVisible();
        await expect(forYouSection).toContainText('Para ti en tus plataformas');
        await expect(forYouSection).toContainText('Better Call Saul');
        await expect(forYouSection.locator('[data-for-you-id="tv:1396"]')).toHaveCount(0);
        await expect(forYouSection.locator('[data-for-you-id="tv:60060"]')).toHaveCount(0);
        await expect(forYouSection.locator('[data-for-you-id="tv:701"]')).toHaveCount(0);
        await expect(forYouSection.locator('[data-for-you-reason="tv:60059"]')).toContainText('Netflix · Por «Breaking Bad»');
        const bcsBadgeSlot = forYouSection.locator('[data-for-you-id="tv:60059"] .tvst-poster-provider-slot');
        await expect(bcsBadgeSlot).toHaveClass(/is-bottom-left/);
        await expect(bcsBadgeSlot).toHaveClass(/is-compact/);

        const isForYouBelowTrending = await page.evaluate(() => {
            const container = document.getElementById('search-results');
            const trendingHero = container?.querySelector('.tvst-trending-hero');
            const forYou = document.getElementById('explore-for-you-section');
            if (!trendingHero || !forYou) return false;
            return Boolean(trendingHero.compareDocumentPosition(forYou) & Node.DOCUMENT_POSITION_FOLLOWING);
        });
        expect(isForYouBelowTrending).toBe(true);

        // 3. Perfil -> Selector -> «Recomendadas» permite añadir recomendación al pool
        await page.locator('.tvst-bottom-nav-btn[data-tab="profile"]').click();
        await page.locator('#profile-tab-picker').click();
        await page.locator('#picker-quick-recs-btn').click();
        await expect(page.locator('#picker-suggestions-wrap')).toContainText('Better Call Saul');
        await page.locator('#picker-suggestions-wrap .tvst-picker-sugg-card', { hasText: 'Better Call Saul' }).click();
        await expect(page.locator('#picker-pool-grid')).toContainText('Better Call Saul');

        // 4. Listas: compartir enlace + importar desde JSON con vista previa
        await page.locator('#profile-tab-series').click();
        await page.locator('#profile-series-lists .tvst-list-banner').first().click();
        await expect(page.locator('#list-modal')).toBeVisible();
        await expect(page.locator('#list-modal .tvst-list-action-btn', { hasText: 'Compartir enlace' })).toBeVisible();
        await page.locator('#list-modal .tvst-hero-close').click();

        await page.locator('#profile-series-content .tvst-lists-import-btn').click();
        await expect(page.locator('#shared-list-modal')).toBeVisible();
        const sharedJsonPayload = JSON.stringify({
            format: 'seenit-list-v1',
            list: {
                name: 'Joyas compartidas',
                tipo: 'tv',
                coverId: 702,
                items: [
                    { id_tmdb: 1396, tipo: 'tv', titulo: 'Breaking Bad' },
                    { id_tmdb: 702, tipo: 'tv', titulo: 'Serie Importada Nueva' },
                ],
            },
        });
        await page.locator('#shared-list-paste-input').fill(sharedJsonPayload);
        await page.locator('#shared-list-preview-btn').click();

        await expect(page.locator('#shared-list-modal')).toContainText('Joyas compartidas');
        await expect(page.locator('#shared-list-modal .tvst-shared-list-item-row[data-shared-tmdb-id="1396"]')).toContainText('En tu lista');
        await expect(page.locator('#shared-list-modal .tvst-shared-list-item-row[data-shared-tmdb-id="702"]')).toContainText('+ Nuevo');

        await page.locator('#shared-list-confirm-import-btn').click();
        await expect(page.locator('#shared-list-modal')).toBeHidden();
        await expect(page.locator('#profile-series-lists')).toContainText('Joyas compartidas');
        await expect(page.locator('#profile-series-container')).toContainText('Serie Importada Nueva');

        // 5. Enlace directo #share-list=<token> abre la vista previa al entrar
        const token = await page.evaluate(async () => {
            const payload = { v: 1, n: 'Maratón directo', t: 'tv', items: [[60059, 'Better Call Saul']] };
            const raw = JSON.stringify(payload);
            const bytes = new TextEncoder().encode(raw);
            let bin = '';
            bytes.forEach((b) => { bin += String.fromCharCode(b); });
            return `u.${btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
        });
        await page.goto(`/#share-list=${token}`);
        await expect(page.locator('#shared-list-modal')).toBeVisible();
        await expect(page.locator('#shared-list-modal')).toContainText('Maratón directo');
        await expect(page.locator('#shared-list-modal')).toContainText('Better Call Saul');

        expect(pageErrors).toEqual([]);
    });
});


