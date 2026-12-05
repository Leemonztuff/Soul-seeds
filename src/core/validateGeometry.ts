import * as THREE from 'three';

export interface GeometryValidationSpec {
  name?: string;
  requireClosed?: boolean;
  requirePositiveVolume?: boolean;
  checkUVRange?: boolean;
  uvRange?: [number, number];
  checkPivotBase?: boolean;
  minYRange?: [number, number];
  degenerateAreaEps?: number;
  checkNormals?: boolean;
  forbidDoubleSide?: boolean;
  material?: THREE.Material | THREE.Material[];
}

export interface GeometryStats {
  vertices: number;
  triangles: number;
  degenerateTriangles: number;
  openEdges: number;
  nonManifoldEdges: number;
  invertedNormals: number;
  missingNormals: number;
  signedVolume: number;
  bboxMin: [number, number, number];
  bboxMax: [number, number, number];
  nanValues: number;
  uvOutOfRange: number;
  doubleSideMaterial: boolean;
}

export interface GeometryValidationResult {
  name: string;
  ok: boolean;
  errors: string[];
  warnings: string[];
  stats: GeometryStats;
}

function quantKey(x: number, y: number, z: number): string {
  const qx = Math.round(x * 10000);
  const qy = Math.round(y * 10000);
  const qz = Math.round(z * 10000);
  return `${qx},${qy},${qz}`;
}

