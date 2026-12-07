# AUDIT.md — Auditoría Técnica de Sistemas Procedurales (Fase 0 y Plan de Validación)

**Proyecto:** Fawndell (Vite + TypeScript + Three.js, retrato 9:16, 100 % procedural sin assets externos salvo la fuente `Pixelify Sans`)  
**Propósito:** Documentar el inventario exhaustivo de todos los sistemas generadores procedurales, el plan formal de validación para geometría 3D y sprites 2D, y el registro detallado de defectos (tanto la línea base inicial de Fase 0 como las observaciones técnicas verificadas sobre el estado actual del repositorio).

---

## 1. Resumen de línea base y métricas de verificación

| Métrica | Línea base inicial (Fase 0) | Estado verificado actual (post-auditoría) | Objetivo |
|---|---|---|---|
| Resolución interna 3D | `420 × 844 px` | `420 × 844 px` (clamp `210..480` ancho, `NearestFilter`) | `≈ 420 px` ancho, sin AA |
| Colores reales por cuadro (WebGL) | `5,634` colores distintos | `30–52` colores (`0` píxeles fuera de `PALETTE_64[0..62]`) | `≤ 63` (índice `63` reservado) |
| Literales de color fuera de `palette.ts` | `207` literales (`#hex`/`rgba`/`0x`) | `0` literales (verificado en `palette.test.ts`) | `0` |
| Usos de `THREE.DoubleSide` | `25` mallas / `InstancedMesh` | `0` (verificado en `geometry.test.ts`) | `0` |
| Errores de malla cerrada en cabaña / sólidos | `29` defectos (hastiales planos, techo abierto) | `0` en sólidos cerrados (`openEdges = 0`, `signedVolume > 0`) | `0` |
| Densidad de texels terreno vs props | `7.1 px/u` vs `13.9 px/u` (mixels) | `16 px/u` unificados (`TEXELS_PER_UNIT = 16`) | `16 px/u` |
| Draw calls / Triángulos en escena | `~117+` calls / `~97,462` tris | `183–201` calls / `102,546–104,960` tris en giro 360° | `≤ 250` calls / `≤ 400k` tris |
| Warnings / Errores en consola | `4` warnings (`toNonIndexed`) | `0` errores, `0` warnings de aplicación | `0` |

---

## 2. Inventario completo de sistemas generadores procedurales

Todos los módulos debajo de `src/` generan datos geométricos, rasterizados, cromáticos y de iluminación de forma determinista mediante semillas derivadas de `state.seed` (`101` por defecto).

### 2.1 Núcleo matemático, paleta, rasterizado y constructores geométricos (`src/core/`)

