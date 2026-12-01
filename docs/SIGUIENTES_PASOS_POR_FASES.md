# Siguientes Pasos por Fases — SeenIt (100% Gratuita · Web + Google Play Store)

Este plan adapta [`ANALISIS_VIABILIDAD_Y_COMERCIALIZACION.md`](ANALISIS_VIABILIDAD_Y_COMERCIALIZACION.md) a tu estrategia definitiva:

- **Modelo elegido:** Aplicación **100% gratuita y sin fines comerciales** (sin suscripción Pro, sin anuncios, sin enlaces de afiliados y sin compras in-app), manteniéndose dentro de los términos de la **API gratuita de TMDB**.
- **Canales de publicación:** **Web en dominio propio (PWA)** + **APK/AAB gratuito en Google Play Store**.
- **Prioridades técnicas clave:**
  1. Mantener **costes operativos mínimos** (caché agresiva y protección del proxy TMDB).
  2. Garantizar que **las notificaciones de estrenos funcionen de forma fiable** en Web y Android.
  3. Asegurar que **Google Drive OAuth (`drive.file`) funcione sin bloqueos** ni en navegador ni en la app Android.

---

## Estado Actual del Proyecto (Resumen Rápido)

| Bloque | Estado | Qué falta |
| :--- | :--- | :--- |
| **Fase 0 (Base legal y limpieza no comercial)** | `[x]` Repo listo | Comprar/apuntar dominio final con HTTPS (Cloudflare) |
| **Fase 1.1 (Hardening `server.js` y cuota TMDB)** | `[ ]` Pendiente | CORS restringido, `helmet`, `express-rate-limit`, caché CDN/`s-maxage` y `/api/health` |
| **Fase 1.2 (Modularización Vite, SW y tests)** | `[x]` Hecho | Opcional: migrar también `tmdb-service.js` / `drive-service.js` a ES Modules puros |
| **Fase 2.1 (Google Drive OAuth Web + Android)** | En progreso | `[x]` Evitar popup bloqueado al arrancar en Web · `[ ]` Verificación OAuth Google Cloud + puente nativo Capacitor |
| **Fase 2.2 (Notificaciones Web + Android)** | En progreso | `[x]` Motor local SW + `periodicsync` · `[ ]` Adaptador `@capacitor/local-notifications` + permiso Android 13+ |
| **Fase 3 (Lanzamiento Web Público PWA)** | `[ ]` Pendiente | Despliegue con `SERVE_DIST=1`, `robots.txt`, `sitemap.xml`, `og:image` y pruebas en móvil físico |
| **Fase 4 (Google Play Store APK / AAB)** | `[ ]` Pendiente | Proyecto Capacitor Android, base URL remota del proxy TMDB, SHA-1, prueba cerrada (12 testers / 14 días) |
| **Fase 5 (Evolución post-lanzamiento)** | `[ ]` Pendiente | Monitorización de cuota TMDB, nuevos idiomas y extras nativos (widget / accesos directos) |

---

## Decisión Técnica Clave: TWA vs Capacitor en Android

| Enfoque Android | Notificaciones de Estrenos | Google Drive OAuth (`drive.file`) | Complejidad / Mantenimiento |
| :--- | :--- | :--- | :--- |
| **Opción A: TWA (Bubblewrap)** | Depende de `periodicsync` de Chrome o requiere servidor Web Push VAPID | Depende de Custom Tabs; riesgo de fricción con popups OAuth | Muy bajo (actualización web directa) |
| **Opción B: Capacitor (Recomendada)** | **Notificaciones locales nativas (`@capacitor/local-notifications`)** programadas con `AlarmManager`: fiables con la app cerrada y **sin servidor push** | **Google Sign-In nativo en Android** conectado a `drive-service.js`: flujo instantáneo sin popups bloqueados | Medio (mantienes la misma web dentro + build `.aab` puntual) |

> **Por qué Capacitor encaja mejor aquí:** Como no quieres depender de infraestructuras caras ni pagos, **Capacitor** permite programar los avisos de tus series y películas directamente en el sistema operativo Android (sin servidor push de pago) y autenticar Google Drive con el selector nativo de cuentas de Android sin fallos de popup.

---

## Fase 0 — Cumplimiento No Comercial, Dominio y Limpieza Base *(Repo listo; pendiente dominio externo)*

**Objetivo:** Dejar la base técnica y legal alineada al 100% con un proyecto gratuito no comercial antes de abrirlo al público.

1. **`[x]` Limpieza de restos comerciales en el repo:**
   - Eliminado `ads.txt` y retiradas de `server.js`, `config.example.js`, `.env.example` y `vercel.json` las variables `CONFIG_ADS_CLIENT_ID`, `CONFIG_ADS_SLOT_ID` y `CONFIG_AFFILIATE_AMAZON_TAG` para garantizar cero rastro de monetización frente a TMDB o revisores de Play Store.
