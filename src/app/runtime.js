/**
 * Shared runtime bridge between core app.js and lazy-loaded feature modules.
 */

const runtimeState = {
    AppState: null,
    UI_ICONS: {},
};

export function registerAppRuntime(bindings = {}) {
    Object.assign(runtimeState, bindings);
    return runtimeState;
}

export function getAppRuntime() {
    return runtimeState;
}
