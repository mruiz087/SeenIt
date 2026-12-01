import '../app.js';
import '../migration-service.js';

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
