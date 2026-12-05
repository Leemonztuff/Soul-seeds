import * as THREE from 'three';
import { makePaletteThreeColor, RAMPS, ROLES } from '../core/palette';
import type { GeneratedTextures } from '../gen/textures';
import {
  HALF_WORLD,
  HALF_WORLD_Z,
  OCEAN_START_Z,
  SEA_LEVEL_Y,
  type TerrainData,
} from '../gen/terrain';

export interface WaterRig {
  group: THREE.Group;
  uniforms: {
    uTime: { value: number };
    uNight: { value: number };
    uReflTex: { value: THREE.Texture | null };
    uUseRefl: { value: number };
    uWavesTex: { value: THREE.Texture };
    uFlowTex: { value: THREE.Texture };
    uFoamTex: { value: THREE.Texture };
    uSkyColor: { value: THREE.Color };
    uDeepCol: { value: THREE.Color };
    uMidCol: { value: THREE.Color };
    uLitCol: { value: THREE.Color };
    uSkyWaterCol: { value: THREE.Color };
    uFoamLight: { value: THREE.Color };
    uFoamWhite: { value: THREE.Color };
  };
  update: (timeSec: number, nightFactor: number, skyColor: THREE.Color, useReflection: boolean) => void;
}

export function buildRiverRibbonGeometry(
  samples: { x: number; z: number; halfWidth: number; waterY: number }[],
  startIdx: number,
  endIdx: number,
  yLevel: number,
): THREE.BufferGeometry {
  const count = endIdx - startIdx + 1;
  const strips = 4;
  const subPos = new Float32Array(count * (strips + 1) * 3);
  const subUv = new Float32Array(count * (strips + 1) * 2);
  const subEdge = new Float32Array(count * (strips + 1));
  const subIdx: number[] = [];

  for (let i = 0; i < count; i++) {
    const s = samples[startIdx + i];
    const prev = samples[Math.max(0, startIdx + i - 1)];
    const next = samples[Math.min(samples.length - 1, startIdx + i + 1)];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    const nx = -tz / len;
    const nz = tx / len;
    const hw = s.halfWidth + 0.45;
    const vCoord = (startIdx + i) * 0.22;

    for (let j = 0; j <= strips; j++) {
      const u = j / strips;
      const side = (u - 0.5) * 2;
      const vi = i * (strips + 1) + j;
      subPos[vi * 3] = s.x + nx * side * hw;
      subPos[vi * 3 + 1] = yLevel;
      subPos[vi * 3 + 2] = s.z + nz * side * hw;
      subUv[vi * 2] = u;
      subUv[vi * 2 + 1] = vCoord;
      subEdge[vi] = 1 - Math.abs(side);
    }

    if (i < count - 1) {
      for (let j = 0; j < strips; j++) {
        const a = i * (strips + 1) + j;
        const b = a + 1;
        const c = a + (strips + 1);
        const d = c + 1;
        // Outward +Y CCW winding
        subIdx.push(a, b, c, b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(subPos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(subUv, 2));
  geo.setAttribute('aEdge', new THREE.BufferAttribute(subEdge, 1));
  geo.setIndex(subIdx);
  geo.computeVertexNormals();
  return geo;
}

export function buildOceanGeometry(coastlineAt: (x: number) => number = () => OCEAN_START_Z): THREE.BufferGeometry {
  const cols = 48;
  const rows = 32;
  const farZ = HALF_WORLD_Z + 18;
  const stride = cols + 1;
  const positions = new Float32Array((cols + 1) * (rows + 1) * 3);
  const uvs = new Float32Array((cols + 1) * (rows + 1) * 2);
  const edges = new Float32Array((cols + 1) * (rows + 1));
  const indices: number[] = [];

  for (let row = 0; row <= rows; row++) {
    const z = OCEAN_START_Z + ((farZ - OCEAN_START_Z) * row) / rows;
    for (let col = 0; col <= cols; col++) {
      const x = -HALF_WORLD + (2 * HALF_WORLD * col) / cols;
      const vertex = row * stride + col;
      positions[vertex * 3] = x;
      positions[vertex * 3 + 1] = SEA_LEVEL_Y - 0.03;
      positions[vertex * 3 + 2] = z;
      uvs[vertex * 2] = x * 0.08;
      uvs[vertex * 2 + 1] = z * 0.08;
      edges[vertex] = Math.max(0, Math.min(1, (z - coastlineAt(x)) / 2.2));
    }
  }

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const v00 = row * stride + col;
      const v10 = v00 + 1;
      const v01 = v00 + stride;
      const v11 = v01 + 1;
      indices.push(v00, v01, v11, v00, v11, v10);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('aEdge', new THREE.BufferAttribute(edges, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function createWaterRig(terrain: TerrainData, genTex: GeneratedTextures): WaterRig {
  const group = new THREE.Group();

  const uniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uReflTex: { value: null as THREE.Texture | null },
    uUseRefl: { value: 0 },
    uWavesTex: { value: genTex.textures.waterWaves },
    uFlowTex: { value: genTex.textures.waterFlow },
    uFoamTex: { value: genTex.textures.foamMask },
    uSkyColor: { value: makePaletteThreeColor(ROLES.morningFog) },
    uDeepCol: { value: makePaletteThreeColor(RAMPS.agua[0]) },
    uMidCol: { value: makePaletteThreeColor(RAMPS.agua[1]) },
    uLitCol: { value: makePaletteThreeColor(RAMPS.agua[2]) },
    uSkyWaterCol: { value: makePaletteThreeColor(RAMPS.agua[3]) },
    uFoamLight: { value: makePaletteThreeColor(RAMPS.espuma[1]) },
    uFoamWhite: { value: makePaletteThreeColor(RAMPS.espuma[2]) },
  };

  const waterMat = new THREE.ShaderMaterial({
    uniforms,
    transparent: false,
    depthWrite: true,
    vertexShader: `
      attribute float aEdge;
      varying vec2 vUv;
      varying float vEdge;
      varying vec4 vScreenPos;
      varying vec3 vWorldPos;

      void main() {
        vUv = uv;
        vEdge = aEdge;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vec4 clip = projectionMatrix * viewMatrix * wp;
        vScreenPos = clip;
        gl_Position = clip;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uNight;
      uniform sampler2D uReflTex;
      uniform float uUseRefl;
      uniform sampler2D uWavesTex;
      uniform sampler2D uFlowTex;
      uniform sampler2D uFoamTex;
      uniform vec3 uSkyColor;
      uniform vec3 uDeepCol;
      uniform vec3 uMidCol;
      uniform vec3 uLitCol;
      uniform vec3 uSkyWaterCol;
      uniform vec3 uFoamLight;
      uniform vec3 uFoamWhite;

      varying vec2 vUv;
      varying float vEdge;
      varying vec4 vScreenPos;
      varying vec3 vWorldPos;

      void main() {
        vec2 qWorld = floor(vWorldPos.xz * 8.0) / 8.0;
        vec2 uv1 = qWorld * 0.12 + vec2(0.0, -uTime * 0.14);
        vec2 uv2 = qWorld * 0.18 + vec2(0.05 * sin(uTime * 0.7), -uTime * 0.22);

        vec3 w1 = texture2D(uWavesTex, uv1).rgb;
        vec3 w2 = texture2D(uFlowTex, uv2).rgb;
        float foamSample = texture2D(uFoamTex, qWorld * 0.16 + vec2(0.0, -uTime * 0.18)).r;

        float depthBias = smoothstep(0.0, 0.45, vEdge);
        float lum = (w1.b * 0.55 + w2.b * 0.45) + (1.0 - depthBias) * 0.12;
        vec3 col = uDeepCol;
        if (lum > 0.34) col = uMidCol;
        if (lum > 0.46) col = uLitCol;
        if (lum > 0.61) col = uSkyWaterCol;

        if (uUseRefl > 0.5) {
          vec2 screenUv = (vScreenPos.xy / vScreenPos.w) * 0.5 + 0.5;
          screenUv.y = 1.0 - screenUv.y;
          screenUv.x += (w1.r - 0.5) * 0.032;
          vec3 refl = texture2D(uReflTex, clamp(screenUv, 0.02, 0.98)).rgb;
          col = mix(col, refl, 0.30);
        } else {
          col = mix(col, uSkyColor * 0.78, 0.20);
        }

        float shoreWave = 0.04 * sin(qWorld.x * 1.1 + uTime * 2.1);
        float shoreMask = 1.0 - smoothstep(0.02, 0.38 + shoreWave, vEdge);
        if (shoreMask * foamSample > 0.31) {
          col = mix(uFoamLight, uFoamWhite, step(0.50, foamSample));
        }

        float sparkleHash = fract(sin(dot(qWorld + floor(uTime * 3.2) * 0.17, vec2(12.9898, 78.233))) * 43758.5453);
        float sparkleThresh = mix(0.982, 0.992, uNight);
        if (sparkleHash > sparkleThresh && vEdge > 0.14) {
          col = mix(uFoamWhite, uSkyWaterCol, uNight * 0.85);
        }

        col = mix(col, uDeepCol, uNight * 0.52);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const samples = terrain.riverSamples;
  let splitIdx = samples.findIndex((s) => s.z >= -10.5);
  if (splitIdx < 2) splitIdx = Math.floor(samples.length * 0.35);

  const upperGeo = buildRiverRibbonGeometry(samples, 0, splitIdx, 0.55);
  const lowerGeo = buildRiverRibbonGeometry(samples, splitIdx, samples.length - 1, -0.75);
  const upperMesh = new THREE.Mesh(upperGeo, waterMat);
  const lowerMesh = new THREE.Mesh(lowerGeo, waterMat);
  group.add(upperMesh, lowerMesh);

  const oceanMesh = new THREE.Mesh(buildOceanGeometry(terrain.getCoastlineZ), waterMat);
  oceanMesh.name = 'ocean_surface';
  group.add(oceanMesh);

  const wf = terrain.waterfallSpots[0];
  if (wf) {
    const damMat = new THREE.MeshToonMaterial({
      map: genTex.textures.stoneWall,
      gradientMap: genTex.toonGradient,
    });

    const fallMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: uniforms.uTime,
        uNight: uniforms.uNight,
        uFlowTex: uniforms.uFlowTex,
        uWaterCol: { value: makePaletteThreeColor(RAMPS.agua[2]) },
        uFoamWhite: { value: makePaletteThreeColor(RAMPS.espuma[2]) },
      },
      transparent: false,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uNight;
        uniform sampler2D uFlowTex;
        uniform vec3 uWaterCol;
        uniform vec3 uFoamWhite;
        varying vec2 vUv;
        void main() {
          vec2 qUv = floor(vUv * vec2(24.0, 12.0)) / vec2(24.0, 12.0);
          float streak = texture2D(uFlowTex, vec2(qUv.x * 2.0, qUv.y + uTime * 1.4)).b;
          vec3 col = streak > 0.52 ? uFoamWhite : uWaterCol;
          if (vUv.y < 0.25 || vUv.y > 0.88) col = uFoamWhite;
          col = mix(col, col * 0.65, uNight * 0.7);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    const foamMat = new THREE.MeshBasicMaterial({
      map: genTex.textures.foamMask,
      alphaTest: 0.5,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    // 3-tier stepped waterfall cascade: upper -> mid -> lower plunge
    const tiers = [
      { topY: 0.56, botY: 0.12, zOff: -0.65, wScale: 0.88 },
      { topY: 0.14, botY: -0.32, zOff: 0.0, wScale: 0.80 },
      { topY: -0.30, botY: -0.76, zOff: 0.65, wScale: 0.72 },
    ];

    tiers.forEach((t, idx) => {
      const h = t.topY - t.botY;
      const midY = (t.topY + t.botY) * 0.5;
      const shelf = new THREE.Mesh(
        new THREE.BoxGeometry(wf.width + 1.0 - idx * 0.15, h + 0.35, 0.7),
        damMat,
      );
      shelf.name = `waterfall_tier_rock_${idx}`;
      shelf.position.set(wf.x, midY - 0.15, wf.z + t.zOff - 0.18);
      shelf.castShadow = true;
      shelf.receiveShadow = true;
      group.add(shelf);

      // Closed 3D water curtain prism (zero DoubleSide)
      const curtain = new THREE.Mesh(
        new THREE.BoxGeometry(wf.width * t.wScale, h + 0.12, 0.1),
        fallMat,
      );
      curtain.name = `waterfall_curtain_${idx}`;
      curtain.position.set(wf.x, midY, wf.z + t.zOff + 0.16);
      curtain.rotation.x = -0.14;
      group.add(curtain);

      const ledgePool = new THREE.Mesh(
        new THREE.PlaneGeometry(wf.width * (t.wScale + 0.08), idx === 2 ? 1.45 : 0.72),
        foamMat,
      );
      ledgePool.name = `waterfall_foam_tier_${idx}`;
      ledgePool.rotation.x = -Math.PI / 2;
      ledgePool.position.set(wf.x, t.botY + 0.03, wf.z + t.zOff + (idx === 2 ? 0.85 : 0.45));
      group.add(ledgePool);
    });

    // Wake foam aprons around river stepping stones
    terrain.steppingStones.forEach((st, idx) => {
      const wake = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), foamMat);
      wake.name = `stepping_stone_wake_${idx}`;
      wake.rotation.x = -Math.PI / 2;
      wake.position.set(st.x, -0.72, st.z + 0.15);
      group.add(wake);
    });
  }

  return {
    group,
    uniforms,
    update: (timeSec, nightFactor, skyColor, useReflection) => {
      uniforms.uTime.value = timeSec;
      uniforms.uNight.value = nightFactor;
      uniforms.uSkyColor.value.copy(skyColor);
      uniforms.uUseRefl.value = useReflection && uniforms.uReflTex.value ? 1 : 0;
    },
  };
}