2. **`[x]` Atribución oficial de TMDB y textos legales reales:**
   - Aviso oficial de TMDB (*«Este producto utiliza la API de TMDB, pero no está respaldado ni certificado por TMDB»*) visible en la web pública (`#drive-gate`, 5 idiomas en `i18n.js`), en la ficha de detalle (`Información`), en Ajustes → Legal y en `/privacidad` y `/terminos`.
   - Actualizados `manifest.json`, `index.html` y `i18n.js` para describir con exactitud el papel del proxy efímero de `server.js` (sin base de datos central ni analíticas invasivas).
   - Añadidas rutas públicas sin login `/privacidad` y `/terminos` directamente en `server.js`.
3. **`[ ]` Dominio propio y despliegue externo *(Acción tuya fuera del repo)*:**
   - Comprar dominio definitivo (ej. `seenit.app`) detrás de **Cloudflare** (HTTPS estricto + CDN gratuito) y apuntarlo a tu servidor Node para que `/privacidad` y `/terminos` queden accesibles públicamente para Google OAuth y Play Console.

---

## Fase 1 — Profesionalización, Seguridad y Protección de Cuota TMDB *(Modularización hecha; falta hardening de `server.js`)*

**Objetivo:** Evitar que terceros abusen de tu servidor o agoten tu API key gratuita de TMDB al abrir la web al público.

1. **`[ ]` Hardening de `server.js` y caché compartida *(Pendiente)*:**
   - **Restringir CORS:** Sustituir `Access-Control-Allow-Origin: *` en `/api/tmdb/*` y `/api/tmdb-image` por una lista blanca configurable vía variable de entorno (`ALLOWED_ORIGINS`) con tu dominio oficial, `localhost` (desarrollo) y los orígenes de Capacitor (`https://localhost`, `capacitor://localhost`).
   - **Cabeceras de seguridad y Rate Limiting:** Instalar y configurar **`helmet`** (CSP compatible con Google Identity Services, Google Fonts e imágenes TMDB; HSTS y protección MIME/XSS) y **`express-rate-limit`** por IP en `/api/tmdb/*` y `/api/tmdb-image` (con soporte correcto de `trust proxy` detrás de Cloudflare/Vercel).
   - **Caché persistente compartida:** Añadir cabeceras `Cache-Control: public, s-maxage=...` específicas para `/api/tmdb/*` (respetando que las rutas dinámicas `/config.js` o privadas no se cacheen) para aprovechar Cloudflare CDN; si se despliega en *serverless* (Vercel), complementar la caché en memoria de `server.js` con **Upstash Redis** (capa gratuita).
   - **Endpoint de salud (`/api/health`):** Añadir comprobación ligera (`{ ok: true }`) sin exponer secretos ni datos sensibles para monitorización de *uptime* (UptimeRobot / Cloudflare Health Checks).
2. **`[x]` Modularización ligera y calidad *(Hecho)*:**
   - Limpiadas referencias heredadas sin uso en `sw.js` (como `cdn.tailwindcss.com`) y corregida la recarga en la primera visita cuando `clients.claim()` toma el control.
   - Extraídos módulos ES vanilla en `src/core/` (`normalizers.js`, `merge.js`, `progress.js`, `episode-chart.js`, `migration-parsers.js`) + `src/main.js` empaquetados con **Vite** (`vite.config.mjs`) para obtener minificación, *hashes* automáticos en `dist/assets/*` y versionado automático de `dist/sw.js` (sin depender de *bump* manual).
   - Añadidos **29 tests unitarios (Vitest)** en `tests/unit/` sobre `mergeLibraries`, parsers de migración (`migration-service.js`) y cálculo de progreso/gráfica (incluyendo regresión de `isEpisodeAired`), más tests **E2E (Playwright)** en `tests/e2e/app.spec.mjs` (navegación, rutas legales, timeline + historial de episodios y arranque Drive sin popups bloqueados).
3. **`[ ]` Deuda técnica opcional de modularización *(Post-Fase 1 / Opcional)*:**
   - Migrar `tmdb-service.js`, `drive-service.js`, `i18n.js` y el resto de vistas de `app.js` a ES Modules dentro de `src/` para unificar el árbol en Vite, habilitar *tree-shaking* completo y eliminar los avisos de `<script>` clásicos en `vite build`.

---

## Fase 2 — Adaptación de Google Drive y Notificaciones (Web + Android)

**Objetivo:** Resolver los dos puntos críticos de experiencia diaria para que funcionen con fiabilidad real.

