/**
 * SeenIt i18n - Sistema de Internacionalización Completo
 * Soporta Castellano (es, predeterminado), Euskara (eu), Català (ca), Galego (gl) y English (en).
 */

(function (global) {
    'use strict';

    var STORAGE_LANG_KEY = 'seenit_lang_v1';

    var LANGUAGE_CONFIG = {
        es: {
            code: 'es',
            name: 'Castellano',
            nativeName: 'Castellano',
            intlLocale: 'es-ES',
            tmdbLang: 'es-ES',
            htmlLang: 'es',
            videoLangs: ['es', 'en', 'null'],
            fallbackLangs: ['es', 'en']
        },
        eu: {
            code: 'eu',
            name: 'Euskara',
            nativeName: 'Euskara',
            intlLocale: 'eu-ES',
            tmdbLang: 'eu-ES',
            htmlLang: 'eu',
            videoLangs: ['eu', 'es', 'en', 'null'],
            fallbackLangs: ['eu', 'es', 'en']
        },
        ca: {
            code: 'ca',
            name: 'Català',
            nativeName: 'Català',
            intlLocale: 'ca-ES',
            tmdbLang: 'ca-ES',
            htmlLang: 'ca',
            videoLangs: ['ca', 'es', 'en', 'null'],
            fallbackLangs: ['ca', 'es', 'en']
        },
        gl: {
            code: 'gl',
            name: 'Galego',
            nativeName: 'Galego',
            intlLocale: 'gl-ES',
            tmdbLang: 'gl-ES',
            htmlLang: 'gl',
            videoLangs: ['gl', 'es', 'en', 'null'],
            fallbackLangs: ['gl', 'es', 'en']
        },
        en: {
            code: 'en',
            name: 'English',
            nativeName: 'English',
            intlLocale: 'en-US',
            tmdbLang: 'en-US',
            htmlLang: 'en',
            videoLangs: ['en', 'null'],
            fallbackLangs: ['en']
        }
    };

    var I18N_DICT = {
        es: {
            common: {
                appName: 'SeenIt',
                appTagline: 'Seguimiento de Series y Películas',
                appDesc: 'App gratuita y privada para seguimiento de series y películas en tu dispositivo o Google Drive. Catálogo de TMDB mediante proxy efímero sin base de datos central ni analíticas.',
                save: 'Guardar',
                cancel: 'Cancelar',
                confirm: 'Confirmar',
                accept: 'Aceptar',
                delete: 'Eliminar',
                edit: 'Editar',
                close: 'Cerrar',
                back: 'Volver',
                add: 'Añadir',
                added: 'Añadido',
                search: 'Buscar',
                loading: 'Cargando...',
                retry: 'Reintentar',
                clear: 'Limpiar',
                reload: 'Recargar',
                copy: 'Copiar',
                copied: '¡Copiado!',
                share: 'Compartir',
                all: 'Todos',
                other: 'Otros',
                none: 'Ninguno',
                actions: 'Acciones',
                error: 'Error',
                success: 'Éxito',
                status: 'Estado',
                rating: 'Puntuación',
                unrated: 'Sin valorar',
                viewOnTmdb: 'Ver en TMDB ↗',
                or: 'o'
            },
            nav: {
                series: 'Series',
                movies: 'Películas',
                explore: 'Explorar',
                profile: 'Perfil',
                settings: 'Ajustes',
                pending: 'Lista pendiente',
                upcoming: 'Próximamente',
                trendingSeries: 'Tendencias · Series',
                trendingMovies: 'Tendencias · Películas'
            },
            driveGate: {
                title: 'SeenIt',
                subtitle: 'Tu biblioteca personal de series y películas. Sincroniza con Google Drive o utilízala guardando localmente en tu dispositivo.',
                connectBtn: 'Conectar con Google Drive',
                localBtn: 'Continuar sin cuenta (Modo local)',
                newTab: 'Abrir en pestaña nueva ↗',
                hint: 'Tus datos se guardan siempre en tu dispositivo. Google Drive es opcional para respaldar en la nube.',
                proxyNotice: 'App gratuita sin cuentas centrales ni analíticas (proxy efímero).',
                tmdbAttribution: 'Este producto utiliza la API de TMDB, pero no está respaldado ni certificado por TMDB.',
                privacyLink: 'Privacidad',
                termsLink: 'Términos de uso',
                connecting: 'Conectando con Google Drive...',
                ready: '¡Conexión establecida!',
                errorOrigin: 'Dominio no autorizado para OAuth en Google Cloud. Puedes usar el modo local o abrir en pestaña nueva.'
            },
            sw: {
                newVersion: 'Nueva versión disponible',
                reload: 'Recargar'
            },
            series: {
                tabTitle: 'Series',
                emptyWatchingTitle: 'No tienes series pendientes',
                emptyWatchingDesc: 'Explora y añade series a tu biblioteca para comenzar el seguimiento de episodios.',
                emptyUpcomingTitle: 'Sin estrenos programados',
                emptyUpcomingDesc: 'Los próximos capítulos de las series que sigues aparecerán organizados cronológicamente.',
                badgePending: 'pendientes',
                badgeTotal: 'series',
                markWatched: 'Visto',
                markSkipped: 'Saltar',
                undoWatched: 'Desmarcar visto',
                allCaughtUp: '¡Al día!',
                nextEpisode: 'Siguiente: T{season} E{episode}',
                upToDateMessage: 'Estás al día con todos los capítulos emitidos.',
                filterAll: 'Todas',
                filterWatching: 'Siguiendo',
                filterPaused: 'En pausa',
                filterDropped: 'Abandonadas',
                filterCompleted: 'Completadas',
                filterPlanToWatch: 'Por ver',
                searchPlaceholder: 'Buscar en mis series...'
            },
            movies: {
                tabTitle: 'Películas',
                emptyPendingTitle: 'No tienes películas pendientes',
                emptyPendingDesc: 'Añade películas a tu lista de seguimiento desde la sección Explorar.',
                emptyUpcomingTitle: 'Sin estrenos próximos',
                emptyUpcomingDesc: 'Las películas en cartelera o próximas fechas se mostrarán aquí.',
                filterAll: 'Todas',
                filterWatchlist: 'Por ver',
                filterWatching: 'Viendo',
                filterWatched: 'Vistas',
                filterSearchPlaceholder: 'Buscar por título...',
                filterPlatformLabel: 'Plataforma',
                filterSortLabel: 'Ordenar por',
                filterYearLabel: 'Año',
                sortRecent: 'Recientes',
                sortTitle: 'Título',
                sortScore: 'Puntuación',
                sortYear: 'Año de estreno',
                badgePending: 'pendientes',
                badgeTotal: 'películas',
                markAsWatched: 'Marcar vista',
                watchDate: 'Fecha de visualización'
            },
            upcoming: {
                today: 'HOY',
                tomorrow: 'MAÑANA',
                dow_0: 'DOMINGO',
                dow_1: 'LUNES',
                dow_2: 'MARTES',
                dow_3: 'MIÉRCOLES',
                dow_4: 'JUEVES',
                dow_5: 'VIERNES',
                dow_6: 'SÁBADO',
                later: 'MÁS TARDE',
                episodesCount: '{n} ep.',
                airTimeTbd: 'Horario por confirmar',
                liveNow: 'Disponible hoy',
                daysRemaining: 'en {n} d.',
                daysRemaining_one: 'en 1 día',
                daysRemaining_other: 'en {n} días'
            },
            detail: {
                tabInfo: 'Información',
                tabEpisodes: 'Episodios',
                addToLibrary: '+ Añadir a biblioteca',
                removeFromLibrary: 'Quitar de biblioteca',
                inLibrary: 'En tu biblioteca',
                watchTrailer: 'Ver tráiler',
                noTrailer: 'Sin tráiler disponible',
                scoreSection: 'Nota',
                critiqueSection: 'Crítica personal',
                critiquePlaceholder: 'Escribe tus impresiones, reflexiones o detalles memorables...',
                saveCritique: 'Guardar crítica',
                critiqueSaved: 'Crítica guardada con éxito',
                descriptionSection: 'Sinopsis',
                castSection: 'Reparto principal',
                genresSection: 'Géneros',
                providersSection: 'Dónde ver',
                noProviders: 'Sin información de proveedores de streaming para esta región.',
                recommendationsSection: 'Títulos similares y recomendaciones',
                collectionSection: 'Colección / Saga',
                statusOfficial: 'Estado oficial',
                firstAired: 'Primera emisión',
                lastAired: 'Última emisión',
                releaseDate: 'Fecha de estreno',
                runtime: 'Duración',
                runtimeMinutes: '{m} min',
                seasonsCount: '{n} temporadas',
                seasonsCount_one: '1 temporada',
                seasonsCount_other: '{n} temporadas',
                episodesCount: '{n} capítulos',
                episodesCount_one: '1 capítulo',
                episodesCount_other: '{n} capítulos',
                specials: 'Especiales',
                seasonNumber: 'Temporada {n}',
                markSeasonWatched: 'Marcar temporada completa',
                unmarkSeasonWatched: 'Desmarcar temporada',
                favorite: 'Favorito',
                unfavorite: 'Quitar favorito',
                changeStatus: 'Cambiar estado',
                episodeRatingsTitle: 'Notas por episodio',
                episodeRatingsSubtitle: '★ {avg} media · {count} ep. valorados · TMDB (sin especiales T0)',
                episodeRatingsInsufficient: 'TMDB aún no dispone de suficientes votos por episodio para mostrar la gráfica de esta serie.',
                curveMode: 'Curva',
                heatmapMode: 'Mapa',
                allSeasons: 'Todas',
                selectedEpLabel: 'SELECCIONADO: T{season}E{episode} · {title} · ★ {score} ({votes} votos)',
                openEpAction: 'Abrir episodio ›',
                bestEpisodeLabel: 'Mejor episodio:',
                worstEpisodeLabel: 'Episodio más bajo:',
                tierMaster: 'Excelente (≥ 9.0)',
                tierGreat: 'Muy bueno (8.0–8.9)',
                tierGood: 'Bueno (7.0–7.9)',
                tierMixed: 'Regular (6.0–6.9)',
                tierBad: 'Flojo (< 6.0)',
                tierNone: 'Sin votos'
            },
            episodes: {
                modalTitle: 'Detalle del episodio',
                seasonNumber: 'Temporada {s}',
                episodeNumber: 'Episodio {e}',
                airDate: 'Fecha de emisión',
                score: 'Nota TMDB',
                votesCount: '({n} votos)',
                overview: 'Sinopsis del episodio',
                defaultTitle: 'Episodio {n}',
                hiddenTitle: 'Título oculto (Modo sin spoilers)',
                markWatched: 'Marcar visto',
                markSkipped: 'Saltar episodio',
                undoWatched: 'Desmarcar visto',
                undoSkipped: 'Quitar saltado',
                specials: 'Especiales'
            },
            person: {
                modalTitle: 'Ficha de persona',
                knownFor: 'Conocido/a por',
                biography: 'Biografía',
                noBiography: 'Sin biografía disponible en este idioma.',
                credits: 'Filmografía y apariciones',
                character: 'como {role}',
                job: '{job}',
                department: 'Departamento',
                birthday: 'Nacimiento',
                placeOfBirth: 'Lugar de nacimiento'
            },
            explore: {
                searchPlaceholder: 'Buscar series, películas o actores...',
                recentSearches: 'Búsquedas recientes',
                clearSearch: 'Limpiar búsqueda',
                noResults: 'No se encontraron resultados para «{query}»',
                trendingSeries: 'Tendencias en series',
                trendingMovies: 'Tendencias en películas',
                addToWatchlist: 'Añadir por ver',
                alreadyInLibrary: 'En biblioteca'
            },
            profile: {
                tabSeries: 'Series',
                tabMovies: 'Películas',
                tabSelector: 'Selector',
                tabAchievements: 'Logros',
                statsTimeSpent: 'Tiempo total',
                statsSeriesCount: 'Series seguidas',
                statsEpisodesCount: 'Capítulos vistos',
                statsMoviesCount: 'Películas vistas',
                hoursDays: '{d}d {h}h',
                favoritesTitle: 'Favoritos',
                noFavorites: 'Aún no has marcado series o películas favoritas.',
                listsTitle: 'Mis listas',
                newListBtn: '+ Nueva lista',
                createListPrompt: 'Nombre de la nueva lista:',
                noLists: 'Crea listas personalizadas para organizar maratones o recomendaciones.',
                selectorIntro: '¿Indeciso sobre qué ver hoy? Usa el selector aleatorio entre tus pendientes.',
                selectorFilterPlatform: 'Plataforma',
                selectorFilterDuration: 'Duración máxima',
                selectorRollBtn: '🎲 ¡Elegir qué ver!',
                selectorWinnerTitle: '¡Elección seleccionada!',
                selectorWinnerAction: 'Ver ficha y comenzar',
                exportList: 'Exportar lista',
                renameList: 'Renombrar',
                deleteList: 'Eliminar lista',
                deleteListConfirm: '¿Eliminar la lista «{name}»? Esta acción no se puede deshacer.',
                changeCover: 'Cambiar portada',
                wrappedBtn: '✨ Ver SeenIt Wrapped',
                wrappedModalTitle: 'SeenIt Wrapped Studio',
                wrappedGenerate: 'Generar imagen para compartir',
                wrappedPeriodAll: 'Histórico completo',
                wrappedPeriodYear: 'Este año',
                vintageTickets: 'Tickets Retro Desbloqueados'
            },
            achievements: {
                title: 'Logros y Coleccionables',
                subtitle: 'Hitos desbloqueados al avanzar en tu biblioteca.',
                progress: '{unlocked} de {total} completados',
                locked: 'Bloqueado',
                unlockedAt: 'Desbloqueado el {date}',
                badgeLegend: 'Rango actual: {rank}'
            },
            settings: {
                title: 'Ajustes',
                tabGeneral: 'General',
                tabGuide: 'Guía',
                tabLegal: 'Aviso Legal',
                groupDisplay: 'Visualización e interfaz',
                groupNotifications: 'Notificaciones PWA',
                groupSync: 'Cuenta y Sincronización',
                groupBackup: 'Importar / Exportar',
                groupDanger: 'Zona de peligro',
                prefLanguage: 'Idioma de la aplicación',
                prefCountry: 'País para plataformas (Proveedores)',
                prefTheme: 'Tema visual de interfaz',
                prefPosterStyle: 'Estilo de acabado en pósters',
                prefNoSpoilers: 'Modo sin spoilers',
                prefNoSpoilersDesc: 'Oculta títulos y sinopsis de episodios no vistos.',
                prefSound: 'Efectos sonoros sutiles',
                prefSoundDesc: 'Sonido al marcar episodios o completar temporadas.',
                prefNotifications: 'Activar notificaciones de estrenos',
                prefNotificationsDesc: 'Recibe alertas locales cuando se estrene un capítulo o película pendiente.',
                prefNotifyHour: 'Hora diaria de notificación',
                prefNotifyEpisodes: 'Notificar nuevos episodios de series',
                prefNotifyMovies: 'Notificar estrenos de películas',
                btnTestNotification: '🔔 Enviar notificación de prueba',
                testNotificationSent: 'Notificación de prueba enviada',
                syncGoogleDrive: 'Google Drive',
                syncStatusConnected: 'Conectado como {email}',
                syncStatusLocal: 'Modo local (Sin sincronización en la nube)',
                btnConnectDrive: 'Conectar Google Drive',
                btnDisconnectDrive: 'Desconectar cuenta',
                btnSyncNow: 'Sincronizar ahora',
                syncingNow: 'Sincronizando con Drive...',
                syncSuccess: 'Sincronización completada con éxito',
                syncError: 'Error al sincronizar con Drive: {msg}',
                btnUniversalImport: 'Asistente de importación universal',
                btnUniversalExport: 'Exportador avanzado (JSON / CSV)',
                btnClearTmdbCaches: 'Limpiar caché local de TMDB',
                tmdbCachesCleared: 'Caché de TMDB purgada con éxito',
                btnResetAllData: 'Restablecer toda la aplicación',
                resetConfirm: '¡ATENCIÓN! Se borrarán todos los datos locales de SeenIt. ¿Estás seguro/a de continuar?',
                resetSuccess: 'Datos reiniciados. Recargando la aplicación...',
                countryName: {
                    ES: 'España (ES)',
                    MX: 'México (MX)',
                    AR: 'Argentina (AR)',
                    CO: 'Colombia (CO)',
                    CL: 'Chile (CL)',
                    US: 'Estados Unidos (US)'
                }
            },
            migration: {
                assistantTitle: 'Asistente de Importación',
                step1: '1. Seleccionar origen',
                step2: '2. Mapeo de columnas',
                step3: '3. Reglas de duplicados',
                step4: '4. Vista previa e importación',
                dropFilePrompt: 'Arrastra tu archivo CSV o JSON aquí, o pulsa para seleccionar',
                fileLoaded: 'Archivo cargado: {name} ({size})',
                duplicateSkip: 'Omitir existentes (Conservar biblioteca actual)',
                duplicateMerge: 'Combinar datos (Actualizar con los del archivo)',
                duplicateOverwrite: 'Sobrescribir completamente',
                btnStartImport: 'Comenzar importación',
                importProgress: 'Procesando {current} de {total}... ({percent}%)',
                importSuccess: '¡Importación finalizada! {imported} elementos importados con éxito.',
                downloadErrorReport: 'Descargar reporte de incidencias CSV',
                exportTitle: 'Exportar biblioteca',
                exportFormatJson: 'Copia de seguridad completa SeenIt (JSON)',
                exportFormatCsv: 'Listado en hoja de cálculo (CSV)',
                btnExportDownload: 'Descargar archivo'
            },
            notif: {
                episodeReleaseTitle: 'Nuevo episodio hoy · {title}',
                movieReleaseTitle: 'Estreno hoy · {title}',
                defaultEpisodeBody: 'Nuevo episodio disponible hoy.',
                defaultMovieBody: 'Tu película pendiente se estrena hoy.',
                summaryTitle: '+{extra} estreno(s) más hoy en SeenIt',
                summaryBody: 'Abre SeenIt para consultar tu calendario de Próximamente.',
                testTitle: 'SeenIt · Avisos activos',
                testBody: 'Tus notificaciones de estrenos de series y películas funcionan correctamente.'
            },
            guide: {
                title: 'Guía de uso de SeenIt',
                p1: 'SeenIt te permite llevar un control riguroso de todo lo que ves, con diseño optimizado para móvil y escritorio.',
                p2: 'Tus datos se guardan en el almacenamiento seguro de tu propio navegador (IndexedDB) y se pueden respaldar en Google Drive de forma 100 % privada.',
                p3: 'La lista de Próximamente calcula con exactitud las fechas de emisión para que nunca te pierdas un nuevo capítulo.'
            },
            legal: {
                title: 'Aviso Legal y Privacidad',
                p1: 'SeenIt es una aplicación web progresiva gratuita y sin ánimo de lucro. No aloja, almacena ni transmite contenido multimedia.',
                p2: 'Los metadatos, carteles y valoraciones son proporcionados por The Movie Database (TMDB). Este producto utiliza la API de TMDB, pero no está respaldado ni certificado por TMDB.',
                p3: 'Privacidad y proxy efímero: Tus datos de biblioteca solo existen en tu dispositivo y en tu carpeta privada de Google Drive. El servidor actúa únicamente como proxy efímero de TMDB sin base de datos central ni analíticas.',
                tmdbShort: 'Este producto utiliza la API de TMDB, pero no está respaldado ni certificado por TMDB.'
            }
        },

        eu: {
            common: {
                appName: 'SeenIt',
                appTagline: 'Telesail eta Filmen Jarraipena',
                appDesc: 'Telesailen eta filmen jarraipenerako doako app pribatua. Datu base zentralik eta analitikarik gabe; TMDB katalogoa aldi baterako proxy bidez.',
                save: 'Gorde',
                cancel: 'Utzi',
                confirm: 'Baieztatu',
                accept: 'Onartu',
                delete: 'Ezabatu',
                edit: 'Editatu',
                close: 'Itxi',
                back: 'Itzuli',
                add: 'Gehitu',
                added: 'Gehituta',
                search: 'Bilatu',
                loading: 'Kargatzen...',
                retry: 'Berriro saiatu',
                clear: 'Garbitu',
                reload: 'Birkargatu',
                copy: 'Kopiatu',
                copied: 'Kopiatuta!',
                share: 'Partekatu',
                all: 'Guztiak',
                other: 'Besteak',
                none: 'Bat ere ez',
                actions: 'Ekintzak',
                error: 'Errorea',
                success: 'Arrakasta',
                status: 'Egoera',
                rating: 'Balorazioa',
                unrated: 'Baloratu gabe',
                viewOnTmdb: 'Ikusi TMDBn ↗',
                or: 'edo'
            },
            nav: {
                series: 'Telesailak',
                movies: 'Filmak',
                explore: 'Arakatu',
                profile: 'Profila',
                settings: 'Ezarpenak',
                pending: 'Ikusteke',
                upcoming: 'Laster',
                trendingSeries: 'Joerak · Telesailak',
                trendingMovies: 'Joerak · Filmak'
            },
            driveGate: {
                title: 'SeenIt',
                subtitle: 'Zure telesail eta filmen liburutegi pertsonala. Sinkronizatu Google Drivelo karpetarekin edo erabili zure gailuan lokalean.',
                connectBtn: 'Konektatu Google Driverekin',
                localBtn: 'Jarraitu konturik gabe (Modu lokala)',
                newTab: 'Ireki fitxa berrian ↗',
                hint: 'Zure datuak zure gailuan gordetzen dira beti. Google Drive aukerakoa da hodeian babeskopia egiteko.',
                proxyNotice: 'Doako appa, kontu zentralik eta analitikarik gabe (proxy iragankorra).',
                tmdbAttribution: 'Produktu honek TMDB APIa erabiltzen du, baina ez dago TMDBk babestuta edo ziurtatuta.',
                privacyLink: 'Pribatutasuna',
                termsLink: 'Erabilera-baldintzak',
                connecting: 'Google Driverekin konektatzen...',
                ready: 'Konexioa ezarri da!',
                errorOrigin: 'Baimenik gabeko domeinua Google Cloud OAuth-en. Erabili modu lokala edo ireki fitxa berrian.'
            },
            sw: {
                newVersion: 'Bertsio berria eskuragarri',
                reload: 'Birkargatu'
            },
            series: {
                tabTitle: 'Telesailak',
                emptyWatchingTitle: 'Ez daukazu ikusteko telesailik',
                emptyWatchingDesc: 'Arakatu eta gehitu telesailak zure liburutegira atalen jarraipena hasteko.',
                emptyUpcomingTitle: 'Ez dago estreinaldirik programatuta',
                emptyUpcomingDesc: 'Jarraitzen dituzun telesailen hurrengo atalak kronologikoki agertuko dira.',
                badgePending: 'ikusteke',
                badgeTotal: 'telesail',
                markWatched: 'Ikusita',
                markSkipped: 'Saltatu',
                undoWatched: 'Kendu ikusia',
                allCaughtUp: 'Egunean!',
                nextEpisode: 'Hurrengoa: D{season} A{episode}',
                upToDateMessage: 'Egunean zaude igorritako atal guztiekin.',
                filterAll: 'Guztiak',
                filterWatching: 'Ikusten',
                filterPaused: 'Geldituta',
                filterDropped: 'Bertan behera',
                filterCompleted: 'Bukatuta',
                filterPlanToWatch: 'Ikusteko',
                searchPlaceholder: 'Bilatu nire telesailetan...'
            },
            movies: {
                tabTitle: 'Filmak',
                emptyPendingTitle: 'Ez daukazu ikusteko filmik',
                emptyPendingDesc: 'Gehitu filmak zure zerrendara Arakatu ataletik.',
                emptyUpcomingTitle: 'Ez dago estreinaldi hurbilik',
                emptyUpcomingDesc: 'Karteldegiko edo etorkizuneko filmak hemen agertuko dira.',
                filterAll: 'Guztiak',
                filterWatchlist: 'Ikusteko',
                filterWatching: 'Ikusten',
                filterWatched: 'Ikusita',
                filterSearchPlaceholder: 'Bilatu izenburuaren arabera...',
                filterPlatformLabel: 'Plataforma',
                filterSortLabel: 'Ordenatu',
                filterYearLabel: 'Urtea',
                sortRecent: 'Berrienak',
                sortTitle: 'Izenburua',
                sortScore: 'Puntuazioa',
                sortYear: 'Estreinaldi urtea',
                badgePending: 'ikusteke',
                badgeTotal: 'film',
                markAsWatched: 'Ikusita bezala markatu',
                watchDate: 'Ikuste data'
            },
            upcoming: {
                today: 'GAUR',
                tomorrow: 'BIHAR',
                dow_0: 'IGANDEA',
                dow_1: 'ASTELEHENA',
                dow_2: 'ASTEARTEA',
                dow_3: 'ASTEAZKENA',
                dow_4: 'OSTEGUNA',
                dow_5: 'OSTIRALA',
                dow_6: 'LARUNBATA',
                later: 'GEROAGO',
                episodesCount: '{n} atal',
                airTimeTbd: 'Ordutegia zehazteke',
                liveNow: 'Gaur eskuragarri',
                daysRemaining: '{n} egun barru',
                daysRemaining_one: 'egun 1 barru',
                daysRemaining_other: '{n} egun barru'
            },
            detail: {
                tabInfo: 'Informazioa',
                tabEpisodes: 'Atalak',
                addToLibrary: '+ Liburutegira gehitu',
                removeFromLibrary: 'Liburutegitik kendu',
                inLibrary: 'Zure liburutegian',
                watchTrailer: 'Ikusi trailerra',
                noTrailer: 'Ez dago trailerrik',
                scoreSection: 'Balorazioa',
                critiqueSection: 'Iritzi pertsonala',
                critiquePlaceholder: 'Idatzi zure inpresioak, gogoetak edo xehetasunak...',
                saveCritique: 'Gorde iritzia',
                critiqueSaved: 'Iritzia ondo gorde da',
                descriptionSection: 'Sinopsia',
                castSection: 'Aktore nagusiak',
                genresSection: 'Generoak',
                providersSection: 'Non ikusi',
                noProviders: 'Ez dago streaming hornitzailerik eskualde honetarako.',
                recommendationsSection: 'Antzeko lanak eta gomendioak',
                collectionSection: 'Bilduma / Saga',
                statusOfficial: 'Egoera ofiziala',
                firstAired: 'Lehen igorpena',
                lastAired: 'Azken igorpena',
                releaseDate: 'Estreinaldi data',
                runtime: 'Iraupena',
                runtimeMinutes: '{m} min',
                seasonsCount: '{n} denboraldi',
                seasonsCount_one: 'Denboraldi 1',
                seasonsCount_other: '{n} denboraldi',
                episodesCount: '{n} atal',
                episodesCount_one: 'Atal 1',
                episodesCount_other: '{n} atal',
                specials: 'Bereziak',
                seasonNumber: '{n}. Denboraldia',
                markSeasonWatched: 'Markatu denboraldi osoa ikusita',
                unmarkSeasonWatched: 'Desmarkatu denboraldia',
                favorite: 'Gogokoa',
                unfavorite: 'Kendu gogokoetatik',
                changeStatus: 'Aldatu egoera',
                episodeRatingsTitle: 'Atal bakoitzeko notak',
                episodeRatingsSubtitle: '★ {avg} batez bestekoa · {count} atal baloratu · TMDB (T0 berezirik gabe)',
                episodeRatingsInsufficient: 'TMDBk oraindik ez ditu nahikoa bozka telesail honen grafikoa erakusteko.',
                curveMode: 'Kurbadura',
                heatmapMode: 'Mapa',
                allSeasons: 'Guztiak',
                selectedEpLabel: 'HAUTATUTA: D{season}A{episode} · {title} · ★ {score} ({votes} bozka)',
                openEpAction: 'Ireki atala ›',
                bestEpisodeLabel: 'Atal onena:',
                worstEpisodeLabel: 'Atal baxuena:',
                tierMaster: 'Bikaina (≥ 9.0)',
                tierGreat: 'Oso ona (8.0–8.9)',
                tierGood: 'Ona (7.0–7.9)',
                tierMixed: 'Erregularra (6.0–6.9)',
                tierBad: 'Baxua (< 6.0)',
                tierNone: 'Bozkarik gabe'
            },
            episodes: {
                modalTitle: 'Atalaren xehetasunak',
                seasonNumber: '{s}. Denboraldia',
                episodeNumber: '{e}. Atala',
                airDate: 'Igorpen data',
                score: 'TMDB nota',
                votesCount: '({n} bozka)',
                overview: 'Atalaren sinopsia',
                defaultTitle: '{n}. Atala',
                hiddenTitle: 'Izenburua ezkutuan (Spoilerririk gabeko modua)',
                markWatched: 'Ikusita markatu',
                markSkipped: 'Saltatu atala',
                undoWatched: 'Kendu ikusia',
                undoSkipped: 'Kendu saltatua',
                specials: 'Bereziak'
            },
            person: {
                modalTitle: 'Pertsonei buruzko fitxa',
                knownFor: 'Ezaguna hemen',
                biography: 'Biografia',
                noBiography: 'Ez dago biografiarik hizkuntza honetan.',
                credits: 'Filmografia eta agerraldiak',
                character: 'pertsonaia: {role}',
                job: '{job}',
                department: 'Saila',
                birthday: 'Jaioteguna',
                placeOfBirth: 'Jaioterria'
            },
            explore: {
                searchPlaceholder: 'Bilatu telesailak, filmak edo aktoreak...',
                recentSearches: 'Azken bilaketak',
                clearSearch: 'Garbitu bilaketa',
                noResults: 'Ez da emaitzarik aurkitu «{query}» bilaketarentzat',
                trendingSeries: 'Telesailen joerak',
                trendingMovies: 'Filmen joerak',
                addToWatchlist: 'Ikusteko gehitu',
                alreadyInLibrary: 'Liburutegian'
            },
            profile: {
                tabSeries: 'Telesailak',
                tabMovies: 'Filmak',
                tabSelector: 'Hautatzailea',
                tabAchievements: 'Lorpenak',
                statsTimeSpent: 'Denbora osoa',
                statsSeriesCount: 'Jarraipenean',
                statsEpisodesCount: 'Ikusitako atalak',
                statsMoviesCount: 'Ikusitako filmak',
                hoursDays: '{d}e {h}o',
                favoritesTitle: 'Gogokoak',
                noFavorites: 'Ez duzu oraindik gogokorik markatu.',
                listsTitle: 'Nire zerrendak',
                newListBtn: '+ Zerrenda berria',
                createListPrompt: 'Zerrenda berriaren izena:',
                noLists: 'Sortu zerrenda pertsonalizatuak gomendioak edo maratoiak antolatzeko.',
                selectorIntro: 'Ez dakizu zer ikusi? Erabili ausazko hautatzailea ikusteke dituzun lanen artean.',
                selectorFilterPlatform: 'Plataforma',
                selectorFilterDuration: 'Gehienezko iraupena',
                selectorRollBtn: '🎲 Aukeratu zer ikusi!',
                selectorWinnerTitle: 'Hautaketa egin da!',
                selectorWinnerAction: 'Ikusi fitxa eta hasi',
                exportList: 'Esportatu zerrenda',
                renameList: 'Berrizendatu',
                deleteList: 'Ezabatu zerrenda',
                deleteListConfirm: '«{name}» zerrenda ezabatu nahi duzu? Ekintza hau ezin da desegin.',
                changeCover: 'Aldatu azala',
                wrappedBtn: '✨ Ikusi SeenIt Wrapped',
                wrappedModalTitle: 'SeenIt Wrapped Studio',
                wrappedGenerate: 'Sortu irudia partekatzeko',
                wrappedPeriodAll: 'Historia osoa',
                wrappedPeriodYear: 'Aurten',
                vintageTickets: 'Desblokeatutako Txartel Retroak'
            },
            achievements: {
                title: 'Lorpenak eta Bildumagarriak',
                subtitle: 'Zure liburutegian aurrera eginez lortutako mugarriak.',
                progress: '{total}(e)tik {unlocked} osatuta',
                locked: 'Blokeatuta',
                unlockedAt: 'Desblokeatua: {date}',
                badgeLegend: 'Oraingo maila: {rank}'
            },
            settings: {
                title: 'Ezarpenak',
                tabGeneral: 'Orokorra',
                tabGuide: 'Gida',
                tabLegal: 'Legezko Oharra',
                groupDisplay: 'Bistaratzea eta interfazea',
                groupNotifications: 'PWA jakinarazpenak',
                groupSync: 'Kontua eta Sinkronizazioa',
                groupBackup: 'Inportatu / Esportatu',
                groupDanger: 'Arrisku gunea',
                prefLanguage: 'Aplikazioaren hizkuntza',
                prefCountry: 'Plataformen herrialdea (Hornitzaileak)',
                prefTheme: 'Interfazearen itxura',
                prefPosterStyle: 'Kartelen akabera',
                prefNoSpoilers: 'Spoilerririk gabeko modua',
                prefNoSpoilersDesc: 'Ezkutatu ikusi gabeko atalen izenburuak eta sinopsiak.',
                prefSound: 'Soinu efektu sotilak',
                prefSoundDesc: 'Soinua atalak markatzean edo denboraldiak osatzean.',
                prefNotifications: 'Aktibatu estreinaldien jakinarazpenak',
                prefNotificationsDesc: 'Jaso oharrak atal edo film berri bat estreinatzean.',
                prefNotifyHour: 'Eguneko jakinarazpen ordua',
                prefNotifyEpisodes: 'Jakinarazi telesailen atal berriak',
                prefNotifyMovies: 'Jakinarazi filmen estreinaldiak',
                btnTestNotification: '🔔 Probako jakinarazpena bidali',
                testNotificationSent: 'Probako jakinarazpena bidali da',
                syncGoogleDrive: 'Google Drive',
                syncStatusConnected: '{email} gisa konektatuta',
                syncStatusLocal: 'Modu lokala (Hodeiko sinkronizaziorik gabe)',
                btnConnectDrive: 'Konektatu Google Drive',
                btnDisconnectDrive: 'Deskonektatu kontua',
                btnSyncNow: 'Sinkronizatu orain',
                syncingNow: 'Driverekin sinkronizatzen...',
                syncSuccess: 'Sinkronizazioa arrakastaz osatu da',
                syncError: 'Errorea Driverekin sinkronizatzean: {msg}',
                btnUniversalImport: 'Inportatzaile unibertsala',
                btnUniversalExport: 'Esportatzaile aurreratua (JSON / CSV)',
                btnClearTmdbCaches: 'Garbitu TMDBren tokiko cachea',
                tmdbCachesCleared: 'TMDB cachea garbituta',
                btnResetAllData: 'Berrezarri aplikazio osoa',
                resetConfirm: 'KONTUZ! SeenIt-eko datu guztiak ezabatuko dira. Ziur zaude jarraitu nahi duzula?',
                resetSuccess: 'Datuak berrezarri dira. Aplikazioa birkargatzen...',
                countryName: {
                    ES: 'Espainia (ES)',
                    MX: 'Mexiko (MX)',
                    AR: 'Argentina (AR)',
                    CO: 'Kolonbia (CO)',
                    CL: 'Txile (CL)',
                    US: 'Estatu Batuak (US)'
                }
            },
            migration: {
                assistantTitle: 'Inportazio Laguntzailea',
                step1: '1. Hautatu jatorria',
                step2: '2. Zutabeen lotura',
                step3: '3. Bikoiztuen arauak',
                step4: '4. Aurrebista eta inportazioa',
                dropFilePrompt: 'Arrastatu zure CSV edo JSON fitxategia hona, edo sakatu hautatzeko',
                fileLoaded: 'Fitxategia kargatuta: {name} ({size})',
                duplicateSkip: 'Ez ikusi lehendik daudenei (Mantendu egungoak)',
                duplicateMerge: 'Batu datuak (Eguneratu fitxategikoekin)',
                duplicateOverwrite: 'Guztiz gainidatzi',
                btnStartImport: 'Hasi inportazioa',
                importProgress: '{total}(e)tik {current} prozesatzen... (%{percent})',
                importSuccess: 'Inportazioa amaitu da! {imported} elementu ondo inportatu dira.',
                downloadErrorReport: 'Deskargatu intzidentzien CSV txostena',
                exportTitle: 'Esportatu liburutegia',
                exportFormatJson: 'SeenIt babeskopia osoa (JSON)',
                exportFormatCsv: 'Kalkulu-orriko zerrenda (CSV)',
                btnExportDownload: 'Deskargatu fitxategia'
            },
            notif: {
                episodeReleaseTitle: 'Atal berria gaur · {title}',
                movieReleaseTitle: 'Estreinaldia gaur · {title}',
                defaultEpisodeBody: 'Atal berria eskuragarri gaur.',
                defaultMovieBody: 'Zure film ikustekea gaur estreinatuko da.',
                summaryTitle: '+{extra} estreinaldi gehiago gaur SeenIt-en',
                summaryBody: 'Ireki SeenIt zure egutegia ikusteko.',
                testTitle: 'SeenIt · Oharrak martxan',
                testBody: 'Zure estreinaldien jakinarazpenek egoki funtzionatzen dute.'
            },
            guide: {
                title: 'SeenIt Erabiltzeko Gida',
                p1: 'SeenIt-ek ikusten duzun guztiaren kontrol zorrotza eramateko aukera ematen dizu, mugikorrean zein mahaigainean modu erosoan.',
                p2: 'Zure datuak zure nabigatzailean bertan gordetzen dira (IndexedDB) eta Google Driven babestu daitezke guztiz modu pribatuan.',
                p3: 'Laster atalak igorpen datak zehatz-mehatz kalkulatzen ditu atal berririk gal ez dezazun.'
            },
            legal: {
                title: 'Legezko Oharra eta Pribatutasuna',
                p1: 'SeenIt irabazi-asmorik gabeko doako web aplikazio progresiboa da. Ez du eduki multimediarik ostatatzen edo banatzen.',
                p2: 'Metadatuak, kartelak eta balorazioak The Movie Database (TMDB) zerbitzuak eskaintzen ditu. Produktu honek TMDB APIa erabiltzen du, baina ez dago TMDBk babestuta edo ziurtatuta.',
                p3: 'Pribatutasuna eta proxy iragankorra: Zure liburutegiko datuak zure gailuan eta Google Drive karpeta pribatuan soilik gordetzen dira; zerbitzaria TMDB proxy iragankor gisa soilik aritzen da, datu-base zentralik eta analitikarik gabe.',
                tmdbShort: 'Produktu honek TMDB APIa erabiltzen du, baina ez dago TMDBk babestuta edo ziurtatuta.'
            }
        },

        ca: {
            common: {
                appName: 'SeenIt',
                appTagline: 'Seguiment de Sèries i Pel·lícules',
                appDesc: 'App gratuïta i privada per al seguiment de sèries i pel·lícules. Catàleg de TMDB mitjançant proxy efímer sense base de dades central ni analítiques.',
                save: 'Desar',
                cancel: 'Cancel·lar',
                confirm: 'Confirmar',
                accept: 'Acceptar',
                delete: 'Eliminar',
                edit: 'Editar',
                close: 'Tancar',
                back: 'Tornar',
                add: 'Afegir',
                added: 'Afegit',
                search: 'Cercar',
                loading: 'Carregant...',
                retry: 'Tornar a provar',
                clear: 'Netejar',
                reload: 'Recarregar',
                copy: 'Copiar',
                copied: 'Copiat!',
                share: 'Compartir',
                all: 'Tots',
                other: 'Altres',
                none: 'Cap',
                actions: 'Accions',
                error: 'Error',
                success: 'Èxit',
                status: 'Estat',
                rating: 'Puntuació',
                unrated: 'Sense valorar',
                viewOnTmdb: 'Veure a TMDB ↗',
                or: 'o'
            },
            nav: {
                series: 'Sèries',
                movies: 'Pel·lícules',
                explore: 'Explorar',
                profile: 'Perfil',
                settings: 'Ajustos',
                pending: 'Pendent',
                upcoming: 'Properament',
                trendingSeries: 'Tendències · Sèries',
                trendingMovies: 'Tendències · Pel·lícules'
            },
            driveGate: {
                title: 'SeenIt',
                subtitle: 'La teva biblioteca personal de sèries i pel·lícules. Sincronitza amb Google Drive o utilitza-la guardant localment al teu dispositiu.',
                connectBtn: 'Connectar amb Google Drive',
                localBtn: 'Continuar sense compte (Mode local)',
                newTab: 'Obrir en pestanya nova ↗',
                hint: 'Les teves dades es guarden sempre al teu dispositiu. Google Drive és opcional per a còpies de seguretat al núvol.',
                proxyNotice: 'App gratuïta sense comptes centrals ni analítiques (proxy efímer).',
                tmdbAttribution: 'Aquest producte utilitza l’API de TMDB, però no està recolzat ni certificat per TMDB.',
                privacyLink: 'Privacitat',
                termsLink: 'Condicions d’ús',
                connecting: 'Connectant amb Google Drive...',
                ready: 'Connexió establerta!',
                errorOrigin: 'Domini no autoritzat a Google Cloud OAuth. Pots utilitzar el mode local o obrir en pestanya nova.'
            },
            sw: {
                newVersion: 'Nova versió disponible',
                reload: 'Recarregar'
            },
            series: {
                tabTitle: 'Sèries',
                emptyWatchingTitle: 'No tens sèries pendents',
                emptyWatchingDesc: 'Explora i afegeix sèries a la teva biblioteca per començar el seguiment d’episodis.',
                emptyUpcomingTitle: 'Sense estrenes programades',
                emptyUpcomingDesc: 'Els propers capítols de les sèries que segueixes apareixeran organitzats cronològicament.',
                badgePending: 'pendents',
                badgeTotal: 'sèries',
                markWatched: 'Vist',
                markSkipped: 'Saltar',
                undoWatched: 'Desmarcar vist',
                allCaughtUp: 'Al dia!',
                nextEpisode: 'Següent: T{season} E{episode}',
                upToDateMessage: 'Estàs al dia de tots els capítols emesos.',
                filterAll: 'Totes',
                filterWatching: 'Seguint',
                filterPaused: 'En pausa',
                filterDropped: 'Abandonades',
                filterCompleted: 'Completades',
                filterPlanToWatch: 'Per veure',
                searchPlaceholder: 'Cercar a les meves sèries...'
            },
            movies: {
                tabTitle: 'Pel·lícules',
                emptyPendingTitle: 'No tens pel·lícules pendents',
                emptyPendingDesc: 'Afegeix pel·lícules a la teva llista de seguiment des de la secció Explorar.',
                emptyUpcomingTitle: 'Sense estrenes properes',
                emptyUpcomingDesc: 'Les pel·lícules en cartellera o properes dates es mostraran aquí.',
                filterAll: 'Totes',
                filterWatchlist: 'Per veure',
                filterWatching: 'Veient',
                filterWatched: 'Vistes',
                filterSearchPlaceholder: 'Cercar per títol...',
                filterPlatformLabel: 'Plataforma',
                filterSortLabel: 'Ordenar per',
                filterYearLabel: 'Any',
                sortRecent: 'Recents',
                sortTitle: 'Títol',
                sortScore: 'Puntuació',
                sortYear: 'Any d’estrena',
                badgePending: 'pendents',
                badgeTotal: 'pel·lícules',
                markAsWatched: 'Marcar com a vista',
                watchDate: 'Data de visualització'
            },
            upcoming: {
                today: 'AVUI',
                tomorrow: 'DEMÀ',
                dow_0: 'DIUMENGE',
                dow_1: 'DILLUNS',
                dow_2: 'DIMARTS',
                dow_3: 'DIMECRES',
                dow_4: 'DIJOUS',
                dow_5: 'DIVENDRES',
                dow_6: 'DISSABTE',
                later: 'MÉS TARD',
                episodesCount: '{n} ep.',
                airTimeTbd: 'Horari per confirmar',
                liveNow: 'Disponible avui',
                daysRemaining: 'en {n} d.',
                daysRemaining_one: 'en 1 dia',
                daysRemaining_other: 'en {n} dies'
            },
            detail: {
                tabInfo: 'Informació',
                tabEpisodes: 'Episodis',
                addToLibrary: '+ Afegir a la biblioteca',
                removeFromLibrary: 'Treure de la biblioteca',
                inLibrary: 'A la teva biblioteca',
                watchTrailer: 'Veure tràiler',
                noTrailer: 'Sense tràiler disponible',
                scoreSection: 'Puntuació',
                critiqueSection: 'Crítica personal',
                critiquePlaceholder: 'Escriu les teves impressions, reflexions o detalls memorables...',
                saveCritique: 'Desar crítica',
                critiqueSaved: 'Crítica desada amb èxit',
                descriptionSection: 'Sinopsi',
                castSection: 'Repartiment principal',
                genresSection: 'Gèneres',
                providersSection: 'On veure-ho',
                noProviders: 'Sense informació de proveïdors de streaming per a aquesta regió.',
                recommendationsSection: 'Títols similars i recomanacions',
                collectionSection: 'Col·lecció / Saga',
                statusOfficial: 'Estat oficial',
                firstAired: 'Primera emissió',
                lastAired: 'Última emissió',
                releaseDate: 'Data d’estrena',
                runtime: 'Durada',
                runtimeMinutes: '{m} min',
                seasonsCount: '{n} temporades',
                seasonsCount_one: '1 temporada',
                seasonsCount_other: '{n} temporades',
                episodesCount: '{n} capítols',
                episodesCount_one: '1 capítol',
                episodesCount_other: '{n} capítols',
                specials: 'Especials',
                seasonNumber: 'Temporada {n}',
                markSeasonWatched: 'Marcar temporada completa',
                unmarkSeasonWatched: 'Desmarcar temporada',
                favorite: 'Preferit',
                unfavorite: 'Treure dels preferits',
                changeStatus: 'Canviar estat',
                episodeRatingsTitle: 'Notes per episodi',
                episodeRatingsSubtitle: '★ {avg} mitjana · {count} ep. valorats · TMDB (sense especials T0)',
                episodeRatingsInsufficient: 'TMDB encara no disposa de prou vots per episodi per mostrar la gràfica d’aquesta sèrie.',
                curveMode: 'Corba',
                heatmapMode: 'Mapa',
                allSeasons: 'Totes',
                selectedEpLabel: 'SELECCIONAT: T{season}E{episode} · {title} · ★ {score} ({votes} vots)',
                openEpAction: 'Obrir episodi ›',
                bestEpisodeLabel: 'Millor episodi:',
                worstEpisodeLabel: 'Episodi més baix:',
                tierMaster: 'Excel·lent (≥ 9.0)',
                tierGreat: 'Molt bo (8.0–8.9)',
                tierGood: 'Bo (7.0–7.9)',
                tierMixed: 'Regular (6.0–6.9)',
                tierBad: 'Fluix (< 6.0)',
                tierNone: 'Sense vots'
            },
            episodes: {
                modalTitle: 'Detall de l’episodi',
                seasonNumber: 'Temporada {s}',
                episodeNumber: 'Episodi {e}',
                airDate: 'Data d’emissió',
                score: 'Nota TMDB',
                votesCount: '({n} vots)',
                overview: 'Sinopsi de l’episodi',
                defaultTitle: 'Episodi {n}',
                hiddenTitle: 'Títol ocult (Mode sense espòilers)',
                markWatched: 'Marcar vist',
                markSkipped: 'Saltar episodi',
                undoWatched: 'Desmarcar vist',
                undoSkipped: 'Treure saltat',
                specials: 'Especials'
            },
            person: {
                modalTitle: 'Fitxa de la persona',
                knownFor: 'Conegut/da per',
                biography: 'Biografia',
                noBiography: 'Sense biografia disponible en aquest idioma.',
                credits: 'Filmografia i aparicions',
                character: 'com a {role}',
                job: '{job}',
                department: 'Departament',
                birthday: 'Data de naixement',
                placeOfBirth: 'Lloc de naixement'
            },
            explore: {
                searchPlaceholder: 'Cercar sèries, pel·lícules o intèrprets...',
                recentSearches: 'Cerques recents',
                clearSearch: 'Netejar cerca',
                noResults: 'No s’han trobat resultats per a «{query}»',
                trendingSeries: 'Tendències en sèries',
                trendingMovies: 'Tendències en pel·lícules',
                addToWatchlist: 'Afegir per veure',
                alreadyInLibrary: 'A la biblioteca'
            },
            profile: {
                tabSeries: 'Sèries',
                tabMovies: 'Pel·lícules',
                tabSelector: 'Selector',
                tabAchievements: 'Fites',
                statsTimeSpent: 'Temps total',
                statsSeriesCount: 'Sèries en seguiment',
                statsEpisodesCount: 'Capítols vistos',
                statsMoviesCount: 'Pel·lícules vistes',
                hoursDays: '{d}d {h}h',
                favoritesTitle: 'Preferits',
                noFavorites: 'Encara no has marcat títols preferits.',
                listsTitle: 'Les meves llistes',
                newListBtn: '+ Nova llista',
                createListPrompt: 'Nom de la nova llista:',
                noLists: 'Crea llistes personalitzades per organitzar maratons o recomanacions.',
                selectorIntro: 'No saps què veure? Utilitza el selector aleatori entre els teus pendents.',
                selectorFilterPlatform: 'Plataforma',
                selectorFilterDuration: 'Durada màxima',
                selectorRollBtn: '🎲 Tria què veure!',
                selectorWinnerTitle: 'Elecció seleccionada!',
                selectorWinnerAction: 'Veure fitxa i començar',
                exportList: 'Exportar llista',
                renameList: 'Reanomenar',
                deleteList: 'Eliminar llista',
                deleteListConfirm: 'Vols eliminar la llista «{name}»? Aquesta acció no es pot desfer.',
                changeCover: 'Canviar portada',
                wrappedBtn: '✨ Veure SeenIt Wrapped',
                wrappedModalTitle: 'SeenIt Wrapped Studio',
                wrappedGenerate: 'Generar imatge per compartir',
                wrappedPeriodAll: 'Històric complet',
                wrappedPeriodYear: 'Aquest any',
                vintageTickets: 'Tiquets Retro Desbloquejats'
            },
            achievements: {
                title: 'Fites i Col·leccionables',
                subtitle: 'Objectius desbloquejats en avançar a la teva biblioteca.',
                progress: '{unlocked} de {total} completats',
                locked: 'Bloquejat',
                unlockedAt: 'Desbloquejat el {date}',
                badgeLegend: 'Rang actual: {rank}'
            },
            settings: {
                title: 'Ajustos',
                tabGeneral: 'General',
                tabGuide: 'Guia',
                tabLegal: 'Avís Legal',
                groupDisplay: 'Visualització i interfície',
                groupNotifications: 'Notificacions PWA',
                groupSync: 'Compte i Sincronització',
                groupBackup: 'Importar / Exportar',
                groupDanger: 'Zona de perill',
                prefLanguage: 'Idioma de l’aplicació',
                prefCountry: 'País per a proveïdors de streaming',
                prefTheme: 'Tema visual',
                prefPosterStyle: 'Acabat de pòsters',
                prefNoSpoilers: 'Mode sense espòilers',
                prefNoSpoilersDesc: 'Oculta títols i sinopsis d’episodis no vistos.',
                prefSound: 'Efectes de so subtils',
                prefSoundDesc: 'So en marcar capítols o completar temporades.',
                prefNotifications: 'Activar notificacions d’estrenes',
                prefNotificationsDesc: 'Rep alertes locals quan s’estreni un capítol o pel·lícula pendent.',
                prefNotifyHour: 'Hora diària de notificació',
                prefNotifyEpisodes: 'Notificar nous capítols de sèries',
                prefNotifyMovies: 'Notificar estrenes de pel·lícules',
                btnTestNotification: '🔔 Enviar notificació de prova',
                testNotificationSent: 'Notificació de prova enviada',
                syncGoogleDrive: 'Google Drive',
                syncStatusConnected: 'Connectat com a {email}',
                syncStatusLocal: 'Mode local (Sense sincronització al núvol)',
                btnConnectDrive: 'Connectar Google Drive',
                btnDisconnectDrive: 'Desconnectar compte',
                btnSyncNow: 'Sincronitzar ara',
                syncingNow: 'Sincronitzant amb Drive...',
                syncSuccess: 'Sincronització completada amb èxit',
                syncError: 'Error en sincronitzar amb Drive: {msg}',
                btnUniversalImport: 'Assistent d’importació universal',
                btnUniversalExport: 'Exportador avançat (JSON / CSV)',
                btnClearTmdbCaches: 'Netejar memòria cau local de TMDB',
                tmdbCachesCleared: 'Memòria cau de TMDB netejada',
                btnResetAllData: 'Restablir tota l’aplicació',
                resetConfirm: 'ATENCIÓ! S’esborraran totes les dades locals de SeenIt. Segur que vols continuar?',
                resetSuccess: 'Dades restablertes. Recarregant l’aplicació...',
                countryName: {
                    ES: 'Espanya (ES)',
                    MX: 'Mèxic (MX)',
                    AR: 'Argentina (AR)',
                    CO: 'Colòmbia (CO)',
                    CL: 'Xile (CL)',
                    US: 'Estats Units (US)'
                }
            },
            migration: {
                assistantTitle: 'Assistent d’Importació',
                step1: '1. Seleccionar origen',
                step2: '2. Assignació de columnes',
                step3: '3. Regles de duplicats',
                step4: '4. Vista prèvia i importació',
                dropFilePrompt: 'Arrossega el teu fitxer CSV o JSON aquí, o fes clic per triar-lo',
                fileLoaded: 'Fitxer carregat: {name} ({size})',
                duplicateSkip: 'Ometre existents (Mantenir biblioteca actual)',
                duplicateMerge: 'Combinar dades (Actualitzar amb les del fitxer)',
                duplicateOverwrite: 'Sobreescriure completament',
                btnStartImport: 'Començar importació',
                importProgress: 'Processant {current} de {total}... ({percent}%)',
                importSuccess: 'Importació finalitzada! {imported} elements importats correctament.',
                downloadErrorReport: 'Descarregar informe d’incidències CSV',
                exportTitle: 'Exportar biblioteca',
                exportFormatJson: 'Còpia de seguretat completa SeenIt (JSON)',
                exportFormatCsv: 'Llistat en full de càlcul (CSV)',
                btnExportDownload: 'Descarregar fitxer'
            },
            notif: {
                episodeReleaseTitle: 'Nou episodi avui · {title}',
                movieReleaseTitle: 'Estrena avui · {title}',
                defaultEpisodeBody: 'Nou episodi disponible avui.',
                defaultMovieBody: 'La teva pel·lícula pendent s’estrena avui.',
                summaryTitle: '+{extra} estrena/es més avui a SeenIt',
                summaryBody: 'Obre SeenIt per consultar el teu calendari de Properament.',
                testTitle: 'SeenIt · Avisos actius',
                testBody: 'Les teves notificacions d’estrenes funcionen correctament.'
            },
            guide: {
                title: 'Guia d’ús de SeenIt',
                p1: 'SeenIt et permet portar un control rigorós de tot el que veus, amb disseny adaptat tant a mòbil com a escriptori.',
                p2: 'Les teves dades es guarden a l’emmagatzematge segur del teu navegador (IndexedDB) i es poden sincronitzar a Google Drive de forma 100 % privada.',
                p3: 'La llista de Properament calcula amb precisió les dates d’emissió perquè mai et perdis cap capítol.'
            },
            legal: {
                title: 'Avís Legal i Privacitat',
                p1: 'SeenIt és una aplicació web progressiva gratuïta i sense ànim de lucre. No allotja ni distribueix cap contingut multimèdia.',
                p2: 'Les metadades, cartells i valoracions són facilitades per The Movie Database (TMDB). Aquest producte utilitza l’API de TMDB, però no està recolzat ni certificat per TMDB.',
                p3: 'Privacitat i proxy efímer: Les dades de la teva biblioteca només existeixen al teu dispositiu i a la teva carpeta privada de Google Drive. El servidor actua només com a proxy efímer de TMDB sense base de dades central ni analítiques.',
                tmdbShort: 'Aquest producte utilitza l’API de TMDB, però no està recolzat ni certificat per TMDB.'
            }
        },

        gl: {
            common: {
                appName: 'SeenIt',
                appTagline: 'Seguimento de Series e Películas',
                appDesc: 'App gratuíta e privada para seguimento de series e películas. Catálogo de TMDB mediante proxy efémero sen base de datos central nin analíticas.',
                save: 'Gardar',
                cancel: 'Cancelar',
                confirm: 'Confirmar',
                accept: 'Aceptar',
                delete: 'Eliminar',
                edit: 'Editar',
                close: 'Pechar',
                back: 'Volver',
                add: 'Engadir',
                added: 'Engadido',
                search: 'Buscar',
                loading: 'Cargando...',
                retry: 'Tentar de novo',
                clear: 'Limpar',
                reload: 'Recargar',
                copy: 'Copiar',
                copied: 'Copiado!',
                share: 'Compartir',
                all: 'Todos',
                other: 'Outros',
                none: 'Ningún',
                actions: 'Accións',
                error: 'Erro',
                success: 'Éxito',
                status: 'Estado',
                rating: 'Puntuación',
                unrated: 'Sen valorar',
                viewOnTmdb: 'Ver en TMDB ↗',
                or: 'ou'
            },
            nav: {
                series: 'Series',
                movies: 'Películas',
                explore: 'Explorar',
                profile: 'Perfil',
                settings: 'Axustes',
                pending: 'Pendente',
                upcoming: 'Proximamente',
                trendingSeries: 'Tendencias · Series',
                trendingMovies: 'Tendencias · Películas'
            },
            driveGate: {
                title: 'SeenIt',
                subtitle: 'A túa biblioteca persoal de series e películas. Sincroniza con Google Drive ou utilízaa gardando localmente no teu dispositivo.',
                connectBtn: 'Conectar con Google Drive',
                localBtn: 'Continuar sen conta (Modo local)',
                newTab: 'Abrir en nova pestana ↗',
                hint: 'Os teus datos gárdanse sempre no teu dispositivo. Google Drive é opcional para copias de seguranza na nube.',
                proxyNotice: 'App gratuíta sen contas centrais nin analíticas (proxy efémero).',
                tmdbAttribution: 'Este produto utiliza a API de TMDB, pero non está apoiado nin certificado por TMDB.',
                privacyLink: 'Privacidade',
                termsLink: 'Termos de uso',
                connecting: 'Conectando con Google Drive...',
                ready: 'Conexión establecida!',
                errorOrigin: 'Dominio non autorizado para OAuth en Google Cloud. Podes usar o modo local ou abrir en nova pestana.'
            },
            sw: {
                newVersion: 'Nova versión dispoñible',
                reload: 'Recargar'
            },
            series: {
                tabTitle: 'Series',
                emptyWatchingTitle: 'Non tes series pendentes',
                emptyWatchingDesc: 'Explora e engade series á túa biblioteca para comezar o seguimento de episodios.',
                emptyUpcomingTitle: 'Sen estreas programadas',
                emptyUpcomingDesc: 'Os vindeiros capítulos das series que segues aparecerán ordenados cronoloxicamente.',
                badgePending: 'pendentes',
                badgeTotal: 'series',
                markWatched: 'Visto',
                markSkipped: 'Saltar',
                undoWatched: 'Desmarcar visto',
                allCaughtUp: 'Ao día!',
                nextEpisode: 'Seguinte: T{season} E{episode}',
                upToDateMessage: 'Estás ao día con todos os capítulos emitidos.',
                filterAll: 'Todas',
                filterWatching: 'Seguindo',
                filterPaused: 'En pausa',
                filterDropped: 'Abandonadas',
                filterCompleted: 'Completadas',
                filterPlanToWatch: 'Por ver',
                searchPlaceholder: 'Buscar nas miñas series...'
            },
            movies: {
                tabTitle: 'Películas',
                emptyPendingTitle: 'Non tes películas pendentes',
                emptyPendingDesc: 'Engade películas á túa lista de seguimento dende a sección Explorar.',
                emptyUpcomingTitle: 'Sen estreas próximas',
                emptyUpcomingDesc: 'As películas na carteleira ou vindeiras datas mostraranse aquí.',
                filterAll: 'Todas',
                filterWatchlist: 'Por ver',
                filterWatching: 'Vendo',
                filterWatched: 'Vistas',
                filterSearchPlaceholder: 'Buscar por título...',
                filterPlatformLabel: 'Plataforma',
                filterSortLabel: 'Ordenar por',
                filterYearLabel: 'Ano',
                sortRecent: 'Recentes',
                sortTitle: 'Título',
                sortScore: 'Puntuación',
                sortYear: 'Ano de estrea',
                badgePending: 'pendentes',
                badgeTotal: 'películas',
                markAsWatched: 'Marcar como vista',
                watchDate: 'Data de visualización'
            },
            upcoming: {
                today: 'HOXE',
                tomorrow: 'MAÑÁ',
                dow_0: 'DOMINGO',
                dow_1: 'LUNS',
                dow_2: 'MARTES',
                dow_3: 'MÉRCORES',
                dow_4: 'XOVES',
                dow_5: 'VENRES',
                dow_6: 'SÁBADO',
                later: 'MÁIS TARDE',
                episodesCount: '{n} ep.',
                airTimeTbd: 'Horario por confirmar',
                liveNow: 'Dispoñible hoxe',
                daysRemaining: 'en {n} d.',
                daysRemaining_one: 'en 1 día',
                daysRemaining_other: 'en {n} días'
            },
            detail: {
                tabInfo: 'Información',
                tabEpisodes: 'Episodios',
                addToLibrary: '+ Engadir á biblioteca',
                removeFromLibrary: 'Quitar da biblioteca',
                inLibrary: 'Na túa biblioteca',
                watchTrailer: 'Ver tráiler',
                noTrailer: 'Sen tráiler dispoñible',
                scoreSection: 'Puntuación',
                critiqueSection: 'Crítica persoal',
                critiquePlaceholder: 'Escribe as túas impresións, reflexións ou detalles memorables...',
                saveCritique: 'Gardar crítica',
                critiqueSaved: 'Crítica gardada con éxito',
                descriptionSection: 'Sinopse',
                castSection: 'Elenco principal',
                genresSection: 'Xéneros',
                providersSection: 'Onde vela',
                noProviders: 'Sen información de provedores de streaming para esta rexión.',
                recommendationsSection: 'Títulos semellantes e recomendacións',
                collectionSection: 'Colección / Saga',
                statusOfficial: 'Estado oficial',
                firstAired: 'Primeira emisión',
                lastAired: 'Última emisión',
                releaseDate: 'Data de estrea',
                runtime: 'Duración',
                runtimeMinutes: '{m} min',
                seasonsCount: '{n} tempadas',
                seasonsCount_one: '1 tempada',
                seasonsCount_other: '{n} tempadas',
                episodesCount: '{n} capítulos',
                episodesCount_one: '1 capítulo',
                episodesCount_other: '{n} capítulos',
                specials: 'Especiais',
                seasonNumber: 'Tempada {n}',
                markSeasonWatched: 'Marcar tempada completa',
                unmarkSeasonWatched: 'Desmarcar tempada',
                favorite: 'Favorito',
                unfavorite: 'Quitar dos favoritos',
                changeStatus: 'Cambiar estado',
                episodeRatingsTitle: 'Notas por episodio',
                episodeRatingsSubtitle: '★ {avg} media · {count} ep. valorados · TMDB (sen especiais T0)',
                episodeRatingsInsufficient: 'TMDB aínda non dispón de votos suficientes por episodio para mostrar a gráfica desta serie.',
                curveMode: 'Curva',
                heatmapMode: 'Mapa',
                allSeasons: 'Todas',
                selectedEpLabel: 'SELECCIONADO: T{season}E{episode} · {title} · ★ {score} ({votes} votos)',
                openEpAction: 'Abrir episodio ›',
                bestEpisodeLabel: 'Mellor episodio:',
                worstEpisodeLabel: 'Episodio máis baixo:',
                tierMaster: 'Excelente (≥ 9.0)',
                tierGreat: 'Moi bo (8.0–8.9)',
                tierGood: 'Bo (7.0–7.9)',
                tierMixed: 'Regular (6.0–6.9)',
                tierBad: 'Frouxo (< 6.0)',
                tierNone: 'Sen votos'
            },
            episodes: {
                modalTitle: 'Detalle do episodio',
                seasonNumber: 'Tempada {s}',
                episodeNumber: 'Episodio {e}',
                airDate: 'Data de emisión',
                score: 'Nota TMDB',
                votesCount: '({n} votos)',
                overview: 'Sinopse do episodio',
                defaultTitle: 'Episodio {n}',
                hiddenTitle: 'Título oculto (Modo sen spoilers)',
                markWatched: 'Marcar visto',
                markSkipped: 'Saltar episodio',
                undoWatched: 'Desmarcar visto',
                undoSkipped: 'Quitar saltado',
                specials: 'Especiais'
            },
            person: {
                modalTitle: 'Ficha da persoa',
                knownFor: 'Coñecido/a por',
                biography: 'Biografía',
                noBiography: 'Sen biografía dispoñible neste idioma.',
                credits: 'Filmografía e aparicións',
                character: 'como {role}',
                job: '{job}',
                department: 'Departamento',
                birthday: 'Data de nacemento',
                placeOfBirth: 'Lugar de nacemento'
            },
            explore: {
                searchPlaceholder: 'Buscar series, películas ou intérpretes...',
                recentSearches: 'Buscas recentes',
                clearSearch: 'Limpar busca',
                noResults: 'Non se atoparon resultados para «{query}»',
                trendingSeries: 'Tendencias en series',
                trendingMovies: 'Tendencias en películas',
                addToWatchlist: 'Engadir por ver',
                alreadyInLibrary: 'Na biblioteca'
            },
            profile: {
                tabSeries: 'Series',
                tabMovies: 'Películas',
                tabSelector: 'Selector',
                tabAchievements: 'Logros',
                statsTimeSpent: 'Tempo total',
                statsSeriesCount: 'Series seguidas',
                statsEpisodesCount: 'Capítulos vistos',
                statsMoviesCount: 'Películas vistas',
                hoursDays: '{d}d {h}h',
                favoritesTitle: 'Favoritos',
                noFavorites: 'Aínda non marcaches series ou películas favoritas.',
                listsTitle: 'As miñas listas',
                newListBtn: '+ Nova lista',
                createListPrompt: 'Nome da nova lista:',
                noLists: 'Crea listas personalizadas para organizar maratóns ou recomendacións.',
                selectorIntro: 'Dubidas sobre que ver? Emprega o selector aleatorio entre os teus pendentes.',
                selectorFilterPlatform: 'Plataforma',
                selectorFilterDuration: 'Duración máxima',
                selectorRollBtn: '🎲 Elixir que ver!',
                selectorWinnerTitle: 'Elección seleccionada!',
                selectorWinnerAction: 'Ver ficha e comezar',
                exportList: 'Exportar lista',
                renameList: 'Renomear',
                deleteList: 'Eliminar lista',
                deleteListConfirm: 'Queres eliminar a lista «{name}»? Esta acción non se pode desfacer.',
                changeCover: 'Cambiar portada',
                wrappedBtn: '✨ Ver SeenIt Wrapped',
                wrappedModalTitle: 'SeenIt Wrapped Studio',
                wrappedGenerate: 'Xerar imaxe para compartir',
                wrappedPeriodAll: 'Histórico completo',
                wrappedPeriodYear: 'Este ano',
                vintageTickets: 'Billetes Retro Desbloqueados'
            },
            achievements: {
                title: 'Logros e Coleccionables',
                subtitle: 'Fitos desbloqueados ao avanzar na túa biblioteca.',
                progress: '{unlocked} de {total} completados',
                locked: 'Bloqueado',
                unlockedAt: 'Desbloqueado o {date}',
                badgeLegend: 'Rango actual: {rank}'
            },
            settings: {
                title: 'Axustes',
                tabGeneral: 'Xeral',
                tabGuide: 'Guía',
                tabLegal: 'Aviso Legal',
                groupDisplay: 'Visualización e interface',
                groupNotifications: 'Notificacións PWA',
                groupSync: 'Conta e Sincronización',
                groupBackup: 'Importar / Exportar',
                groupDanger: 'Zona de perigo',
                prefLanguage: 'Idioma da aplicación',
                prefCountry: 'País para plataformas (Provedores)',
                prefTheme: 'Tema visual',
                prefPosterStyle: 'Acabado en carteis',
                prefNoSpoilers: 'Modo sen spoilers',
                prefNoSpoilersDesc: 'Oculta títulos e sinopses de episodios non vistos.',
                prefSound: 'Efectos de son sutís',
                prefSoundDesc: 'Son ao marcar episodios ou completar tempadas.',
                prefNotifications: 'Activar notificacións de estreas',
                prefNotificationsDesc: 'Recibe alertas locais cando se estree un capítulo ou película pendente.',
                prefNotifyHour: 'Hora diaria de notificación',
                prefNotifyEpisodes: 'Notificar novos episodios de series',
                prefNotifyMovies: 'Notificar estreas de películas',
                btnTestNotification: '🔔 Enviar notificación de proba',
                testNotificationSent: 'Notificación de proba enviada',
                syncGoogleDrive: 'Google Drive',
                syncStatusConnected: 'Conectado como {email}',
                syncStatusLocal: 'Modo local (Sen sincronización na nube)',
                btnConnectDrive: 'Conectar Google Drive',
                btnDisconnectDrive: 'Desconectar conta',
                btnSyncNow: 'Sincronizar agora',
                syncingNow: 'Sincronizando con Drive...',
                syncSuccess: 'Sincronización completada con éxito',
                syncError: 'Erro ao sincronizar con Drive: {msg}',
                btnUniversalImport: 'Asistente de importación universal',
                btnUniversalExport: 'Exportador avanzado (JSON / CSV)',
                btnClearTmdbCaches: 'Limpar memoria caché local de TMDB',
                tmdbCachesCleared: 'Caché de TMDB purgada con éxito',
                btnResetAllData: 'Restablecer toda a aplicación',
                resetConfirm: 'ATENCIÓN! Borraranse todos os datos locais de SeenIt. Seguro/a de que queres continuar?',
                resetSuccess: 'Datos reiniciados. Recargando a aplicación...',
                countryName: {
                    ES: 'España (ES)',
                    MX: 'México (MX)',
                    AR: 'Arxentina (AR)',
                    CO: 'Colombia (CO)',
                    CL: 'Chile (CL)',
                    US: 'Estados Unidos (US)'
                }
            },
            migration: {
                assistantTitle: 'Asistente de Importación',
                step1: '1. Seleccionar orixe',
                step2: '2. Mapeo de columnas',
                step3: '3. Regras de duplicados',
                step4: '4. Vista previa e importación',
                dropFilePrompt: 'Arrastra o teu arquivo CSV ou JSON aquí, ou pulsa para escoller',
                fileLoaded: 'Arquivo cargado: {name} ({size})',
                duplicateSkip: 'Omitir existentes (Manter biblioteca actual)',
                duplicateMerge: 'Combinar datos (Actualizar cos do arquivo)',
                duplicateOverwrite: 'Sobrescribir completamente',
                btnStartImport: 'Comezar importación',
                importProgress: 'Procesando {current} de {total}... ({percent}%)',
                importSuccess: 'Importación finalizada! {imported} elementos importados con éxito.',
                downloadErrorReport: 'Descargar informe de incidencias CSV',
                exportTitle: 'Exportar biblioteca',
                exportFormatJson: 'Copia de seguranza completa SeenIt (JSON)',
                exportFormatCsv: 'Listaxe en folla de cálculo (CSV)',
                btnExportDownload: 'Descargar arquivo'
            },
            notif: {
                episodeReleaseTitle: 'Novo episodio hoxe · {title}',
                movieReleaseTitle: 'Estrea hoxe · {title}',
                defaultEpisodeBody: 'Novo episodio dispoñible hoxe.',
                defaultMovieBody: 'A túa película pendente estréase hoxe.',
                summaryTitle: '+{extra} estrea(s) máis hoxe en SeenIt',
                summaryBody: 'Abre SeenIt para consultar o teu calendario de Proximamente.',
                testTitle: 'SeenIt · Avisos activos',
                testBody: 'As túas notificacións de estreas funcionan correctamente.'
            },
            guide: {
                title: 'Guía de uso de SeenIt',
                p1: 'SeenIt permíteche levar un control rigoroso de todo o que ves, con deseño óptimo para móbil e escritorio.',
                p2: 'Os teus datos gárdanse no almacenamento seguro do teu propio navegador (IndexedDB) e pódense sincronizar en Google Drive de xeito 100 % privado.',
                p3: 'A lista de Proximamente calcula con exactitude as datas de emisión para non perder ningún capítulo.'
            },
            legal: {
                title: 'Aviso Legal e Privacidade',
                p1: 'SeenIt é unha aplicación web progresiva gratuíta e sen ánimo de lucro. Non aloxa nin distribúe contidos multimedia.',
                p2: 'Os metadatos, carteis e valoracións son facilitados por The Movie Database (TMDB). Este produto utiliza a API de TMDB, pero non está apoiado nin certificado por TMDB.',
                p3: 'Privacidade e proxy efémero: Os datos da túa biblioteca só existen no teu dispositivo e no teu cartafol privado de Google Drive. O servidor actúa unicamente como proxy efémero de TMDB sen base de datos central nin analíticas.',
                tmdbShort: 'Este produto utiliza a API de TMDB, pero non está apoiado nin certificado por TMDB.'
            }
        },

        en: {
            common: {
                appName: 'SeenIt',
                appTagline: 'TV Shows & Movies Tracker',
                appDesc: 'Free, privacy-first TV shows and movies tracker stored on your device or Google Drive. Uses TMDB via an ephemeral proxy with no central database or analytics.',
                save: 'Save',
                cancel: 'Cancel',
                confirm: 'Confirm',
                accept: 'Accept',
                delete: 'Delete',
                edit: 'Edit',
                close: 'Close',
                back: 'Back',
                add: 'Add',
                added: 'Added',
                search: 'Search',
                loading: 'Loading...',
                retry: 'Retry',
                clear: 'Clear',
                reload: 'Reload',
                copy: 'Copy',
                copied: 'Copied!',
                share: 'Share',
                all: 'All',
                other: 'Other',
                none: 'None',
                actions: 'Actions',
                error: 'Error',
                success: 'Success',
                status: 'Status',
                rating: 'Rating',
                unrated: 'Unrated',
                viewOnTmdb: 'View on TMDB ↗',
                or: 'or'
            },
            nav: {
                series: 'TV Shows',
                movies: 'Movies',
                explore: 'Explore',
                profile: 'Profile',
                settings: 'Settings',
                pending: 'Watchlist',
                upcoming: 'Upcoming',
                trendingSeries: 'Trending · Shows',
                trendingMovies: 'Trending · Movies'
            },
            driveGate: {
                title: 'SeenIt',
                subtitle: 'Your personal library for TV shows and movies. Sync with Google Drive or keep everything stored locally on your device.',
                connectBtn: 'Connect with Google Drive',
                localBtn: 'Continue without account (Local mode)',
                newTab: 'Open in new tab ↗',
                hint: 'Your data is always stored on your device. Google Drive is optional for cloud backups.',
                proxyNotice: 'Free app with no central accounts or analytics (ephemeral proxy).',
                tmdbAttribution: 'This product uses the TMDB API but is not endorsed or certified by TMDB.',
                privacyLink: 'Privacy',
                termsLink: 'Terms of use',
                connecting: 'Connecting to Google Drive...',
                ready: 'Connection established!',
                errorOrigin: 'Unauthorized origin for Google Cloud OAuth. You can use local mode or open in a new tab.'
            },
            sw: {
                newVersion: 'New version available',
                reload: 'Reload'
            },
            series: {
                tabTitle: 'TV Shows',
                emptyWatchingTitle: 'No pending TV shows',
                emptyWatchingDesc: 'Explore and add shows to your library to start tracking episodes.',
                emptyUpcomingTitle: 'No upcoming releases scheduled',
                emptyUpcomingDesc: 'Upcoming air dates for shows you follow will appear here in chronological order.',
                badgePending: 'pending',
                badgeTotal: 'shows',
                markWatched: 'Watched',
                markSkipped: 'Skip',
                undoWatched: 'Mark unvisited',
                allCaughtUp: 'All caught up!',
                nextEpisode: 'Next: S{season} E{episode}',
                upToDateMessage: 'You are up to date with all aired episodes.',
                filterAll: 'All',
                filterWatching: 'Watching',
                filterPaused: 'Paused',
                filterDropped: 'Dropped',
                filterCompleted: 'Completed',
                filterPlanToWatch: 'Plan to watch',
                searchPlaceholder: 'Search in my shows...'
            },
            movies: {
                tabTitle: 'Movies',
                emptyPendingTitle: 'No pending movies',
                emptyPendingDesc: 'Add movies to your watchlist from the Explore section.',
                emptyUpcomingTitle: 'No upcoming movies',
                emptyUpcomingDesc: 'Theatrical releases and upcoming digital premieres will appear here.',
                filterAll: 'All',
                filterWatchlist: 'Watchlist',
                filterWatching: 'Watching',
                filterWatched: 'Watched',
                filterSearchPlaceholder: 'Search by title...',
                filterPlatformLabel: 'Platform',
                filterSortLabel: 'Sort by',
                filterYearLabel: 'Year',
                sortRecent: 'Recent',
                sortTitle: 'Title',
                sortScore: 'Score',
                sortYear: 'Release year',
                badgePending: 'pending',
                badgeTotal: 'movies',
                markAsWatched: 'Mark as watched',
                watchDate: 'Watch date'
            },
            upcoming: {
                today: 'TODAY',
                tomorrow: 'TOMORROW',
                dow_0: 'SUNDAY',
                dow_1: 'MONDAY',
                dow_2: 'TUESDAY',
                dow_3: 'WEDNESDAY',
                dow_4: 'THURSDAY',
                dow_5: 'FRIDAY',
                dow_6: 'SATURDAY',
                later: 'LATER',
                episodesCount: '{n} ep.',
                airTimeTbd: 'Air time TBA',
                liveNow: 'Available today',
                daysRemaining: 'in {n} d.',
                daysRemaining_one: 'in 1 day',
                daysRemaining_other: 'in {n} days'
            },
            detail: {
                tabInfo: 'Information',
                tabEpisodes: 'Episodes',
                addToLibrary: '+ Add to library',
                removeFromLibrary: 'Remove from library',
                inLibrary: 'In your library',
                watchTrailer: 'Watch trailer',
                noTrailer: 'No trailer available',
                scoreSection: 'Rating',
                critiqueSection: 'Personal Review',
                critiquePlaceholder: 'Write your thoughts, reflections or memorable moments...',
                saveCritique: 'Save review',
                critiqueSaved: 'Review saved successfully',
                descriptionSection: 'Overview',
                castSection: 'Top Cast',
                genresSection: 'Genres',
                providersSection: 'Where to watch',
                noProviders: 'No streaming providers found for this region.',
                recommendationsSection: 'Similar titles & recommendations',
                collectionSection: 'Collection / Franchise',
                statusOfficial: 'Official status',
                firstAired: 'First aired',
                lastAired: 'Last aired',
                releaseDate: 'Release date',
                runtime: 'Runtime',
                runtimeMinutes: '{m} min',
                seasonsCount: '{n} seasons',
                seasonsCount_one: '1 season',
                seasonsCount_other: '{n} seasons',
                episodesCount: '{n} episodes',
                episodesCount_one: '1 episode',
                episodesCount_other: '{n} episodes',
                specials: 'Specials',
                seasonNumber: 'Season {n}',
                markSeasonWatched: 'Mark full season watched',
                unmarkSeasonWatched: 'Unmark season',
                favorite: 'Favorite',
                unfavorite: 'Remove favorite',
                changeStatus: 'Change status',
                episodeRatingsTitle: 'Episode Ratings',
                episodeRatingsSubtitle: '★ {avg} average · {count} rated ep. · TMDB (excl. specials S0)',
                episodeRatingsInsufficient: 'TMDB does not have enough episode ratings yet to display the chart for this show.',
                curveMode: 'Curve',
                heatmapMode: 'Heatmap',
                allSeasons: 'All',
                selectedEpLabel: 'SELECTED: S{season}E{episode} · {title} · ★ {score} ({votes} votes)',
                openEpAction: 'Open episode ›',
                bestEpisodeLabel: 'Highest rated:',
                worstEpisodeLabel: 'Lowest rated:',
                tierMaster: 'Masterpiece (≥ 9.0)',
                tierGreat: 'Great (8.0–8.9)',
                tierGood: 'Good (7.0–7.9)',
                tierMixed: 'Mixed (6.0–6.9)',
                tierBad: 'Poor (< 6.0)',
                tierNone: 'Unrated'
            },
            episodes: {
                modalTitle: 'Episode details',
                seasonNumber: 'Season {s}',
                episodeNumber: 'Episode {e}',
                airDate: 'Air date',
                score: 'TMDB score',
                votesCount: '({n} votes)',
                overview: 'Episode overview',
                defaultTitle: 'Episode {n}',
                hiddenTitle: 'Hidden title (No-spoilers mode)',
                markWatched: 'Mark watched',
                markSkipped: 'Skip episode',
                undoWatched: 'Mark unvisited',
                undoSkipped: 'Unskip',
                specials: 'Specials'
            },
            person: {
                modalTitle: 'Person details',
                knownFor: 'Known for',
                biography: 'Biography',
                noBiography: 'No biography available in this language.',
                credits: 'Filmography & appearances',
                character: 'as {role}',
                job: '{job}',
                department: 'Department',
                birthday: 'Birthday',
                placeOfBirth: 'Place of birth'
            },
            explore: {
                searchPlaceholder: 'Search shows, movies or cast...',
                recentSearches: 'Recent searches',
                clearSearch: 'Clear search',
                noResults: 'No results found for “{query}”',
                trendingSeries: 'Trending in Shows',
                trendingMovies: 'Trending in Movies',
                addToWatchlist: 'Add to watchlist',
                alreadyInLibrary: 'In library'
            },
            profile: {
                tabSeries: 'Shows',
                tabMovies: 'Movies',
                tabSelector: 'Selector',
                tabAchievements: 'Badges',
                statsTimeSpent: 'Total time',
                statsSeriesCount: 'Followed shows',
                statsEpisodesCount: 'Watched episodes',
                statsMoviesCount: 'Watched movies',
                hoursDays: '{d}d {h}h',
                favoritesTitle: 'Favorites',
                noFavorites: 'You have not added any favorites yet.',
                listsTitle: 'My lists',
                newListBtn: '+ New list',
                createListPrompt: 'New list name:',
                noLists: 'Create custom lists to organize watch parties or marathons.',
                selectorIntro: 'Undecided on what to watch next? Spin the random selector among your pending items.',
                selectorFilterPlatform: 'Platform',
                selectorFilterDuration: 'Max duration',
                selectorRollBtn: '🎲 Pick what to watch!',
                selectorWinnerTitle: 'Selection chosen!',
                selectorWinnerAction: 'View details & start',
                exportList: 'Export list',
                renameList: 'Rename',
                deleteList: 'Delete list',
                deleteListConfirm: 'Delete the list “{name}”? This action cannot be undone.',
                changeCover: 'Change cover',
                wrappedBtn: '✨ Open SeenIt Wrapped',
                wrappedModalTitle: 'SeenIt Wrapped Studio',
                wrappedGenerate: 'Generate shareable image',
                wrappedPeriodAll: 'All time',
                wrappedPeriodYear: 'This year',
                vintageTickets: 'Unlocked Retro Tickets'
            },
            achievements: {
                title: 'Achievements & Badges',
                subtitle: 'Milestones unlocked as your library grows.',
                progress: '{unlocked} of {total} completed',
                locked: 'Locked',
                unlockedAt: 'Unlocked on {date}',
                badgeLegend: 'Current rank: {rank}'
            },
            settings: {
                title: 'Settings',
                tabGeneral: 'General',
                tabGuide: 'Guide',
                tabLegal: 'Legal Notice',
                groupDisplay: 'Display & Interface',
                groupNotifications: 'PWA Notifications',
                groupSync: 'Account & Synchronization',
                groupBackup: 'Import & Export',
                groupDanger: 'Danger Zone',
                prefLanguage: 'Application language',
                prefCountry: 'Watch providers region',
                prefTheme: 'Visual theme',
                prefPosterStyle: 'Poster finish',
                prefNoSpoilers: 'No-spoilers mode',
                prefNoSpoilersDesc: 'Hides episode titles and synopses for unwatched episodes.',
                prefSound: 'Subtle sound effects',
                prefSoundDesc: 'Plays sound when marking episodes or completing seasons.',
                prefNotifications: 'Enable release notifications',
                prefNotificationsDesc: 'Receive local alerts when new episodes or pending movies premiere.',
                prefNotifyHour: 'Daily notification hour',
                prefNotifyEpisodes: 'Notify new show episodes',
                prefNotifyMovies: 'Notify movie premieres',
                btnTestNotification: '🔔 Send test notification',
                testNotificationSent: 'Test notification sent',
                syncGoogleDrive: 'Google Drive',
                syncStatusConnected: 'Connected as {email}',
                syncStatusLocal: 'Local mode (No cloud sync)',
                btnConnectDrive: 'Connect Google Drive',
                btnDisconnectDrive: 'Disconnect account',
                btnSyncNow: 'Sync now',
                syncingNow: 'Syncing with Drive...',
                syncSuccess: 'Sync completed successfully',
                syncError: 'Drive sync error: {msg}',
                btnUniversalImport: 'Universal import assistant',
                btnUniversalExport: 'Advanced exporter (JSON / CSV)',
                btnClearTmdbCaches: 'Purge TMDB local cache',
                tmdbCachesCleared: 'TMDB cache purged successfully',
                btnResetAllData: 'Reset all application data',
                resetConfirm: 'WARNING! All local SeenIt data will be erased permanently. Are you sure you want to proceed?',
                resetSuccess: 'Data reset. Reloading application...',
                countryName: {
                    ES: 'Spain (ES)',
                    MX: 'Mexico (MX)',
                    AR: 'Argentina (AR)',
                    CO: 'Colombia (CO)',
                    CL: 'Chile (CL)',
                    US: 'United States (US)'
                }
            },
            migration: {
                assistantTitle: 'Import Assistant',
                step1: '1. Select source',
                step2: '2. Column mapping',
                step3: '3. Duplicate handling',
                step4: '4. Preview & import',
                dropFilePrompt: 'Drag & drop your CSV or JSON file here, or click to browse',
                fileLoaded: 'File loaded: {name} ({size})',
                duplicateSkip: 'Skip existing (Keep current library)',
                duplicateMerge: 'Merge data (Update with file records)',
                duplicateOverwrite: 'Overwrite completely',
                btnStartImport: 'Start import',
                importProgress: 'Processing {current} of {total}... ({percent}%)',
                importSuccess: 'Import finished! {imported} items imported successfully.',
                downloadErrorReport: 'Download CSV error report',
                exportTitle: 'Export library',
                exportFormatJson: 'Full SeenIt backup (JSON)',
                exportFormatCsv: 'Spreadsheet list (CSV)',
                btnExportDownload: 'Download file'
            },
            notif: {
                episodeReleaseTitle: 'New episode today · {title}',
                movieReleaseTitle: 'Premiere today · {title}',
                defaultEpisodeBody: 'New episode available today.',
                defaultMovieBody: 'Your pending movie premieres today.',
                summaryTitle: '+{extra} more premiere(s) today in SeenIt',
                summaryBody: 'Open SeenIt to check your Upcoming schedule.',
                testTitle: 'SeenIt · Notifications active',
                testBody: 'Your release notification reminders are working properly.'
            },
            guide: {
                title: 'SeenIt User Guide',
                p1: 'SeenIt allows you to keep an exact, distraction-free track of everything you watch on both mobile and desktop.',
                p2: 'Your data is securely stored inside your browser (IndexedDB) and can be backed up to your private Google Drive folder with 100% privacy.',
                p3: 'The Upcoming calendar calculates precise air dates so you never miss an episode.'
            },
            legal: {
                title: 'Legal Notice & Privacy',
                p1: 'SeenIt is a free, non-commercial progressive web application. It does not host, store, or stream any multimedia content.',
                p2: 'Metadata, posters, and ratings are provided by The Movie Database (TMDB). This product uses the TMDB API but is not endorsed or certified by TMDB.',
                p3: 'Privacy & ephemeral proxy: Your library data exists only on your device and inside your private Google Drive folder. The server acts strictly as an ephemeral TMDB proxy with no central database or analytics.',
                tmdbShort: 'This product uses the TMDB API but is not endorsed or certified by TMDB.'
            }
        }
    };

    function normalizeLanguageCode(raw) {
        if (!raw || typeof raw !== 'string') return 'es';
        var clean = raw.trim().toLowerCase();
        if (clean.length > 2) {
            clean = clean.split(/[-_]/)[0];
        }
        return LANGUAGE_CONFIG[clean] ? clean : 'es';
    }

    function getAppLanguage() {
        try {
            if (global.AppState && global.AppState.preferences && global.AppState.preferences.language) {
                return normalizeLanguageCode(global.AppState.preferences.language);
            }
        } catch (_) {}
        try {
            var stored = localStorage.getItem(STORAGE_LANG_KEY);
            if (stored) return normalizeLanguageCode(stored);
        } catch (_) {}
        return 'es';
    }

    function getLanguageConfig(lang) {
        var code = normalizeLanguageCode(lang || getAppLanguage());
        return LANGUAGE_CONFIG[code] || LANGUAGE_CONFIG.es;
    }

    function getNestedValue(dict, path) {
        if (!dict || !path) return undefined;
        var parts = path.split('.');
        var cur = dict;
        for (var i = 0; i < parts.length; i++) {
            if (cur && Object.prototype.hasOwnProperty.call(cur, parts[i])) {
                cur = cur[parts[i]];
            } else {
                return undefined;
            }
        }
        return cur;
    }

    var pluralRulesCache = {};
    function getPluralCategory(locale, count) {
        if (!pluralRulesCache[locale]) {
            try {
                pluralRulesCache[locale] = new Intl.PluralRules(locale);
            } catch (_) {
                pluralRulesCache[locale] = null;
            }
        }
        if (pluralRulesCache[locale]) {
            return pluralRulesCache[locale].select(Number(count) || 0);
        }
        return Number(count) === 1 ? 'one' : 'other';
    }

    function t(key, params, count) {
        if (!key || typeof key !== 'string') return '';
        var activeLang = getAppLanguage();
        var cfg = getLanguageConfig(activeLang);

        var rawStr;

        // Si se proporciona un count, buscar sufijo de plural (_one / _other)
        if (count !== undefined && count !== null) {
            var cat = getPluralCategory(cfg.intlLocale, count);
            var pluralKey = key + '_' + cat;
            rawStr = getNestedValue(I18N_DICT[activeLang], pluralKey) ||
                     getNestedValue(I18N_DICT.es, pluralKey) ||
                     getNestedValue(I18N_DICT.en, pluralKey);
        }

        if (!rawStr) {
            rawStr = getNestedValue(I18N_DICT[activeLang], key) ||
                     getNestedValue(I18N_DICT.es, key) ||
                     getNestedValue(I18N_DICT.en, key);
        }

        if (rawStr === undefined || rawStr === null) {
            return key;
        }

        var str = String(rawStr);
        if (params && typeof params === 'object') {
            for (var p in params) {
                if (Object.prototype.hasOwnProperty.call(params, p)) {
                    str = str.split('{' + p + '}').join(params[p] !== undefined && params[p] !== null ? params[p] : '');
                }
            }
        }
        return str;
    }

    function formatLocaleDate(dateInput, options) {
        if (!dateInput) return '';
        var d;
        if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput)) {
            d = new Date(dateInput + 'T00:00:00');
        } else {
            d = new Date(dateInput);
        }
        if (isNaN(d.getTime())) return String(dateInput);

        var cfg = getLanguageConfig();
        try {
            return new Intl.DateTimeFormat(cfg.intlLocale, options || {
                year: 'numeric',
                month: 'short',
                day: 'numeric'
            }).format(d);
        } catch (_) {
            return d.toLocaleDateString();
        }
    }

    function formatLocaleTime(dateInput, options) {
        if (!dateInput) return '';
        var d = new Date(dateInput);
        if (isNaN(d.getTime())) return '';
        var cfg = getLanguageConfig();
        try {
            return new Intl.DateTimeFormat(cfg.intlLocale, options || {
                hour: '2-digit',
                minute: '2-digit'
            }).format(d);
        } catch (_) {
            return d.toLocaleTimeString();
        }
    }

    function formatLocaleNumber(num, options) {
        var n = Number(num);
        if (!Number.isFinite(n)) return '0';
        var cfg = getLanguageConfig();
        try {
            return new Intl.NumberFormat(cfg.intlLocale, options).format(n);
        } catch (_) {
            return String(n);
        }
    }

    function applyStaticI18n(root) {
        var target = root || document;
        var lang = getAppLanguage();
        var cfg = getLanguageConfig(lang);

        if (document.documentElement) {
            document.documentElement.lang = cfg.htmlLang || 'es';
        }

        var textNodes = target.querySelectorAll('[data-i18n]');
        for (var i = 0; i < textNodes.length; i++) {
            var el = textNodes[i];
            var k = el.getAttribute('data-i18n');
            if (k) {
                el.textContent = t(k);
            }
        }

        var htmlNodes = target.querySelectorAll('[data-i18n-html]');
        for (var h = 0; h < htmlNodes.length; h++) {
            var hel = htmlNodes[h];
            var hk = hel.getAttribute('data-i18n-html');
            if (hk) {
                hel.innerHTML = t(hk);
            }
        }

        var phNodes = target.querySelectorAll('[data-i18n-placeholder]');
        for (var p = 0; p < phNodes.length; p++) {
            var pel = phNodes[p];
            var pk = pel.getAttribute('data-i18n-placeholder');
            if (pk) {
                pel.setAttribute('placeholder', t(pk));
            }
        }

        var ariaNodes = target.querySelectorAll('[data-i18n-aria-label]');
        for (var a = 0; a < ariaNodes.length; a++) {
            var ael = ariaNodes[a];
            var ak = ael.getAttribute('data-i18n-aria-label');
            if (ak) {
                ael.setAttribute('aria-label', t(ak));
            }
        }

        var titleNodes = target.querySelectorAll('[data-i18n-title]');
        for (var tt = 0; tt < titleNodes.length; tt++) {
            var tel = titleNodes[tt];
            var tk = tel.getAttribute('data-i18n-title');
            if (tk) {
                tel.setAttribute('title', t(tk));
            }
        }

        // Meta tags & window title
        document.title = t('common.appName') + ' - ' + t('common.appTagline');
        var metaDesc = document.querySelector('meta[name="description"]');
        if (metaDesc) metaDesc.setAttribute('content', t('common.appDesc'));
        var ogTitle = document.querySelector('meta[property="og:title"]');
        if (ogTitle) ogTitle.setAttribute('content', t('common.appName') + ' - ' + t('common.appTagline'));
        var ogDesc = document.querySelector('meta[property="og:description"]');
        if (ogDesc) ogDesc.setAttribute('content', t('common.appDesc'));
    }

    var SeenItI18n = {
        STORAGE_LANG_KEY: STORAGE_LANG_KEY,
        LANGUAGE_CONFIG: LANGUAGE_CONFIG,
        I18N_DICT: I18N_DICT,
        normalizeLanguageCode: normalizeLanguageCode,
        getAppLanguage: getAppLanguage,
        getLanguageConfig: getLanguageConfig,
        t: t,
        formatLocaleDate: formatLocaleDate,
        formatLocaleTime: formatLocaleTime,
        formatLocaleNumber: formatLocaleNumber,
        applyStaticI18n: applyStaticI18n
    };

    global.SeenItI18n = SeenItI18n;
    global.t = t;
    global.getAppLanguage = getAppLanguage;
    global.getLanguageConfig = getLanguageConfig;
    global.formatLocaleDate = formatLocaleDate;
    global.formatLocaleTime = formatLocaleTime;
    global.formatLocaleNumber = formatLocaleNumber;
    global.applyStaticI18n = applyStaticI18n;

})(typeof window !== 'undefined' ? window : global);
