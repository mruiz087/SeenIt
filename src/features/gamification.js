/**
 * Gamificación: rangos, logros, tickets coleccionables de sagas y recompensas visuales (carga diferida)
 */

import {
    normalizeStatus,
    nowIso,
    normalizeGamificationState,
} from '../core/normalizers.js';
import {
    getMovieFilterMeta,
    getCollectionDetails,
} from '../services/tmdb.js';
import { getAppRuntime } from '../app/runtime.js';

export const GAMIFICATION_RANKS = [
    {
        minLevel: 1,
        title: 'Espectador Casual',
        frame: 'bronze',
        animalId: 'cat',
        animalName: 'Gato Curioso',
        animalIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 10L4 4l5 3a7.5 7.5 0 016 0l5-3-1 6a7.5 7.5 0 01-7 10 7.5 7.5 0 01-7-10z"/><circle cx="9.5" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="14.5" cy="12" r="1" fill="currentColor" stroke="none"/><path d="M11 15h2l-1 1.2L11 15zM3 13h3M18 13h3M3.5 16l2.5-.5M20.5 16l-2.5-.5"/></svg>',
    },
    {
        minLevel: 5,
        title: 'Devorador de Palomitas',
        frame: 'bronze',
        animalId: 'fox',
        animalName: 'Zorro Astuto',
        animalIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4l4.5 3.5h7L20 4l-1.5 8L12 20 5.5 12 4 4z"/><path d="M8.5 11.5l1.5.7M15.5 11.5l-1.5.7"/><circle cx="12" cy="16.5" r="1" fill="currentColor" stroke="none"/><path d="M5.5 12l4 2.5M18.5 12l-4 2.5"/></svg>',
    },
    {
        minLevel: 10,
        title: 'Seriéfilo Nocturno',
        frame: 'silver',
        animalId: 'owl',
        animalName: 'Búho Real',
        animalIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 5l3.5 2.5a8 8 0 017 0L19 5l-.8 5.2A7 7 0 0112 20a7 7 0 01-6.2-9.8L5 5z"/><circle cx="9.2" cy="11.5" r="2.1"/><circle cx="14.8" cy="11.5" r="2.1"/><circle cx="9.2" cy="11.5" r="0.8" fill="currentColor" stroke="none"/><circle cx="14.8" cy="11.5" r="0.8" fill="currentColor" stroke="none"/><path d="M11 14.5l1 2 1-2z"/></svg>',
    },
    {
        minLevel: 15,
        title: 'Crítico de Butaca',
        frame: 'silver',
        animalId: 'falcon',
        animalName: 'Halcón Cazador',
        animalIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 19c1.5-6 4.5-12 10-14l4-1-1.5 2.5 4.5 1.5c.8 1.5.2 3.2-1.8 3.6l-1.8.4c.6 1.2.4 2.8-.8 3.8L12 14l-2 5H3z"/><path d="M12.5 8.5l2.5-.6"/><circle cx="13.8" cy="9.6" r="0.9" fill="currentColor" stroke="none"/></svg>',
    },
    {
        minLevel: 20,
        title: 'Cazador de Estrenos',
        frame: 'gold',
        animalId: 'wolf',
        animalName: 'Lobo Alfa',
        animalIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3l3.8 4.2h6.4L19 3l-.5 6.5 2.5 2.5-3 3L15.5 20h-7L6 15l-3-3 2.5-2.5L5 3z"/><path d="M8 10.5l2.2 1.2M16 10.5l-2.2 1.2M10.5 16.5h3l-1.5 1.8-1.5-1.8z"/></svg>',
    },
    {
        minLevel: 30,
        title: 'Cinéfilo de Culto',
        frame: 'gold',
        animalId: 'panther',
        animalName: 'Pantera Negra',
        animalIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 7.5L6 4l4 2.5h4L18 4l1.5 3.5L21 12l-2.5 5.5L15 20.5H9l-3.5-3L3 12l1.5-4.5z"/><path d="M7.5 10.5l3 1.3M16.5 10.5l-3 1.3M9 16.5l1.2-1.5h3.6l1.2 1.5M10 17.5v1.5M14 17.5v1.5"/></svg>',
    },
    {
        minLevel: 40,
        title: 'Maestro del Maratón',
        frame: 'emerald',
        animalId: 'bear',
        animalName: 'Oso Grizzly',
        animalIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 6a2.5 2.5 0 11-3.2 2.4A7.5 7.5 0 0112 5a7.5 7.5 0 018.2 3.4A2.5 2.5 0 1117 6"/><path d="M4.5 10.5C3.8 14.5 5.5 19.5 12 20.5c6.5-1 8.2-6 7.5-10"/><path d="M8 10.5l2 .8M16 10.5l-2 .8"/><path d="M9.5 15.5a2.5 2.5 0 015 0v1.5a2.5 2.5 0 01-5 0v-1.5z"/><path d="M11 14.5h2"/></svg>',
    },
    {
        minLevel: 50,
        title: 'Leyenda del Séptimo Arte',
        frame: 'platinum',
        animalId: 'tiger',
        animalName: 'Tigre de Bengala',
        animalIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7l1.5-3.5 3.2 2a8.5 8.5 0 014.6 0l3.2-2L19 7l2 5.5-2.5 5.5-6.5 3-6.5-3L3 12.5 5 7z"/><path d="M12 5v2.5M9.5 5.5l.8 2M14.5 5.5l-.8 2M4.5 12l2.5.4M19.5 12l-2.5.4M7.5 10l2.5 1M16.5 10l-2.5 1M9.5 16.5l2.5-1.2 2.5 1.2M10.2 17.2v1.6M13.8 17.2v1.6"/></svg>',
    },
    {
        minLevel: 60,
        title: 'Cronista del Celuloide',
        frame: 'crimson',
        animalId: 'lion',
        animalName: 'León Soberano',
        animalIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l2.2 2.2 3-.6.8 3 2.8 1.3-.9 2.9 1.6 2.6-2.2 2.1.3 3-2.9.8L15 22l-3-1.2L9 22l-1.7-2.7-2.9-.8.3-3L2.5 13.4l1.6-2.6-.9-2.9L6 6.6l.8-3 3 .6L12 2z"/><path d="M8 10.5l2.2 1M16 10.5l-2.2 1M10.5 15.5h3l-1.5 1.5-1.5-1.5z"/></svg>',
    },
    {
        minLevel: 75,
        title: 'Oráculo de la Pantalla',
        frame: 'prism',
        animalId: 'shark',
        animalName: 'Tiburón Blanco',
        animalIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 15c2.5-3.5 5.5-5.5 9-6L12.5 3l3 5.5c3.5.8 5.8 3 6.5 5.5l-4.8 1.5 3.3 2c-2.5 1.6-6 2.3-9.5 2-3.2-.3-6-1.5-9-4.5z"/><circle cx="16.2" cy="11.5" r="0.9" fill="currentColor" stroke="none"/><path d="M11 12.5v2.5M13 12.8v2.2"/></svg>',
    },
    {
        minLevel: 90,
        title: 'Eterno de Filmoteca',
        frame: 'celestial',
        animalId: 'trex',
        animalName: 'Tiranosaurio',
        animalIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11l2-5.5L11 3h6.5a2.5 2.5 0 012.5 2.5V8l-6 .5v2l5 .5v2.5h-5.5l-2 4.5-3.5 3L5 19l1-4.5L4 11z"/><circle cx="14.5" cy="5.8" r="0.9" fill="currentColor" stroke="none"/><path d="M13.5 11v1.3M15.5 11v1.4M17.5 11v1.4"/></svg>',
    },
    {
        minLevel: 100,
        title: 'Inmortal de la Gran Pantalla',
        frame: 'immortal',
        animalId: 'dragon',
        animalName: 'Dragón Inmortal',
        animalIcon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3l3 4 3-3 3 3 3-4-1 5.5 3.5 2.5-2.5 3 2 3-4.5 2L12 21.5 7.5 19 3 17l2-3-2.5-3L6 8.5 6 3z"/><path d="M8 11.5l2.5 1.2M16 11.5l-2.5 1.2M9.5 16.5l2.5 1.5 2.5-1.5M10 17v2M14 17v2"/></svg>',
    },
];

export const GAMIFICATION_BADGE_ICONS = {
    film: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/></svg>',
    tv: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="13" rx="2"/><path d="M8 3l4 3 4-3"/></svg>',
    trophy: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4h12v5a6 6 0 01-12 0V4z"/><path d="M6 6H4a2 2 0 00-2 2v1a3 3 0 003 3h1M18 6h2a2 2 0 012 2v1a3 3 0 01-3 3h-1"/><path d="M12 15v4M8 21h8"/></svg>',
    flame: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2c1.5 3.2 4.5 5 4.5 9a4.5 4.5 0 11-9 0c0-2.1.8-4 2.2-5.4.2 1.6 1 2.7 2.3 3.4-.5-2-.3-4.6 0-7z"/></svg>',
    clock: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    pen: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>',
    star: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"><path d="M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5L2.6 9.3l6.5-.9L12 2.5z"/></svg>',
    layers: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 12l10 5 10-5"/><path d="M2 17l10 5 10-5"/></svg>',
    moon: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/></svg>',
    dice: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1" fill="currentColor" stroke="none"/><circle cx="15" cy="9" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="9" cy="15" r="1" fill="currentColor" stroke="none"/><circle cx="15" cy="15" r="1" fill="currentColor" stroke="none"/></svg>',
    compass: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polygon points="15.5,8.5 13.5,13.5 8.5,15.5 10.5,10.5" fill="currentColor" stroke="none"/></svg>',
    scale: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18M5 21h14M4 7h16"/><path d="M4 7l-2 6h4l-2-6zM20 7l-2 6h4l-2-6z"/></svg>',
    heart: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M20.8 5.6a5.2 5.2 0 00-7.4 0L12 7l-1.4-1.4a5.2 5.2 0 00-7.4 7.4l1.4 1.4L12 21l7.4-6.6 1.4-1.4a5.2 5.2 0 000-7.4z"/></svg>',
    crown: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M3 18h18l-1.5-10-4.5 4-3-6-3 6-4.5-4L3 18z"/><path d="M5 21h14"/></svg>',
    hourglass: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12M6 21h12"/><path d="M7 3v3c0 2.5 5 4.5 5 6s-5 3.5-5 6v3M17 3v3c0 2.5-5 4.5-5 6s5 3.5 5 6v3"/></svg>',
    bookmark: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12a1 1 0 011 1v17l-7-4-7 4V4a1 1 0 011-1z"/></svg>',
    coffee: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M17 8h1a4 4 0 110 8h-1"/><path d="M3 8h14v9a4 4 0 01-4 4H7a4 4 0 01-4-4V8z"/><path d="M6 2v3M10 2v3M14 2v3"/></svg>',
    sparkles: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6L12 3z"/><path d="M5 16l.8 2.2L8 19l-2.2.8L5 22l-.8-2.2L2 19l2.2-.8L5 16z"/></svg>',
    ticket: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9V7a2 2 0 012-2h14a2 2 0 012 2v2a2.5 2.5 0 000 5v2a2 2 0 01-2 2H5a2 2 0 01-2-2v-2a2.5 2.5 0 000-5z"/><path d="M15 5v2M15 11v2M15 17v2"/></svg>',
};

