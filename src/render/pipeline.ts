import * as THREE from 'three';
import { createPostProcessRig, type PostProcessRig } from './post';

export interface RenderPipelineConfig {
  halfWorldResolution: boolean;
  enableSunShadows: boolean;
  enableWaterReflection: boolean;
  enablePostProcess: boolean;
}

export interface RenderPipeline {
  renderer: THREE.WebGLRenderer;
  isSoftwareGl: boolean;
  lowResTarget: THREE.WebGLRenderTarget;
  reflTarget: THREE.WebGLRenderTarget;
  reflCamera: THREE.PerspectiveCamera;
  post: PostProcessRig;
  internalWidth: number;
  internalHeight: number;
  lastWorldCalls: number;
  lastWorldTriangles: number;
  resize: (viewportW: number, viewportH: number, halfRes: boolean) => void;
  renderFrame: (
    scene: THREE.Scene,
    camera: THREE.Camera,
    waterObj: THREE.Object3D | null,
    waterY: number,
    warmth: number,
    nightFactor: number,
    cfg: RenderPipelineConfig,
  ) => void;
  afterDraw: (cb: () => void) => number;
  dispose: () => void;
}

export function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function createRenderPipeline(container: HTMLElement): RenderPipeline {
  const isSoftwareGl = detectSoftwareWebGL();

  const renderer = new THREE.WebGLRenderer({
    antialias: false,
    powerPreference: 'high-performance',
    stencil: false,
    preserveDrawingBuffer: true,
  });
  // Keep linear output so post.ts controls linear->sRGB and 64^3 LUT quantization cleanly
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = isSoftwareGl ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;

  renderer.domElement.className = 'pixelated';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  container.appendChild(renderer.domElement);

  const gl = renderer.getContext();
  const supportsHalfFloatRT =
    renderer.capabilities.isWebGL2 &&
    Boolean(gl.getExtension('EXT_color_buffer_half_float'));

  const computeInternalDims = (vw: number, vh: number, halfRes: boolean) => {
    const aspect = Math.max(0.4, Math.min(2.4, vw / Math.max(1, vh)));
    const baseW = halfRes ? (aspect > 1.1 ? 560 : 380) : aspect > 1.1 ? 820 : 540;
    const w = Math.max(300, Math.min(920, baseW));
    const h = Math.max(320, Math.round(w / aspect));
    return { w, h };
  };

  const initDims = computeInternalDims(container.clientWidth || 640, container.clientHeight || 480, false);

  const makeRT = (w: number, h: number, useHalfFloat: boolean) =>
    new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      generateMipmaps: false,
      format: THREE.RGBAFormat,
      type: useHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      colorSpace: THREE.NoColorSpace,
      depthBuffer: true,
    });

  const lowResTarget = makeRT(initDims.w, initDims.h, supportsHalfFloatRT);
  const reflTarget = makeRT(Math.round(initDims.w * 0.5), Math.round(initDims.h * 0.5), false);
  const reflCamera = new THREE.PerspectiveCamera();
  const reflOrthoCamera = new THREE.OrthographicCamera();
  const reflectionDirection = new THREE.Vector3();
  const reflectionTarget = new THREE.Vector3();

  const post = createPostProcessRig();
  post.setInputTexture(lowResTarget.texture);

  const resize = (viewportW: number, viewportH: number, halfRes: boolean) => {
    const w = Math.max(1, viewportW);
    const h = Math.max(1, viewportH);
    renderer.setSize(w, h, false);

    const dims = computeInternalDims(w, h, halfRes);
    pipeline.internalWidth = dims.w;
    pipeline.internalHeight = dims.h;
    lowResTarget.setSize(dims.w, dims.h);
    reflTarget.setSize(Math.max(120, Math.round(dims.w * 0.5)), Math.max(160, Math.round(dims.h * 0.5)));
  };

  const pipeline: RenderPipeline = {
    renderer,
    isSoftwareGl,
    lowResTarget,
    reflTarget,
    reflCamera,
    post,
    internalWidth: initDims.w,
    internalHeight: initDims.h,
    lastWorldCalls: 0,
    lastWorldTriangles: 0,
    resize,
    renderFrame: (scene, camera, waterObj, waterY, warmth, nightFactor, cfg) => {
      renderer.shadowMap.enabled = cfg.enableSunShadows && !isSoftwareGl;

      if (cfg.enableWaterReflection && !isSoftwareGl && waterObj) {
        waterObj.visible = false;
        let reflectionCamera: THREE.Camera | null = null;
        if (camera instanceof THREE.PerspectiveCamera) {
          reflCamera.copy(camera);
          reflCamera.position.y = waterY - (camera.position.y - waterY);
          reflCamera.up.set(0, -1, 0);
          const lookY = waterY - (0.6 - waterY);
          reflCamera.lookAt(camera.position.x * 0.1, lookY, camera.position.z * 0.1);
          reflCamera.updateMatrixWorld();
          reflectionCamera = reflCamera;
        } else if (camera instanceof THREE.OrthographicCamera) {
          reflOrthoCamera.left = camera.left;
          reflOrthoCamera.right = camera.right;
          reflOrthoCamera.top = camera.top;
          reflOrthoCamera.bottom = camera.bottom;
          reflOrthoCamera.zoom = camera.zoom;
          reflOrthoCamera.updateProjectionMatrix();
          reflOrthoCamera.position.copy(camera.position);
          reflOrthoCamera.position.y = 2 * waterY - camera.position.y;
          camera.getWorldDirection(reflectionDirection);
          reflectionTarget.copy(camera.position).add(reflectionDirection);
          reflectionTarget.y = 2 * waterY - reflectionTarget.y;
          reflOrthoCamera.up.copy(camera.up);
          reflOrthoCamera.up.y *= -1;
          reflOrthoCamera.lookAt(reflectionTarget);
          reflOrthoCamera.updateMatrixWorld();
          reflectionCamera = reflOrthoCamera;
        }
        if (reflectionCamera) {
          renderer.setRenderTarget(reflTarget);
          renderer.clear();
          renderer.render(scene, reflectionCamera);
        }
        waterObj.visible = true;
      }

      renderer.setRenderTarget(lowResTarget);
      renderer.clear();
      renderer.render(scene, camera);
      pipeline.lastWorldCalls = renderer.info.render.calls;
      pipeline.lastWorldTriangles = renderer.info.render.triangles;

      // Post-process: optional bloom/grading + ALWAYS 64^3 OKLab LUT quantization & nearest upscale
      post.update(
        warmth,
        nightFactor,
        cfg.enablePostProcess && !isSoftwareGl,
        pipeline.internalWidth,
        pipeline.internalHeight,
      );
      renderer.setRenderTarget(null);
      renderer.render(post.scene, post.camera);
    },
    afterDraw: (cb: () => void) => {
      const ctx = renderer.getContext() as WebGL2RenderingContext;
      if (!ctx || !ctx.fenceSync) {
        return window.setTimeout(cb, 80);
      }
      const sync = ctx.fenceSync(ctx.SYNC_GPU_COMMANDS_COMPLETE, 0);
      ctx.flush();
      let timer = 0;
      const poll = () => {
        const st = sync && ctx.getSyncParameter(sync, ctx.SYNC_STATUS);
        if (st === ctx.UNSIGNALED) {
          timer = window.setTimeout(poll, 5);
        } else {
          if (sync) ctx.deleteSync(sync);
          timer = window.setTimeout(cb, 80);
        }
      };
      timer = window.setTimeout(poll, 5);
      return timer;
    },
    dispose: () => {
      lowResTarget.dispose();
      reflTarget.dispose();
      post.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement) {
        renderer.domElement.parentElement.removeChild(renderer.domElement);
      }
    },
  };

  resize(container.clientWidth || 420, container.clientHeight || 746, false);

  return pipeline;
}
