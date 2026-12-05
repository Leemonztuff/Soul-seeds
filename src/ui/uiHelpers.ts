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

export function getElementMeta(elType: ElementFamily): { label: string; bgClass: string; textClass: string } {
  switch (elType) {
    case 'ignis':
      return { label: 'IGNIS', bgClass: 'bg-[var(--c24)]', textClass: 'text-[var(--c4)]' };
    case 'sylva':
      return { label: 'SYLVA', bgClass: 'bg-[var(--c43)]', textClass: 'text-[var(--c4)]' };
    case 'aqua':
      return { label: 'AQUA', bgClass: 'bg-[var(--c57)]', textClass: 'text-[var(--c4)]' };
    case 'wind':
      return { label: 'VIENTO', bgClass: 'bg-[var(--c18)]', textClass: 'text-[var(--c4)]' };
    default:
      return { label: 'NEUTRAL', bgClass: 'bg-[var(--c16)]', textClass: 'text-[var(--c4)]' };
  }
}

export function getDamageTypeLabel(dt: DamageType): { label: string; bgClass: string } {
  if (dt === 'physical') return { label: 'FÍSICO', bgClass: 'bg-[var(--c24)] text-[var(--c4)]' };
  if (dt === 'magic') return { label: 'MÁGICO', bgClass: 'bg-[var(--c57)] text-[var(--c4)]' };
  return { label: 'APOYO', bgClass: 'bg-[var(--c18)] text-[var(--c4)]' };
}

export function createBar(
  value: number,
  max: number,
  fillVar: string,
  heightClass = 'h-2',
): HTMLDivElement {
  const pct = max > 0 ? Math.max(0, Math.min(100, Math.round((value / max) * 100))) : 0;
  const track = el('div', `w-full ${heightClass} bg-[var(--c30)] border border-[var(--c1)] overflow-hidden`);
  const fill = el('div', 'h-full');
  fill.style.width = `${pct}%`;
  fill.style.backgroundColor = fillVar;
  track.appendChild(fill);
  return track;
}

export function createMonsterSeedLogoSvg(compact = false): string {
  const w = compact ? 220 : 320;
  const h = compact ? 64 : 96;
  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 96" width="${w}" height="${h}" role="img" aria-label="Monster Seed: Reborn" class="block pointer-events-none select-none">
      <rect x="6" y="10" width="308" height="76" fill="#211629" stroke="#f5edd8" stroke-width="3"/>
      <rect x="11" y="15" width="298" height="66" fill="none" stroke="#e8b84a" stroke-width="2"/>
      <!-- Seed Crystal Emblem Left -->
      <polygon points="44,24 58,44 44,72 30,44" fill="#72b13d" stroke="#f5edd8" stroke-width="2"/>
      <polygon points="44,31 51,44 44,62 37,44" fill="#e8b84a"/>
      <path d="M44,24 C40,16 32,16 28,22 C35,24 40,25 44,24 Z" fill="#92d154"/>
      <path d="M44,24 C48,16 56,16 60,22 C53,24 48,25 44,24 Z" fill="#92d154"/>
      <!-- Title Lockup -->
      <text x="176" y="45" text-anchor="middle" fill="#f5edd8" font-family="'Pixelify Sans', monospace" font-weight="700" font-size="25" letter-spacing="1.5">MONSTER SEED</text>
      <rect x="108" y="54" width="136" height="20" fill="#d94f30" stroke="#f5edd8" stroke-width="1.5"/>
      <text x="176" y="69" text-anchor="middle" fill="#fff8e8" font-family="'Pixelify Sans', monospace" font-weight="700" font-size="13" letter-spacing="3">REBORN</text>
    </svg>
  `;
}
