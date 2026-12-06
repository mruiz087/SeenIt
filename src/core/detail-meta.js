/**
 * detail-meta.js - Formateo y componentes de metadatos para la ficha de detalle
 *
 * Procesa géneros como etiquetas (chips) y fechas de estreno (cine/TV)
 * de forma limpia y consistente.
 */

export function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export const TMDB_SPANISH_GENRES = {
    12: 'Aventura',
    14: 'Fantasía',
    16: 'Animación',
    18: 'Drama',
    27: 'Terror',
    28: 'Acción',
    35: 'Comedia',
    36: 'Historia',
    37: 'Wéstern',
    53: 'Suspense',
    80: 'Crimen',
    99: 'Documental',
    878: 'Ciencia ficción',
    9648: 'Misterio',
    10402: 'Música',
    10749: 'Romance',
    10751: 'Familia',
    10752: 'Bélica',
    10759: 'Acción y Aventura',
    10762: 'Infantil',
    10763: 'Noticias',
    10764: 'Reality',
    10765: 'Ciencia ficción y Fantasía',
    10766: 'Telenovela',
    10767: 'Talk Show',
    10768: 'Bélica y Política',
    10770: 'Película de TV',

    'action & adventure': 'Acción y Aventura',
    'action': 'Acción',
    'adventure': 'Aventura',
    'animation': 'Animación',
    'comedy': 'Comedia',
    'crime': 'Crimen',
    'documentary': 'Documental',
    'drama': 'Drama',
    'family': 'Familia',
    'fantasy': 'Fantasía',
    'history': 'Historia',
    'horror': 'Terror',
    'music': 'Música',
    'musical': 'Musical',
    'mystery': 'Misterio',
    'romance': 'Romance',
    'science fiction': 'Ciencia ficción',
    'sci-fi & fantasy': 'Ciencia ficción y Fantasía',
    'tv movie': 'Película de TV',
    'thriller': 'Suspense',
    'war': 'Bélica',
    'war & politics': 'Bélica y Política',
    'western': 'Wéstern',
    'kids': 'Infantil',
    'news': 'Noticias',
    'soap': 'Telenovela',
    'reality': 'Reality',
    'talk': 'Talk Show',
};

export function translateGenreToSpanish(raw, id) {
    if (id && TMDB_SPANISH_GENRES[id]) return TMDB_SPANISH_GENRES[id];
    const key = String(raw || '').trim().toLowerCase();
    return TMDB_SPANISH_GENRES[key] || String(raw || '').trim();
}

/**
 * Extrae y desduplica la lista de nombres de género de un ítem (película o serie) en castellano.
 * Soporta arrays de strings o de objetos con propiedad name/nombre.
 * @param {object} item
 * @returns {string[]}
 */
export function extractDetailGenres(item) {
    if (!item || typeof item !== 'object') return [];
    const rawGenres = (Array.isArray(item.generos) && item.generos.length)
        ? item.generos
        : (Array.isArray(item.genres) && item.genres.length
            ? item.genres
            : (Array.isArray(item.genre_ids) ? item.genre_ids : []));

    const set = new Set();
    for (const raw of rawGenres) {
        if (typeof raw === 'number' || /^\d+$/.test(String(raw ?? ''))) {
            const mapped = TMDB_SPANISH_GENRES[Number(raw)];
            if (mapped) set.add(mapped);
            continue;
        }
        const id = typeof raw === 'object' && raw ? raw.id : null;
        const val = typeof raw === 'object' && raw ? (raw.name || raw.nombre) : raw;
        const clean = translateGenreToSpanish(val, id);
        if (clean) set.add(clean);
    }
    return [...set];
}

export function formatDetailHeaderGenres(item, max = 3) {
    const genres = extractDetailGenres(item);
    if (!genres.length) return '';
    const limit = Math.max(1, Number(max) || 3);
    return genres.slice(0, limit).join(' · ');
}

