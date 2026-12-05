import * as THREE from 'three';
import { toCleanNonIndexed } from '../core/geometry';
import { paletteHex, RAMPS, ROLES } from '../core/palette';
import type { VfxKind } from './types';

interface ParticleSlot {
  mesh: THREE.Mesh;
  active: boolean;
  age: number;
  life: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  spin: number;
  baseScale: number;
  kind: VfxKind;
}

const MAX_PARTICLES_PER_CREATURE = 18;

function pickVfxColorHex(kind: VfxKind, variant: number): string {
  switch (kind) {
    case 'embers': {
      const ramp = RAMPS.fuego;
      return paletteHex(ramp[variant % ramp.length]);
    }
    case 'leaves': {
      const ramp = RAMPS.pasto;
      return paletteHex(ramp[1 + (variant % (ramp.length - 1))]);
    }
    case 'water': {
      const ramp = RAMPS.espuma;
      return paletteHex(ramp[variant % ramp.length]);
    }
    case 'dust': {
      const ramp = RAMPS.roca_top;
      return paletteHex(ramp[variant % ramp.length]);
    }
    case 'rock': {
      const ramp = RAMPS.roca_lado;
      return paletteHex(ramp[1 + (variant % (ramp.length - 1))]);
    }
    case 'magic': {
      const indices = [6, 5, 33, ROLES.uiGold] as const;
      return paletteHex(indices[variant % indices.length]);
    }
    case 'summon_aura': {
      const indices = [5, ROLES.uiGold, ROLES.uiIvory, 33] as const;
      return paletteHex(indices[variant % indices.length]);
    }
    case 'impact': {
      const indices = [ROLES.uiIvory, ROLES.uiGold, 25] as const;
      return paletteHex(indices[variant % indices.length]);
    }
  }
}

/**
 * Reusable pooled VFX controller attached to a 3D creature.
 * Handles continuous ambient elemental particles and burst combat/summon effects
 * with zero per-frame mesh allocations and clean disposal.
 */
export class CreatureVfxController {
  public readonly group: THREE.Group;
  private readonly slots: ParticleSlot[] = [];
  private readonly sharedGeo: THREE.BufferGeometry;
  private readonly auraRingMesh: THREE.Mesh;
  private readonly auraRingMat: THREE.MeshBasicMaterial;
  private auraAge = -1;
  private auraDuration = 0.72;
  private ambientTimer = 0;
  private seed = 1;

  constructor(
    private readonly primaryAmbient: VfxKind | null,
    private readonly extraAmbient: VfxKind | null = null,
    private readonly emitterHeight = 0.55,
  ) {
    this.group = new THREE.Group();
    this.group.name = 'creature_vfx';

    // Closed manifold low-poly diamond for all pooled particles (no DoubleSide)
    this.sharedGeo = toCleanNonIndexed(new THREE.OctahedronGeometry(0.065, 0));

    for (let i = 0; i < MAX_PARTICLES_PER_CREATURE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: paletteHex(ROLES.uiIvory),
        transparent: true,
        opacity: 0.92,
      });
      const mesh = new THREE.Mesh(this.sharedGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.slots.push({
        mesh,
        active: false,
        age: 0,
        life: 0.6,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: 0,
        spin: 3,
        baseScale: 1,
        kind: 'embers',
      });
    }

