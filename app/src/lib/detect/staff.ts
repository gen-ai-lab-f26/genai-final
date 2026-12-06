/**
 * Image-analysis half of measure detection (pure, no DOM): finds staff systems
 * from horizontal line projections and barlines from vertical runs that span
 * the staff. Runs the same in the browser (canvas ImageData) and in Node tests.
 *
 * Scope: single-staff systems (an instrumental part). Grand staves / scores are
 * out of scope for v1 (see PR notes).
 */

export interface Gray {
  data: Uint8Array | Uint8ClampedArray; // one byte per pixel, 0 = black
  width: number;
  height: number;
}

export interface Box { x: number; y: number; w: number; h: number } // page-relative 0..1

export interface DetectedMeasure {
  bbox: Box; // staff region of the measure (top line to bottom line)
}

export interface DetectedSystem {
  bbox: Box;
  staffSpace: number; // in page-relative height units
  measures: DetectedMeasure[];
  flags: string[];
}

export interface DetectedPage {
  systems: DetectedSystem[];
  skewDeg: number;
  flags: string[];
}

/** RGBA (canvas ImageData) to gray. */
export function rgbaToGray(rgba: Uint8ClampedArray, width: number, height: number): Gray {
  const out = new Uint8Array(width * height);
  for (let i = 0, j = 0; i < out.length; i++, j += 4) {
    out[i] = (rgba[j] * 299 + rgba[j + 1] * 587 + rgba[j + 2] * 114) / 1000;
  }
  return { data: out, width, height };
}

export function binarize(g: Gray): Uint8Array {
  // Local-mean threshold: a pixel is ink if clearly darker than its 41x41 neighbourhood.
  // Handles uneven lighting and the faint, blurred staff lines of phone scans.
  const { width: w, height: h, data } = g;
  const W = w + 1, I = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) { row += data[y * w + x]; I[(y + 1) * W + x + 1] = I[y * W + x + 1] + row; }
  }
  const r = 20, b = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const mean = (I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0]) / ((y1 - y0) * (x1 - x0));
      const v = data[y * w + x];
      b[y * w + x] = v < 200 && v < mean - 28 ? 1 : 0;
    }
  }
  return b;
}

/** Estimate page skew (degrees) by maximising the sharpness of the row profile. */
export function estimateSkew(bin: Uint8Array, w: number, h: number): number {
  const xs: number[] = [], ys: number[] = [];
  // subsample columns only: skipping rows would quantise the profile and favour 0 degrees
  const step = Math.max(1, Math.floor((w * h) / 400_000));
  for (let y = 0; y < h; y++) for (let x = (y * 7) % step; x < w; x += step) {
    if (bin[y * w + x]) { xs.push(x - w / 2); ys.push(y); }
  }
  const score = (deg: number) => {
    const t = Math.tan((deg * Math.PI) / 180);
    const hist = new Float64Array(h + 2 * w);
    const off = w;
    for (let i = 0; i < xs.length; i++) {
      const yy = Math.round(ys[i] - xs[i] * t) + off;
      if (yy >= 0 && yy < hist.length) hist[yy]++;
    }
    let s = 0;
    for (let i = 0; i < hist.length; i++) s += hist[i] * hist[i];
    return s;
  };
  let best = 0, bestS = -1;
  for (let d = -3; d <= 3.0001; d += 0.1) { const s = score(d); if (s > bestS) { bestS = s; best = d; } }
  const c = best;
  for (let d = c - 0.1; d <= c + 0.1; d += 0.02) { const s = score(d); if (s > bestS) { bestS = s; best = d; } }
  return Math.round(best * 100) / 100;
}

/** Rotate a binary image so lines with slope tan(deg) become horizontal. */
export function deskew(bin: Uint8Array, w: number, h: number, deg: number): Uint8Array {
  if (Math.abs(deg) < 0.05) return bin;
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const cx = w / 2, cy = h / 2;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    // output (x,y) samples source rotated by +deg
    const dx = x - cx, dy = y - cy;
    const sx = Math.round(cx + dx * c - dy * s);
    const sy = Math.round(cy + dx * s + dy * c);
    if (sx >= 0 && sx < w && sy >= 0 && sy < h) out[y * w + x] = bin[sy * w + sx];
  }
  return out;
}

