/**
 * Turns the trained measure detector's boxes into the same DetectedPage the image analysis
 * produces. The model (MeasureDetector, Pacha & Waloschek 2019, Faster R-CNN trained on real
 * typeset and handwritten scores) returns one box per measure spanning every staff of its
 * system, so a piano measure is one box over both hands. Pure: no DOM, no runtime.
 */
import type { Box, DetectedPage, DetectedSystem } from './staff';

export interface ModelBox { x0: number; y0: number; x1: number; y1: number; score: number } // page-relative 0..1

const MIN_SCORE = 0.5;
const LOW_SCORE = 0.8;

const vOverlap = (a: { y0: number; y1: number }, b: { y0: number; y1: number }) =>
  Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)) / Math.max(1e-6, Math.min(a.y1 - a.y0, b.y1 - b.y0));
const hOverlap = (a: ModelBox, b: ModelBox) =>
  Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) / Math.max(1e-6, Math.min(a.x1 - a.x0, b.x1 - b.x0));

/**
 * `aspect` is page height / width, used to turn a staff-space estimate into page-relative
 * units. `reference` (the image analysis of the same page, if any) supplies the staff space
 * of each system, which annotation placement needs and the model doesn't give.
 */
/** Keeps confident boxes, drops near-duplicates, and groups the rest into lines (top to bottom, left to right). */
export function modelRows(raw: ModelBox[]): ModelBox[][] {
  const boxes = raw.filter((b) => b.score >= MIN_SCORE).sort((a, b) => b.score - a.score);
  // the detector sometimes proposes a second box over most of one already kept: drop it
  const kept: ModelBox[] = [];
  for (const b of boxes) if (!kept.some((k) => vOverlap(k, b) > 0.5 && hOverlap(k, b) > 0.6)) kept.push(b);
  // lines: boxes that share most of their height
  const rows: ModelBox[][] = [];
  for (const b of [...kept].sort((a, c) => (a.y0 + a.y1) - (c.y0 + c.y1))) {
    const row = rows.find((r) => r.some((k) => vOverlap(k, b) > 0.5));
    if (row) row.push(b); else rows.push([b]);
  }
  rows.sort((a, b) => Math.min(...a.map((k) => k.y0)) - Math.min(...b.map((k) => k.y0)));
  rows.forEach((r) => r.sort((a, b) => a.x0 - b.x0));
  // the clef and key signature at a line start are sometimes boxed on their own: a first box
  // far narrower than the line's other measures belongs to the measure after it
  for (const r of rows) {
    if (r.length < 3) continue;
    const ws = r.slice(1).map((b) => b.x1 - b.x0).sort((a, b) => a - b);
    if (r[0].x1 - r[0].x0 < ws[Math.floor(ws.length / 2)] * 0.25) {
      r[1] = { ...r[1], x0: r[0].x0, y0: Math.min(r[0].y0, r[1].y0), y1: Math.max(r[0].y1, r[1].y1) };
      r.shift();
    }
  }
  return rows;
}

export function fromModelBoxes(raw: ModelBox[], reference?: DetectedPage): DetectedPage {
  const rows = modelRows(raw);
  const systems: DetectedSystem[] = rows.map((row) => {
    // neighbours overlap a little at the shared barline: split the difference
    const xs = row.map((b) => [b.x0, b.x1]);
    for (let i = 0; i + 1 < xs.length; i++) {
      if (xs[i][1] > xs[i + 1][0]) { const m = (xs[i][1] + xs[i + 1][0]) / 2; xs[i][1] = m; xs[i + 1][0] = m; }
    }
    const y0 = Math.min(...row.map((b) => b.y0)), y1 = Math.max(...row.map((b) => b.y1));
    const bbox: Box = { x: xs[0][0], y: y0, w: xs[xs.length - 1][1] - xs[0][0], h: y1 - y0 };
    const ref = reference?.systems.find((s) => vOverlap({ y0, y1 }, { y0: s.bbox.y, y1: s.bbox.y + s.bbox.h }) > 0.5);
    const flags: string[] = [];
    if (row.some((b) => b.score < LOW_SCORE)) flags.push('model unsure of a measure here — check');
    return {
      bbox,
      // a box runs a little above and below the staves; ~16 spaces is typical for one staff
      // with margins, so this guess only matters when the image analysis found nothing here
      staffSpace: ref?.staffSpace ?? bbox.h / 16,
      measures: row.map((_, i) => ({ bbox: { x: xs[i][0], y: y0, w: xs[i][1] - xs[i][0], h: y1 - y0 } })),
      flags,
    };
  });
  return { systems, skewDeg: reference?.skewDeg ?? 0, flags: [] };
}

