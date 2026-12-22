import fsp from 'node:fs/promises';
import path from 'node:path';
import { analyzeMesh, estimatePrint } from './analyze.js';
import { MeshParseError, readMeshFile } from './parsers.js';

const pkg = JSON.parse(await fsp.readFile(new URL('../package.json', import.meta.url), 'utf8'));

export const VERSION = pkg.version;

export const USAGE = `meshstats ${VERSION} - inspect STL and OBJ meshes

Usage:
  meshstats <file.stl|file.obj> [more files...] [options]

Options:
  --json              Print machine-readable JSON
  --infill <0..1>     Infill fraction for the print estimate. Default: 0.2
  --density <g/cm3>   Material density for the print estimate. Default: 1.24 (PLA)
  --price <per kg>    Optional material price per kilogram, used for a cost estimate
  -h, --help          Show this help
  --version           Show version

Units:
  STL and OBJ files do not store units. meshstats assumes millimetres, which is
  what slicers expect. Reports show mm, cm2 and cm3.

Exit codes:
  0  success
  2  invalid arguments or a file could not be read/parsed

Examples:
  meshstats model.stl
  meshstats --json parts/*.stl > report.json
  meshstats --infill 0.15 --density 1.24 --price 22 bracket.stl
`;

const BOOL_FLAGS = {
  '--json': 'json',
  '--help': 'help',
  '-h': 'help',
  '--version': 'version',
};

const VALUE_FLAGS = {
  '--infill': 'infill',
  '--density': 'density',
  '--price': 'price',
};

export function parseArgs(argv) {
  const options = {
    json: false,
    help: false,
    version: false,
    infill: '0.2',
    density: '1.24',
    price: null,
  };
  const files = [];

  for (let i = 0; i < argv.length; i++) {
    let arg = argv[i];

    if (arg === '--') {
      files.push(...argv.slice(i + 1));
      break;
    }

    let inlineValue = null;
    if (arg.startsWith('--') && arg.includes('=')) {
      const eq = arg.indexOf('=');
      inlineValue = arg.slice(eq + 1);
      arg = arg.slice(0, eq);
    }

    if (Object.hasOwn(BOOL_FLAGS, arg)) {
      if (inlineValue !== null) throw new Error(`${arg} does not take a value`);
      options[BOOL_FLAGS[arg]] = true;
      continue;
    }

    if (Object.hasOwn(VALUE_FLAGS, arg)) {
      let value = inlineValue;
      if (value === null) {
        value = argv[++i];
        if (value === undefined) throw new Error(`Missing value for ${arg}`);
      }
      options[VALUE_FLAGS[arg]] = value;
      continue;
    }

    if (arg.startsWith('-') && arg !== '-') throw new Error(`Unknown option: ${arg}`);
    files.push(arg);
  }

  return { files, options };
}

function formatNumber(value, digits = 2) {
  if (!Number.isFinite(value)) return String(value);
  return Number(value.toFixed(digits)).toString();
}

function formatArea(mm2) {
  return `${formatNumber(mm2 / 100, 2)} cm2`;
}

function formatVolume(mm3) {
  return `${formatNumber(mm3 / 1000, 3)} cm3`;
}

function renderText(file, analysis, print) {
  const lines = [];
  lines.push(file);
  lines.push(`  Format:         ${analysis.format}`);
  lines.push(`  Triangles:      ${analysis.triangles}`);
  lines.push(`  Vertices:       ${analysis.vertices}`);
  lines.push(`  Edges:          ${analysis.edges}`);
  lines.push(
    `  Bounding box:   ${formatNumber(analysis.sizeMm.x)} x ${formatNumber(analysis.sizeMm.y)} x ` +
      `${formatNumber(analysis.sizeMm.z)} mm`,
  );
  lines.push(`  Surface area:   ${formatArea(analysis.surfaceAreaMm2)}`);
  lines.push(`  Volume:         ${formatVolume(analysis.volumeMm3)}`);

  if (analysis.watertight) {
    lines.push('  Watertight:     yes');
  } else {
    lines.push(
      `  Watertight:     no (${analysis.boundaryEdges} open edge(s), ` +
        `${analysis.nonManifoldEdges} non-manifold edge(s))`,
    );
  }

  lines.push(
    `  Print estimate: ${formatNumber(print.grams, 2)} g at ${formatNumber(print.infill * 100, 0)}% infill ` +
      `(${formatNumber(print.densityGPerCm3)} g/cm3; walls not included)`,
  );
  if (print.cost !== null) {
    lines.push(`  Estimated cost: ${formatNumber(print.cost, 2)} at ${formatNumber(print.pricePerKg, 2)}/kg`);
  }
  return `${lines.join('\n')}\n`;
}

export async function run(argv, io = {}) {
  const stdout = io.stdout ?? process.stdout;
  const stderr = io.stderr ?? process.stderr;

  let parsed;
  let infill;
  let density;
  let price;

  try {
    parsed = parseArgs(argv);
    const { options } = parsed;

    if (options.help) {
      stdout.write(USAGE);
      return 0;
    }
    if (options.version) {
      stdout.write(`${VERSION}\n`);
      return 0;
    }
    if (parsed.files.length === 0) {
      throw new Error('No input files. Try: meshstats --help');
    }

    infill = Number(options.infill);
    if (!Number.isFinite(infill) || infill < 0 || infill > 1) {
      throw new Error(`Invalid --infill value "${options.infill}" (expected a number between 0 and 1)`);
    }
    density = Number(options.density);
    if (!Number.isFinite(density) || density <= 0) {
      throw new Error(`Invalid --density value "${options.density}" (expected g/cm3 greater than 0)`);
    }
    price = options.price === null ? null : Number(options.price);
    if (price !== null && (!Number.isFinite(price) || price < 0)) {
      throw new Error(`Invalid --price value "${options.price}" (expected a number >= 0)`);
    }
  } catch (err) {
    stderr.write(`meshstats: ${err.message}\n`);
    return 2;
  }

  const results = [];
  let failures = 0;

  for (const file of parsed.files) {
    try {
      const { format, triangles } = await readMeshFile(file);
      const analysis = analyzeMesh(triangles, { format });
      const print = estimatePrint(analysis, { infill, density, pricePerKg: price });
      results.push({ file, analysis, print });
    } catch (err) {
      failures++;
      const message = err instanceof MeshParseError ? err.message : err.code || err.message;
      stderr.write(`meshstats: ${file}: ${message}\n`);
    }
  }

  if (parsed.options.json) {
    const payload = {
      files: results.map(({ file, analysis, print }) => ({
        file,
        ...analysis,
        print,
      })),
    };
    stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  } else {
    for (const { file, analysis, print } of results) {
      stdout.write(renderText(file, analysis, print));
    }
  }

  return failures > 0 ? 2 : 0;
}
