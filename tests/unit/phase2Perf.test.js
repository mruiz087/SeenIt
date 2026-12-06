import { describe, it, expect, beforeEach } from 'vitest';
import { registerAppRuntime } from '../../src/app/runtime.js';
import {
    computeVintageTicketsProgress,
    computeGamificationMetrics,
    computeGamificationSummary,
    invalidateGamificationCache,
    getGamificationMemoStats,
} from '../../src/features/gamification.js';
import { createProviderHydrationQueue } from '../../src/app/provider-queue.js';
import { reconcileKeyedChildren } from '../../src/app/dom-reconcile.js';

function createFakeDomEnvironment() {
    class FakeElement {
        constructor(tagName = 'div', attrs = {}) {
            this.tagName = tagName.toUpperCase();
            this.attrs = new Map(Object.entries(attrs));
            this.children = [];
            this.parentNode = null;
            this.ownerDocument = doc;
            this.textContent = '';
        }
        getAttribute(name) {
            return this.attrs.has(name) ? this.attrs.get(name) : null;
        }
        setAttribute(name, val) {
            this.attrs.set(name, String(val));
        }
        appendChild(child) {
            if (child._isFragment) {
                for (const c of [...child.children]) {
                    this.appendChild(c);
                }
                child.children.length = 0;
                return child;
            }
            if (child.parentNode) child.remove();
            child.parentNode = this;
            this.children.push(child);
            return child;
        }
        insertBefore(newChild, refChild) {
            if (newChild.parentNode) {
                const prevIdx = newChild.parentNode.children.indexOf(newChild);
                if (prevIdx >= 0) newChild.parentNode.children.splice(prevIdx, 1);
            }
            newChild.parentNode = this;
            if (!refChild) {
                this.children.push(newChild);
                return newChild;
            }
            const idx = this.children.indexOf(refChild);
            if (idx < 0) {
                this.children.push(newChild);
            } else {
                this.children.splice(idx, 0, newChild);
            }
            return newChild;
        }
        replaceChild(nextEl, oldEl) {
            const idx = this.children.indexOf(oldEl);
            if (idx >= 0) {
                oldEl.parentNode = null;
                nextEl.parentNode = this;
                this.children[idx] = nextEl;
            }
            return oldEl;
        }
        replaceChildren(...nodes) {
            for (const c of this.children) c.parentNode = null;
            this.children = [];
            for (const n of nodes) this.appendChild(n);
        }
        remove() {
            if (!this.parentNode) return;
            const idx = this.parentNode.children.indexOf(this);
            if (idx >= 0) this.parentNode.children.splice(idx, 1);
            this.parentNode = null;
        }
        set innerHTML(val) {
            const raw = String(val || '').trim();
            if (!raw) {
                for (const c of this.children) c.parentNode = null;
                this.children = [];
                this.textContent = '';
                return;
            }
            const tagMatch = raw.match(/^<([a-z0-9-]+)([^>]*)>([\s\S]*)<\/\1>$/i);
            if (tagMatch) {
                const el = new FakeElement(tagMatch[1]);
                el.textContent = tagMatch[3];
                if (this._isTemplateContent) {
                    this.children = [el];
                    return;
                }
                this.replaceChildren(el);
            }
        }
    }

    const doc = {
        createDocumentFragment() {
            const frag = new FakeElement('#fragment');
            frag._isFragment = true;
            return frag;
        },
        createElement(tag) {
            if (tag.toLowerCase() === 'template') {
                const content = new FakeElement('#content');
                content._isTemplateContent = true;
                return {
                    set innerHTML(html) {
                        content.innerHTML = html;
                    },
                    get content() {
                        return {
                            get firstElementChild() {
                                return content.children[0] || null;
                            },
                        };
                    },
                };
            }
            return new FakeElement(tag);
        },
    };

    return {
        doc,
        createContainer: () => new FakeElement('div'),
    };
}

describe('Phase 2: gamification memoization', () => {
    beforeEach(() => {
        invalidateGamificationCache();
        registerAppRuntime({
            AppState: {
                movies: [
                    {
                        id_tmdb: 10,
                        titulo: 'Matrix',
                        estado: 'completed',
                        puntuacion: 9,
                        vote_average: 8.7,
                        runtime: 136,
                        generos: ['Acción', 'Ciencia ficción'],
                        fecha_estreno: '1999-03-31',
                    },
                ],
                shows: [
                    {
                        id_tmdb: 20,
                        titulo: 'Severance',
                        estado: 'watching',
                        capitulos_vistos: ['S01E01', 'S01E02'],
                        capitulos_saltados: [],
                        temporadas: [{ numero: 1, especial: false, episode_count: 9 }],
                        generos: ['Drama'],
                    },
                ],
                lists: [],
                selectorItems: [],
                gamification: {
                    unlockedAchievements: {},
                    counters: {},
                    lastKnownLevel: 1,
                },
                libraryRevision: 1,
            },
            getItemYearString: (m) => String(m?.fecha_estreno || '').slice(0, 4),
            getShowEpisodeRuntimeMinutes: () => 50,
            getLibraryItem: () => null,
        });
    });

    it('reuses memoized results on repeated calls without mutations and invalidates on state change', () => {
        const startStats = getGamificationMemoStats();

        const t1 = computeVintageTicketsProgress();
        const m1 = computeGamificationMetrics();
        const s1 = computeGamificationSummary();

        const t2 = computeVintageTicketsProgress();
        const m2 = computeGamificationMetrics();
        const s2 = computeGamificationSummary();

        expect(t2).toBe(t1);
        expect(m2).toBe(m1);
        expect(s2).toBe(s1);

        const afterHitStats = getGamificationMemoStats();
        expect(afterHitStats.metricsHits).toBe(startStats.metricsHits + 3);
        expect(afterHitStats.summaryHits).toBe(startStats.summaryHits + 1);
        expect(afterHitStats.ticketsHits).toBeGreaterThan(startStats.ticketsHits);

        // Mutar un episodio visto directamente debe invalidar el fingerprint y recalcular métricas/XP
        const rt = registerAppRuntime({});
        rt.AppState.shows[0].capitulos_vistos.push('S01E03');
        const m3 = computeGamificationMetrics();
        const s3 = computeGamificationSummary();

        expect(m3).not.toBe(m1);
        expect(m3.watchedEpisodes).toBe(3);
        expect(s3.totalXp).toBeGreaterThan(s1.totalXp);
    });
});

