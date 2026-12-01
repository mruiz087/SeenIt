# SeenIt

PWA para seguimiento de **series y películas** con catálogo vía [TMDB](https://www.themoviedb.org/) (a través de proxy propio en Node/Express) y biblioteca personal guardada en tu dispositivo (`IndexedDB` + `localStorage`) con sincronización opcional en el **Google Drive** de cada usuario.

Cada persona elige entre usar **modo local sin cuenta** o iniciar sesión con **su** cuenta de Google para respaldar en **su** Drive (`tv_showtime_data.json` mediante scope restringido `drive.file`). El servidor no mantiene base de datos central de usuarios.

- **Manual técnico completo:** [`docs/README.md`](docs/README.md) — arquitectura, modelo de datos, sync, TMDB, UI, PWA y guía de mantenimiento (puntos 01–17).
- **Análisis de viabilidad y lanzamiento:** [`docs/ANALISIS_VIABILIDAD_Y_COMERCIALIZACION.md`](docs/ANALISIS_VIABILIDAD_Y_COMERCIALIZACION.md).
- **Hoja de ruta por fases (100% Gratuita · Web + Google Play Store):** [`docs/SIGUIENTES_PASOS_POR_FASES.md`](docs/SIGUIENTES_PASOS_POR_FASES.md).

---

## Características principales

### Series
- **Lista pendiente** — próximo episodio por ver de series en estado *Viendo*:
  - **Ver a continuación** (actividad reciente o reactivación automática `continueBoostAt` si una serie completada gana temporada nueva en TMDB).
  - **Sin ver por un tiempo** (ventana configurable: 7, 14, 30 o 60 días).
  - Historial de episodios vistos accesible deslizando hacia arriba desde el ancla *NOW*.
- **Próximamente** — estrenos futuros (salvo *Abandonada*) + **mini-calendario semanal interactivo**.
- Marcado granular por **episodio**, **episodio saltado** (`capitulos_saltados`), **temporada completa** y soporte opcional de **especiales** (temporada `0`).
- Estados: *Pendiente* (`pending`, por defecto al añadir), *Viendo* (`watching`), *Completada* (`completed`), *Ver en otro momento* (`standby`) y *Abandonada* (`dropped`).

### Películas
- Lista pendiente y próximos estrenos con **mini-calendario semanal**.
- **Filtros en vivo** (panel sticky): búsqueda, ordenación, género, plataformas unificadas (Netflix, Prime Video, Disney+, Max, Movistar Plus+, Apple TV, SkyShowtime, RTVE, Atresplayer, Filmin, Rakuten + *Otros*), *Mis suscripciones* y duración máxima.
- Selección aleatoria rápida (*¿Qué veo?*) y registro editable de `fecha_vista`.

### Ficha de detalle y episodios
- Hero con progreso, estado, nota personal (1–10), **crítica personal** y tráiler integrado bajo demanda (`youtube-nocookie.com`).
- **Gráfica interactiva de calificaciones por episodio (SVG):**
  - Curva de línea con puntos y área sutil degradada, **mejor episodio en verde** y **peor en rojo**.
  - Selector `Todas` (con bandas y divisores por temporada en el eje X) o filtro individual (`T1`, `T2`…).
  - Cabecera `sticky` cuando está desplegada y estado inicial configurable en Ajustes (**colapsada por defecto**).
  - Respeto estricto al **Modo sin spoilers** (oculta notas, títulos y altura en la curva de episodios no vistos).
- Modal individual de episodio (`#episode-modal`), ficha de reparto (`#person-modal`), plataformas por país y recomendaciones.

### Perfil, gamificación, Wrapped y migración
- Biblioteca con búsqueda, filtros, **favoritos** y **listas personalizadas**.
- **Selector aleatorio («¿Qué vemos?»)** con modal ganador.
- **Logros, XP/niveles**, **11 temas visuales desbloqueables**, **8 estilos de póster**, **entradas vintage de sagas** y **Wrapped Studio** (exportación de tarjetas en PNG).
- **Importación y exportación universal (`migration-service.js`):** SeenIt (`.json`), SeriesGuide (2 `.json`), Trakt.tv (`.json`/`.csv`), Letterboxd (`.csv`), IMDb (`.csv`), TV Time (`.csv`/`.json`) y mapeador manual de CSV/JSON.

### Técnica e idioma
- **Multi-idioma (`i18n.js`):** Castellano (`es`), Euskara (`eu`), Català (`ca`), Galego (`gl`) e English (`en`).
- **PWA instalable (`sw.js` `v0.119` + hash automático de Vite):** caché inmutable para `/assets/*`, *network-first* para el shell HTML, banner «Nueva versión disponible» y **notificaciones locales/segundo plano** de estrenos mediante IndexedDB + `periodicsync`.
- **Servidor Node/Express (`server.js`):** sirve `dist/` en producción (o raíz en desarrollo), `/config.js` dinámico, rutas legales públicas (`/privacidad`, `/terminos`), proxy `/api/tmdb/*` con caché LRU + *dedup in-flight*, y proxy `/api/tmdb-image` para Canvas Wrapped.

---

## Stack

| Pieza | Uso |
|---|---|
| HTML / CSS / JS vanilla | UI, estado (`AppState`), SVG charts, Canvas Wrapped (`index.html`, `styles.css`, `app.js`) |
| `src/core/*` + `src/main.js` | Módulos ES puros (normalización, merge LWW, progreso, gráfica de episodios, parsers) |
| `i18n.js` | Internacionalización en 5 idiomas |
| `tmdb-service.js` | Cliente TMDB, normalización y caché IndexedDB de temporadas (`seenit_tmdb_cache_db`) |
| `drive-service.js` | Auth Google Identity Services + Drive API (`drive.file` → `tv_showtime_data.json`) |
| `migration-service.js` | Importador y exportador universal multi-plataforma |
| Vite + Vitest + Playwright | Build minificado con *hashes* en `dist/`, tests unitarios (`tests/unit/`) y E2E (`tests/e2e/`) |
| `server.js` (Express) | Estáticos, `/config.js`, `/privacidad`, `/terminos`, `/api/tmdb/*` y `/api/tmdb-image` |
| `sw.js` + `manifest.json` | Service Worker (`v0.119` / hash Vite), caché shell y notificaciones locales |

---

## Arranque local rápido

1. Instala dependencias:
   ```bash
   npm install
   ```
2. Crea `.env` a partir de `.env.example` (no lo subas a git):
   ```env
   TMDB_API_KEY=tu_api_key_de_tmdb
   GOOGLE_CLIENT_ID=tu_client_id.apps.googleusercontent.com
   PORT=3000
   ```
   *(Opcionalmente, también soporta `config.js` basado en `config.example.js` como fallback local.)*
3. En Google Cloud Console, configura un **OAuth 2.0 Client ID (Aplicación web)** con `Google Drive API` habilitada y añade `http://localhost:3000` (y tu dominio de producción) en **Orígenes JavaScript autorizados**.
4. Inicia, valida sintaxis, tests y build:
   ```bash
   npm run lint
   npm test
   npm run build
   npm run test:e2e
   npm run dev        # o npm start tras npm run build
   ```
5. Abre `http://localhost:3000`.

---

## Estructura del repositorio

| Archivo / carpeta | Rol |
|---|---|
| `index.html` | Shell HTML, 5 vistas principales y modales |
| `styles.css` | Sistema visual oscuro `--tvst-*`, temas desbloqueables y componentes |
| `i18n.js` | Diccionarios y motor de traducción (`es`, `eu`, `ca`, `gl`, `en`) |
| `src/` | Punto de entrada (`src/main.js`) y módulos ES puros (`src/core/*`) |
| `app.js` | Lógica principal, vistas, gráfica de episodios, gamificación, Wrapped y sync |
| `tmdb-service.js` | Cliente TMDB y caché IndexedDB de temporadas |
| `drive-service.js` | OAuth GIS y lectura/escritura en Google Drive |
| `migration-service.js` | Importación y exportación universal |
| `vite.config.mjs` / `vitest.config.mjs` / `playwright.config.mjs` | Build minificado/hashing (`dist/`), unit tests y E2E |
| `tests/` | Suite unitaria (Vitest) y flujo smoke E2E (Playwright) |
| `server.js` | Servidor Express + proxy TMDB + `/config.js` |
| `sw.js` / `manifest.json` / `icons/` | PWA y notificaciones locales |
| `vercel.json` | Configuración de despliegue Node en Vercel |
| `.env.example` / `config.example.js` | Plantillas de variables de configuración (sin secretos) |
| `docs/` | Manual técnico (`01`–`17`), análisis de viabilidad y roadmap por fases |

---

## Privacidad

La biblioteca del usuario se almacena en el propio dispositivo (`localStorage` + `IndexedDB`) y, si el usuario decide vincular Google Drive, en su archivo privado `tv_showtime_data.json` mediante el alcance mínimo `drive.file`. El servidor proxy realiza peticiones efímeras a TMDB sin base de datos de usuarios ni historial personal.
