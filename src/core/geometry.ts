import * as THREE from 'three';

export const TEXELS_PER_UNIT = 16;

export function toCleanNonIndexed(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  return g;
}

/**
 * Normaliza atributos a (position, normal, uv, color) y fusiona geometrías sin indexado.
 */
export function mergeCleanGeometries(
  geos: THREE.BufferGeometry[],
  defaultRgb: [number, number, number] = [1, 1, 1],
): THREE.BufferGeometry {
  if (geos.length === 0) {
    const empty = new THREE.BufferGeometry();
    empty.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3));
    empty.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(0), 3));
    empty.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(0), 2));
    empty.setAttribute('color', new THREE.BufferAttribute(new Float32Array(0), 3));
    return empty;
  }

  const normalized = geos.map((src) => toCleanNonIndexed(src));
  let totalVerts = 0;
  for (const g of normalized) {
    totalVerts += g.attributes.position.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = new Float32Array(totalVerts * 3);

  let offset = 0;
  for (const g of normalized) {
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    const uv = g.attributes.uv;
    const col = g.attributes.color;
    const count = pos.count;

    for (let i = 0; i < count; i++) {
      const o3 = (offset + i) * 3;
      const o2 = (offset + i) * 2;
      positions[o3] = pos.getX(i);
      positions[o3 + 1] = pos.getY(i);
      positions[o3 + 2] = pos.getZ(i);

      normals[o3] = norm ? norm.getX(i) : 0;
      normals[o3 + 1] = norm ? norm.getY(i) : 1;
      normals[o3 + 2] = norm ? norm.getZ(i) : 0;

      uvs[o2] = uv ? uv.getX(i) : 0;
      uvs[o2 + 1] = uv ? uv.getY(i) : 0;

      if (col) {
        colors[o3] = col.getX(i);
        colors[o3 + 1] = col.getY(i);
        colors[o3 + 2] = col.getZ(i);
      } else {
        colors[o3] = defaultRgb[0];
        colors[o3 + 1] = defaultRgb[1];
        colors[o3 + 2] = defaultRgb[2];
      }
    }
    offset += count;
    g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  out.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/**
 * Aplica proyección UV planar por cara a densidad uniforme (16 texeles/u por defecto)
 * para texturas repetibles de 32px (tileSpanUnits = 32 / 16 = 2u).
 */
export function applyBoxWorldUVs(
  geo: THREE.BufferGeometry,
  tileSpanUnits = 32 / TEXELS_PER_UNIT,
  clamp01 = false,
): THREE.BufferGeometry {
  const g = toCleanNonIndexed(geo);
  const pos = g.attributes.position;
  const norm = g.attributes.normal;
  const uvs = new Float32Array(pos.count * 2);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));

    let u = 0;
    let v = 0;
    if (ny >= nx && ny >= nz) {
      u = x / tileSpanUnits;
      v = z / tileSpanUnits;
    } else if (nx >= nz) {
      u = z / tileSpanUnits;
      v = y / tileSpanUnits;
    } else {
      u = x / tileSpanUnits;
      v = y / tileSpanUnits;
    }

    if (clamp01) {
      u = u - Math.floor(u);
      v = v - Math.floor(v);
    }
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
  }

  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return g;
}

export function createBoxSolid(
  w: number,
  h: number,
  d: number,
  tileSpanUnits = 2,
  clamp01 = false,
): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(w, h, d);
  const clean = applyBoxWorldUVs(box, tileSpanUnits, clamp01);
  box.dispose();
  return clean;
}

/**
 * Construye una tarjeta de 2 caras explícitas (frontal +Z y trasera -Z) sin usar THREE.DoubleSide.
 * Las normales apuntan ligeramente hacia arriba para recibir iluminación solar coherente en ambas caras.
 */
