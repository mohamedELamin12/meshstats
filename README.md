# meshstats

Inspect STL and OBJ meshes from the command line: volume, surface area,
bounding box, watertightness, and a rough 3D-print material estimate.

Zero dependencies, one Node.js CLI, runs on Windows, macOS and Linux.

## Why?

- **Check a model before printing.** See dimensions, volume and whether the mesh
  is watertight (no open or non-manifold edges) in one command.
- **Quick filament estimate.** Solid volume x infill x density, with optional
  cost per kilogram. Handy for comparing models or quoting a print.
- **Script friendly.** `--json` gives you every metric in machine-readable form.
- **Handles real-world files.** Binary STL, ASCII STL (including binary files
  whose header starts with `solid`), and OBJ with quads, n-gons, negative
  indices and `v/vt/vn` face syntax.

## Install

```bash
git clone https://github.com/<your-username>/meshstats.git
cd meshstats

# run directly
node bin/meshstats.js --help

# or install the `meshstats` command globally
npm link
meshstats --help
```

## Usage

```text
meshstats <file.stl|file.obj> [more files...] [options]
```

### Examples

```bash
# Basic report
meshstats bracket.stl

# Several files, JSON output
meshstats --json parts/*.stl > report.json

# PETG at 15% infill, $22/kg
meshstats --infill 0.15 --density 1.27 --price 22 bracket.stl
```

### Sample output

```text
$ meshstats --price 25 cube.stl
cube.stl
  Format:         stl-binary
  Triangles:      12
  Vertices:       8
  Edges:          18
  Bounding box:   20 x 20 x 20 mm
  Surface area:   24 cm2
  Volume:         8 cm3
  Watertight:     yes
  Print estimate: 1.98 g at 20% infill (1.24 g/cm3; walls not included)
  Estimated cost: 0.05 at 25/kg
```

### Options

| Option | Description |
| --- | --- |
| `--json` | Print a single JSON object with a `files` array instead of text. |
| `--infill <0..1>` | Infill fraction used by the print estimate. Default: `0.2`. |
| `--density <g/cm3>` | Material density. Default: `1.24` (PLA). Common values: PLA 1.24, PETG 1.27, ABS 1.04, TPU 1.21, Nylon 1.14. |
| `--price <per kg>` | Optional material price per kilogram, adds a cost estimate. |
| `-h`, `--help` | Show help. |
| `--version` | Show version. |

### Exit codes

| Code | Meaning |
| --- | --- |
| `0` | All files were read and analyzed. |
| `2` | Invalid arguments, or at least one file could not be read or parsed. |

When several files are given, a bad file is reported on stderr and the
remaining files are still processed.

## What the numbers mean

| Metric | How it is computed |
| --- | --- |
| Triangles / vertices / edges | Vertices are matched by position (0.0001 unit precision), so shared corners are counted once. Edges are unique vertex pairs. |
| Bounding box / size | Axis-aligned min and max of all vertices. |
| Surface area | Sum of `0.5 * |(b - a) x (c - a)|` over all triangles. |
| Volume | Sum of `dot(a, cross(b, c)) / 6` over all triangles (divergence theorem), absolute value. Only meaningful for closed meshes. |
| Watertight | True when every edge is shared by exactly two triangles (no boundary edges, no non-manifold edges). |
| Print estimate | `volume_cm3 * infill * density`. Walls, top/bottom shells and supports are **not** modelled, so real prints weigh a bit more. |

### Units

STL and OBJ files do not store units. `meshstats` assumes **millimetres**, which
is what slicers expect. Lengths are reported in mm, area in cm2 and volume in
cm3.

## Limitations

- The print estimate is a lower bound: it ignores perimeters/shells, supports,
  purge towers and material waste.
- Volume and watertightness are only meaningful for closed, consistently wound
  meshes. For open meshes the volume is still computed but has no physical
  meaning.
- Vertex matching uses a fixed 0.0001-unit tolerance; meshes with tiny features
  below that scale (for example a model authored in metres) may have vertices
  merged incorrectly.
- OBJ materials, textures, normals and groups are ignored.

## Development

Requires Node.js 20 or newer. No dependencies to install.

```bash
npm test
```

The test suite builds cube, tetrahedron, open-mesh and non-manifold fixtures in
memory and checks parsing, metrics, print estimates, CLI output and exit codes.

## License

[MIT](LICENSE)
