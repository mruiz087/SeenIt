const express = require('express');
const fs = require('fs');
const path = require('path');

try {
    const envPath = path.join(__dirname, '.env');
    if (typeof process.loadEnvFile === 'function' && fs.existsSync(envPath)) {
        process.loadEnvFile(envPath);
    }
} catch (err) {
    console.warn('[SeenIt] No se pudo cargar .env:', err.message);
}

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const ROOT_DIR = __dirname;
const TMDB_API_BASE = 'https://api.themoviedb.org/3';

const ALLOWED_TMDB_PATH_PATTERNS = [
    /^\/search\/(multi|movie|tv)$/,
    /^\/trending\/(all|movie|tv)\/(day|week)$/,
    /^\/discover\/(movie|tv)$/,
    /^\/genre\/(movie|tv)\/list$/,
    /^\/movie\/\d+$/,
    /^\/movie\/\d+\/videos$/,
    /^\/movie\/\d+\/release_dates$/,
    /^\/movie\/\d+\/watch\/providers$/,
    /^\/collection\/\d+$/,
    /^\/tv\/\d+$/,
    /^\/tv\/\d+\/videos$/,
    /^\/tv\/\d+\/season\/\d+$/,
    /^\/tv\/\d+\/watch\/providers$/,
    /^\/person\/\d+$/,
    /^\/person\/\d+\/combined_credits$/,
    /^\/find\/[A-Za-z0-9._-]+$/,
    /^\/watch\/providers\/(movie|tv)$/,
];

const ALLOWED_TMDB_QUERY_PARAMS = new Set([
    'query',
    'page',
    'include_adult',
    'append_to_response',
    'external_source',
    'language',
    'include_video_language',
    'region',
    'watch_region',
    'with_genres',
    'with_watch_providers',
    'with_watch_monetization_types',
    'vote_average.gte',
    'vote_count.gte',
    'first_air_date_year',
    'primary_release_year',
    'first_air_date.gte',
    'first_air_date.lte',
    'primary_release_date.gte',
    'primary_release_date.lte',
    'sort_by',
]);

const ALLOWED_APPEND_TOKEN_RE = /^(credits|recommendations|videos|watch\/providers|release_dates|translations|season\/\d{1,3})$/;
const TMDB_CACHE_MAX_ENTRIES = 600;
const TMDB_UPSTREAM_TIMEOUT_MS = 12000;
const tmdbResponseCache = new Map();
const tmdbInflightRequests = new Map();

function sanitizeAppendToResponse(rawValue) {
    if (!rawValue) return '';
    const tokens = String(rawValue)
        .split(',')
        .map(t => t.trim())
        .filter(Boolean);
    if (!tokens.length || tokens.length > 25) return null;
    for (const token of tokens) {
        if (!ALLOWED_APPEND_TOKEN_RE.test(token)) return null;
    }
    return [...new Set(tokens)].join(',');
}

function getTmdbCacheTtlMs(endpoint, status, hasSeasonAppend) {
    if (status === 404) return 5 * 60 * 1000;
    if (status !== 200) return 0;
    if (endpoint.startsWith('/search/')) return 5 * 60 * 1000;
    if (endpoint.startsWith('/genre/') || endpoint.startsWith('/watch/providers/')) return 24 * 60 * 60 * 1000;
    if (endpoint.includes('/season/') || hasSeasonAppend) return 30 * 60 * 1000;
    return 15 * 60 * 1000;
}

function getCachedTmdbResponse(cacheKey) {
    const entry = tmdbResponseCache.get(cacheKey);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
        tmdbResponseCache.delete(cacheKey);
        return null;
    }
    tmdbResponseCache.delete(cacheKey);
    tmdbResponseCache.set(cacheKey, entry);
    return entry;
}

function setCachedTmdbResponse(cacheKey, entry) {
    if (tmdbResponseCache.has(cacheKey)) {
        tmdbResponseCache.delete(cacheKey);
    }
    tmdbResponseCache.set(cacheKey, entry);
    while (tmdbResponseCache.size > TMDB_CACHE_MAX_ENTRIES) {
        const oldestKey = tmdbResponseCache.keys().next().value;
        if (oldestKey === undefined) break;
        tmdbResponseCache.delete(oldestKey);
    }
}