export const ACHIEVEMENTS_CATALOG = [
    // ── CINE (27) ──
    { id: 'first_movie', title: 'Primera sesión', desc: 'Marca tu primera película como vista.', category: 'movies', categoryLabel: 'Cine', icon: 'film', xp: 10, target: 1, value: m => m.watchedMovies },
    { id: 'ten_movies', title: 'Cinéfilo de finde', desc: 'Completa 10 películas vistas.', category: 'movies', categoryLabel: 'Cine', icon: 'film', xp: 30, target: 10, value: m => m.watchedMovies },
    { id: 'twentyfive_movies', title: 'Butaca fija', desc: 'La fila 7, asiento 12 ya lleva tu nombre (25 pelis).', category: 'movies', categoryLabel: 'Cine', icon: 'film', xp: 50, target: 25, value: m => m.watchedMovies },
    { id: 'fifty_movies', title: 'Sala llena', desc: 'Completa 50 películas en tu historial.', category: 'movies', categoryLabel: 'Cine', icon: 'trophy', xp: 75, target: 50, value: m => m.watchedMovies },
    { id: 'hundred_movies', title: 'Club del Siglo', desc: 'Alcanza las 100 películas vistas.', category: 'movies', categoryLabel: 'Cine', icon: 'trophy', xp: 120, target: 100, value: m => m.watchedMovies },
    { id: 'twofifty_movies', title: 'Filmoteca viva', desc: 'Alcanza las 250 películas vistas.', category: 'movies', categoryLabel: 'Cine', icon: 'crown', xp: 200, target: 250, value: m => m.watchedMovies },
    { id: 'fivehundred_movies', title: 'Archivo Nacional', desc: 'Alcanza las 500 películas vistas.', category: 'movies', categoryLabel: 'Cine', icon: 'crown', xp: 320, target: 500, value: m => m.watchedMovies },
    { id: 'thousand_movies', title: '¿Duermes entre créditos?', desc: 'Alcanza las 1.000 películas vistas.', category: 'movies', categoryLabel: 'Cine', icon: 'crown', xp: 480, target: 1000, value: m => m.watchedMovies },
    { id: 'short_and_sweet', title: 'Cortita y al pie', desc: 'Ve una película de 85 minutos o menos. Ideal si tienes sueño.', category: 'movies', categoryLabel: 'Cine', icon: 'clock', xp: 20, target: 1, value: m => m.shortMoviesCount },
    { id: 'long_haul_cinema', title: 'Metraje épico', desc: 'Ve 5 películas de 150 minutos o más.', category: 'movies', categoryLabel: 'Cine', icon: 'hourglass', xp: 60, target: 5, value: m => m.longMoviesCount },
    { id: 'bladder_test', title: 'Prueba de vejiga', desc: 'Sobrevive a una película de 3 horas o más sin pausa.', category: 'movies', categoryLabel: 'Cine', icon: 'hourglass', xp: 55, target: 1, value: m => m.epicRuntimeMoviesCount },
    { id: 'classic_archaeologist', title: 'Arqueólogo del cine', desc: 'Ve 5 películas estrenadas antes de 1990.', category: 'movies', categoryLabel: 'Cine', icon: 'clock', xp: 45, target: 5, value: m => m.classicMoviesCount },
    { id: 'classic_curator', title: 'Guardián del celuloide', desc: 'Ve 20 películas estrenadas antes de 1990.', category: 'movies', categoryLabel: 'Cine', icon: 'clock', xp: 100, target: 20, value: m => m.classicMoviesCount },
    { id: 'golden_age', title: 'Edad de Oro', desc: 'Ve 3 clásicos estrenados antes de 1970.', category: 'movies', categoryLabel: 'Cine', icon: 'film', xp: 70, target: 3, value: m => m.goldenAgeMoviesCount },
    { id: 'black_and_white', title: 'Cuando no había 4K', desc: 'Ve una película anterior a 1960.', category: 'movies', categoryLabel: 'Cine', icon: 'film', xp: 50, target: 1, value: m => m.pre1960MoviesCount },
    { id: 'decade_traveler', title: 'Viajero entre décadas', desc: 'Ve películas estrenadas en 4 décadas distintas.', category: 'movies', categoryLabel: 'Cine', icon: 'compass', xp: 70, target: 4, value: m => m.movieDecadesCount },
    { id: 'six_decades', title: 'Máquina del tiempo', desc: 'De tus abuelos a tu algoritmo: 6 décadas vistas.', category: 'movies', categoryLabel: 'Cine', icon: 'compass', xp: 120, target: 6, value: m => m.movieDecadesCount },
    { id: 'cinema_hours_100', title: 'Cien horas a oscuras', desc: 'Acumula 100 horas viendo películas.', category: 'movies', categoryLabel: 'Cine', icon: 'hourglass', xp: 110, target: 100, value: m => m.movieHoursWatched },
    { id: 'animation_fan', title: 'No es solo para niños', desc: 'Ve 10 títulos de Animación (también hacen llorar).', category: 'movies', categoryLabel: 'Cine', icon: 'sparkles', xp: 45, target: 10, value: m => m.genreCounts.animation },
    { id: 'horror_fan', title: 'Con la luz encendida', desc: 'Ve 10 títulos de Terror y luego mira debajo de la cama.', category: 'movies', categoryLabel: 'Cine', icon: 'moon', xp: 45, target: 10, value: m => m.genreCounts.horror },
    { id: 'scifi_fan', title: 'Pasaporte galáctico', desc: 'Ve 10 títulos de Ciencia ficción. Más en el espacio que en casa.', category: 'movies', categoryLabel: 'Cine', icon: 'compass', xp: 45, target: 10, value: m => m.genreCounts.scifi },
    { id: 'comedy_fan', title: 'Terapia de risa', desc: 'Ve 15 comedias. Receta médica sin cita previa.', category: 'movies', categoryLabel: 'Cine', icon: 'sparkles', xp: 55, target: 15, value: m => m.genreCounts.comedy },
    { id: 'doc_fan', title: 'Modo documental', desc: 'Ve 5 documentales para aprender algo mientras cenas.', category: 'movies', categoryLabel: 'Cine', icon: 'bookmark', xp: 40, target: 5, value: m => m.genreCounts.documentary },
    { id: 'action_fan', title: 'Adrenalina pura', desc: 'Disfruta de 10 títulos del género Acción.', category: 'movies', categoryLabel: 'Cine', icon: 'flame', xp: 45, target: 10, value: m => m.genreCounts.action || 0 },
    { id: 'thriller_fan', title: 'En vilo hasta los créditos', desc: 'Ve 10 películas o títulos de Suspense o Misterio.', category: 'movies', categoryLabel: 'Cine', icon: 'compass', xp: 45, target: 10, value: m => m.genreCounts.thriller || 0 },
    { id: 'cinema_hours_250', title: 'Doble sesión perpetua', desc: 'Acumula más de 250 horas dedicadas a ver cine.', category: 'movies', categoryLabel: 'Cine', icon: 'clock', xp: 110, target: 250, value: m => m.movieHoursWatched },
    { id: 'eight_decades', title: 'Viajero del siglo', desc: 'Mira películas estrenadas en al menos 8 décadas diferentes.', category: 'movies', categoryLabel: 'Cine', icon: 'hourglass', xp: 150, target: 8, value: m => m.movieDecadesCount },
    // ── SERIES (26) ──
    { id: 'first_episode', title: 'Piloto aprobado', desc: 'Marca tu primer episodio como visto.', category: 'tv', categoryLabel: 'Series', icon: 'tv', xp: 10, target: 1, value: m => m.watchedEpisodes },
    { id: 'fifty_episodes', title: 'Enganche oficial', desc: 'Supera los 50 episodios vistos.', category: 'tv', categoryLabel: 'Series', icon: 'tv', xp: 30, target: 50, value: m => m.watchedEpisodes },
    { id: 'hundred_episodes', title: 'Cien capítulos', desc: 'Supera los 100 episodios vistos.', category: 'tv', categoryLabel: 'Series', icon: 'tv', xp: 50, target: 100, value: m => m.watchedEpisodes },
    { id: 'five_hundred_episodes', title: 'Maratón sin fin', desc: 'Alcanza los 500 episodios vistos.', category: 'tv', categoryLabel: 'Series', icon: 'flame', xp: 95, target: 500, value: m => m.watchedEpisodes },
    { id: 'thousand_episodes', title: 'Mil noches de serie', desc: 'Alcanza los 1.000 episodios vistos.', category: 'tv', categoryLabel: 'Series', icon: 'trophy', xp: 165, target: 1000, value: m => m.watchedEpisodes },
    { id: 'two_thousand_episodes', title: 'Leyenda televisiva', desc: 'Alcanza los 2.500 episodios vistos.', category: 'tv', categoryLabel: 'Series', icon: 'crown', xp: 255, target: 2500, value: m => m.watchedEpisodes },
    { id: 'five_thousand_episodes', title: 'Señor del Mando', desc: 'Alcanza los 5.000 episodios vistos.', category: 'tv', categoryLabel: 'Series', icon: 'crown', xp: 380, target: 5000, value: m => m.watchedEpisodes },
    { id: 'ten_thousand_eps', title: 'Ya sales en los créditos', desc: 'Alcanza los 10.000 episodios vistos.', category: 'tv', categoryLabel: 'Series', icon: 'crown', xp: 530, target: 10000, value: m => m.watchedEpisodes },
    { id: 'binge_five', title: 'Maratoniano', desc: 'Ve 5 o más episodios de una serie en un día.', category: 'tv', categoryLabel: 'Series', icon: 'flame', xp: 40, target: 5, value: m => m.maxSameDayBinge },
    { id: 'binge_ten', title: 'Modo bucle', desc: 'El botón de «Siguiente episodio» echa humo (10+ en un día).', category: 'tv', categoryLabel: 'Series', icon: 'flame', xp: 95, target: 10, value: m => m.maxSameDayBinge },
    { id: 'first_series_done', title: 'Temporada cerrada', desc: 'Completa tu primera serie entera.', category: 'tv', categoryLabel: 'Series', icon: 'tv', xp: 35, target: 1, value: m => m.completedShows },
    { id: 'ten_series_done', title: 'Devora-series', desc: 'Completa 10 series en tu historial.', category: 'tv', categoryLabel: 'Series', icon: 'trophy', xp: 90, target: 10, value: m => m.completedShows },
    { id: 'twentyfive_series_done', title: 'Catálogo dominado', desc: 'Completa 25 series enteras.', category: 'tv', categoryLabel: 'Series', icon: 'crown', xp: 170, target: 25, value: m => m.completedShows },
    { id: 'mini_series_sprint', title: 'De una sentada', desc: 'Completa una miniserie de 1 temporada y ≤10 capítulos.', category: 'tv', categoryLabel: 'Series', icon: 'flame', xp: 35, target: 1, value: m => m.miniSeriesCompleted },
    { id: 'long_series_done', title: 'A contracorriente', desc: 'Completa una serie de 4 o más temporadas.', category: 'tv', categoryLabel: 'Series', icon: 'trophy', xp: 65, target: 1, value: m => m.longCompletedShows },
    { id: 'epic_series_done', title: 'Saga interminable', desc: 'Completa 3 series de 5 o más temporadas.', category: 'tv', categoryLabel: 'Series', icon: 'crown', xp: 135, target: 3, value: m => m.epicCompletedShows },
    { id: 'five_shows_watching', title: 'Malabarista de tramas', desc: 'Ten 5 o más series «Viendo» a la vez. ¿De qué iba esta?', category: 'tv', categoryLabel: 'Series', icon: 'tv', xp: 35, target: 5, value: m => m.watchingShowsCount },
    { id: 'ten_shows_watching', title: 'Multiverso propio', desc: 'Ten 10 series «Viendo» a la vez y confunde los personajes.', category: 'tv', categoryLabel: 'Series', icon: 'tv', xp: 75, target: 10, value: m => m.watchingShowsCount },
    { id: 'standby_hoarder', title: 'Algún día volveré', desc: 'Deja 5 o más series «En espera». Promesa solemne.', category: 'tv', categoryLabel: 'Series', icon: 'clock', xp: 25, target: 5, value: m => m.standbyShowsCount },
    { id: 'dropped_one', title: 'Mejor dejarlo a tiempo', desc: 'Abandona tu primera serie. La vida es corta para relleno.', category: 'tv', categoryLabel: 'Series', icon: 'tv', xp: 15, target: 1, value: m => m.droppedShowsCount },
    { id: 'serial_dropper', title: 'Sin piedad con el piloto', desc: 'Abandona 5 series. Si no engancha en 20 minutos, puerta.', category: 'tv', categoryLabel: 'Series', icon: 'scale', xp: 55, target: 5, value: m => m.droppedShowsCount },
    { id: 'skipped_episode', title: 'Esto no ha pasado', desc: 'Salta un episodio de relleno o especial en cualquier serie.', category: 'tv', categoryLabel: 'Series', icon: 'tv', xp: 15, target: 1, value: m => m.skippedEpisodesCount },
    { id: 'two_hundred_fifty_eps', title: 'Media temporada', desc: 'Alcanza 250 episodios vistos.', category: 'tv', categoryLabel: 'Series', icon: 'tv', xp: 50, target: 250, value: m => m.watchedEpisodes },
    { id: 'five_series_done', title: 'Racha de finales', desc: 'Completa al 100% 5 series diferentes.', category: 'tv', categoryLabel: 'Series', icon: 'trophy', xp: 60, target: 5, value: m => m.completedShows },
    { id: 'binge_fifteen', title: 'Maratón olímpico', desc: 'Devora 15 o más episodios en un solo día.', category: 'tv', categoryLabel: 'Series', icon: 'flame', xp: 110, target: 15, value: m => m.maxSameDayBinge },
    { id: 'twenty_shows_watching', title: 'Heredero de tramas', desc: 'Mantén 20 series simultáneamente en tu lista de Viendo.', category: 'tv', categoryLabel: 'Series', icon: 'layers', xp: 85, target: 20, value: m => m.watchingShowsCount },
    // ── COLECCIÓN Y CRÍTICA (26) ──
    { id: 'genre_explorer', title: 'Paladar ecléctico', desc: 'Ve títulos de al menos 6 géneros distintos.', category: 'critic', categoryLabel: 'Colección', icon: 'compass', xp: 35, target: 6, value: m => m.distinctWatchedGenres },
    { id: 'genre_master', title: 'Omnívoro cultural', desc: 'Ve títulos de al menos 12 géneros distintos.', category: 'critic', categoryLabel: 'Colección', icon: 'compass', xp: 95, target: 12, value: m => m.distinctWatchedGenres },
    { id: 'first_favorite', title: 'Amor a primera vista', desc: 'Marca tu primer título favorito.', category: 'critic', categoryLabel: 'Colección', icon: 'heart', xp: 10, target: 1, value: m => m.favoritesCount },
    { id: 'fifteen_favorites', title: 'Altar cinéfilo', desc: 'Reúne 15 títulos en tus favoritos.', category: 'critic', categoryLabel: 'Colección', icon: 'heart', xp: 55, target: 15, value: m => m.favoritesCount },
    { id: 'sharp_pen', title: 'Pluma afilada', desc: 'Escribe 5 críticas personales.', category: 'critic', categoryLabel: 'Colección', icon: 'pen', xp: 40, target: 5, value: m => m.reviewsWritten },
    { id: 'essayist', title: 'Cronista oficial', desc: 'Escribe 20 críticas personales.', category: 'critic', categoryLabel: 'Colección', icon: 'pen', xp: 110, target: 20, value: m => m.reviewsWritten },
    { id: 'wordy_critic', title: 'Crítica con tesis', desc: 'Escribe una crítica personal de 200 caracteres o más.', category: 'critic', categoryLabel: 'Colección', icon: 'pen', xp: 35, target: 1, value: m => m.longReviewsCount },
    { id: 'fair_judge', title: 'Crítico de butaca', desc: 'Puntúa 15 títulos entre películas y series.', category: 'critic', categoryLabel: 'Colección', icon: 'star', xp: 35, target: 15, value: m => m.ratedItems },
    { id: 'veteran_judge', title: 'Jurado del festival', desc: 'Puntúa 75 títulos entre películas y series.', category: 'critic', categoryLabel: 'Colección', icon: 'star', xp: 100, target: 75, value: m => m.ratedItems },
    { id: 'centurion_judge', title: 'Academia privada', desc: 'Puntúa 200 títulos en tu biblioteca.', category: 'critic', categoryLabel: 'Colección', icon: 'crown', xp: 190, target: 200, value: m => m.ratedItems },
    { id: 'perfectionist_ten', title: 'Obra maestra absoluta', desc: 'Otorga un 10 redondo a un título. Cine con mayúsculas.', category: 'critic', categoryLabel: 'Colección', icon: 'sparkles', xp: 25, target: 1, value: m => m.tenRatingsCount },
    { id: 'zero_mercy', title: 'Devolver la entrada', desc: 'Puntúa con 2 o menos un título que no te devolvió esas horas.', category: 'critic', categoryLabel: 'Colección', icon: 'scale', xp: 25, target: 1, value: m => m.brutalRatingsCount },
    { id: 'optimist_critic', title: 'Entusiasta nato', desc: 'Puntúa 20 títulos con un 8 o más. Todo te flipa, qué bien.', category: 'critic', categoryLabel: 'Colección', icon: 'star', xp: 55, target: 20, value: m => m.highRatingsCount },
    { id: 'harsh_critic', title: 'Paladar exigente', desc: 'Puntúa 10 títulos con un 5 o menos. Aprobar contigo cuesta.', category: 'critic', categoryLabel: 'Colección', icon: 'scale', xp: 55, target: 10, value: m => m.lowRatingsCount },
    { id: 'guilty_pleasure', title: 'Placer culpable', desc: 'Pon ≥8 a un título con menos de 6,0 en TMDB. A mucha honra.', category: 'critic', categoryLabel: 'Colección', icon: 'heart', xp: 45, target: 1, value: m => m.guiltyPleasureCount },
    { id: 'contrarian', title: 'A contracorriente total', desc: 'Pon ≤4 a un título con ≥8,0 en TMDB. Contigo no cuela el hype.', category: 'critic', categoryLabel: 'Colección', icon: 'scale', xp: 45, target: 1, value: m => m.contrarianCount },
    { id: 'curator', title: 'Comisario de cine', desc: 'Crea 3 listas personalizadas.', category: 'critic', categoryLabel: 'Colección', icon: 'layers', xp: 30, target: 3, value: m => m.customLists },
    { id: 'archivist', title: 'Gran archivista', desc: 'Crea 8 listas personalizadas.', category: 'critic', categoryLabel: 'Colección', icon: 'layers', xp: 85, target: 8, value: m => m.customLists },
    { id: 'packed_list', title: 'Lista de referencia', desc: 'Reúne al menos 15 títulos en una misma lista.', category: 'critic', categoryLabel: 'Colección', icon: 'bookmark', xp: 60, target: 15, value: m => m.maxListSize },
    { id: 'mega_list', title: 'Enciclopedia viviente', desc: 'Reúne 30 o más títulos dentro de una sola lista.', category: 'critic', categoryLabel: 'Colección', icon: 'bookmark', xp: 100, target: 30, value: m => m.maxListSize },
    { id: 'saga_ticket_1', title: 'Coleccionista de taquilla', desc: 'Completa todas las entregas estrenadas de una saga cinematográfica.', category: 'critic', categoryLabel: 'Colección', icon: 'ticket', xp: 60, target: 1, value: m => m.completedSagasCount },
    { id: 'saga_ticket_3', title: 'Trilogías en vena', desc: 'Completa 3 colecciones cinematográficas enteras.', category: 'critic', categoryLabel: 'Colección', icon: 'ticket', xp: 150, target: 3, value: m => m.completedSagasCount },
    { id: 'fifty_ratings', title: 'Cincuenta veredictos', desc: 'Puntúa 50 títulos en tu filmoteca.', category: 'critic', categoryLabel: 'Colección', icon: 'star', xp: 60, target: 50, value: m => m.ratedItems },
    { id: 'thirty_favorites', title: 'Panteón de favoritos', desc: 'Guarda 30 títulos en tu lista de favoritos.', category: 'critic', categoryLabel: 'Colección', icon: 'heart', xp: 80, target: 30, value: m => m.favoritesCount },
    { id: 'saga_ticket_5', title: 'Maestro de sagas', desc: 'Completa 5 colecciones cinematográficas enteras en Colecciones.', category: 'critic', categoryLabel: 'Colección', icon: 'ticket', xp: 160, target: 5, value: m => m.completedSagasCount },
    { id: 'ten_reviews', title: 'Columnista habitual', desc: 'Escribe al menos 10 críticas o notas en tus títulos.', category: 'critic', categoryLabel: 'Colección', icon: 'pen', xp: 70, target: 10, value: m => m.reviewsWritten },
    // ── HÁBITOS Y SELECTOR (21) ──
    { id: 'midnight_snack', title: 'Solo un capítulo más...', desc: 'Registra actividad entre las 00:00 y las 01:59. Spoiler: nunca es uno.', category: 'habits', categoryLabel: 'Hábitos', icon: 'moon', xp: 25, target: 1, value: m => m.midnightSnackCount },
    { id: 'night_owl', title: 'Noctámbulo', desc: 'Registra un episodio o película entre la 01:00 y las 05:59.', category: 'habits', categoryLabel: 'Hábitos', icon: 'moon', xp: 30, target: 1, value: m => m.nightOwlCount },
    { id: 'night_owl_habit', title: 'Vampiro de sofá', desc: 'Registra contenido de madrugada 5 veces.', category: 'habits', categoryLabel: 'Hábitos', icon: 'moon', xp: 80, target: 5, value: m => m.nightOwlCount },
    { id: 'early_bird', title: 'Con el café en la mano', desc: 'Marca contenido entre las 06:00 y las 08:59 antes de empezar el día.', category: 'habits', categoryLabel: 'Hábitos', icon: 'coffee', xp: 35, target: 1, value: m => m.earlyBirdCount },
    { id: 'backlog_mountain', title: 'Síndrome de Diógenes', desc: 'Acumula 50 pendientes y sigue diciendo «no hay nada que ver».', category: 'habits', categoryLabel: 'Hábitos', icon: 'layers', xp: 40, target: 50, value: m => m.pendingItemsCount },
    { id: 'backlog_abyss', title: 'Lista sin fondo', desc: 'Acumula 150 títulos pendientes. Necesitas tres vidas.', category: 'habits', categoryLabel: 'Hábitos', icon: 'layers', xp: 90, target: 150, value: m => m.pendingItemsCount },
    { id: 'indecisive_pro', title: 'Duda crónica', desc: 'Ten 10 títulos metidos en la ruleta del Selector.', category: 'habits', categoryLabel: 'Hábitos', icon: 'dice', xp: 30, target: 10, value: m => m.selectorPoolSize },
    { id: 'selector_first_spin', title: 'Mano inocente', desc: 'Usa la ruleta del Selector por primera vez.', category: 'habits', categoryLabel: 'Hábitos', icon: 'dice', xp: 15, target: 1, value: m => m.selectorSpins },
    { id: 'selector_ten_spins', title: 'En manos del azar', desc: 'Realiza 10 sorteos en el Selector.', category: 'habits', categoryLabel: 'Hábitos', icon: 'dice', xp: 55, target: 10, value: m => m.selectorSpins },
    { id: 'selector_twentyfive', title: 'Adicto a la ruleta', desc: 'Gira el Selector 25 veces para que decida por ti.', category: 'habits', categoryLabel: 'Hábitos', icon: 'dice', xp: 100, target: 25, value: m => m.selectorSpins },
    { id: 'destiny_fulfilled', title: 'Destino cumplido', desc: 'Completa un título elegido al azar por el Selector.', category: 'habits', categoryLabel: 'Hábitos', icon: 'dice', xp: 35, target: 1, value: m => m.selectorCompletedCount },
    { id: 'destiny_master', title: 'Oráculo del Selector', desc: 'Completa 5 títulos elegidos por el Selector.', category: 'habits', categoryLabel: 'Hábitos', icon: 'crown', xp: 110, target: 5, value: m => m.selectorCompletedCount },
    { id: 'polar_judge', title: 'Juez implacable', desc: 'Puntúa un título con ≤3 y otro con ≥9 el mismo día.', category: 'habits', categoryLabel: 'Hábitos', icon: 'scale', xp: 40, target: 1, value: m => (m.twoExtremesAchieved ? 1 : 0) },
    { id: 'total_hours_500', title: 'Medio millar de horas', desc: 'Acumula 500 horas totales entre series y películas.', category: 'habits', categoryLabel: 'Hábitos', icon: 'hourglass', xp: 140, target: 500, value: m => m.totalHoursWatched },
    { id: 'total_hours_1000', title: 'Mil horas de pantalla', desc: 'Más de 41 días seguidos viendo historias sin parpadear.', category: 'habits', categoryLabel: 'Hábitos', icon: 'crown', xp: 240, target: 1000, value: m => m.totalHoursWatched },
    { id: 'selector_fifty_spins', title: 'Ludopatía cinéfila', desc: 'Gira la ruleta del Selector al menos 50 veces.', category: 'habits', categoryLabel: 'Hábitos', icon: 'dice', xp: 100, target: 50, value: m => m.selectorSpins },
    { id: 'selector_five_fulfilled', title: 'Destino quintuplicado', desc: 'Completa 5 títulos elegidos al azar en el Selector.', category: 'habits', categoryLabel: 'Hábitos', icon: 'sparkles', xp: 90, target: 5, value: m => m.selectorCompletedCount },
    { id: 'backlog_everest', title: 'El Everest de pendientes', desc: 'Acumula más de 200 títulos en tu lista de pendientes.', category: 'habits', categoryLabel: 'Hábitos', icon: 'bookmark', xp: 100, target: 200, value: m => m.pendingItemsCount },
    { id: 'total_hours_2000', title: 'Dos mil horas de viaje', desc: 'Alcanza 2.000 horas consumidas entre cine y series.', category: 'habits', categoryLabel: 'Hábitos', icon: 'crown', xp: 260, target: 2000, value: m => m.totalHoursWatched },
    { id: 'night_owl_legend', title: 'Señor de la Madrugada', desc: 'Mira 15 episodios de madrugada (entre la 1:00 y las 6:00).', category: 'habits', categoryLabel: 'Hábitos', icon: 'moon', xp: 80, target: 15, value: m => m.nightOwlCount },
    { id: 'early_bird_champion', title: 'Cine matinal pro', desc: 'Mira 10 episodios o sesiones a primera hora (6:00 a 9:00 AM).', category: 'habits', categoryLabel: 'Hábitos', icon: 'coffee', xp: 70, target: 10, value: m => m.earlyBirdCount },
];

