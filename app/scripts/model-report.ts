/**
 * Trained-detector report: runs models/measures.onnx on every fixture page (150 dpi) and
 * prints detected vs hand-counted boxes per system, like detect-report.
 * `npx tsx scripts/model-report.ts [extra.pdf ...]` (extra PDFs print counts only)
 */
import path from 'path';
import { combine } from '../src/lib/detect/model';
import { detectPage, type Gray } from '../src/lib/detect/staff';
import { detectMeasures } from '../src/lib/server/measureModel';
import { expected, rasterize } from './detect-report';

const DIR = path.join(__dirname, '..', 'fixtures', 'scores');

export function grayToRgb(g: Gray) {
  const rgb = new Uint8Array(g.width * g.height * 3);
  for (let i = 0; i < g.data.length; i++) rgb[i * 3] = rgb[i * 3 + 1] = rgb[i * 3 + 2] = g.data[i];
  return rgb;
}

export async function runModel(pdf: string) {
  const out = [];
  for (const g of rasterize(pdf)) {
    const t = Date.now();
    const boxes = await detectMeasures(grayToRgb(g), g.width, g.height);
    const c = combine(detectPage(g), boxes);
    out.push({ det: c.page, used: c.used, ms: Date.now() - t });
  }
  return out;
}

async function main() {
  let exact = 0, total = 0, sysOk = 0, sysTotal = 0;
  for (const key of Object.keys(expected).filter((k) => !k.startsWith('_'))) {
    const pages = await runModel(path.join(DIR, key + '.pdf'));
    pages.forEach(({ det, used, ms }, i) => {
      const exp = expected[key].pages[i];
      const per = det.systems.map((s) => s.measures.length);
      const n = per.reduce((a, b) => a + b, 0);
      total++; if (n === exp.boxes) exact++;
      sysTotal += exp.boxesPerSystem.length;
      sysOk += exp.boxesPerSystem.filter((k: number, j: number) => per[j] === k).length;
      console.log(`${key.padEnd(37)} p${i + 1}  ${String(n).padStart(3)}/${String(exp.boxes).padEnd(4)} ${per.join(',')}  (exp ${exp.boxesPerSystem.join(',')})  ${used} ${ms}ms`);
    });
  }
  console.log(`\npages with exact box count: ${exact}/${total}; systems with exact box count: ${sysOk}/${sysTotal}`);
  for (const pdf of process.argv.slice(2)) {
    const pages = await runModel(pdf);
    pages.forEach(({ det, used, ms }, i) => console.log(`${path.basename(pdf)} p${i + 1}: ${det.systems.map((s) => s.measures.length).join(',')}  ${used} ${ms}ms`));
  }
}

if (require.main === module) main();
