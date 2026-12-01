# 01 — Visión y arquitectura

← [Índice](README.md) · Siguiente: [02 Modelo de datos](02-modelo-de-datos.md)

---

## Propósito

SeenIt es una **PWA de seguimiento personal** de series y películas:

- El **catálogo** (títulos, pósteres, episodios, plataformas, tráilers, sagas) viene de **TMDB**, servido mediante un **proxy efímero** en `server.js` para proteger `TMDB_API_KEY` y habilitar la exportación PNG de tarjetas Wrapped.
- La **biblioteca del usuario** (qué has visto, notas, reseñas, listas, selector, preferencias y logros) vive **en el dispositivo** (`IndexedDB` + `localStorage`) y, de forma **opcional**, se sincroniza con el **Google Drive** del propio usuario (`tv_showtime_data.json`).
- **Sin base de datos central de usuarios**: el servidor Node/Express (`server.js`) no almacena bibliotecas, cuentas ni analíticas.

Restricciones que condicionan todo el diseño:

1. Sin BD central → OAuth en cliente con `drive.file` (solo ficheros que crea la app) y modo local sin login (`continueWithoutDrive`).
2. Varios dispositivos / pestañas → hace falta **merge** (LWW + tombstones), no “último save gana a ciegas”.
3. Offline parcial → Service Worker (`sw.js`) cachea el shell y evalúa notificaciones locales en segundo plano usando IndexedDB; los datos de biblioteca no van en Cache API.

---

## Capas

```mermaid
flowchart LR
  User((Usuario)) --> Shell[index.html + styles.css + i18n.js]
  Shell --> App[app.js / AppState]
  App --> TMDB[tmdb-service.js]
  App --> Drive[drive-service.js]
  App --> Mig[migration-service.js]
  App --> IDB[(IndexedDB + localStorage)]
  TMDB --> Srv[server.js /api/tmdb]
  Srv --> API[(api.themoviedb.org)]
  Drive --> GDrive[(Drive JSON opcional)]
  SW[sw.js] -.-> Shell
  SW -.-> IDB
```

| Capa | Archivos | Responsabilidad |
|------|----------|-----------------|
| Shell & i18n | `index.html`, `styles.css`, `i18n.js`, `manifest.json`, `icons/` | Estructura DOM, chrome sticky, sistema de idiomas (`es`/`eu`/`ca`/`gl`/`en`), temas, PWA |
| Núcleo ES (`src/`) | `src/main.js`, `src/core/normalizers.js`, `merge.js`, `progress.js`, `episode-chart.js`, `migration-parsers.js` | Módulos ES puros (normalización, merge LWW/tombstones, progreso, dataset de gráfica, parsers) y arranque modular |
| App | `app.js` | Estado (`AppState`), vistas, timelines, renderizado de gráfica SVG, selector, gamificación, Wrapped, notificaciones, sync |
| TMDB | `tmdb-service.js` | HTTP TMDB (vía proxy o directo), normalización, caché IDB de temporadas |
| Drive | `drive-service.js` | GIS OAuth, token, CRUD del JSON en Drive (`drive.file`) |
| Migración | `migration-service.js` | Importador y exportador universal apoyado en `src/core/migration-parsers.js` |
| Build & Tests | `vite.config.mjs`, `vitest.config.mjs`, `playwright.config.mjs`, `tests/` | Empaquetado minificado con *hash* en `dist/`, 28 tests unitarios (Vitest) y smoke E2E (Playwright) |
| Servidor | `server.js`, `package.json`, `vercel.json` | Estáticos (`dist/` en producción, raíz en dev), `/config.js` dinámico, `/api/tmdb/*` (caché LRU), `/api/tmdb-image` |
| Config | `.env` / variables de entorno (o `config.js` local) | Claves; plantillas en `.env.example` y `config.example.js` |

---

## Orden de scripts

En `index.html`:

1. **En `<head>`:** `i18n.js` — carga diccionarios, aplica idioma guardado (`seenit_lang_v1`) y expone `window.I18n` antes de pintar textos
2. **Final del `<body>`:**
   - `config.js` (generado por `server.js` en `/config.js` o fichero estático local) — define `CONFIG_*`
   - `tmdb-service.js` — expone `window.TMDBService` y helpers
   - `drive-service.js` — expone `window.DriveService`
   - `<script type="module" src="/src/main.js">` — carga `app.js` + `migration-service.js` (y sus imports en `src/core/*`) y arranca `initApp()`; en `npm run build` Vite lo compila con *hash* en `dist/assets/`
   - Registro del Service Worker (`sw.js`) y banner de actualización (`#sw-update-banner`)

Si cargas los módulos antes de los servicios globales, fallarán las comprobaciones de config y las llamadas globales.

---

## Arranque (`initApp`)

Flujo simplificado:

```mermaid
sequenceDiagram
  participant Gate as drive-gate
  participant App as initApp
  participant Drive as DriveService
  participant Local as IDB + localStorage
  Note over App: Comprueba config TMDB + Google
  App->>Local: Migra/carga datos locales (guest o userId)
  alt Sesión Drive previa válida
    App->>Drive: loadUserData
    App->>App: reconcileWithDriveData
    App->>App: enterAppAfterDrive
  else Modo invitado activo o usuario elige "Continuar sin Drive"
    App->>App: continueWithoutDrive
  else Sin sesión ni modo local
    App->>Gate: Mostrar gate ("Conectar con Google" / "Continuar sin Drive")
  end
```

