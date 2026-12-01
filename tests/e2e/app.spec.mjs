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
});
