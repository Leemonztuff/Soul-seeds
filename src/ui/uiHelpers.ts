import type { DamageType, ElementFamily } from '../monsters/types';

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createBtn(
  label: string,
  className: string,
  onClick: () => void,
  opts?: { disabled?: boolean; ariaLabel?: string; title?: string },
): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.className = className;
  if (opts?.disabled) b.disabled = true;
  if (opts?.ariaLabel) b.setAttribute('aria-label', opts.ariaLabel);
  if (opts?.title) b.title = opts.title;
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick();
  });
  return b;
}

export function getElementMeta(elType: ElementFamily): {
  label: string;
  bgClass: string;
  textClass: string;
  toneClass: string;
  colorVar: string;
} {
  switch (elType) {
    case 'ignis':
      return {
        label: 'Ignis',
        bgClass: 'bg-[var(--ui-coral)]',
        textClass: 'text-[var(--ui-cream)]',
        toneClass: 'text-[var(--ui-coral)]',
        colorVar: 'var(--ui-coral)',
      };
    case 'sylva':
      return {
        label: 'Sylva',
        bgClass: 'bg-[var(--ui-sage)]',
        textClass: 'text-[var(--ui-obsidian)]',
        toneClass: 'text-[var(--ui-sage)]',
        colorVar: 'var(--ui-sage)',
      };
    case 'aqua':
      return {
        label: 'Aqua',
        bgClass: 'bg-[var(--ui-teal)]',
        textClass: 'text-[var(--ui-obsidian)]',
        toneClass: 'text-[var(--ui-teal)]',
        colorVar: 'var(--ui-teal)',
      };
    case 'wind':
      return {
        label: 'Viento',
        bgClass: 'bg-[var(--ui-amber)]',
        textClass: 'text-[var(--ui-amber-ink)]',
        toneClass: 'text-[var(--ui-amber)]',
        colorVar: 'var(--ui-amber)',
      };
    default:
      return {
        label: 'Neutral',
        bgClass: 'bg-[var(--ui-surface-elevated)]',
        textClass: 'text-[var(--ui-cream)]',
        toneClass: 'text-[var(--ui-mist)]',
        colorVar: 'var(--ui-mist)',
      };
  }
}

export function getDamageTypeLabel(dt: DamageType): {
  label: string;
  bgClass: string;
  toneClass: string;
} {
  if (dt === 'physical') {
    return {
      label: 'Físico',
      bgClass: 'bg-[var(--ui-coral)] text-[var(--ui-cream)]',
      toneClass: 'text-[var(--ui-coral)]',
    };
  }
  if (dt === 'magic') {
    return {
      label: 'Mágico',
      bgClass: 'bg-[var(--ui-teal)] text-[var(--ui-obsidian)]',
      toneClass: 'text-[var(--ui-teal)]',
    };
  }
  return {
    label: 'Apoyo',
    bgClass: 'bg-[var(--ui-sage)] text-[var(--ui-obsidian)]',
    toneClass: 'text-[var(--ui-sage)]',
  };
}

/**
 * Emblema elemental artesanal sin cajas redondeadas ni pills estáticas.
 */