interface Line { y: number; thick: number; x0: number; x1: number }

export function findLines(bin: Uint8Array, w: number, h: number): Line[] {
  // Per row: horizontal segments (bridging small gaps, which faint scanned lines have);
  // a row is a line candidate if its long segments add up to a long stretch.
  const minRun = Math.max(60, Math.floor(w * 0.08));
  const maxGap = Math.max(3, Math.round(w / 120));
  const minSeg = Math.max(20, Math.round(w / 40));
  const rows: { y: number; x0: number; x1: number }[] = [];
  for (let y = 0; y < h; y++) {
    let total = 0, rx0 = w, rx1 = -1, start = -1, last = -1;
    const close = () => {
      if (start >= 0 && last - start + 1 >= minSeg) { total += last - start + 1; rx0 = Math.min(rx0, start); rx1 = Math.max(rx1, last); }
      start = -1;
    };
    for (let x = 0; x < w; x++) {
      if (bin[y * w + x]) {
        if (start >= 0 && x - last > maxGap) close();
        if (start < 0) start = x;
        last = x;
      }
    }
    close();
    if (total >= minRun) rows.push({ y, x0: rx0, x1: rx1 });
  }
  const lines: Line[] = [];
  for (const r of rows) {
    const L = lines[lines.length - 1];
    if (L && r.y - (L.y + L.thick - 1) <= 1 && Math.abs(r.x0 - L.x0) < w * 0.05) {
      L.thick++; L.x0 = Math.min(L.x0, r.x0); L.x1 = Math.max(L.x1, r.x1);
    } else lines.push({ y: r.y, thick: 1, x0: r.x0, x1: r.x1 });
  }
  return lines.map((l) => ({ ...l, y: l.y + (l.thick - 1) / 2 }));
}

interface Staff { lines: Line[]; top: number; bottom: number; space: number; x0: number; x1: number }

export function groupStaves(lines: Line[]): Staff[] {
  const len = (l: Line) => l.x1 - l.x0;
  // the best 5-line staff whose top line is lines[i], or null
  const tryAt = (i: number, used: Set<number>) => {
    let best: { pick: number[]; score: number; x0: number; x1: number } | null = null;
    for (let j = i + 1; j < Math.min(lines.length, i + 6); j++) {
      if (used.has(j)) continue;
      const sp = lines[j].y - lines[i].y;
      if (sp < 4 || sp > 60) continue;
      const pick = [i, j];
      let ok = true;
      for (let k = 2; k < 5 && ok; k++) {
        const target = lines[i].y + sp * k;
        // several candidates can sit near the target (beams lie on staff lines): take the longest
        let found = -1;
        for (let m = pick[pick.length - 1] + 1; m < lines.length && lines[m].y <= target + sp * 0.3; m++) {
          if (!used.has(m) && Math.abs(lines[m].y - target) <= Math.max(1.5, sp * 0.2) && (found < 0 || len(lines[m]) > len(lines[found]))) found = m;
        }
        if (found < 0) ok = false; else pick.push(found);
      }
      if (!ok) continue;
      const ls = pick.map((p) => lines[p]);
      const x0 = ls.map((l) => l.x0).sort((a, b) => a - b)[2], x1 = ls.map((l) => l.x1).sort((a, b) => a - b)[2];
      // all five must share the staff's extent (a beam or slur at the right spacing does not)
      if (ls.some((l) => Math.min(l.x1, x1) - Math.max(l.x0, x0) < (x1 - x0) * 0.7)) continue;
      const score = Math.min(...ls.map(len));
      if (!best || score > best.score) best = { pick, score, x0, x1 };
    }
    return best;
  };
  // every candidate staff, then greedily keep the strongest (weakest line longest) that do
  // not overlap already chosen ones: beams that line up with staff spacing lose to real staves
  const none = new Set<number>();
  const cands = lines.map((_, i) => tryAt(i, none)).filter((c): c is NonNullable<typeof c> => !!c)
    .sort((a, b) => b.score - a.score);
  const staves: Staff[] = [];
  for (const c of cands) {
    const ls = c.pick.map((p) => lines[p]);
    const top = ls[0].y, bottom = ls[4].y;
    if (staves.some((st) => top <= st.bottom + 1 && bottom >= st.top - 1)) continue;
    staves.push({ lines: ls, top, bottom, space: (bottom - top) / 4, x0: c.x0, x1: c.x1 });
  }
  return staves.sort((a, b) => a.top - b.top);
}

