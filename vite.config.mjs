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

            const hash = crypto.createHash('sha256');
            const indexPath = path.join(distDir, 'index.html');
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
        },
    };
}

export default defineConfig({
    root: __dirname,
    publicDir: false,
    build: {
        outDir: 'dist',
        emptyOutDir: true,
        target: 'es2022',
        sourcemap: false,
    },
    plugins: [seenitStaticAndSwPlugin()],
});
