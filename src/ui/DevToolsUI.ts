import { createBtn, el } from './uiHelpers';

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
  ditherStrength: 0.25,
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
}

export interface DevToolsUiController {
  mount: (container: HTMLElement, settings: DevToolsSettings, callbacks: DevToolsCallbacks) => void;
  updateStats: (stats: DevToolsStats) => void;
}

function section(title: string): HTMLElement {
  return el('section', 'flex flex-col gap-2 border-t border-[var(--c16)] pt-2.5', title);
}

export function createDevToolsUI(): DevToolsUiController {
  let statsEl: HTMLElement | null = null;

  const mount = (container: HTMLElement, settings: DevToolsSettings, callbacks: DevToolsCallbacks) => {
    container.innerHTML = '';
    const panel = el(
      'div',
      'pixel-panel pointer-events-auto flex max-h-[88dvh] w-full max-w-[760px] flex-col gap-3 overflow-hidden p-3 text-xs font-bold md:p-4',
    );
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Herramientas de desarrollo');

    const header = el('div', 'flex shrink-0 items-center justify-between gap-2 border-b border-[var(--c16)] pb-2');
    const heading = el('div', 'flex flex-col gap-0.5');
    heading.append(
      el('h2', 'text-base font-bold text-[var(--c15)]', 'Consola del motor'),
      el('span', 'text-[10px] text-[var(--c16)]', 'Cambios temporales · no se guardan en la partida'),
    );
    const headerActions = el('div', 'flex shrink-0 gap-1.5');
    headerActions.append(
      createBtn(
        'Restablecer',
        'min-h-10 px-2.5 bg-[var(--c55)] border-2 border-[var(--c16)] text-[var(--c15)] text-[10px] font-bold cursor-pointer',
        () => {
          callbacks.onReset();
          mount(container, callbacks.getSettings(), callbacks);
        },
      ),
      createBtn(
        'Cerrar',
        'min-h-10 px-3 bg-[var(--c43)] border-2 border-[var(--c1)] text-[var(--c4)] text-xs font-bold cursor-pointer',
        callbacks.onClose,
      ),
    );
    header.append(heading, headerActions);
    panel.appendChild(header);

    const content = el('div', 'min-h-0 overflow-y-auto overscroll-contain pr-1');
    const columns = el('div', 'grid grid-cols-1 gap-4 md:grid-cols-2');
    content.appendChild(columns);

    const addToggle = (parent: HTMLElement, label: string, value: boolean, update: (next: boolean) => void) => {
      const row = el('label', 'flex min-h-11 items-center justify-between gap-3 border-b border-[var(--c16)]/40 py-1');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = value;
      input.className = 'h-5 w-5 shrink-0 accent-[var(--c24)]';
      input.addEventListener('change', () => update(input.checked));
      row.append(el('span', 'text-[var(--c15)]', label), input);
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
      const line = el('span', 'flex items-center justify-between gap-2 text-[var(--c15)]');
      const output = el('output', 'min-w-12 text-right text-[var(--c24)]', format(value));
      line.append(el('span', '', label), output);
      const input = document.createElement('input');
      input.type = 'range';
      input.min = String(min);
      input.max = String(max);
      input.step = String(step);
      input.value = String(value);
      input.className = 'min-h-8 w-full accent-[var(--c24)]';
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
      el('p', 'text-[10px] leading-relaxed text-[var(--c16)]', 'La cuantización de paleta LUT sigue activa; el postprocesado controla bloom y gradación.'),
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

    const camera = section('Cámara');
    addRange(camera, 'Distancia', 4.6, 12.5, 0.1, settings.cameraZoom, (value) => value.toFixed(1), (value) =>
      callbacks.onChange({ cameraZoom: value }),
    );
    addRange(camera, 'Inclinación', 20, 75, 1, settings.cameraPitch, (value) => `${value.toFixed(0)}°`, (value) =>
      callbacks.onChange({ cameraPitch: value }),
    );
    addRange(camera, 'Órbita horizontal', -180, 180, 1, settings.cameraYaw, (value) => `${value.toFixed(0)}°`, (value) =>
      callbacks.onChange({ cameraYaw: value }),
    );
    columns.appendChild(camera);

    const statsSection = section('Diagnóstico');
    statsEl = el('p', 'text-[10px] font-mono leading-relaxed text-[var(--c15)]', 'Midiendo motor…');
    statsSection.appendChild(statsEl);
    columns.appendChild(statsSection);

    panel.appendChild(content);
    container.appendChild(panel);
  };

  return {
    mount,
    updateStats: (stats) => {
      if (!statsEl) return;
      statsEl.textContent = `FPS ${stats.fps.toFixed(1)} · ${stats.frameMs.toFixed(1)} ms · llamadas ${stats.calls} · triángulos ${stats.triangles.toLocaleString()} · ${stats.internalWidth}×${stats.internalHeight} · ${stats.softwareGl ? 'WebGL software' : 'WebGL hardware'}`;
    },
  };
}