export const GAMIFICATION_THEMES = [
    { id: 'default', label: 'Obsidiana', lightLabel: 'Zafiro Día', swatch: '#facc15', bgSwatch: '#070709', metaColor: '#070709', lightSwatch: '#2563eb', lightBgSwatch: '#f4f6fb', lightMetaColor: '#f4f6fb', unlockLabel: 'Incluido', isUnlocked: () => true },
    { id: 'oled', label: 'OLED Puro', lightLabel: 'Blanco Puro', swatch: '#facc15', bgSwatch: '#000000', metaColor: '#000000', lightSwatch: '#1d4ed8', lightBgSwatch: '#ffffff', lightMetaColor: '#ffffff', unlockLabel: 'Nivel 10', isUnlocked: summary => summary.level >= 10 },
    { id: 'cinema', label: 'Cine Clásico', swatch: '#e5b869', bgSwatch: '#0d0a08', metaColor: '#0d0a08', lightSwatch: '#b45309', lightBgSwatch: '#faf7f2', lightMetaColor: '#faf7f2', unlockLabel: 'Nivel 20', isUnlocked: summary => summary.level >= 20 },
    { id: 'neon', label: 'Medianoche Neón', lightLabel: 'Cian Día', swatch: '#38bdf8', bgSwatch: '#060912', metaColor: '#060912', lightSwatch: '#0284c7', lightBgSwatch: '#f1f8fd', lightMetaColor: '#f1f8fd', unlockLabel: 'Nivel 30', isUnlocked: summary => summary.level >= 30 },
    { id: 'emerald', label: 'Bosque Esmeralda', swatch: '#34d399', bgSwatch: '#050b09', metaColor: '#050b09', lightSwatch: '#059669', lightBgSwatch: '#f1fbf7', lightMetaColor: '#f1fbf7', unlockLabel: 'Nivel 40', isUnlocked: summary => summary.level >= 40 },
    { id: 'terracotta', label: 'Ámbar Terracota', swatch: '#fb923c', bgSwatch: '#0f0805', metaColor: '#0f0805', lightSwatch: '#c2410c', lightBgSwatch: '#fbf6f2', lightMetaColor: '#fbf6f2', unlockLabel: 'Nivel 50', isUnlocked: summary => summary.level >= 50 },
    { id: 'crimson', label: 'Terciopelo Carmesí', swatch: '#fb7185', bgSwatch: '#0e0609', metaColor: '#0e0609', lightSwatch: '#be123c', lightBgSwatch: '#fdf3f6', lightMetaColor: '#fdf3f6', unlockLabel: 'Nivel 60', isUnlocked: summary => summary.level >= 60 },
    { id: 'royal', label: 'Púrpura Imperial', swatch: '#a78bfa', bgSwatch: '#080612', metaColor: '#080612', lightSwatch: '#6d28d9', lightBgSwatch: '#f6f3fe', lightMetaColor: '#f6f3fe', unlockLabel: 'Nivel 70', isUnlocked: summary => summary.level >= 70 },
    { id: 'solaris', label: 'Oro de Festival', swatch: '#fbbf24', bgSwatch: '#0b0905', metaColor: '#0b0905', lightSwatch: '#b45309', lightBgSwatch: '#fcf9ef', lightMetaColor: '#fcf9ef', unlockLabel: 'Nivel 80', isUnlocked: summary => summary.level >= 80 },
    { id: 'platinum', label: 'Platino Glacial', swatch: '#bae6fd', bgSwatch: '#06090e', metaColor: '#06090e', lightSwatch: '#334155', lightBgSwatch: '#f3f6fa', lightMetaColor: '#f3f6fa', unlockLabel: 'Nivel 90', isUnlocked: summary => summary.level >= 90 },
    { id: 'imperial', label: 'Champán Real', swatch: '#f5c478', bgSwatch: '#09060b', metaColor: '#09060b', lightSwatch: '#92400e', lightBgSwatch: '#faf6ee', lightMetaColor: '#faf6ee', unlockLabel: 'Nivel 100', isUnlocked: summary => summary.level >= 100 },
];

export const GAMIFICATION_POSTER_STYLES = [
    { id: 'default', label: 'Estándar', swatch: '#71717a', lightSwatch: '#64748b', unlockLabel: 'Incluido', isUnlocked: () => true },
    { id: 'glass', label: 'Cristal pulido', swatch: '#e2e8f0', lightSwatch: '#94a3b8', unlockLabel: 'Nivel 10', isUnlocked: summary => summary.level >= 10 },
    { id: 'cinema_glow', label: 'Brillo de Cartelera', swatch: '#38bdf8', lightSwatch: '#2563eb', unlockLabel: 'Nivel 20', isUnlocked: summary => summary.level >= 20 },
    { id: 'matte_film', label: 'Mate 35mm', swatch: '#e5b869', lightSwatch: '#b45309', unlockLabel: 'Nivel 30', isUnlocked: summary => summary.level >= 30 },
    { id: 'collector', label: 'Edición Coleccionista', swatch: '#facc15', lightSwatch: '#d97706', unlockLabel: 'Nivel 45', isUnlocked: summary => summary.level >= 45 },
    { id: 'holo_foil', label: 'Borde Prismático', swatch: '#a78bfa', lightSwatch: '#7c3aed', unlockLabel: 'Nivel 60', isUnlocked: summary => summary.level >= 60 },
    { id: 'legend', label: 'Cartel de Gala', swatch: '#fb7185', lightSwatch: '#be123c', unlockLabel: 'Nivel 80', isUnlocked: summary => summary.level >= 80 },
    { id: 'archive_gold', label: 'Edición de Archivo', swatch: '#f5c478', lightSwatch: '#92400e', unlockLabel: 'Nivel 100', isUnlocked: summary => summary.level >= 100 },
];

const WRAPPED_STYLE_UNLOCKS = [
    { id: 'simple', label: 'Esencial', isUnlocked: () => true },
    { id: 'editorial', label: 'Editorial', isUnlocked: summary => summary.level >= 15 },
    { id: 'kinetic', label: 'Cinético', isUnlocked: summary => summary.level >= 30 },
    { id: 'prisma', label: 'Prisma', isUnlocked: summary => summary.level >= 50 },
    { id: 'banner', label: 'Cine Banner', isUnlocked: summary => summary.level >= 70 },
    { id: 'legend_banner', label: 'Edición Leyenda', isUnlocked: summary => summary.level >= 100 },
];

function getLocalDateKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

export function getGamificationState() {
    const { AppState } = getAppRuntime();
    if (!AppState.gamification) {
        AppState.gamification = normalizeGamificationState();
    }
    return AppState.gamification;
}

function normalizeGamificationGenre(raw) {
    return String(raw || '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
}

const SAGA_COLLECTIONS_STORAGE_KEY = 'seenit_saga_collections_v1';
const SAGA_COLLECTIONS_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const collectibleMetaAttemptCounts = new Map();
let collectibleHydrationPromise = null;
let collectibleHydrationTimer = null;
let sagaCollectionsMemoryCache = null;
let sagaCollectionsIdbHydrated = false;
let sagaCollectionsIdbPromise = null;
let sagaCollectionsVersion = 0;
let collectibleAttemptVersion = 0;

let ticketsProgressMemo = { key: null, value: null };
let gamificationMetricsMemo = { key: null, value: null };
let gamificationSummaryMemo = { key: null, metricsRef: null, value: null };
const gamificationMemoStats = {
    ticketsHits: 0,
    ticketsMisses: 0,
    metricsHits: 0,
    metricsMisses: 0,
    summaryHits: 0,
    summaryMisses: 0,
};

export function invalidateGamificationCache() {
    ticketsProgressMemo = { key: null, value: null };
    gamificationMetricsMemo = { key: null, value: null };
    gamificationSummaryMemo = { key: null, metricsRef: null, value: null };
}

export function getGamificationMemoStats() {
    return { ...gamificationMemoStats };
}

function setCollectibleAttemptCount(key, count) {
    collectibleMetaAttemptCounts.set(key, count);
    collectibleAttemptVersion += 1;
}

function canAttemptCollectibleKey(key) {
    return (collectibleMetaAttemptCounts.get(key) || 0) < 3;
}

function readLegacySagaCollectionsFromLocalStorage() {
    if (typeof localStorage === 'undefined') return null;
    try {
        const raw = localStorage.getItem(SAGA_COLLECTIONS_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return (parsed && typeof parsed === 'object') ? parsed : null;
    } catch (_) {
        return null;
    }
}

function removeLegacySagaCollectionsFromLocalStorage() {
    if (typeof localStorage === 'undefined') return;
    try {
        localStorage.removeItem(SAGA_COLLECTIONS_STORAGE_KEY);
    } catch (_) { /* ignore */ }
}

function trimSagaCollectionsCache(cacheObj) {
    const entries = Object.entries(cacheObj || {})
        .filter(([, val]) => val && typeof val === 'object')
        .sort((a, b) => (Number(b[1]?.fetchedAt) || 0) - (Number(a[1]?.fetchedAt) || 0))
        .slice(0, 220);
    return Object.fromEntries(entries);
}

function mergeSagaCacheRecords(baseObj, overlayObj) {
    const merged = { ...(baseObj || {}) };
    for (const [key, val] of Object.entries(overlayObj || {})) {
        if (!val || typeof val !== 'object') continue;
        const prev = merged[key];
        if (!prev || (Number(val.fetchedAt) || 0) >= (Number(prev.fetchedAt) || 0)) {
            merged[key] = val;
        }
    }
    return trimSagaCollectionsCache(merged);
}

export function hydrateSagaCollectionsCacheFromIdb() {
    if (sagaCollectionsIdbHydrated) {
        return Promise.resolve(sagaCollectionsMemoryCache || {});
    }
    if (sagaCollectionsIdbPromise) return sagaCollectionsIdbPromise;

    const rt = getAppRuntime();
    if (typeof rt?.idbGet !== 'function') {
        sagaCollectionsIdbHydrated = true;
        return Promise.resolve(loadSagaCollectionsCache());
    }

    sagaCollectionsIdbPromise = (async () => {
        try {
            const [idbData, legacyLs] = await Promise.all([
                rt.idbGet(SAGA_COLLECTIONS_STORAGE_KEY),
                Promise.resolve(readLegacySagaCollectionsFromLocalStorage()),
            ]);
            const validIdb = (idbData && typeof idbData === 'object') ? idbData : null;
            let merged = mergeSagaCacheRecords(legacyLs, validIdb);
            merged = mergeSagaCacheRecords(merged, sagaCollectionsMemoryCache);

            const prevCount = sagaCollectionsMemoryCache ? Object.keys(sagaCollectionsMemoryCache).length : 0;
            sagaCollectionsMemoryCache = merged;
            sagaCollectionsIdbHydrated = true;
            sagaCollectionsVersion += 1;
            invalidateGamificationCache();

            if (legacyLs && Object.keys(legacyLs).length > 0 && typeof rt.idbSet === 'function') {
                const saved = await rt.idbSet(SAGA_COLLECTIONS_STORAGE_KEY, merged);
                if (saved) removeLegacySagaCollectionsFromLocalStorage();
            } else if (legacyLs) {
                removeLegacySagaCollectionsFromLocalStorage();
            }

            if (Object.keys(merged).length > prevCount) {
                if (rt.AppState?.currentTab === 'profile'
                    && rt.AppState?.currentProfileTab === 'achievements'
                    && rt.isGamificationEnabled?.()) {
                    renderProfileAchievements();
                }
            }
            return sagaCollectionsMemoryCache;
        } catch (_) {
            sagaCollectionsIdbHydrated = true;
            return loadSagaCollectionsCache();
        } finally {
            sagaCollectionsIdbPromise = null;
        }
    })();

    return sagaCollectionsIdbPromise;
}

function loadSagaCollectionsCache() {
    if (!sagaCollectionsIdbHydrated && !sagaCollectionsIdbPromise) {
        const rt = getAppRuntime();
        if (typeof rt?.idbGet === 'function') {
            void hydrateSagaCollectionsCacheFromIdb();
        }
    }
    if (sagaCollectionsMemoryCache) return sagaCollectionsMemoryCache;
    const legacy = readLegacySagaCollectionsFromLocalStorage();
    sagaCollectionsMemoryCache = legacy ? trimSagaCollectionsCache(legacy) : {};
    return sagaCollectionsMemoryCache;
}

function saveSagaCollectionsCache(cacheObj) {
    try {
        const trimmed = trimSagaCollectionsCache(cacheObj);
        sagaCollectionsMemoryCache = trimmed;
        sagaCollectionsVersion += 1;
        invalidateGamificationCache();
        const rt = getAppRuntime();
        if (typeof rt?.idbSet === 'function') {
            void rt.idbSet(SAGA_COLLECTIONS_STORAGE_KEY, trimmed).then((saved) => {
                if (saved) {
                    removeLegacySagaCollectionsFromLocalStorage();
                } else if (typeof localStorage !== 'undefined') {
                    try {
                        localStorage.setItem(SAGA_COLLECTIONS_STORAGE_KEY, JSON.stringify(trimmed));
                    } catch (_) { /* ignore */ }
                }
            });
            return;
        }
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem(SAGA_COLLECTIONS_STORAGE_KEY, JSON.stringify(trimmed));
        }
    } catch (_) {}
}

export function clearSagaCollectionsCache() {
    sagaCollectionsMemoryCache = {};
    sagaCollectionsIdbHydrated = true;
    sagaCollectionsVersion += 1;
    invalidateGamificationCache();
    const rt = getAppRuntime();
    if (typeof rt?.idbSet === 'function') {
        void rt.idbSet(SAGA_COLLECTIONS_STORAGE_KEY, {});
    }
    removeLegacySagaCollectionsFromLocalStorage();
}

function getCachedSagaCollection(collectionId) {
    const id = Number(collectionId);
    if (!Number.isFinite(id) || id <= 0) return null;
    const cache = loadSagaCollectionsCache();
    const entry = cache[String(id)];
    if (!entry || typeof entry !== 'object') return null;
    return entry;
}

function setCachedSagaCollection(collectionData) {
    const id = Number(collectionData?.id);
    if (!Number.isFinite(id) || id <= 0) return;
    const cache = loadSagaCollectionsCache();
    cache[String(id)] = {
        id,
        name: String(collectionData.name || 'Saga').trim(),
        poster: collectionData.poster || null,
        backdrop: collectionData.backdrop || null,
        parts: Array.isArray(collectionData.parts) ? collectionData.parts : [],
        fetchedAt: Date.now(),
    };
    saveSagaCollectionsCache(cache);
}

function formatSagaRuntimeLabel(totalMinutes) {
    const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
    if (!mins) return '';
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h > 0 && m > 0) return `${h}h ${m}m`;
    if (h > 0) return `${h}h`;
    return `${m}m`;
}

