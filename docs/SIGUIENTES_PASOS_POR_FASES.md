# Siguientes Pasos por Fases — SeenIt (100% Gratuita · Web + Google Play Store)

Este plan adapta [`ANALISIS_VIABILIDAD_Y_COMERCIALIZACION.md`](ANALISIS_VIABILIDAD_Y_COMERCIALIZACION.md) a tu estrategia definitiva:

- **Modelo elegido:** Aplicación **100% gratuita y sin fines comerciales** (sin suscripción Pro, sin anuncios, sin enlaces de afiliados y sin compras in-app), manteniéndose dentro de los términos de la **API gratuita de TMDB**.
- **Canales de publicación:** **Web en dominio propio (PWA)** + **APK/AAB gratuito en Google Play Store**.
- **Prioridades técnicas clave:**
  1. Mantener **costes operativos mínimos** (caché agresiva y protección del proxy TMDB).
  2. Garantizar que **las notificaciones de estrenos funcionen de forma fiable** en Web y Android.
  3. Asegurar que **Google Drive OAuth (`drive.file`) funcione sin bloqueos** ni en navegador ni en la app Android.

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

1. **Limpieza de restos comerciales en el repo (`[x]` Hecho):**
   - Eliminado `ads.txt` y retiradas de `server.js`, `config.example.js`, `.env.example` y `vercel.json` las variables `CONFIG_ADS_CLIENT_ID`, `CONFIG_ADS_SLOT_ID` y `CONFIG_AFFILIATE_AMAZON_TAG` para garantizar cero rastro de monetización frente a TMDB o revisores de Play Store.
2. **Atribución oficial de TMDB y textos legales reales (`[x]` Hecho):**
   - Aviso oficial de TMDB (*«Este producto utiliza la API de TMDB, pero no está respaldado ni certificado por TMDB»*) visible en la web pública (`#drive-gate`, 5 idiomas en `i18n.js`), en la ficha de detalle (`Información`), en Ajustes → Legal y en `/privacidad` y `/terminos`.
   - Actualizados `manifest.json`, `index.html` y `i18n.js` para describir con exactitud el papel del proxy efímero de `server.js` (sin base de datos central ni analíticas invasivas).
   - Añadidas rutas públicas sin login `/privacidad` y `/terminos` directamente en `server.js` (`sw.js` actualizado a `v0.118`).
3. **Dominio propio y despliegue externo (`[ ]` Acción tuya fuera del repo):**
   - Comprar dominio definitivo (ej. `seenit.app`) detrás de **Cloudflare** (HTTPS estricto + CDN gratuito) y apuntarlo a tu servidor Node para que `/privacidad` y `/terminos` queden accesibles públicamente para Google OAuth y Play Console.

---

## Fase 1 — Profesionalización, Seguridad y Protección de Cuota TMDB

**Objetivo:** Evitar que terceros abusen de tu servidor o agoten tu API key gratuita de TMDB al abrir la web al público.

1. **Hardening de `server.js`:**
   - Restringir `Access-Control-Allow-Origin` en `/api/tmdb/*` y `/api/tmdb-image` a tu dominio oficial (y `localhost`/origen Capacitor `https://localhost` o `capacitor://localhost`).
   - Añadir **`helmet`** (CSP, HSTS, cabeceras seguras) y **`express-rate-limit`** por IP.
   - Configurar **caché persistente compartida** (cabeceras `Cache-Control: public, s-maxage=...` aprovechando Cloudflare CDN, o **Upstash Redis** capa gratuita si despliegas en *serverless* como Vercel) para maximizar los aciertos de caché sin golpear innecesariamente la API gratuita de TMDB.
