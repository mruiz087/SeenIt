# Análisis de Viabilidad, Contenido, Proyección y Publicación Gratuita — SeenIt

**Fecha de análisis:** 30 de noviembre de 2026  
**Estrategia elegida:** **Aplicación 100% gratuita y sin fines comerciales** (sin anuncios, sin suscripciones Pro, sin enlaces de afiliados ni compras integradas), operando bajo la **licencia gratuita no comercial de la API de TMDB**, con distribución en **dominio web (PWA)** y **Google Play Store (Android)**.  
**Alcance:** Auditoría integral sobre el código actual (`index.html`, `app.js`, `styles.css`, `server.js`, `tmdb-service.js`, `drive-service.js`, `migration-service.js`, `i18n.js`, `sw.js`, `manifest.json`, `vercel.json`, `ads.txt`).

---

## 1. Resumen Ejecutivo

**SeenIt** se encuentra hoy en un estado **funcionalmente muy avanzado (MVP+ / Beta madura)**, con aproximadamente **35.600 líneas de código propio** sin frameworks pesados ni dependencias de compilación en cliente. Su propuesta central —una PWA *local-first* y privada para seguimiento de series y películas apoyada en **TMDB** y respaldada opcionalmente en el **Google Drive del propio usuario**— encaja a la perfección con un proyecto **100% gratuito y sin ánimo de lucro**:

- Al no almacenar historiales de usuarios en base de datos propia, los **costes de servidor son mínimos** (incluso cubiertos en capas gratuitas o VPS muy económicos).
- Al **descartar publicidad, afiliados y versión Pro de pago**, **no necesitas pagar la licencia comercial de TMDB** ni integrar pasarelas de pago, facturas internacionales ni **Google Play Billing** (eliminando también la complejidad fiscal de gestionar cobros).

No obstante, publicar SeenIt de forma profesional y abierta en **Web** y **Google Play Store** manteniendo la gratuidad exige resolver **cuatro puntos técnicos y legales clave**:

1. **Coherencia no comercial con TMDB:** Mantener la app estrictamente sin publicidad ni cobros (retirar placeholders latentes como `ads.txt`, `CONFIG_ADS_*` y `CONFIG_AFFILIATE_AMAZON_TAG` para evitar malentendidos en revisiones) y respetar la atribución oficial de TMDB.
2. **Cumplimiento legal y OAuth en producción:** Páginas públicas de privacidad y términos en el dominio web, más **verificación de Google OAuth (`drive.file`)** en Google Cloud para quitar el aviso de app no verificada y el límite de usuarios.
3. **Hardening de arquitectura e infraestructura:** Modularización progresiva de `app.js`, tests automáticos, protección anti-abuso del proxy `/api/tmdb` (*rate limit* + restricción de origen) y caché persistente para no agotar la cuota gratuita de TMDB ni generar costes inesperados de servidor.
4. **Adaptación real para Android (Google Play Store):** Empaquetado **TWA o Capacitor**, adaptación de **Google Drive OAuth** sin bloqueos de popups, **notificaciones fiables** en segundo plano, prueba cerrada de 14 días y capturas libres de *copyright* en Play Console.

---

## 2. Inventario Real de Contenido y Funcionalidades Actuales

### 2.1. Núcleo de Seguimiento Audiovisual
* **Series (`app.js`):**
  * **Lista pendiente** inteligente dividida en *Ver a continuación* (actividad reciente y reactivación automática `continueBoostAt` cuando una serie completada estrena temporada) y *Sin ver por un tiempo* (ventana configurable de 7, 14, 30 o 60 días), más historial deslizable hacia arriba desde el ancla *NOW*.
  * **Próximamente** con vista de estrenos y **mini-calendario semanal navegable**.
  * Marcado granular por **episodio** (`SxxExx`), **episodio saltado** (`capitulos_saltados`), **temporada completa** y 5 estados (*Pendiente*, *Viendo*, *Completada*, *Standby*, *Abandonada*).
  * **Inclusión/exclusión de especiales** (temporada `0`) configurable.
* **Películas (`app.js`):**
  * Vista de pendientes, próximas a estrenarse con mini-calendario y registro editable de `fecha_vista`.
  * **Filtros dinámicos en vivo** por género, plataforma unificada (Netflix, Prime Video, Disney+, Max, Movistar Plus+, Apple TV, SkyShowtime, RTVE, Atresplayer, Filmin, Rakuten y *Otros*), *Mis suscripciones* y duración máxima.