export function makeTwoSidedCardGeometry(
  w: number,
  h: number,
  opts: {
    upwardBias?: number;
    thicknessOffset?: number;
    offsetY?: number;
  } = {},
): THREE.BufferGeometry {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const oy = opts.offsetY ?? 0;
  const eps = opts.thicknessOffset ?? 0.002;
  const up = opts.upwardBias ?? 0.35;

  const frontN = new THREE.Vector3(0, up, 1).normalize();
  const backN = new THREE.Vector3(0, up, -1).normalize();

  // Front (+Z) CCW: (-hw, -hh), (hw, -hh), (hw, hh) & (-hw, -hh), (hw, hh), (-hw, hh)
  // Back (-Z) CCW looking from -Z: (hw, -hh), (-hw, -hh), (-hw, hh) & (hw, -hh), (-hw, hh), (hw, hh)
  const positions = new Float32Array([
    // Front
    -hw, -hh + oy, eps,
    hw, -hh + oy, eps,
    hw, hh + oy, eps,
    -hw, -hh + oy, eps,
    hw, hh + oy, eps,
    -hw, hh + oy, eps,
    // Back
    hw, -hh + oy, -eps,
    -hw, -hh + oy, -eps,
    -hw, hh + oy, -eps,
    hw, -hh + oy, -eps,
    -hw, hh + oy, -eps,
    hw, hh + oy, -eps,
  ]);

  const normals = new Float32Array([
    frontN.x, frontN.y, frontN.z,
    frontN.x, frontN.y, frontN.z,
    frontN.x, frontN.y, frontN.z,
    frontN.x, frontN.y, frontN.z,
    frontN.x, frontN.y, frontN.z,
    frontN.x, frontN.y, frontN.z,
    backN.x, backN.y, backN.z,
    backN.x, backN.y, backN.z,
    backN.x, backN.y, backN.z,
    backN.x, backN.y, backN.z,
    backN.x, backN.y, backN.z,
    backN.x, backN.y, backN.z,
  ]);

  const uvs = new Float32Array([
    0, 0, 1, 0, 1, 1,
    0, 0, 1, 1, 0, 1,
    1, 0, 0, 0, 0, 1,
    1, 0, 0, 1, 1, 1,
  ]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Construye tarjetas cruzadas de 2 caras explícitas (X-planes) para llamas, helechos y hierba.
 */
export function makeCrossedCardGeometry(
  w: number,
  h: number,
  planes = 2,
  opts: { upwardBias?: number; offsetY?: number } = {},
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < planes; i++) {
    const g = makeTwoSidedCardGeometry(w, h, {
      upwardBias: opts.upwardBias ?? 0.35,
      offsetY: opts.offsetY ?? 0,
    });
    g.rotateY((i / planes) * Math.PI + Math.PI * 0.25);
    parts.push(g);
  }
  return mergeCleanGeometries(parts);
}

/**
 * Construye un prisma cerrado manifold a partir de un polígono 2D convexo o estrellado
 * en el plano XY (sentido CCW visto desde +Z), extruido entre z0 y z1 (z0 < z1).
 */
export function buildClosedPrismXY(
  pts: readonly [number, number][],
  z0: number,
  z1: number,
  tileSpanUnits = 2,
): THREE.BufferGeometry {
  const n = pts.length;
  if (n < 3) {
    throw new Error('buildClosedPrismXY requires at least 3 points');
  }

  // Compute centroid for fan triangulation (works for convex & star-shaped polygons like gables)
  let cx = 0;
  let cy = 0;
  for (const [x, y] of pts) {
    cx += x;
    cy += y;
  }
  cx /= n;
  cy /= n;

  // Ensure CCW winding in XY
  let signedArea2 = 0;
  for (let i = 0; i < n; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % n];
    signedArea2 += x0 * y1 - x1 * y0;
  }
  const ordered = signedArea2 >= 0 ? pts : [...pts].reverse();

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const pushTri = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cxp: number, cyp: number, czp: number,
    nx: number, ny: number, nz: number,
    au: number, av: number,
    bu: number, bv: number,
    cu: number, cv: number,
  ) => {
    positions.push(ax, ay, az, bx, by, bz, cxp, cyp, czp);
    normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    uvs.push(au, av, bu, bv, cu, cv);
  };

  for (let i = 0; i < n; i++) {
    const [x0, y0] = ordered[i];
    const [x1, y1] = ordered[(i + 1) % n];

    // Front cap (+Z = z1): CCW -> centroid, p0, p1
    pushTri(
      cx, cy, z1,
      x0, y0, z1,
      x1, y1, z1,
      0, 0, 1,
      cx / tileSpanUnits, cy / tileSpanUnits,
      x0 / tileSpanUnits, y0 / tileSpanUnits,
      x1 / tileSpanUnits, y1 / tileSpanUnits,
    );

    // Back cap (-Z = z0): CCW looking from -Z -> centroid, p1, p0
    pushTri(
      cx, cy, z0,
      x1, y1, z0,
      x0, y0, z0,
      0, 0, -1,
      cx / tileSpanUnits, cy / tileSpanUnits,
      x1 / tileSpanUnits, y1 / tileSpanUnits,
      x0 / tileSpanUnits, y0 / tileSpanUnits,
    );

    // Side quad along edge (x0,y0) -> (x1,y1), outward normal in XY = (dy, -dx, 0)
    const ex = x1 - x0;
    const ey = y1 - y0;
    const eLen = Math.hypot(ex, ey) || 1;
    const snx = ey / eLen;
    const sny = -ex / eLen;

    const u0 = (i / n);
    const u1 = ((i + 1) / n);
    const vz0 = z0 / tileSpanUnits;
    const vz1 = z1 / tileSpanUnits;

    // Quad vertices: A=(p0,z0), B=(p1,z0), C=(p1,z1), D=(p0,z1)
    // Outward CCW: A, B, C & A, C, D
    pushTri(
      x0, y0, z0,
      x1, y1, z0,
      x1, y1, z1,
      snx, sny, 0,
      u0, vz0,
      u1, vz0,
      u1, vz1,
    );
    pushTri(
      x0, y0, z0,
      x1, y1, z1,
      x0, y0, z1,
      snx, sny, 0,
      u0, vz0,
      u1, vz1,
      u0, vz1,
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normals), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Construye una cubierta de cañón (tejado arqueado) sólida cerrada con espesor real,
 * tapas laterales en X y tapas inferiores de alero (openEdges === 0, signedVolume > 0).
 * El eje longitudinal es X [-length/2, +length/2]; el arco sube en +Y sobre Z [-outerR, +outerR].
 */
export function buildBarrelRoofShell(
  length: number,
  outerR: number,
  thickness: number,
  segments = 10,
  heightScale = 0.92,
  tileSpanUnits = 2,
): THREE.BufferGeometry {
  const innerR = Math.max(0.2, outerR - thickness);
  const hx = length * 0.5;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const pushTri = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    au: number, av: number,
    bu: number, bv: number,
    cu: number, cv: number,
  ) => {
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    uvs.push(au, av, bu, bv, cu, cv);
  };

  const pushQuad = (
    p00: [number, number, number],
    p10: [number, number, number],
    p11: [number, number, number],
    p01: [number, number, number],
    u0: number, v0: number,
    u1: number, v1: number,
  ) => {
    pushTri(p00[0], p00[1], p00[2], p10[0], p10[1], p10[2], p11[0], p11[1], p11[2], u0, v0, u1, v0, u1, v1);
    pushTri(p00[0], p00[1], p00[2], p11[0], p11[1], p11[2], p01[0], p01[1], p01[2], u0, v0, u1, v1, u0, v1);
  };

  const archPoint = (r: number, t: number): [number, number] => {
    // t in [0, 1] -> angle from PI (back -Z) to 0 (front +Z)
    const a = (1 - t) * Math.PI;
    const z = Math.cos(a) * r;
    const y = Math.sin(a) * r * heightScale;
    return [y, z];
  };

  for (let i = 0; i < segments; i++) {
    const t0 = i / segments;
    const t1 = (i + 1) / segments;
    const [oy0, oz0] = archPoint(outerR, t0);
    const [oy1, oz1] = archPoint(outerR, t1);
    const [iy0, iz0] = archPoint(innerR, t0);
    const [iy1, iz1] = archPoint(innerR, t1);

    const v0 = t0 * (Math.PI * outerR / tileSpanUnits);
    const v1 = t1 * (Math.PI * outerR / tileSpanUnits);
    const u0 = -hx / tileSpanUnits;
    const u1 = hx / tileSpanUnits;

    // Outer arch (+radial)
    pushQuad([-hx, oy0, oz0], [-hx, oy1, oz1], [hx, oy1, oz1], [hx, oy0, oz0], u0, v0, u1, v1);
    // Inner soffit (-radial)
    pushQuad([hx, iy0, iz0], [hx, iy1, iz1], [-hx, iy1, iz1], [-hx, iy0, iz0], u0, v0, u1, v1);

    // +X gable rim cap
    pushQuad([hx, iy0, iz0], [hx, oy0, oz0], [hx, oy1, oz1], [hx, iy1, iz1], 0, 0, 0.25, 0.25);
    // -X gable rim cap
    pushQuad([-hx, oy0, oz0], [-hx, iy0, iz0], [-hx, iy1, iz1], [-hx, oy1, oz1], 0, 0, 0.25, 0.25);
  }

  // Two lower eave bottom caps (at t=0 back -Z and t=1 front +Z)
  const [oyB, ozB] = archPoint(outerR, 0);
  const [iyB, izB] = archPoint(innerR, 0);
  pushQuad([-hx, iyB, izB], [-hx, oyB, ozB], [hx, oyB, ozB], [hx, iyB, izB], 0, 0, length / tileSpanUnits, 0.2);

  const [oyF, ozF] = archPoint(outerR, 1);
  const [iyF, izF] = archPoint(innerR, 1);
  pushQuad([hx, iyF, izF], [hx, oyF, ozF], [-hx, oyF, ozF], [-hx, iyF, izF], 0, 0, length / tileSpanUnits, 0.2);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normals), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Construye una caja con un hueco rectangular pasante en la cara +Z/-Z (para muros de fachada con puerta/ventanas rehundidas).
 * Mantiene malla 100% cerrada manifold (openEdges === 0, signedVolume > 0).
 */