2. **Modularización ligera y calidad:**
   - Limpiar referencias heredadas sin uso en `sw.js` (como `cdn.tailwindcss.com`).
   - Dividir progresivamente `app.js` en módulos ES (`src/`) con **Vite** (conservando JS/CSS vanilla) para obtener minificación y *hashes* automáticos en caché sin depender del bump manual de `sw.js`.
   - Añadir tests unitarios (**Vitest**) sobre `mergeLibraries` (prevención de pérdida de datos en Drive), parsers de `migration-service.js` y cálculo de progreso/gráfica, más un flujo E2E básico (**Playwright**).

---

## Fase 2 — Adaptación de Google Drive y Notificaciones (Web + Android)

**Objetivo:** Resolver los dos puntos críticos de experiencia diaria para que funcionen con fiabilidad real.

### 2.1. Google Drive OAuth (`drive.file`) sin bloqueos
1. **Verificación oficial en Google Cloud Console:**
   - Verificar la propiedad del dominio en Search Console y completar la verificación de la pantalla de consentimiento OAuth para el scope `drive.file` (con tu URL `/privacidad` y vídeo demo). Esto elimina el aviso *"Google no ha verificado esta aplicación"* y el límite de 100 usuarios.
2. **Adaptación en `drive-service.js` para Web + Android:**
   - **En Web:** mantener Google Identity Services con fallback limpio si el navegador bloquea popups (aviso claro y botón de reintento o flujo alternativo).
   - **En Android (Capacitor):** crear un puente en `drive-service.js` que detecte si corre en entorno nativo (`window.Capacitor?.isNativePlatform()`) y use **Google Auth nativo de Android** (credencial OAuth tipo Android vinculada al SHA-1/SHA-256 de firma) para obtener el `accessToken` con `drive.file` sin abrir popups ni sufrir cierres de sesión en WebView.
   - **Resiliencia:** mantener siempre el backup local previo (`seenit_data_backup`), el modo local sin cuenta (`continueWithoutDrive`) y la exportación JSON/CSV con un toque.

### 2.2. Notificaciones fiables sin coste de servidor
1. **En Web (PWA):**
   - Conservar el motor local actual entre `app.js` (`syncNotificationScheduleWithSW`) y `sw.js` (`seenit_notifications_db` + `periodicsync`).
   - *(Opcional en Web si deseas avisos incluso con el navegador cerrado en Android/iOS 16.4+):* añadir **Web Push VAPID** ligero en `server.js` enviando únicamente alertas anónimas por suscripción push sin guardar bibliotecas ni datos personales.
2. **En Android (Capacitor — Solución recomendada a coste 0):**
   - Añadir un adaptador en `app.js` que, cuando corra dentro del APK/AAB nativo, sincronice las fechas futuras de `syncNotificationScheduleWithSW` con **`@capacitor/local-notifications`**:
     - Programa alarmas exactas en Android (`schedule`) a la `notifyHour` elegida por el usuario (con límite inteligente de próximos 30–60 días para no saturar alarmas del sistema).
     - Al pulsar la notificación, usa el *listener* nativo para abrir directamente la ficha (`openDetail(tipo, id_tmdb)`).
     - Gestionar en Ajustes/Onboarding la solicitud limpia del permiso `POST_NOTIFICATIONS` obligatorio en **Android 13+**.

---

## Fase 3 — Lanzamiento Web Público (PWA Gratuita)

**Objetivo:** Publicar la versión web definitiva, validar retención y captar usuarios de forma orgánica.

1. **Despliegue productivo:**
   - Publicar `server.js` + frontend detrás de Cloudflare en **Fly.io / Render / Cloud Run / Vercel** (asegurando que la caché de TMDB sea persistente).
2. **Experiencia de entrada y SEO:**
   - Añadir meta tags OpenGraph/Twitter completos, `robots.txt` y `sitemap.xml`.
   - Permitir explorar tendencias o ver una breve presentación antes (o dentro) del gate inicial para que quien llegue desde buscadores entienda al instante que SeenIt es **gratuita, privada, sin anuncios e importable desde TV Time/Trakt/Letterboxd/SeriesGuide**.