function computeVintageTicketsFingerprint(AppState, todayIso) {
    const movies = AppState?.movies || [];
    const parts = [todayIso, sagaCollectionsVersion, collectibleAttemptVersion, movies.length];
    for (let i = 0; i < movies.length; i += 1) {
        const m = movies[i];
        const genStr = Array.isArray(m.generos) ? m.generos.join('|') : '';
        parts.push(
            `${Number(m.id_tmdb) || 0}:${m.estado || ''}:${Number(m.coleccion?.id) || 0}:${Number(m.runtime) || 0}:${Number(m.puntuacion) || 0}:${m.updatedAt || m.lastModified || ''}:${m.fecha_estreno || ''}:${genStr}`,
        );
    }
    return parts.join(';');
}

export function computeVintageTicketsProgress() {
    const { AppState } = getAppRuntime();
    const todayIso = getLocalDateKey(new Date());
    const memoKey = computeVintageTicketsFingerprint(AppState, todayIso);
    if (ticketsProgressMemo.key === memoKey && ticketsProgressMemo.value) {
        gamificationMemoStats.ticketsHits += 1;
        return ticketsProgressMemo.value;
    }
    gamificationMemoStats.ticketsMisses += 1;
    const movies = AppState?.movies || [];
    const moviesById = new Map();
    const groupsByCollectionId = new Map();

    for (const m of movies) {
        const id = Number(m.id_tmdb);
        if (Number.isFinite(id) && id > 0) moviesById.set(id, m);
        const colId = Number(m.coleccion?.id);
        if (!Number.isFinite(colId) || colId <= 0) continue;
        if (!groupsByCollectionId.has(colId)) {
            groupsByCollectionId.set(colId, {
                id: colId,
                meta: m.coleccion,
                libraryMovies: [],
            });
        }
        groupsByCollectionId.get(colId).libraryMovies.push(m);
    }

    const completedTickets = [];
    const inProgressTickets = [];
    const pendingCollectionFetchIds = [];

    for (const [colId, group] of groupsByCollectionId.entries()) {
        const cached = getCachedSagaCollection(colId);
        if (!cached || (Date.now() - (Number(cached.fetchedAt) || 0) > SAGA_COLLECTIONS_TTL_MS)) {
            if (canAttemptCollectibleKey(`col:${colId}`)) {
                pendingCollectionFetchIds.push(colId);
            }
        }
        if (!cached || !Array.isArray(cached.parts) || !cached.parts.length) continue;

        const allParts = cached.parts;
        const releasedParts = allParts.filter((part) => {
            const libMovie = moviesById.get(Number(part.id_tmdb));
            const isWatched = libMovie && normalizeStatus(libMovie.estado) === 'completed';
            if (isWatched) return true;
            if (!part.fecha_estreno) return false;
            return String(part.fecha_estreno).slice(0, 10) <= todayIso;
        });

        if (releasedParts.length < 2) continue;

        let watchedCount = 0;
        let totalRuntime = 0;
        let ratedSum = 0;
        let ratedCount = 0;
        let latestActivity = 0;
        const genresSet = new Set();

        const enrichedParts = releasedParts.map((part) => {
            const libMovie = moviesById.get(Number(part.id_tmdb)) || null;
            const st = libMovie ? normalizeStatus(libMovie.estado) : null;
            const isWatched = st === 'completed';
            if (libMovie) {
                if (isWatched) {
                    watchedCount += 1;
                    const rt = Number(libMovie.runtime);
                    if (Number.isFinite(rt) && rt > 0) totalRuntime += rt;
                    const actMs = Date.parse(libMovie.updatedAt || libMovie.lastModified || libMovie.fecha_estreno || 0);
                    if (Number.isFinite(actMs) && actMs > latestActivity) latestActivity = actMs;
                }
                const score = Number(libMovie.puntuacion);
                if (Number.isFinite(score) && score > 0) {
                    ratedSum += score;
                    ratedCount += 1;
                }
                if (Array.isArray(libMovie.generos)) {
                    for (const g of libMovie.generos) {
                        const clean = String(g || '').trim();
                        if (clean) genresSet.add(clean);
                    }
                }
            }
            return {
                ...part,
                inLibrary: Boolean(libMovie),
                estado: st,
                isWatched,
                puntuacion: libMovie ? (Number(libMovie.puntuacion) || 0) : 0,
            };
        });

        if (watchedCount === 0) continue;

        for (const lm of group.libraryMovies) {
            if (Array.isArray(lm.generos)) {
                for (const g of lm.generos) {
                    const clean = String(g || '').trim();
                    if (clean) genresSet.add(clean);
                }
            }
            const actMs = Date.parse(lm.updatedAt || lm.lastModified || lm.fecha_estreno || 0);
            if (Number.isFinite(actMs) && actMs > latestActivity) latestActivity = actMs;
        }
        const generos = [...genresSet].sort((a, b) => a.localeCompare(b, 'es'));

        const futureParts = allParts
            .filter(p => !releasedParts.some(rp => rp.id_tmdb === p.id_tmdb))
            .map(p => ({ ...p, inLibrary: moviesById.has(Number(p.id_tmdb)), estado: null, isWatched: false, isFuture: true }));

        const isCompleted = watchedCount >= releasedParts.length;
        const ticket = {
            id: colId,
            name: cached.name || group.meta?.name || 'Saga cinematográfica',
            poster: cached.poster || group.meta?.poster || null,
            backdrop: cached.backdrop || group.meta?.backdrop || null,
            serialCode: `SN-${String(colId).slice(-4).padStart(4, '0')}`,
            parts: enrichedParts,
            futureParts,
            watchedCount,
            totalReleased: releasedParts.length,
            remainingCount: Math.max(0, releasedParts.length - watchedCount),
            totalRuntimeLabel: formatSagaRuntimeLabel(totalRuntime),
            avgRatingLabel: ratedCount > 0 ? (ratedSum / ratedCount).toFixed(1) : '',
            isCompleted,
            generos,
            latestActivity: latestActivity || colId,
        };

        if (isCompleted) {
            completedTickets.push(ticket);
        } else {
            inProgressTickets.push(ticket);
        }
    }

    completedTickets.sort((a, b) => {
        if (b.latestActivity !== a.latestActivity) {
            return b.latestActivity - a.latestActivity;
        }
        return a.name.localeCompare(b.name, 'es');
    });
    inProgressTickets.sort((a, b) => {
        if (a.remainingCount !== b.remainingCount) return a.remainingCount - b.remainingCount;
        const aRatio = a.watchedCount / Math.max(1, a.totalReleased);
        const bRatio = b.watchedCount / Math.max(1, b.totalReleased);
        if (bRatio !== aRatio) return bRatio - aRatio;
        return a.name.localeCompare(b.name, 'es');
    });

    const result = {
        completedTickets,
        inProgressTickets,
        allTickets: [...completedTickets, ...inProgressTickets],
        completedSagasCount: completedTickets.length,
        inProgressCount: inProgressTickets.length,
        pendingCollectionFetchIds,
    };
    ticketsProgressMemo = { key: memoKey, value: result };
    return result;
}

function getPendingCollectibleHydrationTargets() {
    const { AppState } = getAppRuntime();
    const moviesNeedingMeta = (AppState?.movies || []).filter((m) => {
        if (normalizeStatus(m.estado) !== 'completed') return false;
        if (!canAttemptCollectibleKey(`movie:${m.id_tmdb}`)) return false;
        return m.coleccion === undefined;
    });

    const seenColIds = new Set();
    const collectionsNeedingDetails = [];
    for (const m of (AppState?.movies || [])) {
        if (normalizeStatus(m.estado) !== 'completed') continue;
        const colId = Number(m.coleccion?.id);
        if (!Number.isFinite(colId) || colId <= 0 || seenColIds.has(colId)) continue;
        seenColIds.add(colId);
        if (!canAttemptCollectibleKey(`col:${colId}`)) continue;
        const cached = getCachedSagaCollection(colId);
        if (!cached || (Date.now() - (Number(cached.fetchedAt) || 0) > SAGA_COLLECTIONS_TTL_MS)) {
            collectionsNeedingDetails.push(colId);
        }
    }

    return { moviesNeedingMeta, collectionsNeedingDetails };
}

function hasAnyPendingCollectibleMeta() {
    const { moviesNeedingMeta, collectionsNeedingDetails } = getPendingCollectibleHydrationTargets();
    return moviesNeedingMeta.length > 0 || collectionsNeedingDetails.length > 0;
}

export function scheduleCollectibleMetaHydration(delayMs = 250) {
    if (collectibleHydrationTimer) {
        clearTimeout(collectibleHydrationTimer);
    }
    collectibleHydrationTimer = setTimeout(() => {
        collectibleHydrationTimer = null;
        void ensureGamificationCollectibleMeta();
    }, delayMs);
}

async function ensureGamificationCollectibleMeta() {
    const rt = getAppRuntime();
    const { AppState } = rt;
    if (collectibleHydrationPromise) return collectibleHydrationPromise;
    if (typeof getMovieFilterMeta !== 'function' && typeof getCollectionDetails !== 'function') return false;

    await hydrateSagaCollectionsCacheFromIdb();

    const targets = getPendingCollectibleHydrationTargets();
    if (!targets.moviesNeedingMeta.length && !targets.collectionsNeedingDetails.length) {
        const g = getGamificationState();
        if (!g.counters.ticketsSeeded) {
            evaluateGamification({ skipCollectibleToasts: true });
        }
        return false;
    }

    collectibleHydrationPromise = (async () => {
        let libraryChanged = false;
        let cacheChanged = false;

        const movieBatch = targets.moviesNeedingMeta.slice(0, 24);
        if (movieBatch.length && typeof getMovieFilterMeta === 'function') {
            await rt.mapPool(movieBatch, 5, async (movie) => {
                const key = `movie:${movie.id_tmdb}`;
                try {
                    const meta = await getMovieFilterMeta(movie.id_tmdb);
                    setCollectibleAttemptCount(key, 3);
                    if (Array.isArray(meta?.paises) && !Array.isArray(movie.paises)) {
                        movie.paises = [...meta.paises];
                        libraryChanged = true;
                    }
                    if (meta && 'coleccion' in meta && movie.coleccion === undefined) {
                        movie.coleccion = meta.coleccion ?? null;
                        libraryChanged = true;
                    }
                    if (Array.isArray(meta?.generos) && meta.generos.length && !movie.generos?.length) {
                        movie.generos = meta.generos;
                        libraryChanged = true;
                    }
                    if (Number(meta?.runtime) > 0 && !(Number(movie.runtime) > 0)) {
                        movie.runtime = Number(meta.runtime);
                        libraryChanged = true;
                    }
                } catch (err) {
                    const nextTries = err?.status === 404 ? 3 : ((collectibleMetaAttemptCounts.get(key) || 0) + 1);
                    setCollectibleAttemptCount(key, nextTries);
                    console.warn('[App] Meta saga película:', movie.titulo, err);
                }
            });
        }

        const refreshedTargets = getPendingCollectibleHydrationTargets();
        const colBatch = refreshedTargets.collectionsNeedingDetails.slice(0, 12);
        if (colBatch.length && typeof getCollectionDetails === 'function') {
            await rt.mapPool(colBatch, 5, async (colId) => {
                const key = `col:${colId}`;
                try {
                    const col = await getCollectionDetails(colId);
                    setCollectibleAttemptCount(key, 3);
                    if (col && Number(col.id) > 0) {
                        setCachedSagaCollection(col);
                        cacheChanged = true;
                    }
                } catch (err) {
                    const nextTries = err?.status === 404 ? 3 : ((collectibleMetaAttemptCounts.get(key) || 0) + 1);
                    setCollectibleAttemptCount(key, nextTries);
                    console.warn('[App] Meta saga TMDB:', colId, err);
                }
            });
        }

        if (libraryChanged) {
            rt.saveLocalData?.();
        }
        if (libraryChanged || cacheChanged) {
            const g = getGamificationState();
            const isInitialBackfill = !g.counters.ticketsSeeded;
            evaluateGamification({
                silent: isInitialBackfill,
                skipCollectibleToasts: isInitialBackfill,
            });
            if (AppState.currentTab === 'profile' && AppState.currentProfileTab === 'achievements' && rt.isGamificationEnabled?.()) {
                renderProfileAchievements();
            }
            if (AppState.collectibleModalState?.kind === 'ticket') {
                openVintageTicketModal(AppState.collectibleModalState.id);
            }
        } else {
            const g = getGamificationState();
            if (!g.counters.ticketsSeeded && !hasAnyPendingCollectibleMeta()) {
                evaluateGamification({ silent: true, skipCollectibleToasts: true });
            }
            if (AppState.currentTab === 'profile' && AppState.currentProfileTab === 'achievements' && rt.isGamificationEnabled?.()) {
                renderProfileAchievements();
            }
        }

        if (hasAnyPendingCollectibleMeta()) {
            const isViewingAchievements = AppState.currentTab === 'profile' && AppState.currentProfileTab === 'achievements';
            scheduleCollectibleMetaHydration(isViewingAchievements ? 250 : 900);
        }
        return libraryChanged || cacheChanged;
    })().finally(() => {
        collectibleHydrationPromise = null;
    });

    return collectibleHydrationPromise;
}