| Archivo | Función / Clase | Parámetros | Semilla | Salida / Responsabilidad |
|---|---|---|---|---|
| `src/core/rng.ts` | `mulberry32` | `(seed)` | `seed` | PRNG determinista de 32 bits (`() => number`) |
| `src/core/rng.ts` | `hash1i`, `hash2i`, `hash3i`, `hash2f`, `hash3f` | Coordenadas enteras + `seed` | `seed` | Hashes deterministas para ruido y variación por instancia |
| `src/core/rng.ts` | `randRange`, `randInt`, `pick`, `poissonDisc` | `(rng, min, max)`, `(seed, minX..maxY, radius, k)` | `seed` / `rng` | Muestreo Bridson Poisson-disc 2D para bosques, rocas y detalles |
| `src/core/noise.ts` | `valueNoise2`, `valueNoise2Periodic`, `valueNoise3`, `simplex2` | `(x, y, [z], [period], seed)` | `seed` | Ruido continuo y periódico tileable |
| `src/core/noise.ts` | `fbm2`, `fbm2Periodic`, `fbm3`, `worley2`, `worley2Periodic`, `domainWarp2` | `(x, y, seed, octaves, period, jitter)` | `seed` | FBM, Voronoi celular periódico (tejas/piedra) y domain warp |
| `src/core/color.ts` | `hexToRgb`, `srgbChannelToLinear`, `linearChannelToSrgb`, `rgbToOklab`, `oklabDistSq` | Canales sRGB / hex / `OKLab` | N/A | Conversión perceptual sRGB ↔ Linear ↔ OKLab sin literales de color |
| `src/core/palette.ts` | `PALETTE_64`, `RAMPS`, `ROLES`, `BAYER_GAP_MIXES` | Índices `0..62` (`9` negro UI, `63` reservado) | N/A | Única fuente autorizada de color en todo el proyecto |
| `src/core/palette.ts` | `nearestPaletteIndexOKLab`, `generateShadowLutOKLab`, `buildOKLabLut64`, `createOKLabLut3DTexture`, `applyCssPaletteVars` | `(r8, g8, b8, allowBlack9)`, `(allowBlack9InWorld)` | N/A | LUT 3D perceptual `64³` OKLab, `SHADOW_LUT[64]` frío índigo y variables CSS `--c0..c62` |
| `src/core/pixelcanvas.ts` | `PixelCanvas`, `BAYER_4X4`, `BAYER_8X8`, `computeHalfTexelInsetUVs` | `(width, height, defaultRamp)` | `seed` en `blob()` / `jitterRamp()` | Buffer indexado (`Uint8Array`), `setPx`, `rect`, `line`, `ellipse`, `fillPolygon`, `blob`, `stampExtruded`, `floodFill`, `selectiveOutline` (8-vecinos), `ditherPair`, `toTexture()` |
| `src/core/geometry.ts` | `toCleanNonIndexed`, `mergeCleanGeometries`, `applyBoxWorldUVs`, `createBoxSolid` | Dimensiones, `texelsPerUnit = 16`, `pivotAtBase` | N/A | Mallas sólidas limpias con UVs proporcionales a `16 px/u` |
| `src/core/geometry.ts` | `makeTwoSidedCardGeometry`, `makeCrossedCardGeometry` | `(width, height, options)` | N/A | Cartas bifaciales cerradas por duplicación de cara opuesta (sin `DoubleSide`) |
| `src/core/geometry.ts` | `buildClosedPrismXY`, `buildBarrelRoofShell`, `buildWallWithOpenings`, `computeInstancedBounds` | Polígono 2D, espesor, segmentos, vanos | N/A | Sólidos arquitectónicos manifold cerrados + cálculo exacto de `boundingSphere` en `InstancedMesh` |
| `src/core/validateGeometry.ts` | `validateGeometry`, `validateObject3D` | `(geo/root, GeometryValidationSpec)` | N/A | Validador topológico de aristas, volumen firmado, normales, UVs, NaNs y `DoubleSide` |

---

### 2.2 Generadores de texturas y atlas (`src/gen/textures.ts`)

Función maestra: `generateAllTextureTiles(seed)` y `generateAllTextures(seed)`.  
Empaqueta **32 tiles** en un único atlas **`512×512`** (`1 px` extrusión de borde + `2 px` de separación *gutter* + UVs con inset de medio texel), además de texturas individuales con `NearestFilter`, `generateMipmaps = false`, `anisotropy = 1` y `toonGradient` (`DataTexture` 4 pasos).

| Tile / Asset | Generador interno | Tamaño | Semilla derivada | Uso |
|---|---|---|---|---|
| `grass0`, `grass1`, `grass2` | `makeGrassTile` | `32×32` | `seed+11`, `seed+22`, `seed+33` | Suelo de pasto otoñal tileable con dither |
| `dirt`, `flagstone`, `stoneWall` | `makeDirtTile`, `makeFlagstoneTile`, `makeStoneWallTile` | `32×32` | `seed+44`, `seed+55`, `seed+66` | Caminos, losas y zócalos/muros de ribera |
| `tiles`, `slateRoof` | `makeRoofTiles`, `makeSlateRoofTiles` | `32×32` | `seed+77`, `seed+79` | Tejas naranja-rojizas y pizarra para variantes de cabaña |
| `wood`, `crateX`, `bark`, `birchBark` | `makeWoodTile`, `makeBarkTile`, `makeBirchBarkTile` | `32×32` / `16×16` | `seed+88/99/101/105` | Tablones, cajas, corteza oscura y abedul blanco |
| `rockTop`, `rockSide`, `riverBed` | `makeRockTile`, `makeRiverBedTile` | `16×16` / `32×32` | `seed+112/123/134` | Caras de roca y lecho del río |
| `waterWaves`, `waterFlow`, `foamMask` | `makeWaterWavesTile`, `makeWaterFlowTile`, `makeFoamMaskTile` | `32×32` | `seed+145/156/167` | Animación de olas, flujo y espuma |
| `pineNeedle`, `leafClusterYellow/Orange/Pink` | `makePineNeedleCard`, `makeLeafClusterCard` | `16×16` / `24×24` | `seed+178/189/190/191` | Cartas de hojas para coníferas y caducifolios |
| `fernFrond`, `reedFrond`, `tallGrassCard`, `ivyCard` | `makeFernFrondCard`, `makeReedCard`, `makeTallGrassCard`, `makeIvyCard` | `24×24` / `16×16` | `seed+201/205/209/212` | Helechos, juncos, pasto alto e hiedra de cabaña |
| `fallenLeaf`, `fallenLeafYellow`, `fallenLeafPink` | `makeDecalLeaf` | `16×16` | `seed+223/227/231` | Hojas caídas en 3 tonos otoñales |
| `campfireGlow`, `spark`, `star` | `makeCampfireGlowDecal`, `makeSparkDecal`, `makeStarDecal` | `32×32` / `8×8` | Determinista sin RNG | Resplandor de fogata, partículas y cielo estrellado |