* **Ficha de Detalle y Episodios (`index.html`, `app.js`):**
  * Hero visual con barra de progreso, nota personal (1–10), nota TMDB, badge de estado y **crítica personal** editable.
  * **Gráfica interactiva SVG de calificaciones por episodio**: curva con área sutil, **mejor episodio en verde** y **peor en rojo**, selector `Todas` + por temporada (`T1`, `T2`...) con delimitadores en eje X, cabecera **`sticky`** al desplegarse, colapsada por defecto (configurable en Ajustes) y vinculada al **Modo sin spoilers** (oculta notas, títulos y altura real de episodios no vistos).
  * Tráileres embebidos bajo demanda (`youtube-nocookie.com`), disponibilidad en plataformas por país, reparto con modal de persona, recomendaciones y listas personalizadas.

### 2.2. Descubrimiento, Gamificación y Utilidades Diferenciales
* **Explorar:** Buscador multi (`movie`/`tv`) y pestañas de tendencias separadas.
* **Selector / Ruleta («¿Qué vemos?»):** Lista corta de candidatas y sorteo en modal dedicado.
* **Sistema de Gamificación completo y gratuito (`app.js`):**
  * **Logros, XP y niveles** por hitos de visionado.
  * **11 temas visuales desbloqueables** (`default`, `oled`, `cinema`, `neon`, `emerald`, `terracotta`, `crimson`, `royal`, `solaris`, `platinum`, `imperial`) y **8 estilos de póster**.
  * **Tickets / Coleccionables vintage de sagas** con seguimiento de películas vistas por colección TMDB.
  * **Wrapped Studio (`app.js` + `/api/tmdb-image`):** Generador local en Canvas 2D de tarjetas visuales exportables en PNG (copiar, descargar y compartir).
* **Migración Universal (`migration-service.js` — 2.758 líneas):**
  * Importación y exportación automática para **SeenIt (JSON)**, **SeriesGuide (2 JSON)**, **Trakt.tv (JSON/CSV)**, **Letterboxd (CSV)**, **IMDb (CSV)**, **TV Time (CSV/JSON)** y **mapeador manual de columnas** para Simkl/Excel/CSV propios.
* **Internacionalización (`i18n.js` — 2.064 líneas):**
  * Soporte completo en **5 idiomas**: Castellano (`es`), Euskara (`eu`), Català (`ca`), Galego (`gl`) e English (`en`).
* **PWA y Notificaciones (`sw.js` `v0.116`, `manifest.json`):**
  * Instalable con iconos `any` y `maskable`, banner de actualización y **notificaciones locales de estrenos programadas desde IndexedDB** mediante Service Worker (`periodicsync` y comprobación al abrir).

### 2.3. Arquitectura Técnica Actual
* **Frontend:** HTML5 + CSS3 nativo (`styles.css` — 10.442 líneas con variables de tema) + JS Vanilla (`app.js` — 16.263 líneas). Almacenamiento local en `localStorage` + `IndexedDB` (`seenit_local_db`, `seenit_tmdb_cache_db`, `seenit_notifications_db`).
* **Sincronización:** Google Identity Services + Google Drive API con scope mínimo `drive.file` (`tv_showtime_data.json`), resolución *Last-Write-Wins*, *tombstones* de borrado y backup local previo al *merge*. Incluye **modo 100% local sin cuenta**.
* **Backend ligero (`server.js` — 330 líneas, Express):** Sirve estáticos, `/config.js` dinámico, `/api/tmdb/*` (allowlist estricta, *dedup in-flight*, caché LRU de 600 entradas) y `/api/tmdb-image`.

---

## 3. Análisis de Viabilidad (Proyecto Gratuito y Sin Fines Comerciales)

### 3.1. Viabilidad Técnica y de Costes — **Muy Alta**
* **Fortalezas:**
  * **Sostenibilidad económica con coste ~0 €:** Al no haber base de datos central de usuarios, ni cobros, ni servidores de analítica pesada, SeenIt puede funcionar con un dominio (~10–15 €/año) y alojamiento gratuito o muy económico (capa gratuita de **Cloudflare** delante de **Render / Fly.io / Cloud Run / Vercel**).
  * **Sin pago de licencia TMDB:** Mantener la app **gratuita, sin anuncios, sin afiliados y sin funciones de pago** cumple con los términos estándar de uso no comercial de TMDB.
  * **Privacidad real por diseño:** Los datos viven en el dispositivo y en el Google Drive del propio usuario.
* **Riesgos y cuellos de botella técnicos actuales:**
  * **Cuota compartida de TMDB:** Si la app crece orgánicamente al ser gratuita y abierta, múltiples usuarios comparten tu `TMDB_API_KEY` en `server.js`. Sin caché persistente (Redis o caché CDN Edge) y sin *rate limiting* por IP, una caché en memoria volátil (como en Vercel *serverless*) podría disparar peticiones redundantes hacia TMDB.
  * **Mantenibilidad del monolito:** `app.js` (>16.200 líneas) y `styles.css` (>10.400 líneas) sin suite de tests dificultan iterar sin regresiones en el *merge* de Drive o los importadores.
  * **Fiabilidad de notificaciones actuales:** `periodicsync` en Service Worker es irregular en Android (según ahorro de batería) y no corre en segundo plano en iOS Safari sin Web Push VAPID.
  * **Google Drive OAuth en Android:** El flujo actual de popup GIS funciona bien en navegador de escritorio, pero dentro de un wrapper Android (TWA o WebView) puede bloquearse o perder sesión si no se adapta a Custom Tabs o Google Sign-In nativo.

