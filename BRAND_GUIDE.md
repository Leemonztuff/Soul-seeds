# Biblia de Estilo y Brand Guide — *Monster Seed: Reborn*

> **Concepto rector: *Santuario Crepuscular***  
> Un refugio costero al caer la tarde, donde la luz tibia de un farol artesanal convive con el misterio de semillas vivas, alquimia antigua y el pulso sereno del mar.

---

## 1. Personalidad de Marca y Pilares Sensoriales

| Pilar | Significado visual | Aplicación en interfaz |
| --- | --- | --- |
| **Calidez** | Luz de farol, pergamino antiguo, latón cepillado y ámbar miel. | Acentos primarios dorados, tipografía crema cálida, destellos suaves al enfocar o confirmar acciones. |
| **Misterio** | Crepúsculo marino, bosque en penumbra, aguas lunares y cristal arcano. | Superficies oscuras traslúcidas con profundidad atmosférica, tonos teal lunar y amatista velada para mutaciones y magia. |
| **Tranquilidad** | Respiración visual, jerarquía limpia, movimiento sin estridencias. | Regla 60-30-10, filetes finos (`1px`), cero saturación innecesaria, curvas de desaceleración suaves (`220ms`) y HUD no intrusivo sobre el mundo 3D. |

---

## 2. Paleta Oficial — *Crepúsculo & Ámbar*

Diseñada para mantener **contraste WCAG AA ($\ge 4.5:1$)** sin negros puros (`#000000`) ni neones agresivos.

### 60% — Lienzos Oscuros y Profundidad (Calma Nocturna)

| Token CSS | Hex / Valor | Rol |
| --- | --- | --- |
| `--ui-obsidian` | `#11181B` | Abismo marino cálido; fondo base de carga y velos de enfoque. |
| `--ui-surface` | `#192428` | Pizarra de bosque profundo (`92%` opacidad con blur en flotantes); cuerpo principal de paneles y HUD. |
| `--ui-surface-elevated` | `#223036` | Tarjetas secundarias, filas interactivas y botones neutros en reposo. |
| `--ui-surface-inset` | `#141D21` | Tablas de atributos, registros de combate e historial. |

### 30% — Superficies Textuales y Filetes (Pergamino y Latón)

| Token CSS | Hex / Valor | Rol |
| --- | --- | --- |
| `--ui-cream` | `#F2E9D8` | Marfil pergamino cálido; texto principal y encabezados (~11.5:1 sobre `--ui-surface`). |
| `--ui-mist` | `#C5BFB0` | Lino al atardecer; descripciones, subtítulos y texto secundario (~7.2:1 sobre `--ui-surface`). |
| `--ui-muted` | `#8E9694` | Liquen suave; metadatos terciarios, placeholders y estados bloqueados. |
| `--ui-border` | `rgba(229, 198, 138, 0.20)` | Filete de latón tenue (`1px`) para delimitar sin peso visual. |
| `--ui-border-strong` | `rgba(229, 198, 138, 0.44)` | Contorno de foco, panel activo y botones destacados. |

### 10% — Acentos Emocionales y Semánticos

| Token CSS | Hex / Valor | Rol |
| --- | --- | --- |
| `--ui-amber` | `#E5A95C` | Luz de farol / oro antiguo; CTA principal, hablante de diálogo, moneda y pestaña activa. |
| `--ui-amber-deep` | `#B87638` | Bronce cálido; borde cálido y estado presionado. |
| `--ui-amber-ink` | `#16120D` | Tinta oscura de alto contraste sobre botones `--ui-amber` ($\ge 8:1$). |
| `--ui-sage` | `#5D9B84` | Musgo sereno; vida/PV, afinidad *Sylva*, confirmaciones y estado óptimo. |
| `--ui-teal` | `#5C96AD` | Agua lunar; energía/PM, afinidad *Aqua*, habilidades mágicas y flujo de incubación. |
| `--ui-coral` | `#C96A58` | Terracota tibia; combate, afinidad *Ignis*, ataque físico y alertas suaves. |
| `--ui-plum` | `#8D6FA3` | Amatista velada; mutaciones excepcionales, rareza y energía arcana. |

