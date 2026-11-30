# Gráfica de Calificaciones de Episodios en la Ficha de Serie

Incorporación de una matriz visual tipo *heatmap* dentro de la pestaña **Información** de la ficha de cada serie para consultar de un vistazo la valoración por episodio y temporada (datos de TMDB), con acceso directo al detalle de cada capítulo y control configurable en **Ajustes** para proteger contra spoilers.

---

## Decisiones Confirmadas y Puntos de Revisión

> [!IMPORTANT]
> Este plan recoge tus preferencias confirmadas para la ubicación, el formato visual, la interacción y el control de privacidad en **Ajustes**. Si deseas ajustar algún matiz antes de empezar a programar, indícalo en la revisión.

- **Ubicación confirmada**: Sección dedicada dentro de la pestaña **Información** de la ficha de la serie (solo visible para series, oculta en películas).
- **Visualización confirmada**: Matriz *heatmap* organizada por **temporada × episodio**, codificada por rangos de puntuación (`0–10`) con numeración tabular.
- **Interacción confirmada**: Al pasar el cursor o tocar una celda se muestra el detalle rápido del episodio (código, título, nota y número de votos) y al pulsar se abre directamente el modal completo del episodio.
- **Comportamiento anti-spoilers confirmado**: Se añade una preferencia específica en **Ajustes** (dentro del bloque de visualización e interfaz, junto al modo sin spoilers) para decidir cómo actúa el modo sin spoilers sobre la gráfica.
- **Valor por defecto recomendado en Ajustes**: Cuando el usuario tenga activo el modo sin spoilers, el nuevo ajuste propondrá por defecto **«Ocultar títulos, pero mostrar notas»** (permite apreciar la curva de calidad de la serie sin desvelar nombres ni tramas, con opción alternativa de ocultar también la nota o mostrar toda la gráfica sin restricciones).

---

### 1. Visión General y Concepto Central

- **Qué resuelve**: Actualmente la ficha de una serie muestra la nota global de TMDB y la nota personal, pero no permite detectar qué temporadas brillan, dónde hay episodios cumbre o si una serie decae en su tramo final sin abrir cada temporada una por una.
- **Audiencia y contexto de uso**: Personas que siguen series o deciden si empezar/retomar una nueva desde su ficha, tanto en móvil (uso táctil con una mano) como en escritorio.
- **Valor principal**: Convierte las valoraciones por episodio en un mapa cromático legible de inmediato, respetando la estética oscura de la app, sus temas desbloqueables y las preferencias de privacidad frente a spoilers.

---

### 2. Experiencia de Usuario y Diseño Visual

#### Flujos Principales de Usuario

1. **Carga progresiva sin bloquear la ficha**:
   - Al abrir la ficha de una serie, el bloque superior (hero, nota personal, descripción y tráiler) se pinta al instante como hasta ahora.
   - La sección **Calificaciones por episodio** aparece en la pestaña **Información** (debajo de **Descripción** / **Tráiler** y antes de **Dónde ver** / **Reparto**) mostrando un estado de carga ligero mientras se recuperan las temporadas que aún no estaban en caché.
2. **Lectura del Heatmap y Resumen Cuantitativo**:
   - La cabecera de la sección presenta el título y una línea de métricas limpias sin cápsulas decorativas (por ejemplo: promedio de episodios, episodio mejor valorado y total de capítulos puntuados, separados por `·` con `tabular-nums`).
   - Debajo se muestra la matriz con columnas de temporadas (`T1`, `T2`, ...) y filas de episodios (`E1`, `E2`, ...) o desplazamiento horizontal suave en pantallas estrechas si la serie tiene muchas temporadas.
   - Cada celda muestra la nota (`8.7`) centrada sobre un tono semántico discreto acorde a su tramo de calidad, más una marca sutil en esquina si el episodio ya fue visto por el usuario.
   - Si la serie tiene episodios especiales (temporada `0`), se respeta la preferencia global de incluir o excluir especiales.
3. **Inspección rápida y apertura del episodio**:
   - **En escritorio (hover/foco) y móvil (primer toque o barra de inspección)**: Se actualiza un panel compacto de detalle justo encima o debajo de la matriz (y tooltip accesible) con `S03E09 · Título del episodio · ★ 9.4 (1.2k votos)` más el botón/acción de abrir.
   - **Al pulsar la celda**: Abre el modal de episodio correspondiente con navegación anterior/siguiente entre capítulos de esa temporada y controles de visto/saltado.
4. **Control de Spoilers desde Ajustes**:
   - En **Ajustes → Visualización e interfaz** se añade un selector claro vinculado al modo sin spoilers: **«Gráfica de calificaciones sin spoilers»** con tres modos:
     1. *Mostrar notas y ocultar títulos* (recomendado por defecto).
     2. *Ocultar notas y títulos no vistos* (celda neutra difuminada/bloqueada hasta consumir el capítulo).
     3. *Mostrar gráfica completa* (ignora el ocultamiento de spoilers en la matriz).
