import { paletteColor, paletteHex, ROLES } from '../core/palette';
import type { ContinentId } from '../core/SaveManager';
import { getNormalizedCreatureScale } from '../core/scales';
import {
  createCreatureViewer3D,
  resolveCreatureRigId,
  resolveSpeciesRarity,
  type CreatureAnimState,
  type CreatureRigId,
  type CreatureViewer3DController,
  type CreatureViewerModelStats,
  type ViewerMutationPreset,
} from '../creatures';
import { getAllMonsterSpecies, getSkillsForMonster } from '../monsters/MonsterDatabase';
import type { BehaviorParams, ElementFamily } from '../monsters/types';
import { createBtn, el, getElementMeta } from './uiHelpers';

export interface DevToolsSettings {
  enableSunShadows: boolean | null;
  enableWaterReflection: boolean | null;
  enablePostProcess: boolean | null;
  halfWorldResolution: boolean | null;
  showWater: boolean;
  showVegetation: boolean;
  showParticles: boolean;
  showSky: boolean;
  showFog: boolean;
  showAxes: boolean;
  showGrid: boolean;
  ditherStrength: number;
  lockTime: boolean;
  timeOfDay: number;
  sunIntensity: number;
  hemiIntensity: number;
  fogDensity: number;
  windStrength: number;
  waterSpeed: number;
  cameraPitch: number;
  cameraZoom: number;
  cameraYaw: number;
}

export interface DevToolsStats {
  fps: number;
  frameMs: number;
  calls: number;
  triangles: number;
  internalWidth: number;
  internalHeight: number;
  softwareGl: boolean;
}

export const DEFAULT_DEV_TOOLS_SETTINGS: DevToolsSettings = {
  enableSunShadows: null,
  enableWaterReflection: null,
  enablePostProcess: null,
  halfWorldResolution: null,
  showWater: true,
  showVegetation: true,
  showParticles: true,
  showSky: true,
  showFog: true,
  showAxes: false,
  showGrid: false,
  ditherStrength: 0.06,
  lockTime: false,
  timeOfDay: 14,
  sunIntensity: 1,
  hemiIntensity: 1,
  fogDensity: 1,
  windStrength: 1,
  waterSpeed: 1,
  cameraPitch: 44,
  cameraZoom: 7.4,
  cameraYaw: 45,
};

export interface DevToolsCallbacks {
  onChange: (patch: Partial<DevToolsSettings>) => void;
  onReset: () => void;
  onClose: () => void;
  getSettings: () => DevToolsSettings;
  onTeleport?: (x: number, z: number, label: string, continent?: ContinentId) => void;
}

export interface DevToolsUiController {
  mount: (container: HTMLElement, settings: DevToolsSettings, callbacks: DevToolsCallbacks) => void;
  updateStats: (stats: DevToolsStats) => void;
  dispose: () => void;
}

type DevTab = 'engine' | 'pokedex';

interface PokedexCatalogEntry {
  id: string;
  name: string;
  category: string;
  element: ElementFamily;
  rigId: CreatureRigId;
  paletteColors: readonly [number, number, number];
  behavior: BehaviorParams;
  agility: number;
  hp: number;
  mp: number;
  physicalAttack: number;
  physicalDefense: number;
  mentalDefense: number;
  actionPower: number;
  elementalPower: number;
  rarity: string;
  description: string;
  skills: string[];
}

const ANIM_OPTIONS: readonly { id: CreatureAnimState; label: string }[] = [
  { id: 'idle', label: 'Reposo' },
  { id: 'walk', label: 'Caminar' },
  { id: 'run', label: 'Correr' },
  { id: 'attack', label: 'Ataque' },
  { id: 'special', label: 'Especial' },
  { id: 'hit', label: 'Impacto' },
  { id: 'victory', label: 'Victoria' },
  { id: 'summon', label: 'Invocar' },
  { id: 'defeat', label: 'Derrota' },
];

const MUTATION_OPTIONS: readonly { id: ViewerMutationPreset; label: string }[] = [
  { id: 'none', label: 'Base' },
  { id: 'aurea', label: 'Áurea' },
  { id: 'cristalina', label: 'Cristalina' },
  { id: 'feral', label: 'Feral' },
];