---

### 2.3 Generadores de sprites 2D, íconos y HUD (`src/gen/`)

| Archivo | Función | Parámetros | Semilla | Salida |
|---|---|---|---|---|
| `src/gen/sprites.ts` | `defaultCharacterParams`, `npcCharacterParams` | `(seed)` / `(archetype)` | `state.seed` (`101`) | Configuración *paper-doll*: `4` pieles (`SKIN_RAMPS`), `6` tonos de pelo (`HAIR_RAMPS`), `3` estilos de pelo (`bowl`, `parted`, `tuft`), `6` atuendos (`OUTFIT_RAMPS`), `3` NPCs (`ranger`, `herbalist`, `carpenter`) |
| `src/gen/sprites.ts` | `buildCharacterSheetData`, `generateCharacterSpritesheet`, `buildNpcSheetData`, `generateNpcSpritesheet` | `(seed, params)` / `(archetype, seed)` | `101` / `202` / `state.seed+15` | `9` animaciones (`idle(2)`, `walk(6)`, `run(6)`, `gather(4)`, `chop(4)`, `mine(4)`, `carry(3)`, `sitFire(2)`, `sleep(2)`) × `3` direcciones (`S`, `N`, `E`) = `99` cuadros en celdas `20×20` (`16×16` + `1 px` extrusión + `2 px` gutter) + tabla `SpriteFrameMeta` con `bbox` y pivote `(0.5, 0)` + retrato `48×48` |
| `src/gen/sprites.ts` | `buildCritterSheetData`, `generateCritterSpritesheet` | `(kind: CritterKind, seed)` | `777` / `state.seed+5/25/35` | `13` especies de fauna (`fawn`, `deer`, `fox`, `rabbit`, `squirrel`, `birdBlue`, `birdRed`, `duck`, `frog`, `butterflyGold`, `butterflyBlue`, `firefly`, `fish`), `2` cuadros por especie en celdas `20×20` |
| `src/gen/sprites.ts` | `applySpriteFrameUVs` | `(geo, frameMeta, flipX)` | N/A | Mapeo UV exacto con half-texel inset y espejo horizontal opcional |
| `src/gen/props.ts` | `buildFlameSheetData`, `generateFlameSpritesheet` | `(seed = 303)` | `303` / `state.seed+19+30` | `8` cuadros de llama `16×24` empaquetados en celdas `20×28` con `1 px` extrusión + `2 px` gutter |
| `src/gen/icons.ts` | `buildProceduralIconCanvases`, `generateProceduralIcons` | Sin parámetros (re-exportado por `props.ts`) | Determinista | **44 íconos** `16×16` escalados `3×` (`48×48`) en `PALETTE_64[0..62]` con alfa binario |
| `src/gen/hudArt.ts` | `buildAntlerLogoCanvas`, `buildPill9SliceCanvas`, `buildPanel9SliceCanvas`, `buildCircleBtn9SliceCanvas`, `buildSpeechTailCanvas`, `buildTouchCircleCanvas`, `generateHudPixelArt` | `(fillIdx)` en botones circulares | Determinista | Arte pixelado 9-slice del HUD, logo de asta, cola de diálogo y aros táctiles sin CSS `rounded-full` ni gradientes |