### 3.2. Viabilidad de Producto y Adopción — **Alta (Propuesta Diferencial Muy Atractiva al Ser 100% Gratuita)**
* **Competencia directa:** TV Time, Trakt, Letterboxd, Serializd, JustWatch.
* **Por qué tiene gran potencial de adopción gratuita:**
  1. **Sin muros de pago ni anuncios:** Frente a apps saturadas de banners o que restringen listas/estadísticas bajo suscripciones de 30–60 €/año (como Trakt VIP o TV Time con publicidad), SeenIt ofrece **gráfica de episodios, estadísticas, Wrapped PNG, 11 temas, selector aleatorio y listas ilimitadas gratis**.
  2. **Migración sin dolor desde TV Time / Trakt / Letterboxd / SeriesGuide:** El importador ya construido facilita que usuarios descontentos migren su historial completo en minutos.
  3. **Fuerte diferenciación lingüística y regional:** Español, Euskera, Catalán, Gallego e Inglés + plataformas españolas/latinoamericanas unificadas.
* **Límites asumibles:**
  * No busca monetizarse, por lo que el crecimiento debe cuidarse para que **el tráfico no supere los límites gratuitos de hosting o TMDB** (clave: caché agresiva en CDN + IndexedDB en cliente).

---

## 4. Proyección (12 Meses)

| Horizonte | Objetivo Principal | Hitos Clave | Indicadores de Éxito |
| :--- | :--- | :--- | :--- |
| **Corto Plazo (Meses 1–3)**<br>Estabilización y Web Pública | Publicar versión estable en dominio HTTPS con coste controlado | Limpieza de hooks comerciales (`ads.txt` / vars ads), `helmet` + `rate-limit` + CORS por dominio, caché persistente TMDB, páginas legales públicas, verificación Google OAuth | 0 errores críticos; caché TMDB >85% hit-rate; OAuth verificado sin aviso |
| **Medio Plazo (Meses 4–6)**<br>Notificaciones, Android y Play Store | Experiencia sólida en móvil y entrada en Google Play | Web Push VAPID opcional y/o empaquetado **Capacitor** con notificaciones locales nativas + Google Sign-In nativo para Drive, superar prueba cerrada de 14 días | Notificaciones puntuales en Android con app cerrada; >4,5★ en Play Store |
| **Largo Plazo (Meses 7–12+)**<br>Comunidad y Consolidación | Mantener calidad con mantenimiento mínimo | Modularización de `app.js` + tests Vitest/Playwright, mejoras de comunidad/idiomas, consumo de servidor estable dentro de presupuestos mínimos | Retención orgánica estable; mantenimiento ágil sin regresiones |

---

## 5. Qué Hace Falta para Llevarla a Nivel Profesional

### 5.1. Limpieza No Comercial y Cumplimiento con TMDB
* **Eliminar residuos publicitarios/afiliados:** Actualmente existen `ads.txt` y las variables `CONFIG_ADS_CLIENT_ID`, `CONFIG_ADS_SLOT_ID` y `CONFIG_AFFILIATE_AMAZON_TAG` en `server.js` y `config.example.js` (sin uso en `app.js`). Conviene **retirarlos o dejarlos eliminados** para garantizar transparencia total de que la app no tiene fines comerciales y evitar rechazos en revisiones de TMDB o Google Play.
* **Atribución oficial de TMDB visible y clara:** Mantener el logotipo oficial y el aviso *"This product uses the TMDB API but is not endorsed or certified by TMDB"* tanto en la ficha/acerca de como en la página pública de la web.
* **Actualizar textos de `manifest.json` e `index.html`:** Aclarar que el servidor actúa únicamente como proxy técnico efímero de TMDB (sin guardar cuentas ni historiales) y reflejar el uso de Web Push si se llega a habilitar.

### 5.2. Ingeniería, Seguridad e Infraestructura
* **Proteger `server.js` contra abuso de terceros:**
  * Cambiar `Access-Control-Allow-Origin: *` en `/api/tmdb/*` y `/api/tmdb-image` por tu dominio exacto (`https://tudominio.app`).
  * Añadir **`helmet`** (CSP, HSTS, `X-Content-Type-Options`) y **`express-rate-limit`** por IP.
  * Configurar **caché persistente compartida** (Cloudflare CDN con `Cache-Control` en respuestas públicas de TMDB o **Upstash Redis** en capa gratuita) para proteger la API key gratuita de TMDB ante picos de tráfico.