    // Reusable expanding summon / special aura ring (closed TorusGeometry)
    const ringGeo = toCleanNonIndexed(new THREE.TorusGeometry(0.55, 0.045, 5, 16));
    ringGeo.rotateX(Math.PI * 0.5);
    this.auraRingMat = new THREE.MeshBasicMaterial({
      color: paletteHex(5),
      transparent: true,
      opacity: 0,
    });
    this.auraRingMesh = new THREE.Mesh(ringGeo, this.auraRingMat);
    this.auraRingMesh.visible = false;
    this.auraRingMesh.position.y = 0.08;
    this.group.add(this.auraRingMesh);
  }

  private rand(): number {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 4294967295;
  }

  private acquireSlot(): ParticleSlot | null {
    for (const s of this.slots) {
      if (!s.active) return s;
    }
    // Recycle oldest active particle
    let oldest = this.slots[0];
    for (const s of this.slots) {
      if (s.age > oldest.age) oldest = s;
    }
    return oldest;
  }

  private spawnParticle(kind: VfxKind, burst = false): void {
    const slot = this.acquireSlot();
    if (!slot) return;

    const angle = this.rand() * Math.PI * 2;
    const rad = burst ? 0.14 + this.rand() * 0.24 : 0.2 + this.rand() * 0.34;
    const mat = slot.mesh.material as THREE.MeshBasicMaterial;
    mat.color.set(pickVfxColorHex(kind, Math.floor(this.rand() * 8)));
    mat.opacity = 0.95;

    slot.active = true;
    slot.age = 0;
    slot.kind = kind;
    slot.spin = (this.rand() - 0.5) * 9;

    if (kind === 'embers') {
      slot.mesh.position.set(Math.cos(angle) * rad, this.emitterHeight * 0.65 + this.rand() * 0.35, Math.sin(angle) * rad);
      const speed = burst ? 1.8 : 0.45;
      slot.vx = Math.cos(angle) * speed * (0.4 + this.rand());
      slot.vy = burst ? 1.6 + this.rand() * 1.4 : 0.75 + this.rand() * 0.55;
      slot.vz = Math.sin(angle) * speed * (0.4 + this.rand());
      slot.gravity = -0.35;
      slot.life = burst ? 0.55 : 0.78;
      slot.baseScale = burst ? 1.35 : 0.85;
    } else if (kind === 'leaves') {
      slot.mesh.position.set(Math.cos(angle) * (rad + 0.12), this.emitterHeight + 0.25 + this.rand() * 0.25, Math.sin(angle) * (rad + 0.12));
      slot.vx = Math.cos(angle) * (burst ? 1.6 : 0.42);
      slot.vy = burst ? 1.2 + this.rand() * 0.8 : -0.12 + this.rand() * 0.35;
      slot.vz = Math.sin(angle) * (burst ? 1.6 : 0.42);
      slot.gravity = 0.55;
      slot.life = burst ? 0.72 : 1.05;
      slot.baseScale = burst ? 1.45 : 1.05;
    } else if (kind === 'water') {
      slot.mesh.position.set(Math.cos(angle) * rad, this.emitterHeight * 0.5 + this.rand() * 0.35, Math.sin(angle) * rad);
      slot.vx = Math.cos(angle) * (burst ? 2.1 : 0.55);
      slot.vy = burst ? 1.8 + this.rand() * 1.1 : 0.45 + this.rand() * 0.5;
      slot.vz = Math.sin(angle) * (burst ? 2.1 : 0.55);
      slot.gravity = 2.6;
      slot.life = burst ? 0.55 : 0.7;
      slot.baseScale = burst ? 1.25 : 0.8;
    } else if (kind === 'rock') {
      slot.mesh.position.set(Math.cos(angle) * rad, 0.16 + this.rand() * 0.35, Math.sin(angle) * rad);
      slot.vx = Math.cos(angle) * (burst ? 2.4 : 0.38);
      slot.vy = burst ? 2.0 + this.rand() * 1.2 : 0.5 + this.rand() * 0.4;
      slot.vz = Math.sin(angle) * (burst ? 2.4 : 0.38);
      slot.gravity = 4.6;
      slot.life = burst ? 0.58 : 0.62;
      slot.baseScale = burst ? 1.55 : 0.95;
    } else if (kind === 'dust') {
      slot.mesh.position.set(Math.cos(angle) * (rad * 0.85), 0.12 + this.rand() * 0.14, Math.sin(angle) * (rad * 0.85));
      slot.vx = Math.cos(angle) * (burst ? 1.35 : 0.48);
      slot.vy = burst ? 0.75 + this.rand() * 0.5 : 0.28 + this.rand() * 0.28;
      slot.vz = Math.sin(angle) * (burst ? 1.35 : 0.48);
      slot.gravity = 0.25;
      slot.life = burst ? 0.52 : 0.58;
      slot.baseScale = burst ? 1.3 : 0.85;
    } else if (kind === 'magic' || kind === 'summon_aura') {
      slot.mesh.position.set(Math.cos(angle) * (rad + 0.1), 0.15 + this.rand() * (this.emitterHeight + 0.35), Math.sin(angle) * (rad + 0.1));
      slot.vx = Math.cos(angle) * (burst ? 1.45 : 0.25);
      slot.vy = burst ? 1.8 + this.rand() * 1.1 : 0.65 + this.rand() * 0.55;
      slot.vz = Math.sin(angle) * (burst ? 1.45 : 0.25);
      slot.gravity = -0.25;
      slot.life = burst ? 0.72 : 0.92;
      slot.baseScale = burst ? 1.35 : 0.9;
    } else {
      // impact burst
      slot.mesh.position.set(0, this.emitterHeight, 0);
      const speed = 2.2 + this.rand() * 1.8;
      slot.vx = Math.cos(angle) * speed;
      slot.vy = (this.rand() - 0.15) * 2.4;
      slot.vz = Math.sin(angle) * speed;
      slot.gravity = 2.0;
      slot.life = 0.36 + this.rand() * 0.16;
      slot.baseScale = 1.4;
    }

    slot.mesh.scale.setScalar(slot.baseScale);
    slot.mesh.visible = true;
  }

  public triggerBurst(kind: VfxKind, count = 8): void {
    const clamped = Math.max(2, Math.min(12, count));
    for (let i = 0; i < clamped; i++) {
      this.spawnParticle(kind, true);
    }

    if (kind === 'summon_aura' || kind === 'magic' || kind === 'impact') {
      this.auraAge = 0;
      this.auraDuration = kind === 'impact' ? 0.34 : 0.76;
      this.auraRingMat.color.set(
        paletteHex(kind === 'impact' ? ROLES.uiGold : kind === 'summon_aura' ? 5 : 6),
      );
      this.auraRingMesh.visible = true;
      this.auraRingMesh.scale.setScalar(0.35);
      this.auraRingMesh.position.y = kind === 'impact' ? this.emitterHeight : 0.12;
      this.auraRingMat.opacity = 0.92;
    }
  }

  public update(dt: number, ambientRateScale = 1): void {
    const safeDt = Math.max(0, Math.min(0.1, dt));

    // Ambient elemental spawning
    if ((this.primaryAmbient || this.extraAmbient) && ambientRateScale > 0) {
      this.ambientTimer += safeDt * ambientRateScale;
      const interval = this.primaryAmbient === 'dust' ? 0.42 : 0.28;
      if (this.ambientTimer >= interval) {
        this.ambientTimer = 0;
        if (this.primaryAmbient) {
          this.spawnParticle(this.primaryAmbient, false);
        }
        if (this.extraAmbient && this.rand() > 0.45) {
          this.spawnParticle(this.extraAmbient, false);
        }
      }
    }

    // Update active particles
    for (const slot of this.slots) {
      if (!slot.active) continue;
      slot.age += safeDt;
      if (slot.age >= slot.life) {
        slot.active = false;
        slot.mesh.visible = false;
        continue;
      }
      const p = slot.age / slot.life;
      slot.vy -= slot.gravity * safeDt;
      slot.mesh.position.x += slot.vx * safeDt;
      slot.mesh.position.y = Math.max(0.03, slot.mesh.position.y + slot.vy * safeDt);
      slot.mesh.position.z += slot.vz * safeDt;
      slot.mesh.rotation.y += slot.spin * safeDt;
      slot.mesh.rotation.x += slot.spin * 0.6 * safeDt;

      const s = slot.baseScale * (1 - p * 0.78);
      if (slot.kind === 'leaves') {
        slot.mesh.scale.set(s * 1.4, s * 0.35, s * 0.9);
      } else {
        slot.mesh.scale.setScalar(Math.max(0.05, s));
      }
      const mat = slot.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, (1 - p) * 0.95);
    }

    // Update expanding aura ring
    if (this.auraAge >= 0) {
      this.auraAge += safeDt;
      if (this.auraAge >= this.auraDuration) {
        this.auraAge = -1;
        this.auraRingMesh.visible = false;
      } else {
        const p = this.auraAge / this.auraDuration;
        const scale = 0.35 + p * 1.45;
        this.auraRingMesh.scale.setScalar(scale);
        this.auraRingMesh.position.y += safeDt * 0.65;
        this.auraRingMesh.rotation.y += safeDt * 3.5;
        this.auraRingMat.opacity = Math.max(0, (1 - p) * 0.88);
      }
    }
  }

  public dispose(): void {
    this.sharedGeo.dispose();
    for (const slot of this.slots) {
      (slot.mesh.material as THREE.Material).dispose();
    }
    this.auraRingMesh.geometry.dispose();
    this.auraRingMat.dispose();
  }
}