/**
 * Parsea una fecha en formatos ISO YYYY-MM-DD, YYYY o timestamp a fecha formateada en español.
 * @param {string|number|Date} rawDate
 * @returns {{ date: Date|null, formatted: string, year: string, isYearOnly: boolean } | null}
 */
export function parseDetailReleaseDate(rawDate) {
    if (!rawDate) return null;
    const cleanStr = String(rawDate).trim().slice(0, 10);
    if (!cleanStr) return null;

    const isoMatch = cleanStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (isoMatch) {
        const year = Number(isoMatch[1]);
        const month = Number(isoMatch[2]) - 1;
        const day = Number(isoMatch[3]);
        const dateObj = new Date(year, month, day);
        if (!Number.isNaN(dateObj.getTime())) {
            return {
                date: dateObj,
                formatted: dateObj.toLocaleDateString('es-ES', {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                }),
                year: String(year),
                isYearOnly: false,
            };
        }
    }

    if (/^\d{4}$/.test(cleanStr)) {
        return {
            date: null,
            formatted: cleanStr,
            year: cleanStr,
            isYearOnly: true,
        };
    }

    const fallbackDate = new Date(`${cleanStr}T00:00:00`);
    if (!Number.isNaN(fallbackDate.getTime())) {
        return {
            date: fallbackDate,
            formatted: fallbackDate.toLocaleDateString('es-ES', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
            }),
            year: String(fallbackDate.getFullYear()),
            isYearOnly: false,
        };
    }

    return null;
}

/**
 * Obtiene la información completa de fecha de estreno para películas o series.
 * @param {object} item
 * @param {{ defaultCountry?: string }} [options]
 * @returns {{ formattedDate: string, year: string, country: string, label: string } | null}
 */
export function formatDetailReleaseDate(item, { defaultCountry = '' } = {}) {
    if (!item || typeof item !== 'object') return null;

    const rawDate = item.fecha_estreno
        || (item.tipo === 'tv' ? item.first_air_date : item.release_date)
        || item.first_air_date
        || item.release_date
        || item.seasons?.[0]?.air_date
        || item.temporadas?.[0]?.air_date;

    const parsed = parseDetailReleaseDate(rawDate);
    if (!parsed) return null;

    const isMovie = item.tipo === 'movie';
    const country = isMovie ? (item.release_date_country || defaultCountry || '') : '';
    const label = country
        ? `Fecha de estreno (${country}): ${parsed.formatted}`
        : `Fecha de estreno: ${parsed.formatted}`;

    return {
        formattedDate: parsed.formatted,
        year: parsed.year,
        country,
        label,
    };
}

/**
 * Genera el marcado HTML de etiquetas de género para la ficha de detalle.
 * @param {object} item
 * @returns {string}
 */
export function renderDetailGenreTagsMarkup(item) {
    const genres = extractDetailGenres(item);
    if (!genres.length) return '';
    const tags = genres
        .map(g => `<span class="tvst-genre-tag" role="listitem">${escapeHtml(g)}</span>`)
        .join('');
    return `<div class="tvst-info-genres-tags" role="list" aria-label="Géneros">${tags}</div>`;
}

/**
 * Genera el marcado HTML de fecha de estreno para la ficha de detalle.
 * @param {object} item
 * @param {{ defaultCountry?: string }} [options]
 * @returns {string}
 */
export function renderDetailReleaseDateMarkup(item, { defaultCountry = '' } = {}) {
    const release = formatDetailReleaseDate(item, { defaultCountry });
    if (!release) return '';
    const countryText = release.country ? ` (${escapeHtml(release.country)})` : '';
    return `
        <div class="tvst-info-release-date">
            <svg class="tvst-info-release-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            <span class="tvst-info-release-text">Fecha de estreno${countryText}: <strong>${escapeHtml(release.formattedDate)}</strong></span>
        </div>
    `;
}