---

### 2.4 Generadores 3D, terreno, agua, cielo, partículas y pipeline (`src/gen/`, `src/render/`)

| Archivo | Función | Parámetros | Semilla | Salida |
|---|---|---|---|---|
| `src/gen/rocks.ts` | `createRockFamilyGeometry`, `generateRockCatalog` | `(family, variant, seed, radius)` / `(seed, variantsPerFamily)` | `505` / `seed+var*37` | `5` familias cerradas (`penasco`, `laja`, `guijarros`, `piedra_rio`, `musgosa`) × `6` variantes (`30` geometrías); pivote en `minY ∈ [-0.20, 0.05]` |
| `src/gen/props.ts` | `createNormalColoredRockGeometry` | `(seed, radius)` | Variable | Wrapper hacia `penasco` con colores por normal de paleta |
| `src/gen/props.ts` | `createCampfire`, `createLanternMesh`, `createCrateMesh`, `createGatherableProp`, `createPropMesh` | `(kind: PropKind, seed, genTex)` | `state.seed+19`, `+43..46`, `+idx*17` | Fogata con `3` estados (`embers`, `normal`, `large`) + **13 props sólidos** (`branch`, `stone`, `mushroom`, `stump`, `crate`, `lantern`, `torch`, `barrel`, `bucket`, `sack`, `woodpile`, `workbench`, `axeInStump`) |
| `src/gen/buildings.ts` | `createCabin` | `(seed, genTex, toonMatFactory, variant)` | `state.seed+5` (`106`) | `3` variantes (`barrel`, `gable`, `turret`) a escala `7×5`, muros con vanos reales, techo con espesor y alero, hastiales cerrados, chimenea, buhardilla, faroles e hiedra fusionados por material |
| `src/gen/buildings.ts` | `createShed`, `createStoneWell`, `createWoodshed`, `createLogBridge`, `createWoodenBench` | `(seed/span, genTex, toonMatFactory)` | `state.seed+41/42` | `5` estructuras modulares exteriores todas manifold cerradas (`openEdges = 0`) |
| `src/gen/terrain.ts` | `generateTerrain` | `(seed, genTex, toonMatFactory)` | `state.seed` (`101`) | Mundo `72×72` en grilla `144×144` (`0.5 u/celda`), `4×4` chunks (`18×18 u`) con faldón perimetral, splat `16 px/u` (`1152×1152`), río Catmull-Rom, puente, piedras de paso, cascada de 3 escalones, `wallsMesh` y `bouldersMesh` (`InstancedMesh`) |
| `src/gen/vegetation.ts` | `buildPineVariant`, `buildDrySpruceVariant`, `buildDeciduousVariant`, `buildBushGeometry`, `buildFlowerGeometry`, `buildMushroomSpeciesGeometry`, `generateVegetation` | `(seed, terrain, genTex, toonMatFactory)` | `state.seed+31` (`132`) | `7` especies de árboles (`tallSpruce`, `youngPine`, `drySpruce`, `autumnOak`, `pinkCherry`, `birch` × `8` variantes + `lollipop` × `4`), `4` etapas de edad, `4` arbustos, helechos, pasto alto, juncos, `5` flores, `3` hongos, troncos caídos y hojas en `3` tonos; shader de viento por instancia |
| `src/gen/particles.ts` | `createParticleRig` | `(seed, genTex, campfirePos, waterfallPos, chimneyPos, steppingStones)` | `state.seed+99` (`200`) | `7` sistemas (`sparks`, `smoke`, `autumnLeaves`, `mist`, `fireflies`, `pollen`, `ripples`), todos sin `DoubleSide` y con `boundingSphere` calculada |
| `src/gen/sky.ts` | `evaluateTimeOfDay`, `createSkyRig` | `(hours, out)` / `(seed, genTex)` | `state.seed+77` (`178`) | Ciclo de iluminación 24 h (colores exclusivamente de `PALETTE_64`), 160 estrellas y estrella fugaz |
| `src/render/water.ts` | `buildRiverRibbonGeometry`, `createWaterRig` | `(samples, start, end, y)` / `(terrain, genTex)` | N/A | 2 cintas de río (`upperMesh`, `lowerMesh`), 3 saltos de cascada en escalones, cortinas de agua, espuma animada y reflejo planar opcional |
| `src/render/toon.ts` | `createToonMaterialFactory`, `getIndexedShadowColor`, `configurePixelSunLight` | `(toonGradient)` / `(sun)` | N/A | Materiales `MeshToonMaterial` + sombra del sol pixelada (`BasicShadowMap`, `2048×2048`) |
| `src/render/post.ts` & `pipeline.ts` | `createPostProcessRig`, `createRenderPipeline` | `(lutData)` / `(container)` | N/A | Render a target `420×844` + bloom sutil + grading cálido/nocturno + cuantización estricta `64³` OKLab + Bayer 4×4 |

