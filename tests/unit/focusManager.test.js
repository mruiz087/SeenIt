import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    activateModalFocus,
    deactivateModalFocus,
    getActiveModalStack,
    getFocusableElements,
    initModalFocusManager,
    resetModalFocusManagerForTests,
} from '../../src/app/focus-manager.js';

function installFakeDocument() {
    const elementsById = new Map();
    const listeners = new Map();

    const makeClassList = (el) => {
        const set = new Set();
        return {
            add: (...tokens) => tokens.forEach((t) => set.add(t)),
            remove: (...tokens) => tokens.forEach((t) => set.delete(t)),
            toggle: (t, force) => {
                if (force === undefined) {
                    if (set.has(t)) set.delete(t);
                    else set.add(t);
                } else if (force) set.add(t);
                else set.delete(t);
            },
            contains: (t) => set.has(t),
        };
    };

    const doc = {
        activeElement: null,
        body: { id: 'body' },
        getElementById: (id) => elementsById.get(id) || null,
        addEventListener: (type, fn) => {
            if (!listeners.has(type)) listeners.set(type, new Set());
            listeners.get(type).add(fn);
        },
        removeEventListener: (type, fn) => {
            listeners.get(type)?.delete(fn);
        },
        dispatchEvent: (event) => {
            for (const fn of listeners.get(event.type) || []) {
                fn(event);
            }
            return !event.defaultPrevented;
        },
    };
    doc.activeElement = doc.body;

    function createEl(id, { tag = 'DIV', focusable = false, hidden = false, parent = null } = {}) {
        const attrs = new Map();
        const children = [];
        const el = {
            id,
            tagName: tag,
            inert: false,
            isConnected: true,
            parentElement: parent,
            children,
            classList: makeClassList(),
            hasAttribute: (k) => attrs.has(k),
            getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
            setAttribute: (k, v) => attrs.set(k, String(v)),
            removeAttribute: (k) => attrs.delete(k),
            focus: () => {
                doc.activeElement = el;
            },
            contains: (other) => {
                let cur = other;
                while (cur) {
                    if (cur === el) return true;
                    cur = cur.parentElement;
                }
                return false;
            },
            closest: (selector) => {
                let cur = el;
                while (cur) {
                    if (selector.includes('.hidden') && cur.classList.contains('hidden')) return cur;
                    if (selector.includes('[inert]') && cur.inert) return cur;
                    if (selector.includes('[aria-hidden="true"]') && cur.getAttribute('aria-hidden') === 'true') return cur;
                    cur = cur.parentElement;
                }
                return null;
            },
            querySelector: (selector) => {
                if (selector === '[autofocus]') {
                    return children.find((c) => c.hasAttribute('autofocus')) || null;
                }
                return null;
            },
            querySelectorAll: () => children.filter((c) => c._focusable),
            getClientRects: () => [],
            _focusable: focusable,
        };
        if (hidden) el.classList.add('hidden');
        if (parent) parent.children.push(el);
        if (id) elementsById.set(id, el);
        return el;
    }

    const app = createEl('app');
    const openDetailBtn = createEl('open-detail-btn', { tag: 'BUTTON', focusable: true, parent: app });
    const detailModal = createEl('detail-modal', { hidden: true });
    const detailClose = createEl('detail-close', { tag: 'BUTTON', focusable: true, parent: detailModal });
    const detailEpBtn = createEl('detail-ep-btn', { tag: 'BUTTON', focusable: true, parent: detailModal });

    const episodeModal = createEl('episode-modal', { hidden: true });
    const epClose = createEl('ep-close', { tag: 'BUTTON', focusable: true, parent: episodeModal });
    const epNote = createEl('ep-note', { tag: 'INPUT', focusable: true, parent: episodeModal });
    const epSave = createEl('ep-save', { tag: 'BUTTON', focusable: true, parent: episodeModal });

    return {
        doc,
        elements: { app, openDetailBtn, detailModal, detailClose, detailEpBtn, episodeModal, epClose, epNote, epSave },
    };
}

