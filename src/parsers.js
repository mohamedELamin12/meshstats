import fs from 'node:fs/promises';
import path from 'node:path';

export class MeshParseError extends Error {}

const NUMBER = '[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][-+]?\\d+)?';
const VERTEX_RE = new RegExp(`\\bvertex\\s+(${NUMBER})\\s+(${NUMBER})\\s+(${NUMBER})`, 'g');

/**
 * Parse an STL buffer (binary or ASCII).
 * Returns { format, triangles } where triangles is a Float64Array with
 * 9 numbers per triangle: ax, ay, az, bx, by, bz, cx, cy, cz.
 */
export function parseStl(buffer) {
  if (buffer.length < 15) {
    throw new MeshParseError('File is too small to be an STL');
  }

  const count = buffer.length >= 84 ? buffer.readUInt32LE(80) : 0;
  const binarySize = 84 + count * 50;
  const startsSolid = buffer.subarray(0, 5).toString('ascii').toLowerCase() === 'solid';

  let binary;
  if (count > 0 && binarySize === buffer.length) {
    binary = true;
  } else if (startsSolid) {
    binary = false;
  } else {
    binary = count > 0 && binarySize <= buffer.length;
  }

  if (binary) return parseBinaryStl(buffer, count);

  try {
    return parseAsciiStl(buffer.toString('utf8'));
  } catch (err) {
    // Binary STL whose header happens to start with "solid" and has trailing bytes.
    if (count > 0 && binarySize <= buffer.length) return parseBinaryStl(buffer, count);
    throw err;
  }
}

function parseBinaryStl(buffer, count) {
  if (count === 0) {
    throw new MeshParseError('Binary STL contains no triangles');
  }
  const triangles = new Float64Array(count * 9);
  let offset = 84;
  for (let i = 0; i < count; i++) {
    offset += 12; // facet normal, recomputed from vertices during analysis
    for (let j = 0; j < 9; j++) {
      triangles[i * 9 + j] = buffer.readFloatLE(offset);
      offset += 4;
    }
    offset += 2; // attribute byte count
  }
  return { format: 'stl-binary', triangles };
}

export function parseAsciiStl(text) {
  const values = [];
  let match;
  VERTEX_RE.lastIndex = 0;
  while ((match = VERTEX_RE.exec(text)) !== null) {
    values.push(Number(match[1]), Number(match[2]), Number(match[3]));
  }
  if (values.length === 0) {
    throw new MeshParseError('No triangles found in ASCII STL');
  }
  if (values.length % 9 !== 0) {
    throw new MeshParseError('ASCII STL has an incomplete triangle');
  }
  for (const value of values) {
    if (!Number.isFinite(value)) {
      throw new MeshParseError('ASCII STL contains a non-finite coordinate');
    }
  }
  return { format: 'stl-ascii', triangles: Float64Array.from(values) };
}

/**
 * Parse a Wavefront OBJ text. Only vertices ("v") and faces ("f") are used;
 * normals, texture coordinates, groups and materials are ignored.
 * Polygon faces are triangulated with a fan.
 */
export function parseObj(text) {
  const vertices = [];
  const triangles = [];
  const lines = text.split(/\r?\n/);

  for (let lineNo = 0; lineNo < lines.length; lineNo++) {
    const line = lines[lineNo].trim();
    if (!line || line.startsWith('#')) continue;

    const parts = line.split(/\s+/);
    if (parts[0] === 'v') {
      const x = Number(parts[1]);
      const y = Number(parts[2]);
      const z = Number(parts[3]);
      if (![x, y, z].every(Number.isFinite)) {
        throw new MeshParseError(`Invalid vertex on line ${lineNo + 1}`);
      }
      vertices.push(x, y, z);
    } else if (parts[0] === 'f') {
      const indices = [];
      for (let i = 1; i < parts.length; i++) {
        const raw = Number(parts[i].split('/')[0]);
        if (!Number.isInteger(raw) || raw === 0) {
          throw new MeshParseError(`Invalid face index on line ${lineNo + 1}`);
        }
        const vertexTotal = vertices.length / 3;
        const index = raw < 0 ? vertexTotal + raw : raw - 1;
        if (index < 0 || index >= vertexTotal) {
          throw new MeshParseError(`Face index out of range on line ${lineNo + 1}`);
        }
        indices.push(index);
      }
      if (indices.length < 3) {
        throw new MeshParseError(`Face with fewer than 3 vertices on line ${lineNo + 1}`);
      }
      for (let i = 1; i < indices.length - 1; i++) {
        for (const index of [indices[0], indices[i], indices[i + 1]]) {
          triangles.push(vertices[index * 3], vertices[index * 3 + 1], vertices[index * 3 + 2]);
        }
      }
    }
  }

  if (triangles.length === 0) {
    throw new MeshParseError('OBJ file contains no faces');
  }
  return { format: 'obj', triangles: Float64Array.from(triangles) };
}

/**
 * Read and parse a .stl or .obj file based on its extension.
 */
export async function readMeshFile(filePath) {
  const buffer = await fs.readFile(filePath);
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.stl') return parseStl(buffer);
  if (ext === '.obj') return parseObj(buffer.toString('utf8'));
  throw new MeshParseError(`Unsupported file type "${ext || '(none)'}" (expected .stl or .obj)`);
}
