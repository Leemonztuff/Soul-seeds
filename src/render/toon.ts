import * as THREE from 'three';
import { PALETTE_64, SHADOW_LUT } from '../core/palette';

export function createToonMaterialFactory(toonGradient: THREE.DataTexture) {
  return (params: THREE.MeshToonMaterialParameters): THREE.MeshToonMaterial => {
    return new THREE.MeshToonMaterial({
      gradientMap: toonGradient,
      ...params,
    });
  };
}

/**
 * Devuelve el índice de sombra fría de PALETTE_64 precalculado vía OKLab (SHADOW_LUT).
 */
export function getIndexedShadowColor(paletteIdx: number): THREE.Color {
  const safe = Math.max(0, Math.min(62, paletteIdx | 0));
  const shadowIdx = SHADOW_LUT[safe];
  return new THREE.Color(PALETTE_64[shadowIdx].hex);
}

export function configurePixelSunLight(sun: THREE.DirectionalLight): void {
  sun.castShadow = true;
  sun.shadow.mapSize.width = 1024;
  sun.shadow.mapSize.height = 1024;
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 75;
  const bound = 24;
  sun.shadow.camera.left = -bound;
  sun.shadow.camera.right = bound;
  sun.shadow.camera.top = bound;
  sun.shadow.camera.bottom = -bound;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.025;
}