export async function recheckVintageSagas() {
    const rt = getAppRuntime();
    const { AppState } = rt;
    collectibleMetaAttemptCounts.clear();
    collectibleAttemptVersion += 1;
    invalidateGamificationCache();
    await hydrateSagaCollectionsCacheFromIdb();
    const cache = loadSagaCollectionsCache();
    for (const entry of Object.values(cache)) {
        if (entry && typeof entry === 'object') {
            entry.fetchedAt = 0;
        }
    }
    saveSagaCollectionsCache(cache);

    let resetNullCount = 0;
    for (const m of (AppState.movies || [])) {
        if (normalizeStatus(m.estado) !== 'completed') continue;
        if (m.coleccion === null) {
            delete m.coleccion;
            resetNullCount += 1;
        }
    }
    if (resetNullCount > 0) {
        rt.saveLocalData?.();
    }

    if (AppState.currentTab === 'profile' && AppState.currentProfileTab === 'achievements' && rt.isGamificationEnabled?.()) {
        renderProfileAchievements();
    }
    await ensureGamificationCollectibleMeta();
    if (hasAnyPendingCollectibleMeta()) {
        rt.showToast?.('Analizando sagas de tu videoteca…', 'info');
    } else {
        rt.showToast?.('Sagas cinematográficas actualizadas', 'success');
    }
}

function computeGamificationMetricsFingerprint(AppState, g, ticketsKey) {
    const movies = AppState?.movies || [];
    const shows = AppState?.shows || [];
    const lists = AppState?.lists || [];
    const counters = g?.counters || {};
    const parts = [
        ticketsKey,
        Number(AppState?.libraryRevision) || 0,
        movies.length,
        shows.length,
        lists.length,
        (AppState?.selectorItems || []).length,
        Number(counters.maxSameDayBinge) || 0,
        Number(counters.nightOwlCount) || 0,
        Number(counters.midnightSnackCount) || 0,
        Number(counters.earlyBirdCount) || 0,
        Number(counters.selectorSpins) || 0,
        counters.twoExtremesAchieved ? 1 : 0,
        Array.isArray(counters.completedSagas) ? counters.completedSagas.length : 0,
        Array.isArray(counters.selectorWins) ? counters.selectorWins.join(',') : '',
        Array.isArray(counters.selectorCompletedKeys) ? counters.selectorCompletedKeys.join(',') : '',
    ];
    for (let i = 0; i < movies.length; i += 1) {
        const m = movies[i];
        const revLen = String(m.critica || '').trim().length;
        const genStr = Array.isArray(m.generos) ? m.generos.join('|') : '';
        parts.push(
            `m:${Number(m.id_tmdb) || 0}:${m.estado || ''}:${Number(m.puntuacion) || 0}:${Number(m.vote_average) || 0}:${m.favorito ? 1 : 0}:${Number(m.runtime) || 0}:${revLen}:${m.fecha_estreno || ''}:${genStr}`,
        );
    }
    for (let i = 0; i < shows.length; i += 1) {
        const s = shows[i];
        const epsLen = Array.isArray(s.capitulos_vistos) ? s.capitulos_vistos.length : 0;
        const skipLen = Array.isArray(s.capitulos_saltados) ? s.capitulos_saltados.length : 0;
        const datesLen = (s.capitulos_vistos_fecha && typeof s.capitulos_vistos_fecha === 'object')
            ? Object.keys(s.capitulos_vistos_fecha).length
            : 0;
        const seasonsLen = Array.isArray(s.temporadas) ? s.temporadas.length : 0;
        const revLen = String(s.critica || '').trim().length;
        const genStr = Array.isArray(s.generos) ? s.generos.join('|') : '';
        parts.push(
            `s:${Number(s.id_tmdb) || 0}:${s.estado || ''}:${epsLen}:${skipLen}:${datesLen}:${seasonsLen}:${Number(s.puntuacion) || 0}:${Number(s.vote_average) || 0}:${s.favorito ? 1 : 0}:${revLen}:${Number(s.episode_run_time) || 0}:${genStr}`,
        );
    }
    for (let i = 0; i < lists.length; i += 1) {
        parts.push(`l:${Array.isArray(lists[i]?.itemIds) ? lists[i].itemIds.length : 0}`);
    }
    return parts.join(';');
}

export function computeGamificationMetrics() {
    const rt = getAppRuntime();
    const { AppState } = rt;
    const g = getGamificationState();
    const ticketsProgress = computeVintageTicketsProgress();
    const memoKey = computeGamificationMetricsFingerprint(AppState, g, ticketsProgressMemo.key || '');
    if (gamificationMetricsMemo.key === memoKey && gamificationMetricsMemo.value) {
        gamificationMemoStats.metricsHits += 1;
        return gamificationMetricsMemo.value;
    }
    gamificationMemoStats.metricsMisses += 1;
    const movies = AppState?.movies || [];
    const shows = AppState?.shows || [];
    const lists = AppState?.lists || [];

    let watchedMovies = 0;
    let classicMoviesCount = 0;
    let goldenAgeMoviesCount = 0;
    let pre1960MoviesCount = 0;
    let shortMoviesCount = 0;
    let longMoviesCount = 0;
    let epicRuntimeMoviesCount = 0;
    let movieMinutesWatched = 0;
    let reviewsWritten = 0;
    let longReviewsCount = 0;
    let ratedItems = 0;
    let tenRatingsCount = 0;
    let brutalRatingsCount = 0;
    let highRatingsCount = 0;
    let lowRatingsCount = 0;
    let guiltyPleasureCount = 0;
    let contrarianCount = 0;
    let favoritesCount = 0;
    let pendingItemsCount = 0;
    const genreSet = new Set();
    const movieDecades = new Set();
    const genreCounts = {
        animation: 0,
        horror: 0,
        scifi: 0,
        comedy: 0,
        documentary: 0,
        action: 0,
        thriller: 0,
    };

    const tallyGenreHits = (rawGenres) => {
        const seen = new Set();
        for (const rawGenre of (Array.isArray(rawGenres) ? rawGenres : [])) {
            const norm = normalizeGamificationGenre(rawGenre);
            if (!norm) continue;
            genreSet.add(norm);
            if (seen.has(norm)) continue;
            seen.add(norm);
            if (norm.includes('animac') || norm.includes('animation')) genreCounts.animation += 1;
            if (norm.includes('terror') || norm.includes('horror')) genreCounts.horror += 1;
            if (norm.includes('ciencia ficc') || norm.includes('sci-fi') || norm.includes('science fiction')) genreCounts.scifi += 1;
            if (norm.includes('comedia') || norm.includes('comedy')) genreCounts.comedy += 1;
            if (norm.includes('documental') || norm.includes('documentary')) genreCounts.documentary += 1;
            if (norm.includes('acci') || norm.includes('action')) genreCounts.action += 1;
            if (norm.includes('suspens') || norm.includes('thriller') || norm.includes('misteri')) genreCounts.thriller += 1;
        }
    };

    const tallyRatingAndReview = (item) => {
        const rev = String(item.critica || '').trim();
        if (rev) {
            reviewsWritten += 1;
            if (rev.length >= 200) longReviewsCount += 1;
        }
        const score = Number(item.puntuacion);
        const tmdb = Number(item.vote_average);
        if (score > 0) {
            ratedItems += 1;
            if (score >= 10) tenRatingsCount += 1;
            if (score <= 2) brutalRatingsCount += 1;
            if (score >= 8) highRatingsCount += 1;
            if (score <= 5) lowRatingsCount += 1;
            if (tmdb > 0 && tmdb < 6.0 && score >= 8) guiltyPleasureCount += 1;
            if (tmdb >= 8.0 && score <= 4) contrarianCount += 1;
        }
        if (item.favorito) favoritesCount += 1;
    };

    for (const m of movies) {
        const st = normalizeStatus(m.estado);
        if (st === 'pending') pendingItemsCount += 1;
        const isDone = st === 'completed';
        const runtime = Number(m.runtime);
        if (isDone) {
            watchedMovies += 1;
            movieMinutesWatched += runtime > 0 ? runtime : 100;
            if (runtime > 0 && runtime <= 85) shortMoviesCount += 1;
            if (runtime >= 150) longMoviesCount += 1;
            if (runtime >= 180) epicRuntimeMoviesCount += 1;
            const year = Number(rt.getItemYearString(m));
            if (Number.isFinite(year) && year > 1880) {
                if (year < 1990) classicMoviesCount += 1;
                if (year < 1970) goldenAgeMoviesCount += 1;
                if (year < 1960) pre1960MoviesCount += 1;
                movieDecades.add(Math.floor(year / 10) * 10);
            }
            tallyGenreHits(m.generos);
        }
        tallyRatingAndReview(m);
    }

    let watchedEpisodes = 0;
    let skippedEpisodesCount = 0;
    let completedShows = 0;
    let miniSeriesCompleted = 0;
    let longCompletedShows = 0;
    let epicCompletedShows = 0;
    let watchingShowsCount = 0;
    let standbyShowsCount = 0;
    let droppedShowsCount = 0;
    let seriesMinutesWatched = 0;
    let maxHistoricalBinge = g.counters.maxSameDayBinge || 0;
    let historicalNightOwls = g.counters.nightOwlCount || 0;
    let historicalMidnight = g.counters.midnightSnackCount || 0;
    let historicalEarly = g.counters.earlyBirdCount || 0;

    for (const s of shows) {
        const eps = Array.isArray(s.capitulos_vistos) ? s.capitulos_vistos : [];
        const skipped = Array.isArray(s.capitulos_saltados) ? s.capitulos_saltados : [];
        watchedEpisodes += eps.length;
        skippedEpisodesCount += skipped.length;
        seriesMinutesWatched += eps.length * rt.getShowEpisodeRuntimeMinutes(s);
        const st = normalizeStatus(s.estado);
        if (st === 'pending') pendingItemsCount += 1;
        if (st === 'watching') watchingShowsCount += 1;
        if (st === 'standby') standbyShowsCount += 1;
        if (st === 'dropped') droppedShowsCount += 1;
        const isDone = st === 'completed';
        if (isDone) {
            completedShows += 1;
            const regularSeasonsList = Array.isArray(s.temporadas)
                ? s.temporadas.filter(t => !t.especial && Number(t.numero) > 0)
                : [];
            const regularSeasons = regularSeasonsList.length;
            const totalRegularEps = regularSeasonsList.reduce(
                (acc, t) => acc + (Number(t.episodio_count ?? t.episode_count) || 0),
                0,
            );
            if (regularSeasons === 1 && ((totalRegularEps > 0 && totalRegularEps <= 10) || (totalRegularEps === 0 && eps.length > 0 && eps.length <= 10))) {
                miniSeriesCompleted += 1;
            }
            if (regularSeasons >= 4) {
                longCompletedShows += 1;
            }
            if (regularSeasons >= 5) {
                epicCompletedShows += 1;
            }
        }
        if (isDone || eps.length > 0) {
            tallyGenreHits(s.generos);
        }
        tallyRatingAndReview(s);

        if (s.capitulos_vistos_fecha && typeof s.capitulos_vistos_fecha === 'object') {
            const perDay = new Map();
            let nightOwlInShow = 0;
            let midnightInShow = 0;
            let earlyInShow = 0;
            for (const iso of Object.values(s.capitulos_vistos_fecha)) {
                if (!iso) continue;
                const d = new Date(iso);
                if (Number.isNaN(d.getTime())) continue;
                const dayKey = getLocalDateKey(d);
                perDay.set(dayKey, (perDay.get(dayKey) || 0) + 1);
                const h = d.getHours();
                if (h >= 1 && h < 6) nightOwlInShow += 1;
                if (h >= 0 && h < 2) midnightInShow += 1;
                if (h >= 6 && h < 9) earlyInShow += 1;
            }
            historicalNightOwls = Math.max(historicalNightOwls, nightOwlInShow);
            historicalMidnight = Math.max(historicalMidnight, midnightInShow);
            historicalEarly = Math.max(historicalEarly, earlyInShow);
            for (const c of perDay.values()) {
                if (c > maxHistoricalBinge) maxHistoricalBinge = c;
            }
        }
    }

    let maxListSize = 0;
    for (const lst of lists) {
        const len = Array.isArray(lst?.itemIds) ? lst.itemIds.length : 0;
        if (len > maxListSize) maxListSize = len;
    }

    const winSet = new Set(g.counters.selectorWins || []);
    const completedWinSet = new Set(g.counters.selectorCompletedKeys || []);
    for (const key of winSet) {
        const [tipo, idStr] = key.split(':');
        const item = rt.getLibraryItem(tipo, Number(idStr));
        if (item && normalizeStatus(item.estado) === 'completed') {
            completedWinSet.add(key);
        }
    }

    const metrics = {
        watchedMovies,
        classicMoviesCount,
        goldenAgeMoviesCount,
        pre1960MoviesCount,
        shortMoviesCount,
        longMoviesCount,
        epicRuntimeMoviesCount,
        movieDecadesCount: movieDecades.size,
        movieHoursWatched: Math.floor(movieMinutesWatched / 60),
        totalHoursWatched: Math.floor((movieMinutesWatched + seriesMinutesWatched) / 60),
        genreCounts,
        watchedEpisodes,
        skippedEpisodesCount,
        completedShows,
        miniSeriesCompleted,
        longCompletedShows,
        epicCompletedShows,
        watchingShowsCount,
        standbyShowsCount,
        droppedShowsCount,
        reviewsWritten,
        longReviewsCount,
        ratedItems,
        tenRatingsCount,
        brutalRatingsCount,
        highRatingsCount,
        lowRatingsCount,
        guiltyPleasureCount,
        contrarianCount,
        favoritesCount,
        pendingItemsCount,
        customLists: lists.length,
        maxListSize,
        distinctWatchedGenres: genreSet.size,
        maxSameDayBinge: maxHistoricalBinge,
        nightOwlCount: historicalNightOwls,
        midnightSnackCount: historicalMidnight,
        earlyBirdCount: historicalEarly,
        selectorPoolSize: (AppState?.selectorItems || []).length,
        selectorSpins: Math.max(0, Number(g.counters.selectorSpins) || 0),
        selectorCompletedCount: completedWinSet.size,
        twoExtremesAchieved: Boolean(g.counters.twoExtremesAchieved),
        completedSagasCount: ticketsProgress.completedSagasCount,
    };
    gamificationMetricsMemo = { key: memoKey, value: metrics };
    return metrics;
}

function getXpGapForLevel(level) {
    const l = Math.max(1, Number(level) || 1);
    return 160 + (l - 1) * 45 + Math.round(Math.pow(l - 1, 1.32) * 8);
}

export function computeGamificationSummary(metricsArg = null) {
    const g = getGamificationState();
    const unlocked = g.unlockedAchievements || {};
    const metrics = metricsArg || computeGamificationMetrics();
    const unlockedKeys = Object.keys(unlocked).filter(k => Boolean(unlocked[k])).join(',');

    if (
        gamificationSummaryMemo.value
        && gamificationSummaryMemo.metricsRef === metrics
        && gamificationSummaryMemo.key === unlockedKeys
    ) {
        gamificationMemoStats.summaryHits += 1;
        return gamificationSummaryMemo.value;
    }
    gamificationMemoStats.summaryMisses += 1;

    let achievementXp = 0;
    for (const ach of ACHIEVEMENTS_CATALOG) {
        if (unlocked[ach.id]) {
            achievementXp += ach.xp;
        }
    }

    const breakdown = {
        episodes: metrics.watchedEpisodes * 10,
        movies: metrics.watchedMovies * 20,
        completedShows: metrics.completedShows * 50,
        reviews: metrics.reviewsWritten * 10,
        ratings: metrics.ratedItems * 5,
        lists: metrics.customLists * 15,
        achievements: achievementXp,
    };

    const totalXp = Object.values(breakdown).reduce((sum, v) => sum + v, 0);

    let level = 1;
    let remaining = totalXp;
    let nextLevelXp = getXpGapForLevel(level);
    while (remaining >= nextLevelXp && level < 250) {
        remaining -= nextLevelXp;
        level += 1;
        nextLevelXp = getXpGapForLevel(level);
    }

    let rank = GAMIFICATION_RANKS[0];
    let nextRank = null;
    for (let i = 0; i < GAMIFICATION_RANKS.length; i += 1) {
        const candidate = GAMIFICATION_RANKS[i];
        if (level >= candidate.minLevel) {
            rank = candidate;
            nextRank = GAMIFICATION_RANKS[i + 1] || null;
        }
    }

    const pct = nextLevelXp > 0 ? Math.min(100, Math.round((remaining / nextLevelXp) * 100)) : 100;
    const animal = {
        id: rank.animalId,
        name: rank.animalName,
        icon: rank.animalIcon,
    };

    const summary = {
        totalXp,
        level,
        rank: rank.title,
        rankMinLevel: rank.minLevel,
        nextRank,
        frameTier: rank.frame,
        animal,
        currentLevelXp: remaining,
        nextLevelXp,
        xpToNext: Math.max(0, nextLevelXp - remaining),
        pct,
        breakdown,
        metrics,
    };
    gamificationSummaryMemo = {
        key: unlockedKeys,
        metricsRef: metrics,
        value: summary,
    };
    return summary;
}

