import type { MonsterSeedGameState } from '../core/GameState';
import { getNormalizedCreatureScale } from '../core/scales';
import {
  computePersonalityPosture,
  createCreatureViewer3D,
  resolveCreatureRigId,
  resolveSpeciesRarity,
  type CreatureAnimState,
  type CreatureViewer3DController,
} from '../creatures';
import { getAllSeeds, getSeedDef } from '../incubation/SeedDatabase';
import { getAllSolutions } from '../incubation/SolutionDatabase';
import { getAllMonsterSpecies, getAllSkills, getSkillsForMonster } from '../monsters/MonsterDatabase';
import type { ElementFamily } from '../monsters/types';
import {
  ENCYCLOPEDIA_MILESTONES,
  ENCYCLOPEDIA_ZONES,
  getEncyclopediaSummary,
  getRecipesForSpecies,
  getSpeciesDiscoveryStatus,
  parseRecipeKey,
} from '../progression/EncyclopediaSystem';
import { getAllItems } from '../progression/InventorySystem';
import {
  createArtDivider,
  createBar,
  createBtn,
  createElementBadge,
  createElementSigilSvg,
  el,
  getDamageTypeLabel,
  getElementMeta,
} from './uiHelpers';

export interface EncyclopediaUiCallbacks {
  onClose: () => void;
}

export interface EncyclopediaUiController {
  mount: (container: HTMLElement, state: MonsterSeedGameState) => void;
  dispose: () => void;
}

type EncTab = 'creatures' | 'alchemy' | 'items' | 'skills' | 'zones';
type CreatureFilter = 'all' | 'discovered' | 'obtained' | ElementFamily;

const PREVIEW_ANIMS: readonly { id: CreatureAnimState; label: string }[] = [
  { id: 'idle', label: 'Reposo' },
  { id: 'walk', label: 'Caminar' },
  { id: 'attack', label: 'Ataque' },
  { id: 'special', label: 'Especial' },
  { id: 'victory', label: 'Victoria' },
];

