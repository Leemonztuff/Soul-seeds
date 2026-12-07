import * as THREE from 'three';
import { createOKLabLut3DTexture, type Lut64Data } from '../core/palette';

export interface PostProcessRig {
  scene: THREE.Scene;
  camera: THREE.OrthographicCamera;
  material: THREE.ShaderMaterial;
  lutTexture: THREE.Data3DTexture;
  setInputTexture: (tex: THREE.Texture) => void;
  setDitherStrength: (strength: number) => void;
  update: (
    warmth: number,
    nightFactor: number,
    bloomGradingEnabled: boolean,
    texelW: number,
    texelH: number,
  ) => void;
  dispose: () => void;
}

export function createPostProcessRig(lutData?: Lut64Data): PostProcessRig {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const lutTexture = createOKLabLut3DTexture(lutData);

  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: {
      tDiffuse: { value: null },
      tLut: { value: lutTexture },
      uTexelSize: { value: new THREE.Vector2(1 / 420, 1 / 746) },
      uWarmth: { value: 0.45 },
      uNight: { value: 0.0 },
      uEnabled: { value: 1.0 },
      uDitherStrength: { value: 0.06 },
    },
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      precision highp float;
      precision highp sampler3D;

      uniform sampler2D tDiffuse;
      uniform sampler3D tLut;
      uniform vec2 uTexelSize;
      uniform float uWarmth;
      uniform float uNight;
      uniform float uEnabled;
      uniform float uDitherStrength;

      in vec2 vUv;
      out vec4 fragColor;

      vec3 linearToSrgb(vec3 lin) {
        vec3 c = clamp(lin, 0.0, 1.0);
        vec3 lo = c * 12.92;
        vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
        return mix(lo, hi, step(vec3(0.0031308), c));
      }

      vec3 acesSoft(vec3 x) {
        const float a = 2.51;
        const float b = 0.03;
        const float c = 2.43;
        const float d = 0.59;
        const float e = 0.14;
        return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
      }

      float bayer4(vec2 p) {
        int x = int(mod(p.x, 4.0));
        int y = int(mod(p.y, 4.0));
        int idx = y * 4 + x;
        if (idx == 0) return 0.0 / 16.0;
        if (idx == 1) return 8.0 / 16.0;
        if (idx == 2) return 2.0 / 16.0;
        if (idx == 3) return 10.0 / 16.0;
        if (idx == 4) return 12.0 / 16.0;
        if (idx == 5) return 4.0 / 16.0;
        if (idx == 6) return 14.0 / 16.0;
        if (idx == 7) return 6.0 / 16.0;
        if (idx == 8) return 3.0 / 16.0;
        if (idx == 9) return 11.0 / 16.0;
        if (idx == 10) return 1.0 / 16.0;
        if (idx == 11) return 9.0 / 16.0;
        if (idx == 12) return 15.0 / 16.0;
        if (idx == 13) return 7.0 / 16.0;
        if (idx == 14) return 13.0 / 16.0;
        return 5.0 / 16.0;
      }

      void main() {
        vec2 texelGrid = 1.0 / uTexelSize;
        vec2 pixCoord = floor(vUv * texelGrid);
        vec2 snappedUv = (pixCoord + 0.5) * uTexelSize;

        vec3 col = texture(tDiffuse, snappedUv).rgb;

        if (uEnabled > 0.5) {
          // Soft luminous halo on fire, lanterns, crystals, and sunlit accents
          vec3 bloom = vec3(0.0);
          vec2 offsets[8];
          offsets[0] = vec2(uTexelSize.x, 0.0);
          offsets[1] = vec2(-uTexelSize.x, 0.0);
          offsets[2] = vec2(0.0, uTexelSize.y);
          offsets[3] = vec2(0.0, -uTexelSize.y);
          offsets[4] = vec2(uTexelSize.x, uTexelSize.y) * 1.65;
          offsets[5] = vec2(-uTexelSize.x, uTexelSize.y) * 1.65;
          offsets[6] = vec2(uTexelSize.x, -uTexelSize.y) * 1.65;
          offsets[7] = vec2(-uTexelSize.x, -uTexelSize.y) * 1.65;

          for (int i = 0; i < 8; i++) {
            float weight = i < 4 ? 1.0 : 0.65;
            vec3 s = texture(tDiffuse, snappedUv + offsets[i]).rgb;
            float l = dot(s, vec3(0.2126, 0.7152, 0.0722));
            float mask = smoothstep(0.62, 0.98, l);
            bloom += s * mask * weight;
          }
          col += bloom * mix(0.032, 0.085, uNight);

          // Filmic shoulder preserves warm highlights & clean shadow detail
          col = acesSoft(col * 1.06);

          // Vibrant, serene saturation & warm-day / cool-twilight harmony
          float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
          col = mix(vec3(luma), col, mix(1.13, 1.06, uNight));

          // Lift deep shadows subtly toward serene twilight-teal instead of crushed plum
          float shadowMask = 1.0 - smoothstep(0.04, 0.34, luma);
          vec3 shadowLift = mix(vec3(0.008, 0.015, 0.016), vec3(0.010, 0.014, 0.028), uNight);
          col += shadowLift * shadowMask;

          vec3 warmTint = vec3(1.03, 1.005, 0.95);
          vec3 nightTint = vec3(0.90, 0.95, 1.08);
          col *= mix(warmTint, nightTint, uNight * 0.85);
          col += vec3(0.012, 0.007, -0.002) * uWarmth * (1.0 - uNight);

          // Gentle atmospheric vignette
          float edgeDist = length(vUv - 0.5);
          float vignette = smoothstep(0.98, 0.30, edgeDist);
          col *= mix(0.91, 1.0, vignette);
        }

        // Manual Linear -> sRGB conversion (outputColorSpace is LinearSRGBColorSpace)
        vec3 srgb = linearToSrgb(col);

        // Optional subtle palette harmony & ordered dither (controllable via F3)
        float bayer = bayer4(pixCoord) - 0.5;
        vec3 dithered = clamp(srgb + bayer * (uDitherStrength * 0.08), 0.0, 1.0);
        vec3 lutCoord = (floor(dithered * 63.0 + 0.5) + 0.5) / 64.0;
        vec3 quantized = texture(tLut, lutCoord).rgb;
        float paletteBlend = clamp(uDitherStrength * 0.45, 0.0, 0.25);

        fragColor = vec4(mix(srgb, quantized, paletteBlend), 1.0);
      }
    `,
  });

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  scene.add(quad);

  return {
    scene,
    camera,
    material,
    lutTexture,
    setInputTexture: (tex) => {
      material.uniforms.tDiffuse.value = tex;
    },
    setDitherStrength: (strength) => {
      material.uniforms.uDitherStrength.value = Math.max(0, Math.min(0.5, strength));
    },
    update: (warmth, nightFactor, bloomGradingEnabled, texelW, texelH) => {
      material.uniforms.uWarmth.value = warmth;
      material.uniforms.uNight.value = nightFactor;
      material.uniforms.uEnabled.value = bloomGradingEnabled ? 1.0 : 0.0;
      material.uniforms.uTexelSize.value.set(1 / texelW, 1 / texelH);
    },
    dispose: () => {
      quad.geometry.dispose();
      lutTexture.dispose();
      material.dispose();
    },
  };
}