3. **Validación previa a Play Store:**
   - Recoger feedback real de uso en móvil (gráfica de episodios, sincronización Drive, importación desde TV Time) y estabilizar errores antes de empaquetar el `.aab`.

---

## Fase 4 — Publicación Gratuita en Google Play Store (APK / AAB)

**Objetivo:** Publicar SeenIt en Google Play Store de forma gratuita, limpia y sin rechazos en revisión.

1. **Construcción del proyecto Android (`/android` con Capacitor):**
   - Configurar `packageId` único (ej. `app.seenit.tracker`), iconos adaptativos (`icons/`), *SplashScreen* oscura (`#070709`), manejo del botón físico **Atrás** de Android (para cerrar modales abiertos antes de salir de la app) y *safe areas* nativas.
   - Registrar el **Client ID OAuth de tipo Android** en Google Cloud Console con la huella **SHA-1** de subida y de firma de Google Play App Signing para que Google Drive funcione en producción.
2. **Alta en Google Play Console (sin módulos de pago):**
   - Crear cuenta Google Play Developer (pago único **25 USD**). Al ser 100% gratuita y sin compras integradas, **no necesitas cuenta de comerciante ni Play Billing**.
   - Subir el `.aab` firmado a pista de **prueba cerrada**.
   - **Prueba cerrada obligatoria (si tu cuenta es personal nueva):** Invitar al menos a **12 testers activos durante 14 días continuos** comprobando especialmente:
     - Login y sincronización con Google Drive en móvil real.
     - Notificaciones de estrenos con la app cerrada.
     - Importación de ficheros desde el selector de archivos Android.
3. **Cumplimiento de ficha y políticas (evitar rechazos):**
   - Enlazar URL pública `/privacidad`.
   - Rellenar **Seguridad de los datos (*Data Safety*)** declarando: sin anuncios, sin venta de datos, peticiones de catálogo a TMDB y respaldo opcional en Google Drive (`drive.file`).
   - **Capturas promocionales sin Copyright:** Usar **carátulas ficticias/genéricas o diseños propios** en las capturas de tienda y en el gráfico destacado `1024x500` (nunca pósters reales de películas/series comerciales) para evitar rechazos automáticos por *IP / Impersonation*.
4. **Paso a Producción:**
   - Despliegue gradual (*staged rollout*: 10% → 25% → 50% → 100%) monitorizando *ANRs/Crashes* en Play Console.

---

## Fase 5 — Evolución y Sostenibilidad (Post-Lanzamiento)

1. **Control de consumo TMDB y hosting:** Revisar mensualmente estadísticas agregadas de caché de `/api/tmdb` para garantizar que el proxy siga muy por debajo de los límites gratuitos.
2. **Más idiomas y mejoras comunitarias:** Aprovechar `i18n.js` para sumar portugués, francés o italiano y abrir vía de reporte de bugs/sugerencias desde Ajustes.
3. **Extras nativos en Android (opcional):** Widget de pantalla de inicio con *«Próximo episodio hoy»* y accesos directos de la app (*Explorar*, *Lista pendiente*).

---

## Resumen de Acciones Inmediatas (Próximas 2 Semanas)

1. ~~**Limpiar** `ads.txt` y las variables `CONFIG_ADS_*` / `CONFIG_AFFILIATE_AMAZON_TAG`~~ *(Completado en Fase 0, junto con atribución TMDB pública, `manifest.json` y rutas `/privacidad` + `/terminos` en `server.js`)*.
2. **Registrar dominio final** detrás de Cloudflare apuntando a `server.js` para activar HTTPS y tus URLs legales públicas.
3. **Asegurar `server.js`** (`helmet`, `express-rate-limit`, CORS restringido a tu dominio y caché persistente para TMDB — **Fase 1**).
4. **Verificar OAuth (`drive.file`)** en Google Cloud Console.
5. **Preparar base Capacitor** para adaptar notificaciones locales nativas y Google Sign-In en Android antes de la prueba cerrada de Play Store.