const TELEPORT_POINTS: readonly { label: string; x: number; z: number; continent: ContinentId }[] = [
  { label: 'Pueblo Central', x: -1.4, z: 1.2, continent: 'valle_inicial' },
  { label: 'Muelle del Sur', x: -1.5, z: 44.2, continent: 'valle_inicial' },
  { label: 'Faro Costero', x: -18.9, z: 33.4, continent: 'valle_inicial' },
  { label: 'Senda del Bosque', x: 16.5, z: 4.5, continent: 'valle_inicial' },
  { label: 'Puerto Brisa (C2)', x: 0.0, z: 27.5, continent: 'archipielago_solsticio' },
  { label: 'Selva Cristal (C2)', x: -11.5, z: 5.5, continent: 'archipielago_solsticio' },
  { label: 'Meseta Basalto (C2)', x: 13.5, z: 4.5, continent: 'archipielago_solsticio' },
  { label: 'Ciudadela Sol (C2)', x: 0.0, z: -15.5, continent: 'archipielago_solsticio' },
];

function buildPokedexCatalog(): PokedexCatalogEntry[] {
  const entries: PokedexCatalogEntry[] = getAllMonsterSpecies().map((sp) => ({
    id: sp.id,
    name: sp.name,
    category: sp.category,
    element: sp.element,
    rigId: resolveCreatureRigId(sp.id, sp.archetype),
    paletteColors: sp.paletteColors,
    behavior: sp.defaultBehavior,
    agility: sp.baseStats.agility,
    hp: sp.baseStats.hp,
    mp: sp.baseStats.mp,
    physicalAttack: sp.baseStats.physicalAttack,
    physicalDefense: sp.baseStats.physicalDefense,
    mentalDefense: sp.baseStats.mentalDefense,
    actionPower: sp.baseStats.actionPower,
    elementalPower: sp.baseStats.elementalPower,
    rarity: resolveSpeciesRarity(sp.id, false),
    description: sp.description,
    skills: [...sp.startingSkills, ...sp.unlockableSkills],
  }));

  entries.push({
    id: 'summoner',
    name: 'Invocador (Rig 3D)',
    category: 'Protagonista del Motor',
    element: 'normal',
    rigId: 'summoner',
    paletteColors: [32, 24, 3],
    behavior: {
      willToFight: 80,
      summonSpeed: 80,
      obedience: 100,
      aggressiveness: 55,
      defensiveness: 60,
    },
    agility: 14,
    hp: 95,
    mp: 24,
    physicalAttack: 13,
    physicalDefense: 12,
    mentalDefense: 14,
    actionPower: 15,
    elementalPower: 15,
    rarity: 'Único',
    description: 'Modelo 3D articulado del Invocador usado en escenas de combate táctico e inspección del motor.',
    skills: ['sk_strike'],
  });

  return entries;
}

function section(title: string): HTMLElement {
  const sec = el('section', 'flex flex-col gap-2 border-t border-[var(--ui-border)] pt-3');
  sec.appendChild(el('h3', 'text-xs font-semibold text-[var(--ui-amber)] tracking-wide', title));
  return sec;
}