export function buildWallWithOpenings(
  width: number,
  height: number,
  depth: number,
  openings: { cx: number; cy: number; w: number; h: number }[],
  tileSpanUnits = 2,
): THREE.BufferGeometry {
  // Partition width and height along opening edges into grid cells, emitting solid boxes for non-opening cells.
  const xs = new Set<number>([-width * 0.5, width * 0.5]);
  const ys = new Set<number>([0, height]);
  for (const op of openings) {
    xs.add(Math.max(-width * 0.5, op.cx - op.w * 0.5));
    xs.add(Math.min(width * 0.5, op.cx + op.w * 0.5));
    ys.add(Math.max(0, op.cy - op.h * 0.5));
    ys.add(Math.min(height, op.cy + op.h * 0.5));
  }
  const sortedX = Array.from(xs).sort((a, b) => a - b);
  const sortedY = Array.from(ys).sort((a, b) => a - b);

  const parts: THREE.BufferGeometry[] = [];
  for (let ix = 0; ix < sortedX.length - 1; ix++) {
    const x0 = sortedX[ix];
    const x1 = sortedX[ix + 1];
    const cw = x1 - x0;
    if (cw < 1e-4) continue;
    const mx = (x0 + x1) * 0.5;

    for (let iy = 0; iy < sortedY.length - 1; iy++) {
      const y0 = sortedY[iy];
      const y1 = sortedY[iy + 1];
      const ch = y1 - y0;
      if (ch < 1e-4) continue;
      const my = (y0 + y1) * 0.5;

      const isHole = openings.some(
        (op) =>
          mx > op.cx - op.w * 0.5 + 1e-4 &&
          mx < op.cx + op.w * 0.5 - 1e-4 &&
          my > op.cy - op.h * 0.5 + 1e-4 &&
          my < op.cy + op.h * 0.5 - 1e-4,
      );

      if (isHole) {
        // Recessed interior backing slab so the cabin remains watertight from behind/inside
        const backDepth = depth * 0.55;
        const backBox = createBoxSolid(cw, ch, backDepth, tileSpanUnits);
        backBox.translate(mx, my, -depth * 0.5 + backDepth * 0.5);
        parts.push(backBox);
      } else {
        const solidBox = createBoxSolid(cw, ch, depth, tileSpanUnits);
        solidBox.translate(mx, my, 0);
        parts.push(solidBox);
      }
    }
  }

  return mergeCleanGeometries(parts);
}

/**
 * Calcula boundingBox y boundingSphere precisos sobre todas las instancias de un InstancedMesh.
 */
export function computeInstancedBounds(mesh: THREE.InstancedMesh): void {
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
}

/**
 * Libera geometrías y materiales de un subárbol Three.js sin destruir texturas compartidas.
 */
export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const withGeo = obj as THREE.Mesh;
    if (withGeo.geometry && typeof withGeo.geometry.dispose === 'function') {
      withGeo.geometry.dispose();
    }
    const mat = (withGeo as { material?: THREE.Material | THREE.Material[] }).material;
    if (Array.isArray(mat)) {
      for (const m of mat) {
        if (m && typeof m.dispose === 'function') m.dispose();
      }
    } else if (mat && typeof mat.dispose === 'function') {
      mat.dispose();
    }
  });
}