### 2.1. Google Drive OAuth (`drive.file`) sin bloqueos
1. **`[x]` Arranque y renovación segura en Web (`drive-service.js` y `app.js`):**
   - Eliminada la invocación automática de `prompt=none` al iniciar (`initApp` / `restoreAccessToken`) cuando no hay activación de usuario, evitando el error `Failed to open popup window` de GIS en iframes y navegadores con bloqueo de popups. La sesión se restaura silenciosamente mientras el token local siga vigente y permite reconectar con un clic manteniendo el gesto de usuario.
2. **`[ ]` Verificación oficial en Google Cloud Console *(Acción externa)*:**
   - Verificar la propiedad del dominio en Search Console y completar la verificación de la pantalla de consentimiento OAuth para el scope `drive.file` (con tu URL `/privacidad` y vídeo demo). Esto elimina el aviso *"Google no ha verificado esta aplicación"* y el límite de 100 usuarios.
3. **`[ ]` Adaptación en `drive-service.js` para Android (Capacitor):**
   - Crear un puente en `drive-service.js` que detecte entorno nativo (`window.Capacitor?.isNativePlatform()`) y use **Google Auth nativo de Android** (credencial OAuth tipo Android vinculada al SHA-1/SHA-256 de firma) para obtener el `accessToken` con `drive.file` sin abrir popups ni sufrir cierres de sesión en WebView.
4. **`[x]` Resiliencia y modo local *(Base lista; pendiente prueba en WebView Android)*:**
   - Backup local previo (`seenit_data_backup`), modo local sin cuenta (`continueWithoutDrive`) y exportación JSON/CSV con un toque ya operativos.

### 2.2. Notificaciones fiables sin coste de servidor
1. **`[x]` Base local en Web (PWA):**
   - Motor local operativo entre `app.js` (`syncNotificationScheduleWithSW`) y `sw.js` (`seenit_notifications_db` + `periodicsync`).
   - `[ ]` *(Opcional en Web si deseas avisos incluso con el navegador cerrado en Android/iOS 16.4+):* añadir **Web Push VAPID** ligero en `server.js` enviando alertas anónimas por suscripción sin guardar bibliotecas ni datos personales.
2. **`[ ]` En Android (Capacitor — Solución recomendada a coste 0):**
   - Añadir un adaptador en `app.js` que, cuando corra dentro del APK/AAB nativo, sincronice las fechas futuras de `syncNotificationScheduleWithSW` con **`@capacitor/local-notifications`**:
     - Programar alarmas exactas en Android (`schedule`) a la `notifyHour` elegida por el usuario (con límite inteligente de próximos 30–60 días para no saturar alarmas del sistema).
     - Al pulsar la notificación, usar el *listener* nativo para abrir directamente la ficha (`openDetail(tipo, id_tmdb)`).
     - Gestionar en Ajustes/Onboarding la solicitud limpia del permiso `POST_NOTIFICATIONS` obligatorio en **Android 13+**.

---

## Fase 3 — Lanzamiento Web Público (PWA Gratuita)

**Objetivo:** Publicar la versión web definitiva, validar retención y captar usuarios de forma orgánica.

1. **`[ ]` Despliegue productivo:**
   - Construir (`npm run build`) y publicar `server.js` ejecutando con `NODE_ENV=production` o `SERVE_DIST=1` (para servir `dist/` minificado con hashes) detrás de Cloudflare en **Fly.io / Render / Cloud Run / Vercel**.
2. **`[ ]` Experiencia de entrada, metadatos sociales y SEO:**
   - Añadir **`robots.txt`**, **`sitemap.xml`**, etiqueta `<link rel="canonical">`, `og:url`, `og:image` (imagen de previsualización 1200x630 sin copyright comercial) y `twitter:card` en `index.html`.
   - Permitir explorar tendencias o mostrar una breve vista previa interactiva en `#drive-gate` para que quien llegue desde buscadores entienda al instante que SeenIt es **gratuita, privada, sin anuncios e importable desde TV Time/Trakt/Letterboxd/SeriesGuide**.
   - Configurar una página de **error 404 limpia** (o redirección controlada) y fallback offline amigable en `sw.js`.
3. **`[ ]` Validación previa a Play Store:**
   - Probar en dispositivos físicos reales (Chrome Android + Safari iOS instalada en pantalla de inicio) el flujo completo: gráfica de episodios, sincronización Drive, importación desde TV Time/Trakt y notificaciones PWA antes de empaquetar el `.aab`.

---

## Fase 4 — Publicación Gratuita en Google Play Store (APK / AAB)

**Objetivo:** Publicar SeenIt en Google Play Store de forma gratuita, limpia y sin rechazos en revisión.