export function createDevToolsUI(): DevToolsUiController {
  let statsEl: HTMLElement | null = null;
  let activeTab: DevTab = 'engine';
  let selectedModelId = 'emberling';
  let selectedElemFilter: ElementFamily | 'all' = 'all';
  let searchQuery = '';
  let activeAnim: CreatureAnimState = 'idle';
  let activeMutation: ViewerMutationPreset = 'none';
  let autoRotate = true;
  let wireframe = false;
  let viewer: CreatureViewer3DController | null = null;

  const disposeViewer = () => {
    if (viewer) {
      viewer.dispose();
      viewer = null;
    }
  };

  const mount = (container: HTMLElement, settings: DevToolsSettings, callbacks: DevToolsCallbacks) => {
    disposeViewer();
    statsEl = null;
    container.innerHTML = '';

    const catalog = buildPokedexCatalog();
    if (!catalog.some((e) => e.id === selectedModelId)) {
      selectedModelId = catalog[0]?.id ?? 'emberling';
    }

    const panel = el(
      'div',
      'pixel-panel pointer-events-auto flex max-h-[90dvh] w-full max-w-[920px] flex-col gap-3 overflow-hidden p-3.5 text-xs md:p-4',
    );
    panel.dataset.ui = 'devtools-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Herramientas del motor');

    // Header
    const header = el('div', 'flex flex-wrap shrink-0 items-center justify-between gap-2 border-b border-[var(--ui-border)] pb-2.5');
    const heading = el('div', 'flex flex-col gap-0.5 min-w-0');
    heading.append(
      el('h2', 'text-base md:text-lg font-semibold text-[var(--ui-cream)]', 'Consola del motor · F3'),
      el('span', 'text-[11px] text-[var(--ui-mist)]', 'Overrides temporales e inspector 3D · no se guardan en la partida'),
    );

    const headerActions = el('div', 'flex shrink-0 items-center gap-1.5');
    if (activeTab === 'engine') {
      headerActions.appendChild(
        createBtn(
          'Restablecer',
          'ms-btn-secondary min-h-10 px-3 text-xs font-semibold cursor-pointer whitespace-nowrap',
          () => {
            callbacks.onReset();
            mount(container, callbacks.getSettings(), callbacks);
          },
        ),
      );
    }
    headerActions.appendChild(
      createBtn(
        'Cerrar',
        'ms-btn-sage min-h-10 px-3 text-xs font-bold cursor-pointer whitespace-nowrap',
        () => {
          disposeViewer();
          callbacks.onClose();
        },
      ),
    );
    header.append(heading, headerActions);
    panel.appendChild(header);

    // Top-level console tabs
    const tabBar = el('div', 'flex shrink-0 items-center gap-2');
    const engineTabBtn = createBtn(
      'Ajustes del motor',
      `min-h-10 px-3.5 text-xs font-semibold cursor-pointer whitespace-nowrap ${
        activeTab === 'engine' ? 'ms-btn-primary' : 'ms-btn-secondary text-[var(--ui-mist)]'
      }`,
      () => {
        if (activeTab === 'engine') return;
        activeTab = 'engine';
        mount(container, callbacks.getSettings(), callbacks);
      },
    );
    const pokedexTabBtn = createBtn(
      `Pokédex 3D (${catalog.length} modelos)`,
      `min-h-10 px-3.5 text-xs font-semibold cursor-pointer whitespace-nowrap ${
        activeTab === 'pokedex' ? 'ms-btn-primary' : 'ms-btn-secondary text-[var(--ui-mist)]'
      }`,
      () => {
        if (activeTab === 'pokedex') return;
        activeTab = 'pokedex';
        mount(container, callbacks.getSettings(), callbacks);
      },
    );
    tabBar.append(engineTabBtn, pokedexTabBtn);
    panel.appendChild(tabBar);

    if (activeTab === 'engine') {
      const content = el('div', 'min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1');
      const columns = el('div', 'grid grid-cols-1 gap-4 md:grid-cols-2');
      content.appendChild(columns);

      const addToggle = (parent: HTMLElement, label: string, value: boolean, update: (next: boolean) => void) => {
        const row = el('label', 'flex min-h-10 items-center justify-between gap-3 border-b border-[var(--ui-border)]/60 py-1 cursor-pointer');
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = value;
        input.className = 'h-4 w-4 shrink-0 accent-[var(--ui-amber)]';
        input.addEventListener('change', () => update(input.checked));
        row.append(el('span', 'text-[var(--ui-cream)] font-medium', label), input);
        parent.appendChild(row);
      };

      const addRange = (
        parent: HTMLElement,
        label: string,
        min: number,
        max: number,
        step: number,
        value: number,
        format: (next: number) => string,
        update: (next: number) => void,
      ) => {
        const row = el('label', 'flex flex-col gap-1.5 py-1');
        const line = el('span', 'flex items-center justify-between gap-2 text-[var(--ui-cream)]');
        const output = el('output', 'min-w-12 text-right ms-mono text-[var(--ui-amber)]', format(value));
        line.append(el('span', 'font-medium', label), output);
        const input = document.createElement('input');
        input.type = 'range';
        input.min = String(min);
        input.max = String(max);
        input.step = String(step);
        input.value = String(value);
        input.className = 'fawndell-slider w-full';
        input.addEventListener('input', () => {
          const next = Number(input.value);
          output.textContent = format(next);
          update(next);
        });
        row.append(line, input);
        parent.appendChild(row);
      };

      const render = section('Render y efectos');
      addToggle(render, 'Sombras direccionales', settings.enableSunShadows ?? true, (value) =>
        callbacks.onChange({ enableSunShadows: value }),
      );
      addToggle(render, 'Reflejos del agua', settings.enableWaterReflection ?? false, (value) =>
        callbacks.onChange({ enableWaterReflection: value }),
      );
      addToggle(render, 'Postprocesado (bloom y color)', settings.enablePostProcess ?? true, (value) =>
        callbacks.onChange({ enablePostProcess: value }),
      );
      addToggle(render, 'Resolución interna reducida', settings.halfWorldResolution ?? false, (value) =>
        callbacks.onChange({ halfWorldResolution: value }),
      );
      addRange(render, 'Dithering', 0, 0.5, 0.01, settings.ditherStrength, (value) => value.toFixed(2), (value) =>
        callbacks.onChange({ ditherStrength: value }),
      );
      render.appendChild(
        el('p', 'text-[11px] leading-relaxed text-[var(--ui-mist)]', 'La cuantización de paleta LUT sigue activa; el postprocesado controla bloom y gradación.'),
      );
      columns.appendChild(render);

      const world = section('Mundo y shaders');
      addToggle(world, 'Agua visible', settings.showWater, (value) => callbacks.onChange({ showWater: value }));
      addToggle(world, 'Vegetación visible', settings.showVegetation, (value) =>
        callbacks.onChange({ showVegetation: value }),
      );
      addToggle(world, 'Partículas visibles', settings.showParticles, (value) =>
        callbacks.onChange({ showParticles: value }),
      );
      addToggle(world, 'Cielo visible', settings.showSky, (value) => callbacks.onChange({ showSky: value }));
      addToggle(world, 'Niebla activa', settings.showFog, (value) => callbacks.onChange({ showFog: value }));
      addToggle(world, 'Ejes de coordenadas', settings.showAxes, (value) => callbacks.onChange({ showAxes: value }));
      addToggle(world, 'Cuadrícula de referencia', settings.showGrid, (value) => callbacks.onChange({ showGrid: value }));
      addRange(world, 'Fuerza del viento', 0, 2, 0.05, settings.windStrength, (value) => `${value.toFixed(2)}×`, (value) =>
        callbacks.onChange({ windStrength: value }),
      );
      addRange(world, 'Velocidad del agua', 0, 3, 0.05, settings.waterSpeed, (value) => `${value.toFixed(2)}×`, (value) =>
        callbacks.onChange({ waterSpeed: value }),
      );
      columns.appendChild(world);

      const lighting = section('Iluminación y tiempo');
      addToggle(lighting, 'Fijar hora del mundo', settings.lockTime, (value) => callbacks.onChange({ lockTime: value }));
      const timePresets = el('div', 'grid grid-cols-4 gap-1.5');
      const presets: [string, number][] = [
        ['Alba', 6.5],
        ['Día', 14],
        ['Ocaso', 18.5],
        ['Noche', 22.5],
      ];
      for (const [label, hour] of presets) {
        timePresets.appendChild(
          createBtn(
            label,
            'ms-btn-secondary min-h-9 px-2 text-[11px] font-semibold cursor-pointer whitespace-nowrap',
            () => {
              callbacks.onChange({ lockTime: true, timeOfDay: hour });
              mount(container, callbacks.getSettings(), callbacks);
            },
          ),
        );
      }
      lighting.appendChild(timePresets);
      addRange(lighting, 'Hora del día', 0, 24, 0.25, settings.timeOfDay, (value) => `${value.toFixed(2)} h`, (value) =>
        callbacks.onChange({ timeOfDay: value }),
      );
      addRange(lighting, 'Intensidad solar', 0, 2, 0.05, settings.sunIntensity, (value) => `${value.toFixed(2)}×`, (value) =>
        callbacks.onChange({ sunIntensity: value }),
      );
      addRange(lighting, 'Luz ambiental', 0, 2, 0.05, settings.hemiIntensity, (value) => `${value.toFixed(2)}×`, (value) =>
        callbacks.onChange({ hemiIntensity: value }),
      );
      addRange(lighting, 'Densidad de niebla', 0, 3, 0.05, settings.fogDensity, (value) => `${value.toFixed(2)}×`, (value) =>
        callbacks.onChange({ fogDensity: value }),
      );
      columns.appendChild(lighting);

      const camera = section('Cámara y salto rápido');
      addRange(camera, 'Distancia', 4.6, 12.5, 0.1, settings.cameraZoom, (value) => value.toFixed(1), (value) =>
        callbacks.onChange({ cameraZoom: value }),
      );
      addRange(camera, 'Inclinación', 20, 75, 1, settings.cameraPitch, (value) => `${value.toFixed(0)}°`, (value) =>
        callbacks.onChange({ cameraPitch: value }),
      );
      addRange(camera, 'Órbita horizontal', -180, 180, 1, settings.cameraYaw, (value) => `${value.toFixed(0)}°`, (value) =>
        callbacks.onChange({ cameraYaw: value }),
      );
      if (callbacks.onTeleport) {
        const tpLabel = el('span', 'text-[11px] font-medium text-[var(--ui-mist)] mt-1', 'Teletransporte de inspección:');
        const tpGrid = el('div', 'grid grid-cols-2 gap-1.5');
        for (const tp of TELEPORT_POINTS) {
          tpGrid.appendChild(
            createBtn(
              tp.label,
              'ms-btn-secondary min-h-9 px-2.5 text-[11px] font-semibold cursor-pointer whitespace-nowrap truncate',
              () => {
                callbacks.onTeleport?.(tp.x, tp.z, tp.label, tp.continent);
              },
            ),
          );
        }
        camera.append(tpLabel, tpGrid);
      }
      columns.appendChild(camera);

      const statsSection = section('Diagnóstico');
      statsEl = el('p', 'text-[11px] ms-mono leading-relaxed text-[var(--ui-mist)]', 'Midiendo motor…');
      statsSection.appendChild(statsEl);
      columns.appendChild(statsSection);

      panel.appendChild(content);
      container.appendChild(panel);
      return;
    }

    // =========================================================================
    // TAB 2: POKÉDEX 3D (INSPECTOR DE MODELOS DEL MOTOR)
    // =========================================================================
    const pokedexGrid = el('div', 'grid min-h-0 flex-1 grid-cols-1 gap-3 md:grid-cols-[260px_minmax(0,1fr)] overflow-hidden');

    // Left Column: Search, Element Filter, Scrollable Model List
    const leftCol = el('div', 'flex min-h-0 flex-col gap-2 overflow-hidden');

    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.placeholder = 'Buscar modelo, especie o rig...';
    searchInput.value = searchQuery;
    searchInput.className = 'w-full px-3 py-2 text-xs';
    leftCol.appendChild(searchInput);

    const filterRow = el('div', 'flex flex-wrap gap-1');
    const filterDefs: { id: ElementFamily | 'all'; label: string }[] = [
      { id: 'all', label: 'Todos' },
      { id: 'ignis', label: 'Ignis' },
      { id: 'sylva', label: 'Sylva' },
      { id: 'aqua', label: 'Aqua' },
      { id: 'wind', label: 'Viento' },
      { id: 'normal', label: 'Especial' },
    ];
    for (const f of filterDefs) {
      filterRow.appendChild(
        createBtn(
          f.label,
          `px-2.5 py-1 min-h-8 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
            selectedElemFilter === f.id ? 'ms-btn-primary' : 'ms-btn-secondary text-[var(--ui-mist)]'
          }`,
          () => {
            selectedElemFilter = f.id;
            mount(container, callbacks.getSettings(), callbacks);
          },
        ),
      );
    }
    leftCol.appendChild(filterRow);

    const rosterList = el('div', 'flex md:flex-col gap-1.5 overflow-x-auto md:overflow-x-hidden md:overflow-y-auto overscroll-contain pb-1 md:pr-1 min-h-0 max-h-[104px] md:max-h-none flex-1');
    leftCol.appendChild(rosterList);

    // Right Column: Live 3D Stage + Controls + Technical Inspector
    const rightCol = el('div', 'flex min-h-0 flex-col gap-2.5 overflow-y-auto overscroll-contain pr-1');

    const stageWrap = el('div', 'ms-card-inset relative flex flex-col overflow-hidden shrink-0');
    const stageHeader = el('div', 'flex items-center justify-between gap-2 px-3 py-2 border-b border-[var(--ui-border)]/70');
    const stageTitle = el('div', 'flex items-center gap-2 min-w-0');
    const stageNameEl = el('h3', 'ms-display text-sm md:text-base font-bold text-[var(--ui-cream)] truncate', '');
    const stageElemBadge = el('span', 'px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide shrink-0', '');
    stageTitle.append(stageNameEl, stageElemBadge);

    const stageToggles = el('div', 'flex items-center gap-1.5 shrink-0');
    const autoRotBtn = createBtn(
      autoRotate ? 'Giro: Sí' : 'Giro: No',
      `px-2 py-1 min-h-8 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
        autoRotate ? 'ms-btn-sage' : 'ms-btn-secondary text-[var(--ui-mist)]'
      }`,
      () => {
        autoRotate = !autoRotate;
        viewer?.setAutoRotate(autoRotate);
        autoRotBtn.textContent = autoRotate ? 'Giro: Sí' : 'Giro: No';
        autoRotBtn.className = `px-2 py-1 min-h-8 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
          autoRotate ? 'ms-btn-sage' : 'ms-btn-secondary text-[var(--ui-mist)]'
        }`;
      },
    );
    const wireBtn = createBtn(
      wireframe ? 'Malla: On' : 'Malla: Off',
      `px-2 py-1 min-h-8 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
        wireframe ? 'ms-btn-primary' : 'ms-btn-secondary text-[var(--ui-mist)]'
      }`,
      () => {
        wireframe = !wireframe;
        viewer?.setWireframe(wireframe);
        wireBtn.textContent = wireframe ? 'Malla: On' : 'Malla: Off';
        wireBtn.className = `px-2 py-1 min-h-8 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
          wireframe ? 'ms-btn-primary' : 'ms-btn-secondary text-[var(--ui-mist)]'
        }`;
      },
    );
    const resetCamBtn = createBtn(
      'Vista 3/4',
      'ms-btn-secondary px-2 py-1 min-h-8 text-[11px] font-semibold cursor-pointer whitespace-nowrap',
      () => viewer?.resetCamera(),
    );
    stageToggles.append(autoRotBtn, wireBtn, resetCamBtn);
    stageHeader.append(stageTitle, stageToggles);

    const canvasHost = el('div', 'w-full h-[210px] md:h-[250px] relative');
    const orbitHint = el(
      'span',
      'pointer-events-none absolute bottom-1.5 right-2.5 text-[10px] ms-mono text-[var(--ui-mist)]/80',
      'Arrastra para orbitar · Rueda para zoom',
    );
    const stageViewport = el('div', 'relative w-full');
    stageViewport.append(canvasHost, orbitHint);
    stageWrap.append(stageHeader, stageViewport);
    rightCol.appendChild(stageWrap);

    // Animation & Mutation Switchers
    const controlsBox = el('div', 'ms-card p-2.5 flex flex-col gap-2 shrink-0');

    const mutRow = el('div', 'flex flex-wrap items-center gap-1.5');
    mutRow.appendChild(el('span', 'text-[11px] font-semibold text-[var(--ui-mist)] mr-1', 'Variante:'));
    const mutBtns: HTMLButtonElement[] = [];
    for (const mut of MUTATION_OPTIONS) {
      const btn = createBtn(
        mut.label,
        `px-2.5 py-1 min-h-8 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
          activeMutation === mut.id ? 'ms-btn-primary' : 'ms-btn-secondary text-[var(--ui-mist)]'
        }`,
        () => {
          activeMutation = mut.id;
          mutBtns.forEach((b, i) => {
            const on = MUTATION_OPTIONS[i].id === activeMutation;
            b.className = `px-2.5 py-1 min-h-8 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
              on ? 'ms-btn-primary' : 'ms-btn-secondary text-[var(--ui-mist)]'
            }`;
          });
          refreshSelectedModel();
        },
      );
      mutBtns.push(btn);
      mutRow.appendChild(btn);
    }
    controlsBox.appendChild(mutRow);

    const animRow = el('div', 'flex flex-wrap items-center gap-1');
    animRow.appendChild(el('span', 'text-[11px] font-semibold text-[var(--ui-mist)] mr-1', 'Animación:'));
    const animBtns: HTMLButtonElement[] = [];
    for (const a of ANIM_OPTIONS) {
      const btn = createBtn(
        a.label,
        `px-2 py-1 min-h-8 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
          activeAnim === a.id ? 'ms-btn-sage' : 'ms-btn-secondary text-[var(--ui-cream)]'
        }`,
        () => {
          activeAnim = a.id;
          animBtns.forEach((b, i) => {
            const on = ANIM_OPTIONS[i].id === activeAnim;
            b.className = `px-2 py-1 min-h-8 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
              on ? 'ms-btn-sage' : 'ms-btn-secondary text-[var(--ui-cream)]'
            }`;
          });
          viewer?.setAnimation(a.id);
        },
      );
      animBtns.push(btn);
      animRow.appendChild(btn);
    }
    controlsBox.appendChild(animRow);
    rightCol.appendChild(controlsBox);

    // Inspector metadata box
    const infoBox = el('div', 'ms-card p-3 flex flex-col gap-2.5 shrink-0');
    rightCol.appendChild(infoBox);

    viewer = createCreatureViewer3D(canvasHost);
    viewer.setAutoRotate(autoRotate);
    viewer.setWireframe(wireframe);

    let lastStats: CreatureViewerModelStats = {
      meshCount: 0,
      triangleCount: 0,
      boundsWidth: 0,
      boundsHeight: 0,
      boundsDepth: 0,
    };

    const renderInfoBox = (entry: PokedexCatalogEntry, stats: CreatureViewerModelStats) => {
      infoBox.innerHTML = '';
      const scaleCombat = getNormalizedCreatureScale(entry.rigId, 'combat');
      const scaleOverworld = getNormalizedCreatureScale(entry.rigId, 'overworldFollower');

      const topDesc = el('p', 'text-xs text-[var(--ui-cream)]/90 leading-relaxed', entry.description);
      infoBox.appendChild(topDesc);

      // Technical metrics grid
      const techGrid = el('div', 'grid grid-cols-2 sm:grid-cols-4 gap-2 ms-card-inset p-2.5 text-[11px]');
      const addMetric = (label: string, val: string) => {
        const cell = el('div', 'flex flex-col gap-0.5 min-w-0');
        cell.append(
          el('span', 'text-[10px] text-[var(--ui-mist)] truncate', label),
          el('span', 'ms-mono font-semibold text-[var(--ui-cream)] truncate', val),
        );
        techGrid.appendChild(cell);
      };
      addMetric('ID / Rig', `${entry.id} · ${entry.rigId}`);
      addMetric('Mallas / Triáng.', `${stats.meshCount} · ${stats.triangleCount.toLocaleString()}`);
      addMetric('Medidas (m)', `${stats.boundsWidth}×${stats.boundsHeight}×${stats.boundsDepth}`);
      addMetric('Escala (Cmb/Mnd)', `${scaleCombat}× / ${scaleOverworld}×`);
      infoBox.appendChild(techGrid);

      // Palette swatches + Stats
      const splitRow = el('div', 'grid grid-cols-1 sm:grid-cols-2 gap-2.5');

      const palBox = el('div', 'ms-card-inset p-2.5 flex flex-col gap-1.5');
      palBox.appendChild(el('span', 'text-[10px] font-semibold text-[var(--ui-amber)] uppercase tracking-wider', 'Paleta 64'));
      const swatchRow = el('div', 'flex flex-wrap gap-2');
      entry.paletteColors.forEach((idx, slot) => {
        const c = paletteColor(idx);
        const item = el('div', 'flex items-center gap-1.5 text-[11px]');
        const dot = el('span', 'inline-block w-4 h-4 rounded border border-[var(--ui-border-strong)] shrink-0');
        dot.style.backgroundColor = paletteHex(idx);
        item.append(dot, el('span', 'ms-mono text-[var(--ui-mist)]', `#${idx} (${slot === 0 ? 'Pri' : slot === 1 ? 'Sec' : 'Ac'}) · ${c.name}`));
        swatchRow.appendChild(item);
      });
      palBox.appendChild(swatchRow);

      const statBox = el('div', 'ms-card-inset p-2.5 flex flex-col gap-1.5');
      statBox.appendChild(el('span', 'text-[10px] font-semibold text-[var(--ui-amber)] uppercase tracking-wider', 'Atributos Base'));
      statBox.appendChild(
        el(
          'div',
          'grid grid-cols-3 gap-x-2 gap-y-1 text-[11px] ms-mono text-[var(--ui-cream)]',
          `PV ${entry.hp} · PM ${entry.mp} · AGI ${entry.agility} · ATQ ${entry.physicalAttack} · DEF ${entry.physicalDefense} · EL ${entry.elementalPower}`,
        ),
      );
      statBox.lastElementChild!.innerHTML = `
        <span>PV <strong class="text-[var(--ui-sage)]">${entry.hp}</strong></span>
        <span>PM <strong class="text-[var(--ui-teal)]">${entry.mp}</strong></span>
        <span>AGI <strong class="text-[var(--ui-amber)]">${entry.agility}</strong></span>
        <span>ATQ ${entry.physicalAttack}</span>
        <span>DEF ${entry.physicalDefense}</span>
        <span>ELEM ${entry.elementalPower}</span>
      `;
      splitRow.append(palBox, statBox);
      infoBox.appendChild(splitRow);

      // Skills
      const skills = getSkillsForMonster(entry.skills);
      if (skills.length > 0) {
        const skBox = el('div', 'flex flex-wrap items-center gap-1.5 text-[11px]');
        skBox.appendChild(el('span', 'text-[var(--ui-mist)] font-medium', 'Técnicas:'));
        for (const sk of skills) {
          skBox.appendChild(
            el(
              'span',
              'px-2 py-0.5 rounded bg-[var(--ui-surface-inset)] border border-[var(--ui-border)] text-[var(--ui-cream)]',
              `${sk.name} (${sk.cost} PM)`,
            ),
          );
        }
        infoBox.appendChild(skBox);
      }
    };

    const refreshSelectedModel = () => {
      const entry = catalog.find((e) => e.id === selectedModelId) ?? catalog[0];
      if (!entry || !viewer) return;

      const elemMeta = getElementMeta(entry.element);
      stageNameEl.textContent = `${entry.name} · ${entry.category}`;
      stageElemBadge.textContent = entry.id === 'summoner' ? 'Invocador' : elemMeta.label;
      stageElemBadge.className = `px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide shrink-0 ${elemMeta.bgClass} ${elemMeta.textClass}`;

      const scale = getNormalizedCreatureScale(entry.rigId, 'combat');
      lastStats = viewer.setModel({
        speciesId: entry.id,
        rigId: entry.rigId,
        element: entry.element,
        paletteColors: entry.paletteColors,
        behavior: entry.behavior,
        agility: entry.agility,
        scale,
        mutationPreset: entry.id === 'summoner' ? 'none' : activeMutation,
      });
      if (activeAnim !== 'idle') {
        viewer.setAnimation(activeAnim);
      }
      renderInfoBox(entry, lastStats);
    };

    const renderRoster = () => {
      rosterList.innerHTML = '';
      const q = searchQuery.trim().toLowerCase();
      const filtered = catalog.filter((item) => {
        if (selectedElemFilter !== 'all' && item.element !== selectedElemFilter) return false;
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          item.id.toLowerCase().includes(q) ||
          item.rigId.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
        );
      });

      if (filtered.length === 0) {
        rosterList.appendChild(el('div', 'text-[11px] text-[var(--ui-mist)] p-2', 'Sin coincidencias.'));
        return;
      }

      if (!filtered.some((e) => e.id === selectedModelId)) {
        selectedModelId = filtered[0].id;
      }

      filtered.forEach((item, index) => {
        const selected = item.id === selectedModelId;
        const elemMeta = getElementMeta(item.element);
        const rowBtn = document.createElement('button');
        rowBtn.type = 'button';
        rowBtn.className = `min-w-[155px] md:min-w-0 w-full text-left px-2.5 py-2 flex items-center justify-between gap-2 border cursor-pointer shrink-0 ${
          selected
            ? 'bg-[var(--ui-surface-elevated)] border-[var(--ui-amber)] text-[var(--ui-cream)]'
            : 'bg-[var(--ui-surface-inset)] border-[var(--ui-border)] text-[var(--ui-mist)] hover:border-[var(--ui-border-strong)]'
        }`;

        const leftTxt = el('div', 'flex flex-col min-w-0');
        leftTxt.append(
          el('span', 'text-xs font-semibold text-[var(--ui-cream)] truncate', `${String(index + 1).padStart(2, '0')} · ${item.name}`),
          el('span', 'text-[10px] ms-mono text-[var(--ui-mist)] truncate', `${item.rigId} · ${item.rarity}`),
        );
        const dot = el('span', `w-2.5 h-2.5 rounded-full shrink-0 ${elemMeta.bgClass}`);
        rowBtn.append(leftTxt, dot);

        rowBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          selectedModelId = item.id;
          renderRoster();
          refreshSelectedModel();
        });
        rosterList.appendChild(rowBtn);
      });
    };

    searchInput.addEventListener('input', () => {
      searchQuery = searchInput.value;
      renderRoster();
      refreshSelectedModel();
    });

    renderRoster();
    refreshSelectedModel();

    pokedexGrid.append(leftCol, rightCol);
    panel.appendChild(pokedexGrid);
    container.appendChild(panel);
  };

  return {
    mount,
    updateStats: (stats) => {
      if (!statsEl) return;
      statsEl.textContent = `FPS ${stats.fps.toFixed(1)} · ${stats.frameMs.toFixed(1)} ms · llamadas ${stats.calls} · triángulos ${stats.triangles.toLocaleString()} · ${stats.internalWidth}×${stats.internalHeight} · ${stats.softwareGl ? 'WebGL software' : 'WebGL hardware'}`;
    },
    dispose: disposeViewer,
  };
}