function readLocalConfigFallbacks() {
    const localConfigPath = path.join(ROOT_DIR, 'config.js');
    if (!fs.existsSync(localConfigPath)) return {};
    try {
        const content = fs.readFileSync(localConfigPath, 'utf8');
        const extract = (name) => {
            const match = content.match(new RegExp(`const\\s+${name}\\s*=\\s*(['"\`])([^'"\`]*)\\1`));
            return match ? match[2].trim() : '';
        };
        return {
            tmdbKey: extract('CONFIG_TMDB_API_KEY'),
            googleClientId: extract('CONFIG_GOOGLE_CLIENT_ID'),
        };
    } catch (_) {
        return {};
    }
}

function getServerConfig() {
    const fallback = readLocalConfigFallbacks();
    const rawTmdb = String(process.env.TMDB_API_KEY || fallback.tmdbKey || '').trim();
    const rawGoogleClientId = String(process.env.GOOGLE_CLIENT_ID || fallback.googleClientId || '').trim();

    const tmdbKey = rawTmdb && !rawTmdb.includes('tu_api_key') ? rawTmdb : '';
    const googleClientId = rawGoogleClientId && !rawGoogleClientId.includes('tu_client_id') ? rawGoogleClientId : '';

    return { tmdbKey, googleClientId };
}

app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, PUT, DELETE');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');

    if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
    }
    next();
});

app.use((req, res, next) => {
    const reqPath = req.path.toLowerCase();
    if (
        reqPath === '/server.js' ||
        reqPath === '/package.json' ||
        reqPath === '/package-lock.json' ||
        reqPath === '/config.example.js' ||
        reqPath === '/vite.config.mjs' ||
        reqPath === '/vitest.config.mjs' ||
        reqPath === '/playwright.config.mjs' ||
        reqPath.startsWith('/.env') ||
        reqPath.startsWith('/node_modules') ||
        reqPath.startsWith('/tests')
    ) {
        return res.status(404).end();
    }
    next();
});

app.get('/config.js', (req, res) => {
    const { tmdbKey, googleClientId } = getServerConfig();
    res.type('application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    const payload = [
        'const CONFIG_TMDB_PROXY = true;',
        `const CONFIG_TMDB_CONFIGURED = ${JSON.stringify(Boolean(tmdbKey))};`,
        `const CONFIG_GOOGLE_CLIENT_ID = ${JSON.stringify(googleClientId)};`,
    ].join('\n');
    return res.send(payload);
});

