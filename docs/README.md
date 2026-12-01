# Manual técnico de SeenIt

Documentación en español para **mantener** la app sin depender de un asistente, **entender** su arquitectura completa y **planificar su publicación gratuita** (PWA vanilla, servidor Express/proxy TMDB, i18n en 5 idiomas, sync opcional en Google Drive, IndexedDB, notificaciones y migración universal).

La guía de arranque rápido sigue en el [README raíz](../README.md). Aquí está el “por qué”, el “dónde tocar” y la hoja de ruta estratégica.

---

## Cómo leer este manual

### Si empiezas de cero
1. [01 — Visión y arquitectura](01-vision-y-arquitectura.md)
2. [02 — Modelo de datos](02-modelo-de-datos.md)
3. [06 — Navegación y layout](06-navegacion-y-layout.md)
4. [17 — Glosario](17-glosario.md)

### Si vas a cambiar comportamiento
1. El doc de la feature (07–12)
2. [15 — Decisiones](15-decisiones-y-historial.md) (contexto del *por qué*)
3. [16 — Guía de mantenimiento](16-guia-mantenimiento.md) (checklist práctico)

### Si algo de sync / login falla
1. [03 — Persistencia y sync](03-persistencia-y-sync.md)
2. [05 — Drive OAuth](05-drive-oauth.md)
3. [16 — Mantenimiento](16-guia-mantenimiento.md) → sección debug

### Si vas a profesionalizar y publicar SeenIt (Gratuita · Web + Google Play)
1. [Análisis de viabilidad y publicación](ANALISIS_VIABILIDAD_Y_COMERCIALIZACION.md)
2. [Plan de siguientes pasos por fases (100% Gratuita · Web + Google Play)](SIGUIENTES_PASOS_POR_FASES.md)

---

## Mapa mental

```mermaid
flowchart TB
  subgraph UI["UI"]
    HTML["index.html"]
    CSS["styles.css"]
    I18N["i18n.js (es/eu/ca/gl/en)"]
    APP["app.js"]
  end
  subgraph Services["Servicios"]
    TMDB["tmdb-service.js"]
    DRIVE["drive-service.js"]
    MIG["migration-service.js"]
  end
  subgraph Server["Node / Express (server.js)"]
    CFG["/config.js"]
    PROXY["/api/tmdb/* + /api/tmdb-image"]
  end
  subgraph Persist["Persistencia"]
    IDB["IndexedDB + localStorage"]
    GD["Google Drive (opcional)\ntv_showtime_data.json"]
  end
  subgraph PWA["PWA"]
    SW["sw.js (v0.119 / hash Vite)"]
    MF["manifest.json"]
  end
  HTML --> I18N
  HTML --> APP
  CSS --> HTML
  APP --> TMDB
  APP --> DRIVE
  APP --> MIG
  TMDB --> PROXY
  CFG --> HTML
  APP --> IDB
  DRIVE --> GD
  SW --> HTML
  SW --> APP
  SW --> IDB
```

---

## Índice

| # | Documento | Tema |
|---|-----------|------|
| 01 | [Visión y arquitectura](01-vision-y-arquitectura.md) | Qué es, capas (`src/core/`, Vite), servidor Express, `i18n.js`, scripts, `AppState` |
| 02 | [Modelo de datos](02-modelo-de-datos.md) | Movie, Show, List, Selector, Preferencias, Gamificación, tombstones |
| 03 | [Persistencia y sync](03-persistencia-y-sync.md) | IndexedDB, localStorage, LWW, debounce, modo local sin Drive |
| 04 | [TMDB](04-tmdb.md) | Proxy `/api/tmdb`, endpoints, normalización, caché IDB con notas, providers |
| 05 | [Drive OAuth](05-drive-oauth.md) | GIS, token, alcance `drive.file`, find/create/save JSON, web y Android |
| 06 | [Navegación y layout](06-navegacion-y-layout.md) | 5 tabs, subnavs, scroll, sticky chrome (`--tvst-detail-tabs-h`), modales |
| 07 | [Timeline series](07-timeline-series.md) | Pending/upcoming, minicalendario, ancla, continue vs stale |
| 08 | [Películas y filtros](08-peliculas-y-filtros.md) | Chips multi-selección, suscripciones, duración, ordenar, azar |
| 09 | [Perfil, listas, favoritos y logros](09-perfil-listas-favoritos.md) | Biblioteca, listas, selector «¿Qué vemos?», logros, Wrapped |
| 10 | [Ficha detalle](10-ficha-detalle.md) | Hero, tráiler, nota, crítica, gráfica de episodios SVG sticky, episodios |
| 11 | [Import / export y migración](11-import-export-tvtime.md) | `migration-service.js`: SeenIt, SeriesGuide, Trakt, Letterboxd, IMDb, TV Time, CSV |
| 12 | [PWA / Service Worker](12-pwa-service-worker.md) | Caché `v0.119` + hashes Vite, notificaciones PWA locales/segundo plano, banner update |
| 13 | [UI / CSS](13-ui-css-convenciones.md) | Variables `--tvst-*`, temas desbloqueables, sticky, gráfica `.tvst-epchart-*` |
| 14 | [API global `window`](14-api-global-window.md) | `window.App`, `window.I18n`, `SeenItMigration`, handlers onclick |
| 15 | [Decisiones e historial](15-decisiones-y-historial.md) | Producto / técnica (incl. gráfica SVG, i18n, Drive opcional) |
| 16 | [Guía de mantenimiento](16-guia-mantenimiento.md) | Features, Vite, Vitest/Playwright, sync, deploy, traps |
| 17 | [Glosario](17-glosario.md) | LWW, tombstone, flatrate, continueBoost, Selector, Wrapped, epchart… |

### Documentos de estrategia y publicación
- [Análisis de viabilidad y publicación](ANALISIS_VIABILIDAD_Y_COMERCIALIZACION.md)
- [Siguientes pasos por fases (100% Gratuita · Web + Google Play)](SIGUIENTES_PASOS_POR_FASES.md)

---

## Criterios de esta documentación

- Cita archivos reales (`server.js`, `app.js`, `i18n.js`, `migration-service.js`, `drive-service.js`, `tmdb-service.js`, `sw.js`, `index.html`, `styles.css`).
- No incluye secrets ni credenciales reales.
- Si el código y un doc discrepan, **gana el código**; actualiza el doc.
