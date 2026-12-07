import * as THREE from 'three';
import { paletteHex, RAMPS, ROLES } from '../core/palette';
import { makeToonGradient } from '../gen/textures';
import type { BehaviorParams, ElementFamily, MutationRecord } from '../monsters/types';
import { detectSoftwareWebGL } from '../render/pipeline';
import { createCreatureInstance3D, type CreatureInstance3D } from './CreatureBuilder';
import { resolveSkillVfxKind } from './CreaturePersonality';
import type { CreatureAnimState, CreatureRigId } from './types';

export type ViewerMutationPreset = 'none' | 'aurea' | 'cristalina' | 'feral';

export interface CreatureViewerModelStats {
  meshCount: number;
  triangleCount: number;
  boundsWidth: number;
  boundsHeight: number;
  boundsDepth: number;
}

export interface CreatureViewerSpec {
  speciesId: string;
  rigId: CreatureRigId;
  element: ElementFamily;
  paletteColors: readonly [number, number, number];
  behavior: BehaviorParams;
  agility: number;
  scale?: number;
  mutationPreset?: ViewerMutationPreset;
  mutationOverride?: MutationRecord | null;
}

export interface CreatureViewer3DController {
  setModel: (spec: CreatureViewerSpec) => CreatureViewerModelStats;
  setAnimation: (anim: CreatureAnimState) => void;
  setAutoRotate: (enabled: boolean) => void;
  setWireframe: (enabled: boolean) => void;
  resetCamera: () => void;
  resize: () => void;
  dispose: () => void;
}

function buildMutationFromPreset(preset: ViewerMutationPreset | undefined): MutationRecord | null {
  if (!preset || preset === 'none') return null;
  if (preset === 'aurea') {
    return {
      occurred: true,
      variantName: 'Mutación Áurea',
      statBoostSummary: 'Vista previa de variante áurea',
      grantedSkillId: null,
      colorTintIndex: ROLES.uiGold,
    };
  }
  if (preset === 'cristalina') {
    return {
      occurred: true,
      variantName: 'Mutación Cristalina',
      statBoostSummary: 'Vista previa de variante cristalina',
      grantedSkillId: null,
      colorTintIndex: 5,
    };
  }
  return {
    occurred: true,
    variantName: 'Mutación Feral',
    statBoostSummary: 'Vista previa de variante feral',
    grantedSkillId: null,
    colorTintIndex: 24,
  };
}

function resolvePedestalRingColor(element: ElementFamily): number {
  if (element === 'ignis') return ROLES.uiTerracotta;
  if (element === 'sylva') return RAMPS.pasto[2];
  if (element === 'aqua') return ROLES.uiBlue;
  if (element === 'wind') return ROLES.uiGold;
  return RAMPS.roca_lado[3];
}

function measureObjectStats(root: THREE.Object3D): CreatureViewerModelStats {
  root.updateMatrixWorld(true);
  let meshCount = 0;
  let triangleCount = 0;

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      meshCount += 1;
      const geo = mesh.geometry;
      if (geo.index) {
        triangleCount += Math.round(geo.index.count / 3);
      } else if (geo.attributes.position) {
        triangleCount += Math.round(geo.attributes.position.count / 3);
      }
    }
  });

  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  if (!box.isEmpty()) {
    box.getSize(size);
  }

  return {
    meshCount,
    triangleCount,
    boundsWidth: Number(size.x.toFixed(2)),
    boundsHeight: Number(size.y.toFixed(2)),
    boundsDepth: Number(size.z.toFixed(2)),
  };
}

