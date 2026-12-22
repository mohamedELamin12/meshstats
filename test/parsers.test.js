import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAsciiStl, parseObj, parseStl, MeshParseError } from '../src/parsers.js';
import { cubeObj, cubeTriangles, makeAsciiStl, makeBinaryStl, unitTetrahedron } from './support/fixtures.js';

test('parses binary STL', () => {
  const triangles = cubeTriangles(2);
  const { format, triangles: parsed } = parseStl(makeBinaryStl(triangles));
  assert.equal(format, 'stl-binary');
  assert.equal(parsed.length, 12 * 9);
  assert.equal(parsed.length, triangles.length);
  for (let i = 0; i < triangles.length; i++) {
    assert.ok(Math.abs(parsed[i] - triangles[i]) < 1e-5);
  }
});

test('detects binary STL even when the header starts with "solid"', () => {
  const triangles = cubeTriangles(1);
  const buffer = makeBinaryStl(triangles, 'solid tricky binary file');
  const { format, triangles: parsed } = parseStl(buffer);
  assert.equal(format, 'stl-binary');
  assert.equal(parsed.length / 9, 12);
});

test('parses ASCII STL', () => {
  const triangles = cubeTriangles(3);
  const { format, triangles: parsed } = parseAsciiStl(makeAsciiStl(triangles));
  assert.equal(format, 'stl-ascii');
  assert.equal(parsed.length, triangles.length);
  for (let i = 0; i < triangles.length; i++) {
    assert.ok(Math.abs(parsed[i] - triangles[i]) < 1e-9);
  }
});

test('parseStl picks ASCII when the buffer starts with "solid"', () => {
  const text = makeAsciiStl(unitTetrahedron());
  const { format, triangles } = parseStl(Buffer.from(text, 'utf8'));
  assert.equal(format, 'stl-ascii');
  assert.equal(triangles.length / 9, 4);
});

test('parseStl rejects garbage and truncated files', () => {
  assert.throws(() => parseStl(Buffer.from('not an stl at all, just some text')), MeshParseError);
  assert.throws(() => parseStl(Buffer.from('solid x\nfacet normal 0 0 0\nendsolid x\n')), MeshParseError);
  assert.throws(() => parseStl(Buffer.alloc(4)), /too small/);
});

test('ASCII STL with an incomplete triangle is rejected', () => {
  const text = 'solid x\nfacet normal 0 0 0\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nendloop\nendfacet\nendsolid x\n';
  assert.throws(() => parseAsciiStl(text), /incomplete triangle/);
});

test('parses OBJ quads and triangulates them with a fan', () => {
  const { format, triangles } = parseObj(cubeObj());
  assert.equal(format, 'obj');
  assert.equal(triangles.length / 9, 12); // 6 quads -> 12 triangles
});

test('OBJ supports v/vt/vn face syntax and negative indices', () => {
  const text = [
    'v 0 0 0',
    'v 1 0 0',
    'v 0 1 0',
    'v 0 0 1',
    'vt 0 0',
    'vn 0 0 1',
    'f 1/1/1 2/1/1 3/1/1',
    'f -4//1 -2//1 -1//1',
  ].join('\n');
  const { triangles } = parseObj(text);
  assert.equal(triangles.length / 9, 2);
  // Second face uses vertices 0, 2, 3
  assert.deepEqual(Array.from(triangles.slice(9)), [0, 0, 0, 0, 1, 0, 0, 0, 1]);
});

test('OBJ negative indices match the cube fixture', () => {
  const { triangles } = parseObj(cubeObj({ negativeIndices: true }));
  assert.equal(triangles.length / 9, 12);
});

test('OBJ errors are descriptive', () => {
  assert.throws(() => parseObj('v 0 0 0\nv 1 0 0\nv 0 1 0\n'), /no faces/);
  assert.throws(() => parseObj('v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 9\n'), /out of range/);
  assert.throws(() => parseObj('v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 0\n'), /Invalid face index/);
  assert.throws(() => parseObj('v 0 0 nope\nf 1 2 3\n'), /Invalid vertex/);
  assert.throws(() => parseObj('v 0 0 0\nv 1 0 0\nf 1 2\n'), /fewer than 3/);
});
