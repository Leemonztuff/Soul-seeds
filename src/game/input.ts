export interface TouchCircleVisual {
  x: number;
  y: number;
  visible: boolean;
}

export interface InputHub {
  keysHeld: Set<string>;
  moveAxis: { x: number; z: number };
  orbitDeltaYaw: number;
  zoomDelta: number;
  tapRequest: { clientX: number; clientY: number } | null;
  touchCircles: [TouchCircleVisual, TouchCircleVisual];
  justPressedStart: boolean;
  justPressedPause: boolean;
  justPressedDevTools: boolean;
  justPressedInteract: boolean;
  justPressedGridStep: { dx: number; dz: number } | null;
  updateMoveAxis: () => void;
  consumeDeltas: () => { orbitYaw: number; zoom: number; tap: { clientX: number; clientY: number } | null };
  clearHeld: () => void;
  dispose: () => void;
}

export function createInputHub(canvasHost: HTMLElement): InputHub {
  const keysHeld = new Set<string>();
  const touchCircles: [TouchCircleVisual, TouchCircleVisual] = [
    { x: 0, y: 0, visible: false },
    { x: 0, y: 0, visible: false },
  ];

  const hub: InputHub = {
    keysHeld,
    moveAxis: { x: 0, z: 0 },
    orbitDeltaYaw: 0,
    zoomDelta: 0,
    tapRequest: null,
    touchCircles,
    justPressedStart: false,
    justPressedPause: false,
    justPressedDevTools: false,
    justPressedInteract: false,
    justPressedGridStep: null,
    updateMoveAxis: () => {
      let x = 0;
      let z = 0;
      if (keysHeld.has('KeyA') || keysHeld.has('ArrowLeft')) x -= 1;
      if (keysHeld.has('KeyD') || keysHeld.has('ArrowRight')) x += 1;
      if (keysHeld.has('KeyW') || keysHeld.has('ArrowUp')) z -= 1;
      if (keysHeld.has('KeyS') || keysHeld.has('ArrowDown')) z += 1;
      const len = Math.hypot(x, z);
      hub.moveAxis.x = len > 0 ? x / len : 0;
      hub.moveAxis.z = len > 0 ? z / len : 0;

      if (keysHeld.has('KeyQ')) hub.orbitDeltaYaw -= 0.03;
      if (keysHeld.has('KeyE')) hub.orbitDeltaYaw += 0.03;
    },
    consumeDeltas: () => {
      const orbitYaw = hub.orbitDeltaYaw;
      const zoom = hub.zoomDelta;
      const tap = hub.tapRequest;
      hub.orbitDeltaYaw = 0;
      hub.zoomDelta = 0;
      hub.tapRequest = null;
      return { orbitYaw, zoom, tap };
    },
    clearHeld: () => {
      keysHeld.clear();
      hub.moveAxis.x = 0;
      hub.moveAxis.z = 0;
      touchCircles[0].visible = false;
      touchCircles[1].visible = false;
    },
    dispose: () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', hub.clearHeld);
      document.removeEventListener('visibilitychange', onVisChange);
      canvasHost.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      canvasHost.removeEventListener('wheel', onWheel);
      canvasHost.removeEventListener('touchstart', onTouchStart);
      canvasHost.removeEventListener('touchmove', onTouchMove);
      canvasHost.removeEventListener('touchend', onTouchEnd);
    },
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.code === 'F3') {
      e.preventDefault();
      if (!e.repeat) hub.justPressedDevTools = true;
    }
    if (e.code === 'Enter' || e.code === 'Space') {
      if (!e.repeat) hub.justPressedStart = true;
    }
    if (e.code === 'KeyF') {
      if (!e.repeat) hub.justPressedInteract = true;
    }
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!e.repeat) hub.justPressedPause = true;
    }
    if (e.code === 'ArrowUp' || e.code === 'KeyW') hub.justPressedGridStep = { dx: 0, dz: -1 };
    if (e.code === 'ArrowDown' || e.code === 'KeyS') hub.justPressedGridStep = { dx: 0, dz: 1 };
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') hub.justPressedGridStep = { dx: -1, dz: 0 };
    if (e.code === 'ArrowRight' || e.code === 'KeyD') hub.justPressedGridStep = { dx: 1, dz: 0 };
    keysHeld.add(e.code);
  };

  const onKeyUp = (e: KeyboardEvent) => {
    keysHeld.delete(e.code);
  };

  const onVisChange = () => {
    if (document.hidden) hub.clearHeld();
  };

  // Pointer drag for desktop 360 rotation + click tap for movement/gather
  let pointerActive = false;
  let pointerMoved = 0;
  let lastX = 0;
  let lastY = 0;

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return; // handled by touch events for multi-touch
    pointerActive = true;
    pointerMoved = 0;
    lastX = e.clientX;
    lastY = e.clientY;
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!pointerActive || e.pointerType === 'touch') return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    pointerMoved += Math.hypot(dx, dy);
    if (pointerMoved > 5) {
      hub.orbitDeltaYaw -= dx * 0.008;
      const rect = canvasHost.getBoundingClientRect();
      touchCircles[0] = { x: e.clientX - rect.left, y: e.clientY - rect.top, visible: true };
      touchCircles[1] = { x: rect.width - (e.clientX - rect.left), y: rect.height - (e.clientY - rect.top), visible: false };
    }
    lastX = e.clientX;
    lastY = e.clientY;
  };

  const onPointerUp = (e: PointerEvent) => {
    if (!pointerActive || e.pointerType === 'touch') return;
    pointerActive = false;
    touchCircles[0].visible = false;
    if (pointerMoved <= 6) {
      hub.tapRequest = { clientX: e.clientX, clientY: e.clientY };
    }
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    hub.zoomDelta += e.deltaY * 0.01;
  };

  // Multi-touch: 1 finger tap -> move/gather; 2 fingers -> twist to rotate + pinch to zoom (with 2 translucent circles!)
  let prevTwoAngle = 0;
  let prevTwoDist = 0;
  let touchStartPos = { x: 0, y: 0, moved: 0, count: 0 };

  const onTouchStart = (e: TouchEvent) => {
    const rect = canvasHost.getBoundingClientRect();
    touchStartPos.count = e.touches.length;
    if (e.touches.length === 1) {
      touchStartPos.x = e.touches[0].clientX;
      touchStartPos.y = e.touches[0].clientY;
      touchStartPos.moved = 0;
    } else if (e.touches.length >= 2) {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      prevTwoAngle = Math.atan2(t1.clientY - t0.clientY, t1.clientX - t0.clientX);
      prevTwoDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      touchCircles[0] = { x: t0.clientX - rect.left, y: t0.clientY - rect.top, visible: true };
      touchCircles[1] = { x: t1.clientX - rect.left, y: t1.clientY - rect.top, visible: true };
    }
  };

  const onTouchMove = (e: TouchEvent) => {
    const rect = canvasHost.getBoundingClientRect();
    if (e.touches.length === 1) {
      const dx = e.touches[0].clientX - touchStartPos.x;
      const dy = e.touches[0].clientY - touchStartPos.y;
      touchStartPos.moved += Math.hypot(dx, dy);
      if (touchStartPos.moved > 10) {
        hub.orbitDeltaYaw -= dx * 0.008;
        touchCircles[0] = { x: e.touches[0].clientX - rect.left, y: e.touches[0].clientY - rect.top, visible: true };
      }
      touchStartPos.x = e.touches[0].clientX;
      touchStartPos.y = e.touches[0].clientY;
    } else if (e.touches.length >= 2) {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const angle = Math.atan2(t1.clientY - t0.clientY, t1.clientX - t0.clientX);
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      let dAngle = angle - prevTwoAngle;
      while (dAngle > Math.PI) dAngle -= Math.PI * 2;
      while (dAngle < -Math.PI) dAngle += Math.PI * 2;

      hub.orbitDeltaYaw += dAngle * 1.15;
      hub.zoomDelta -= (dist - prevTwoDist) * 0.04;
      prevTwoAngle = angle;
      prevTwoDist = dist;

      touchCircles[0] = { x: t0.clientX - rect.left, y: t0.clientY - rect.top, visible: true };
      touchCircles[1] = { x: t1.clientX - rect.left, y: t1.clientY - rect.top, visible: true };
    }
  };

  const onTouchEnd = (e: TouchEvent) => {
    if (e.touches.length === 0) {
      if (touchStartPos.count === 1 && touchStartPos.moved < 10) {
        hub.tapRequest = { clientX: touchStartPos.x, clientY: touchStartPos.y };
      }
      touchCircles[0].visible = false;
      touchCircles[1].visible = false;
    } else if (e.touches.length === 1) {
      touchCircles[1].visible = false;
    }
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', hub.clearHeld);
  document.addEventListener('visibilitychange', onVisChange);
  canvasHost.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  canvasHost.addEventListener('wheel', onWheel, { passive: false });
  canvasHost.addEventListener('touchstart', onTouchStart, { passive: true });
  canvasHost.addEventListener('touchmove', onTouchMove, { passive: true });
  canvasHost.addEventListener('touchend', onTouchEnd);

  return hub;
}
