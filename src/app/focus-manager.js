export const KNOWN_MODAL_IDS = [
    'detail-modal',
    'episode-modal',
    'person-modal',
    'list-modal',
    'list-picker-modal',
    'collectible-modal',
    'wrapped-modal',
    'universal-import-modal',
    'universal-export-modal',
    'selector-winner-modal',
    'app-dialog-modal',
    'episode-rewatch-modal',
    'shared-list-modal',
];

const FOCUSABLE_SELECTOR = [
    'a[href]',
    'area[href]',
    'button:not([disabled])',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    'details > summary',
    '[tabindex]:not([tabindex="-1"])',
    '[contenteditable="true"]',
].join(', ');

const modalStack = [];
const closeHandlers = new Map();
const backgroundRestoreState = new Map();
let managerInitialized = false;
let classObserver = null;
let keydownBound = false;

function isModalHidden(modalEl) {
    if (!modalEl) return true;
    return modalEl.classList.contains('hidden') || modalEl.hasAttribute('hidden');
}

function isElementFocusable(el, modalEl, enforceLayoutRects) {
    if (!el || !modalEl || !modalEl.contains(el)) return false;
    if (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') return false;

    const hiddenAncestor = typeof el.closest === 'function'
        ? el.closest('.hidden, [hidden], [inert], [aria-hidden="true"]')
        : null;
    if (hiddenAncestor && hiddenAncestor !== modalEl && modalEl.contains(hiddenAncestor)) {
        return false;
    }
    if (el.classList?.contains('hidden') || el.hasAttribute('hidden')) return false;

    if (typeof getComputedStyle === 'function') {
        try {
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden') return false;
        } catch (_) {
            /* noop */
        }
    }

    if (enforceLayoutRects && typeof el.getClientRects === 'function') {
        if (el.getClientRects().length === 0) return false;
    }

    return true;
}

export function getFocusableElements(modalEl) {
    if (!modalEl || isModalHidden(modalEl)) return [];
    const enforceLayoutRects = typeof modalEl.getClientRects === 'function'
        && modalEl.getClientRects().length > 0;
    const candidates = [...modalEl.querySelectorAll(FOCUSABLE_SELECTOR)];
    return candidates.filter((el) => isElementFocusable(el, modalEl, enforceLayoutRects));
}

function syncAriaAttributes(modalEl) {
    if (!modalEl) return;
    if (!modalEl.getAttribute('role')) {
        modalEl.setAttribute('role', 'dialog');
    }
    if (!modalEl.getAttribute('aria-modal')) {
        modalEl.setAttribute('aria-modal', 'true');
    }
    if (!modalEl.hasAttribute('tabindex')) {
        modalEl.setAttribute('tabindex', '-1');
    }
}

function setInertState(el, isInert) {
    if (!el) return;
    if (isInert) {
        if (!backgroundRestoreState.has(el)) {
            backgroundRestoreState.set(el, {
                hadAriaHidden: el.hasAttribute('aria-hidden'),
                prevAriaHidden: el.getAttribute('aria-hidden'),
                prevInert: Boolean(el.inert),
            });
        }
        el.setAttribute('aria-hidden', 'true');
        if ('inert' in el) el.inert = true;
        else el.setAttribute('inert', '');
    } else {
        const saved = backgroundRestoreState.get(el);
        if (saved) {
            if (saved.hadAriaHidden && saved.prevAriaHidden !== null) {
                el.setAttribute('aria-hidden', saved.prevAriaHidden);
            } else {
                el.removeAttribute('aria-hidden');
            }
            if ('inert' in el) el.inert = saved.prevInert;
            else if (!saved.prevInert) el.removeAttribute('inert');
            backgroundRestoreState.delete(el);
        } else {
            el.removeAttribute('aria-hidden');
            if ('inert' in el) el.inert = false;
            else el.removeAttribute('inert');
        }
    }
}

function applyStackIsolation() {
    if (typeof document === 'undefined') return;
    const hasOpenModal = modalStack.length > 0;
    const topEntry = hasOpenModal ? modalStack[modalStack.length - 1] : null;

    const appRoot = document.getElementById('app');
    if (appRoot) setInertState(appRoot, hasOpenModal);

    const driveGate = document.getElementById('drive-gate');
    if (driveGate && !driveGate.classList.contains('hidden')) {
        setInertState(driveGate, hasOpenModal);
    }

    for (const id of KNOWN_MODAL_IDS) {
        const el = document.getElementById(id);
        if (!el) continue;
        if (topEntry && topEntry.modalId === id) {
            el.removeAttribute('aria-hidden');
            if ('inert' in el) el.inert = false;
            else el.removeAttribute('inert');
        } else if (modalStack.some((entry) => entry.modalId === id)) {
            el.setAttribute('aria-hidden', 'true');
            if ('inert' in el) el.inert = true;
            else el.setAttribute('inert', '');
        } else {
            el.removeAttribute('aria-hidden');
            if ('inert' in el) el.inert = false;
            else el.removeAttribute('inert');
        }
    }
}

function focusInitialTarget(modalEl, initialFocusEl = null) {
    if (!modalEl || isModalHidden(modalEl)) return;
    if (initialFocusEl && modalEl.contains(initialFocusEl) && isElementFocusable(initialFocusEl, modalEl, false)) {
        try {
            initialFocusEl.focus({ preventScroll: true });
            return;
        } catch (_) {
            /* fallback */
        }
    }
    const autofocusEl = modalEl.querySelector('[autofocus]');
    if (autofocusEl && isElementFocusable(autofocusEl, modalEl, false)) {
        try {
            autofocusEl.focus({ preventScroll: true });
            return;
        } catch (_) {
            /* fallback */
        }
    }
    const focusables = getFocusableElements(modalEl);
    const target = focusables[0] || modalEl;
    if (target && typeof target.focus === 'function') {
        try {
            target.focus({ preventScroll: true });
        } catch (_) {
            target.focus();
        }
    }
}

export function registerModalCloseHandler(modalId, handler) {
    if (!modalId || typeof handler !== 'function') return;
    closeHandlers.set(modalId, handler);
}

export function activateModalFocus(modalId, options = {}) {
    if (typeof document === 'undefined' || !modalId) return null;
    const modalEl = document.getElementById(modalId);
    if (!modalEl || isModalHidden(modalEl)) return null;

    syncAriaAttributes(modalEl);

    if (typeof options.onClose === 'function') {
        closeHandlers.set(modalId, options.onClose);
    }

    const existingIdx = modalStack.findIndex((entry) => entry.modalId === modalId);
    if (existingIdx >= 0) {
        const existing = modalStack[existingIdx];
        if (existingIdx !== modalStack.length - 1) {
            modalStack.splice(existingIdx, 1);
            modalStack.push(existing);
        }
        applyStackIsolation();
        if (options.initialFocusEl || !modalEl.contains(document.activeElement)) {
            focusInitialTarget(modalEl, options.initialFocusEl || null);
        }
        return existing;
    }

    const active = document.activeElement;
    const capturedOpener = options.openerEl
        || (active && active !== document.body && !modalEl.contains(active) ? active : null);

    const entry = {
        modalId,
        modalEl,
        openerEl: capturedOpener,
    };
    modalStack.push(entry);
    applyStackIsolation();

    const moveFocus = () => {
        const top = modalStack[modalStack.length - 1];
        if (!top || top.modalId !== modalId || isModalHidden(modalEl)) return;
        focusInitialTarget(modalEl, options.initialFocusEl || null);
    };
    moveFocus();
    if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => {
            const top = modalStack[modalStack.length - 1];
            if (!top || top.modalId !== modalId || isModalHidden(modalEl)) return;
            if (!modalEl.contains(document.activeElement)) {
                moveFocus();
            }
        });
    }

    return entry;
}

