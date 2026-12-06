/**
 * Measure model: building measures from detection, merging the vision reading,
 * numbering, and the edits behind the correction UI. Pure functions only.
 */
import type { DetectedPage } from './detect/staff';
import type { Measure, SystemInfo } from './types';

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

/** What Claude vision reports for one page (see /api/measures/read). */
export interface PageReading {
  systems: {
    index: number;
    printed_number: number | null;
    measure_count_seen?: number | null;
    rehearsal_marks: { measure_index: number; label: string }[];
    multi_rests: { measure_index: number; bars: number }[];
    pickup_measure_index: number | null;
  }[];
}

export function fromDetection(page: number, d: DetectedPage): { measures: Measure[]; systems: SystemInfo[] } {
  const measures: Measure[] = [];
  const systems: SystemInfo[] = d.systems.map((s, si) => {
    s.measures.forEach((m) => measures.push({ id: uid(), page, system: si, bbox: m.bbox, number: 0 }));
    return { page, index: si, bbox: s.bbox, staffSpace: s.staffSpace, flags: [...s.flags] };
  });
  return { measures, systems };
}

export function sortMeasures(ms: Measure[]): Measure[] {
  return [...ms].sort((a, b) => a.page - b.page || a.system - b.system || a.bbox.x - b.bbox.x);
}

/**
 * Assign numbers in reading order. A pickup does not consume a number (it shows the
 * previous number, or 0 at the start); a multi-measure rest of span n consumes n.
 * Anchors (user "renumber from here", or a printed number) reset the count.
 */
export function renumber(ms: Measure[], opts: { usePrinted?: boolean } = {}): Measure[] {
  const usePrinted = opts.usePrinted ?? true;
  let next = 1;
  let first = true;
  return sortMeasures(ms).map((m) => {
    const anchored = m.anchor != null && (m.anchorSource === 'user' || usePrinted);
    let number: number;
    if (m.pickup) {
      number = anchored ? m.anchor! : first ? 0 : next - 1;
      if (anchored) next = number + 1;
    } else {
      number = anchored ? m.anchor! : next;
      next = number + (m.span && m.span > 1 ? m.span : 1);
    }
    first = false;
    return { ...m, number };
  });
}

/** Fold a vision reading into one page's measures; flag systems where counts and print disagree. */
export function applyReading(ms: Measure[], systems: SystemInfo[], page: number, reading: PageReading) {
  const out = ms.map((m) => ({ ...m }));
  const sys = systems.map((s) => ({ ...s, flags: [...s.flags] }));
  for (const r of reading.systems) {
    const inSys = sortMeasures(out.filter((m) => m.page === page && m.system === r.index));
    const info = sys.find((s) => s.page === page && s.index === r.index);
    if (!inSys.length || !info) continue;
    for (const mr of r.multi_rests ?? []) if (inSys[mr.measure_index] && mr.bars > 1) inSys[mr.measure_index].span = mr.bars;
    for (const rm of r.rehearsal_marks ?? []) if (inSys[rm.measure_index]) inSys[rm.measure_index].letter = rm.label;
    if (r.pickup_measure_index != null && inSys[r.pickup_measure_index]) inSys[r.pickup_measure_index].pickup = true;
    info.printedStart = r.printed_number;
    if (r.printed_number != null && inSys[0].anchorSource !== 'user') {
      inSys[0].anchor = r.printed_number;
      inSys[0].anchorSource = 'printed';
    }
    if (r.measure_count_seen != null && r.measure_count_seen !== inSys.length) {
      info.flags.push(`vision counts ${r.measure_count_seen} measures here, image analysis found ${inSys.length}`);
    }
  }
  return { measures: out, systems: sys };
}

/** Flag every system whose printed start number disagrees with the count from the systems before it. */
export function checkPrinted(ms: Measure[], systems: SystemInfo[]): SystemInfo[] {
  const counted = renumber(ms, { usePrinted: false });
  return systems.map((s) => {
    const flags = s.flags.filter((f) => !f.startsWith('printed number'));
    if (s.printedStart != null) {
      const firstM = counted.find((m) => m.page === s.page && m.system === s.index);
      if (firstM && firstM.number !== s.printedStart) flags.push(`printed number ${s.printedStart}, but counting gives ${firstM.number}`);
    }
    return { ...s, flags };
  });
}

// ---- correction UI edits -------------------------------------------------------------