* **Modularización y tests:**
  * Dividir `app.js` por dominios con **Vite** (manteniendo JS/CSS vanilla, obteniendo minificación y *hashes* automáticos para evitar errores de caché de `sw.js`).
  * Añadir **Vitest** para `mergeLibraries`, `migration-service.js` y cálculo de episodios/gráfica, más **Playwright** para flujos E2E críticos.
  * Limpiar `cdn.tailwindcss.com` en `sw.js` (referencia heredada sin uso).

### 5.3. Cumplimiento Legal y Verificación Google OAuth
* **URLs públicas accesibles sin login (`/privacidad`, `/terminos`):** Obligatorias para verificar Google OAuth y publicar en Google Play Store.
* **Verificación de Google OAuth (`drive.file`):** Verificar el dominio en Google Search Console y completar el proceso de revisión de pantalla de consentimiento OAuth en Google Cloud (política de privacidad en dominio propio + vídeo demo de `drive.file`) para eliminar la alerta *"Aplicación no verificada"* y el tope de 100 usuarios de prueba.

---

## 6. Qué Necesitas para Publicarla (Web + Google Play Store)

### Vía A: Publicación en Dominio Web Propio (PWA Gratuita)
1. **Dominio y Hosting de bajo coste:**
   * Dominio `.app` o `.es` (~10–15 €/año) conectado detrás de **Cloudflare** (DNS, SSL, protección DDoS y caché CDN gratuita).
   * Servidor Node para `server.js`: **Fly.io**, **Render**, **Railway** o **Google Cloud Run** (o Vercel apoyado en Redis/CDN para conservar caché de TMDB).
2. **SEO y Descubribilidad orgánica:**
   * Crear una **portada / landing ligera** (o permitir explorar tendencias antes de mostrar `#drive-gate`), `robots.txt`, `sitemap.xml` y metadatos OpenGraph/Twitter en `index.html` para que quien busque *"alternativa gratuita y privada a TV Time"* encuentre la app.
3. **Notificaciones Web mejoradas (opcional):**
   * Mantener las notificaciones locales actuales del SW como modo base 100% sin servidor, y valorar añadir **Web Push VAPID** si quieres avisos en iOS/Android navegador aunque la pestaña lleve días cerrada.

### Vía B: Publicación Gratuita en Google Play Store (APK / AAB)

#### Elección técnica recomendada para cumplir "Notificaciones + Drive funcionando bien":
* **Opción 1 — TWA (Trusted Web Activity con Bubblewrap):** Envuelve la PWA en un `.aab`. Muy rápido de mantener, pero `periodicsync` sigue dependiendo de Chrome y el login de Google Drive por popup dentro de Custom Tabs puede requerir ajustes.
* **Opción 2 — Capacitor (Recomendada para tu objetivo):** Empaqueta tu misma web (`index.html`, `styles.css`, `app.js`, etc.) dentro de un contenedor Android nativo con plugins puntuales para:
  1. **Notificaciones locales nativas exactas (`@capacitor/local-notifications`):** Programan alarmas en Android (`AlarmManager`) para los estrenos de tu biblioteca **sin depender de Chrome ni de un servidor push de pago**, funcionando incluso con la app cerrada y sin internet.
  2. **Google Sign-In nativo para Drive (`drive.file`):** El usuario pulsa *Conectar con Google*, elige su cuenta en el selector nativo del sistema Android y obtiene el token para `drive-service.js` **sin popups bloqueados ni cierres de WebView**.

#### Requisitos de Google Play Console (App Gratuita)
1. **Cuenta de Desarrollador Google Play:** Pago único de **25 USD** y verificación de identidad. (Al ser 100% gratuita y sin compras in-app, **NO necesitas configurar cuenta de comerciante ni Google Play Billing**.)
2. **Prueba cerrada obligatoria (cuentas personales nuevas):** Mínimo **12 testers durante 14 días seguidos** antes de pasar a producción.
3. **Digital Asset Links (`/.well-known/assetlinks.json`):** Obligatorio si usas TWA; si usas Capacitor, debes configurar el *package ID* / SHA-1/SHA-256 en Google Cloud para el cliente OAuth Android de Drive.
4. **Ficha de Play Store, Data Safety y Copyright:**
   * Declarar explícitamente en **Seguridad de los datos (*Data Safety*)** que la app es gratuita, sin anuncios, que consulta TMDB vía proxy y que solo guarda respaldo en el Google Drive personal del usuario si él lo conecta.
   * **Capturas de pantalla libres de Copyright:** No usar pósters o fotogramas reales con derechos de autor en las imágenes promocionales de Play Store (`1080x1920` y gráfico `1024x500`); usar tarjetas con diseños genéricos/propios para evitar rechazos automáticos de propiedad intelectual.
