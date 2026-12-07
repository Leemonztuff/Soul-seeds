import type {
  CreatureAnimState,
  CreaturePoseSnapshot,
  CreatureRigId,
  CreatureRigParts,
  PersonalityPosture,
} from './types';

export interface AnimTransitionConfig {
  blendDuration: number;
  defaultDuration: number;
  priority: number;
  looping: boolean;
}

const STATE_CONFIG: Record<CreatureAnimState, AnimTransitionConfig> = {
  idle: { blendDuration: 0.16, defaultDuration: 0, priority: 0, looping: true },
  walk: { blendDuration: 0.12, defaultDuration: 0, priority: 1, looping: true },
  run: { blendDuration: 0.1, defaultDuration: 0, priority: 1, looping: true },
  victory: { blendDuration: 0.15, defaultDuration: 0, priority: 2, looping: true },
  attack: { blendDuration: 0.08, defaultDuration: 0.56, priority: 3, looping: false },
  special: { blendDuration: 0.1, defaultDuration: 0.78, priority: 4, looping: false },
  hit: { blendDuration: 0.06, defaultDuration: 0.42, priority: 5, looping: false },
  summon: { blendDuration: 0.08, defaultDuration: 0.85, priority: 6, looping: false },
  defeat: { blendDuration: 0.12, defaultDuration: 0.95, priority: 10, looping: false },
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep01(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

/**
 * Centralized finite-state animation controller for 3D creatures.
 * Ensures mutually exclusive animation states, smooth cross-fade blending,
 * species-characteristic motions, and personality posture modulation.
 */
export class CreatureAnimator {
  private state: CreatureAnimState = 'idle';
  private previousState: CreatureAnimState = 'idle';
  private baseLoopState: 'idle' | 'walk' | 'run' | 'victory' = 'idle';
  private stateTime = 0;
  private oneShotDuration = 0;
  private blendAlpha = 1;
  private blendDuration = 0.14;
  private phaseOffset: number;

  constructor(
    private readonly rigId: CreatureRigId,
    private readonly posture: PersonalityPosture,
    seedPhase = 0,
  ) {
    this.phaseOffset = seedPhase;
  }

  public getState(): CreatureAnimState {
    return this.state;
  }

  public getSnapshot(): CreaturePoseSnapshot {
    return {
      state: this.state,
      previousState: this.previousState,
      stateTime: this.stateTime,
      blendAlpha: this.blendAlpha,
      isOneShotActive: !STATE_CONFIG[this.state].looping && this.state !== 'defeat',
      isDefeated: this.state === 'defeat',
    };
  }

  /**
   * Sets the desired looping locomotion/ambient state (idle, walk, run, victory).
   * Will not interrupt higher-priority active one-shots (attack, special, hit, summon, defeat).
   */
  public setLocomotionState(next: 'idle' | 'walk' | 'run' | 'victory'): void {
    this.baseLoopState = next;
    if (this.state === 'defeat') return;
    if (!STATE_CONFIG[this.state].looping) return;
    if (this.state === next) return;
    this.transitionTo(next, 0);
  }

  /**
   * Triggers a timed action state (attack, special, hit, summon, defeat).
   * Respects priority so incompatible actions never run simultaneously.
   */
  public triggerAction(
    action: 'attack' | 'special' | 'hit' | 'summon' | 'defeat',
    durationOverride?: number,
    force = false,
  ): boolean {
    if (this.state === 'defeat' && action !== 'defeat' && !force) {
      return false;
    }
    const curCfg = STATE_CONFIG[this.state];
    const nextCfg = STATE_CONFIG[action];
    if (!force && !curCfg.looping && nextCfg.priority < curCfg.priority) {
      return false;
    }
    this.transitionTo(action, durationOverride ?? nextCfg.defaultDuration);
    return true;
  }

  /** Resets from defeat or arbitrary state back to idle (e.g. respawn or reuse). */
  public reset(next: CreatureAnimState = 'idle'): void {
    this.previousState = next;
    this.state = next;
    this.baseLoopState = next === 'walk' || next === 'run' || next === 'victory' ? next : 'idle';
    this.stateTime = 0;
    this.oneShotDuration = STATE_CONFIG[next].defaultDuration;
    this.blendAlpha = 1;
  }

  private transitionTo(next: CreatureAnimState, duration: number): void {
    this.previousState = this.state;
    this.state = next;
    this.stateTime = 0;
    this.oneShotDuration = duration;
    this.blendDuration = STATE_CONFIG[next].blendDuration;
    this.blendAlpha = this.blendDuration > 0 ? 0 : 1;
  }

  /** Advances internal timers and handles automatic one-shot return transitions. */
  public step(dt: number): void {
    const safeDt = Math.max(0, Math.min(0.1, dt));
    this.stateTime += safeDt;

    if (this.blendAlpha < 1) {
      this.blendAlpha = Math.min(1, this.blendAlpha + safeDt / Math.max(0.02, this.blendDuration));
    }

    const cfg = STATE_CONFIG[this.state];
    if (!cfg.looping && this.state !== 'defeat' && this.oneShotDuration > 0) {
      if (this.stateTime >= this.oneShotDuration) {
        this.transitionTo(this.baseLoopState, 0);
      }
    }
  }

  /**
   * Applies the current procedural pose to the articulated Three.js rig parts.
   * Smoothly damps every bone toward target pose so transitions never snap.
   */
  public applyToRig(parts: CreatureRigParts, dt: number): void {
    const safeDt = Math.max(0.001, Math.min(0.1, dt));
    const damp = 1 - Math.exp(-16 * safeDt);
    const t = this.stateTime + this.phaseOffset;
    const tempo = this.posture.tempoScale;
    const bounce = this.posture.bounceScale;
    const lean = this.posture.forwardLean;

    // Target transforms relative to rest offsets stored in userData
    let bodyY = 0;
    let bodyZ = 0;
    let bodyPitch = lean;
    let bodyRoll = 0;
    let bodyYaw = 0;
    let bodyScaleX = 1;
    let bodyScaleY = 1;
    let bodyScaleZ = 1;

    let headPitch = -lean * 0.45;
    let headYaw = 0;
    let headRoll = 0;
    let jawOpen = 0;

    let armL = 0;
    let armR = 0;
    let armSpread = 0;
    let legL = 0;
    let legR = 0;
    let backLegL = 0;
    let backLegR = 0;
    let tailBaseYaw = 0;
    let tailBasePitch = 0;
    let wingFlap = 0;
    let haloSpeed = 1.2;

    const isHeavy = this.rigId === 'mossback' || this.rigId === 'stoneclaw' || this.rigId === 'scarab';
    const isFloating = this.rigId === 'wispkin' || this.rigId === 'avian';
    const isAquatic = this.rigId === 'aquafin' || this.rigId === 'serpent';
    const isLamia = this.rigId === 'lamia';
    const isQuadruped = this.rigId === 'thornbeast' || this.rigId === 'mossback' || this.rigId === 'scarab';

    const speciesCadence = isHeavy
      ? 0.72
      : isLamia
        ? 0.92
        : isFloating
          ? 0.96
          : this.rigId === 'emberling'
            ? 1.2
            : 1.08;
    const w = t * 3.2 * tempo * speciesCadence;

    switch (this.state) {
      case 'idle': {
        const breath = Math.sin(w);
        if (isLamia) {
          bodyY = Math.sin(w * 0.9) * 0.032 * bounce;
          bodyRoll = Math.sin(w * 0.6) * 0.075;
          bodyYaw = Math.sin(w * 0.6 + 0.55) * 0.11;
          bodyPitch = lean * 0.35 + Math.cos(w * 0.9) * 0.03;
          headRoll = -bodyRoll * 0.65 + Math.sin(w * 0.42) * 0.055;
          armL = -0.12 + Math.sin(w * 0.6) * 0.11;
          armR = 0.08 - Math.sin(w * 0.6) * 0.1;
          armSpread = 0.05 + Math.sin(w * 1.2) * 0.035;
          tailBaseYaw = Math.sin(w * 1.1) * 0.24;
          wingFlap = Math.sin(w * 1.1) * 0.09;
        } else if (isFloating) {
          bodyY = Math.sin(w * 0.95) * (this.rigId === 'avian' ? 0.1 : 0.14) * bounce;
          bodyRoll = Math.sin(w * 0.55) * 0.09;
          bodyPitch = lean + Math.cos(w * 0.7) * 0.06;
          wingFlap = Math.sin(w * (this.rigId === 'avian' ? 2.1 : 1.4)) * (this.rigId === 'avian' ? 0.42 : 0.25);
          haloSpeed = 1.4;
        } else if (isAquatic) {
          bodyY = Math.sin(w * 1.1) * (this.rigId === 'serpent' ? 0.09 : 0.045) * bounce;
          bodyYaw = Math.sin(w * 0.9) * (this.rigId === 'serpent' ? 0.15 : 0.09);
          tailBaseYaw = Math.sin(w * 1.6) * (this.rigId === 'serpent' ? 0.44 : 0.34);
          wingFlap = Math.sin(w * 1.6) * 0.28;
        } else if (isHeavy) {
          bodyY = Math.abs(breath) * 0.025 * bounce;
          bodyScaleY = 1 + breath * 0.035;
          bodyScaleX = 1 - breath * 0.02;
          armL = Math.sin(w * 0.8) * 0.09;
          armR = -Math.sin(w * 0.8) * 0.09;
        } else {
          bodyY = Math.abs(breath) * 0.055 * bounce;
          bodyScaleY = 1 + breath * 0.04;
          bodyScaleX = 1 - breath * 0.025;
          armL = Math.sin(w) * 0.14;
          armR = -Math.sin(w) * 0.14;
          tailBaseYaw = Math.sin(w * 1.5) * 0.32;
        }
        headYaw = Math.sin(w * 0.45) * (0.12 + this.posture.headAlertness);
        headPitch += Math.sin(w * 0.9) * 0.06;
        if (this.rigId === 'thornbeast' && this.posture.archetype === 'aggressive') {
          jawOpen = 0.14 + Math.max(0, Math.sin(w * 0.7)) * 0.12;
        }
        break;
      }

      case 'walk':
      case 'run': {
        const isRun = this.state === 'run';
        const stepFreq = (isRun ? 10.5 : 6.8) * tempo * speciesCadence;
        const cycle = t * stepFreq;
        const s = Math.sin(cycle);
        const c = Math.cos(cycle);
        const stride = (isRun ? 0.68 : 0.44) * (isHeavy ? 0.75 : 1.0);

        if (isLamia) {
          bodyY = Math.abs(s) * (isRun ? 0.06 : 0.032) * bounce;
          bodyPitch = lean * 0.45 + (isRun ? 0.15 : 0.07);
          bodyRoll = s * 0.085;
          bodyYaw = c * (isRun ? 0.18 : 0.12);
          armL = -s * stride * 0.55 - 0.1;
          armR = s * stride * 0.55 - 0.1;
          armSpread = 0.08;
          tailBaseYaw = -s * (isRun ? 0.46 : 0.32);
          wingFlap = c * 0.14;
        } else if (isFloating) {
          bodyY = 0.06 + Math.sin(cycle * 0.5) * 0.11;
          bodyPitch = lean + (isRun ? 0.28 : 0.16);
          bodyRoll = Math.sin(cycle * 0.4) * 0.12;
          wingFlap = Math.sin(cycle * (this.rigId === 'avian' ? 1.4 : 0.9)) * (this.rigId === 'avian' ? 0.68 : 0.42);
          haloSpeed = isRun ? 3.4 : 2.2;
        } else if (isAquatic) {
          bodyY = 0.03 + Math.abs(s) * 0.07;
          bodyPitch = lean + (isRun ? 0.14 : 0.06);
          bodyYaw = s * (isRun ? 0.22 : 0.14);
          tailBaseYaw = -s * (isRun ? 0.65 : 0.45);
          wingFlap = c * 0.45;
          legL = s * stride * 0.6;
          legR = -s * stride * 0.6;
        } else if (isQuadruped) {
          bodyY = Math.abs(s) * (isHeavy ? 0.05 : isRun ? 0.14 : 0.08) * bounce;
          bodyPitch = lean + (isRun ? 0.12 + c * 0.08 : c * 0.04);
          bodyRoll = s * (isHeavy ? 0.08 : 0.05);
          legL = s * stride;
          legR = -s * stride;
          backLegL = -s * stride;
          backLegR = s * stride;
          tailBaseYaw = s * 0.28;
          headPitch -= isRun ? 0.08 : 0.02;
        } else {
          // Biped / Stoneclaw / Emberling / Summoner
          bodyY = Math.abs(s) * (isHeavy ? 0.07 : isRun ? 0.16 : 0.09) * bounce;
          bodyPitch = lean + (isRun ? 0.18 : 0.08);
          bodyRoll = s * (isHeavy ? 0.12 : 0.06);
          legL = s * stride;
          legR = -s * stride;
          armL = -s * stride * 0.95;
          armR = s * stride * 0.95;
          tailBaseYaw = s * 0.42;
        }
        break;
      }

      case 'attack': {
        const p = Math.min(1, this.stateTime / Math.max(0.1, this.oneShotDuration));
        if (p < 0.35) {
          // Wind-up anticipation
          const k = smoothstep01(p / 0.35);
          bodyZ = -0.18 * k;
          bodyPitch = lean - 0.26 * k;
          bodyY = (isFloating ? 0.15 : 0.06) * k;
          bodyScaleY = 1 - 0.1 * k;
          bodyScaleX = 1 + 0.08 * k;
          armL = -1.1 * k;
          armR = -1.1 * k;
          armSpread = 0.35 * k;
          jawOpen = 0.45 * k;
          wingFlap = -0.5 * k;
        } else if (p < 0.68) {
          // Strike lunge / slam
          const k = smoothstep01((p - 0.35) / 0.33);
          bodyZ = lerp(-0.18, 0.46, k);
          bodyPitch = lean + lerp(-0.26, 0.42, k);
          bodyY = isHeavy ? lerp(0.18, -0.05, k) : Math.sin(k * Math.PI) * 0.24;
          bodyScaleZ = 1 + 0.14 * Math.sin(k * Math.PI);
          armL = lerp(-1.1, 1.25, k);
          armR = this.rigId === 'stoneclaw' ? lerp(-1.1, 1.35, k) : lerp(-1.1, 0.9, k);
          jawOpen = lerp(0.45, 0.08, k);
          tailBasePitch = 0.4 * k;
          wingFlap = 0.65 * k;
        } else {
          // Follow-through recovery
          const k = smoothstep01((p - 0.68) / 0.32);
          bodyZ = lerp(0.46, 0, k);
          bodyPitch = lean + lerp(0.42, 0, k);
          armL = lerp(1.25, 0, k);
          armR = lerp(1.1, 0, k);
        }
        haloSpeed = 4.2;
        break;
      }

      case 'special': {
        const p = Math.min(1, this.stateTime / Math.max(0.1, this.oneShotDuration));
        if (p < 0.42) {
          // Charge & gather power
          const k = smoothstep01(p / 0.42);
          bodyY = (isFloating ? 0.34 : 0.18) * k;
          bodyPitch = lean - 0.32 * k;
          bodyScaleX = 1 + Math.sin(p * 34) * 0.05;
          bodyScaleY = 1 + 0.12 * k;
          armL = -1.45 * k;
          armR = -1.45 * k;
          armSpread = 0.55 * k;
          headPitch = -0.35 * k;
          jawOpen = 0.52 * k;
          wingFlap = Math.sin(p * 26) * 0.6;
        } else if (p < 0.72) {
          // Release burst
          const k = smoothstep01((p - 0.42) / 0.3);
          bodyY = lerp(isFloating ? 0.34 : 0.18, 0.04, k);
          bodyZ = 0.28 * Math.sin(k * Math.PI);
          bodyPitch = lean + lerp(-0.32, 0.38, k);
          bodyYaw = this.rigId === 'emberling' || this.rigId === 'wispkin' ? k * Math.PI * 2 : 0;
          bodyScaleX = 1 + 0.16 * Math.sin(k * Math.PI);
          bodyScaleY = 1 - 0.1 * Math.sin(k * Math.PI);
          armL = lerp(-1.45, 0.9, k);
          armR = lerp(-1.45, 0.9, k);
          jawOpen = 0.55 * (1 - k);
          wingFlap = 0.85 * Math.sin(k * Math.PI);
        } else {
          const k = smoothstep01((p - 0.72) / 0.28);
          bodyPitch = lean + lerp(0.38, 0, k);
          armL = lerp(0.9, 0, k);
          armR = lerp(0.9, 0, k);
        }
        haloSpeed = 6.5;
        break;
      }

      case 'hit': {
        const p = Math.min(1, this.stateTime / Math.max(0.1, this.oneShotDuration));
        const flash = Math.sin(p * Math.PI);
        const recoil = this.posture.recoilScale;
        bodyZ = -0.28 * flash * recoil;
        bodyPitch = lean - 0.36 * flash * recoil;
        bodyRoll = Math.sin(p * Math.PI * 3) * 0.18 * recoil;
        bodyScaleY = 1 - 0.14 * flash;
        bodyScaleX = 1 + 0.14 * flash;
        headPitch = -0.25 * flash;
        armL = -0.6 * flash;
        armR = -0.6 * flash;
        break;
      }

      case 'victory': {
        const hop = Math.abs(Math.sin(t * 5.2 * tempo));
        bodyY = (isFloating ? 0.22 : 0) + hop * (isHeavy ? 0.14 : 0.28);
        bodyRoll = Math.sin(t * 5.2 * tempo) * 0.12;
        armL = -1.25 + Math.sin(t * 10.4) * 0.22;
        armR = -1.25 - Math.sin(t * 10.4) * 0.22;
        headPitch = -0.18;
        tailBaseYaw = Math.sin(t * 10.4) * 0.5;
        wingFlap = Math.sin(t * 10.4) * 0.55;
        haloSpeed = 3.2;
        break;
      }

      case 'defeat': {
        const p = smoothstep01(this.stateTime / Math.max(0.1, this.oneShotDuration));
        bodyY = lerp(0, isFloating ? -0.35 : -0.24, p);
        bodyPitch = lerp(lean, 1.25, p);
        bodyRoll = lerp(0, 0.35, p);
        bodyScaleY = lerp(1, 0.62, p);
        headPitch = lerp(0, 0.45, p);
        armL = lerp(0, 0.7, p);
        armR = lerp(0, 0.7, p);
        haloSpeed = lerp(1.5, 0.1, p);
        break;
      }

      case 'summon': {
        const p = smoothstep01(this.stateTime / Math.max(0.1, this.oneShotDuration));
        const overshoot = p < 0.75 ? smoothstep01(p / 0.75) * 1.12 : lerp(1.12, 1.0, (p - 0.75) / 0.25);
        bodyScaleX = Math.max(0.08, overshoot);
        bodyScaleY = Math.max(0.08, p < 0.55 ? overshoot * 1.22 : lerp(1.22, 1.0, (p - 0.55) / 0.45));
        bodyScaleZ = Math.max(0.08, overshoot);
        bodyY = (1 - p) * 0.55;
        bodyYaw = (1 - p) * Math.PI * 1.5;
        armL = -0.8 * (1 - p);
        armR = -0.8 * (1 - p);
        wingFlap = (1 - p) * 0.7;
        haloSpeed = 7.0 * (1 - p * 0.7);
        break;
      }
    }

    // Apply smoothly to rig groups
    const baseBodyY = (parts.body.userData.restY as number) ?? parts.body.position.y;
    parts.body.position.y = lerp(parts.body.position.y, baseBodyY + bodyY, damp);
    parts.body.position.z = lerp(parts.body.position.z, bodyZ, damp);
    parts.body.rotation.x = lerp(parts.body.rotation.x, bodyPitch, damp);
    parts.body.rotation.z = lerp(parts.body.rotation.z, bodyRoll, damp);
    parts.body.rotation.y = lerp(parts.body.rotation.y, bodyYaw, damp);
    parts.body.scale.set(
      lerp(parts.body.scale.x, bodyScaleX, damp),
      lerp(parts.body.scale.y, bodyScaleY, damp),
      lerp(parts.body.scale.z, bodyScaleZ, damp),
    );

    parts.head.rotation.x = lerp(parts.head.rotation.x, headPitch, damp);
    parts.head.rotation.y = lerp(parts.head.rotation.y, headYaw, damp);
    parts.head.rotation.z = lerp(parts.head.rotation.z, headRoll, damp);

    if (parts.jaw) {
      parts.jaw.rotation.x = lerp(parts.jaw.rotation.x, jawOpen, damp);
    }

    if (parts.leftArm) {
      const restX = (parts.leftArm.userData.restRotX as number) ?? 0;
      const restZ = (parts.leftArm.userData.restRotZ as number) ?? 0;
      parts.leftArm.rotation.x = lerp(parts.leftArm.rotation.x, restX + armL, damp);
      parts.leftArm.rotation.z = lerp(parts.leftArm.rotation.z, restZ - armSpread, damp);
    }
    if (parts.rightArm) {
      const restX = (parts.rightArm.userData.restRotX as number) ?? 0;
      const restZ = (parts.rightArm.userData.restRotZ as number) ?? 0;
      parts.rightArm.rotation.x = lerp(parts.rightArm.rotation.x, restX + armR, damp);
      parts.rightArm.rotation.z = lerp(parts.rightArm.rotation.z, restZ + armSpread, damp);
    }
    if (parts.leftLeg) {
      parts.leftLeg.rotation.x = lerp(parts.leftLeg.rotation.x, legL, damp);
    }
    if (parts.rightLeg) {
      parts.rightLeg.rotation.x = lerp(parts.rightLeg.rotation.x, legR, damp);
    }
    if (parts.backLeftLeg) {
      parts.backLeftLeg.rotation.x = lerp(parts.backLeftLeg.rotation.x, backLegL, damp);
    }
    if (parts.backRightLeg) {
      parts.backRightLeg.rotation.x = lerp(parts.backRightLeg.rotation.x, backLegR, damp);
    }

    // Multi-segment articulated tail wave
    for (let i = 0; i < parts.tailSegments.length; i++) {
      const seg = parts.tailSegments[i];
      const restTailY = (seg.userData.restRotY as number) ?? 0;
      const waveAmp = isLamia ? 0.24 : isAquatic ? 0.34 : 0.22;
      const wave = Math.sin(t * 5.2 * tempo - i * 0.85) * waveAmp;
      seg.rotation.y = lerp(seg.rotation.y, restTailY + tailBaseYaw * (0.65 + i * 0.25) + wave, damp);
      seg.rotation.x = lerp(seg.rotation.x, tailBasePitch + Math.cos(t * 4.0 - i * 0.6) * (isLamia ? 0.03 : 0.08), damp);
    }

    // Fins / floating crystal wings
    for (let i = 0; i < parts.wingsOrFins.length; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const fin = parts.wingsOrFins[i];
      const restZ = (fin.userData.restRotZ as number) ?? 0;
      fin.rotation.z = lerp(fin.rotation.z, restZ + side * wingFlap, damp);
    }

    // Rotating arcane halo rings / mutation crowns
    for (let i = 0; i < parts.haloRings.length; i++) {
      const ring = parts.haloRings[i];
      const dir = i % 2 === 0 ? 1 : -1;
      ring.rotation.y += safeDt * haloSpeed * dir;
      ring.rotation.z = Math.sin(t * 2.1 + i) * 0.18;
    }

    // Hit flash tint on body materials
    if (this.state === 'hit') {
      const flashOn = Math.sin(this.stateTime * 36) > 0;
      for (const mat of parts.bodyMaterials) {
        mat.emissiveIntensity = flashOn ? 0.65 : 0.0;
      }
    } else if (this.state === 'special' || this.state === 'summon') {
      const glow = 0.28 + Math.sin(this.stateTime * 16) * 0.14;
      for (const mat of parts.bodyMaterials) {
        mat.emissiveIntensity = glow;
      }
    } else {
      for (const mat of parts.bodyMaterials) {
        if (mat.emissiveIntensity !== 0) {
          mat.emissiveIntensity = lerp(mat.emissiveIntensity, 0, damp);
        }
      }
    }
  }
}
