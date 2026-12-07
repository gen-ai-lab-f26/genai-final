/**
 * Image-analysis half of measure detection (pure, no DOM): finds staff systems
 * from horizontal line projections and barlines from vertical runs that span
 * the staff. Runs the same in the browser (canvas ImageData) and in Node tests.
 *
 * A system is one staff (an instrumental part) or several staves joined by a line at
 * their left edge (a piano grand staff, a short score). In a joined system a barline
 * must run unbroken from the top line of the top staff to the bottom line of the
 * bottom staff, which nothing else on the page does.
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
  staves?: number; // staves joined into this system (image analysis only)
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
  const rows: { y: number; x0: number; x1: number; total: number }[] = [];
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
    if (total >= minRun) rows.push({ y, x0: rx0, x1: rx1, total });
  }
  // adjacent qualifying rows form one band
  const bands: (typeof rows)[] = [];
  for (const r of rows) {
    const B = bands[bands.length - 1];
    const L = B?.[B.length - 1];
    if (L && r.y - L.y <= 1 && Math.abs(r.x0 - Math.min(...B.map((b) => b.x0))) < w * 0.05) B.push(r);
    else bands.push([r]);
  }
  // In dense writing (piano chords, beams) the rows between and beside staff lines carry
  // enough ink to qualify too, so one band can hold several staff lines plus the ink around
  // them. Averaging it into one line loses lines and shifts the rest off the staff spacing.
  // Lines are the rows that stand out in the band: each run of rows at >= 60% of its
  // strongest row is one line. (A band with no staff line, e.g. a thick beam, stays one line.)
  const lines: Line[] = [];
  for (const B of bands) {
    const top = Math.max(...B.map((r) => r.total));
    let core: typeof rows = [];
    const emit = () => {
      if (!core.length) return;
      lines.push({
        y: (core[0].y + core[core.length - 1].y) / 2,
        thick: core[core.length - 1].y - core[0].y + 1,
        x0: Math.min(...core.map((r) => r.x0)), x1: Math.max(...core.map((r) => r.x1)),
      });
      core = [];
    };
    for (const r of B) {
      if (r.total >= top * 0.6) core.push(r);
      else emit();
    }
    emit();
  }
  return lines;
}

interface Staff { lines: Line[]; top: number; bottom: number; space: number; x0: number; x1: number }

export function groupStaves(lines: Line[]): Staff[] {
  const len = (l: Line) => l.x1 - l.x0;
  // The page's staff-line spacing: the most common gap between consecutive long lines.
  // Without it, every third line of a crowded grand staff (lines, beams, ledger lines)
  // can pass for a staff with triple spacing and crowd out the real one.
  const maxLen = Math.max(0, ...lines.map(len));
  const long = lines.filter((l) => len(l) >= maxLen * 0.5);
  const gaps = new Map<number, number>();
  for (let i = 1; i < long.length; i++) {
    const d = Math.round(long[i].y - long[i - 1].y);
    if (d >= 4 && d <= 60) gaps.set(d, (gaps.get(d) ?? 0) + 1);
  }
  let modeGap = 0, modeN = 0;
  for (const [d, n] of gaps) {
    const votes = n + (gaps.get(d - 1) ?? 0) + (gaps.get(d + 1) ?? 0); // half-pixel lines land on either side
    if (votes > modeN) { modeN = votes; modeGap = d; }
  }
  const spacingOk = (sp: number) => modeN < 4 || Math.abs(sp - modeGap) <= Math.max(1.5, modeGap * 0.25);
  // the best 5-line staff whose top line is lines[i], or null
  const tryAt = (i: number, used: Set<number>) => {
    let best: { pick: number[]; score: number; x0: number; x1: number } | null = null;
    for (let j = i + 1; j < Math.min(lines.length, i + 6); j++) {
      if (used.has(j)) continue;
      const sp = lines[j].y - lines[i].y;
      if (sp < 4 || sp > 60 || !spacingOk(sp)) continue;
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

/** Is there a solid k x k square of ink in the region? Filled noteheads and rests have one;
 *  the thin strokes of flats, sharps, naturals and staff/ledger lines do not. */
