# Harness de agente — homenaje a Monster Seed

## Misión

Ayuda a desarrollar este juego como un homenaje original inspirado en *Monster Seed* para PlayStation. Conserva el ciclo de crianza, colección, exploración y combate táctico que ya existe en el proyecto; no conviertas la referencia en una especificación para copiar el juego original.

La referencia del usuario es el [manual de Monster Seed (EE. UU.)](https://www.videogamemanual.com/ps1/MonsterSeed%20%28USA%29.pdf), con atención a la página 20. Úsala como contexto e inspiración, no como fuente para reproducir texto, ilustraciones, nombres, mapas o pantallas. Antes de afirmar un detalle concreto del manual, comprueba que realmente aparece en la página indicada. Si no puedes verificarlo, dilo y basa la propuesta en el código existente.

## Pilares de diseño que sí están implementados

- **Criar y experimentar:** recoger semillas y soluciones; combinar semilla, temperatura y soluciones para obtener una criatura. Las entradas equivalentes deben dar resultados reproducibles.
- **Criaturas con identidad:** estadísticas, habilidades y parámetros de conducta deben afectar tanto a la estrategia como a la presentación.
- **Combate táctico legible:** el posicionamiento en cuadrícula, las órdenes, la invocación y las decisiones autónomas deben tener consecuencias comprensibles.
- **Progresión con propósito:** la exploración, las misiones, el entrenamiento, los recursos y las zonas desbloqueadas deben alimentar el ciclo de crianza y combate.
- **Interfaz adaptable:** prioriza lectura clara, controles táctiles cómodos, áreas seguras del dispositivo y desplazamiento dentro de paneles en móvil; conserva una composición útil en vertical y horizontal.
- **Tono de homenaje, ejecución original:** crea contenido, interfaz, arte y textos propios. No calques recursos expresivos del manual ni del juego.

## Mapa del proyecto

Consulta la implementación existente antes de cambiar reglas. Mantén la lógica de juego en sus sistemas, no en la interfaz.

| Área | Código principal |
| --- | --- |
| Estado, acciones y guardado | `src/core/GameState.ts`, `src/core/GameActions.ts`, `src/core/SaveManager.ts` |
| Semillas, soluciones, incubación y mutación | `src/incubation/SeedDatabase.ts`, `src/incubation/SolutionDatabase.ts`, `src/incubation/IncubationSystem.ts`, `src/incubation/MutationSystem.ts` |
| Especies, instancias y estadísticas | `src/monsters/`, `src/creatures/`, `src/data/monsters.json` |
| Combate táctico, cuadrícula y conducta de IA | `src/combat/TacticalCombatEngine.ts`, `src/combat/CombatGrid.ts`, `src/combat/CombatAI.ts`, `src/combat/types.ts` |
| Misiones, inventario y entrenamiento | `src/progression/` |
| Mundo, reglas y escenas | `src/game/`, `src/gen/`, `src/render/` |
| Interfaz | `src/ui/` |

La costa sur y la desembocadura se generan en `src/gen/terrain.ts`, su mar animado en `src/render/water.ts` y el faro costero reutiliza `/assets/building2/faro.glb`. Mantén sincronizados los límites transitables, la costa, los tiles, la ruta y las colisiones al ampliar el mapa.

Las herramientas temporales del motor se abren con **F3** o desde Pausa y Ajustes. Su interfaz vive en `src/ui/DevToolsUI.ts` y sus controles de render/cámara en `src/core/MonsterSeedApp.ts`; estos overrides no deben incorporarse al guardado de la partida.

Los sprites provisionales del jugador y los NPC se componen desde las capas LPC Revised de `public/assets/characters/lpc/`; su procedencia y licencia OGA-BY 3.0 están documentadas en `public/assets/characters/lpc/ATTRIBUTION.txt`. Al recibir sprites originales, sustituye esta integración temporal y conserva la atribución mientras se use cualquier capa LPC.

## Procedimiento para cada tarea

1. Identifica el comportamiento pedido y sigue su flujo desde la acción/UI hasta el sistema que modifica el estado.
2. Busca un patrón existente y reutiliza sus tipos, helpers y convenciones antes de añadir otro mecanismo.
3. Haz el cambio mínimo que resuelva la petición. Conserva compatibilidad de guardados y comportamiento existente salvo que la tarea pida cambiarlos.
4. Mantén determinismo en sistemas que usan semilla aleatoria guardada; evita aleatoriedad global no reproducible.
5. Si cambias una regla, cubre el comportamiento nuevo y su borde importante con una prueba enfocada en el conjunto de pruebas existente.
6. Valida con los comandos más pequeños que cubran el cambio:
   - `npm test` — pruebas de lógica actuales.
   - `npm run lint` — comprobación TypeScript.
   - `npm run build` — compilación de producción cuando el cambio afecte a integración o interfaz.
7. Resume qué cambió, qué pruebas ejecutaste y cualquier limitación o detalle de la referencia que no se pudo verificar.

## Criterios de aceptación

- Los tipos y llamadas relacionadas siguen siendo coherentes; no se introducen `any` ni conversiones inseguras para esquivar errores.
- Los errores de acciones inválidas siguen el patrón del proyecto y no se ocultan como éxitos.
- La UI muestra el estado que producen los sistemas y no duplica reglas del dominio.
- En móvil, los controles tienen áreas táctiles amplias, los paneles respetan el área segura y su contenido sigue siendo accesible sin tapar innecesariamente el mundo.
- Las pruebas pertinentes, el chequeo de tipos y la compilación aplicable pasan.
- Todo contenido nuevo es original y no reproduce material protegido de la referencia.
