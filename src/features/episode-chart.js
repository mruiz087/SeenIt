/**
 * Gráfica interactiva de valoraciones por episodio (carga diferida)
 */

import {
    getChartSeasonsForShow as getChartSeasonsForShowCore,
    buildEpisodeChartDataset as buildEpisodeChartDatasetCore,
    buildMonotoneCurvePath,
    formatChartVotes,
} from '../core/episode-chart.js';
import {
    getCachedSeasonDetails,
    getSeasonsBatch,
    seasonPayloadHasRatings,
} from '../services/tmdb.js';
import { getAppRuntime } from '../app/runtime.js';

export function resetEpisodeChartState() {
    const { AppState } = getAppRuntime();
    if (!AppState) return;
    AppState.episodeChartState = {
        showId: null,
        expanded: false,
        selectedSeason: 'all',
        inspectedId: null,
        loading: false,
        error: '',
        touchArmedId: null,
    };
}

export function getEpisodeChartDisplayMode() {
    const rt = getAppRuntime();
    const mode = rt.getPreferences?.()?.episodeRatingsChartDisplay;
    if (mode === 'expanded' || mode === 'hidden') return mode;
    return 'collapsed';
}

export function syncEpisodeChartStateForItem(item, options = {}) {
    const { AppState } = getAppRuntime();
    if (!item || item.tipo !== 'tv') {
        resetEpisodeChartState();
        return AppState.episodeChartState;
    }
    const mode = getEpisodeChartDisplayMode();
    const cur = AppState.episodeChartState || {};
    if (options.forceReset || Number(cur.showId) !== Number(item.id_tmdb)) {
        AppState.episodeChartState = {
            showId: Number(item.id_tmdb),
            expanded: mode === 'expanded',
            selectedSeason: 'all',
            inspectedId: null,
            loading: false,
            error: '',
            touchArmedId: null,
        };
    }
    return AppState.episodeChartState;
}

function getChartSeasonsForShow(item) {
    const rt = getAppRuntime();
    return getChartSeasonsForShowCore(item, Boolean(rt.shouldIncludeSpecials?.()));
}

function checkSeasonsRatingsReady(showId, seasons) {
    return seasons.every((season) => {
        const cached = getCachedSeasonDetails(showId, season.numero);
        return Boolean(cached && seasonPayloadHasRatings(cached));
    });
}

export function refreshEpisodeRatingsChartSection() {
    const rt = getAppRuntime();
    const root = document.getElementById('episode-ratings-chart-root');
    const item = rt.AppState?.selectedItem;
    if (!root || !item || item.tipo !== 'tv') return;
    const scrollWrap = root.querySelector('.tvst-epchart-scroll');
    const prevScrollLeft = scrollWrap ? scrollWrap.scrollLeft : 0;
    root.innerHTML = renderEpisodeRatingsChartSection(item);
    const nextScrollWrap = root.querySelector('.tvst-epchart-scroll');
    if (nextScrollWrap && prevScrollLeft > 0) {
        nextScrollWrap.scrollLeft = prevScrollLeft;
    }
}

export async function ensureEpisodeChartDataLoaded(item, options = {}) {
    const rt = getAppRuntime();
    if (!item || item.tipo !== 'tv') return;
    const showId = Number(item.id_tmdb);
    const seasons = getChartSeasonsForShow(item);
    if (!seasons.length) return;

    const state = syncEpisodeChartStateForItem(item);
    if (!options.force && checkSeasonsRatingsReady(showId, seasons)) {
        state.loading = false;
        state.error = '';
        return;
    }
    if (state.loading) return;

    state.loading = true;
    state.error = '';
    refreshEpisodeRatingsChartSection();

    try {
        const seasonNums = seasons.map(s => Number(s.numero)).filter(n => Number.isFinite(n));
        if (typeof getSeasonsBatch === 'function') {
            await getSeasonsBatch(showId, seasonNums, { requireRatings: true });
        }
        rt.invalidateOrderedEpisodesCache?.(showId, { clearSeasons: false });
        if (rt.AppState?.selectedItem?.tipo === 'tv' && Number(rt.AppState.selectedItem.id_tmdb) === showId) {
            state.loading = false;
            state.error = '';
            refreshEpisodeRatingsChartSection();
        }
    } catch (error) {
        console.warn('[App] Error cargando valoraciones de episodios:', error);
        if (rt.AppState?.selectedItem?.tipo === 'tv' && Number(rt.AppState.selectedItem.id_tmdb) === showId) {
            state.loading = false;
            state.error = 'No se pudieron cargar las calificaciones de TMDB.';
            refreshEpisodeRatingsChartSection();
        }
    }
}

