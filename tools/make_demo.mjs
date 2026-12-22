#!/usr/bin/env node
/**
 * Regenerate examples/ and the terminal screenshots in docs/ from real runs.
 *
 *   node tools/make_demo.mjs
 *
 * Writes small demo meshes to examples/ (closed cube, cube with an open face,
 * non-manifold fin, ASCII tetrahedron, OBJ cube), runs the CLI on them and
 * renders the captured output as SVG terminal windows in docs/.
 */
import { spawnSync } from 'node:child_process';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cubeObj, cubeTriangles, makeAsciiStl, makeBinaryStl, unitTetrahedron } from '../test/support/fixtures.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = path.join(ROOT, 'bin', 'meshstats.js');
const EXAMPLES = path.join(ROOT, 'examples');
const DOCS = path.join(ROOT, 'docs');

// ---------------------------------------------------------------- examples ---

function scaleTriangles(triangles, factor) {
  return Float64Array.from(triangles, (v) => v * factor);
}

/** Cube with a fin triangle attached to edge 0-1, so that edge has 3 faces. */
function nonManifoldTriangles(size = 20) {
  const cube = cubeTriangles(size);
  const h = size / 2;
  const extra = [h, h, -h, -h, h, -h, 0, 0, h * 1.4];
  return Float64Array.from([...cube, ...extra]);
}

function scaleObj(text, factor) {
  return text
    .split('\n')
    .map((line) => {
      if (!line.startsWith('v ')) return line;
      const [x, y, z] = line.slice(2).split(' ').map(Number);
      return `v ${x * factor} ${y * factor} ${z * factor}`;
    })
    .join('\n');
}

async function writeExamples() {
  await fsp.mkdir(EXAMPLES, { recursive: true });
  const files = {
    'cube.stl': makeBinaryStl(cubeTriangles(20), 'meshstats example: 20 mm cube'),
    'open-box.stl': makeBinaryStl(cubeTriangles(30, { skipFace: 'top' }), 'meshstats example: open box'),
    'nonmanifold.stl': makeBinaryStl(nonManifoldTriangles(20), 'meshstats example: non-manifold fin'),
    'tetra.stl': makeAsciiStl(scaleTriangles(unitTetrahedron(), 25)),
    'cube_30mm.obj': scaleObj(cubeObj(), 30),
  };
  for (const [name, data] of Object.entries(files)) {
    await fsp.writeFile(path.join(EXAMPLES, name), data);
    console.log(`wrote examples/${name} (${Buffer.byteLength(data)} bytes)`);
  }
}

// ------------------------------------------------------------- SVG output ---

const FONT = "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace";
const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function segments(line) {
  const prompt = /^\$ (.*)$/.exec(line);
  if (prompt) {
    return [
      { text: '$ ', fill: '#7ee787', bold: true },
      { text: prompt[1], fill: '#e6edf3', bold: true },
    ];
  }
  if (/^meshstats: /.test(line)) return [{ text: line, fill: '#f85149' }];
  if (/^exit code/.test(line)) return [{ text: line, fill: '#8b949e' }];
  if (/^(examples|broken)/.test(line) && /\.(stl|obj)\s*$/.test(line)) {
    return [{ text: line, fill: '#58a6ff', bold: true }];
  }
  const field = /^(  [A-Za-z ]+?:)(\s+)(.*)$/.exec(line);
  if (field) {
    const label = { text: field[1], fill: '#8b949e' };
    const space = { text: field[2], fill: '#8b949e' };
    let value;
    if (field[1].trim() === 'Watertight:') {
      value = { text: field[3], fill: /^yes/.test(field[3]) ? '#3fb950' : '#f85149', bold: true };
    } else if (field[1].trim() === 'Print estimate:' || field[1].trim() === 'Estimated cost:') {
      value = { text: field[3], fill: '#f2cc60' };
    } else {
      value = { text: field[3], fill: '#e6edf3' };
    }
    return [label, space, value];
  }
  return [{ text: line, fill: '#e6edf3' }];
}

function colorizeJsonLine(line) {
  const parts = [];
  const re = /("(?:[^"\\]|\\.)*")(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false|null)\b/g;
  let last = 0;
  let m;
  while ((m = re.exec(line)) !== null) {
    if (m.index > last) parts.push({ text: line.slice(last, m.index), fill: '#8b949e' });
    if (m[1] && m[2]) {
      parts.push({ text: m[1], fill: '#79c0ff' });
      parts.push({ text: m[2], fill: '#8b949e' });
    } else if (m[1]) {
      parts.push({ text: m[1], fill: '#a5d6ff' });
    } else if (m[3]) {
      parts.push({ text: m[3], fill: '#f2cc60' });
    } else {
      parts.push({ text: m[0], fill: '#ff7b72' });
    }
    last = re.lastIndex;
  }
  if (last < line.length) parts.push({ text: line.slice(last), fill: '#8b949e' });
  return parts;
}