export function createElementSigilSvg(
  elType: ElementFamily,
  className = 'w-3.5 h-3.5 shrink-0',
): SVGSVGElement {
  const meta = getElementMeta(elType);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', `${className} ${meta.toneClass}`);

  if (elType === 'ignis') {
    svg.innerHTML = `
      <path d="M12 2.5C15.5 6.8 18 10 18 14a6 6 0 1 1-12 0c0-2.6 1.2-5 3.1-7.2.4 1.6 1.4 2.5 2.4 2.6-.7-2.2-.3-4.6.5-6.9Z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"/>
      <path d="M12 11.5c1.5 1.6 2.3 2.9 2.3 4.3a2.3 2.3 0 1 1-4.6 0c0-1.4.8-2.7 2.3-4.3Z" fill="currentColor"/>
    `;
  } else if (elType === 'sylva') {
    svg.innerHTML = `
      <path d="M12 3.5c4.5 2.4 7 6.2 7 10.2a7 7 0 0 1-14 0c0-4 2.5-7.8 7-10.2Z" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"/>
      <path d="M12 7v12.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
      <path d="M12 13l3.6-2.8M12 16l-3.6-2.8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
    `;
  } else if (elType === 'aqua') {
    svg.innerHTML = `
      <path d="M12 3c3.8 4.6 6.2 8 6.2 11.2a6.2 6.2 0 1 1-12.4 0C5.8 11 8.2 7.6 12 3Z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"/>
      <path d="M8.8 15.2c1.1 1.4 2.8 2 4.7 1.4" stroke="currentColor" stroke-width="1.55" stroke-linecap="round"/>
    `;
  } else if (elType === 'wind') {
    svg.innerHTML = `
      <path d="M4 10h11.5a2.5 2.5 0 1 0-2.3-3.5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>
      <path d="M3 14.5h14.5a2.5 2.5 0 1 1-2.2 3.7" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>
      <circle cx="7" cy="18.2" r="1.3" fill="currentColor"/>
    `;
  } else {
    svg.innerHTML = `
      <polygon points="12,3 14.8,9.2 21,12 14.8,14.8 12,21 9.2,14.8 3,12 9.2,9.2" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round"/>
      <circle cx="12" cy="12" r="2" fill="currentColor"/>
    `;
  }

  return svg;
}

/**
 * Etiqueta elemental tipográfica + sigilo sin caja pill.
 */
export function createElementBadge(
  elType: ElementFamily,
  className = 'inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.06em] shrink-0',
): HTMLElement {
  const meta = getElementMeta(elType);
  const wrap = el('span', `${className} ${meta.toneClass}`);
  wrap.append(createElementSigilSvg(elType, 'w-3.5 h-3.5 shrink-0'), el('span', '', meta.label));
  return wrap;
}

/**
 * Divisor ornamental con diamante semilla central.
 */
export function createArtDivider(label?: string): HTMLElement {
  const row = el('div', 'flex items-center gap-2.5 w-full my-0.5');
  const left = el('div', 'ms-hairline flex-1');
  const right = el('div', 'ms-hairline flex-1');
  if (label) {
    row.append(
      left,
      el('span', 'text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--ui-amber)] shrink-0', label),
      right,
    );
  } else {
    const gem = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    gem.setAttribute('viewBox', '0 0 16 16');
    gem.setAttribute('width', '12');
    gem.setAttribute('height', '12');
    gem.setAttribute('aria-hidden', 'true');
    gem.setAttribute('class', 'shrink-0 text-[var(--ui-amber)]');
    gem.innerHTML = '<polygon points="8,1 14,8 8,15 2,8" fill="currentColor" fill-opacity="0.3" stroke="currentColor" stroke-width="1.2"/>';
    row.append(left, gem, right);
  }
  return row;
}

export function createBar(
  value: number,
  max: number,
  fillVar: string,
  heightClass = 'h-2',
  previousPct?: number,
): HTMLDivElement {
  const pct = max > 0 ? Math.max(0, Math.min(100, Math.round((value / max) * 100))) : 0;
  const track = el('div', `ms-bar-track ${heightClass}`);
  if (previousPct !== undefined && previousPct > pct) {
    const ghost = el('div', 'ms-bar-ghost');
    ghost.style.width = `${previousPct}%`;
    ghost.style.backgroundColor = 'var(--ui-amber-bright)';
    track.appendChild(ghost);
    requestAnimationFrame(() => {
      ghost.style.width = `${pct}%`;
    });
  }
  const fill = el('div', 'ms-bar-fill');
  fill.style.width = `${pct}%`;
  fill.style.backgroundColor = fillVar;
  track.appendChild(fill);
  return track;
}

/**
 * Emblema maestro sin caja rectangular: cristal semilla botánico + hojas curvas + aureola celestial + tipografía editorial.
 */