export type DetectorUsed = 'image-analysis' | 'model' | 'both';

/**
 * Chooses, line by line, between the image analysis and the trained model.
 *
 * The model is reliable on multi-staff systems (piano, chamber scores) and on scans, where
 * the image analysis often splits the hands or misses barlines. It is unreliable on
 * single-staff parts, where the image analysis matches the hand counts. So the model's
 * reading is used only when it is consistent with the staves the image analysis found:
 * every staff falls inside exactly one model line, every box in a line spans all of that
 * line's staves, and most lines hold two or more staves.
 * Within such a page, a line the image analysis already read as one joined system keeps
 * those boxes (their barline positions are exact) unless it flagged a doubt other than a
 * folded key change; every other line takes the model's boxes.
 */
export function combine(heur: DetectedPage, raw: ModelBox[]): { page: DetectedPage; used: DetectorUsed } {
  const rows = modelRows(raw);
  const model = fromModelBoxes(raw, heur);
  const keep = { page: heur, used: 'image-analysis' as DetectorUsed };
  if (!model.systems.length) return keep;
  // the image analysis clearly failed (typically a scan): nothing found, or most lines read
  // as a single measure while the model sees several. Take the model's page as it is.
  const single = heur.systems.filter((s) => s.measures.length <= 1).length;
  const modelMeasures = model.systems.reduce((n, s) => n + s.measures.length, 0);
  if ((!heur.systems.length || single * 2 > heur.systems.length) && modelMeasures >= model.systems.length * 2)
    return { page: { ...model, skewDeg: heur.skewDeg, flags: heur.flags }, used: 'model' };
  // no staves and only a few scattered boxes: a cover, a text page
  if (!heur.systems.length) return keep;
  const centre = (b: Box) => b.y + b.h / 2;
  // which model line each image-analysis system sits in
  const rowOf = heur.systems.map((s) => model.systems.filter((r) => centre(s.bbox) >= r.bbox.y && centre(s.bbox) <= r.bbox.y + r.bbox.h));
  if (rowOf.some((rs) => rs.length > 1)) return keep;
  const members = model.systems.map((r) => heur.systems.filter((_, i) => rowOf[i][0] === r));
  const stavesIn = members.map((ms) => ms.reduce((n, s) => n + (s.staves ?? 1), 0));
  // a piano or chamber page: most lines hold two or more staves (one tall box over two
  // single-staff lines of a part is the model being wrong, not a grand staff)
  const occupied = stavesIn.filter((n) => n > 0);
  if (heur.systems.length && occupied.filter((n) => n >= 2).length * 2 < occupied.length + (occupied.length ? 1 : 0)) return keep;
  // every box must reach from the top staff to the bottom staff of its line
  for (const [i, r] of model.systems.entries()) {
    const ms = members[i];
    if (!ms.length) continue;
    const top = Math.min(...ms.map((s) => s.bbox.y)), bot = Math.max(...ms.map((s) => s.bbox.y + s.bbox.h));
    if (rows[i].some((b) => vOverlap(b, { y0: top, y1: bot }) < 0.85 || b.y0 > top + (bot - top) * 0.15 || b.y1 < bot - (bot - top) * 0.15)) return keep;
  }
  let fromModel = 0, fromHeur = 0;
  const systems = model.systems.map((r, i) => {
    const ms = members[i];
    const h = ms[0];
    if (ms.length === 1 && (h.staves ?? 1) >= 2 &&
      h.flags.every((f) => f.startsWith('narrow box with no notes'))) { fromHeur++; return h; }
    fromModel++;
    const sps = ms.map((s) => s.staffSpace).sort((a, b) => a - b);
    return { ...r, staffSpace: sps.length ? sps[Math.floor(sps.length / 2)] : r.staffSpace };
  });
  // lines the image analysis found that the model missed entirely
  heur.systems.forEach((s, i) => { if (!rowOf[i].length) { systems.push(s); fromHeur++; } });
  systems.sort((a, b) => a.bbox.y - b.bbox.y);
  return { page: { ...heur, systems }, used: fromModel === 0 ? 'image-analysis' : fromHeur === 0 ? 'model' : 'both' };
}