/** Move the right edge of `id` (and the left edge of the next measure in the system) to x. */
export function moveBoundary(ms: Measure[], id: string, x: number): Measure[] {
  const sorted = sortMeasures(ms);
  const i = sorted.findIndex((m) => m.id === id);
  const a = sorted[i], b = sorted[i + 1];
  if (!a) return ms;
  const minW = 0.01;
  if (b && b.page === a.page && b.system === a.system) {
    const lo = a.bbox.x + minW, hi = b.bbox.x + b.bbox.w - minW;
    const nx = Math.max(lo, Math.min(hi, x));
    const right = b.bbox.x + b.bbox.w;
    return renumber(sorted.map((m) =>
      m.id === a.id ? { ...m, bbox: { ...m.bbox, w: nx - m.bbox.x } } :
      m.id === b.id ? { ...m, bbox: { ...m.bbox, x: nx, w: right - nx } } : m));
  }
  const nx = Math.max(a.bbox.x + minW, Math.min(1, x));
  return renumber(sorted.map((m) => (m.id === a.id ? { ...m, bbox: { ...m.bbox, w: nx - m.bbox.x } } : m)));
}

/** Move the left edge of the first measure in a system. */
export function moveLeftEdge(ms: Measure[], id: string, x: number): Measure[] {
  return renumber(ms.map((m) => {
    if (m.id !== id) return m;
    const right = m.bbox.x + m.bbox.w;
    const nx = Math.max(0, Math.min(right - 0.01, x));
    return { ...m, bbox: { ...m.bbox, x: nx, w: right - nx } };
  }));
}

export function splitMeasure(ms: Measure[], id: string, x: number): Measure[] {
  const out: Measure[] = [];
  for (const m of ms) {
    if (m.id === id && x > m.bbox.x + 0.005 && x < m.bbox.x + m.bbox.w - 0.005) {
      out.push({ ...m, bbox: { ...m.bbox, w: x - m.bbox.x }, span: undefined });
      out.push({ id: uid(), page: m.page, system: m.system, number: 0, bbox: { ...m.bbox, x, w: m.bbox.x + m.bbox.w - x } });
    } else out.push(m);
  }
  return renumber(out);
}

/** Merge `id` with the next measure in the same system. */
export function mergeWithNext(ms: Measure[], id: string): Measure[] {
  const sorted = sortMeasures(ms);
  const i = sorted.findIndex((m) => m.id === id);
  const a = sorted[i], b = sorted[i + 1];
  if (!a || !b || a.page !== b.page || a.system !== b.system) return ms;
  const merged: Measure = { ...a, bbox: { ...a.bbox, w: b.bbox.x + b.bbox.w - a.bbox.x }, letter: a.letter ?? b.letter };
  return renumber(sorted.filter((m) => m.id !== b.id).map((m) => (m.id === a.id ? merged : m)));
}

export function renumberFrom(ms: Measure[], id: string, n: number): Measure[] {
  return renumber(ms.map((m) => (m.id === id ? { ...m, anchor: n, anchorSource: 'user' as const } : m)));
}

export function togglePickup(ms: Measure[], id: string): Measure[] {
  return renumber(ms.map((m) => (m.id === id ? { ...m, pickup: !m.pickup } : m)));
}

export function setSpan(ms: Measure[], id: string, span: number): Measure[] {
  return renumber(ms.map((m) => (m.id === id ? { ...m, span: span > 1 ? span : undefined } : m)));
}

export function deleteMeasure(ms: Measure[], id: string): Measure[] {
  return renumber(ms.filter((m) => m.id !== id));
}

/** Measure numbers covered by a measure (a multi-rest covers several). */
export const covers = (m: Measure, n: number) => n >= m.number && n < m.number + (m.pickup ? 1 : m.span ?? 1);

export function findMeasure(ms: Measure[], n: number): Measure | undefined {
  return ms.find((m) => !m.pickup && covers(m, n)) ?? ms.find((m) => covers(m, n));
}

/** Compact structure passed to the extraction model. */
export function scoreStructure(ms: Measure[]) {
  const nums = ms.filter((m) => !m.pickup).map((m) => m.number);
  return {
    first: Math.min(...ms.map((m) => m.number)),
    last: Math.max(...ms.map((m) => m.number + (m.span ?? 1) - 1)),
    rehearsal_letters: ms.filter((m) => m.letter).map((m) => ({ letter: m.letter!, measure: m.number })),
    pickups: ms.filter((m) => m.pickup).map((m) => ({ before_measure: m.number + 1, numbered: m.number })),
    multi_measure_rests: ms.filter((m) => (m.span ?? 1) > 1).map((m) => ({ from: m.number, to: m.number + m.span! - 1 })),
    count: nums.length,
  };
}