export function toggleEpisodeRatingsChart(showId) {
    const { AppState } = getAppRuntime();
    const item = AppState?.selectedItem;
    if (!item || item.tipo !== 'tv' || Number(item.id_tmdb) !== Number(showId)) return;
    const state = syncEpisodeChartStateForItem(item);
    state.expanded = !state.expanded;
    state.touchArmedId = null;
    if (state.expanded) {
        const seasons = getChartSeasonsForShow(item);
        if (seasons.length && !checkSeasonsRatingsReady(Number(showId), seasons)) {
            void ensureEpisodeChartDataLoaded(item);
        }
    }
    refreshEpisodeRatingsChartSection();
}

export function selectEpisodeChartSeason(showId, seasonKey) {
    const { AppState } = getAppRuntime();
    const item = AppState?.selectedItem;
    if (!item || item.tipo !== 'tv' || Number(item.id_tmdb) !== Number(showId)) return;
    const state = syncEpisodeChartStateForItem(item);
    state.selectedSeason = seasonKey === 'all' ? 'all' : Number(seasonKey);
    state.inspectedId = null;
    state.touchArmedId = null;
    refreshEpisodeRatingsChartSection();
}

export function retryEpisodeRatingsChart(showId) {
    const { AppState } = getAppRuntime();
    const item = AppState?.selectedItem;
    if (!item || item.tipo !== 'tv' || Number(item.id_tmdb) !== Number(showId)) return;
    const state = syncEpisodeChartStateForItem(item);
    state.error = '';
    void ensureEpisodeChartDataLoaded(item, { force: true });
}

function buildEpisodeChartDataset(item, selectedSeason = 'all') {
    const rt = getAppRuntime();
    return buildEpisodeChartDatasetCore(item, selectedSeason, {
        shows: rt.AppState?.shows || [],
        includeSpecials: Boolean(rt.shouldIncludeSpecials?.()),
        spoilerFree: Boolean(rt.isSpoilerFreeEnabled?.()),
        getSeasonDetails: (showId, seasonNum) => getCachedSeasonDetails(showId, seasonNum),
    });
}

function renderEpisodeChartInspectorMarkup(dataset, inspectedId, showId) {
    const { escapeHtml } = getAppRuntime();
    const point = dataset.points.find(p => p.id === inspectedId);
    if (!point) {
        const hint = dataset.spoilerFree
            ? 'Toca o pasa el cursor por un punto. Los episodios no vistos permanecen ocultos.'
            : 'Toca o pasa el cursor por un punto para ver el detalle del episodio.';
        return `<p class="tvst-epchart-inspector-empty">${escapeHtml(hint)}</p>`;
    }

    const titleText = point.masked
        ? 'Episodio oculto (Sin spoilers)'
        : point.name;
    const scoreText = point.masked
        ? 'Nota oculta'
        : (point.rating !== null ? `★ ${point.rating.toFixed(1)}` : 'Sin nota');
    const votesText = point.masked ? '' : formatChartVotes(point.votes);
    const statusBadge = !point.masked && point.isBest
        ? '<span class="tvst-epchart-tag is-best">Mejor</span>'
        : (!point.masked && point.isWorst ? '<span class="tvst-epchart-tag is-worst">Peor</span>' : '');

    return `
        <div class="tvst-epchart-inspector-main">
            <div class="tvst-epchart-inspector-top">
                <span class="tvst-epchart-inspector-code">${escapeHtml(point.code)}</span>
                <span class="tvst-epchart-inspector-title">${escapeHtml(titleText)}</span>
                ${statusBadge}
            </div>
            <div class="tvst-epchart-inspector-meta">
                <span class="${point.masked ? 'is-masked' : (point.isBest ? 'is-best' : (point.isWorst ? 'is-worst' : 'is-score'))}">${escapeHtml(scoreText)}</span>
                ${votesText ? `<span aria-hidden="true">·</span><span>${escapeHtml(votesText)}</span>` : ''}
                ${point.consumed ? '<span aria-hidden="true">·</span><span class="is-watched">Visto</span>' : ''}
            </div>
        </div>
        <button type="button" class="tvst-epchart-open-btn" onclick="openEpisodeDetail(${showId}, '${escapeHtml(point.id)}')">Ver episodio</button>
    `;
}

