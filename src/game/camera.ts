import * as THREE from 'three';

export interface CameraRig {
  camera: THREE.OrthographicCamera;
  yaw: number;
  targetYaw: number;
  distance: number;
  targetDistance: number;
  pitchDeg: number;
  introProgress: number;
  focusPos: THREE.Vector3;
  skipIntro: () => void;
  update: (dt: number, playerPos: THREE.Vector3, aspect: number, isTitleTour: boolean) => void;
}

export function createCameraRig(aspect: number): CameraRig {
  const initHalfH = 7.4;
  const camera = new THREE.OrthographicCamera(
    -initHalfH * aspect,
    initHalfH * aspect,
    initHalfH,
    -initHalfH,
    -35,
    130,
  );
  const focusPos = new THREE.Vector3(-0.5, 0.8, 1.5);

  const rig: CameraRig = {
    camera,
    yaw: Math.PI * 0.25, // True isometric 3/4 diagonal angle
    targetYaw: Math.PI * 0.25,
    distance: 7.4, // Orthographic frustum half-height (zoom)
    targetDistance: 7.4,
    pitchDeg: 44,
    introProgress: 0,
    focusPos,
    skipIntro: () => {
      rig.introProgress = 1;
    },
    update: (dt, playerPos, nextAspect, isTitleTour) => {
      if (isTitleTour) {
        rig.yaw += dt * 0.1;
        rig.targetYaw = rig.yaw;
        const halfH = 8.4;
        camera.left = -halfH * nextAspect;
        camera.right = halfH * nextAspect;
        camera.top = halfH;
        camera.bottom = -halfH;
        camera.updateProjectionMatrix();

        const orbitDist = 26.0;
        const pitchRad = THREE.MathUtils.degToRad(42);
        const horiz = Math.cos(pitchRad) * orbitDist;
        const vert = Math.sin(pitchRad) * orbitDist;
        camera.position.set(
          Math.sin(rig.yaw) * horiz,
          vert + 1.2,
          Math.cos(rig.yaw) * horiz,
        );
        camera.lookAt(0, 0.9, 0.4);
        return;
      }

      if (rig.introProgress < 1) {
        rig.introProgress = Math.min(1, rig.introProgress + dt * 0.9);
      }
      const easeIntro = 1 - Math.pow(1 - rig.introProgress, 3);

      const damp = 1 - Math.exp(-9 * dt);
      rig.yaw += (rig.targetYaw - rig.yaw) * damp;
      rig.distance = THREE.MathUtils.clamp(
        rig.distance + (rig.targetDistance - rig.distance) * damp,
        4.6,
        12.5,
      );

      const halfH = THREE.MathUtils.lerp(9.6, rig.distance, easeIntro);
      camera.left = -halfH * nextAspect;
      camera.right = halfH * nextAspect;
      camera.top = halfH;
      camera.bottom = -halfH;
      camera.updateProjectionMatrix();

      focusPos.x += (playerPos.x - focusPos.x) * (1 - Math.exp(-8 * dt));
      focusPos.y += (playerPos.y + 0.85 - focusPos.y) * (1 - Math.exp(-8 * dt));
      focusPos.z += (playerPos.z - focusPos.z) * (1 - Math.exp(-8 * dt));

      const camDist = 28;
      const pitchRad = THREE.MathUtils.degToRad(rig.pitchDeg);
      const horiz = Math.cos(pitchRad) * camDist;
      const vert = Math.sin(pitchRad) * camDist;

      camera.position.set(
        focusPos.x + Math.sin(rig.yaw) * horiz,
        focusPos.y + vert,
        focusPos.z + Math.cos(rig.yaw) * horiz,
      );
      camera.lookAt(focusPos.x, focusPos.y, focusPos.z);
    },
  };

  return rig;
}