describe('Phase 2: priority idle provider hydration queue', () => {
    it('deduplicates targets, promotes idle->high, and defers idle slices during recent user activity', async () => {
        const fetched = [];
        let fakeNow = 10_000;
        let scheduledIdleCb = null;
        let online = true;
        let saveData = false;

        const queue = createProviderHydrationQueue({
            highBatchSize: 4,
            highConcurrency: 2,
            idleBatchSize: 2,
            idleConcurrency: 1,
            idleCooldownMs: 650,
            isOnline: () => online,
            isSaveData: () => saveData,
            now: () => fakeNow,
            requestIdle: (cb) => {
                scheduledIdleCb = cb;
                return 1;
            },
            cancelIdle: () => {
                scheduledIdleCb = null;
            },
            fetchItemProviders: async (target) => {
                fetched.push(target.key);
                return true;
            },
        });

        queue.enqueue([
            { key: 'movie:1', tipo: 'movie', idTmdb: 1 },
            { key: 'movie:2', tipo: 'movie', idTmdb: 2 },
            { key: 'movie:3', tipo: 'movie', idTmdb: 3 },
        ], { priority: 'idle' });

        // Promover movie:2 a high y duplicar movie:2 -> no debe duplicarse
        queue.enqueue([
            { key: 'movie:2', tipo: 'movie', idTmdb: 2 },
            { key: 'movie:2', tipo: 'movie', idTmdb: 2 },
        ], { priority: 'high' });

        expect(queue.getStats()).toEqual({ highQueued: 1, idleQueued: 2, inFlight: 0 });

        // Simular interacción reciente del usuario: el flush high corre, pero idle espera
        queue.markUserActivity();
        await new Promise((r) => setTimeout(r, 40));
        expect(fetched).toEqual(['movie:2']);

        // Forzar ejecución idle mientras user está activo -> no procesa hasta pasar cooldown
        fakeNow += 200;
        if (scheduledIdleCb) await scheduledIdleCb();
        expect(fetched).toEqual(['movie:2']);

        // Pausar en saveData u offline
        fakeNow += 1000;
        saveData = true;
        await queue.flush();
        expect(fetched).toEqual(['movie:2']);

        // Reanudar online y sin saveData tras cooldown
        saveData = false;
        online = true;
        await queue.flush();
        expect(fetched).toEqual(['movie:2', 'movie:1', 'movie:3']);
    });
});

describe('Phase 2: keyed DOM reconciliation', () => {
    it('preserves unchanged sibling DOM nodes while updating, removing, and inserting keyed rows', () => {
        const { createContainer } = createFakeDomEnvironment();
        const container = createContainer();

        const s1 = reconcileKeyedChildren(container, [
            { key: 'p:10:S01E01', sig: 'v1', html: '<article>Show 10</article>' },
            { key: 'p:20:S01E02', sig: 'v1', html: '<article>Show 20</article>' },
            { key: 'p:30:S01E05', sig: 'v1', html: '<article>Show 30</article>' },
        ]);
        expect(s1).toEqual({ reused: 0, updated: 0, inserted: 3, removed: 0 });

        const refShow10 = container.children[0];
        const refShow30 = container.children[2];

        // Show 20 pasa a S01E03 y entra en historial h:20:S01E02; Show 10 y Show 30 no cambian
        const s2 = reconcileKeyedChildren(container, [
            { key: 'h:20:S01E02', sig: 'hist1', html: '<article>History 20</article>' },
            { key: 'p:10:S01E01', sig: 'v1', html: '<article>Show 10</article>' },
            { key: 'p:20:S01E03', sig: 'v2', html: '<article>Show 20 next</article>' },
            { key: 'p:30:S01E05', sig: 'v1', html: '<article>Show 30</article>' },
        ]);

        expect(s2).toEqual({ reused: 2, updated: 0, inserted: 2, removed: 1 });
        expect(container.children).toHaveLength(4);
        // Las referencias DOM exactas de los nodos no modificados se conservan intactas
        expect(container.children[1]).toBe(refShow10);
        expect(container.children[3]).toBe(refShow30);
    });
});
