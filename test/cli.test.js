import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cubeObj, cubeTriangles, makeAsciiStl, makeBinaryStl } from './support/fixtures.js';

const execFileAsync = promisify(execFile);
const BIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'meshstats.js');

async function runCli(args, cwd) {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [BIN, ...args], { cwd });
    return { code: 0, stdout, stderr };
  } catch (err) {
    return { code: err.code ?? 1, stdout: err.stdout ?? '', stderr: err.stderr ?? '' };
  }
}

async function makeFixtures(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'meshstats-cli-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));

  const cube20 = cubeTriangles(20);
  await fs.writeFile(path.join(dir, 'cube.stl'), makeBinaryStl(cube20));
  await fs.writeFile(path.join(dir, 'cube-ascii.stl'), makeAsciiStl(cube20));
  await fs.writeFile(path.join(dir, 'cube-solid-header.stl'), makeBinaryStl(cube20, 'solid binary header'));
  await fs.writeFile(path.join(dir, 'cube.obj'), cubeObj());
  await fs.writeFile(path.join(dir, 'broken.stl'), 'definitely not a mesh');
  await fs.writeFile(path.join(dir, 'notes.txt'), 'hello');

  return dir;
}

test('--json reports geometry and print estimate', async (t) => {
  const dir = await makeFixtures(t);
  const { code, stdout, stderr } = await runCli(['--json', '--price', '25', 'cube.stl'], dir);
  assert.equal(code, 0, stderr);

  const report = JSON.parse(stdout);
  assert.equal(report.files.length, 1);
  const [file] = report.files;
  assert.equal(file.file, 'cube.stl');
  assert.equal(file.format, 'stl-binary');
  assert.equal(file.triangles, 12);
  assert.equal(file.vertices, 8);
  assert.equal(file.watertight, true);
  assert.deepEqual(file.sizeMm, { x: 20, y: 20, z: 20 });
  assert.ok(Math.abs(file.volumeCm3 - 8) < 1e-6);
  assert.ok(Math.abs(file.surfaceAreaCm2 - 24) < 1e-5);
  assert.ok(Math.abs(file.print.grams - 1.984) < 1e-9);
  assert.ok(Math.abs(file.print.cost - 0.0496) < 1e-12);
  assert.equal(file.unitsAssumed, 'mm');
});

test('text output is readable and includes all key fields', async (t) => {
  const dir = await makeFixtures(t);
  const { code, stdout } = await runCli(['--price', '25', 'cube.stl'], dir);
  assert.equal(code, 0);
  assert.match(stdout, /^cube\.stl$/m);
  assert.match(stdout, /Format:\s+stl-binary/);
  assert.match(stdout, /Triangles:\s+12/);
  assert.match(stdout, /Bounding box:\s+20 x 20 x 20 mm/);
  assert.match(stdout, /Surface area:\s+24 cm2/);
  assert.match(stdout, /Volume:\s+8 cm3/);
  assert.match(stdout, /Watertight:\s+yes/);
  assert.match(stdout, /Print estimate:\s+1\.98 g at 20% infill/);
  assert.match(stdout, /Estimated cost:\s+0\.05 at 25\/kg/);
});

test('reads ASCII STL, binary STL with a "solid" header, and OBJ', async (t) => {
  const dir = await makeFixtures(t);
  const { code, stdout } = await runCli(
    ['--json', 'cube-ascii.stl', 'cube-solid-header.stl', 'cube.obj'],
    dir,
  );
  assert.equal(code, 0);
  const report = JSON.parse(stdout);
  assert.equal(report.files.length, 3);
  assert.deepEqual(
    report.files.map((f) => f.format),
    ['stl-ascii', 'stl-binary', 'obj'],
  );
  for (const file of report.files) {
    assert.equal(file.triangles, 12);
    assert.equal(file.watertight, true);
    // The STL fixtures are 20 mm cubes; the OBJ fixture is a 1 mm cube.
    const expectedCm3 = file.format === 'obj' ? 0.001 : 8;
    assert.ok(Math.abs(file.volumeCm3 - expectedCm3) < 1e-5);
  }
});

test('--infill and --density change the print estimate', async (t) => {
  const dir = await makeFixtures(t);
  const { code, stdout } = await runCli(
    ['--json', '--infill', '0.5', '--density', '2', 'cube.stl'],
    dir,
  );
  assert.equal(code, 0);
  const [file] = JSON.parse(stdout).files;
  assert.equal(file.print.infill, 0.5);
  assert.equal(file.print.densityGPerCm3, 2);
  assert.ok(Math.abs(file.print.grams - 8) < 1e-9); // 8 cm3 * 0.5 * 2
  assert.equal(file.print.cost, null);
});

test('a bad file does not stop other files, and exits with code 2', async (t) => {
  const dir = await makeFixtures(t);
  const { code, stdout, stderr } = await runCli(['--json', 'cube.stl', 'broken.stl'], dir);
  assert.equal(code, 2);
  assert.match(stderr, /broken\.stl/);
  const report = JSON.parse(stdout);
  assert.equal(report.files.length, 1);
  assert.equal(report.files[0].file, 'cube.stl');
});

test('missing and unsupported files exit with code 2', async (t) => {
  const dir = await makeFixtures(t);

  const missing = await runCli(['nope.stl'], dir);
  assert.equal(missing.code, 2);
  assert.match(missing.stderr, /nope\.stl/);

  const unsupported = await runCli(['notes.txt'], dir);
  assert.equal(unsupported.code, 2);
  assert.match(unsupported.stderr, /Unsupported file type/);
});

test('invalid arguments exit with code 2', async (t) => {
  const dir = await makeFixtures(t);

  const noFiles = await runCli([], dir);
  assert.equal(noFiles.code, 2);
  assert.match(noFiles.stderr, /No input files/);

  const badInfill = await runCli(['--infill', '2', 'cube.stl'], dir);
  assert.equal(badInfill.code, 2);
  assert.match(badInfill.stderr, /Invalid --infill/);

  const badDensity = await runCli(['--density', '0', 'cube.stl'], dir);
  assert.equal(badDensity.code, 2);
  assert.match(badDensity.stderr, /Invalid --density/);

  const badPrice = await runCli(['--price', '-1', 'cube.stl'], dir);
  assert.equal(badPrice.code, 2);
  assert.match(badPrice.stderr, /Invalid --price/);

  const unknown = await runCli(['--wat', 'cube.stl'], dir);
  assert.equal(unknown.code, 2);
  assert.match(unknown.stderr, /Unknown option/);
});

test('--help and --version exit cleanly', async () => {
  const help = await runCli(['--help'], process.cwd());
  assert.equal(help.code, 0);
  assert.match(help.stdout, /Usage:/);
  assert.match(help.stdout, /--infill/);

  const version = await runCli(['--version'], process.cwd());
  assert.equal(version.code, 0);
  assert.match(version.stdout, /^\d+\.\d+\.\d+\s*$/);
});
