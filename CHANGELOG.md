# CHANGELOG.md — Fawndell: Auditoría, Remediación y Profundización Procedural (Fases 0–5)

## Resumen ejecutivo
Transformación completa del proyecto **Fawndell** (Vite + TypeScript + Three.js, 100 % procedural sin assets externos salvo `Pixelify Sans`) desde su línea base de Fase 0 (`AUDIT.md`) hasta un motor voxel/pixel-art 3D coherente bajo paleta fija de 64 colores, mallas cerradas validadas y generación procedural ampliada.

---

## Comparativa Antes (Fase 0) vs Después (Fase 5)

| Métrica / Aspecto | Fase 0 (`AUDIT.md`) | Fase 5 (Estado Final) |
|---|---|---|
| **Colores por cuadro real** | `5,634` colores distintos | `≤ 63` colores exactos de `PALETTE_64[0..62]` (`100 %` cuantizado en LUT 3D `64³` OKLab + Bayer 4×4) |
| **Literales de color fuera de `palette.ts`** | `207` literales `#hex` / `rgba()` | `0` literales en código ni CSS (solo `PALETTE_64`, `--c0..c62`, y roles semánticos) |
| **Índice reservado `63`** | N/A | Nunca usado ni emitido (`9` reservado solo para UI/contornos `#000000`) |
| **Mallas `THREE.DoubleSide`** | `25` mallas / `InstancedMesh` | `0` (`0` ocurrencias de `DoubleSide`; tarjetas bifaciales con 2 caras opuestas reales) |
| **Errores de malla abierta / UVs fuera de rango** | `29` errores de cabaña + UVs fuera de `[0,1]` en rocas, árboles y río | `0` aristas abiertas en todos los sólidos cerrados, `0` UVs fuera de `[0,1]`, `0` triángulos degenerados |
| **Densidad de texels en terreno y props** | Terreno `7.1 px/u` vs props `13.9 px/u` (mixels) | `16 texels/u` unificados en terreno (chunks `8×8` con heightmap bilineal), agua, props, cabaña y sprites |
| **Sangrado / shimmer en sprites 2D y HUD** | Atlas `256×256` sin margen, `16×16` sin extrusión, escalas CSS fraccionarias | Atlas `512×512` con `2 px` gutter + extrusión + inset `0.5 px`; sprites `20×20` (`16×16` + extrusión `1 px` + margen `1 px`); HUD 9-slice sin `rounded-full` ni gradientes; snapping a `1/16 u` |
| **Draw calls / Triángulos (cámara principal)** | `~117+` llamadas (`65` solo en cabaña), `~97,462` tris | `186` llamadas totales con mucha mayor densidad de props/fauna/cascada, `~105,026` tris (`≤ 250` llamadas, `≤ 400k` tris en barrido 360°) |
| **Warnings en consola** | `4` warnings (`toNonIndexed`) | `0` errores y `0` warnings en gameplay y Laboratorio |

---

## Cambios por Fase

### Fase 0 — Auditoría y validador (`AUDIT.md`, `src/core/validateGeometry.ts`)
- Se implementó `validateGeometry` y `validateObject3D` verificando topología cerrada (`100 %` aristas con `2` caras), volumen firmado positivo, orientación de normales, ausencia de triángulos degenerados, rangos UV `[0,1]`, pivote base en `minY`, y prohibición de `DoubleSide`.
- Se documentó la línea base completa en `/AUDIT.md`.

### Fase 1 — Migración total a la paleta fija de 64 colores (`src/core/palette.ts`, `src/render/pipeline.ts`)
- Definición estricta de `PALETTE_64` (`0..62` activos, `63` reservado, `9` `#000000` exclusivo de UI/contornos).
- Generación de LUT 3D perceptual `64³` en espacio OKLab (`buildOklabLut64`), `SHADOW_LUT[64]` desplazado hacia violeta/ciruela y `BAYER_GAP_MIXES` (`4` mezclas Bayer 4×4 para pasos tonales intermedios).
- Paso final en `pipeline.ts` que cuantiza el renderizado completo del mundo a `PALETTE_64[0..62]` mediante shader con Bayer 4×4, eliminando los `5,634` colores continuos.
- Migración completa de `src/index.css`, `src/game/hud.ts`, `src/gen/sky.ts`, `src/render/water.ts`, `src/gen/textures.ts`, `src/gen/sprites.ts`, `src/gen/props.ts`, `src/gen/particles.ts`, `src/gen/vegetation.ts` y `src/lab/lab.ts` a tokens `--c*` y `ROLES`/`RAMPS`.