function updateEpisodeChartInspectorDom(showId, episodeId) {
    const { AppState } = getAppRuntime();
    const item = AppState?.selectedItem;
    if (!item || item.tipo !== 'tv' || Number(item.id_tmdb) !== Number(showId)) return;
    const state = syncEpisodeChartStateForItem(item);
    state.inspectedId = episodeId;

    const dataset = buildEpisodeChartDataset(item, state.selectedSeason);
    const inspectorEl = document.getElementById(`tvst-epchart-inspector-${showId}`);
    if (inspectorEl) {
        inspectorEl.innerHTML = renderEpisodeChartInspectorMarkup(dataset, episodeId, showId);
    }

    const root = document.getElementById('episode-ratings-chart-root');
    if (!root) return;
    const svg = root.querySelector('.tvst-epchart-svg');
    if (!svg) return;

    const nodes = svg.querySelectorAll('.tvst-chart-node');
    let activeX = null;
    nodes.forEach((node) => {
        const match = node.getAttribute('data-ep-id') === episodeId;
        node.classList.toggle('is-active', match);
        if (match) {
            activeX = node.getAttribute('data-x');
        }
    });

    const crosshair = svg.querySelector('.tvst-chart-crosshair');
    if (crosshair) {
        if (activeX !== null) {
            crosshair.setAttribute('x1', activeX);
            crosshair.setAttribute('x2', activeX);
            crosshair.classList.remove('hidden');
        } else {
            crosshair.classList.add('hidden');
        }
    }
}

export function onEpisodeChartPointEnter(event, showId, episodeId) {
    if (event?.pointerType === 'touch') return;
    updateEpisodeChartInspectorDom(showId, episodeId);
}

export function onEpisodeChartPointFocus(showId, episodeId) {
    updateEpisodeChartInspectorDom(showId, episodeId);
}

export function onEpisodeChartPointClick(event, showId, episodeId) {
    const rt = getAppRuntime();
    const item = rt.AppState?.selectedItem;
    if (!item || item.tipo !== 'tv' || Number(item.id_tmdb) !== Number(showId)) return;
    const state = syncEpisodeChartStateForItem(item);
    const isTouchLike = event?.pointerType === 'touch'
        || (typeof window.matchMedia === 'function' && window.matchMedia('(hover: none) and (pointer: coarse)').matches && event?.pointerType !== 'mouse');

    if (isTouchLike) {
        if (state.touchArmedId === episodeId && state.inspectedId === episodeId) {
            state.touchArmedId = null;
            void rt.openEpisodeDetail?.(showId, episodeId);
            return;
        }
        state.touchArmedId = episodeId;
        updateEpisodeChartInspectorDom(showId, episodeId);
        return;
    }

    updateEpisodeChartInspectorDom(showId, episodeId);
    void rt.openEpisodeDetail?.(showId, episodeId);
}

