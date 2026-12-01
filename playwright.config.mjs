import fs from 'node:fs';
import { defineConfig } from '@playwright/test';

const preinstalledChromeShell = '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell';
const usePreinstalledShell = fs.existsSync(preinstalledChromeShell) && !process.env.PLAYWRIGHT_SKIP_LOCAL_SHELL;

export default defineConfig({
    testDir: './tests/e2e',
    timeout: 30000,
    retries: 0,
    use: {
        baseURL: 'http://127.0.0.1:3100',
        headless: true,
        trace: 'on-first-retry',
        ...(usePreinstalledShell
            ? { launchOptions: { executablePath: preinstalledChromeShell } }
            : {}),
    },
    webServer: {
        command: 'PORT=3100 SERVE_DIST=1 node server.js',
        url: 'http://127.0.0.1:3100/',
        reuseExistingServer: false,
        timeout: 15000,
    },
});
