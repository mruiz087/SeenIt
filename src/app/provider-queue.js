/**
 * Cola unificada con prioridad e idle scheduling para hidratar plataformas (watch providers)
 * sin competir con la interacción ni reconstruir grillas completas.
 */

export function createProviderHydrationQueue({
    fetchItemProviders,
    onItemHydrated,
    onBatchComplete,
    shouldSkipKey,
    mapPool,
    highBatchSize = 8,
    highConcurrency = 3,
    idleBatchSize = 4,
    idleConcurrency = 2,
    idleCooldownMs = 650,
    idleTimeoutMs = 2000,
    isOnline = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false),
    isSaveData = () => Boolean(typeof navigator !== 'undefined' && navigator.connection?.saveData),
    now = () => Date.now(),
    requestIdle = (cb, timeout) => {
        if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
            return window.requestIdleCallback(cb, { timeout });
        }
        return setTimeout(() => cb({ didTimeout: true, timeRemaining: () => 16 }), 900);
    },
    cancelIdle = (handle) => {
        if (typeof window !== 'undefined' && typeof window.cancelIdleCallback === 'function') {
            window.cancelIdleCallback(handle);
            return;
        }
        clearTimeout(handle);
    },
} = {}) {
    const highQueue = [];
    const idleQueue = [];
    const queuedPriority = new Map();
    const inFlightKeys = new Set();

    let lastActivityAt = 0;
    let highScheduled = false;
    let highRunning = false;
    let idleHandle = null;
    let idleRunning = false;

    const removeFromArrayByKey = (arr, key) => {
        const idx = arr.findIndex(item => item.key === key);
        if (idx >= 0) arr.splice(idx, 1);
    };

    const markUserActivity = () => {
        lastActivityAt = now();
    };

    const isUserRecentlyActive = () => (now() - lastActivityAt) < idleCooldownMs;

    const runMapPool = typeof mapPool === 'function'
        ? mapPool
        : async (items, concurrency, worker) => {
            const limit = Math.max(1, Number(concurrency) || 1);
            let index = 0;
            const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
                while (index < items.length) {
                    const current = items[index++];
                    await worker(current);
                }
            });
            await Promise.all(workers);
        };

    const enqueue = (targets = [], { priority = 'idle' } = {}) => {
        const normalizedPriority = priority === 'high' ? 'high' : 'idle';
        let added = 0;

        for (const target of targets) {
            if (!target || !target.key) continue;
            if (inFlightKeys.has(target.key)) continue;
            if (typeof shouldSkipKey === 'function' && shouldSkipKey(target.key)) continue;

            const existing = queuedPriority.get(target.key);
            if (existing === 'high') continue;
            if (existing === 'idle') {
                if (normalizedPriority === 'high') {
                    removeFromArrayByKey(idleQueue, target.key);
                    queuedPriority.set(target.key, 'high');
                    highQueue.push(target);
                    added += 1;
                }
                continue;
            }

            queuedPriority.set(target.key, normalizedPriority);
            if (normalizedPriority === 'high') {
                highQueue.push(target);
            } else {
                idleQueue.push(target);
            }
            added += 1;
        }

        if (highQueue.length > 0 && !highScheduled && !highRunning) {
            highScheduled = true;
            setTimeout(() => {
                highScheduled = false;
                void processHighQueue();
            }, 24);
        } else if (idleQueue.length > 0 && !idleHandle && !idleRunning) {
            scheduleIdleTick();
        }

        return added;
    };

    const runBatch = async (batch, concurrency, meta) => {
        if (!batch.length || typeof fetchItemProviders !== 'function') return { fetchedCount: 0, tipoSet: new Set() };
        let fetchedCount = 0;
        const tipoSet = new Set();

        await runMapPool(batch, concurrency, async (target) => {
            inFlightKeys.add(target.key);
            try {
                const ok = await fetchItemProviders(target);
                if (ok) {
                    fetchedCount += 1;
                    if (target.tipo) tipoSet.add(target.tipo);
                    await onItemHydrated?.(target);
                }
            } finally {
                inFlightKeys.delete(target.key);
            }
        });

        if (fetchedCount > 0 || meta.forceNotify) {
            await onBatchComplete?.({ fetchedCount, tipoSet, priority: meta.priority });
        }
        return { fetchedCount, tipoSet };
    };

    const processHighQueue = async () => {
        if (highRunning) return;
        if (!isOnline()) return;
        highRunning = true;
        try {
            while (highQueue.length > 0 && isOnline()) {
                const batch = [];
                while (batch.length < highBatchSize && highQueue.length > 0) {
                    const next = highQueue.shift();
                    queuedPriority.delete(next.key);
                    if (typeof shouldSkipKey === 'function' && shouldSkipKey(next.key)) continue;
                    batch.push(next);
                }
                if (batch.length > 0) {
                    await runBatch(batch, highConcurrency, { priority: 'high', forceNotify: false });
                }
            }
        } finally {
            highRunning = false;
            if (highQueue.length > 0 && isOnline() && !highScheduled) {
                highScheduled = true;
                setTimeout(() => {
                    highScheduled = false;
                    void processHighQueue();
                }, 40);
            } else if (idleQueue.length > 0 && !idleHandle && !idleRunning) {
                scheduleIdleTick();
            }
        }
    };

    function scheduleIdleTick(delayOverrideMs = 0) {
        if (idleHandle !== null || idleRunning || idleQueue.length === 0) return;
        if (delayOverrideMs > 0) {
            idleHandle = setTimeout(() => {
                idleHandle = null;
                void processIdleSlice();
            }, delayOverrideMs);
            return;
        }
        idleHandle = requestIdle(() => {
            idleHandle = null;
            void processIdleSlice();
        }, idleTimeoutMs);
    }

    async function processIdleSlice() {
        if (idleRunning || highRunning) {
            if (idleQueue.length > 0) scheduleIdleTick(500);
            return;
        }
        if (idleQueue.length === 0) return;
        if (!isOnline() || isSaveData()) {
            return;
        }
        if (isUserRecentlyActive()) {
            scheduleIdleTick(idleCooldownMs + 80);
            return;
        }

        idleRunning = true;
        try {
            const batch = [];
            while (batch.length < idleBatchSize && idleQueue.length > 0) {
                const next = idleQueue.shift();
                queuedPriority.delete(next.key);
                if (typeof shouldSkipKey === 'function' && shouldSkipKey(next.key)) continue;
                batch.push(next);
            }
            if (batch.length > 0) {
                await runBatch(batch, idleConcurrency, { priority: 'idle', forceNotify: false });
            }
        } finally {
            idleRunning = false;
            if (idleQueue.length > 0 && isOnline() && !isSaveData()) {
                scheduleIdleTick(300);
            }
        }
    }

    const flush = async () => {
        if (idleHandle !== null) {
            cancelIdle(idleHandle);
            idleHandle = null;
        }
        await processHighQueue();
        await processIdleSlice();
    };

    const clear = () => {
        highQueue.length = 0;
        idleQueue.length = 0;
        queuedPriority.clear();
        if (idleHandle !== null) {
            cancelIdle(idleHandle);
            idleHandle = null;
        }
    };

    const getStats = () => ({
        highQueued: highQueue.length,
        idleQueued: idleQueue.length,
        inFlight: inFlightKeys.size,
    });

    return {
        enqueue,
        markUserActivity,
        scheduleIdleTick,
        flush,
        clear,
        getStats,
    };
}
