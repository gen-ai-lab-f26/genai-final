/**
 * Measure-detection report: rasterises every fixture page at 150 dpi (pdftoppm),
 * runs the image-analysis detector, and prints detected vs hand-counted boxes
 * and systems per page. `npx tsx scripts/detect-report.ts [--json]`
 */
import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, readdirSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { PNG } from 'pngjs';
import { detectPage, type DetectedPage } from '../src/lib/detect/staff';

const DIR = path.join(__dirname, '..', 'fixtures', 'scores');
export const expected = JSON.parse(readFileSync(path.join(DIR, 'expected.json'), 'utf8'));

export function rasterize(pdf: string, dpi = 150) {
  const out = mkdtempSync(path.join(tmpdir(), 'stand-'));
  execFileSync('pdftoppm', ['-r', String(dpi), '-gray', '-png', pdf, path.join(out, 'p')]);
  return readdirSync(out).filter((f) => f.endsWith('.png')).sort().map((f) => {
    const png = PNG.sync.read(readFileSync(path.join(out, f)));
    const g = new Uint8Array(png.width * png.height);
    for (let i = 0; i < g.length; i++) g[i] = png.data[i * 4];
    return { data: g, width: png.width, height: png.height };
  });
}

export function runAll() {
  const rows: { fixture: string; page: number; boxes: number; expBoxes: number; systems: number; expSystems: number; flagged: number; perSystem: number[]; expPerSystem: number[]; systemsCorrect: number; detected: DetectedPage }[] = [];
  for (const key of Object.keys(expected).filter((k) => !k.startsWith('_'))) {
    const pages = rasterize(path.join(DIR, key + '.pdf'));
    pages.forEach((g, i) => {
      const d = detectPage(g);
      const exp = expected[key].pages[i];
      rows.push({ fixture: key, page: i + 1, boxes: d.systems.reduce((n, s) => n + s.measures.length, 0), expBoxes: exp.boxes,
        systems: d.systems.length, expSystems: exp.systems, flagged: d.systems.filter((s) => s.flags.length).length,
        perSystem: d.systems.map((s) => s.measures.length), expPerSystem: exp.boxesPerSystem,
        systemsCorrect: exp.boxesPerSystem.filter((n: number, j: number) => d.systems[j]?.measures.length === n).length, detected: d });
    });
  }
  return rows;
}

if (require.main === module) {
  const rows = runAll();
  console.log('fixture                              page  boxes(det/exp)  systems(det/exp)  flagged  per-system');
  let det = 0, exp = 0, exact = 0;
  for (const r of rows) {
    det += Math.min(r.boxes, r.expBoxes); exp += r.expBoxes; if (r.boxes === r.expBoxes) exact++;
    console.log(`${r.fixture.padEnd(37)}${String(r.page).padStart(4)}  ${String(r.boxes).padStart(5)}/${String(r.expBoxes).padEnd(8)}${String(r.systems).padStart(5)}/${String(r.expSystems).padEnd(12)}${String(r.flagged).padStart(4)}     ${r.perSystem.join(',')}  (exp ${r.expPerSystem.join(',')})`);
    for (const s of r.detected.systems) if (s.flags.length) console.log(`      flags: ${s.flags.join('; ')}`);
  }
  const sc = rows.reduce((n, r) => n + r.systemsCorrect, 0), st = rows.reduce((n, r) => n + r.expSystems, 0);
  console.log(`\npages with exact box count: ${exact}/${rows.length}; systems with exact box count: ${sc}/${st}`);
}
