export const INCREMENTAL_BATCH_SIZE = 40;

const activeControllers = new Map();
let nextGeneration = 0;

export function disconnectIncrementalGrid(key) {
    if (!key) return;
    const entry = activeControllers.get(key);
    if (!entry) return;
    try {
        entry.observer?.disconnect();
    } catch (_) {
        /* noop */
    }
    activeControllers.delete(key);
}

export function renderIncrementalGrid({
    key,
    container,
    items,
    renderBatchHtml,
    emptyHtml = '',
    horizontal = false,
    batchSize = INCREMENTAL_BATCH_SIZE,
    scrollRoot = null,
} = {}) {
    if (key) {
        disconnectIncrementalGrid(key);
    }
    if (!container || typeof renderBatchHtml !== 'function') {
        return { renderedCount: 0, totalCount: 0, hasMore: false };
    }

    const list = Array.isArray(items) ? items : [];
    const totalCount = list.length;
    if (!totalCount) {
        container.innerHTML = emptyHtml || '';
        return { renderedCount: 0, totalCount: 0, hasMore: false };
    }

    const safeBatchSize = Math.max(1, Number(batchSize) || INCREMENTAL_BATCH_SIZE);
    if (totalCount <= safeBatchSize || typeof IntersectionObserver !== 'function') {
        container.innerHTML = renderBatchHtml(list, 0);
        return { renderedCount: totalCount, totalCount, hasMore: false };
    }

    const generation = ++nextGeneration;
    let offset = safeBatchSize;

    const firstBatchHtml = renderBatchHtml(list.slice(0, safeBatchSize), 0);
    const sentinelClass = horizontal
        ? 'tvst-incremental-sentinel is-horizontal'
        : 'tvst-incremental-sentinel';
    container.innerHTML = `${firstBatchHtml}<div class="${sentinelClass}" aria-hidden="true"></div>`;

    const sentinel = container.querySelector('.tvst-incremental-sentinel');
    if (!sentinel) {
        return { renderedCount: offset, totalCount, hasMore: offset < totalCount };
    }

    const resolvedRoot = horizontal
        ? container
        : (scrollRoot !== undefined
            ? scrollRoot
            : (typeof document !== 'undefined' ? document.querySelector('.tvst-main') : null));

    const observer = new IntersectionObserver(
        (entries) => {
            const current = key ? activeControllers.get(key) : null;
            if (key && (!current || current.generation !== generation)) {
                return;
            }
            if (!Array.isArray(entries) || !entries.some((entry) => entry && entry.isIntersecting)) {
                return;
            }
            if (!sentinel.isConnected) {
                if (key) disconnectIncrementalGrid(key);
                return;
            }

            const nextBatch = list.slice(offset, offset + safeBatchSize);
            if (nextBatch.length) {
                sentinel.insertAdjacentHTML('beforebegin', renderBatchHtml(nextBatch, offset));
                offset += nextBatch.length;
            }

            if (offset >= totalCount) {
                if (key) {
                    disconnectIncrementalGrid(key);
                } else {
                    observer.disconnect();
                }
                if (sentinel.isConnected) {
                    sentinel.remove();
                }
                return;
            }

            try {
                observer.unobserve(sentinel);
                observer.observe(sentinel);
            } catch (_) {
                /* noop */
            }
        },
        {
            root: resolvedRoot || null,
            rootMargin: horizontal ? '0px 320px 0px 0px' : '320px 0px',
            threshold: 0,
        },
    );

    if (key) {
        activeControllers.set(key, { observer, generation });
    }
    observer.observe(sentinel);

    return { renderedCount: offset, totalCount, hasMore: offset < totalCount };
}