interface Barline { x0: number; x1: number; coverage: number }

function findBarlines(bin: Uint8Array, w: number, h: number, st: Staff): Barline[] {
  const top = Math.round(st.top), bot = Math.round(st.bottom), sp = st.space;
  const lineRows = new Set<number>();
  for (const l of st.lines) for (let d = -Math.ceil(l.thick / 2) - 1; d <= Math.ceil(l.thick / 2) + 1; d++) lineRows.add(Math.round(l.y) + d);
  // coverage = longest unbroken vertical run inside the staff, as a fraction of its height
  // (time-signature digits or stacked noteheads have gaps; a barline does not)
  const cov = new Float32Array(w);
  for (let x = Math.max(0, st.x0 - 2); x <= Math.min(w - 1, st.x1 + 2); x++) {
    let run = 0, best = 0, gap = 0;
    for (let y = top - 1; y <= bot + 1; y++) {
      if (bin[y * w + x]) { run += 1 + gap; gap = 0; best = Math.max(best, run); }
      else if (run > 0 && gap < 1) gap++;
      else { run = 0; gap = 0; }
    }
    cov[x] = Math.min(1, best / (bot - top + 1));
  }
  const clusters: Barline[] = [];
  let cur: Barline | null = null;
  for (let x = Math.max(0, st.x0 - 2); x <= Math.min(w - 1, st.x1 + 2); x++) {
    if (cov[x] >= 0.95) {
      if (cur && x - cur.x1 <= 1) { cur.x1 = x; cur.coverage = Math.max(cur.coverage, cov[x]); }
      else { cur = { x0: x, x1: x, coverage: cov[x] }; clusters.push(cur); }
    }
  }
  const density = (xa: number, xb: number, ya: number, yb: number, skipLines: boolean) => {
    let n = 0, t = 0;
    for (let y = Math.max(0, Math.round(ya)); y <= Math.min(h - 1, Math.round(yb)); y++) {
      if (skipLines && lineRows.has(y)) continue;
      for (let x = Math.max(0, Math.round(xa)); x <= Math.min(w - 1, Math.round(xb)); x++) { t++; n += bin[y * w + x]; }
    }
    return t ? n / t : 0;
  };
  return clusters.filter((c) => {
    const why = (_reason: string) => false; // reason kept for readability when debugging
    if (c.x1 - c.x0 > sp * 0.9) return why('wide'); // a beam or a blob, not a line
    // a barline stops at the outer staff lines; a stem runs on past them. Measure the
    // unbroken run continuing outward from the top and bottom lines.
    const cx0 = Math.round((c.x0 + c.x1) / 2);
    const runOut = (yStart: number, dir: number) => {
      let n = 0;
      for (let y = yStart; y >= 0 && y < h && n < sp * 2; y += dir) {
        if (bin[y * w + cx0] || bin[y * w + cx0 - 1] || bin[y * w + cx0 + 1]) n++; else break;
      }
      return n;
    };
    const topLine = st.lines[0], botLine = st.lines[4];
    const upRun = runOut(Math.round(topLine.y - topLine.thick / 2) - 1, -1);
    const downRun = runOut(Math.round(botLine.y + botLine.thick / 2) + 1, 1);
    if (upRun > sp * 0.45 || downRun > sp * 0.45) return why('run '+upRun+' '+downRun);
    // no notehead attached at either end (a stem that happens to span the staff): flood-fill
    // from the line's end pixels, ignoring staff-line rows, and measure what is attached.
    const attached = (ya: number, yb: number) => {
      const X0 = Math.max(0, Math.round(c.x0 - sp * 1.6)), X1 = Math.min(w - 1, Math.round(c.x1 + sp * 1.6));
      const Y0 = Math.max(0, Math.round(ya)), Y1 = Math.min(h - 1, Math.round(yb));
      const W = X1 - X0 + 1, seen = new Uint8Array(W * (Y1 - Y0 + 1));
      const stack: number[] = [];
      for (let y = Y0; y <= Y1; y++) for (let x = c.x0; x <= c.x1; x++) if (bin[y * w + x]) { stack.push(x, y); seen[(y - Y0) * W + x - X0] = 1; }
      let n = 0, minY = Infinity, maxY = -Infinity;
      while (stack.length) {
        const y = stack.pop()!, x = stack.pop()!;
        const onLine = lineRows.has(y);
        if ((x < c.x0 || x > c.x1) && !onLine) { n++; minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy;
          // staff-line rows may only be crossed vertically (a notehead straddling a line),
          // never followed sideways (that would connect everything on the staff)
          if (nx < X0 || nx > X1 || ny < Y0 || ny > Y1 || ((onLine || lineRows.has(ny)) && dy === 0)) continue;
          const k = (ny - Y0) * W + nx - X0;
          if (!seen[k] && bin[ny * w + nx]) { seen[k] = 1; stack.push(nx, ny); }
        }
      }
      // a notehead is compact and about a space tall; a tie or slur crossing the line is flat
      return maxY - minY + 1 >= sp * 0.6 ? n : 0;
    };
    const blob = sp * sp * 0.35;
    if (attached(st.top - sp * 0.7, st.top + sp * 0.7) > blob || attached(st.bottom - sp * 0.7, st.bottom + sp * 0.7) > blob) return why('attached '+attached(st.top - sp * 0.7, st.top + sp * 0.7)+' '+attached(st.bottom - sp * 0.7, st.bottom + sp * 0.7));
    // a barline is thin on every row; time-signature digits and clefs are fat on many rows
    const cx = Math.round((c.x0 + c.x1) / 2);
    let fat = 0, rowsN = 0;
    for (let y = Math.round(st.top) + 1; y < Math.round(st.bottom); y++) {
      if (lineRows.has(y)) continue;
      rowsN++;
      let a0 = cx, a1 = cx;
      while (a0 > 0 && bin[y * w + a0 - 1]) a0--;
      while (a1 < w - 1 && bin[y * w + a1 + 1]) a1++;
      if (a1 - a0 + 1 > Math.max(c.x1 - c.x0 + 1, 2) + sp * 0.3) fat++;
    }
    if (rowsN && fat / rowsN > 0.25) return why('fat');
    // time-signature digits: lots of ink right around the line
    const inkL = density(c.x0 - sp * 0.8, c.x0 - 1, st.top + 1, st.bottom - 1, true);
    const inkR = density(c.x1 + 1, c.x1 + sp * 0.8, st.top + 1, st.bottom - 1, true);
    if (inkL > 0.4 && inkR > 0.4) return why('ink');
    // the right edge of a time signature just after clef + key signature
    if (c.x0 - st.x0 < sp * 11 && Math.max(inkL, inkR) > 0.28 && c.x1 - c.x0 < sp * 0.3) return why('timesig');
    return true;
  });
}