export function deactivateModalFocus(modalId, options = {}) {
    if (typeof document === 'undefined' || !modalId) return;
    const idx = modalStack.findIndex((entry) => entry.modalId === modalId);
    if (idx < 0) {
        applyStackIsolation();
        return;
    }

    const [removed] = modalStack.splice(idx, 1);
    const wasTop = idx === modalStack.length;
    applyStackIsolation();

    if (options.restoreFocus === false || !wasTop) return;

    const target = removed?.openerEl;
    const topAfter = modalStack[modalStack.length - 1];

    if (target && target.isConnected && !target.closest?.('.hidden, [inert], [aria-hidden="true"]')) {
        try {
            target.focus({ preventScroll: true });
            return;
        } catch (_) {
            /* fallback */
        }
    }

    if (topAfter && !isModalHidden(topAfter.modalEl)) {
        focusInitialTarget(topAfter.modalEl);
    }
}

export function getActiveModalStack() {
    return modalStack.map((entry) => entry.modalId);
}

function handleDocumentKeydown(event) {
    if (!modalStack.length) return;
    const top = modalStack[modalStack.length - 1];
    if (!top?.modalEl || isModalHidden(top.modalEl)) {
        deactivateModalFocus(top?.modalId, { restoreFocus: false });
        return;
    }

    if (event.key === 'Escape') {
        if (top.modalId === 'detail-modal') {
            const overflowMenu = document.getElementById('detail-overflow-menu');
            if (overflowMenu && !overflowMenu.classList.contains('hidden')) {
                event.preventDefault();
                event.stopPropagation();
                closeHandlers.get('detail-menu')?.();
                return;
            }
        }
        const closeFn = closeHandlers.get(top.modalId);
        if (typeof closeFn === 'function') {
            event.preventDefault();
            event.stopPropagation();
            closeFn();
        }
        return;
    }

    if (event.key !== 'Tab') return;

    const focusables = getFocusableElements(top.modalEl);
    if (!focusables.length) {
        event.preventDefault();
        top.modalEl.focus({ preventScroll: true });
        return;
    }

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;

    if (!active || !top.modalEl.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus({ preventScroll: true });
        return;
    }

    if (event.shiftKey) {
        if (active === first || active === top.modalEl) {
            event.preventDefault();
            last.focus({ preventScroll: true });
        }
    } else if (active === last) {
        event.preventDefault();
        first.focus({ preventScroll: true });
    }
}

