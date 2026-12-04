import { describe, expect, it } from 'vitest';
import {
    renderDetailEpisodesSkeleton,
    renderDetailInfoSkeleton,
    renderEpisodeRowsSkeleton,
    renderExploreRowsSkeleton,
    renderExploreTrendingSkeleton,
} from '../../src/app/skeletons.js';

describe('anti-CLS skeletons', () => {
    it('renders episode list skeleton without inline styles', () => {
        const html = renderEpisodeRowsSkeleton(3, 'upcoming');
        expect(html).toContain('role="status"');
        expect(html).toContain('aria-busy="true"');
        expect(html.match(/class="tvst-skeleton-row"/g)).toHaveLength(3);
        expect(html.match(/tvst-skeleton-pill/g)).toHaveLength(3);
        expect(html).not.toContain('style=');
    });

    it('renders Explore trending hero + 2:3 poster grid skeleton', () => {
        const html = renderExploreTrendingSkeleton({ gridCount: 6 });
        expect(html).toContain('tvst-trending-hero is-skeleton');
        expect(html).toContain('tvst-trending-grid');
        expect(html.match(/tvst-trending-card is-skeleton/g)).toHaveLength(6);
        expect(html).not.toContain('style=');
    });

    it('renders Explore search/discover row skeletons matching .tvst-search-row', () => {
        const html = renderExploreRowsSkeleton(4);
        expect(html.match(/tvst-search-row is-skeleton/g)).toHaveLength(4);
        expect(html.match(/tvst-skeleton-add-btn/g)).toHaveLength(4);
        expect(html).not.toContain('style=');
    });

    it('renders Detail info and episodes skeletons matching cast rail, recommendations, and seasons', () => {
        const tvInfo = renderDetailInfoSkeleton('tv');
        expect(tvInfo).toContain('tvst-cast-rail');
        expect(tvInfo).toContain('tvst-rec-rail');
        expect(tvInfo).toContain('tvst-detail-skel-chart');
        expect(tvInfo).not.toContain('style=');

        const movieInfo = renderDetailInfoSkeleton('movie');
        expect(movieInfo).not.toContain('tvst-detail-skel-chart');

        const eps = renderDetailEpisodesSkeleton(3);
        expect(eps.match(/tvst-detail-ep-skel-season/g)).toHaveLength(3);
    });
});