1. **`[ ]` Adaptación de red y build para entorno nativo (`Capacitor`):**
   - Configurar soporte en `tmdb-service.js` y `config.js` para definir una **URL base remota del proxy** (`CONFIG_TMDB_PROXY_ORIGIN`, ej. `https://seenit.app`) cuando `window.location.origin` sea `https://localhost` o `capacitor://localhost` dentro del APK/AAB, evitando que `/api/tmdb/*` apunte al host local del WebView.
   - Omitir/desactivar el registro del Service Worker web (`sw.js`) cuando se ejecute dentro del contenedor nativo Capacitor para evitar conflictos de caché con los assets empaquetados localmente.
2. **`[ ]` Construcción del proyecto Android (`/android` con Capacitor):**
   - Configurar `packageId` único (ej. `app.seenit.tracker`), iconos adaptativos (`icons/`), *SplashScreen* oscura (`#070709`), manejo del botón físico **Atrás** de Android (para cerrar modales abiertos y volver entre pestañas antes de salir de la app) y *safe areas* nativas.
   - Registrar el **Client ID OAuth de tipo Android** en Google Cloud Console con la huella **SHA-1** de subida y de firma de Google Play App Signing para que Google Drive funcione en producción.
3. **`[ ]` Alta en Google Play Console (sin módulos de pago):**
   - Crear cuenta Google Play Developer (pago único **25 USD**). Al ser 100% gratuita y sin compras integradas, **no necesitas cuenta de comerciante ni Play Billing**.
   - Subir el `.aab` firmado a pista de **prueba cerrada**.
   - **Prueba cerrada obligatoria (si tu cuenta es personal nueva):** Invitar al menos a **12 testers activos durante 14 días continuos** comprobando especialmente:
     - Login y sincronización con Google Drive en móvil real.
     - Notificaciones de estrenos con la app cerrada.
     - Importación de ficheros desde el selector de archivos Android.
4. **`[ ]` Cumplimiento de ficha y políticas (evitar rechazos):**
   - Enlazar URL pública `/privacidad`.
   - Rellenar **Seguridad de los datos (*Data Safety*)** declarando: sin anuncios, sin venta de datos, peticiones de catálogo a TMDB y respaldo opcional en Google Drive (`drive.file`).
   - **Capturas promocionales sin Copyright:** Usar **carátulas ficticias/genéricas o diseños propios** en las capturas de tienda y en el gráfico destacado `1024x500` (nunca pósters reales de películas/series comerciales) para evitar rechazos automáticos por *IP / Impersonation*.
5. **`[ ]` Paso a Producción:**
   - Despliegue gradual (*staged rollout*: 10% → 25% → 50% → 100%) monitorizando *ANRs/Crashes* en Play Console.

---

## Fase 5 — Evolución y Sostenibilidad (Post-Lanzamiento)

1. **`[ ]` Control de consumo TMDB y hosting:** Revisar mensualmente estadísticas agregadas de caché de `/api/tmdb` para garantizar que el proxy siga muy por debajo de los límites gratuitos.
2. **`[ ]` Más idiomas y mejoras comunitarias:** Aprovechar `i18n.js` para sumar portugués, francés o italiano y abrir vía de reporte de bugs/sugerencias desde Ajustes.
3. **`[ ]` Extras nativos en Android (opcional):** Widget de pantalla de inicio con *«Próximo episodio hoy»* y accesos directos de la app (*Explorar*, *Lista pendiente*).

---

## Resumen de Acciones Inmediatas (Siguiente Orden Recomendado)

1. ~~**Limpieza no comercial + atribución TMDB + rutas `/privacidad` y `/terminos`**~~ *(Completado en Fase 0)*.
2. ~~**Modularización Vite (`src/core/*`), limpieza de `sw.js`, 29 tests Vitest + Playwright E2E y fix de popup silencioso de Drive al arrancar**~~ *(Completado)*.
3. **Hardening de `server.js` (siguiente paso en código):** Añadir `helmet`, `express-rate-limit`, CORS restringido por `ALLOWED_ORIGINS`, cabeceras `s-maxage` para CDN en `/api/tmdb/*` y `/api/health` (**Fase 1.1**).
4. **Dominio + OAuth (`drive.file`):** Apuntar dominio final detrás de Cloudflare y verificar la pantalla de consentimiento en Google Cloud Console (**Fase 0.3 + 2.1**).
5. **SEO final y despliegue web:** Añadir `robots.txt`, `sitemap.xml`, `og:image` y lanzar con `SERVE_DIST=1` (**Fase 3**).
6. **Base Capacitor Android:** Configurar `CONFIG_TMDB_PROXY_ORIGIN`, `@capacitor/local-notifications`, Google Sign-In nativo y botón Atrás antes de la prueba cerrada de Play Store (**Fase 2 y Fase 4**).