app.get(/^\/api\/tmdb(\/.*)$/, async (req, res) => {
    const { tmdbKey } = getServerConfig();
    if (!tmdbKey) {
        return res.status(503).json({ error: 'CONFIG_TMDB_MISSING' });
    }

    const endpoint = req.params[0] || '';
    const isAllowed = ALLOWED_TMDB_PATH_PATTERNS.some((pattern) => pattern.test(endpoint));
    if (!isAllowed) {
        return res.status(400).json({ error: 'Endpoint TMDB no permitido' });
    }

    try {
        const cleanParams = new URLSearchParams();
        let hasSeasonAppend = false;

        for (const [key, value] of Object.entries(req.query || {})) {
            if (!ALLOWED_TMDB_QUERY_PARAMS.has(key)) continue;
            const rawVal = Array.isArray(value) ? value[0] : value;
            if (rawVal == null || rawVal === '') continue;

            if (key === 'append_to_response') {
                const sanitized = sanitizeAppendToResponse(rawVal);
                if (sanitized === null) {
                    return res.status(400).json({ error: 'append_to_response no permitido' });
                }
                if (sanitized) {
                    cleanParams.set(key, sanitized);
                    hasSeasonAppend = sanitized.includes('season/');
                }
            } else {
                cleanParams.set(key, String(rawVal));
            }
        }
        if (!cleanParams.has('language')) {
            cleanParams.set('language', 'es-ES');
        }
        cleanParams.sort();

        const cacheKey = `${endpoint}?${cleanParams.toString()}`;
        const cached = getCachedTmdbResponse(cacheKey);
        if (cached) {
            return res.status(cached.status).type(cached.contentType).send(cached.bodyText);
        }

        let inflight = tmdbInflightRequests.get(cacheKey);
        if (!inflight) {
            const upstreamUrl = new URL(`${TMDB_API_BASE}${endpoint}`);
            for (const [k, v] of cleanParams.entries()) {
                upstreamUrl.searchParams.set(k, v);
            }
            upstreamUrl.searchParams.set('api_key', tmdbKey);

            inflight = (async () => {
                const controller = new AbortController();
                const timer = setTimeout(() => controller.abort(), TMDB_UPSTREAM_TIMEOUT_MS);
                try {
                    const upstreamRes = await fetch(upstreamUrl, { signal: controller.signal });
                    const contentType = upstreamRes.headers.get('content-type') || 'application/json; charset=utf-8';
                    const retryAfter = upstreamRes.headers.get('retry-after');
                    const bodyText = await upstreamRes.text();
                    const result = {
                        status: upstreamRes.status,
                        contentType,
                        retryAfter,
                        bodyText,
                    };
                    const ttlMs = getTmdbCacheTtlMs(endpoint, upstreamRes.status, hasSeasonAppend);
                    if (ttlMs > 0) {
                        setCachedTmdbResponse(cacheKey, {
                            status: upstreamRes.status,
                            contentType,
                            bodyText,
                            expiresAt: Date.now() + ttlMs,
                        });
                    }
                    return result;
                } finally {
                    clearTimeout(timer);
                }
            })().finally(() => {
                tmdbInflightRequests.delete(cacheKey);
            });
            tmdbInflightRequests.set(cacheKey, inflight);
        }

        const result = await inflight;
        if (result.retryAfter) {
            res.setHeader('Retry-After', result.retryAfter);
        }
        return res.status(result.status).type(result.contentType).send(result.bodyText);
    } catch (error) {
        console.error('[SeenIt] Error proxy TMDB:', error?.message || error);
        const status = error?.name === 'AbortError' ? 504 : 502;
        return res.status(status).json({ error: 'Error consultando TMDB' });
    }
});

const ALLOWED_TMDB_IMAGE_SIZES = new Set(['w500', 'w780', 'w1280', 'original']);
const SAFE_TMDB_IMAGE_PATH_RE = /^\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/i;