5. **Estados Vacíos y de Error**:
   - Series sin votos en TMDB o pendientes de estreno: mensaje limpio indicando que aún no hay suficientes calificaciones de episodios.
   - Fallo puntual de red: estado discreto con botón **«Reintentar»** sin afectar el resto de la ficha.

#### Identidad Visual, Jerarquía y Ergonomía

- **Dirección estética**: Integración nativa con el lenguaje *dark-first* de la app (`--tvst-bg`, `--tvst-surface`, `--tvst-surface-elevated`, `--tvst-border`), adaptándose automáticamente a los temas desbloqueables (`oled`, `cinema`, `neon`, `imperial`, etc.) usando las variables CSS existentes.
- **Disciplina de color (60-30-10 y accesibilidad)**:
  - Fondo neutro del contenedor integrado sin anidar tarjetas gruesas ni bordes laterales de acento; separación mediante espacio y divisores sutiles (`1px solid var(--tvst-border)`).
  - Escala cromática por tramos de nota con contraste legible AA sobre texto blanco/claro u oscuro según luminancia de celda, acompañada de leyenda compacta de rangos y etiquetas numéricas explícitas (nunca comunicar estado solo por color).
  - Tramos sugeridos (inspirados en la convención familiar de mapas de series, suavizados para pantalla OLED):
    - `≥ 9.0`: Oro / acento destacado o esmeralda brillante (obra maestra).
    - `8.0 – 8.9`: Verde medio (muy bueno).
    - `7.0 – 7.9`: Verde oliva / ámbar suave (bueno).
    - `6.0 – 6.9`: Ámbar cálido (irregular).
    - `< 6.0`: Coral / rojo apagado (bajo).
    - Sin datos / futuro / oculto por spoilers: Superficie neutra apagada con `—` o símbolo de bloqueo discreto.
- **Tipografía y ritmo espacial**:
  - Misma familia tipográfica de la aplicación, pesos máximo `400` y `600/700`, con `font-variant-numeric: tabular-nums` en todas las notas, códigos de episodio y promedios.
  - Celdas en móvil dimensionadas para toque cómodo (mínimo `40–44 px` de área interactiva en modo táctil o desplazamiento horizontal fluido sin compresión ilegible) y foco visible con teclado (`focus-visible`).

---

### 3. Decisiones de Producto y Compromisos (Trade-Offs)

- **Fuente de datos de calificación (TMDB)**:
  - *Enfoque elegido*: Utilizar `vote_average` y `vote_count` que ya devuelve la API de temporadas de TMDB por cada episodio, ampliando la caché local de temporadas para conservar ambos campos.
  - *Por qué*: Evita depender de APIs externas adicionales o claves extra (como OMDb/IMDb), funciona tras el proxy existente sin cambios de infraestructura y aprovecha la carga por lotes ya implementada para series largas.
  - *Alternativas descartadas*: Consultar fuentes externas por episodio aumentaría latencia, límites de cuota y complejidad de emparejamiento de IDs.

- **Actualización transparente de la caché existente**:
  - *Enfoque elegido*: Detectar si una temporada almacenada en caché local carece del campo de calificación y refrescar solo esa serie/temporada en segundo plano, evitando invalidar de golpe toda la caché de timelines.
  - *Por qué*: Las cachés previas recortaban el payload dejando solo título, sinopsis, fecha e imagen; refrescar bajo demanda al abrir la ficha mantiene la app rápida sin perder datos offline previos.

- **Orientación de la matriz (Temporadas en columnas × Episodios en filas)**:
  - *Enfoque elegido*: Eje horizontal para temporadas (`T1`, `T2`, `T3`...) y eje vertical para número de episodio (`1`, `2`, `3`...), con scroll horizontal si hay muchas temporadas y leyenda + barra de resumen fijas fuera del área de scroll.
  - *Por qué*: Se adapta naturalmente tanto al ancho de un móvil en vertical (scroll vertical natural para series de 20+ episodios por temporada y horizontal ligero para varias temporadas) como al ancho completo de escritorio en modales amplios.
  - *Alternativas descartadas*: Poner todos los episodios en horizontal obligaría a un scroll interminable en series de 8–10 temporadas.

- **Acceso al modal de episodio en series fuera de biblioteca**:
  - *Enfoque elegido*: Permitir abrir el modal de episodio usando los datos cargados en la ficha seleccionada aunque el usuario todavía no haya añadido la serie a su biblioteca (ocultando o invitando a añadir si intenta marcar como visto).
  - *Por qué*: Si el usuario descubre una serie desde Explorar o Recomendaciones y toca una celda de su gráfica, esperar que funcione evita clics muertos.