function renderEpisodeRatingsSvg(dataset, state, showId) {
    const { escapeHtml } = getAppRuntime();
    const { points, avgRating } = dataset;
    const n = points.length;
    const isAllView = state.selectedSeason === 'all';
    const padTop = 26;
    const plotHeight = 148;
    const padBottom = isAllView ? 46 : 34;
    const svgHeight = padTop + plotHeight + padBottom;
    const baselineY = padTop + plotHeight;
    const maskedY = baselineY - 6;

    const padX = 28;
    const stepX = n <= 8 ? 44 : n <= 16 ? 32 : 25;
    const svgWidth = Math.max(300, padX * 2 + Math.max(0, n - 1) * stepX);

    const xOf = (idx) => {
        if (n <= 1) return svgWidth / 2;
        return padX + idx * ((svgWidth - padX * 2) / (n - 1));
    };
    const yOf = (rating) => {
        const clamped = Math.max(0, Math.min(10, Number(rating) || 0));
        return padTop + ((10 - clamped) / 10) * plotHeight;
    };

    const yTicks = [10, 8, 6, 4, 2, 0];
    const gradId = `tvst-epchart-grad-${showId}-${String(state.selectedSeason).replace(/[^a-z0-9_-]/gi, '')}`;

    let seasonDecorHtml = '';
    if (isAllView && n > 0) {
        const groups = [];
        points.forEach((p, idx) => {
            const last = groups[groups.length - 1];
            if (!last || last.seasonNumber !== p.seasonNumber) {
                groups.push({ seasonNumber: p.seasonNumber, startIdx: idx, endIdx: idx });
            } else {
                last.endIdx = idx;
            }
        });
        seasonDecorHtml = groups.map((g, gIdx) => {
            const xStart = gIdx === 0 ? 0 : (xOf(g.startIdx - 1) + xOf(g.startIdx)) / 2;
            const xEnd = gIdx === groups.length - 1 ? svgWidth : (xOf(g.endIdx) + xOf(g.endIdx + 1)) / 2;
            const centerX = (xStart + xEnd) / 2;
            const label = g.seasonNumber === 0 ? 'Esp.' : `T${g.seasonNumber}`;
            const bandClass = gIdx % 2 === 1 ? 'tvst-chart-season-band' : 'tvst-chart-season-band-alt';
            const divider = gIdx > 0
                ? `<line x1="${xStart.toFixed(1)}" y1="${padTop}" x2="${xStart.toFixed(1)}" y2="${(baselineY + 38).toFixed(1)}" class="tvst-chart-season-divider" />`
                : '';
            const bandW = Math.max(0, xEnd - xStart);
            return `
                <rect x="${xStart.toFixed(1)}" y="${padTop}" width="${bandW.toFixed(1)}" height="${plotHeight}" class="${bandClass}" />
                ${divider}
                ${bandW >= 20 ? `<text x="${centerX.toFixed(1)}" y="${(baselineY + 34).toFixed(1)}" text-anchor="middle" class="tvst-chart-x-season-label">${escapeHtml(label)}</text>` : ''}
            `;
        }).join('');
    }

    const epTickY = isAllView ? baselineY + 16 : baselineY + 19;
    const episodeLabelsHtml = n > 0
        ? points.map((p, idx) => {
            const cx = xOf(idx);
            return `
                <line x1="${cx.toFixed(1)}" y1="${baselineY.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${(baselineY + 3.5).toFixed(1)}" class="tvst-chart-x-tick" />
                <text x="${cx.toFixed(1)}" y="${epTickY.toFixed(1)}" text-anchor="middle" class="tvst-chart-x-ep-label">E${p.episodeNumber}</text>
            `;
        }).join('')
        : '';
    seasonDecorHtml += episodeLabelsHtml;

    const gridHtml = yTicks.map((val) => {
        const y = yOf(val);
        return `<line x1="0" y1="${y.toFixed(1)}" x2="${svgWidth}" y2="${y.toFixed(1)}" class="tvst-chart-grid-line${val === 0 ? ' is-base' : ''}" />`;
    }).join('');

    const avgHtml = avgRating > 0 ? (() => {
        const avgY = yOf(avgRating);
        return `
            <line x1="0" y1="${avgY.toFixed(1)}" x2="${svgWidth}" y2="${avgY.toFixed(1)}" class="tvst-chart-avg-line" />
            <text x="${(svgWidth - 6).toFixed(1)}" y="${Math.max(padTop + 10, avgY - 4).toFixed(1)}" text-anchor="end" class="tvst-chart-avg-label">Media ${avgRating.toFixed(1)}</text>
        `;
    })() : '';

    const runs = [];
    let currentRun = [];
    points.forEach((p, idx) => {
        if (!p.masked && p.rating !== null) {
            currentRun.push({ x: xOf(idx), y: yOf(p.rating) });
        } else if (currentRun.length) {
            runs.push(currentRun);
            currentRun = [];
        }
    });
    if (currentRun.length) runs.push(currentRun);

    const curvesHtml = runs.map((run) => {
        if (run.length < 2) return '';
        const lineD = buildMonotoneCurvePath(run, padTop, baselineY);
        const first = run[0];
        const last = run[run.length - 1];
        const areaD = `${lineD} L ${last.x.toFixed(1)} ${baselineY.toFixed(1)} L ${first.x.toFixed(1)} ${baselineY.toFixed(1)} Z`;
        return `
            <path d="${areaD}" fill="url(#${gradId})" class="tvst-chart-area" />
            <path d="${lineD}" class="tvst-chart-line" />
        `;
    }).join('');

    const inspectedIdx = points.findIndex(p => p.id === state.inspectedId);
    const crosshairX = inspectedIdx >= 0 ? xOf(inspectedIdx) : 0;
    const crosshairHtml = `<line x1="${crosshairX.toFixed(1)}" y1="${padTop}" x2="${crosshairX.toFixed(1)}" y2="${baselineY}" class="tvst-chart-crosshair${inspectedIdx >= 0 ? '' : ' hidden'}" />`;

    const nodesHtml = points.map((p, idx) => {
        const cx = xOf(idx);
        const hasVisibleScore = !p.masked && p.rating !== null;
        const cy = hasVisibleScore ? yOf(p.rating) : maskedY;
        const isActive = state.inspectedId === p.id;
        const dotR = (p.isBest || p.isWorst) ? 5.5 : (hasVisibleScore ? 3.8 : 3.2);
        const stateClasses = [
            'tvst-chart-node',
            p.masked ? 'is-masked' : (p.rating === null ? 'is-unrated' : 'is-rated'),
            p.consumed ? 'is-consumed' : '',
            p.isBest ? 'is-best' : '',
            p.isWorst ? 'is-worst' : '',
            isActive ? 'is-active' : '',
        ].filter(Boolean).join(' ');

        let callout = '';
        if (p.isBest && hasVisibleScore) {
            const labelY = cy - 11 < padTop + 10 ? cy + 17 : cy - 11;
            callout = `<text x="${cx.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" class="tvst-chart-peak-label is-best">Máx ${p.rating.toFixed(1)}</text>`;
        } else if (p.isWorst && hasVisibleScore) {
            const labelY = cy + 17 > baselineY - 4 ? cy - 11 : cy + 17;
            callout = `<text x="${cx.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" class="tvst-chart-peak-label is-worst">Mín ${p.rating.toFixed(1)}</text>`;
        }

        const ariaDesc = p.masked
            ? `${p.code}: Episodio oculto por modo sin spoilers`
            : `${p.code} ${p.name}: ${p.rating !== null ? p.rating.toFixed(1) : 'Sin nota'}`;

        return `
            <g class="${stateClasses}" data-ep-id="${escapeHtml(p.id)}" data-x="${cx.toFixed(1)}">
                ${(p.isBest || p.isWorst) ? `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="9.5" class="tvst-chart-halo" />` : ''}
                <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="7.5" class="tvst-chart-active-ring" />
                <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${dotR}" class="tvst-chart-dot" />
                ${callout}
                <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="15"
                    class="tvst-chart-hitbox"
                    tabindex="0"
                    role="button"
                    aria-label="${escapeHtml(ariaDesc)}"
                    onpointerenter="onEpisodeChartPointEnter(event, ${showId}, '${escapeHtml(p.id)}')"
                    onfocus="onEpisodeChartPointFocus(${showId}, '${escapeHtml(p.id)}')"
                    onclick="onEpisodeChartPointClick(event, ${showId}, '${escapeHtml(p.id)}')"
                    onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();onEpisodeChartPointClick(event, ${showId}, '${escapeHtml(p.id)}');}" />
            </g>
        `;
    }).join('');

    const yAxisLabelsHtml = yTicks.map((val) => {
        const topPct = (yOf(val) / svgHeight) * 100;
        return `<span class="tvst-epchart-y-tick" style="top:${topPct.toFixed(2)}%">${val}</span>`;
    }).join('');

    return `
        <div class="tvst-epchart-frame">
            <div class="tvst-epchart-y-axis" style="height:${svgHeight}px" aria-hidden="true">
                ${yAxisLabelsHtml}
            </div>
            <div class="tvst-epchart-scroll">
                <svg class="tvst-epchart-svg" width="${svgWidth}" height="${svgHeight}" viewBox="0 0 ${svgWidth} ${svgHeight}" role="img" aria-label="Gráfica de valoraciones por episodio">
                    <defs>
                        <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stop-color="var(--tvst-accent)" stop-opacity="0.24" />
                            <stop offset="100%" stop-color="var(--tvst-accent)" stop-opacity="0.01" />
                        </linearGradient>
                    </defs>
                    ${seasonDecorHtml}
                    ${gridHtml}
                    ${avgHtml}
                    ${crosshairHtml}
                    ${curvesHtml}
                    ${nodesHtml}
                </svg>
            </div>
        </div>
    `;
}