app.get('/api/tmdb-image', async (req, res) => {
    const rawPath = String(req.query?.path || '').trim();
    const rawSize = String(req.query?.size || 'w1280').trim();
    const size = ALLOWED_TMDB_IMAGE_SIZES.has(rawSize) ? rawSize : 'w1280';

    if (!SAFE_TMDB_IMAGE_PATH_RE.test(rawPath)) {
        return res.status(400).json({ error: 'Ruta de imagen TMDB no válida' });
    }

    const upstreamUrl = `https://image.tmdb.org/t/p/${size}${rawPath}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
        const upstreamRes = await fetch(upstreamUrl, { signal: controller.signal });
        if (!upstreamRes.ok) {
            return res.status(upstreamRes.status).end();
        }
        const contentType = upstreamRes.headers.get('content-type') || 'image/jpeg';
        if (!contentType.startsWith('image/')) {
            return res.status(502).json({ error: 'Tipo de contenido no válido' });
        }
        const buffer = Buffer.from(await upstreamRes.arrayBuffer());
        res.setHeader('Content-Type', contentType);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.setHeader('Access-Control-Allow-Origin', '*');
        return res.send(buffer);
    } catch (error) {
        const status = error?.name === 'AbortError' ? 504 : 502;
        return res.status(status).json({ error: 'No se pudo cargar la imagen' });
    } finally {
        clearTimeout(timer);
    }
});

function renderPublicLegalPage({ title, heading, subtitle, sections }) {
    const sectionsHtml = sections.map((section) => `
        <section class="card">
            <h2>${section.title}</h2>
            ${section.paragraphs.map((p) => `<p>${p}</p>`).join('')}
        </section>
    `).join('');

    return `<!DOCTYPE html>
<html lang="es" class="dark">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${title} · SeenIt</title>
    <meta name="description" content="${subtitle}">
    <meta name="theme-color" content="#070709">
    <link rel="icon" type="image/svg+xml" href="/icons/icon.svg">
    <style>
        :root { color-scheme: dark; }
        * { box-sizing: border-box; }
        body {
            margin: 0;
            min-height: 100vh;
            background: #070709;
            color: #f4f4f5;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            line-height: 1.6;
            padding: 2rem 1rem 3rem;
        }
        main { max-width: 740px; margin: 0 auto; }
        .topbar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 1rem;
            margin-bottom: 1.75rem;
            padding-bottom: 1rem;
            border-bottom: 1px solid rgba(255,255,255,0.1);
        }
        .brand {
            display: inline-flex;
            align-items: center;
            gap: 0.6rem;
            color: #fff;
            text-decoration: none;
            font-weight: 800;
            font-size: 1.05rem;
        }
        .brand img { width: 28px; height: 28px; border-radius: 6px; }
        .nav { display: flex; gap: 1rem; font-size: 0.875rem; }
        .nav a { color: #a1a1aa; text-decoration: none; }
        .nav a:hover, .nav a.active { color: #facc15; }
        h1 { font-size: 1.65rem; margin: 0 0 0.45rem; letter-spacing: -0.02em; }
        .subtitle { color: #a1a1aa; margin: 0 0 1.75rem; font-size: 0.95rem; }
        .card {
            background: #111115;
            border: 1px solid rgba(255,255,255,0.09);
            border-radius: 0.9rem;
            padding: 1.15rem 1.25rem;
            margin-bottom: 1rem;
        }
        .card h2 { font-size: 1rem; margin: 0 0 0.55rem; color: #fff; }
        .card p { margin: 0 0 0.55rem; color: #d4d4d8; font-size: 0.92rem; }
        .card p:last-child { margin-bottom: 0; }
        code {
            background: rgba(255,255,255,0.08);
            padding: 0.1rem 0.35rem;
            border-radius: 0.3rem;
            font-size: 0.85em;
        }
        footer {
            margin-top: 2rem;
            padding-top: 1rem;
            border-top: 1px solid rgba(255,255,255,0.08);
            color: #71717a;
            font-size: 0.82rem;
        }
    </style>
</head>
<body>
    <main>
        <header class="topbar">
            <a href="/" class="brand"><img src="/icons/icon.svg" alt=""><span>SeenIt</span></a>
            <nav class="nav" aria-label="Navegación legal">
                <a href="/privacidad" class="${title === 'Política de Privacidad' ? 'active' : ''}">Privacidad</a>
                <a href="/terminos" class="${title === 'Términos de Uso' ? 'active' : ''}">Términos</a>
                <a href="/">Volver a la app</a>
            </nav>
        </header>
        <h1>${heading}</h1>
        <p class="subtitle">${subtitle}</p>
        ${sectionsHtml}
        <footer>Este producto utiliza la API de TMDB, pero no está respaldado ni certificado por TMDB.</footer>
    </main>
</body>
</html>`;
}

app.get(['/privacidad', '/privacidad.html'], (req, res) => {
    res.type('text/html; charset=utf-8');
    res.send(renderPublicLegalPage({
        title: 'Política de Privacidad',
        heading: 'Política de Privacidad',
        subtitle: 'SeenIt es una aplicación gratuita y sin ánimo de lucro diseñada para proteger tu privacidad sin cuentas centrales ni analíticas.',
        sections: [
            {
                title: '1. Almacenamiento local en tu dispositivo',
                paragraphs: [
                    'Tus series, películas, episodios vistos, puntuaciones, reseñas, listas personalizadas, preferencias y logros se almacenan localmente en tu navegador (<code>localStorage</code> e <code>IndexedDB</code>).',
                    'No existe registro obligatorio ni base de datos central de usuarios en nuestros servidores.',
                ],
            },
            {
                title: '2. Sincronización opcional con Google Drive (drive.file)',
                paragraphs: [
                    'Si decides conectar tu cuenta de Google, SeenIt solicita únicamente el permiso restringido <code>https://www.googleapis.com/auth/drive.file</code> para crear, leer y actualizar su propio archivo de respaldo (<code>tv_showtime_data.json</code>) dentro de tu Google Drive personal.',
                    'SeenIt no tiene acceso al resto de tus archivos de Google Drive, no vende ni comparte tus datos y puedes revocar o desconectar la sesión en cualquier momento desde Ajustes.',
                ],
            },
            {
                title: '3. Proxy efímero de TMDB e imágenes (server.js)',
                paragraphs: [
                    'Para consultar fichas técnicas, calendarios de emisión, reparto y generar imágenes del resumen Wrapped sin exponer credenciales en el navegador, las peticiones al catálogo público de The Movie Database (TMDB) pasan de forma efímera por el proxy <code>server.js</code>.',
                    'El servidor solo aplica caché temporal en memoria sobre respuestas públicas del catálogo de TMDB y no guarda historiales de usuario, perfiles, cookies publicitarias ni herramientas de analítica o seguimiento.',
                ],
            },
            {
                title: '4. Notificaciones y contenido multimedia de terceros',
                paragraphs: [
                    'Las notificaciones de estrenos se programan localmente en tu dispositivo mediante el Service Worker sin servidores push externos ni perfilado.',
                    'Al pulsar «Ver tráiler» en una ficha se carga bajo demanda un reproductor incrustado de YouTube sujeto a las condiciones de Google/YouTube.',
                ],
            },
            {
                title: '5. Portabilidad y borrado',
                paragraphs: [
                    'Puedes exportar toda tu biblioteca en JSON o CSV y eliminar todos tus datos locales (y el archivo sincronizado en Drive si está conectado) en cualquier momento desde Ajustes.',
                ],
            },
        ],
    }));
});

app.get(['/terminos', '/terminos.html'], (req, res) => {
    res.type('text/html; charset=utf-8');
    res.send(renderPublicLegalPage({
        title: 'Términos de Uso',
        heading: 'Términos de Uso y Atribución',
        subtitle: 'Condiciones de uso de SeenIt como herramienta gratuita y no comercial de organización audiovisual.',
        sections: [
            {
                title: '1. Proyecto gratuito y no comercial',
                paragraphs: [
                    'SeenIt se ofrece de forma 100% gratuita, sin publicidad, sin enlaces de afiliación y sin compras ni suscripciones integradas.',
                    'La aplicación no aloja, reproduce ni distribuye películas, series ni archivos multimedia protegidos por derechos de autor.',
                ],
            },
            {
                title: '2. Atribución oficial de TMDB',
                paragraphs: [
                    'Las fichas, sinopsis, imágenes, valoraciones comunitarias, reparto y disponibilidad orientativa por país proceden de The Movie Database (TMDB).',
                    '<strong>Este producto utiliza la API de TMDB, pero no está respaldado ni certificado por TMDB.</strong>',
                ],
            },
            {
                title: '3. Propiedad de los datos del usuario',
                paragraphs: [
                    'El usuario conserva la propiedad y el control completos sobre su biblioteca y copias de seguridad locales o en Google Drive.',
                    'Dado que el modo local depende del almacenamiento del navegador, se recomienda conectar Google Drive o realizar exportaciones periódicas desde Ajustes.',
                ],
            },
        ],
    }));
});

const DIST_DIR = path.join(ROOT_DIR, 'dist');
const USE_DIST = (process.env.NODE_ENV === 'production' || process.env.SERVE_DIST === '1')
    && fs.existsSync(path.join(DIST_DIR, 'index.html'));
const STATIC_DIR = USE_DIST ? DIST_DIR : ROOT_DIR;

app.use('/assets', express.static(path.join(STATIC_DIR, 'assets'), {
    dotfiles: 'ignore',
    maxAge: USE_DIST ? '365d' : 0,
    setHeaders: (res) => {
        if (USE_DIST) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            res.removeHeader('Pragma');
            res.removeHeader('Expires');
        }
    },
}));

app.use(express.static(STATIC_DIR, {
    dotfiles: 'ignore',
    index: 'index.html',
}));

if (require.main === module) {
    app.listen(PORT, HOST, () => {
        console.log(`[SeenIt] Servidor iniciado en http://${HOST}:${PORT}`);
    });
}

module.exports = app;