> **Regla de accesibilidad:** Ningún estado crítico depende solo del color; siempre se acompaña de etiqueta breve o icono geométrico claro.

---

## 3. Sistema Tipográfico (Regla 2 + 1)

| Rol | Familia | Uso |
| --- | --- | --- |
| **Display & Grimorio** | **Fraunces** (`600`, `700`) | Título de marca, encabezados de pantallas (`h1`, `h2`) y nombres de zona en título. |
| **Interfaz & Lectura** | **Plus Jakarta Sans** (`400`, `500`, `600`, `700`) | Botones, diálogos, descripciones, pestañas y listas táctiles. |
| **Cifras & Métricas** | **JetBrains Mono** (`400`, `600`) | `tabular-nums` obligatorio en PV, PM, oro, nivel, temperaturas, coordenadas y tablas comparativas. |

- **Compensación en fondo oscuro:** El texto crema sobre pizarra usa suavizado antialias y tracking sutil (`+0.01em` en microetiquetas) para lectura descansada.
- **Sin ruido tipográfico:** Se prohíben encabezados tipo código (`//`), mayúsculas gritadas en bloques largos o marcas de agua fantasma.

---

## 4. Geometría, Superficies y Profundidad

- **Radios anidados coherentes:**
  - Contenedores y paneles: `18px` (`--ui-radius-panel`)
  - Tarjetas y filas internas: `12px` (`--ui-radius-card`)
  - Botones e inputs: `10px` (`--ui-radius-control`)
- **Cristal ahumado cálido:** Paneles con `backdrop-filter: blur(16px)`, borde único `1px solid var(--ui-border)` y sombra atmosférica suave (`0 18px 48px rgba(7, 12, 14, 0.45)`).
- **Respiración sobre cajas:** En lugar de anidar marcos gruesos dentro de marcos, se separa la información con aire (`gap`), divisores hairline (`1px`) y contraste sutil entre `--ui-surface` y `--ui-surface-elevated`.
- **Metadatos limpios:** Las etiquetas informativas se muestran como texto fluido separado por `·`, reservando insignias compactas únicamente para afinidad elemental, tipo de daño o controles interactivos.

---

## 5. Movimiento y Dinamismo

Todo movimiento busca sentirse orgánico, táctil y tranquilo:

- **Curva maestra:** `cubic-bezier(0.16, 1, 0.3, 1)` (entrada ágil, asentamiento sedoso).
- **Solo propiedades GPU:** Únicamente `transform`, `opacity` y `filter` en animaciones; `width` solo en barras de progreso (`260ms`).
- **Coreografía de interfaz:**
  - **Modales y hojas:** Entran con ligero deslizamiento ascendente (`10px → 0`) y desvanecimiento (`220ms`).
  - **Botón contextual de mundo y diálogos:** Aparecen flotando desde la base sin invadir el centro del escenario 3D.
  - **Microinteracción táctil:** Respuesta inmediata al tocar (`scale(0.97)` en `:active`) y leve realce cálido en `:hover`.
  - **Respeto por accesibilidad:** Bajo `@media (prefers-reduced-motion: reduce)`, todas las transiciones se reducen a instantáneas o desvanecimientos mínimos.

---

## 6. Iconografía y Ergonomía Táctil

- **Trazo limpio:** Iconos SVG de trazo `1.85px` redondeado en `currentColor`, heredando el tono cálido del contexto (`--ui-amber` o `--ui-cream`).
- **HUD invisible al explorar:** En mundo abierto, los paneles ocupan las esquinas y el borde inferior; la interacción con NPCs y puntos de interés emerge contextualmente sobre la barra inferior y el diálogo deja el mundo 3D totalmente nítido y visible.
- **Zonas táctiles:** Todos los botones interactivos garantizan un mínimo de `44px` de altura/ancho en móvil, respetando `env(safe-area-inset-*)` en vertical y horizontal.