---

### 2.5 Laboratorio Procedural (`src/lab/lab.ts`)

`mountProceduralLab(container, onBackToGame, onJumpToHour)` provee 5 pestañas deterministas y regenerables por semilla (`Semilla +17`):
1. **`Paleta`**: grilla `0..63`, `RAMPS`, `BAYER_GAP_MIXES` y `SHADOW_LUT[64]`.
2. **`Geometría`**: visor 3D orbital en vivo para cabañas, estructuras, props y `5` familias de rocas con toggles de `Wireframe`, `Normales`, `UV Checker`, `BBox + 1u` y métricas de `validateObject3D`.
3. **`Sprites`**: reproductor de las `9` animaciones (`S/N/E/W`), `4` pieles, `3` estilos de pelo, `6` atuendos, `3` NPCs y `13` especies de fauna con overlay `BBox + Pivote`.
4. **`Catálogo`**: los `32` tiles del atlas `512×512` y los `44` íconos `16×16`.
5. **`Escena`**: lanzador directo a escena viva en `07:30`, `10:00`, `15:30`, `17:30` y `22:00`.

---

## 3. Plan de validación para geometría 3D y sprites 2D

### 3.1 Plan de validación de geometría 3D

| Criterio | Regla de aceptación | Mecanismo de validación | Frecuencia / Suite |
|---|---|---|---|
| **Mallas sólidas cerradas (manifold)** | `openEdges === 0`, `nonManifoldEdges === 0`, `signedVolume > 0`, `indexOutOfBounds === 0` | `validateGeometry(..., { requireClosed: true, requirePositiveVolume: true })` | Unit test (`src/core/geometry.test.ts`: 50 semillas de rocas, 30 variantes del catálogo, 3 cabañas, 5 estructuras, sólidos arquitectónicos) + visor `Lab -> Geometría` |
| **Normales y winding consistentes** | `invertedNormals === 0`, `missingNormals === 0`, `degenerateTriangles === 0`, `nanValues === 0` | `validateGeometry` / `validateObject3D` + verificación `+Y > 0.99` en río | `src/core/geometry.test.ts` + toggle `Normales` en `Lab -> Geometría` |
| **Prohibición de `THREE.DoubleSide`** | `0` ocurrencias en `src/` (excepto la constante de detección en `validateGeometry.ts`) | Escaneo estático en `geometry.test.ts` + `forbidDoubleSide: true` | `src/core/geometry.test.ts` |
| **Rango UV y densidad `16 px/u`** | `uvOutOfRange === 0` en props, rocas, cartas y cajas sólidas; proporción `16 texels/u` en sólidos y terreno | `checkUVRange: true` + `UV Checker` en `Lab -> Geometría` | `src/core/geometry.test.ts` + `Lab -> Geometría` |
| **Pivote base y asentamiento** | `minY ∈ [-0.20, 0.05]` en rocas y `[-0.15, 0.10]` en props para evitar flotación o enterramiento excesivo | `checkPivotBase: true` + `THREE.Box3.setFromObject` | `src/core/geometry.test.ts` + toggle `BBox + 1u` en Lab |
| **Culling de `InstancedMesh` 360°** | `boundingSphere` expandida cubriendo todas las instancias; `calls ≤ 250` y `tris ≤ 400k` en barrido completo | `computeInstancedBounds()` + barrido Playwright `yaw = 0, 1.57, 3.14, 4.71` | `src/gen/vegetation.ts`, `terrain.ts`, `particles.ts` + Playwright |

### 3.2 Plan de validación de sprites 2D, atlas, íconos y paleta