function makeKeyEvent(key, { shiftKey = false } = {}) {
    const evt = {
        type: 'keydown',
        key,
        shiftKey,
        defaultPrevented: false,
        stopped: false,
        preventDefault() {
            this.defaultPrevented = true;
        },
        stopPropagation() {
            this.stopped = true;
        },
    };
    return evt;
}

describe('ModalFocusManager', () => {
    let env;

    beforeEach(() => {
        env = installFakeDocument();
        vi.stubGlobal('document', env.doc);
        vi.stubGlobal('getComputedStyle', () => ({ display: 'block', visibility: 'visible' }));
    });

    afterEach(() => {
        resetModalFocusManagerForTests();
        vi.unstubAllGlobals();
    });

    it('traps Tab and Shift+Tab within active modal and returns focus to trigger on close', () => {
        const { doc, elements } = env;
        const closeDetail = vi.fn(() => {
            elements.detailModal.classList.add('hidden');
            deactivateModalFocus('detail-modal');
        });
        initModalFocusManager({
            handlers: { 'detail-modal': closeDetail },
        });

        elements.openDetailBtn.focus();
        expect(doc.activeElement).toBe(elements.openDetailBtn);

        elements.detailModal.classList.remove('hidden');
        activateModalFocus('detail-modal');

        expect(getActiveModalStack()).toEqual(['detail-modal']);
        expect(elements.app.getAttribute('aria-hidden')).toBe('true');
        expect(elements.app.inert).toBe(true);
        expect(doc.activeElement).toBe(elements.detailClose);

        expect(getFocusableElements(elements.detailModal).map((el) => el.id)).toEqual(['detail-close', 'detail-ep-btn']);

        const shiftTab = makeKeyEvent('Tab', { shiftKey: true });
        doc.dispatchEvent(shiftTab);
        expect(shiftTab.defaultPrevented).toBe(true);
        expect(doc.activeElement).toBe(elements.detailEpBtn);

        const forwardTab = makeKeyEvent('Tab', { shiftKey: false });
        doc.dispatchEvent(forwardTab);
        expect(forwardTab.defaultPrevented).toBe(true);
        expect(doc.activeElement).toBe(elements.detailClose);

        const esc = makeKeyEvent('Escape');
        doc.dispatchEvent(esc);
        expect(closeDetail).toHaveBeenCalledTimes(1);
        expect(getActiveModalStack()).toEqual([]);
        expect(elements.app.hasAttribute('aria-hidden')).toBe(false);
        expect(elements.app.inert).toBe(false);
        expect(doc.activeElement).toBe(elements.openDetailBtn);
    });

    it('manages nested modal stacks and closes only top layer on Escape', () => {
        const { doc, elements } = env;
        const closeDetail = vi.fn(() => {
            elements.detailModal.classList.add('hidden');
            deactivateModalFocus('detail-modal');
        });
        const closeEpisode = vi.fn(() => {
            elements.episodeModal.classList.add('hidden');
            deactivateModalFocus('episode-modal');
        });
        initModalFocusManager({
            handlers: {
                'detail-modal': closeDetail,
                'episode-modal': closeEpisode,
            },
        });

        elements.openDetailBtn.focus();
        elements.detailModal.classList.remove('hidden');
        activateModalFocus('detail-modal');

        elements.detailEpBtn.focus();
        elements.episodeModal.classList.remove('hidden');
        activateModalFocus('episode-modal', { initialFocusEl: elements.epNote });

        expect(getActiveModalStack()).toEqual(['detail-modal', 'episode-modal']);
        expect(elements.detailModal.getAttribute('aria-hidden')).toBe('true');
        expect(doc.activeElement).toBe(elements.epNote);

        doc.dispatchEvent(makeKeyEvent('Escape'));
        expect(closeEpisode).toHaveBeenCalledTimes(1);
        expect(closeDetail).not.toHaveBeenCalled();
        expect(getActiveModalStack()).toEqual(['detail-modal']);
        expect(elements.detailModal.hasAttribute('aria-hidden')).toBe(false);
        expect(doc.activeElement).toBe(elements.detailEpBtn);
    });
});
