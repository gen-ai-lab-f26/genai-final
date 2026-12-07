/** Milestone 2 check: detected vs hand-counted measure boxes per fixture page. */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { expected, runAll } from '../../scripts/detect-report';
import { applyReading, checkPrinted, fromDetection, renumber, type PageReading } from '@/lib/measures';

const rows = runAll();

describe('measure detection on fixtures', () => {
  it('prints the per-page report', () => {
    const lines = rows.map((r) => `${r.fixture} p${r.page}: detected ${r.boxes} / expected ${r.expBoxes} boxes, ${r.systems}/${r.expSystems} systems, ${r.flagged} flagged`);
    console.log(lines.join('\n'));
    expect(rows.length).toBe(13); // 8 string-part pages + 5 piano (grand staff) pages
  });
  for (const r of rows.filter((r) => !expected[r.fixture].scan)) {
    it(`${r.fixture} page ${r.page}: every system has the hand-counted number of boxes`, () => {
      expect(r.perSystem).toEqual(r.expPerSystem);
    });
  }
  it('phone scan: all systems found, >= 90% of boxes, and every system flagged for review', () => {
    const r = rows.find((r) => expected[r.fixture].scan)!;
    expect(r.systems).toBe(r.expSystems);
    expect(r.boxes / r.expBoxes).toBeGreaterThanOrEqual(0.9);
    expect(r.flagged).toBe(r.systems);
  });
});

describe('numbering with a vision reading (etude: pickup, 12-bar rest, letters)', () => {
  const r = rows.find((x) => x.fixture === 'etude-pickup-multirest-violin')!;
  const reading = JSON.parse(readFileSync(path.join(__dirname, '../../fixtures/vision/etude-page1.json'), 'utf8')) as PageReading;
  const base = fromDetection(0, r.detected);
  const merged = applyReading(base.measures, base.systems, 0, reading);
  const ms = renumber(merged.measures);
  const exp = expected['etude-pickup-multirest-violin'].pages[0];
  it('numbers 0..52 with the multi-rest covering 11-22', () => {
    expect(ms[0].pickup).toBe(true);
    expect(ms[0].number).toBe(exp.first);
    expect(Math.max(...ms.map((m) => m.number + (m.span ?? 1) - 1))).toBe(exp.last);
    const rest = ms.find((m) => m.span === 12)!;
    expect(rest.number).toBe(11);
  });
  it('places rehearsal letters A=23, B=37', () => {
    expect(ms.find((m) => m.letter === 'A')!.number).toBe(23);
    expect(ms.find((m) => m.letter === 'B')!.number).toBe(37);
  });
  it('no system is flagged when print and count agree', () => {
    expect(checkPrinted(merged.measures, merged.systems).every((s) => s.flags.length === 0)).toBe(true);
  });
  it('without the vision reading, counting alone is off by the multi-rest and gets flagged', () => {
    const counted = renumber(base.measures);
    expect(counted.at(-1)!.number).toBe(42); // 42 boxes, numbered 1..42 instead of 0..52
    const wrongPrint = applyReading(base.measures, base.systems, 0, { systems: [{ ...reading.systems[2] }] });
    expect(checkPrinted(wrongPrint.measures, wrongPrint.systems).find((s) => s.index === 2)!.flags[0]).toMatch(/printed number 24/);
  });
});