export function validateGeometry(
  geo: THREE.BufferGeometry,
  spec: GeometryValidationSpec = {},
): GeometryValidationResult {
  const name = spec.name ?? 'geometry';
  const errors: string[] = [];
  const warnings: string[] = [];
  const areaEps = spec.degenerateAreaEps ?? 1e-6;
  const requireClosed = spec.requireClosed ?? false;
  const requirePositiveVolume = spec.requirePositiveVolume ?? requireClosed;
  const checkUVRange = spec.checkUVRange ?? true;
  const [uvMin, uvMax] = spec.uvRange ?? [-0.001, 1.001];
  const checkNormals = spec.checkNormals ?? true;
  const forbidDoubleSide = spec.forbidDoubleSide ?? true;

  const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
  const norm = geo.attributes.normal as THREE.BufferAttribute | undefined;
  const uv = geo.attributes.uv as THREE.BufferAttribute | undefined;
  const index = geo.index;

  let doubleSideMaterial = false;
  if (spec.material) {
    const mats = Array.isArray(spec.material) ? spec.material : [spec.material];
    for (const m of mats) {
      if (m.side === THREE.DoubleSide) {
        doubleSideMaterial = true;
      }
    }
    if (doubleSideMaterial) {
      const msg = 'Material usa THREE.DoubleSide (hack prohibido; construir caras explícitas)';
      if (forbidDoubleSide) errors.push(msg);
      else warnings.push(msg);
    }
  }

  if (!pos || pos.count === 0) {
    return {
      name,
      ok: false,
      errors: ['Geometría sin atributo position o vacía'],
      warnings,
      stats: {
        vertices: 0,
        triangles: 0,
        degenerateTriangles: 0,
        openEdges: 0,
        nonManifoldEdges: 0,
        invertedNormals: 0,
        missingNormals: 0,
        signedVolume: 0,
        bboxMin: [0, 0, 0],
        bboxMax: [0, 0, 0],
        nanValues: 0,
        uvOutOfRange: 0,
        doubleSideMaterial,
      },
    };
  }

  let nanValues = 0;
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      nanValues++;
      continue;
    }
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }

  let uvOutOfRange = 0;
  if (uv) {
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i);
      const v = uv.getY(i);
      if (!Number.isFinite(u) || !Number.isFinite(v)) {
        nanValues++;
      } else if (checkUVRange && (u < uvMin || u > uvMax || v < uvMin || v > uvMax)) {
        uvOutOfRange++;
      }
    }
  }

  let missingNormals = 0;
  if (norm) {
    for (let i = 0; i < norm.count; i++) {
      const nx = norm.getX(i);
      const ny = norm.getY(i);
      const nz = norm.getZ(i);
      if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz)) {
        nanValues++;
      } else if (Math.hypot(nx, ny, nz) < 1e-4) {
        missingNormals++;
      }
    }
  } else if (checkNormals) {
    errors.push('Falta atributo normal en BufferGeometry');
  }

  if (nanValues > 0) errors.push(`Contiene ${nanValues} valores NaN/Infinity`);
  if (missingNormals > 0) errors.push(`Contiene ${missingNormals} normales de longitud cero`);
  if (uvOutOfRange > 0) warnings.push(`${uvOutOfRange} coordenadas UV fuera de [${uvMin}, ${uvMax}]`);

  const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
  const edgeMap = new Map<string, number>();
  const directedEdgeMap = new Map<string, number>();

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const faceN = new THREE.Vector3();
  const vNorm = new THREE.Vector3();

  let degenerateTriangles = 0;
  let invertedNormals = 0;
  let signedVolume6 = 0;
  let indexOutOfBounds = 0;

  for (let t = 0; t < triCount; t++) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;

    if (i0 >= pos.count || i1 >= pos.count || i2 >= pos.count || i0 < 0 || i1 < 0 || i2 < 0) {
      indexOutOfBounds++;
      continue;
    }

    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i1);
    c.fromBufferAttribute(pos, i2);

    ab.subVectors(b, a);
    ac.subVectors(c, a);
    faceN.crossVectors(ab, ac);
    const area2 = faceN.length();
    if (area2 * 0.5 < areaEps) {
      degenerateTriangles++;
      continue;
    }

    // Signed volume * 6 = dot(a, cross(b, c))
    signedVolume6 += a.x * (b.y * c.z - b.z * c.y) - a.y * (b.x * c.z - b.z * c.x) + a.z * (b.x * c.y - b.y * c.x);

    if (checkNormals && norm) {
      faceN.divideScalar(area2);
      for (const idx of [i0, i1, i2]) {
        vNorm.fromBufferAttribute(norm, idx);
        if (vNorm.lengthSq() > 1e-6 && vNorm.dot(faceN) < -0.1) {
          invertedNormals++;
          break;
        }
      }
    }

    const k0 = quantKey(a.x, a.y, a.z);
    const k1 = quantKey(b.x, b.y, b.z);
    const k2 = quantKey(c.x, c.y, c.z);
    for (const [uKey, vKey] of [[k0, k1], [k1, k2], [k2, k0]] as const) {
      const undirected = uKey < vKey ? `${uKey}|${vKey}` : `${vKey}|${uKey}`;
      edgeMap.set(undirected, (edgeMap.get(undirected) ?? 0) + 1);
      const directed = `${uKey}->${vKey}`;
      directedEdgeMap.set(directed, (directedEdgeMap.get(directed) ?? 0) + 1);
    }
  }

  let openEdges = 0;
  let nonManifoldEdges = 0;
  for (const count of edgeMap.values()) {
    if (count === 1) openEdges++;
    else if (count > 2) nonManifoldEdges++;
  }

  const signedVolume = signedVolume6 / 6;

  if (indexOutOfBounds > 0) errors.push(`${indexOutOfBounds} triángulos con índice fuera de rango`);
  if (degenerateTriangles > 0) errors.push(`${degenerateTriangles} triángulos degenerados (área < ${areaEps})`);
  if (invertedNormals > 0) errors.push(`${invertedNormals} triángulos con normal invertida respecto a winding CCW`);

  if (requireClosed) {
    if (openEdges > 0) errors.push(`Malla abierta: ${openEdges} aristas con 1 sola cara`);
    if (nonManifoldEdges > 0) warnings.push(`${nonManifoldEdges} aristas no-manifold (>2 caras)`);
  }
  if (requirePositiveVolume && signedVolume <= 0) {
    errors.push(`Volumen firmado <= 0 (${signedVolume.toFixed(4)}): winding invertido o malla abierta`);
  }

  if (spec.checkPivotBase) {
    const [rMin, rMax] = spec.minYRange ?? [-0.18, 0.05];
    if (minY < rMin || minY > rMax) {
      errors.push(`Pivote base fuera de rango: minY=${minY.toFixed(3)} esperado en [${rMin}, ${rMax}]`);
    }
  }

  return {
    name,
    ok: errors.length === 0,
    errors,
    warnings,
    stats: {
      vertices: pos.count,
      triangles: triCount,
      degenerateTriangles,
      openEdges,
      nonManifoldEdges,
      invertedNormals,
      missingNormals,
      signedVolume,
      bboxMin: [minX, minY, minZ],
      bboxMax: [maxX, maxY, maxZ],
      nanValues,
      uvOutOfRange,
      doubleSideMaterial,
    },
  };
}

export function validateObject3D(
  root: THREE.Object3D,
  baseSpec: Omit<GeometryValidationSpec, 'material' | 'name'> = {},
): GeometryValidationResult[] {
  const results: GeometryValidationResult[] = [];
  let idx = 0;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const label = obj.name || `${obj.type}#${idx++}`;
    results.push(
      validateGeometry(mesh.geometry, {
        ...baseSpec,
        name: label,
        material: mesh.material,
      }),
    );
  });
  return results;
}