---

### 4. Arquitectura Técnica y Estrategia de Datos *(Referencia Técnica)*

#### Diagrama de Componentes y Flujo de Datos

```text
┌────────────────────────────────────────────────────────────────────────────┐
│                     Ficha de Serie (Pestaña Información)                   │
│                                                                            │
│  ┌──────────────────────┐    ┌──────────────────────────────────────────┐  │
│  │ Resumen y Métricas   │    │ Ajustes (Preferencias de Usuario)        │  │
│  │ Promedio · Pico · N  │    │ spoilerFree + episodeChartSpoilerMode    │  │
│  └──────────┬───────────┘    └────────────────────┬─────────────────────┘  │
│             │                                     │                        │
│             ▼                                     ▼                        │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │ Matriz Heatmap de Calificaciones (Temporadas × Episodios)            │  │
│  │  • Celdas interactivas <button> con nota tabular y marca de visto    │  │
│  │  • Barra de inspección rápida (código, título, nota, votos)          │  │
│  │  • Leyenda de rangos cromáticos y estado de carga / vacío / error    │  │
│  └──────────────────────────┬───────────────────────────┬───────────────┘  │
└─────────────────────────────┼───────────────────────────┼──────────────────┘
                              │                           │
            hover / foco      │                           │ click / tap
                              ▼                           ▼
               ┌──────────────────────────┐  ┌────────────────────────────┐
               │ Inspector Inline / Tooltip│  │ Modal de Episodio          │
               │ (respeta spoiler mode)   │  │ (sinopsis, visto, nav T)   │
               └──────────────────────────┘  └────────────────────────────┘
                              ▲
                              │ Datos normalizados por episodio
┌─────────────────────────────┴──────────────────────────────────────────────┐
│ Servicio de Datos de Temporadas & Caché Híbrida (Memoria + IndexedDB)      │
│  1. Lee episodios en memoria / caché de temporadas                         │
│  2. Si falta vote_average, solicita lote de temporadas faltantes a TMDB    │
│  3. Conserva vote_average y vote_count en el payload reducido de caché     │
└────────────────────────────────────────────────────────────────────────────┘
```

#### Modelo de Datos y Estado

- **Extensión de episodio en caché y memoria**:
  - Cada episodio normalizado incorpora `vote_average` (número `0–10`, `0` o `null` si no puntuado) y `vote_count` (entero de votos).
  - La función de reducción de caché de temporadas conserva ambos atributos para evitar perder las notas al guardar en IndexedDB.
  - Al consultar temporadas ya guardadas previamente sin estos atributos, el cargador detecta que el campo es `undefined` y fuerza su actualización desde TMDB.
- **Nueva preferencia persistente (`preferences`)**:
  - Campo `episodeChartSpoilerMode` con valores válidos `'hide_titles'` (por defecto), `'hide_all'` y `'show_all'`, normalizado al cargar/guardar y sincronizado automáticamente con Drive como el resto de preferencias.
- **Estado transitorio en memoria de la ficha**:
  - Estado de carga / error del bloque de gráfica por serie abierta y referencia del episodio actualmente inspeccionado (para actualizar la barra de detalle rápido sin re-renderizar toda la pestaña).

#### Mapeo de Interacciones y Manejadores

1. **Apertura de ficha de serie**:
   - Dispara la renderización inmediata de la pestaña **Información** con el contenedor de la gráfica en estado inicial (si ya están cacheados todos los episodios con nota, se pinta de inmediato; si no, muestra un esqueleto limpio y lanza la carga por lotes en segundo plano).
   - Al llegar las temporadas, actualiza únicamente el contenedor de la gráfica si la serie sigue seleccionada en el modal.
2. **Cambio de filtro de especiales o estado visto**:
   - Si el usuario marca/desmarca episodios desde el modal de episodio o cambia la preferencia de especiales, la matriz actualiza los indicadores de capítulos vistos y el resumen sin perder la posición de scroll.
3. **Inspección y apertura de episodio**:
   - `pointerenter` / `focus` sobre cualquier celda actualiza la barra de inspección rápida respetando el modo anti-spoilers elegido.
   - `click` sobre una celda evaluada invoca la apertura del modal de episodio pasando el contexto de la serie actual (tanto si está en la biblioteca como si es una serie consultada desde fuera de ella).
4. **Cambio de preferencia en Ajustes**:
   - Selector en **Ajustes → Visualización e interfaz** (visible siempre o con indicación clara de que aplica cuando **Modo sin spoilers** está activo) que persiste el cambio al instante y refresca la ficha si estuviera abierta.