export function createCreatureViewer3D(host: HTMLElement): CreatureViewer3DController {
  host.innerHTML = '';

  const isSoftwareGl = detectSoftwareWebGL();
  let renderer: THREE.WebGLRenderer | null = null;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch {
    renderer = null;
  }

  if (!renderer) {
    return {
      setModel: () => ({ meshCount: 0, triangleCount: 0, boundsWidth: 0, boundsHeight: 0, boundsDepth: 0 }),
      setAnimation: () => undefined,
      setAutoRotate: () => undefined,
      setWireframe: () => undefined,
      resetCamera: () => undefined,
      resize: () => undefined,
      dispose: () => {
        host.innerHTML = '';
      },
    };
  }

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.touchAction = 'none';
  renderer.domElement.style.cursor = 'grab';
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 40);

  // Three-point cel/toon studio lighting
  const hemi = new THREE.HemisphereLight(paletteHex(ROLES.hemiDaySky), paletteHex(ROLES.nightSky), 0.92);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(paletteHex(ROLES.morningSun), 1.55);
  keyLight.position.set(3.2, 4.8, 3.6);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(paletteHex(ROLES.mist), 0.72);
  rimLight.position.set(-3.4, 2.4, -3.2);
  scene.add(rimLight);

  // Ground pedestal disc + glowing element ring (single-sided facing +Y)
  const pedestalGeo = new THREE.CircleGeometry(0.92, 24);
  pedestalGeo.rotateX(-Math.PI / 2);
  const pedestalMat = new THREE.MeshBasicMaterial({
    color: paletteHex(ROLES.nightSky),
    transparent: true,
    opacity: 0.65,
  });
  const pedestal = new THREE.Mesh(pedestalGeo, pedestalMat);
  pedestal.position.y = 0.002;
  scene.add(pedestal);

  const ringGeo = new THREE.RingGeometry(0.84, 0.92, 28);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: paletteHex(ROLES.uiGold),
    transparent: true,
    opacity: 0.78,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.005;
  scene.add(ring);

  const toonGradient = makeToonGradient(4);

  let activeCreature: CreatureInstance3D | null = null;
  let activeSpec: CreatureViewerSpec | null = null;
  let wireframeEnabled = false;
  let autoRotate = true;
  let yaw = 0.42;
  let pitch = 0.24;
  let distance = 2.6;
  let defaultDistance = 2.6;
  let targetY = 0.55;

  const applyWireframeToCreature = (creature: CreatureInstance3D | null, enabled: boolean) => {
    if (!creature) return;
    creature.group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (m && 'wireframe' in m) {
          (m as THREE.MeshToonMaterial | THREE.MeshBasicMaterial).wireframe = enabled;
        }
      }
    });
  };

  const updateCameraTransform = () => {
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    camera.position.set(
      distance * cosP * sinY,
      targetY + distance * sinP,
      distance * cosP * cosY,
    );
    camera.lookAt(0, targetY, 0);
  };

  const resize = () => {
    if (!renderer) return;
    const w = Math.max(120, host.clientWidth || 300);
    const h = Math.max(120, host.clientHeight || 240);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };

  const ro = new ResizeObserver(() => resize());
  ro.observe(host);
  resize();

  // Pointer orbit & wheel zoom
  let dragging = false;
  let activePointerId = -1;
  let lastX = 0;
  let lastY = 0;

  const onPointerDown = (ev: PointerEvent) => {
    dragging = true;
    activePointerId = ev.pointerId;
    lastX = ev.clientX;
    lastY = ev.clientY;
    renderer?.domElement.setPointerCapture(ev.pointerId);
    if (renderer) renderer.domElement.style.cursor = 'grabbing';
  };

  const onPointerMove = (ev: PointerEvent) => {
    if (!dragging || ev.pointerId !== activePointerId) return;
    const dx = ev.clientX - lastX;
    const dy = ev.clientY - lastY;
    lastX = ev.clientX;
    lastY = ev.clientY;
    yaw -= dx * 0.012;
    pitch = THREE.MathUtils.clamp(pitch + dy * 0.01, -0.25, 1.05);
  };

  const onPointerUp = (ev: PointerEvent) => {
    if (ev.pointerId !== activePointerId) return;
    dragging = false;
    activePointerId = -1;
    if (renderer) {
      try {
        renderer.domElement.releasePointerCapture(ev.pointerId);
      } catch {
        // ignore if already released
      }
      renderer.domElement.style.cursor = 'grab';
    }
  };

  const onWheel = (ev: WheelEvent) => {
    ev.preventDefault();
    const minDist = Math.max(1.1, defaultDistance * 0.48);
    const maxDist = Math.max(4.5, defaultDistance * 2.2);
    distance = THREE.MathUtils.clamp(distance + ev.deltaY * 0.0025, minDist, maxDist);
  };

  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('pointercancel', onPointerUp);
  renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

  let disposed = false;
  let frameId = 0;
  let lastTime = performance.now();

  const animate = (now: number) => {
    if (disposed || !renderer) return;
    const rawDt = (now - lastTime) / 1000;
    lastTime = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    if (autoRotate && !dragging) {
      yaw += dt * 0.62;
    }

    if (activeCreature) {
      activeCreature.update(dt);
    }

    updateCameraTransform();
    renderer.render(scene, camera);

    if (isSoftwareGl) {
      frameId = window.setTimeout(() => requestAnimationFrame(animate), 32);
    } else {
      frameId = requestAnimationFrame(animate);
    }
  };

  frameId = requestAnimationFrame(animate);

  return {
    setModel: (spec: CreatureViewerSpec) => {
      activeSpec = spec;
      if (activeCreature) {
        scene.remove(activeCreature.group);
        activeCreature.dispose();
        activeCreature = null;
      }

      const mutation =
        spec.mutationOverride !== undefined
          ? spec.mutationOverride
          : buildMutationFromPreset(spec.mutationPreset);

      activeCreature = createCreatureInstance3D(
        {
          speciesId: spec.speciesId,
          rigId: spec.rigId,
          element: spec.element,
          paletteColors: spec.paletteColors,
          behavior: spec.behavior,
          agility: spec.agility,
          scale: spec.scale ?? 1.0,
          mutation,
        },
        toonGradient,
      );

      scene.add(activeCreature.group);
      ringMat.color.set(paletteHex(resolvePedestalRingColor(spec.element)));
      applyWireframeToCreature(activeCreature, wireframeEnabled);

      const stats = measureObjectStats(activeCreature.group);
      const box = new THREE.Box3().setFromObject(activeCreature.group);
      if (!box.isEmpty()) {
        const size = new THREE.Vector3();
        box.getSize(size);
        targetY = Math.max(0.32, (box.min.y + box.max.y) * 0.5);
        const radius = Math.max(0.55, size.length() * 0.5);
        const halfFov = THREE.MathUtils.degToRad(camera.fov * 0.5);
        defaultDistance = THREE.MathUtils.clamp((radius / Math.sin(halfFov)) * 0.92, 1.75, 6.4);
        distance = defaultDistance;
        const pedScale = THREE.MathUtils.clamp(Math.max(size.x, size.z) * 0.72, 0.75, 1.65);
        pedestal.scale.setScalar(pedScale);
        ring.scale.setScalar(pedScale);
      }

      updateCameraTransform();
      return stats;
    },

    setAnimation: (anim: CreatureAnimState) => {
      if (!activeCreature || !activeSpec) return;
      if (anim === 'idle' || anim === 'walk' || anim === 'run' || anim === 'victory') {
        if (activeCreature.getAnimState() === 'defeat') {
          activeCreature.animator.reset(anim);
        } else {
          activeCreature.setLocomotion(anim);
        }
        return;
      }
      if (activeCreature.getAnimState() === 'defeat' && anim !== 'defeat') {
        activeCreature.animator.reset('idle');
      }
      activeCreature.triggerAction(anim, true);
      if (anim === 'special' || anim === 'summon') {
        activeCreature.triggerBurst(
          anim === 'summon' ? 'summon_aura' : resolveSkillVfxKind(activeSpec.element, activeSpec.rigId),
          10,
        );
      } else if (anim === 'attack' || anim === 'hit') {
        activeCreature.triggerBurst('impact', 6);
      }
    },

    setAutoRotate: (enabled: boolean) => {
      autoRotate = enabled;
    },

    setWireframe: (enabled: boolean) => {
      wireframeEnabled = enabled;
      applyWireframeToCreature(activeCreature, enabled);
    },

    resetCamera: () => {
      yaw = 0.42;
      pitch = 0.24;
      distance = defaultDistance;
      updateCameraTransform();
    },

    resize,

    dispose: () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      ro.disconnect();

      if (activeCreature) {
        scene.remove(activeCreature.group);
        activeCreature.dispose();
        activeCreature = null;
      }

      pedestalGeo.dispose();
      pedestalMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      toonGradient.dispose();

      if (renderer) {
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('pointermove', onPointerMove);
        renderer.domElement.removeEventListener('pointerup', onPointerUp);
        renderer.domElement.removeEventListener('pointercancel', onPointerUp);
        renderer.domElement.removeEventListener('wheel', onWheel);
        renderer.dispose();
        renderer.domElement.remove();
        renderer = null;
      }
      host.innerHTML = '';
    },
  };
}
