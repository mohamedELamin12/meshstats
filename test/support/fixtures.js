/**
 * Build a unit cube with side length `size`, centred on the origin, with
 * outward-facing (CCW) triangles.
 */
export function cubeTriangles(size = 1, { skipFace = null } = {}) {
  const h = size / 2;
  const v = [
    [-h, -h, -h], // 0
    [h, -h, -h], // 1
    [h, h, -h], // 2
    [-h, h, -h], // 3
    [-h, -h, h], // 4
    [h, -h, h], // 5
    [h, h, h], // 6
    [-h, h, h], // 7
  ];

  const faces = {
    bottom: [[0, 2, 1], [0, 3, 2]],
    top: [[4, 5, 6], [4, 6, 7]],
    front: [[0, 1, 5], [0, 5, 4]],
    back: [[3, 7, 6], [3, 6, 2]],
    left: [[0, 4, 7], [0, 7, 3]],
    right: [[1, 2, 6], [1, 6, 5]],
  };

  const tris = [];
  for (const [name, faceTris] of Object.entries(faces)) {
    if (name === skipFace) continue;
    for (const tri of faceTris) {
      for (const index of tri) tris.push(...v[index]);
    }
  }
  return Float64Array.from(tris);
}

/**
 * Right tetrahedron with vertices (0,0,0), (1,0,0), (0,1,0), (0,0,1).
 */
export function unitTetrahedron() {
  const tris = [
    // base (z = 0)
    [0, 0, 0], [0, 1, 0], [1, 0, 0],
    // y = 0
    [0, 0, 0], [1, 0, 0], [0, 0, 1],
    // x = 0
    [0, 0, 0], [0, 0, 1], [0, 1, 0],
    // slanted
    [1, 0, 0], [0, 1, 0], [0, 0, 1],
  ];
  return Float64Array.from(tris.flat());
}

export function makeBinaryStl(triangles, header = 'meshstats test mesh') {
  const triCount = triangles.length / 9;
  const buffer = Buffer.alloc(84 + triCount * 50);
  buffer.write(header.slice(0, 80), 0, 'ascii');
  buffer.writeUInt32LE(triCount, 80);
  let offset = 84;
  for (let t = 0; t < triCount; t++) {
    offset += 12; // zero normal
    for (let j = 0; j < 9; j++) {
      buffer.writeFloatLE(triangles[t * 9 + j], offset);
      offset += 4;
    }
    offset += 2; // zero attribute
  }
  return buffer;
}

export function makeAsciiStl(triangles) {
  const lines = ['solid test'];
  const triCount = triangles.length / 9;
  for (let t = 0; t < triCount; t++) {
    lines.push('  facet normal 0 0 0');
    lines.push('    outer loop');
    for (let i = 0; i < 3; i++) {
      const o = t * 9 + i * 3;
      lines.push(`      vertex ${triangles[o]} ${triangles[o + 1]} ${triangles[o + 2]}`);
    }
    lines.push('    endloop');
    lines.push('  endfacet');
  }
  lines.push('endsolid test');
  return `${lines.join('\n')}\n`;
}

/**
 * Cube as an OBJ with quad faces, mixed face syntax and optional negative indices.
 */
export function cubeObj({ negativeIndices = false } = {}) {
  const h = 0.5;
  const lines = ['# cube', 'o cube'];
  const v = [
    [-h, -h, -h], [h, -h, -h], [h, h, -h], [-h, h, -h],
    [-h, -h, h], [h, -h, h], [h, h, h], [-h, h, h],
  ];
  for (const [x, y, z] of v) lines.push(`v ${x} ${y} ${z}`);
  lines.push('vt 0 0');
  lines.push('vn 0 0 1');

  const quads = [
    [0, 3, 2, 1], // bottom (reversed to point down)
    [4, 5, 6, 7], // top
    [0, 1, 5, 4], // front
    [3, 7, 6, 2], // back
    [0, 4, 7, 3], // left
    [1, 2, 6, 5], // right
  ];

  quads.forEach((quad, i) => {
    const tokens = quad.map((index) => {
      const n = negativeIndices ? index - v.length : index + 1;
      // vary the face syntax: v, v/vt, v//vn, v/vt/vn
      if (i % 4 === 0) return `${n}`;
      if (i % 4 === 1) return `${n}/1`;
      if (i % 4 === 2) return `${n}//1`;
      return `${n}/1/1`;
    });
    lines.push(`f ${tokens.join(' ')}`);
  });

  return `${lines.join('\n')}\n`;
}