Puntos clave en `app.js`:

- `setDriveGateVisible` — oculta `#app` hasta elegir conexión con Drive o modo local (`continueWithoutDrive`).
- Biblioteca **por usuario**: clave `seenit_data__${userId}` (o `seenit_data__guest` en modo local; migración desde legacy `seenit_data`).
- Espejo en IndexedDB (`seenit_local_db`) para mayor capacidad y durabilidad frente a límites de `localStorage`.
- Tras merge, `saveLocalData` + push a Drive según resultado (`remote` / `merged` / `local-upload`).

Detalle: [03 Persistencia y sync](03-persistencia-y-sync.md), [05 Drive OAuth](05-drive-oauth.md).

---

## `AppState` (mapa mental)

Objeto único en memoria (`app.js`). No es un framework: mutas arrays/campos y re-renderizas vistas concretas.

| Grupo | Campos principales | Uso |
|-------|--------------------|-----|
| Biblioteca | `movies`, `shows`, `lists`, `selectorItems` | Fuente de verdad en sesión |
| Tombstones | `deletedIds`, `deletedListIds`, `deletedSelectorKeys` | Borrados que deben ganar en merge |
| Navegación | `currentTab`, `currentSubTab`, `currentMoviesSubTab`, `currentProfileTab`, `currentSettingsSubTab` | `series` / `movies` / `explore` / `profile` / `settings` |
| Filtros perfil | `profile*Filter`, `profile*Search`, `profile*Platform`, `profile*Sort` | Biblioteca en Perfil |
| Filtros películas | `moviesPendingSearch`, `moviesPendingSort`, `moviesPendingGenres`, `moviesPendingPlatforms`, `moviesPendingMaxRuntime`, `moviesPendingMySubsOnly`, `moviesPendingFiltersOpen` | Lista pendiente películas |
| Selector | `selectorFilter`, `selectorWinnerKey`, `selectorIsSpinning`, `selectorSuggestionsOpen`, `selectorSearchQuery`, `selectorSearchResults` | Modal `¿Qué vemos?` |
| Detalle | `selectedItem`, `selectedEpisode`, `selectedPerson`, `detailCriticaEditing`, `activeTrailerKey`, `revealedSpoilerEpisodeKeys`, `episodeChartState` | Modales ficha / episodio / persona y gráfica de notas |
| Preferencias & Gamif | `preferences`, `gamification`, `achievements*`, `rewardsExpanded`, `tickets*`, `wrappedExpanded`, `collectibleModalState` | Ajustes, logros, temas, sagas, Wrapped |
| Drive | `isDriveConnected`, `isSyncing`, `syncDirty`, `driveUserId`, `driveLoadOk` | Sync |
| Timeline & Cal | `timelineHistoryVisible`, `timelineHistoryCache`, `timelinePendingCache`, `timelineUpcomingCache`, `upcomingSeriesCal`, `upcomingMoviesCal` | Listas series y minicalendarios |

Constantes relacionadas:

- `TIMELINE_FETCH_CONCURRENCY = 8` (`UPCOMING_FETCH_CONCURRENCY = 12`)
- `TIMELINE_CACHE_FRESH_MS = 3 * 60 * 1000`
- `SHOW_META_TTL_MS = 12 h`

---

## Patrón de UI

1. HTML define contenedores (`#pending-list-container`, `#settings-preferences-container`, modales y desplegables `<details>`).
2. Funciones `render*` generan HTML (strings) e `innerHTML`.
3. Acciones del usuario: atributos `onclick="..."` → funciones en `window` (ver [14](14-api-global-window.md)).
4. Cambios de datos: mutar ítem → `touchUpdatedAt` / `saveLocalData` → `syncToDrive` (debounce 2 s, o flush inmediato en casos críticos).

---

## Si quieres cambiar X, toca Y

| Quieres… | Empieza en… |
|----------|-------------|
| Nueva pestaña principal | `index.html` (nav) + `switchTab` + `styles.css` |
| Nuevo campo en serie/película/preferencias | [02](02-modelo-de-datos.md) + `normalizeStored*` / `normalizePreferences` + merge + UI |
| Gráfica de calificaciones por episodio | `renderEpisodeRatingsChartSection` en `app.js` + `.tvst-epchart-*` en `styles.css` |
| Nuevo idioma o textos traducibles | `LANGUAGE_CONFIG` e `I18N_DICT` en `i18n.js` |
| Nueva llamada TMDB | `ALLOWED_TMDB_PATH_PATTERNS` en `server.js` + `tmdb-service.js` + export en `window` |
| Nuevo importador / exportador | `migration-service.js` (`PLATFORM_DIRECTORY`, `EXPORT_TARGETS`) |
| Comportamiento offline o notificaciones SW | `sw.js` + bump de versión ([12](12-pwa-service-worker.md)) |