export function createEncyclopediaUI(callbacks: EncyclopediaUiCallbacks): EncyclopediaUiController {
  let activeTab: EncTab = 'creatures';
  let creatureFilter: CreatureFilter = 'all';
  let searchQuery = '';
  let selectedSpeciesId = 'emberling';
  let previewAnim: CreatureAnimState = 'idle';
  let viewer: CreatureViewer3DController | null = null;

  const disposeViewer = () => {
    if (viewer) {
      viewer.dispose();
      viewer = null;
    }
  };

  const mount = (container: HTMLElement, state: MonsterSeedGameState) => {
    disposeViewer();
    container.innerHTML = '';

    const enc = state.encyclopedia;
    const summary = getEncyclopediaSummary(enc);
    const allSpecies = getAllMonsterSpecies();
    if (!allSpecies.some((s) => s.id === selectedSpeciesId)) {
      selectedSpeciesId = allSpecies[0]?.id ?? 'emberling';
    }

    const panel = el(
      'div',
      'pixel-panel pointer-events-auto flex h-[min(88dvh,760px)] w-full max-w-[920px] flex-col gap-3 overflow-hidden p-4 text-xs md:p-5',
    );
    panel.dataset.ui = 'encyclopedia-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Enciclopedia de Campo');

    // Header
    const header = el('div', 'flex flex-wrap shrink-0 items-center justify-between gap-2 border-b border-[var(--ui-border)] pb-2.5');
    const titleCol = el('div', 'flex flex-col gap-1 min-w-0 flex-1');
    const titleLine = el('div', 'flex flex-wrap items-baseline gap-2.5');
    titleLine.append(
      el('h2', 'text-base md:text-lg font-semibold text-[var(--ui-cream)]', 'Enciclopedia de Campo'),
      el(
        'span',
        'ms-mono text-[11px] font-semibold text-[var(--ui-amber-bright)]',
        `${summary.totalDiscovered}/${summary.totalPossible} (${summary.percent}%)`,
      ),
    );
    const progressWrap = el('div', 'max-w-sm');
    progressWrap.appendChild(createBar(summary.totalDiscovered, summary.totalPossible, 'var(--ui-amber)', 'h-1.5'));
    titleCol.append(titleLine, progressWrap);

    const closeBtn = createBtn(
      'Cerrar',
      'ms-btn-sage min-h-10 px-3.5 text-xs font-bold cursor-pointer shrink-0 whitespace-nowrap',
      () => {
        disposeViewer();
        callbacks.onClose();
      },
    );
    header.append(titleCol, closeBtn);
    panel.appendChild(header);

    // Navigation Ghost Tabs
    const tabBar = el('div', 'ms-tab-bar shrink-0 overflow-x-auto');
    const tabs: { id: EncTab; label: string }[] = [
      { id: 'creatures', label: `Criaturas ${summary.creaturesSeen}/${summary.creaturesTotal}` },
      { id: 'alchemy', label: `Alquimia ${summary.seedsDiscovered + summary.solutionsDiscovered}/${summary.seedsTotal + summary.solutionsTotal}` },
      { id: 'items', label: `Objetos ${summary.itemsDiscovered}/${summary.itemsTotal}` },
      { id: 'skills', label: `Técnicas ${summary.skillsDiscovered}/${summary.skillsTotal}` },
      { id: 'zones', label: `Zonas e Hitos ${summary.milestonesUnlocked}/${summary.milestonesTotal}` },
    ];
    for (const t of tabs) {
      tabBar.appendChild(
        createBtn(
          t.label,
          `ms-tab-btn text-[11px] md:text-xs cursor-pointer whitespace-nowrap shrink-0 ${activeTab === t.id ? 'is-active' : ''}`,
          () => {
            if (activeTab === t.id) return;
            activeTab = t.id;
            mount(container, state);
          },
        ),
      );
    }
    panel.appendChild(tabBar);

    if (activeTab === 'creatures') {
      const layout = el('div', 'grid min-h-0 flex-1 grid-cols-1 gap-3.5 md:grid-cols-[260px_minmax(0,1fr)] overflow-hidden');

      const leftCol = el('div', 'flex min-h-0 flex-col gap-2 overflow-hidden');
      const searchInput = document.createElement('input');
      searchInput.type = 'search';
      searchInput.placeholder = 'Filtrar criaturas descubiertas...';
      searchInput.value = searchQuery;
      searchInput.className = 'w-full px-3 py-2 text-xs';
      leftCol.appendChild(searchInput);

      const filtersEl = el('div', 'flex flex-wrap gap-1');
      const filterDefs: { id: CreatureFilter; label: string }[] = [
        { id: 'all', label: 'Todas' },
        { id: 'discovered', label: 'Descubiertas' },
        { id: 'obtained', label: 'Criadas' },
        { id: 'ignis', label: 'Ignis' },
        { id: 'sylva', label: 'Sylva' },
        { id: 'aqua', label: 'Aqua' },
        { id: 'wind', label: 'Viento' },
      ];
      for (const f of filterDefs) {
        filtersEl.appendChild(
          createBtn(
            f.label,
            `px-2 py-1 min-h-8 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
              creatureFilter === f.id ? 'ms-btn-primary' : 'ms-btn-secondary text-[var(--ui-mist)]'
            }`,
            () => {
              creatureFilter = f.id;
              mount(container, state);
            },
          ),
        );
      }
      leftCol.appendChild(filtersEl);

      const listEl = el('div', 'flex md:flex-col gap-1.5 overflow-x-auto md:overflow-x-hidden md:overflow-y-auto overscroll-contain pb-1 md:pr-1 min-h-0 max-h-[96px] md:max-h-none flex-1');
      leftCol.appendChild(listEl);

      const rightCol = el('div', 'flex min-h-0 flex-col gap-3 overflow-y-auto overscroll-contain pr-1');

      const renderDetail = () => {
        disposeViewer();
        rightCol.innerHTML = '';

        const sp = allSpecies.find((s) => s.id === selectedSpeciesId) ?? allSpecies[0];
        if (!sp) return;
        const status = getSpeciesDiscoveryStatus(enc, sp.id);
        const elemMeta = getElementMeta(sp.element);

        if (status === 'undiscovered') {
          const mysteryCard = el('div', 'py-10 px-5 flex flex-col items-center justify-center text-center gap-3');
          mysteryCard.innerHTML = `
            <div class="w-16 h-16 rounded-full bg-[var(--ui-surface-inset)] border border-[var(--ui-border-strong)] flex items-center justify-center text-xl ms-display font-bold text-[var(--ui-amber)]">?</div>
          `;
          mysteryCard.append(
            el('h3', 'ms-display text-lg font-semibold text-[var(--ui-cream)]', 'Especie por descubrir'),
            el(
              'p',
              'text-xs text-[var(--ui-mist)] max-w-md leading-relaxed',
              'Aún no has avistado ni gestado esta criatura. Explora las zonas salvajes, combate en la Arena o experimenta en la Incubadora.',
            ),
            el(
              'div',
              'text-[11px] ms-mono text-[var(--ui-amber)] pt-1',
              `Pista elemental · afinidad ${elemMeta.label}`,
            ),
          );
          rightCol.appendChild(mysteryCard);
          return;
        }

        // Seen or Obtained: Live 3D Stage
        const stageCard = el('div', 'ms-stat-ledger flex flex-col overflow-hidden shrink-0');
        const stageTop = el('div', 'flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[var(--ui-border)]/70');
        const titleGroup = el('div', 'flex items-center gap-2.5 min-w-0 flex-wrap');
        titleGroup.append(
          el('h3', 'ms-display text-base font-bold text-[var(--ui-cream)] truncate', sp.name),
          createElementBadge(sp.element),
          el(
            'span',
            `text-[10px] font-semibold uppercase tracking-wider ${
              status === 'obtained' ? 'text-[var(--ui-sage)]' : 'text-[var(--ui-amber)]'
            }`,
            status === 'obtained'
              ? enc.mutatedSpecies.includes(sp.id)
                ? 'Criada · Mutada'
                : 'Registrada'
              : 'Avistada',
          ),
        );
        const resetCamBtn = createBtn(
          'Centrar 3D',
          'ms-btn-secondary px-2.5 py-1 min-h-8 text-[11px] font-semibold cursor-pointer whitespace-nowrap',
          () => viewer?.resetCamera(),
        );
        stageTop.append(titleGroup, resetCamBtn);

        const canvasWrap = el('div', 'relative w-full');
        const canvasHost = el('div', 'w-full h-[200px] md:h-[236px]');
        canvasWrap.append(
          canvasHost,
          el(
            'span',
            'pointer-events-none absolute bottom-1.5 right-2.5 text-[10px] ms-mono text-[var(--ui-mist)]/80',
            'Arrastra para girar · Rueda para zoom',
          ),
        );
        stageCard.append(stageTop, canvasWrap);
        rightCol.appendChild(stageCard);

        const animBar = el('div', 'flex flex-wrap items-center gap-1.5 shrink-0');
        const animBtns: HTMLButtonElement[] = [];
        for (const a of PREVIEW_ANIMS) {
          const btn = createBtn(
            a.label,
            `px-2.5 py-1 min-h-8 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
              previewAnim === a.id ? 'ms-btn-sage' : 'ms-btn-secondary text-[var(--ui-cream)]'
            }`,
            () => {
              previewAnim = a.id;
              animBtns.forEach((b, i) => {
                const on = PREVIEW_ANIMS[i].id === previewAnim;
                b.className = `px-2.5 py-1 min-h-8 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                  on ? 'ms-btn-sage' : 'ms-btn-secondary text-[var(--ui-cream)]'
                }`;
              });
              viewer?.setAnimation(a.id);
            },
          );
          animBtns.push(btn);
          animBar.appendChild(btn);
        }
        rightCol.appendChild(animBar);

        const rigId = resolveCreatureRigId(sp.id, sp.archetype);
        viewer = createCreatureViewer3D(canvasHost);
        viewer.setModel({
          speciesId: sp.id,
          rigId,
          element: sp.element,
          paletteColors: sp.paletteColors,
          behavior: sp.defaultBehavior,
          agility: sp.baseStats.agility,
          scale: getNormalizedCreatureScale(rigId, 'combat'),
          mutationPreset: 'none',
        });
        if (previewAnim !== 'idle') {
          viewer.setAnimation(previewAnim);
        }

        // Species lore & ledger
        const rarity = resolveSpeciesRarity(sp.id, enc.mutatedSpecies.includes(sp.id));
        const posture = computePersonalityPosture(sp.defaultBehavior, sp.baseStats.agility);
        rightCol.append(
          el('div', 'text-[11px] text-[var(--ui-mist)]', `${sp.category} · Rareza ${rarity} · Temperamento ${posture.label}`),
          el('p', 'text-xs text-[var(--ui-cream)]/95 leading-relaxed', sp.description),
        );

        if (status === 'seen') {
          rightCol.appendChild(
            el(
              'div',
              'ms-band px-3 py-2 text-[11px] text-[var(--ui-amber)]',
              'Especie avistada. Incúbala en tu cámara para desbloquear su ficha completa de atributos, técnicas y fórmula.',
            ),
          );
        } else {
          const statsGrid = el('div', 'ms-stat-ledger grid grid-cols-2 sm:grid-cols-4 gap-2 p-2.5 text-[11px] ms-mono');
          statsGrid.innerHTML = `
            <span>PV <strong class="text-[var(--ui-sage)]">${sp.baseStats.hp}</strong></span>
            <span>PM <strong class="text-[var(--ui-teal)]">${sp.baseStats.mp}</strong></span>
            <span>ATQ <strong class="text-[var(--ui-cream)]">${sp.baseStats.physicalAttack}</strong></span>
            <span>DEF <strong class="text-[var(--ui-cream)]">${sp.baseStats.physicalDefense}</strong></span>
            <span>D.MNT <strong class="text-[var(--ui-cream)]">${sp.baseStats.mentalDefense}</strong></span>
            <span>AGI <strong class="text-[var(--ui-amber)]">${sp.baseStats.agility}</strong></span>
            <span>ACT <strong class="text-[var(--ui-cream)]">${sp.baseStats.actionPower}</strong></span>
            <span>ELEM <strong class="text-[var(--ui-coral)]">${sp.baseStats.elementalPower}</strong></span>
          `;
          rightCol.appendChild(statsGrid);

          const knownSkills = getSkillsForMonster([...sp.startingSkills, ...sp.unlockableSkills]).filter((sk) =>
            enc.discoveredSkills.includes(sk.id) || sp.startingSkills.includes(sk.id),
          );
          if (knownSkills.length > 0) {
            const skRow = el('div', 'flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]');
            skRow.appendChild(el('span', 'text-[var(--ui-mist)] font-medium', 'Técnicas:'));
            for (const sk of knownSkills) {
              skRow.appendChild(el('span', 'text-[var(--ui-cream)]', `${sk.name} · ${sk.cost} PM`));
            }
            rightCol.appendChild(skRow);
          }

          rightCol.appendChild(createArtDivider('Fórmulas registradas'));
          const recipes = getRecipesForSpecies(enc, sp.id);
          if (recipes.length === 0) {
            rightCol.appendChild(el('span', 'text-[11px] text-[var(--ui-mist)]', 'Especie inicial · aún sin fórmula incubada registrada.'));
          } else {
            for (const rec of recipes) {
              const seedDef = getSeedDef(rec.seedId);
              rightCol.appendChild(
                el(
                  'span',
                  'text-[11px] text-[var(--ui-cream)]',
                  `${seedDef?.name ?? rec.seedId} · Temperatura ${rec.temperature}`,
                ),
              );
            }
          }
        }
      };

      const renderList = () => {
        listEl.innerHTML = '';
        const q = searchQuery.trim().toLowerCase();
        const filtered = allSpecies.filter((sp) => {
          const status = getSpeciesDiscoveryStatus(enc, sp.id);
          if (creatureFilter === 'discovered' && status === 'undiscovered') return false;
          if (creatureFilter === 'obtained' && status !== 'obtained') return false;
          if (
            creatureFilter !== 'all' &&
            creatureFilter !== 'discovered' &&
            creatureFilter !== 'obtained' &&
            sp.element !== creatureFilter
          ) {
            return false;
          }
          if (!q) return true;
          if (status === 'undiscovered') return false;
          return sp.name.toLowerCase().includes(q) || sp.category.toLowerCase().includes(q);
        });

        if (filtered.length === 0) {
          listEl.appendChild(el('div', 'text-[11px] text-[var(--ui-mist)] p-2', 'Sin entradas que coincidan con este filtro.'));
          return;
        }
        if (!filtered.some((s) => s.id === selectedSpeciesId)) {
          selectedSpeciesId = filtered[0].id;
        }

        filtered.forEach((sp) => {
          const idx = allSpecies.findIndex((x) => x.id === sp.id) + 1;
          const status = getSpeciesDiscoveryStatus(enc, sp.id);
          const selected = sp.id === selectedSpeciesId;
          const displayName = status === 'undiscovered' ? '???' : sp.name;
          const subLabel =
            status === 'obtained'
              ? enc.mutatedSpecies.includes(sp.id)
                ? 'Criada · Mutada'
                : 'Registrada'
              : status === 'seen'
                ? 'Avistada'
                : 'Por descubrir';

          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `min-w-[155px] md:min-w-0 w-full text-left px-2.5 py-2 flex items-center justify-between gap-2 border cursor-pointer shrink-0 ${
            selected
              ? 'bg-[var(--ui-surface-elevated)] border-[var(--ui-amber)] text-[var(--ui-cream)]'
              : 'bg-[var(--ui-surface-inset)] border-[var(--ui-border)] text-[var(--ui-mist)] hover:border-[var(--ui-border-strong)]'
          }`;

          const txtCol = el('div', 'flex flex-col min-w-0');
          txtCol.append(
            el(
              'span',
              `text-xs font-semibold truncate ${status === 'undiscovered' ? 'text-[var(--ui-mist)]' : 'text-[var(--ui-cream)]'}`,
              `${String(idx).padStart(2, '0')} · ${displayName}`,
            ),
            el(
              'span',
              `text-[10px] ms-mono truncate ${status === 'obtained' ? 'text-[var(--ui-sage)]' : status === 'seen' ? 'text-[var(--ui-amber)]' : 'text-[var(--ui-muted)]'}`,
              subLabel,
            ),
          );
          btn.append(txtCol, status === 'undiscovered' ? el('span', 'text-[11px] text-[var(--ui-muted)] ms-mono', '—') : createElementSigilSvg(sp.element, 'w-3.5 h-3.5 shrink-0'));

          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            selectedSpeciesId = sp.id;
            renderList();
            renderDetail();
          });
          listEl.appendChild(btn);
        });
      };

      searchInput.addEventListener('input', () => {
        searchQuery = searchInput.value;
        renderList();
        renderDetail();
      });

      renderList();
      renderDetail();

      layout.append(leftCol, rightCol);
      panel.appendChild(layout);
      container.appendChild(panel);
      return;
    }

    const scrollBody = el('div', 'min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1 flex flex-col gap-4');
    scrollBody.dataset.ui = 'encyclopedia-scroll';

    if (activeTab === 'alchemy') {
      const recSec = el('section', 'flex flex-col gap-2');
      recSec.appendChild(createArtDivider(`Fórmulas documentadas (${enc.discoveredRecipes.length})`));
      if (enc.discoveredRecipes.length === 0) {
        recSec.appendChild(
          el(
            'div',
            'py-3 text-xs text-[var(--ui-mist)]',
            'Aún no has completado ninguna incubación nueva. Combina semilla, temperatura (1-9) y soluciones para documentar tu primera fórmula.',
          ),
        );
      } else {
        const recGrid = el('div', 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2');
        for (const key of enc.discoveredRecipes) {
          const parsed = parseRecipeKey(key);
          if (!parsed) continue;
          const seedDef = getSeedDef(parsed.seedId);
          const spDef = allSpecies.find((s) => s.id === parsed.speciesId);
          const card = el('div', 'ms-card p-2.5 flex flex-col gap-0.5');
          card.append(
            el('div', 'text-xs font-semibold text-[var(--ui-cream)]', spDef?.name ?? parsed.speciesId),
            el('div', 'text-[11px] text-[var(--ui-mist)]', `${seedDef?.name ?? parsed.seedId} · Temp ${parsed.temperature}`),
          );
          recGrid.appendChild(card);
        }
        recSec.appendChild(recGrid);
      }
      scrollBody.appendChild(recSec);

      const seedSec = el('section', 'flex flex-col gap-2');
      seedSec.appendChild(createArtDivider(`Semillas botánicas (${summary.seedsDiscovered}/${summary.seedsTotal})`));
      const seedGrid = el('div', 'grid grid-cols-1 md:grid-cols-2 gap-x-4 divide-y divide-[var(--ui-border)]/35');
      for (const s of getAllSeeds()) {
        const found = enc.discoveredSeeds.includes(s.id);
        const row = el('div', 'py-2.5 flex flex-col gap-1');
        if (found) {
          const temps = `${s.compatibleTemps[0]}-${s.compatibleTemps[s.compatibleTemps.length - 1]}`;
          const head = el('div', 'flex items-center justify-between gap-2');
          head.append(
            el('span', 'text-xs font-bold text-[var(--ui-cream)]', s.name),
            el('span', 'text-[10px] ms-mono text-[var(--ui-amber)]', s.rarity),
          );
          row.append(
            head,
            el('p', 'text-[11px] text-[var(--ui-mist)] leading-relaxed', s.description),
            el('span', 'text-[10px] ms-mono text-[var(--ui-sage)]', `${s.familyLabel} · Temps óptimas ${temps} · ${s.discoveryInfo}`),
          );
        } else {
          row.append(
            el('span', 'text-xs font-semibold text-[var(--ui-muted)]', 'Semilla por descubrir'),
            el('span', 'text-[11px] text-[var(--ui-mist)]', `Familia ${s.familyLabel} · Recoge brotes brillantes en el mapa, vence en la Arena o visita la tienda.`),
          );
        }
        seedGrid.appendChild(row);
      }
      seedSec.appendChild(seedGrid);
      scrollBody.appendChild(seedSec);

      const solSec = el('section', 'flex flex-col gap-2');
      solSec.appendChild(createArtDivider(`Soluciones alquímicas (${summary.solutionsDiscovered}/${summary.solutionsTotal})`));
      const solGrid = el('div', 'grid grid-cols-1 md:grid-cols-2 gap-x-4 divide-y divide-[var(--ui-border)]/35');
      for (const sol of getAllSolutions()) {
        const found = enc.discoveredSolutions.includes(sol.id);
        const row = el('div', 'py-2.5 flex flex-col gap-1');
        if (found) {
          const head = el('div', 'flex items-center justify-between gap-2');
          head.append(
            el('span', 'text-xs font-bold text-[var(--ui-cream)]', sol.name),
            el('span', 'text-[10px] text-[var(--ui-teal)] font-semibold', sol.categoryLabel),
          );
          row.append(head, el('p', 'text-[11px] text-[var(--ui-mist)] leading-relaxed', sol.description));
        } else {
          row.append(
            el('span', 'text-xs font-semibold text-[var(--ui-muted)]', 'Solución por descubrir'),
            el('span', 'text-[11px] text-[var(--ui-mist)]', `Categoría ${sol.categoryLabel} · Encuentra frascos en el mundo o adquiérelos en la tienda.`),
          );
        }
        solGrid.appendChild(row);
      }
      solSec.appendChild(solGrid);
      scrollBody.appendChild(solSec);
    } else if (activeTab === 'items') {
      const grid = el('div', 'grid grid-cols-1 md:grid-cols-2 gap-x-4 divide-y divide-[var(--ui-border)]/35');
      for (const it of getAllItems()) {
        const found = enc.discoveredItems.includes(it.id);
        const row = el('div', 'py-2.5 flex flex-col gap-1');
        if (found) {
          const head = el('div', 'flex items-center justify-between gap-2');
          head.append(
            el('span', 'text-xs font-bold text-[var(--ui-cream)]', it.name),
            el('span', 'text-[10px] ms-mono text-[var(--ui-amber)]', `${it.buyPrice} oro`),
          );
          row.append(head, el('p', 'text-[11px] text-[var(--ui-mist)] leading-relaxed', it.description));
        } else {
          row.append(
            el('span', 'text-xs font-semibold text-[var(--ui-muted)]', 'Objeto por descubrir'),
            el('span', 'text-[11px] text-[var(--ui-mist)]', 'Recoge objetos del claro o cómpralos en el puesto de Lyra para registrarlos.'),
          );
        }
        grid.appendChild(row);
      }
      scrollBody.appendChild(grid);
    } else if (activeTab === 'skills') {
      const grid = el('div', 'grid grid-cols-1 md:grid-cols-2 gap-x-4 divide-y divide-[var(--ui-border)]/35');
      for (const sk of getAllSkills()) {
        const found = enc.discoveredSkills.includes(sk.id);
        const row = el('div', 'py-2.5 flex flex-col gap-1');
        if (found) {
          const dt = getDamageTypeLabel(sk.damageType);
          const head = el('div', 'flex items-center justify-between gap-2');
          head.append(
            el('span', 'text-xs font-bold text-[var(--ui-cream)]', sk.name),
            el('span', 'text-[10px] ms-mono text-[var(--ui-teal)]', `${sk.cost} PM · Alc ${sk.range}`),
          );
          const metaLine = el('div', 'flex items-center gap-2.5 text-[10px]');
          metaLine.append(
            el('span', `font-semibold uppercase tracking-wider ${dt.toneClass}`, dt.label),
            createElementBadge(sk.element),
          );
          if (sk.power > 0) {
            metaLine.appendChild(el('span', 'ms-mono text-[var(--ui-mist)]', `Pod ${sk.power}`));
          }
          row.append(head, metaLine, el('p', 'text-[11px] text-[var(--ui-mist)] leading-relaxed', sk.description));
        } else {
          row.append(
            el('span', 'text-xs font-semibold text-[var(--ui-muted)]', 'Técnica por descubrir'),
            el('span', 'text-[11px] text-[var(--ui-mist)]', 'Desbloquea técnicas entrenando criaturas o preséncialas durante un combate táctico.'),
          );
        }
        grid.appendChild(row);
      }
      scrollBody.appendChild(grid);
    } else {
      const zSec = el('section', 'flex flex-col gap-2');
      zSec.appendChild(createArtDivider(`Regiones del Claro (${summary.zonesDiscovered}/${summary.zonesTotal})`));
      const zGrid = el('div', 'grid grid-cols-1 md:grid-cols-3 gap-2.5');
      for (const z of ENCYCLOPEDIA_ZONES) {
        const visited = enc.discoveredZones.includes(z.id);
        const unlocked = state.unlockedZones.includes(z.id);
        const card = el('div', 'ms-card p-3 flex flex-col gap-1');
        const head = el('div', 'flex items-center justify-between gap-2');
        head.append(
          el('span', 'text-xs font-bold text-[var(--ui-cream)]', visited || unlocked ? z.name : 'Región sin explorar'),
          el(
            'span',
            `text-[10px] font-semibold uppercase tracking-wider ${
              visited ? 'text-[var(--ui-sage)]' : unlocked ? 'text-[var(--ui-amber)]' : 'text-[var(--ui-muted)]'
            }`,
            visited ? 'Explorada' : unlocked ? 'Abierta' : 'Bloqueada',
          ),
        );
        card.append(head, el('p', 'text-[11px] text-[var(--ui-mist)] leading-relaxed', z.hint));
        zGrid.appendChild(card);
      }
      zSec.appendChild(zGrid);
      scrollBody.appendChild(zSec);

      const mSec = el('section', 'flex flex-col gap-2');
      mSec.appendChild(createArtDivider(`Hitos de investigación (${summary.milestonesUnlocked}/${summary.milestonesTotal})`));
      const statsStrip = el('div', 'ms-stat-ledger p-2.5 flex flex-wrap gap-4 text-[11px] ms-mono text-[var(--ui-cream)]');
      statsStrip.innerHTML = `
        <span>Incubaciones: <strong class="text-[var(--ui-amber)]">${enc.totalIncubations}</strong></span>
        <span>Mutaciones: <strong class="text-[var(--ui-plum)]">${enc.totalMutations}</strong></span>
        <span>Combates ganados: <strong class="text-[var(--ui-sage)]">${enc.totalBattlesWon}</strong></span>
      `;
      mSec.appendChild(statsStrip);

      const mGrid = el('div', 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2');
      for (const m of ENCYCLOPEDIA_MILESTONES) {
        const done = enc.milestones.includes(m.id);
        const card = el(
          'div',
          `p-2.5 border-l-2 flex flex-col gap-1 ${done ? 'border-[var(--ui-sage)]' : 'border-[var(--ui-border)] opacity-80'}`,
        );
        const head = el('div', 'flex items-center justify-between gap-2');
        head.append(
          el('span', 'text-xs font-bold text-[var(--ui-cream)]', m.title),
          el(
            'span',
            `text-[10px] font-semibold uppercase tracking-wider ${done ? 'text-[var(--ui-sage)]' : 'text-[var(--ui-muted)]'}`,
            done ? 'Logrado' : 'Pendiente',
          ),
        );
        card.append(head, el('p', 'text-[11px] text-[var(--ui-mist)] leading-relaxed', m.description));
        mGrid.appendChild(card);
      }
      mSec.appendChild(mGrid);
      scrollBody.appendChild(mSec);
    }

    panel.appendChild(scrollBody);
    container.appendChild(panel);
  };

  return {
    mount,
    dispose: disposeViewer,
  };
}