function terminalSvg(title, lines, { json = false } = {}) {
  const fontSize = 15;
  const lineHeight = 23;
  const padX = 24;
  const padTop = 56;
  const padBottom = 22;
  const charWidth = fontSize * 0.62;
  const longest = Math.max(60, ...lines.map((l) => l.length));
  const width = Math.max(860, Math.ceil(padX * 2 + longest * charWidth + 8));
  const height = padTop + lines.length * lineHeight + padBottom;

  const rows = lines
    .map((line, i) => {
      const y = padTop + fontSize + i * lineHeight;
      const parts =
        json && line.trim() && !line.startsWith('$') && !line.startsWith('...') && !line.startsWith('exit')
          ? colorizeJsonLine(line)
          : segments(line);
      const tspans = parts
        .map((p) => `<tspan fill="${p.fill}"${p.bold ? ' font-weight="700"' : ''}>${esc(p.text)}</tspan>`)
        .join('');
      return `<text x="${padX}" y="${y}" xml:space="preserve">${tspans}</text>`;
    })
    .join('\n  ');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}">
  <defs>
    <clipPath id="round"><rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="12" ry="12"/></clipPath>
    <linearGradient id="bar" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#21262d"/><stop offset="1" stop-color="#161b22"/>
    </linearGradient>
  </defs>
  <g clip-path="url(#round)">
    <rect x="0" y="0" width="${width}" height="${height}" fill="#0d1117"/>
    <rect x="0" y="0" width="${width}" height="38" fill="url(#bar)"/>
    <line x1="0" y1="38" x2="${width}" y2="38" stroke="#30363d" stroke-width="1"/>
    <circle cx="20" cy="19" r="6" fill="#ff5f57"/>
    <circle cx="40" cy="19" r="6" fill="#febc2e"/>
    <circle cx="60" cy="19" r="6" fill="#28c840"/>
    <text x="${width / 2}" y="24" text-anchor="middle" font-family="${FONT}" font-size="13" fill="#8b949e">${esc(title)}</text>
    <g font-family="${FONT}" font-size="${fontSize}">
  ${rows}
    </g>
  </g>
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="12" ry="12" fill="none" stroke="#30363d" stroke-width="1"/>
</svg>
`;
}

// ------------------------------------------------------------------ runner ---

function run(args) {
  const result = spawnSync(process.execPath, [BIN, ...args], { cwd: ROOT, encoding: 'utf8' });
  return {
    status: result.status,
    stdout: result.stdout.replace(/\r\n/g, '\n'),
    stderr: result.stderr.replace(/\r\n/g, '\n'),
  };
}

async function main() {
  await writeExamples();
  await fsp.mkdir(DOCS, { recursive: true });

  const report = run(['--price', '25', 'examples/cube.stl', 'examples/open-box.stl', 'examples/nonmanifold.stl']);
  const json = run(['--json', '--price', '25', 'examples/cube.stl']);
  const materials = run([
    '--infill', '0.15', '--density', '1.27', '--price', '22',
    'examples/cube.stl', 'examples/tetra.stl', 'examples/cube_30mm.obj',
  ]);

  const brokenPath = path.join(ROOT, 'broken.stl');
  await fsp.writeFile(brokenPath, 'this is not a mesh\n');
  let errors;
  try {
    errors = run(['broken.stl', 'examples/tetra.stl']);
  } finally {
    await fsp.rm(brokenPath, { force: true });
  }

  for (const [name, r] of Object.entries({ report, json, materials })) {
    if (r.status !== 0) throw new Error(`${name} failed (${r.status}): ${r.stderr}`);
  }
  if (errors.status !== 2) throw new Error(`expected exit code 2 for broken.stl, got ${errors.status}`);

  const jsonLines = json.stdout.trimEnd().split('\n');
  const outputs = {
    'demo-report.svg': terminalSvg('meshstats --price 25 examples/*.stl', [
      '$ meshstats --price 25 examples/cube.stl examples/open-box.stl examples/nonmanifold.stl',
      ...report.stdout.trimEnd().split('\n'),
    ]),
    'demo-materials.svg': terminalSvg('meshstats --infill 0.15 --density 1.27 --price 22', [
      '$ meshstats --infill 0.15 --density 1.27 --price 22 \\',
      '    examples/cube.stl examples/tetra.stl examples/cube_30mm.obj',
      ...materials.stdout.trimEnd().split('\n'),
    ]),
    'demo-errors.svg': terminalSvg('meshstats broken.stl examples/tetra.stl', [
      '$ meshstats broken.stl examples/tetra.stl; echo "exit code: $?"',
      ...errors.stdout.trimEnd().split('\n'),
      ...errors.stderr.trimEnd().split('\n'),
      `exit code: ${errors.status}`,
    ]),
    'demo-json.svg': terminalSvg(
      'meshstats --json --price 25 examples/cube.stl',
      [
        '$ meshstats --json --price 25 examples/cube.stl | head -n 34',
        ...jsonLines.slice(0, 34),
        ...(jsonLines.length > 34 ? ['...'] : []),
      ],
      { json: true },
    ),
  };

  for (const [name, svg] of Object.entries(outputs)) {
    await fsp.writeFile(path.join(DOCS, name), svg, 'utf8');
    console.log(`wrote docs/${name} (${svg.length} bytes)`);
  }

  console.log('\n--- report ---\n' + report.stdout);
  console.log('--- materials ---\n' + materials.stdout);
  console.log('--- errors stderr ---\n' + errors.stderr);
  console.log('json lines:', jsonLines.length, '| errors exit:', errors.status);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
