const QUANT = 1e4; // 0.0001 unit precision for matching vertices

/**
 * Analyze a triangle soup.
 *
 * @param {Float64Array} triangles 9 numbers per triangle (3 vertices).
 * @param {{ format?: string }} [meta]
 * @returns analysis object. STL/OBJ carry no units, so lengths are assumed
 *          to be millimetres.
 */
export function analyzeMesh(triangles, { format = 'unknown' } = {}) {
  const triangleCount = triangles.length / 9;
  if (!Number.isFinite(triangleCount) || triangleCount === 0) {
    throw new Error('Mesh has no triangles');
  }

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  let surfaceArea = 0;
  let signedVolume = 0;

  const vertexIds = new Map();
  const edgeCounts = new Map();
  let vertexCount = 0;

  const idOf = (x, y, z) => {
    const key = `${Math.round(x * QUANT)},${Math.round(y * QUANT)},${Math.round(z * QUANT)}`;
    let id = vertexIds.get(key);
    if (id === undefined) {
      id = vertexCount++;
      vertexIds.set(key, id);
    }
    return id;
  };

  const addEdge = (a, b) => {
    if (a === b) return;
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    edgeCounts.set(key, (edgeCounts.get(key) || 0) + 1);
  };

  for (let t = 0; t < triangleCount; t++) {
    const o = t * 9;
    const ax = triangles[o];
    const ay = triangles[o + 1];
    const az = triangles[o + 2];
    const bx = triangles[o + 3];
    const by = triangles[o + 4];
    const bz = triangles[o + 5];
    const cx = triangles[o + 6];
    const cy = triangles[o + 7];
    const cz = triangles[o + 8];

    if (ax < minX) minX = ax;
    if (ay < minY) minY = ay;
    if (az < minZ) minZ = az;
    if (bx < minX) minX = bx;
    if (by < minY) minY = by;
    if (bz < minZ) minZ = bz;
    if (cx < minX) minX = cx;
    if (cy < minY) minY = cy;
    if (cz < minZ) minZ = cz;

    if (ax > maxX) maxX = ax;
    if (ay > maxY) maxY = ay;
    if (az > maxZ) maxZ = az;
    if (bx > maxX) maxX = bx;
    if (by > maxY) maxY = by;
    if (bz > maxZ) maxZ = bz;
    if (cx > maxX) maxX = cx;
    if (cy > maxY) maxY = cy;
    if (cz > maxZ) maxZ = cz;

    // Surface area = 0.5 * |(b - a) x (c - a)|
    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    surfaceArea += 0.5 * Math.hypot(nx, ny, nz);

    // Signed volume via the divergence theorem: dot(a, cross(b, c)) / 6
    signedVolume +=
      (ax * (by * cz - bz * cy) +
        ay * (bz * cx - bx * cz) +
        az * (bx * cy - by * cx)) /
      6;

    const ia = idOf(ax, ay, az);
    const ib = idOf(bx, by, bz);
    const ic = idOf(cx, cy, cz);
    addEdge(ia, ib);
    addEdge(ib, ic);
    addEdge(ic, ia);
  }

  let boundaryEdges = 0;
  let nonManifoldEdges = 0;
  for (const count of edgeCounts.values()) {
    if (count === 1) boundaryEdges++;
    else if (count > 2) nonManifoldEdges++;
  }

  const watertight = boundaryEdges === 0 && nonManifoldEdges === 0;
  const volume = Math.abs(signedVolume);

  return {
    format,
    triangles: triangleCount,
    vertices: vertexCount,
    edges: edgeCounts.size,
    boundingBox: {
      min: { x: minX, y: minY, z: minZ },
      max: { x: maxX, y: maxY, z: maxZ },
    },
    sizeMm: { x: maxX - minX, y: maxY - minY, z: maxZ - minZ },
    surfaceAreaMm2: surfaceArea,
    surfaceAreaCm2: surfaceArea / 100,
    volumeMm3: volume,
    volumeCm3: volume / 1000,
    signedVolumeMm3: signedVolume,
    watertight,
    boundaryEdges,
    nonManifoldEdges,
    unitsAssumed: 'mm',
  };
}

/**
 * Rough 3D-print material estimate.
 * Solid volume x infill x density. Walls, top/bottom shells and supports are
 * not modelled, so real prints usually weigh a little more.
 */
export function estimatePrint(analysis, { infill = 0.2, density = 1.24, pricePerKg = null } = {}) {
  const grams = analysis.volumeCm3 * infill * density;
  return {
    infill,
    densityGPerCm3: density,
    grams,
    pricePerKg,
    cost: pricePerKg === null ? null : (grams / 1000) * pricePerKg,
    note: 'solid volume x infill x density; walls, top/bottom shells and supports are not included',
  };
}