export function hasSolidInk(bin: Uint8Array, w: number, h: number, x0: number, x1: number, y0: number, y1: number, k: number): boolean {
  x0 = Math.max(0, Math.round(x0)); x1 = Math.min(w - 1, Math.round(x1));
  y0 = Math.max(0, Math.round(y0)); y1 = Math.min(h - 1, Math.round(y1));
  const W = x1 - x0 + 2, H = y1 - y0 + 2;
  if (W - 1 < k || H - 1 < k) return false;
  const I = new Int32Array(W * H);
  for (let y = 1; y < H; y++) for (let x = 1; x < W; x++) {
    I[y * W + x] = bin[(y0 + y - 1) * w + x0 + x - 1] + I[(y - 1) * W + x] + I[y * W + x - 1] - I[(y - 1) * W + x - 1];
  }
  for (let y = k; y < H; y++) for (let x = k; x < W; x++) {
    if (I[y * W + x] - I[(y - k) * W + x] - I[y * W + x - k] + I[(y - k) * W + x - k] === k * k) return true;
  }
  return false;
}

/** Group staves into systems: adjacent staves with the same extent whose left edges are
 *  joined by an unbroken vertical line (the system's start line). Single parts are not
 *  joined, so each of their staves stays a system of its own. */
export function groupSystems(bin: Uint8Array, w: number, staves: Staff[]): Staff[][] {
  const joined = (a: Staff, b: Staff) => {
    const sp = (a.space + b.space) / 2;
    if (Math.abs(a.x0 - b.x0) > sp * 1.5 || Math.abs(a.x1 - b.x1) > sp * 1.5) return false;
    const y0 = Math.round(a.bottom), y1 = Math.round(b.top);
    const left = Math.min(a.x0, b.x0);
    // a thin line rasterised at ~150 dpi can drop out for a few pixels (seen in Verovio
    // output through pdftoppm), so look at three columns together and allow a short gap;
    // between the staves of a single part the left margin is blank paper
    const maxGap = Math.max(2, sp * 0.75);
    for (let x = Math.max(1, Math.round(left - sp)); x <= Math.min(w - 2, Math.round(left + sp)); x++) {
      let gap = 0, ok = true;
      for (let y = y0; y <= y1 && ok; y++) {
        const i = y * w + x;
        if (bin[i] || bin[i - 1] || bin[i + 1]) gap = 0; else if (++gap > maxGap) ok = false;
      }
      if (ok) return true;
    }
    return false;
  };
  const systems: Staff[][] = [];
  for (const st of staves) {
    const cur = systems[systems.length - 1];
    if (cur && joined(cur[cur.length - 1], st)) cur.push(st); else systems.push([st]);
  }
  return systems;
}