export function detectPage(g: Gray): DetectedPage {
  const { width: w, height: h } = g;
  let bin = binarize(g);
  const skew = estimateSkew(bin, w, h);
  bin = deskew(bin, w, h, skew);
  const lines = findLines(bin, w, h);
  let staves = groupStaves(lines);
  // beams stacked in parallel can mimic a small staff: keep staves with the page's usual spacing
  if (staves.length > 1) {
    const sps = staves.map((s) => s.space).sort((a, b) => a - b);
    const medSp = sps[Math.floor(sps.length / 2)];
    staves = staves.filter((s) => Math.abs(s.space - medSp) <= medSp * 0.25 && s.x1 - s.x0 > medSp * 12);
  }
  const pageFlags: string[] = [];
  if (Math.abs(skew) >= 0.4) pageFlags.push(`page is skewed ${skew.toFixed(1)}° (scan?) — check boxes`);

  // map deskewed pixel coords back to the original page (the same mapping deskew() samples with)
  const a = (skew * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
  const back = (x: number, y: number) => {
    const dx = x - w / 2, dy = y - h / 2;
    return [w / 2 + dx * ca - dy * sa, h / 2 + dx * sa + dy * ca];
  };
  const toBox = (x0: number, y0: number, x1: number, y1: number): Box => {
    const pts = [back(x0, y0), back(x1, y0), back(x0, y1), back(x1, y1)];
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const bx0 = Math.min(...xs), bx1 = Math.max(...xs), by0 = Math.min(...ys), by1 = Math.max(...ys);
    return { x: bx0 / w, y: by0 / h, w: (bx1 - bx0) / w, h: (by1 - by0) / h };
  };

  const systems: DetectedSystem[] = staves.map((st) => {
    const flags: string[] = [];
    const sp = st.space;
    const bars = findBarlines(bin, w, h, st);
    // merge double / final / repeat barlines into one boundary
    const groups: Barline[] = [];
    for (const b of bars) {
      const g0 = groups[groups.length - 1];
      if (g0 && b.x0 - g0.x1 <= sp * 0.9) { g0.x1 = b.x1; g0.coverage = Math.min(g0.coverage, b.coverage); }
      else groups.push({ ...b });
    }
    const bounds: number[] = [st.x0];
    for (const g0 of groups) {
      const mid = (g0.x0 + g0.x1) / 2;
      // system-start line, and the thin stroke of a C clef (alto/tenor) right after it
      if (mid - st.x0 < sp * 5.5) continue;
      if (st.x1 - mid < sp * 1.0) continue; // final line at the right edge
      bounds.push(mid);
      if (g0.coverage < 0.97) flags.push("faint barline");
    }
    bounds.push(st.x1);
    let segs: [number, number][] = [];
    for (let i = 0; i + 1 < bounds.length; i++) if (bounds[i + 1] - bounds[i] >= sp) segs.push([bounds[i], bounds[i + 1]]);
    // a start-repeat right after clef + key signature makes a sliver "measure": fold it in
    if (segs.length > 1 && segs[0][1] - segs[0][0] < sp * 4.5) {
      segs = [[segs[0][0], segs[1][1]], ...segs.slice(2)];
      flags.push("very short first measure merged (start repeat?)");
    }
    const widths = segs.map((s) => s[1] - s[0]).sort((x, y) => x - y);
    const med = widths[Math.floor(widths.length / 2)] || 1;
    if (segs.some((s) => s[1] - s[0] < sp * 3)) flags.push("unusually narrow measure");
    if (segs.length > 1 && segs.some((s) => s[1] - s[0] > med * 3.2)) flags.push("unusually wide measure (missed barline or multi-measure rest?)");
    if (segs.length === 0) flags.push("no measures found");
    if (Math.abs(skew) >= 0.4) flags.push("skewed scan");
    return {
      bbox: toBox(st.x0, st.top, st.x1, st.bottom),
      staffSpace: sp / h,
      measures: segs.map(([a0, a1]) => ({ bbox: toBox(a0, st.top, a1, st.bottom) })),
      flags: Array.from(new Set(flags)),
    };
  });
  return { systems, skewDeg: skew, flags: pageFlags };
}