const gamificationToastQueue = [];
let gamificationToastActive = false;
let gamificationToastHideTimer = null;
let gamificationToastGapTimer = null;

export function clearGamificationToastQueue() {
    gamificationToastQueue.length = 0;
    gamificationToastActive = false;
    clearTimeout(gamificationToastHideTimer);
    clearTimeout(gamificationToastGapTimer);
    const toast = document.getElementById('gamif-toast');
    if (toast) {
        toast.classList.add('hidden');
        toast.classList.remove('is-visible', 'is-leaving', 'is-celebrate', 'is-levelup');
    }
}

function queueGamificationToast(payload) {
    const rt = getAppRuntime();
    if (!rt.isGamificationEnabled?.()) return;
    gamificationToastQueue.push(payload);
    if (!gamificationToastActive) {
        drainGamificationToastQueue();
    }
}

function drainGamificationToastQueue() {
    const rt = getAppRuntime();
    if (!rt.isGamificationEnabled?.() || !gamificationToastQueue.length) {
        gamificationToastActive = false;
        return;
    }
    gamificationToastActive = true;
    const item = gamificationToastQueue.shift();
    const toast = document.getElementById('gamif-toast');
    const iconEl = document.getElementById('gamif-toast-icon');
    const kickerEl = document.getElementById('gamif-toast-kicker');
    const titleEl = document.getElementById('gamif-toast-title');
    const subEl = document.getElementById('gamif-toast-sub');
    if (!toast || !iconEl || !kickerEl || !titleEl || !subEl) {
        gamificationToastActive = false;
        return;
    }

    iconEl.innerHTML = item.iconHtml || GAMIFICATION_BADGE_ICONS.trophy;
    kickerEl.textContent = item.kicker || 'Logro desbloqueado';
    titleEl.textContent = item.title || '';
    subEl.textContent = item.subtitle || '';

    toast.classList.remove('hidden', 'is-visible', 'is-leaving', 'is-celebrate', 'is-levelup');
    if (item.kind === 'level') toast.classList.add('is-levelup');
    if (rt.areCelebrationEffectsEnabled?.()) toast.classList.add('is-celebrate');

    requestAnimationFrame(() => {
        toast.classList.add('is-visible');
    });

    clearTimeout(gamificationToastHideTimer);
    gamificationToastHideTimer = setTimeout(() => {
        toast.classList.add('is-leaving');
        setTimeout(() => {
            toast.classList.add('hidden');
            toast.classList.remove('is-visible', 'is-leaving', 'is-celebrate', 'is-levelup');
            gamificationToastGapTimer = setTimeout(() => {
                drainGamificationToastQueue();
            }, 260);
        }, 220);
    }, 3900);
}

export function onGamificationToastClick() {
    const rt = getAppRuntime();
    clearTimeout(gamificationToastHideTimer);
    const toast = document.getElementById('gamif-toast');
    if (toast) {
        toast.classList.add('hidden');
        toast.classList.remove('is-visible', 'is-leaving', 'is-celebrate', 'is-levelup');
    }
    gamificationToastActive = false;
    if (gamificationToastQueue.length) {
        gamificationToastGapTimer = setTimeout(drainGamificationToastQueue, 200);
    }
    if (rt.isGamificationEnabled?.()) {
        rt.AppState.currentProfileTab = 'achievements';
        rt.switchTab?.('profile');
    }
}

function getEffectiveGamificationTheme(summary = computeGamificationSummary()) {
    const rt = getAppRuntime();
    if (!rt.isGamificationEnabled?.()) return 'default';
    const desired = rt.getPreferences?.().gamificationTheme || 'default';
    const unlocked = getGamificationState().unlockedAchievements || {};
    const themeObj = GAMIFICATION_THEMES.find(t => t.id === desired);
    if (themeObj && themeObj.isUnlocked(summary, unlocked)) {
        return themeObj.id;
    }
    return 'default';
}

function getEffectivePosterStyle(summary = computeGamificationSummary()) {
    const rt = getAppRuntime();
    if (!rt.isGamificationEnabled?.()) return 'default';
    const desired = rt.getPreferences?.().posterStyle || 'default';
    const unlocked = getGamificationState().unlockedAchievements || {};
    const styleObj = GAMIFICATION_POSTER_STYLES.find(s => s.id === desired);
    if (styleObj && styleObj.isUnlocked(summary, unlocked)) {
        return styleObj.id;
    }
    return 'default';
}

export function applySelectorSkinClass() {
    const rt = getAppRuntime();
    const pickerEl = document.getElementById('profile-picker-content');
    if (!pickerEl) return;
    pickerEl.removeAttribute('data-selector-skin');
    pickerEl.classList.toggle('is-celebrating', Boolean(rt.areCelebrationEffectsEnabled?.()));
}

export function applyGamificationAppearance() {
    const rt = getAppRuntime();
    const summary = computeGamificationSummary();
    const themeId = getEffectiveGamificationTheme(summary);
    const posterStyleId = getEffectivePosterStyle(summary);
    const colorModePref = rt.getColorModePreference?.() || rt.getPreferences?.().colorMode || 'auto';
    const resolvedColorMode = rt.getResolvedColorMode?.() || 'dark';
    const root = document.documentElement;

    root.setAttribute('data-color-mode', resolvedColorMode);
    root.classList.toggle('dark', resolvedColorMode === 'dark');
    root.classList.toggle('light', resolvedColorMode === 'light');
    root.style.colorScheme = resolvedColorMode;

    if (themeId === 'default') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', themeId);

    if (posterStyleId === 'default') root.removeAttribute('data-poster-style');
    else root.setAttribute('data-poster-style', posterStyleId);

    root.removeAttribute('data-detail-style');

    const themeObj = GAMIFICATION_THEMES.find(t => t.id === themeId) || GAMIFICATION_THEMES[0];
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
        const nextMeta = resolvedColorMode === 'light'
            ? (themeObj?.lightMetaColor || '#f4f6fb')
            : (themeObj?.metaColor || '#070709');
        metaTheme.setAttribute('content', nextMeta);
    }
    rt.persistColorAppearanceCache?.(colorModePref, themeId);
    applySelectorSkinClass();
}

export function evaluateGamification(options = {}) {
    const rt = getAppRuntime();
    const { AppState } = rt;
    const silent = Boolean(options.silent);
    const skipSave = Boolean(options.skipSave);
    const skipCollectibleToasts = Boolean(options.skipCollectibleToasts);
    const g = getGamificationState();
    const ticketsProgress = computeVintageTicketsProgress();
    const metrics = computeGamificationMetrics();
    const prevSummary = computeGamificationSummary(metrics);
    const shouldTrackToasts = !silent && Boolean(rt.isGamificationEnabled?.());
    const prevUnlockedThemes = shouldTrackToasts
        ? new Set(GAMIFICATION_THEMES.filter(t => t.isUnlocked(prevSummary, g.unlockedAchievements)).map(t => t.id))
        : null;
    const prevUnlockedPosters = shouldTrackToasts
        ? new Set(GAMIFICATION_POSTER_STYLES.filter(p => p.isUnlocked(prevSummary, g.unlockedAchievements)).map(p => p.id))
        : null;
    const prevUnlockedWrapped = shouldTrackToasts
        ? new Set(WRAPPED_STYLE_UNLOCKS.filter(w => w.isUnlocked(prevSummary)).map(w => w.id))
        : null;

    const prevSagaSet = new Set(g.counters.completedSagas || []);
    const newlyCompletedSagas = [];
    let collectiblesChanged = false;

    for (const ticket of ticketsProgress.completedTickets) {
        if (!prevSagaSet.has(ticket.id)) {
            prevSagaSet.add(ticket.id);
            newlyCompletedSagas.push(ticket);
            collectiblesChanged = true;
        }
    }

    const wasSeeded = Boolean(g.counters.ticketsSeeded);
    if (collectiblesChanged) {
        g.counters.completedSagas = [...prevSagaSet].slice(0, 250);
    }
    if (!wasSeeded && !hasAnyPendingCollectibleMeta()) {
        g.counters.ticketsSeeded = true;
        collectiblesChanged = true;
    }

    const newlyUnlocked = [];
    const ts = nowIso();
    for (const ach of ACHIEVEMENTS_CATALOG) {
        if (g.unlockedAchievements[ach.id]) continue;
        const val = ach.value(metrics);
        if (val >= ach.target) {
            g.unlockedAchievements[ach.id] = ts;
            newlyUnlocked.push(ach);
        }
    }

    const nextSummary = newlyUnlocked.length > 0
        ? computeGamificationSummary(metrics)
        : prevSummary;
    const prevLevel = Math.max(1, Number(g.lastKnownLevel) || 1);
    const leveledUp = nextSummary.level > prevLevel;

    if (newlyUnlocked.length > 0 || collectiblesChanged || nextSummary.level !== g.lastKnownLevel) {
        g.lastKnownLevel = nextSummary.level;
        g.updatedAt = ts;
        if (!skipSave) {
            rt.saveLocalData?.();
        }
    }

    if (!silent && !skipCollectibleToasts && hasAnyPendingCollectibleMeta()) {
        scheduleCollectibleMetaHydration(200);
    }

    if (!silent && rt.isGamificationEnabled?.()) {
        if (wasSeeded && !skipCollectibleToasts) {
            for (const ticket of newlyCompletedSagas.slice(0, 2)) {
                queueGamificationToast({
                    kind: 'achievement',
                    iconHtml: GAMIFICATION_BADGE_ICONS.ticket,
                    kicker: 'Colección completada',
                    title: ticket.name,
                    subtitle: `Colección completada (${ticket.watchedCount}/${ticket.totalReleased})`,
                });
            }
        }

        for (const ach of newlyUnlocked) {
            queueGamificationToast({
                kind: 'achievement',
                iconHtml: GAMIFICATION_BADGE_ICONS[ach.icon] || GAMIFICATION_BADGE_ICONS.trophy,
                kicker: `Logro desbloqueado · +${ach.xp} XP`,
                title: ach.title,
                subtitle: ach.desc,
            });
        }

        if (leveledUp) {
            const newTheme = GAMIFICATION_THEMES.find(
                t => !prevUnlockedThemes.has(t.id) && t.isUnlocked(nextSummary, g.unlockedAchievements),
            );
            const newPoster = GAMIFICATION_POSTER_STYLES.find(
                p => !prevUnlockedPosters.has(p.id) && p.isUnlocked(nextSummary, g.unlockedAchievements),
            );
            const newWrapped = WRAPPED_STYLE_UNLOCKS.find(
                w => !prevUnlockedWrapped.has(w.id) && w.isUnlocked(nextSummary),
            );
            const animalChanged = nextSummary.animal?.id !== prevSummary.animal?.id;
            const rewardNote = animalChanged
                ? `Nuevo rango y bestia: ${nextSummary.animal.name}`
                : (newTheme
                    ? `Nuevo tema: ${newTheme.label}`
                    : (newPoster
                        ? `Nuevo acabado de pósters: ${newPoster.label}`
                        : (newWrapped
                            ? `Nuevo estilo Wrapped: ${newWrapped.label}`
                            : nextSummary.rank)));

            queueGamificationToast({
                kind: 'level',
                iconHtml: nextSummary.animal?.icon || GAMIFICATION_BADGE_ICONS.star,
                kicker: `Nivel ${nextSummary.level} · ${nextSummary.animal?.name || ''}`,
                title: nextSummary.rank,
                subtitle: rewardNote,
            });
        }
    }

    if (AppState.currentTab === 'profile' && AppState.currentProfileTab === 'achievements' && rt.isGamificationEnabled?.()) {
        renderProfileAchievements();
    }
    return nextSummary;
}

export function selectGamificationTheme(themeId) {
    const rt = getAppRuntime();
    if (!rt.isGamificationEnabled?.()) return;
    const summary = computeGamificationSummary();
    const unlocked = getGamificationState().unlockedAchievements || {};
    const themeObj = GAMIFICATION_THEMES.find(t => t.id === themeId);
    if (!themeObj) return;
    if (!themeObj.isUnlocked(summary, unlocked)) {
        rt.showToast?.(`Se desbloquea con: ${themeObj.unlockLabel}`, 'info');
        return;
    }
    rt.updatePreference?.('gamificationTheme', themeObj.id);
    const isLight = rt.getResolvedColorMode?.() === 'light';
    const displayLabel = isLight && themeObj.lightLabel ? themeObj.lightLabel : themeObj.label;
    rt.showToast?.(`Tema aplicado: ${displayLabel}`, 'success');
}

export function selectPosterStyle(styleId) {
    const rt = getAppRuntime();
    if (!rt.isGamificationEnabled?.()) return;
    const summary = computeGamificationSummary();
    const unlocked = getGamificationState().unlockedAchievements || {};
    const styleObj = GAMIFICATION_POSTER_STYLES.find(s => s.id === styleId);
    if (!styleObj) return;
    if (!styleObj.isUnlocked(summary, unlocked)) {
        rt.showToast?.(`Se desbloquea con: ${styleObj.unlockLabel}`, 'info');
        return;
    }
    rt.updatePreference?.('posterStyle', styleObj.id);
    rt.showToast?.(`Acabado de pósters: ${styleObj.label}`, 'success');
}

export function setAchievementsFilter(filter) {
    const { AppState } = getAppRuntime();
    const valid = filter === 'unlocked' || filter === 'locked' ? filter : 'all';
    AppState.achievementsFilter = valid;
    AppState.achievementsExpanded = false;
    renderProfileAchievements();
}

export function setAchievementsCategory(category) {
    const { AppState } = getAppRuntime();
    const valid = ['all', 'movies', 'tv', 'critic', 'habits'].includes(category) ? category : 'all';
    AppState.achievementsCategory = valid;
    AppState.achievementsExpanded = false;
    renderProfileAchievements();
}

export function toggleAchievementsExpanded() {
    const { AppState } = getAppRuntime();
    AppState.achievementsExpanded = !Boolean(AppState.achievementsExpanded);
    renderProfileAchievements();
}

export function toggleRewardsExpanded() {
    const rt = getAppRuntime();
    const { AppState } = rt;
    AppState.rewardsExpanded = !Boolean(AppState.rewardsExpanded);
    if (AppState.currentTab === 'profile' && AppState.currentProfileTab === 'achievements') {
        renderProfileAchievements();
    }
    if (AppState.currentTab === 'settings') {
        const el = typeof document !== 'undefined' ? document.getElementById('settings-gamif-rewards-root') : null;
        if (el) {
            el.innerHTML = renderSettingsGamificationRewardsRows();
        } else {
            rt.renderSettings?.();
        }
    }
}

export function toggleTicketsExpanded() {
    const { AppState } = getAppRuntime();
    AppState.ticketsExpanded = !Boolean(AppState.ticketsExpanded);
    renderProfileAchievements();
}

export function toggleWrappedExpanded() {
    const { AppState } = getAppRuntime();
    AppState.wrappedExpanded = !Boolean(AppState.wrappedExpanded);
    renderProfileAchievements();
}

export function setTicketsGenreFilter(genre) {
    const { AppState } = getAppRuntime();
    AppState.ticketsGenreFilter = String(genre || 'all').trim();
    renderProfileAchievements();
}

export function setTicketsStatusFilter(status) {
    const { AppState } = getAppRuntime();
    AppState.ticketsStatusFilter = ['all', 'completed', 'in-progress'].includes(status) ? status : 'all';
    renderProfileAchievements();
}

export function closeCollectibleModal() {
    const { AppState } = getAppRuntime();
    document.getElementById('collectible-modal')?.classList.add('hidden');
    if (AppState) AppState.collectibleModalState = null;
}