export function renderEpisodeRatingsChartSection(item) {
    const rt = getAppRuntime();
    const { AppState, escapeHtml } = rt;
    if (!item || item.tipo !== 'tv') return '';
    const displayMode = getEpisodeChartDisplayMode();
    if (displayMode === 'hidden') return '';

    const showId = Number(item.id_tmdb);
    const state = syncEpisodeChartStateForItem(item);
    const chevronDown = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
    const chevronUp = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 15l-6-6-6 6"/></svg>';
    const chartIcon = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18"/><path d="M7 14l4-4 4 3 5-6"/></svg>';

    if (!state.expanded) {
        return `
            <div class="tvst-info-section tvst-epchart-section">
                <button type="button" class="tvst-epchart-toggle" aria-expanded="false" onclick="toggleEpisodeRatingsChart(${showId})">
                    <span class="tvst-epchart-toggle-label">
                        ${chartIcon}
                        <span>Calificaciones por episodio</span>
                    </span>
                    <span class="tvst-epchart-toggle-action">
                        <span>Ampliar</span>
                        ${chevronDown}
                    </span>
                </button>
            </div>
        `;
    }

    const seasons = getChartSeasonsForShow(item);
    if (!seasons.length) {
        return `
            <div class="tvst-info-section tvst-epchart-section">
                <button type="button" class="tvst-epchart-toggle is-expanded" aria-expanded="true" onclick="toggleEpisodeRatingsChart(${showId})">
                    <span class="tvst-epchart-toggle-label">${chartIcon}<span>Calificaciones por episodio</span></span>
                    <span class="tvst-epchart-toggle-action"><span>Ocultar</span>${chevronUp}</span>
                </button>
                <div class="tvst-epchart-panel">
                    <p class="tvst-epchart-empty">No hay temporadas disponibles para esta serie.</p>
                </div>
            </div>
        `;
    }

    const ready = checkSeasonsRatingsReady(showId, seasons);
    if (!ready && !state.error) {
        if (!state.loading) {
            queueMicrotask(() => {
                if (AppState?.selectedItem?.tipo === 'tv' && Number(AppState.selectedItem.id_tmdb) === showId) {
                    void ensureEpisodeChartDataLoaded(AppState.selectedItem);
                }
            });
        }
        return `
            <div class="tvst-info-section tvst-epchart-section">
                <button type="button" class="tvst-epchart-toggle is-expanded" aria-expanded="true" onclick="toggleEpisodeRatingsChart(${showId})">
                    <span class="tvst-epchart-toggle-label">${chartIcon}<span>Calificaciones por episodio</span></span>
                    <span class="tvst-epchart-toggle-action"><span>Ocultar</span>${chevronUp}</span>
                </button>
                <div class="tvst-epchart-panel">
                    <div class="tvst-epchart-skeleton" aria-busy="true" aria-label="Cargando gráfica de calificaciones">
                        <div class="tvst-epchart-skel-line"></div>
                        <div class="tvst-epchart-skel-canvas"></div>
                        <p class="tvst-epchart-loading-text">Cargando valoraciones de TMDB…</p>
                    </div>
                </div>
            </div>
        `;
    }

    if (state.error) {
        return `
            <div class="tvst-info-section tvst-epchart-section">
                <button type="button" class="tvst-epchart-toggle is-expanded" aria-expanded="true" onclick="toggleEpisodeRatingsChart(${showId})">
                    <span class="tvst-epchart-toggle-label">${chartIcon}<span>Calificaciones por episodio</span></span>
                    <span class="tvst-epchart-toggle-action"><span>Ocultar</span>${chevronUp}</span>
                </button>
                <div class="tvst-epchart-panel">
                    <div class="tvst-epchart-error">
                        <p>${escapeHtml(state.error)}</p>
                        <button type="button" class="tvst-epchart-retry-btn" onclick="retryEpisodeRatingsChart(${showId})">Reintentar</button>
                    </div>
                </div>
            </div>
        `;
    }

    const dataset = buildEpisodeChartDataset(item, state.selectedSeason);
    const { seasonTabs, points, visibleRated, avgRating, bestEp, worstEp, spoilerFree, maskedCount } = dataset;

    let metricsHtml = '';
    if (visibleRated.length) {
        const parts = [
            `<span>Media <strong>${avgRating.toFixed(1)}</strong></span>`,
            bestEp ? `<span class="tvst-epchart-metric-best">Mejor ${escapeHtml(bestEp.code)} (${bestEp.rating.toFixed(1)})</span>` : '',
            worstEp ? `<span class="tvst-epchart-metric-worst">Peor ${escapeHtml(worstEp.code)} (${worstEp.rating.toFixed(1)})</span>` : '',
            `<span>${visibleRated.length} puntuados</span>`,
        ].filter(Boolean);
        metricsHtml = parts.join('<span aria-hidden="true"> · </span>');
    } else if (spoilerFree && maskedCount > 0) {
        metricsHtml = `<span>${maskedCount} episodios ocultos por Modo sin spoilers</span>`;
    } else {
        metricsHtml = '<span>Sin valoraciones disponibles todavía</span>';
    }

    const tabsHtml = `
        <div class="tvst-epchart-seasons" role="tablist" aria-label="Filtrar gráfica por temporada">
            ${seasonTabs.map((tab) => {
                const isActive = String(state.selectedSeason) === String(tab.key);
                return `<button type="button" role="tab" aria-selected="${isActive ? 'true' : 'false'}" class="tvst-epchart-season-btn${isActive ? ' is-active' : ''}" onclick="selectEpisodeChartSeason(${showId}, '${escapeHtml(tab.key)}')">${escapeHtml(tab.label)}</button>`;
            }).join('')}
        </div>
    `;

    const hasAnyRenderablePoints = points.length > 0 && (visibleRated.length > 0 || (spoilerFree && maskedCount > 0));

    return `
        <div class="tvst-info-section tvst-epchart-section">
            <button type="button" class="tvst-epchart-toggle is-expanded" aria-expanded="true" onclick="toggleEpisodeRatingsChart(${showId})">
                <span class="tvst-epchart-toggle-label">${chartIcon}<span>Calificaciones por episodio</span></span>
                <span class="tvst-epchart-toggle-action"><span>Ocultar</span>${chevronUp}</span>
            </button>
            <div class="tvst-epchart-panel">
                <div class="tvst-epchart-metrics">${metricsHtml}</div>
                ${tabsHtml}
                ${hasAnyRenderablePoints ? `
                    ${renderEpisodeRatingsSvg(dataset, state, showId)}
                    <div id="tvst-epchart-inspector-${showId}" class="tvst-epchart-inspector">
                        ${renderEpisodeChartInspectorMarkup(dataset, state.inspectedId, showId)}
                    </div>
                    <div class="tvst-epchart-legend">
                        <span class="tvst-epchart-legend-item"><span class="tvst-epchart-dot-sample is-accent"></span>Curva de notas</span>
                        <span class="tvst-epchart-legend-item"><span class="tvst-epchart-dot-sample is-best"></span>Mejor episodio</span>
                        <span class="tvst-epchart-legend-item"><span class="tvst-epchart-dot-sample is-worst"></span>Peor episodio</span>
                        ${spoilerFree && maskedCount > 0 ? '<span class="tvst-epchart-legend-item"><span class="tvst-epchart-dot-sample is-masked"></span>Oculto (sin spoilers)</span>' : ''}
                    </div>
                ` : `
                    <p class="tvst-epchart-empty">Esta serie aún no tiene suficientes calificaciones por episodio en TMDB.</p>
                `}
            </div>
        </div>
    `;
}
