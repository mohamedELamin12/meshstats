import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeMesh, estimatePrint } from '../src/analyze.js';
import { cubeTriangles, unitTetrahedron } from './support/fixtures.js';

function close(actual, expected, tolerance = 1e-6) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${actual} to be within ${tolerance} of ${expected}`,
  );
}

test('analyzes a closed cube', () => {
  const result = analyzeMesh(cubeTriangles(20), { format: 'stl-binary' });

  assert.equal(result.format, 'stl-binary');
  assert.equal(result.triangles, 12);
  assert.equal(result.vertices, 8);
  assert.equal(result.edges, 18);
  close(result.volumeMm3, 8000, 1e-3);
  close(result.volumeCm3, 8, 1e-6);
  close(result.surfaceAreaMm2, 2400, 1e-3);
  close(result.surfaceAreaCm2, 24, 1e-5);
  assert.deepEqual(result.sizeMm, { x: 20, y: 20, z: 20 });
  assert.equal(result.watertight, true);
  assert.equal(result.boundaryEdges, 0);
  assert.equal(result.nonManifoldEdges, 0);
  assert.ok(result.signedVolumeMm3 > 0);
  assert.equal(result.unitsAssumed, 'mm');
});

test('detects a cube with a missing face as not watertight', () => {
  const open = analyzeMesh(cubeTriangles(10, { skipFace: 'top' }));
  assert.equal(open.triangles, 10);
  assert.equal(open.watertight, false);
  assert.equal(open.boundaryEdges, 4);
  assert.equal(open.nonManifoldEdges, 0);
});

test('detects non-manifold edges', () => {
  // Cube plus an extra triangle sharing one bottom edge with two faces.
  const cube = cubeTriangles(1);
  const fin = Float64Array.from([-0.5, -0.5, -0.5, 0.5, -0.5, -0.5, 0, 0, 1]);
  const triangles = new Float64Array(cube.length + fin.length);
  triangles.set(cube, 0);
  triangles.set(fin, cube.length);

  const result = analyzeMesh(triangles);
  assert.equal(result.watertight, false);
  assert.ok(result.nonManifoldEdges >= 1);
});

test('analyzes a tetrahedron with known volume and area', () => {
  const result = analyzeMesh(unitTetrahedron());
  assert.equal(result.triangles, 4);
  assert.equal(result.vertices, 4);
  assert.equal(result.edges, 6);
  close(result.volumeMm3, 1 / 6, 1e-9);
  close(result.surfaceAreaMm2, 1.5 + Math.sqrt(3) / 2, 1e-9);
  assert.equal(result.watertight, true);
});

test('volume uses the absolute value and reports the winding sign', () => {
  const cube = cubeTriangles(2);
  const flipped = new Float64Array(cube.length);
  for (let t = 0; t < cube.length / 9; t++) {
    const o = t * 9;
    // swap vertices b and c to reverse winding
    flipped[o] = cube[o];
    flipped[o + 1] = cube[o + 1];
    flipped[o + 2] = cube[o + 2];
    flipped[o + 3] = cube[o + 6];
    flipped[o + 4] = cube[o + 7];
    flipped[o + 5] = cube[o + 8];
    flipped[o + 6] = cube[o + 3];
    flipped[o + 7] = cube[o + 4];
    flipped[o + 8] = cube[o + 5];
  }

  const result = analyzeMesh(flipped);
  close(result.volumeMm3, 8, 1e-6);
  assert.ok(result.signedVolumeMm3 < 0);
  assert.equal(result.watertight, true);
});

test('empty triangle soup is rejected', () => {
  assert.throws(() => analyzeMesh(new Float64Array(0)), /no triangles/);
});

test('estimatePrint uses volume, infill, density and optional price', () => {
  const analysis = analyzeMesh(cubeTriangles(20)); // 8 cm3
  const estimate = estimatePrint(analysis, { infill: 0.2, density: 1.24, pricePerKg: 25 });

  close(estimate.grams, 8 * 0.2 * 1.24, 1e-9); // 1.984 g
  close(estimate.cost, (1.984 / 1000) * 25, 1e-12);
  assert.equal(estimate.infill, 0.2);
  assert.equal(estimate.densityGPerCm3, 1.24);
  assert.equal(estimate.pricePerKg, 25);
  assert.match(estimate.note, /walls/);
});

test('estimatePrint omits cost when no price is given', () => {
  const analysis = analyzeMesh(cubeTriangles(20));
  const estimate = estimatePrint(analysis, { infill: 1, density: 2 });
  close(estimate.grams, 16, 1e-9);
  assert.equal(estimate.cost, null);
  assert.equal(estimate.pricePerKg, null);
});