function findBarlines(bin: Uint8Array, w: number, h: number, sys: Staff[]): Barline[] {
  const first = sys[0], last = sys[sys.length - 1];
  const st = { top: first.top, bottom: last.bottom, x0: Math.min(...sys.map((s) => s.x0)), x1: Math.max(...sys.map((s) => s.x1)) };
  const top = Math.round(st.top), bot = Math.round(st.bottom);
  const sp = sys.map((s) => s.space).sort((a, b) => a - b)[Math.floor(sys.length / 2)];
  const lineRows = new Set<number>();
  for (const s of sys) for (const l of s.lines) for (let d = -Math.ceil(l.thick / 2) - 1; d <= Math.ceil(l.thick / 2) + 1; d++) lineRows.add(Math.round(l.y) + d);
  // coverage = longest unbroken vertical run from the system's top line to its bottom line,
  // as a fraction of that height (time-signature digits or stacked noteheads have gaps, and
  // in a joined system only barlines bridge the space between staves; a barline has no gaps)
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
    const topLine = first.lines[0], botLine = last.lines[4];
    const upRun = runOut(Math.round(topLine.y - topLine.thick / 2) - 1, -1);
    const downRun = runOut(Math.round(botLine.y + botLine.thick / 2) + 1, 1);
    // In a joined system the line already bridges the space between staves, which no stem
    // does, so ink touching its ends (a fermata or tie over a barline) is not a reason to
    // reject it. On a single staff it is: that is how stems are told from barlines.
    const joinedSys = sys.length > 1;
    if (!joinedSys && (upRun > sp * 0.45 || downRun > sp * 0.45)) return why('run '+upRun+' '+downRun);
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
    if (!joinedSys && attached(st.top - sp * 0.7, st.top + sp * 0.7) > blob || attached(st.bottom - sp * 0.7, st.bottom + sp * 0.7) > blob) return why('attached '+attached(st.top - sp * 0.7, st.top + sp * 0.7)+' '+attached(st.bottom - sp * 0.7, st.bottom + sp * 0.7));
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

  const systems: DetectedSystem[] = groupSystems(bin, w, staves).map((sys) => {
    const flags: string[] = [];
    const st = { top: sys[0].top, bottom: sys[sys.length - 1].bottom, x0: Math.min(...sys.map((s) => s.x0)), x1: Math.max(...sys.map((s) => s.x1)) };
    const sp = sys.map((s) => s.space).sort((a, b) => a - b)[Math.floor(sys.length / 2)];
    const bars = findBarlines(bin, w, h, sys);
    // merge double / final / repeat barlines into one boundary
    const groups: (Barline & { n: number })[] = [];
    for (const b of bars) {
      const g0 = groups[groups.length - 1];
      if (g0 && b.x0 - g0.x1 <= sp * 0.9) { g0.x1 = b.x1; g0.coverage = Math.min(g0.coverage, b.coverage); g0.n++; }
      else groups.push({ ...b, n: 1 });
    }
    // a boundary: its x, the barline group's extent, and whether it is a double/repeat bar
    type Bound = { x: number; g0: number; g1: number; double: boolean };
    const edge = (x: number): Bound => ({ x, g0: x, g1: x, double: false });
    const bounds: Bound[] = [edge(st.x0)];
    for (const g0 of groups) {
      const mid = (g0.x0 + g0.x1) / 2;
      // system-start line, and the thin stroke of a C clef (alto/tenor) right after it
      if (mid - st.x0 < sp * 5.5) continue;
      if (st.x1 - mid < sp * 1.0) continue; // final line at the right edge
      bounds.push({ x: mid, g0: g0.x0, g1: g0.x1, double: g0.n > 1 });
      if (g0.coverage < 0.97) flags.push("faint barline");
    }
    bounds.push(edge(st.x1));
    let segs: [Bound, Bound][] = [];
    for (let i = 0; i + 1 < bounds.length; i++) if (bounds[i + 1].x - bounds[i].x >= sp) segs.push([bounds[i], bounds[i + 1]]);
    // a start-repeat right after clef + key signature makes a sliver "measure": fold it in
    if (segs.length > 1 && segs[0][1].x - segs[0][0].x < sp * 4.5) {
      segs = [[segs[0][0], segs[1][1]], ...segs.slice(2)];
      flags.push("very short first measure merged (start repeat?)");
    }
    // A key or clef change printed between a barline and a double/repeat bar, or a courtesy
    // key/clef after the last barline of a line, is not a measure. It is narrow and holds no
    // filled note or rest (no solid ink). Fold it into the next measure, or drop it at the
    // line end. Hollow notes (half, whole) have no solid ink either, so a narrow bar of only
    // those would be folded too: the system is flagged so the fold is always checked.
    const solidK = Math.max(3, Math.round(sp * 0.45));
    for (let i = segs.length - 1; i >= 1; i--) {
      const [a, b] = segs[i];
      const last = i === segs.length - 1;
      if (b.x - a.x >= sp * 7.5 || !(last || b.double)) continue;
      if (hasSolidInk(bin, w, h, a.g1 + 2, b.g0 - 2, st.top - sp * 3, st.bottom + sp * 3, solidK)) continue;
      if (last) segs.splice(i, 1);
      else { segs[i + 1] = [a, segs[i + 1][1]]; segs.splice(i, 1); }
      flags.push("narrow box with no notes not counted (key/clef change?) — check");
    }
    const widths = segs.map(([a, b]) => b.x - a.x).sort((x, y) => x - y);
    const med = widths[Math.floor(widths.length / 2)] || 1;
    if (segs.some(([a, b]) => b.x - a.x < sp * 3)) flags.push("unusually narrow measure");
    if (segs.length > 1 && segs.some(([a, b]) => b.x - a.x > med * 3.2)) flags.push("unusually wide measure (missed barline or multi-measure rest?)");
    if (segs.length === 0) flags.push("no measures found");
    if (Math.abs(skew) >= 0.4) flags.push("skewed scan");
    return {
      bbox: toBox(st.x0, st.top, st.x1, st.bottom),
      staffSpace: sp / h,
      measures: segs.map(([a, b]) => ({ bbox: toBox(a.x, st.top, b.x, st.bottom) })),
      flags: Array.from(new Set(flags)),
      staves: sys.length,
    };
  });
  return { systems, skewDeg: skew, flags: pageFlags };
}