export function initModalFocusManager({ handlers = {} } = {}) {
    if (typeof document === 'undefined') return;

    Object.entries(handlers).forEach(([id, fn]) => {
        registerModalCloseHandler(id, fn);
    });

    if (!keydownBound) {
        document.addEventListener('keydown', handleDocumentKeydown, true);
        keydownBound = true;
    }

    if (typeof MutationObserver === 'function' && !classObserver) {
        classObserver = new MutationObserver((mutations) => {
            for (const mutation of mutations) {
                const target = mutation.target;
                const modalId = target?.id;
                if (!modalId || !KNOWN_MODAL_IDS.includes(modalId)) continue;
                if (isModalHidden(target)) {
                    if (modalStack.some((entry) => entry.modalId === modalId)) {
                        deactivateModalFocus(modalId);
                    }
                } else if (!modalStack.some((entry) => entry.modalId === modalId)) {
                    activateModalFocus(modalId);
                }
            }
        });

        for (const id of KNOWN_MODAL_IDS) {
            const el = document.getElementById(id);
            if (!el) continue;
            syncAriaAttributes(el);
            classObserver.observe(el, { attributes: true, attributeFilter: ['class', 'hidden'] });
            if (!isModalHidden(el)) {
                activateModalFocus(id);
            }
        }
    }

    managerInitialized = true;
}

export function resetModalFocusManagerForTests() {
    while (modalStack.length) {
        const entry = modalStack.pop();
        if (entry?.modalEl) {
            entry.modalEl.removeAttribute('aria-hidden');
            if ('inert' in entry.modalEl) entry.modalEl.inert = false;
        }
    }
    applyStackIsolation();
    closeHandlers.clear();
    if (classObserver) {
        classObserver.disconnect();
        classObserver = null;
    }
    if (keydownBound && typeof document !== 'undefined') {
        document.removeEventListener('keydown', handleDocumentKeydown, true);
        keydownBound = false;
    }
    managerInitialized = false;
}

export function isModalFocusManagerInitialized() {
    return managerInitialized;
}