| Criterio | Regla de aceptación | Mecanismo de validación | Frecuencia / Suite |
|---|---|---|---|
| **Cero sangrado (*bleed*) entre celdas** | Borde exterior (`gutter`) de cada celda `20×20` (`20×28` en llama) completamente `TRANSPARENT_INDEX`; en atlas `512×512`, `1 px` extruido + `≥ 2 px` de separación entre regiones y `half-texel UV inset` estricto | `assertCellGutterEmpty`, comprobación por pares en `generateAllTextureTiles` y verificación de `u0, u1, v0, v1` | `src/gen/sprites.test.ts` |
| **Pivote de pies y estabilidad de animación** | `pivotX === 0.5`, `pivotY === 0`, pies en fila `15` (`bbox.maxY === 15`) en todos los cuadros de personaje/NPC/fauna terrestre; variación de altura dentro de una misma `(anim, dir)` `≤ 1 px` | Inspección de `SpriteFrameMeta.bbox` por cuadro + overlay `BBox + Pivote` | `src/gen/sprites.test.ts` + `Lab -> Sprites` |
| **Snapping y orientación de billboard 3D** | Inclinación `-0.46 rad` hacia cámara, desplazamiento `+0.05 u` hacia cámara y cuantización de posición a `1/16 u` en ejes de cámara (`snapBillboardPos`) | Verificación en `src/game/loop.ts` + captura visual en rotación | Playwright visual inspection |
| **Alfa binario y paleta estricta `PALETTE_64`** | Alfa de píxel estrictamente `0` o `255` en sprites, atlas, íconos y HUD; índices únicamente en `0..62` (índice `63` prohibido, índice `9` prohibido en mundo 3D) | `assertPaletteAndBinaryAlpha` + `buildOKLabLut64(false)` + escaneo de literales en `palette.test.ts` | `src/core/palette.test.ts`, `src/gen/sprites.test.ts` |
| **Cero píxeles fuera de paleta en GPU** | `100 %` de los píxeles del canvas WebGL pertenecen a `PALETTE_64[0..62]` en mañana (`07:30`), tarde (`15:30`) y noche (`22:00`) | Lectura de framebuffer con Playwright `getImageData` sobre `354,480 px` por hora | Suite Playwright E2E |

---

## 4. Registro detallado de defectos

### 4.1 Defectos identificados en la auditoría inicial de Fase 0 (línea base)

Los siguientes defectos correspondían al estado inicial previo a la remediación y quedan registrados como trazabilidad de Fase 0:

1. **Violaciones de paleta (`207` literales y `5,634` colores en cuadro):**
   - `src/game/hud.ts` (`86`), `src/gen/sprites.ts` (`26`), `src/index.css` (`25`), `src/lab/lab.ts` (`23`), `src/gen/sky.ts` (`11`), `src/gen/textures.ts` (`10`), `src/core/pixelcanvas.ts` (`6`), `src/game/loop.ts` (`5`), `src/gen/props.ts` (`5`), `src/render/water.ts` (`5`), `src/gen/buildings.ts` (`3`), `src/gen/particles.ts` (`1`), `src/gen/vegetation.ts` (`1`).
   - Sombreado toon continuo + iluminación + postproceso sin cuantización LUT `64³` OKLab generaban `5,634` colores distintos en lugar de `≤ 63`.
2. **Geometría 3D abierta y `THREE.DoubleSide` (`25` ocurrencias):**
   - `DoubleSide` en hiedras (`8`), llama (`1`), vegetación (`13`), cascada (`1`), partículas (`3`) y billboards.
   - Cabaña inicial de `4.6×3.8 u` con `65` sub-mallas separadas, techo abovedado abierto (`openEdges = 6`), hastiales planos (`CircleGeometry`, `openEdges = 10`, `signedVolume = 0`), ventanas/puerta falsas superpuestas y `29` errores estructurales.
   - UVs fuera de `[0,1]` en `DodecahedronGeometry`, `IcosahedronGeometry`, `CylinderGeometry` y `4` warnings de `toNonIndexed()` en consola.
   - Terreno `512×512` sobre `72×72 u` (`7.1 px/u`) provocando mixels respecto a los props (`~13.9 px/u`).
   - `InstancedMesh` con `boundingSphere` no expandida a las instancias (`vegetation.ts`) o `frustumCulled = false` (`particles.ts`).
