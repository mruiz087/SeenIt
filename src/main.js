import './services/tmdb.js';
import './services/drive.js';
import '../app.js';

const startSeenItApp = () => {
    if (typeof globalThis.App?.initApp === 'function') {
        globalThis.App.initApp();
    }
};

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startSeenItApp, { once: true });
} else {
    startSeenItApp();
}