export function createMonsterSeedLogoSvg(compact = false): string {
  const w = compact ? 250 : 370;
  const h = compact ? 102 : 162;
  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 370 162" width="${w}" height="${h}" role="img" aria-label="Monster Seed: Reborn" class="block pointer-events-none select-none">
      <defs>
        <linearGradient id="msGoldGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--ui-amber-bright)"/>
          <stop offset="55%" stop-color="var(--ui-amber)"/>
          <stop offset="100%" stop-color="var(--ui-amber-deep)"/>
        </linearGradient>
        <linearGradient id="msLeafGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="var(--ui-sage)"/>
          <stop offset="100%" stop-color="var(--ui-teal)"/>
        </linearGradient>
        <linearGradient id="msRuleGrad" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="var(--ui-amber)" stop-opacity="0"/>
          <stop offset="28%" stop-color="var(--ui-amber)" stop-opacity="0.72"/>
          <stop offset="50%" stop-color="var(--ui-amber-bright)" stop-opacity="0.95"/>
          <stop offset="72%" stop-color="var(--ui-amber)" stop-opacity="0.72"/>
          <stop offset="100%" stop-color="var(--ui-amber)" stop-opacity="0"/>
        </linearGradient>
      </defs>

      <!-- Aureola celestial superior -->
      <path d="M126 52 A64 64 0 0 1 244 52" fill="none" stroke="url(#msGoldGrad)" stroke-opacity="0.48" stroke-width="1.2" stroke-dasharray="3 4"/>
      <circle cx="185" cy="43" r="29" fill="var(--ui-obsidian)" fill-opacity="0.78" stroke="url(#msGoldGrad)" stroke-opacity="0.65" stroke-width="1.3"/>
      <circle cx="185" cy="43" r="24" fill="none" stroke="var(--ui-cream)" stroke-opacity="0.16" stroke-width="0.9"/>

      <!-- Hojas botánicas gemelas -->
      <path d="M185 26 C173 16, 152 17, 144 27 C155 34, 172 34, 185 26 Z" fill="url(#msLeafGrad)" fill-opacity="0.92" stroke="var(--ui-cream)" stroke-opacity="0.55" stroke-width="0.9"/>
      <path d="M185 26 C197 16, 218 17, 226 27 C215 34, 198 34, 185 26 Z" fill="url(#msLeafGrad)" fill-opacity="0.92" stroke="var(--ui-cream)" stroke-opacity="0.55" stroke-width="0.9"/>

      <!-- Núcleo semilla cristalina -->
      <polygon points="185,20 201,44 185,68 169,44" fill="var(--ui-sage)" stroke="var(--ui-cream)" stroke-width="1.4" stroke-linejoin="round"/>
      <polygon points="185,27 194,44 185,60 176,44" fill="url(#msGoldGrad)"/>
      <polygon points="185,33 190,44 185,54 180,44" fill="var(--ui-cream)" fill-opacity="0.82"/>

      <!-- Destellos cardinales -->
      <polygon points="131,43 135,41 139,43 135,45" fill="var(--ui-amber-bright)" fill-opacity="0.85"/>
      <polygon points="231,43 235,41 239,43 235,45" fill="var(--ui-amber-bright)" fill-opacity="0.85"/>

      <!-- Tipografía Maestra -->
      <text x="185" y="109" text-anchor="middle" fill="var(--ui-cream)" font-family="Fraunces, Georgia, serif" font-weight="700" font-size="37" letter-spacing="0.4">Monster Seed</text>

      <!-- Filigrana divisoria -->
      <rect x="46" y="122" width="278" height="1.4" fill="url(#msRuleGrad)"/>
      <polygon points="185,117 190,122.7 185,128.4 180,122.7" fill="var(--ui-amber-bright)"/>

      <!-- Subtítulo -->
      <text x="185" y="146" text-anchor="middle" fill="var(--ui-amber)" font-family="'Plus Jakarta Sans', sans-serif" font-weight="600" font-size="12.5" letter-spacing="5.8">REBORN</text>
    </svg>
  `;
}