3. **Sprites 2D, HUD y *billboards*:**
   - Spritesheets `96×192` y `128×24` empaquetados a `0 px` de separación sin extrusión ni *half-texel inset*.
   - `charMesh` orientado solo en `yaw` (aplastado ~50 % bajo cámara a `~52°`), sin tabla de pivote en pies ni snapping `1/16 u`.
   - `selectiveOutline()` limitado a 4 vecinos cardinales; HUD con `rounded-full`, gradientes, alfa parcial y escalas CSS fraccionarias sobre íconos `48×48`.
4. **Rendimiento inicial:**
   - Arranque inicial `4,688 ms` (`> 4,000 ms` objetivo) y duplicación de 26 texturas individuales fuera de atlas.

### 4.2 Registro de verificación actual (estado vigente del repositorio)

Tras la auditoría y remediación de las fases implementadas, la inspección estática, las pruebas unitarias (`25/25`) y el muestreo en Chromium headless muestran:

| ID | Área | Estado | Detalle técnico observado |
|---|---|---|---|
| **D-01** | Paleta fija 64 colores | **Resuelto** | `0` literales `#hex`/`rgb`/`rgba`/`hsl`/`0x` fuera de `src/core/palette.ts`. `buildOKLabLut64(false)` mapea `100 %` de los colores del mundo a `PALETTE_64[0..62]` (`0` píxeles fuera de paleta verificados en `07:30`, `15:30` y `22:00`; `30–52` colores distintos por cuadro). |
| **D-02** | `THREE.DoubleSide` | **Resuelto** | `0` materiales con `DoubleSide` en todo `src/`. Las cartas vegetales, llama y *billboards* usan `makeTwoSidedCardGeometry` o `makeCrossedCardGeometry`. |
| **D-03** | Sólidos cerrados y cabaña | **Resuelto** | Las 3 variantes de cabaña (`barrel`, `gable`, `turret`), las 5 estructuras exteriores, los 13 props y las 30 variantes de rocas (`5` familias × `6`) pasan `openEdges === 0` y `signedVolume > 0`. Se corrigió la soldadura de costura `-0.000` en `CylinderGeometry` (`rocks.ts`). |
| **D-04** | Densidad de texels `16 px/u` y atlas | **Resuelto** | Terreno con heightmap bilineal `144×144` en `4×4` chunks a `16 px/u` + atlas `512×512` con `1 px` extrusión + `2 px` gutter + *half-texel UV inset*. |
| **D-05** | Sprites 2D, pivotes y HUD | **Resuelto** | Spritesheets en celdas `20×20` (`20×28` llama), `selectiveOutline` a 8 vecinos, pivotes validados en fila `15`, snapping `1/16 u`, inclinación `-0.46 rad`, y HUD 9-slice procedural sin `rounded-full` ni gradientes. |
| **OBS-01** | Métrica de aristas abiertas en cartas de hiedra (`Lab -> Geometría`) | **Observación menor** | Al inspeccionar una cabaña completa en `src/lab/lab.ts`, `validateObject3D` suma las `64` aristas perimetrales de las 8 cartas planas bifaciales de hiedra (`cabin_ivy`) junto con los sólidos (`0` errores), lo cual puede hacer creer al usuario del Lab que la cabaña tiene 64 aristas abiertas en sólidos si no se discriminan las cartas vegetales en la barra de estado del Lab. |
| **OBS-02** | Rango UV en cinta de río (`src/render/water.ts`) | **Comportamiento intencional** | `buildRiverRibbonGeometry` genera `vCoord = (startIdx + i) * 0.22 > 1.0` porque el shader de agua muestrea texturas tileables con `RepeatWrapping` (`waterWaves`, `waterFlow`, `foamMask`). En `geometry.test.ts` se valida explícitamente con `checkUVRange: false` y normales `+Y > 0.99`. |
| **OBS-03** | Cintas y disco de sombra del jugador (`src/game/loop.ts`) | **Observación menor** | `shadowDisc` en `loop.ts` utiliza `polygonOffset` con `CircleGeometry(0.36, 8)` en `y + 0.02` (sin `DoubleSide` y en color sólido `ROLES.grassShadow`); en pendientes pronunciadas cercanas a la ribera puede mostrar leve recorte parcial contra la pendiente del terreno. |