export function openCollectibleLibraryDetail(tipo, idTmdb) {
    const rt = getAppRuntime();
    closeCollectibleModal();
    rt.openDetail?.(tipo === 'tv' ? 'tv' : 'movie', Number(idTmdb));
}

export async function addSagaPartFromTicket(movieId, collectionId) {
    const rt = getAppRuntime();
    const { AppState } = rt;
    const safeMovieId = Number(movieId);
    if (!Number.isFinite(safeMovieId) || safeMovieId <= 0) return;
    await rt.addItem?.('movie', safeMovieId);
    if (!document.getElementById('collectible-modal')?.classList.contains('hidden')) {
        await openVintageTicketModal(Number(collectionId));
    }
    if (AppState.currentTab === 'profile' && AppState.currentProfileTab === 'achievements') {
        renderProfileAchievements();
    }
}

export async function openVintageTicketModal(collectionId) {
    const rt = getAppRuntime();
    const { AppState, UI_ICONS, escapeHtml, safeUrl } = rt;
    const safeColId = Number(collectionId);
    if (!Number.isFinite(safeColId) || safeColId <= 0) return;

    if (!getCachedSagaCollection(safeColId) && typeof getCollectionDetails === 'function') {
        try {
            const fetched = await getCollectionDetails(safeColId);
            if (fetched) setCachedSagaCollection(fetched);
        } catch (_) {}
    }

    const progress = computeVintageTicketsProgress();
    const ticket = progress.allTickets.find(t => t.id === safeColId);
    const modal = document.getElementById('collectible-modal');
    const titleEl = document.getElementById('collectible-modal-title');
    const bodyEl = document.getElementById('collectible-modal-body');
    if (!modal || !titleEl || !bodyEl) return;
    if (!ticket) {
        rt.showToast?.('No se pudo cargar el detalle de esta saga', 'info');
        return;
    }

    AppState.collectibleModalState = { kind: 'ticket', id: safeColId };
    titleEl.textContent = ticket.name;

    const metaBits = [
        `${ticket.watchedCount}/${ticket.totalReleased} entregas vistas`,
        ticket.totalRuntimeLabel || '',
        ticket.avgRatingLabel ? `Media ${ticket.avgRatingLabel}★` : '',
    ].filter(Boolean);

    const statusMap = {
        completed: 'Vista',
        pending: 'Pendiente',
        standby: 'En espera',
        watching: 'Viendo',
        dropped: 'Abandonada',
    };

    const partsHtml = ticket.parts.map((part, idx) => {
        const poster = safeUrl(part.portada);
        const year = part.fecha_estreno ? String(part.fecha_estreno).slice(0, 4) : '';
        const actionOrBadge = part.inLibrary
            ? `<span class="tvst-collectible-item-badge ${part.isWatched ? 'is-done' : 'is-pending'}">${escapeHtml(statusMap[part.estado] || 'Pendiente')}</span>`
            : `<button type="button" class="tvst-saga-part-add-btn" onclick="event.stopPropagation(); addSagaPartFromTicket(${Number(part.id_tmdb)}, ${safeColId})">+ Añadir</button>`;
        return `
            <div class="tvst-collectible-item-row" role="button" tabindex="0" onclick="openCollectibleLibraryDetail('movie', ${Number(part.id_tmdb)})" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openCollectibleLibraryDetail('movie', ${Number(part.id_tmdb)});}">
                ${poster
                    ? `<img class="tvst-collectible-item-poster" src="${escapeHtml(poster)}" alt="">`
                    : `<span class="tvst-collectible-item-fallback">${UI_ICONS.film || ''}</span>`}
                <span class="tvst-collectible-item-meta">
                    <span class="tvst-collectible-item-title">${idx + 1}. ${escapeHtml(part.titulo)}</span>
                    <span class="tvst-collectible-item-sub">${escapeHtml(year || 'Fecha por confirmar')}${part.puntuacion > 0 ? ` · ${part.puntuacion}★` : ''}</span>
                </span>
                ${actionOrBadge}
            </div>
        `;
    }).join('');

    const futureHtml = ticket.futureParts.length
        ? `
            <div class="tvst-collectible-future-note">
                Próximas entregas anunciadas (no necesarias para completar la entrada):
                ${ticket.futureParts.map((fp) => {
                    const fpYear = fp.fecha_estreno ? String(fp.fecha_estreno).slice(0, 4) : '';
                    return escapeHtml(fpYear ? `${fp.titulo} (${fpYear})` : fp.titulo);
                }).join(', ')}
            </div>
        `
        : '';

    const backdropUrl = ticket.backdrop || ticket.poster || '';
    bodyEl.innerHTML = `
        <div class="tvst-ticket-stub tvst-ticket-stub-modal${ticket.isCompleted ? ' is-issued' : ' is-in-progress'}">
            ${backdropUrl ? `
                <div class="tvst-ticket-backdrop" style="background-image: url('${escapeHtml(safeUrl(backdropUrl))}');" aria-hidden="true"></div>
                <div class="tvst-ticket-scrim" aria-hidden="true"></div>
            ` : ''}
            <div class="tvst-ticket-stub-left">
                <span class="tvst-ticket-admit">ADMIT ONE</span>
                <span class="tvst-ticket-serial">${escapeHtml(ticket.serialCode)}</span>
            </div>
            <div class="tvst-ticket-tear" aria-hidden="true"></div>
            <div class="tvst-ticket-stub-main">
                <h4 class="tvst-ticket-title">${escapeHtml(ticket.name)}</h4>
                <p class="tvst-ticket-meta">${escapeHtml(metaBits.join(' · '))}</p>
            </div>
            ${ticket.isCompleted ? '<span class="tvst-ticket-ink-stamp">COMPLETADA</span>' : ''}
        </div>
        <div class="tvst-collectible-items-list">${partsHtml}</div>
        ${futureHtml}
    `;

    modal.classList.remove('hidden');
}

function isGamificationDesktopViewport() {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
    return window.matchMedia('(min-width: 768px)').matches;
}

function getPreviewRewardsSlice(items, activeId, limit, expanded) {
    if (expanded || items.length <= limit) {
        return { visible: items, hidden: 0 };
    }
    const activeIdx = items.findIndex(item => item.id === activeId);
    const visible = activeIdx >= limit
        ? [...items.slice(0, Math.max(0, limit - 1)), items[activeIdx]]
        : items.slice(0, limit);
    return {
        visible,
        hidden: Math.max(0, items.length - visible.length),
    };
}

function renderRewardSwatchesHtml(summary, unlockedMap, options = {}) {
    const rt = getAppRuntime();
    const { AppState, escapeHtml } = rt;
    const isLight = rt.getResolvedColorMode?.() === 'light';
    const activeTheme = getEffectiveGamificationTheme(summary);
    const activePoster = getEffectivePosterStyle(summary);
    const expanded = Boolean(options.expanded ?? AppState.rewardsExpanded);
    const perGroupLimit = isGamificationDesktopViewport() ? 4 : 2;

    const themeSlice = getPreviewRewardsSlice(GAMIFICATION_THEMES, activeTheme, perGroupLimit, expanded);
    const posterSlice = getPreviewRewardsSlice(GAMIFICATION_POSTER_STYLES, activePoster, perGroupLimit, expanded);

    const themeCards = themeSlice.visible.map((t) => {
        const unlocked = t.isUnlocked(summary, unlockedMap);
        const active = activeTheme === t.id;
        const bgSwatch = isLight ? (t.lightBgSwatch || '#f4f6fb') : t.bgSwatch;
        const accentSwatch = isLight ? (t.lightSwatch || t.swatch) : t.swatch;
        const displayLabel = isLight && t.lightLabel ? t.lightLabel : t.label;
        return `
            <button type="button"
                class="tvst-reward-tile${active ? ' is-active' : ''}${!unlocked ? ' is-locked' : ''}"
                onclick="selectGamificationTheme('${t.id}')"
                aria-pressed="${active ? 'true' : 'false'}">
                <span class="tvst-reward-swatch" style="--swatch-bg:${bgSwatch}; --swatch-accent:${accentSwatch}"></span>
                <span class="tvst-reward-copy">
                    <span class="tvst-reward-name">${escapeHtml(displayLabel)}</span>
                    <span class="tvst-reward-meta">${unlocked ? (active ? 'Activo' : 'Disponible') : escapeHtml(t.unlockLabel)}</span>
                </span>
            </button>
        `;
    }).join('');

    const posterCards = posterSlice.visible.map((p) => {
        const unlocked = p.isUnlocked(summary, unlockedMap);
        const active = activePoster === p.id;
        const posterSwatch = isLight ? (p.lightSwatch || p.swatch) : p.swatch;
        return `
            <button type="button"
                class="tvst-reward-tile${active ? ' is-active' : ''}${!unlocked ? ' is-locked' : ''}"
                onclick="selectPosterStyle('${p.id}')"
                aria-pressed="${active ? 'true' : 'false'}">
                <span class="tvst-reward-swatch is-poster-preview" style="--swatch-accent:${posterSwatch}"></span>
                <span class="tvst-reward-copy">
                    <span class="tvst-reward-name">${escapeHtml(p.label)}</span>
                    <span class="tvst-reward-meta">${unlocked ? (active ? 'Activo' : 'Disponible') : escapeHtml(p.unlockLabel)}</span>
                </span>
            </button>
        `;
    }).join('');

    const hiddenCount = themeSlice.hidden + posterSlice.hidden;
    const totalCount = GAMIFICATION_THEMES.length + GAMIFICATION_POSTER_STYLES.length;
    const hasMore = hiddenCount > 0 || (expanded && totalCount > perGroupLimit * 2);

    return { themeCards, posterCards, hiddenCount, hasMore };
}

function renderGamifSectionToggleBtn(isExpanded, onClickFn, expandLabel, collapseLabel, countBadge = '') {
    const { escapeHtml } = getAppRuntime();
    const label = isExpanded ? 'Colapsar' : `Ver todas${countBadge ? ` (${countBadge})` : ''}`;
    const aria = isExpanded ? collapseLabel : expandLabel;
    return `
        <button type="button"
            class="tvst-tickets-toggle-btn${isExpanded ? ' is-expanded' : ''}"
            onclick="${onClickFn}()"
            aria-expanded="${isExpanded ? 'true' : 'false'}"
            aria-label="${escapeHtml(aria)}"
            title="${escapeHtml(aria)}">
            <span class="tvst-tickets-toggle-label">${escapeHtml(label)}</span>
            <svg class="tvst-tickets-toggle-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                ${isExpanded
                    ? '<polyline points="18 15 12 9 6 15"></polyline>'
                    : '<polyline points="6 9 12 15 18 9"></polyline>'}
            </svg>
        </button>
    `;
}

export function renderSettingsGamificationRewardsRows() {
    const { AppState, escapeHtml } = getAppRuntime();
    const summary = computeGamificationSummary();
    const unlockedMap = getGamificationState().unlockedAchievements || {};
    const expanded = Boolean(AppState.rewardsExpanded);
    const { themeCards, posterCards, hasMore } = renderRewardSwatchesHtml(summary, unlockedMap, { expanded });
    const totalRewardsCount = GAMIFICATION_THEMES.length + GAMIFICATION_POSTER_STYLES.length;
    return `
        <div class="tvst-setting-row is-stacked">
            <div class="tvst-gamif-section-head">
                <div class="tvst-setting-copy">
                    <span class="tvst-setting-label">Tema visual de la app</span>
                    <p class="tvst-setting-hint">Nivel ${summary.level} · ${escapeHtml(summary.rank)}</p>
                </div>
                ${hasMore ? renderGamifSectionToggleBtn(
                    expanded,
                    'toggleRewardsExpanded',
                    'Ver todas las recompensas',
                    'Colapsar recompensas',
                    `${totalRewardsCount}`,
                ) : ''}
            </div>
            <div class="tvst-reward-grid">${themeCards}</div>
        </div>
        <div class="tvst-setting-row is-stacked">
            <div class="tvst-setting-copy">
                <span class="tvst-setting-label">Acabado de pósters</span>
                <p class="tvst-setting-hint">Aplica marcos y brillos sutiles a tus carátulas según tu nivel.</p>
            </div>
            <div class="tvst-reward-grid">${posterCards}</div>
        </div>
    `;
}

