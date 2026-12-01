# 16 — Guía de mantenimiento

← [15 Decisiones](15-decisiones-y-historial.md) · [Índice](README.md) · Siguiente: [17 Glosario](17-glosario.md)

---

## Propósito

Checklist práctico para evolucionar SeenIt sin romper sincronización, proxy TMDB, PWA ni timelines.

---

## Añadir una feature (plantilla)

1. **Datos y lógica pura:** ¿nuevo campo o regla en movie/show/list/preferences/merge/progreso/gráfica/parsers? → actualiza `src/core/` (`normalizers.js`, `merge.js`, `progress.js`, `episode-chart.js`, `migration-parsers.js`) y añade o ajusta sus tests en `tests/unit/`.
2. **Mutación:** `touchUpdatedAt` → `saveLocalData` → `syncToDrive` (si conectado) y `syncNotificationScheduleWithSW` si afecta fechas de estreno.
3. **UI:** markup en `index.html` o render en `app.js` / `migration-service.js` + CSS `tvst-*`.
4. **Export `window.*`** si añades `onclick` en HTML ([14](14-api-global-window.md)).
5. **Invalidaciones:** timelines → `invalidateTimelineCaches`; temporadas → `clearSeasonDetailsCache` / `orderedEpisodesCache`.
6. **Chrome:** tras cambios de barras sticky → `scheduleSyncMobileChromeHeights`.
7. **Build Vite y SW:** ejecuta `npm run build` para generar `dist/` minificado con *hashes* automáticos y estampar `dist/sw.js` ([12](12-pwa-service-worker.md)).
8. **Docs y checks:** actualiza el doc correspondiente y ejecuta `npm run lint`, `npm test`, `npm run build` y `npm run test:e2e`.

---

## Build con Vite y Service Worker

En producción, `npm run build` (`vite.config.mjs`) empaqueta `/src/main.js`, `app.js`, `migration-service.js`, `src/core/*` y `styles.css` dentro de `dist/assets/*` con *hashes* de contenido e inyecta automáticamente un *hash* de build en `dist/sw.js`. En desarrollo sin `dist/`, `sw.js` usa la versión base `v0.119`.

---

## Comandos locales y verificación

- **Arrancar servidor Node/Express (puerto 3000):**
  ```bash
  npm run dev   # modo desarrollo (sirve raíz ES modules en http://localhost:3000)
  npm start     # producción (NODE_ENV=production, sirve dist/ tras npm run build)
  ```
- **Validar sintaxis de todos los JS y módulos:**
  ```bash
  npm run lint  # node --check sobre server.js, src/**/*.js, tests/**/*.mjs, etc.
  ```
- **Tests unitarios (Vitest):**
  ```bash
  npm test      # mergeLibraries, parsers de migration-service y progreso/gráfica
  ```
- **Build de producción (Vite) y test E2E (Playwright):**
  ```bash
  npm run build
  npm run test:e2e
  ```

Variables de entorno en `.env` (no commitear): `TMDB_API_KEY`, `GOOGLE_CLIENT_ID`, `PORT` (opcional, defecto `3000`).

---

## Debug sync y notificaciones

1. **Drive:** revisa en DevTools → Console logs `[Drive]` / `[App]` y en Application → Local Storage `seenit_drive_token`, `seenit_guest_mode`, `seenit_data__*`.
2. **IndexedDB:** revisa `seenit_local_db`, `seenit_tmdb_cache_db` y `seenit_notifications_db` (donde `sw.js` lee `schedule`).
3. **Merge raro:** compara `updatedAt` y `deleted*Ids` entre local y `tv_showtime_data.json` en Drive (y valida casos límite en `tests/unit/mergeLibraries.test.js`).
4. **Notificaciones:** usa el botón **Enviar notificación de prueba** en Ajustes y comprueba en DevTools → Application → Service Workers si el SW activo está actualizado (`v0.119`+ o `seenit-static-<hash>`).

---

## Checklist de deploy (Node / Vercel)

- [ ] No hay `.env` ni `config.js` con secretos en git.
- [ ] `TMDB_API_KEY` y `GOOGLE_CLIENT_ID` configurados en las variables del entorno.
- [ ] Orígenes OAuth de Google Cloud incluyen el dominio desplegado (y `http://localhost:3000` en local).
- [ ] `vercel.json` enruta `/config.js`, `/api/tmdb/*` y `/api/tmdb-image` hacia `server.js` e incluye `src/**` y `dist/**`.
- [ ] Ejecutado `npm run build` antes de desplegar para generar `dist/` y estampar `dist/sw.js`.
- [ ] `npm run lint`, `npm test` y `npm run test:e2e` sin errores.

---

## Traps frecuentes

| Trap | Qué hacer |
|------|-----------|
| Cambiar HTML/CSS/JS sin bump en `sw.js` | Usuarios instalados seguirán viendo la versión cacheada |
| Renombrar `DATA_FILE_NAME` (`tv_showtime_data.json`) | Las bibliotecas existentes en Drive dejarían de encontrarse |
| Añadir ruta TMDB sin actualizar `ALLOWED_TMDB_PATH_PATTERNS` | `server.js` devolverá `400 Endpoint TMDB no permitido` |
| `innerHTML` con `onclick` sin exportar a `window` | Botón muerto al hacer clic |
| Sticky sin medir alturas | Huecos o solapamiento bajo subnav/tabs (`--tvst-detail-tabs-h` incluido) |
| Cachear `/config.js` o `/api/*` en SW | Rompe rotación de config y respuestas proxy frescas |
| Usar `image.tmdb.org` directo en Canvas Wrapped | Bloqueo CORS (`tainted canvas`); usa `/api/tmdb-image` |
| Guardar `id` numérico TMDB en episodios de temporada | Rompe IDs canónicos `SxxExx`; mantener solo `episode_number`/`season_number` + `vote_average` |

---

## Dónde mirar primero según síntoma

| Síntoma | Doc / archivo |
|---------|----------------|
| Login Google / Drive | [05](05-drive-oauth.md), `drive-service.js` |
| Persistencia local / merge | [03](03-persistencia-y-sync.md) |
| Proxy TMDB o imágenes | [04](04-tmdb.md), `server.js`, `tmdb-service.js` |
| Timeline / ancla / calendario | [07](07-timeline-series.md) |
| Gráfica de calificaciones / episodios | [10](10-ficha-detalle.md), `app.js`, `styles.css` |
| Import / Export / SeriesGuide | [11](11-import-export-tvtime.md), `migration-service.js` |
| SW / Caché / Notificaciones PWA | [12](12-pwa-service-worker.md), `sw.js` |
| Idiomas / traducciones | `i18n.js` |
| Layout sticky / temas | [06](06-navegacion-y-layout.md), [13](13-ui-css-convenciones.md) |