### Fase 2 — Geometría 3D limpia y sólidos cerrados
- **`src/core/geometry.ts`**: constructores reutilizables de cajas, prismas, conos, cilindros soldados y tarjetas de vegetación bifaciales cerradas (`makeTwoSidedCardGeometry`) sin `DoubleSide`.
- **`src/gen/buildings.ts`**: cabaña reconstruida modularmente a escala `7×5` con techo abovedado de 10 segmentos con espesor y alero real, hastiales sólidos con volumen positivo, zócalo con faldón, puerta y ventanas remetidas con marco/alféizar, chimenea, buhardilla y faroles fusionados por material.
- **`src/gen/terrain.ts`**: heightmap bilineal como fuente única de verdad, chunks `8×8` con vértices compartidos, faldón perimetral y textura `16 px/u`.
- **`src/gen/vegetation.ts` & `src/gen/particles.ts`**: `boundingSphere` expandida sobre todas las instancias para evitar culling prematuro en rotaciones de 360°.

### Fase 3 — Texturas, sprites 2D y HUD pixel-perfect
- **`src/gen/textures.ts`**: atlas `512×512` con `2 px` de separación, `1 px` de extrusión de borde e inset de medio texel en UVs (`getTileUV`).
- **`src/core/pixelcanvas.ts`**: `selectiveOutline()` corregido a 8 vecinos y rasterizado estricto por índices de paleta.
- **`src/gen/sprites.ts`**: spritesheets con celdas `20×20` (`16×16` + `1 px` extrusión + `1 px` margen) y tabla de pivote exacto en pies; billboards en `src/game/loop.ts` con inclinación hacia cámara (`-0.46 rad`) y *snapping* subpíxel a grilla `1/16 u`.
- **`src/game/hud.ts`**: marcos 9-slice procedurales en pixel art, íconos sin escalas fraccionarias y eliminación total de `rounded-full`, gradientes y alfa parcial.

### Fase 4 — Generación procedural profunda
- **Rocas (`src/gen/rocks.ts`)**: `5` familias cerradas (`penasco`, `laja`, `guijarros`, `piedra_rio`, `musgosa`) × `6` variantes (`30` geometrías totales) y corrección de soldadura de costura `-0.000` en `CylinderGeometry`.
- **Vegetación (`src/gen/vegetation.ts`)**: `7` especies arbóreas (`tallSpruce`, `youngPine`, `drySpruce`, `autumnOak`, `pinkCherry`, `birch` × `8` variantes + `lollipop` × `4` variantes), `4` etapas de edad, `4` arbustos, helechos, pasto alto, juncos, `5` flores, `3` hongos, troncos caídos y hojas en `3` tonos.
- **Arquitectura y agua (`src/gen/buildings.ts`, `src/render/water.ts`, `src/gen/terrain.ts`)**: `3` variantes de cabaña (`barrel`, `gable`, `turret`), `5` estructuras exteriores (`createShed`, `createStoneWell`, `createWoodshed`, `createLogBridge`, `createWoodenBench`), cascada de `3` escalones y estelas alrededor de piedras de paso.
- **Props, íconos y partículas (`src/gen/props.ts`, `src/gen/icons.ts`, `src/gen/particles.ts`)**: `13` props sólidos, `3` estados de fogata (`embers`, `normal`, `large`), `44` íconos procedurales `16×16` y `7` sistemas de partículas (`sparks`, `smoke`, `autumnLeaves`, `mist`, `fireflies`, `pollen`, `ripples`).
- **Sprites animados, NPCs y fauna (`src/gen/sprites.ts`, `src/game/loop.ts`)**: muñeco por capas con `4` pieles, `6` tonos de pelo, `3` estilos de pelo, `6` atuendos, `9` animaciones (`idle`, `walk`, `run`, `gather`, `chop`, `mine`, `carry`, `sitFire`, `sleep`), `3` NPCs (`ranger`, `herbalist`, `carpenter`) y `13` especies de fauna (`CRITTER_SPECIES`).

### Fase 5 — Laboratorio procedural, verificación y entrega (`src/lab/lab.ts`)
- Actualización de `/src/lab/lab.ts` a **5 pestañas interactivas**:
  1. `Paleta`: grilla completa de `64` colores, `RAMPS`, previsualización Bayer `4×4` (`BAYER_GAP_MIXES`) y `SHADOW_LUT`.
  2. `Geometría`: visor 3D interactivo orbital con inspección de mallas (cabañas, estructuras, props y `5` familias de rocas), botones de `Wireframe`, `Normales`, `UV Checker`, `BBox + 1u` y métricas de `validateObject3D` en vivo.
  3. `Sprites`: reproductor interactivo de las `9` animaciones del personaje (con selección de dirección `S/N/E/W`, `4` pieles, `3` pelos, `6` atuendos), `3` NPCs y `13` especies de fauna con superposición de `BBox + Pivote`.
  4. `Catálogo`: vista de todas las texturas `512×512` Atlas y los `44` íconos procedurales `16×16`.
  5. `Escena`: accesos directos para abrir la escena viva en horas clave (`07:30`, `10:00`, `15:30`, `17:30`, `22:00`).
