export function renderEpisodeRowsSkeleton(count = 4, variant = 'episodes') {
    const safeCount = Math.max(1, Number(count) || 4);
    const items = Array.from({ length: safeCount }, (_, idx) => {
        const alt = idx % 2 === 1;
        return `
        <div class="tvst-skeleton-row" aria-hidden="true">
            <div class="tvst-skeleton-poster tvst-shimmer"></div>
            <div class="tvst-skeleton-lines">
                <span class="tvst-skeleton-line is-sm ${alt ? 'is-w-35' : 'is-w-45'}"></span>
                <span class="tvst-skeleton-line is-md ${alt ? 'is-w-55' : 'is-w-70'}"></span>
                <span class="tvst-skeleton-line is-xs is-w-50"></span>
            </div>
            ${variant === 'upcoming'
                ? '<div class="tvst-skeleton-pill tvst-shimmer"></div>'
                : '<div class="tvst-skeleton-circle tvst-shimmer"></div>'}
        </div>`;
    }).join('');
    return `<div class="tvst-skeleton-list" role="status" aria-busy="true" aria-label="Cargando">${items}</div>`;
}

export function renderExploreTrendingSkeleton({ gridCount = 6 } = {}) {
    const safeGridCount = Math.max(3, Number(gridCount) || 6);
    const cards = Array.from({ length: safeGridCount }, (_, idx) => `
        <article class="tvst-trending-card is-skeleton" aria-hidden="true">
            <div class="tvst-trending-poster tvst-shimmer"></div>
            <span class="tvst-skeleton-line is-sm ${idx % 2 === 0 ? 'is-w-85' : 'is-w-70'}"></span>
            <span class="tvst-skeleton-line is-xs is-w-45"></span>
        </article>
    `).join('');

    return `
        <div class="tvst-explore-skeleton-wrap" role="status" aria-busy="true" aria-label="Cargando tendencias">
            <article class="tvst-trending-hero is-skeleton tvst-shimmer" aria-hidden="true">
                <div class="tvst-trending-hero-top">
                    <span class="tvst-skeleton-pill is-hero-rank"></span>
                    <span class="tvst-skeleton-pill is-hero-add"></span>
                </div>
                <div class="tvst-trending-hero-body">
                    <span class="tvst-skeleton-line is-xs is-w-35"></span>
                    <span class="tvst-skeleton-line is-lg is-w-70"></span>
                    <span class="tvst-skeleton-line is-sm is-w-85"></span>
                </div>
            </article>
            <div class="tvst-trending-grid">${cards}</div>
        </div>
    `;
}

export function renderExploreRowsSkeleton(count = 5) {
    const safeCount = Math.max(1, Number(count) || 5);
    const rows = Array.from({ length: safeCount }, (_, idx) => {
        const alt = idx % 2 === 1;
        return `
        <article class="tvst-search-row is-skeleton" aria-hidden="true">
            <div class="tvst-search-poster tvst-shimmer"></div>
            <div class="tvst-search-body">
                <span class="tvst-skeleton-line is-md ${alt ? 'is-w-55' : 'is-w-70'}"></span>
                <span class="tvst-skeleton-line is-xs ${alt ? 'is-w-35' : 'is-w-45'}"></span>
            </div>
            <div class="tvst-skeleton-add-btn tvst-shimmer"></div>
        </article>`;
    }).join('');
    return `<div class="tvst-explore-rows-skeleton" role="status" aria-busy="true" aria-label="Buscando títulos">${rows}</div>`;
}

export function renderDetailInfoSkeleton(type = 'tv') {
    const castCards = Array.from({ length: 5 }, () => `
        <article class="tvst-cast-card is-skeleton" aria-hidden="true">
            <div class="tvst-cast-fallback tvst-shimmer"></div>
            <div class="tvst-skeleton-lines">
                <span class="tvst-skeleton-line is-sm is-w-85"></span>
                <span class="tvst-skeleton-line is-xs is-w-55"></span>
            </div>
        </article>
    `).join('');

    const recCards = Array.from({ length: 5 }, (_, idx) => `
        <article class="tvst-rec-card is-skeleton" aria-hidden="true">
            <div class="tvst-rec-poster-skel tvst-shimmer"></div>
            <span class="tvst-skeleton-line is-xs ${idx % 2 === 0 ? 'is-w-85' : 'is-w-70'}"></span>
        </article>
    `).join('');

    const seasonHint = type === 'tv'
        ? `
        <div class="tvst-info-section" aria-hidden="true">
            <span class="tvst-skeleton-line is-md is-w-45"></span>
            <div class="tvst-detail-skel-chart tvst-shimmer"></div>
        </div>`
        : '';

    return `
        <div class="tvst-detail-skeleton" role="status" aria-busy="true" aria-label="Cargando ficha de detalle">
            <div class="tvst-info-section" aria-hidden="true">
                <span class="tvst-skeleton-line is-sm is-w-25"></span>
                <div class="tvst-detail-skel-rating tvst-shimmer"></div>
            </div>
            <div class="tvst-info-section" aria-hidden="true">
                <span class="tvst-skeleton-line is-sm is-w-35"></span>
                <div class="tvst-skeleton-lines">
                    <span class="tvst-skeleton-line is-sm is-w-full"></span>
                    <span class="tvst-skeleton-line is-sm is-w-full"></span>
                    <span class="tvst-skeleton-line is-sm is-w-70"></span>
                </div>
                <div class="tvst-detail-skel-chips">
                    <span class="tvst-skeleton-pill tvst-shimmer"></span>
                    <span class="tvst-skeleton-pill tvst-shimmer"></span>
                    <span class="tvst-skeleton-pill tvst-shimmer"></span>
                </div>
                <div class="tvst-info-release-skel">
                    <span class="tvst-skeleton-line is-xs is-w-45"></span>
                </div>
            </div>
            ${seasonHint}
            <div class="tvst-info-section" aria-hidden="true">
                <span class="tvst-skeleton-line is-sm is-w-25"></span>
                <div class="tvst-cast-rail">${castCards}</div>
            </div>
            <div class="tvst-info-section" aria-hidden="true">
                <span class="tvst-skeleton-line is-sm is-w-45"></span>
                <div class="tvst-rec-rail">${recCards}</div>
            </div>
        </div>
    `;
}

export function renderDetailEpisodesSkeleton(seasonCount = 3) {
    const safeCount = Math.max(1, Number(seasonCount) || 3);
    const seasons = Array.from({ length: safeCount }, () => `
        <div class="tvst-detail-ep-skel-season tvst-shimmer" aria-hidden="true"></div>
    `).join('');
    return `
        <div class="tvst-detail-ep-skeleton" role="status" aria-busy="true" aria-label="Cargando episodios">
            <div class="tvst-detail-ep-skel-banner tvst-shimmer" aria-hidden="true"></div>
            <div class="tvst-detail-ep-skel-cards" aria-hidden="true">
                <div class="tvst-detail-ep-skel-card tvst-shimmer"></div>
                <div class="tvst-detail-ep-skel-card tvst-shimmer"></div>
            </div>
            ${seasons}
        </div>
    `;
}
