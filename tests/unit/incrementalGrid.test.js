import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
    INCREMENTAL_BATCH_SIZE,
    disconnectIncrementalGrid,
    renderIncrementalGrid,
} from '../../src/app/incremental-grid.js';

function createFakeContainer() {
    const children = [];
    let htmlValue = '';

    const container = {
        get innerHTML() {
            return htmlValue;
        },
        set innerHTML(val) {
            htmlValue = String(val || '');
            children.length = 0;
            const sentinelMatch = htmlValue.match(/<div class="(tvst-incremental-sentinel[^"]*)"/);
            if (sentinelMatch) {
                const sentinel = {
                    className: sentinelMatch[1],
                    isConnected: true,
                    insertAdjacentHTML(_pos, chunk) {
                        const idx = htmlValue.indexOf('<div class="tvst-incremental-sentinel');
                        if (idx >= 0) {
                            htmlValue = htmlValue.slice(0, idx) + chunk + htmlValue.slice(idx);
                        }
                    },
                    remove() {
                        this.isConnected = false;
                        htmlValue = htmlValue.replace(/<div class="tvst-incremental-sentinel[^"]*" aria-hidden="true"><\/div>/, '');
                    },
                };
                children.push(sentinel);
            }
        },
        querySelector(selector) {
            if (selector === '.tvst-incremental-sentinel') {
                return children.find((c) => c.isConnected && c.className.includes('tvst-incremental-sentinel')) || null;
            }
            return null;
        },
    };
    return container;
}

describe('incremental-grid', () => {
    const createdObservers = [];
    const OriginalIO = globalThis.IntersectionObserver;

    beforeEach(() => {
        createdObservers.length = 0;
        globalThis.IntersectionObserver = class FakeIntersectionObserver {
            constructor(callback, options) {
                this.callback = callback;
                this.options = options;
                this.observed = [];
                this.disconnected = false;
                createdObservers.push(this);
            }
            observe(target) {
                this.observed.push(target);
            }
            unobserve(target) {
                this.observed = this.observed.filter((t) => t !== target);
            }
            disconnect() {
                this.disconnected = true;
                this.observed = [];
            }
            trigger(isIntersecting = true) {
                if (this.disconnected) return;
                this.callback([{ isIntersecting, target: this.observed[0] }]);
            }
        };
    });

    afterEach(() => {
        disconnectIncrementalGrid('test-grid');
        disconnectIncrementalGrid('test-grid-horizontal');
        globalThis.IntersectionObserver = OriginalIO;
    });

    it('renders empty state when items array is empty', () => {
        const container = createFakeContainer();
        const res = renderIncrementalGrid({
            key: 'test-grid',
            container,
            items: [],
            emptyHtml: '<div class="empty">Vacío</div>',
            renderBatchHtml: (batch) => batch.map((n) => `<span>${n}</span>`).join(''),
        });

        expect(res).toEqual({ renderedCount: 0, totalCount: 0, hasMore: false });
        expect(container.innerHTML).toBe('<div class="empty">Vacío</div>');
        expect(createdObservers).toHaveLength(0);
    });

    it('renders lists at or below 40 cards synchronously without an observer', () => {
        const container = createFakeContainer();
        const items = Array.from({ length: INCREMENTAL_BATCH_SIZE }, (_, i) => i + 1);
        const res = renderIncrementalGrid({
            key: 'test-grid',
            container,
            items,
            renderBatchHtml: (batch) => batch.map((n) => `<article data-id="${n}"></article>`).join(''),
        });

        expect(res).toEqual({ renderedCount: 40, totalCount: 40, hasMore: false });
        expect(container.innerHTML.match(/<article/g)).toHaveLength(40);
        expect(createdObservers).toHaveLength(0);
    });

    it('renders 100 items in batches of 40 and removes sentinel on completion', () => {
        const container = createFakeContainer();
        const items = Array.from({ length: 100 }, (_, i) => i + 1);
        const res = renderIncrementalGrid({
            key: 'test-grid',
            container,
            items,
            scrollRoot: null,
            renderBatchHtml: (batch) => batch.map((n) => `<article data-id="${n}"></article>`).join(''),
        });

        expect(res).toEqual({ renderedCount: 40, totalCount: 100, hasMore: true });
        expect(container.innerHTML.match(/<article/g)).toHaveLength(40);
        expect(container.querySelector('.tvst-incremental-sentinel')).not.toBeNull();
        expect(createdObservers).toHaveLength(1);
        expect(createdObservers[0].options.rootMargin).toBe('320px 0px');

        createdObservers[0].trigger(true);
        expect(container.innerHTML.match(/<article/g)).toHaveLength(80);
        expect(createdObservers[0].disconnected).toBe(false);

        createdObservers[0].trigger(true);
        expect(container.innerHTML.match(/<article/g)).toHaveLength(100);
        expect(createdObservers[0].disconnected).toBe(true);
        expect(container.querySelector('.tvst-incremental-sentinel')).toBeNull();
    });

    it('cancels previous observer when re-rendered after filter change and configures horizontal root', () => {
        const container = createFakeContainer();
        const items1 = Array.from({ length: 90 }, (_, i) => i + 1);
        const items2 = Array.from({ length: 50 }, (_, i) => i + 1000);

        renderIncrementalGrid({
            key: 'test-grid-horizontal',
            container,
            items: items1,
            horizontal: true,
            renderBatchHtml: (batch) => batch.map((n) => `<div class="card">${n}</div>`).join(''),
        });
        const firstObserver = createdObservers[0];
        expect(firstObserver.options.root).toBe(container);
        expect(firstObserver.options.rootMargin).toBe('0px 320px 0px 0px');

        renderIncrementalGrid({
            key: 'test-grid-horizontal',
            container,
            items: items2,
            horizontal: true,
            renderBatchHtml: (batch) => batch.map((n) => `<div class="card">${n}</div>`).join(''),
        });

        expect(firstObserver.disconnected).toBe(true);
        expect(createdObservers).toHaveLength(2);
        expect(container.innerHTML.match(/<div class="card">/g)).toHaveLength(40);
        expect(container.innerHTML).not.toContain('>1<');

        createdObservers[1].trigger(true);
        expect(container.innerHTML.match(/<div class="card">/g)).toHaveLength(50);
        expect(createdObservers[1].disconnected).toBe(true);
    });
});