export function renderProfileAchievements() {
    const rt = getAppRuntime();
    const { AppState, escapeHtml, safeUrl } = rt;
    const root = document.getElementById('profile-achievements-root');
    if (!root) return;

    if (!rt.isGamificationEnabled?.()) {
        root.innerHTML = '';
        return;
    }

    const g = getGamificationState();
    const metrics = computeGamificationMetrics();
    const summary = computeGamificationSummary(metrics);
    const unlockedMap = g.unlockedAchievements || {};
    const totalCount = ACHIEVEMENTS_CATALOG.length;
    const unlockedCount = ACHIEVEMENTS_CATALOG.filter(a => Boolean(unlockedMap[a.id])).length;
    const filter = AppState.achievementsFilter === 'unlocked' || AppState.achievementsFilter === 'locked'
        ? AppState.achievementsFilter
        : 'all';
    const category = ['all', 'movies', 'tv', 'critic', 'habits'].includes(AppState.achievementsCategory)
        ? AppState.achievementsCategory
        : 'all';

    const filteredAchievements = ACHIEVEMENTS_CATALOG.filter((ach) => {
        if (category !== 'all' && ach.category !== category) return false;
        const isUnlocked = Boolean(unlockedMap[ach.id]);
        if (filter === 'unlocked') return isUnlocked;
        if (filter === 'locked') return !isUnlocked;
        return true;
    }).sort((a, b) => {
        const aUnl = unlockedMap[a.id] ? 1 : 0;
        const bUnl = unlockedMap[b.id] ? 1 : 0;
        if (filter === 'all' && aUnl !== bUnl) return bUnl - aUnl;
        if (aUnl === 0 && bUnl === 0) {
            const aRatio = Math.min(1, (Number(a.value(metrics)) || 0) / a.target);
            const bRatio = Math.min(1, (Number(b.value(metrics)) || 0) / b.target);
            if (bRatio !== aRatio) return bRatio - aRatio;
        }
        return 0;
    });

    const isDesktop = isGamificationDesktopViewport();
    const badgesPreviewLimit = isDesktop ? 6 : 4;
    const badgesExpanded = Boolean(AppState.achievementsExpanded);
    const visibleAchievements = badgesExpanded
        ? filteredAchievements
        : filteredAchievements.slice(0, badgesPreviewLimit);

    const rewardsExpanded = Boolean(AppState.rewardsExpanded);
    const { themeCards, posterCards, hasMore: hasMoreRewards } = renderRewardSwatchesHtml(
        summary,
        unlockedMap,
        { expanded: rewardsExpanded },
    );

    const nextRankNote = summary.nextRank
        ? `Próximo rango: ${summary.nextRank.title} · ${summary.nextRank.animalName} (Nivel ${summary.nextRank.minLevel})`
        : 'Rango y bestia máximos alcanzados · Maestría continua hasta Nivel 250';

    const totalRewardsCount = GAMIFICATION_THEMES.length + GAMIFICATION_POSTER_STYLES.length;
    const unlockedRewardsCount =
        GAMIFICATION_THEMES.filter(t => t.isUnlocked(summary, unlockedMap)).length +
        GAMIFICATION_POSTER_STYLES.filter(p => p.isUnlocked(summary, unlockedMap)).length;

    const categoryTabs = [
        { id: 'all', label: 'Todas' },
        { id: 'movies', label: 'Cine' },
        { id: 'tv', label: 'Series' },
        { id: 'critic', label: 'Colección' },
        { id: 'habits', label: 'Hábitos' },
    ];

    const pendingTargets = getPendingCollectibleHydrationTargets();
    const pendingHydrationCount = pendingTargets.moviesNeedingMeta.length + pendingTargets.collectionsNeedingDetails.length;
    const isHydratingSagas = pendingHydrationCount > 0;
    if (isHydratingSagas) {
        scheduleCollectibleMetaHydration(150);
    }

    const ticketsData = computeVintageTicketsProgress();
    const ticketsExpanded = Boolean(AppState.ticketsExpanded);
    const ticketsPreviewLimit = isDesktop ? 4 : 2;

    const genreCounts = new Map();
    for (const t of ticketsData.allTickets) {
        if (Array.isArray(t.generos) && t.generos.length) {
            for (const gItem of t.generos) {
                genreCounts.set(gItem, (genreCounts.get(gItem) || 0) + 1);
            }
        } else {
            genreCounts.set('Otras', (genreCounts.get('Otras') || 0) + 1);
        }
    }
    const availableGenres = [...genreCounts.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'))
        .map(([name, count]) => ({ name, count }));

    const activeGenre = AppState.ticketsGenreFilter || 'all';
    const activeStatus = AppState.ticketsStatusFilter || 'all';

    const matchesGenre = (t) => {
        if (activeGenre === 'all') return true;
        if (activeGenre === 'Otras') return !t.generos || !t.generos.length;
        return Array.isArray(t.generos) && t.generos.includes(activeGenre);
    };

    let visibleTickets = [];
    if (!ticketsExpanded) {
        if (ticketsData.completedTickets.length > 0) {
            visibleTickets = ticketsData.completedTickets.slice(0, ticketsPreviewLimit);
        } else if (ticketsData.inProgressTickets.length > 0) {
            visibleTickets = ticketsData.inProgressTickets.slice(0, ticketsPreviewLimit);
        } else {
            visibleTickets = [];
        }
    } else {
        let list = ticketsData.allTickets.filter(matchesGenre);
        if (activeStatus === 'completed') {
            list = list.filter(t => t.isCompleted);
        } else if (activeStatus === 'in-progress') {
            list = list.filter(t => !t.isCompleted);
        }
        visibleTickets = list;
    }

    const genreFilteredTotal = ticketsData.allTickets.filter(matchesGenre).length;
    const genreFilteredCompleted = ticketsData.allTickets.filter(t => t.isCompleted && matchesGenre(t)).length;
    const genreFilteredInProgress = ticketsData.allTickets.filter(t => !t.isCompleted && matchesGenre(t)).length;
    const ticketsHasToggle = ticketsData.allTickets.length > ticketsPreviewLimit || ticketsExpanded;
    const badgesHasToggle = filteredAchievements.length > badgesPreviewLimit || badgesExpanded;
    const ticketsSubText = `${ticketsData.completedSagasCount} ${ticketsData.completedSagasCount === 1 ? 'completada' : 'completadas'} · ${ticketsData.inProgressCount} en curso${isHydratingSagas ? ` · analizando (${pendingHydrationCount})…` : ''}`;

    root.innerHTML = `
        <section class="tvst-section-card tvst-gamif-hero is-frame-${summary.frameTier}">
            <div class="tvst-gamif-hero-top">
                <div class="tvst-gamif-emblem is-frame-${summary.frameTier}" aria-hidden="true">
                    <span class="tvst-gamif-emblem-animal">${summary.animal?.icon || GAMIFICATION_BADGE_ICONS.trophy}</span>
                    <span class="tvst-gamif-emblem-lv">${summary.level}</span>
                </div>
                <div class="tvst-gamif-hero-copy">
                    <span class="tvst-gamif-kicker">Nivel ${summary.level} · ${escapeHtml(summary.animal?.name || '')} · ${unlockedCount}/${totalCount} logros</span>
                    <h2 class="tvst-gamif-rank">${escapeHtml(summary.rank)}</h2>
                    <p class="tvst-gamif-xp-meta">${summary.totalXp.toLocaleString('es-ES')} XP totales · faltan ${summary.xpToNext.toLocaleString('es-ES')} XP para Nivel ${summary.level + 1}</p>
                </div>
            </div>
            <div class="tvst-gamif-xp-bar" role="progressbar" aria-valuenow="${summary.pct}" aria-valuemin="0" aria-valuemax="100">
                <div class="tvst-gamif-xp-fill" style="width:${summary.pct}%"></div>
            </div>
            <div class="tvst-gamif-xp-sources">
                <span>Episodios ${summary.breakdown.episodes.toLocaleString('es-ES')} XP</span>
                <span>·</span>
                <span>Películas ${summary.breakdown.movies.toLocaleString('es-ES')} XP</span>
                <span>·</span>
                <span>Logros ${summary.breakdown.achievements.toLocaleString('es-ES')} XP</span>
            </div>
            <div class="tvst-gamif-next-rank">${escapeHtml(nextRankNote)}</div>
            <details class="tvst-gamif-ranks-details">
                <summary class="tvst-gamif-ranks-summary">Escalafón y bestiario (${GAMIFICATION_RANKS.length})</summary>
                <div class="tvst-gamif-ranks-grid">
                    ${GAMIFICATION_RANKS.map((r) => {
                        const reached = summary.level >= r.minLevel;
                        const current = summary.rankMinLevel === r.minLevel;
                        return `
                            <div class="tvst-gamif-rank-chip${reached ? ' is-reached' : ''}${current ? ' is-current' : ''}">
                                <span class="tvst-gamif-animal-mini" aria-hidden="true">${r.animalIcon}</span>
                                <div class="tvst-gamif-rank-copy">
                                    <div class="tvst-gamif-rank-top">
                                        <span class="tvst-gamif-rank-lv">Nv.${r.minLevel}</span>
                                        <span class="tvst-gamif-rank-beast">${escapeHtml(r.animalName)}</span>
                                    </div>
                                    <span class="tvst-gamif-rank-name">${escapeHtml(r.title)}</span>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            </details>
        </section>

        <section class="tvst-section-card tvst-tickets-card${ticketsExpanded ? ' is-expanded' : ''}">
            <div class="tvst-tickets-sticky-top${ticketsExpanded ? ' is-sticky' : ''}">
                <div class="tvst-tickets-head">
                    <div class="tvst-tickets-head-copy">
                        <h3 class="tvst-gamif-section-title">Colecciones</h3>
                        <p class="tvst-gamif-card-sub">${escapeHtml(ticketsSubText)}</p>
                    </div>
                    <div class="tvst-tickets-head-actions">
                        <button type="button" class="tvst-tickets-refresh-btn" onclick="recheckVintageSagas()" title="Reanalizar colecciones de TMDB" aria-label="Reanalizar colecciones de TMDB">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>
                        </button>
                        ${ticketsHasToggle ? renderGamifSectionToggleBtn(
                            ticketsExpanded,
                            'toggleTicketsExpanded',
                            'Ver todas las colecciones',
                            'Colapsar colecciones',
                            `${ticketsData.allTickets.length}`,
                        ) : ''}
                    </div>
                </div>

                ${ticketsExpanded ? `
                    <div class="tvst-tickets-filter-wrap">
                        <div class="tvst-tickets-genre-bar" role="tablist" aria-label="Filtrar colecciones por género">
                            <button type="button"
                                class="tvst-tickets-genre-tab${activeGenre === 'all' ? ' is-active' : ''}"
                                onclick="setTicketsGenreFilter('all')">
                                <span>Todos los géneros</span>
                                <span class="tvst-genre-count">(${ticketsData.allTickets.length})</span>
                            </button>
                            ${availableGenres.map(gItem => `
                                <button type="button"
                                    class="tvst-tickets-genre-tab${activeGenre === gItem.name ? ' is-active' : ''}"
                                    onclick="setTicketsGenreFilter('${escapeHtml(gItem.name)}')">
                                    <span>${escapeHtml(gItem.name)}</span>
                                    <span class="tvst-genre-count">(${gItem.count})</span>
                                </button>
                            `).join('')}
                        </div>
                        <div class="tvst-tickets-subfilter-bar">
                            <div class="tvst-tickets-status-pills" role="radiogroup" aria-label="Filtrar por estado">
                                <button type="button"
                                    class="tvst-tickets-status-pill${activeStatus === 'all' ? ' is-active' : ''}"
                                    onclick="setTicketsStatusFilter('all')">
                                    Todas (${genreFilteredTotal})
                                </button>
                                <button type="button"
                                    class="tvst-tickets-status-pill${activeStatus === 'completed' ? ' is-active' : ''}"
                                    onclick="setTicketsStatusFilter('completed')">
                                    Completadas (${genreFilteredCompleted})
                                </button>
                                <button type="button"
                                    class="tvst-tickets-status-pill${activeStatus === 'in-progress' ? ' is-active' : ''}"
                                    onclick="setTicketsStatusFilter('in-progress')">
                                    En curso (${genreFilteredInProgress})
                                </button>
                            </div>
                            <span class="tvst-tickets-count-note">${visibleTickets.length} de ${ticketsData.allTickets.length}</span>
                        </div>
                    </div>
                ` : ''}
            </div>

            ${visibleTickets.length ? `
                <div class="tvst-tickets-grid">
                    ${visibleTickets.map((ticket) => {
                        const backdropUrl = ticket.backdrop || ticket.poster || '';
                        const hasBanner = Boolean(backdropUrl);
                        const metaParts = [`${ticket.watchedCount}/${ticket.totalReleased} películas`];
                        if (ticket.isCompleted) {
                            if (ticket.totalRuntimeLabel) metaParts.push(ticket.totalRuntimeLabel);
                            if (ticket.avgRatingLabel) metaParts.push(`${ticket.avgRatingLabel}★`);
                        } else {
                            metaParts.push(ticket.remainingCount === 1 ? 'Falta 1 entrega' : `Faltan ${ticket.remainingCount}`);
                        }
                        const pct = Math.min(100, Math.round((ticket.watchedCount / Math.max(1, ticket.totalReleased)) * 100));
                        return `
                            <button type="button"
                                class="tvst-ticket-stub${ticket.isCompleted ? ' is-issued' : ' is-in-progress'}"
                                onclick="openVintageTicketModal(${Number(ticket.id)})">
                                ${hasBanner ? `
                                    <div class="tvst-ticket-backdrop" style="background-image: url('${escapeHtml(safeUrl(backdropUrl))}');" aria-hidden="true"></div>
                                    <div class="tvst-ticket-scrim" aria-hidden="true"></div>
                                ` : ''}
                                <div class="tvst-ticket-stub-left">
                                    <span class="tvst-ticket-admit">ADMIT ONE</span>
                                    <span class="tvst-ticket-serial">${escapeHtml(ticket.serialCode)}</span>
                                </div>
                                <div class="tvst-ticket-tear" aria-hidden="true"></div>
                                <div class="tvst-ticket-stub-main">
                                    <span class="tvst-ticket-title">${escapeHtml(ticket.name)}</span>
                                    <span class="tvst-ticket-meta">${escapeHtml(metaParts.join(' · '))}</span>
                                    ${!ticket.isCompleted ? `
                                        <span class="tvst-ticket-progress-track">
                                            <span class="tvst-ticket-progress-fill" style="width:${pct}%"></span>
                                        </span>
                                    ` : ''}
                                </div>
                                ${ticket.isCompleted ? '<span class="tvst-ticket-ink-stamp">COMPLETADA</span>' : ''}
                            </button>
                        `;
                    }).join('')}
                </div>
            ` : `
                <p class="tvst-gamif-empty-msg">${isHydratingSagas
                    ? 'Analizando colecciones de tu videoteca…'
                    : (ticketsExpanded && (activeGenre !== 'all' || activeStatus !== 'all')
                        ? 'No hay colecciones que coincidan con los filtros seleccionados.'
                        : 'Completa sagas y colecciones de 2 o más películas para desbloquear tus colecciones.')}</p>
            `}
        </section>

        <section class="tvst-section-card tvst-gamif-rewards-card${rewardsExpanded ? ' is-expanded' : ''}">
            <div class="tvst-gamif-card-sticky-head${rewardsExpanded ? ' is-sticky' : ''}">
                <div class="tvst-gamif-section-head">
                    <div class="tvst-tickets-head-copy">
                        <h3 class="tvst-gamif-section-title">Recompensas</h3>
                        <p class="tvst-gamif-card-sub">${unlockedRewardsCount}/${totalRewardsCount} desbloqueadas</p>
                    </div>
                    ${hasMoreRewards ? renderGamifSectionToggleBtn(
                        rewardsExpanded,
                        'toggleRewardsExpanded',
                        'Ver todas las recompensas',
                        'Colapsar recompensas',
                        `${totalRewardsCount}`,
                    ) : ''}
                </div>
            </div>
            <div class="tvst-gamif-reward-group">
                <span class="tvst-gamif-group-label">Tema de la app</span>
                <div class="tvst-reward-grid">${themeCards}</div>
            </div>
            <div class="tvst-gamif-reward-group">
                <span class="tvst-gamif-group-label">Acabado de pósters</span>
                <div class="tvst-reward-grid">${posterCards}</div>
            </div>
        </section>

        <section id="wrapped-stats-section" class="tvst-section-card tvst-wrapped-section-card">
            <div class="tvst-gamif-section-head">
                <div class="tvst-tickets-head-copy">
                    <h3 class="tvst-gamif-section-title">Generador de Wrapped</h3>
                    <p class="tvst-gamif-card-sub">Crea tu tarjeta personalizada según tu nivel (Nv. ${summary.level})</p>
                </div>
                <button type="button" class="tvst-wrapped-trigger-btn" onclick="openWrappedGenerator({ focus: 'overview' })">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 16v-4"/><path d="M12 16V8"/><path d="M16 16v-6"/></svg>
                    <span>Generar Wrapped</span>
                </button>
            </div>
        </section>

        <section class="tvst-gamif-badges-section${badgesExpanded ? ' is-expanded' : ''}">
            <div class="tvst-gamif-badges-sticky${badgesExpanded ? ' is-sticky' : ''}">
                <div class="tvst-gamif-section-head">
                    <div class="tvst-tickets-head-copy">
                        <h3 class="tvst-lists-title">Insignias</h3>
                        <p class="tvst-gamif-card-sub">${unlockedCount}/${totalCount} conseguidas</p>
                    </div>
                    ${badgesHasToggle ? renderGamifSectionToggleBtn(
                        badgesExpanded,
                        'toggleAchievementsExpanded',
                        'Ver todas las insignias',
                        'Colapsar insignias',
                        `${filteredAchievements.length}`,
                    ) : ''}
                </div>
                <div class="tvst-gamif-badges-filters">
                    <div class="tvst-picker-type-pills" role="tablist" aria-label="Filtrar estado de logros">
                        <button type="button" class="tvst-picker-pill${filter === 'all' ? ' is-active' : ''}" onclick="setAchievementsFilter('all')">Todos</button>
                        <button type="button" class="tvst-picker-pill${filter === 'unlocked' ? ' is-active' : ''}" onclick="setAchievementsFilter('unlocked')">Conseguidos</button>
                        <button type="button" class="tvst-picker-pill${filter === 'locked' ? ' is-active' : ''}" onclick="setAchievementsFilter('locked')">Pendientes</button>
                    </div>
                    <div class="tvst-gamif-cat-row" role="tablist" aria-label="Filtrar categoría de logros">
                        ${categoryTabs.map(c => `
                            <button type="button"
                                class="tvst-gamif-cat-pill${category === c.id ? ' is-active' : ''}"
                                onclick="setAchievementsCategory('${c.id}')">${escapeHtml(c.label)}</button>
                        `).join('')}
                    </div>
                </div>
            </div>
            <div class="tvst-gamif-badges-grid">
                ${visibleAchievements.length
                    ? visibleAchievements.map((ach) => {
                        const unlockedAt = unlockedMap[ach.id];
                        const isUnlocked = Boolean(unlockedAt);
                        const rawCurrent = Math.max(0, Number(ach.value(metrics)) || 0);
                        const current = isUnlocked ? ach.target : Math.min(ach.target, rawCurrent);
                        const pct = Math.min(100, Math.round((current / ach.target) * 100));
                        const iconSvg = GAMIFICATION_BADGE_ICONS[ach.icon] || GAMIFICATION_BADGE_ICONS.trophy;
                        return `
                            <article class="tvst-badge-card${isUnlocked ? ' is-unlocked' : ' is-locked'}">
                                <div class="tvst-badge-icon">${iconSvg}</div>
                                <div class="tvst-badge-body">
                                    <div class="tvst-badge-head">
                                        <h4 class="tvst-badge-title">${escapeHtml(ach.title)}</h4>
                                        <span class="tvst-badge-xp">+${ach.xp} XP</span>
                                    </div>
                                    <p class="tvst-badge-desc">${escapeHtml(ach.desc)}</p>
                                    <div class="tvst-badge-foot">
                                        <div class="tvst-badge-track">
                                            <div class="tvst-badge-fill" style="width:${pct}%"></div>
                                        </div>
                                        <span class="tvst-badge-progress">${isUnlocked ? 'Completado' : `${current}/${ach.target}`}</span>
                                    </div>
                                </div>
                            </article>
                        `;
                    }).join('')
                    : `<p class="tvst-gamif-empty-msg">No hay logros en esta categoría todavía.</p>`}
            </div>
        </section>
    `;
}
