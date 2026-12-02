import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function seenitStaticAndSwPlugin() {
    return {
        name: 'seenit-static-and-sw',
        closeBundle() {
            const distDir = path.join(__dirname, 'dist');
            if (!fs.existsSync(distDir)) return;

            const filesToCopy = [
                'i18n.js',
                'tmdb-service.js',
                'drive-service.js',
                'config.example.js',
                'manifest.json',
            ];
            for (const file of filesToCopy) {
                const src = path.join(__dirname, file);
                if (fs.existsSync(src)) {
                    fs.copyFileSync(src, path.join(distDir, file));
                }
            }

            const iconsSrc = path.join(__dirname, 'icons');
            const iconsDst = path.join(distDir, 'icons');
            if (fs.existsSync(iconsSrc)) {
                fs.cpSync(iconsSrc, iconsDst, { recursive: true });
            }

            const assetsDir = path.join(distDir, 'assets');
            const hashedAssets = fs.existsSync(assetsDir)
                ? fs.readdirSync(assetsDir)
                    .filter(f => f.endsWith('.js') || f.endsWith('.css'))
                    .sort()
                    .map(f => `./assets/${f}`)
                : [];

            const iconFiles = fs.existsSync(iconsDst)
                ? fs.readdirSync(iconsDst)
                    .sort()
                    .map(f => `./icons/${f}`)
                : [];

            const distStaticFiles = [
                './',
                './index.html',
                './manifest.json',
                './i18n.js',
                './drive-service.js',
                './tmdb-service.js',
                ...hashedAssets,
                ...iconFiles,
            ];

            const indexPath = path.join(distDir, 'index.html');
            if (fs.existsSync(indexPath)) {
                let indexHtml = fs.readFileSync(indexPath, 'utf8');
                const updatedHtml = indexHtml.replace(
                    /href="\.\/assets\/manifest-[^"]+\.json"/g,
                    'href="./manifest.json"',
                );
                if (updatedHtml !== indexHtml) {
                    fs.writeFileSync(indexPath, updatedHtml, 'utf8');
                }
            }

            const hash = crypto.createHash('sha256');
            if (fs.existsSync(indexPath)) {
                hash.update(fs.readFileSync(indexPath));
            }
            for (const assetRel of hashedAssets) {
                const full = path.join(distDir, assetRel.replace(/^\.\//, ''));
                if (fs.existsSync(full)) hash.update(fs.readFileSync(full));
            }
            const buildHash = hash.digest('hex').slice(0, 10);

            const swSrcPath = path.join(__dirname, 'sw.js');
            if (fs.existsSync(swSrcPath)) {
                let swContent = fs.readFileSync(swSrcPath, 'utf8');
                swContent = swContent
                    .replace(/const STATIC_CACHE = '[^']+';/, `const STATIC_CACHE = 'seenit-static-${buildHash}';`)
                    .replace(/const DYNAMIC_CACHE = '[^']+';/, `const DYNAMIC_CACHE = 'seenit-dynamic-${buildHash}';`)
                    .replace(/const STATIC_FILES = \[[\s\S]*?\];/, `const STATIC_FILES = ${JSON.stringify(distStaticFiles, null, 4)};`);
                fs.writeFileSync(path.join(distDir, 'sw.js'), swContent, 'utf8');
            }

            const renderStaticLegal = ({ title, heading, subtitle, sections }) => `<!DOCTYPE html>
<html lang="es" class="dark">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${title} · SeenIt</title>
    <meta name="description" content="${subtitle}">
    <meta name="theme-color" content="#070709">
    <link rel="icon" type="image/svg+xml" href="./icons/icon.svg">
    <style>
        :root { color-scheme: dark; }
        * { box-sizing: border-box; }
        body { margin: 0; min-height: 100vh; background: #070709; color: #f4f4f5; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; line-height: 1.6; padding: 2rem 1rem 3rem; }
        main { max-width: 740px; margin: 0 auto; }
        .topbar { display: flex; align-items: center; justify-content: space-between; gap: 1rem; margin-bottom: 1.75rem; padding-bottom: 1rem; border-bottom: 1px solid rgba(255,255,255,0.1); }
        .brand { display: inline-flex; align-items: center; gap: 0.6rem; color: #fff; text-decoration: none; font-weight: 800; font-size: 1.05rem; }
        .brand img { width: 28px; height: 28px; border-radius: 6px; }
        .nav { display: flex; gap: 1rem; font-size: 0.875rem; }
        .nav a { color: #a1a1aa; text-decoration: none; }
        .nav a:hover, .nav a.active { color: #facc15; }
        h1 { font-size: 1.65rem; margin: 0 0 0.45rem; letter-spacing: -0.02em; }
        .subtitle { color: #a1a1aa; margin: 0 0 1.75rem; font-size: 0.95rem; }
        .card { background: #111115; border: 1px solid rgba(255,255,255,0.09); border-radius: 0.9rem; padding: 1.15rem 1.25rem; margin-bottom: 1rem; }
        .card h2 { font-size: 1rem; margin: 0 0 0.55rem; color: #fff; }
        .card p { margin: 0 0 0.55rem; color: #d4d4d8; font-size: 0.92rem; }
        .card p:last-child { margin-bottom: 0; }
        code { background: rgba(255,255,255,0.08); padding: 0.1rem 0.35rem; border-radius: 0.3rem; font-size: 0.85em; }
        footer { margin-top: 2rem; padding-top: 1rem; border-top: 1px solid rgba(255,255,255,0.08); color: #71717a; font-size: 0.82rem; }
    </style>
</head>
<body>
    <main>
        <header class="topbar">
            <a href="./" class="brand"><img src="./icons/icon.svg" alt=""><span>SeenIt</span></a>
            <nav class="nav" aria-label="Navegación legal">
                <a href="./privacidad.html" class="${title === 'Política de Privacidad' ? 'active' : ''}">Privacidad</a>
                <a href="./terminos.html" class="${title === 'Términos de Uso' ? 'active' : ''}">Términos</a>
                <a href="./">Volver a la app</a>
            </nav>
        </header>
        <h1>${heading}</h1>
        <p class="subtitle">${subtitle}</p>
        ${sections.map(s => `<section class="card"><h2>${s.title}</h2>${s.paragraphs.map(p => `<p>${p}</p>`).join('')}</section>`).join('')}
        <footer>Este producto utiliza la API de TMDB, pero no está respaldado ni certificado por TMDB.</footer>
    </main>
</body>
</html>`;

            fs.writeFileSync(path.join(distDir, 'privacidad.html'), renderStaticLegal({
                title: 'Política de Privacidad',
                heading: 'Política de Privacidad',
                subtitle: 'SeenIt es una aplicación gratuita diseñada para proteger tu privacidad sin cuentas centrales ni analíticas.',
                sections: [
                    {
                        title: '1. Almacenamiento local en tu dispositivo',
                        paragraphs: [
                            'Tus series, películas, episodios vistos, puntuaciones, listas y preferencias se guardan localmente en tu navegador (<code>localStorage</code> e <code>IndexedDB</code>).',
                        ],
                    },
                    {
                        title: '2. Sincronización opcional con Google Drive (drive.file)',
                        paragraphs: [
                            'Si conectas Google, SeenIt solicita únicamente el alcance restringido <code>drive.file</code> para respaldar tu archivo <code>tv_showtime_data.json</code> en tu Google Drive personal.',
                        ],
                    },
                ],
            }), 'utf8');

            fs.writeFileSync(path.join(distDir, 'terminos.html'), renderStaticLegal({
                title: 'Términos de Uso',
                heading: 'Términos de Uso y Atribución',
                subtitle: 'Condiciones de uso de SeenIt como herramienta gratuita y no comercial de organización audiovisual.',
                sections: [
                    {
                        title: '1. Proyecto gratuito y no comercial',
                        paragraphs: [
                            'SeenIt se ofrece de forma gratuita y sin publicidad. No aloja ni distribuye contenido audiovisual.',
                        ],
                    },
                    {
                        title: '2. Atribución oficial de TMDB',
                        paragraphs: [
                            '<strong>Este producto utiliza la API de TMDB, pero no está respaldado ni certificado por TMDB.</strong>',
                        ],
                    },
                ],
            }), 'utf8');
        },
    };
}

export default defineConfig({
    root: __dirname,
    base: './',
    publicDir: false,
    build: {
        outDir: 'dist',
        emptyOutDir: true,
        target: 'es2022',
        sourcemap: false,
    },
    plugins: [seenitStaticAndSwPlugin()],
});
