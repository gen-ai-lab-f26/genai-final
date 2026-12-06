import { describe, expect, it } from 'vitest';
import { findMeasure, mergeWithNext, moveBoundary, renumber, renumberFrom, setSpan, splitMeasure, togglePickup } from '@/lib/measures';
import type { Measure } from '@/lib/types';

const mk = (n: number, system = 0): Measure[] =>
  Array.from({ length: n }, (_, i) => ({ id: `m${system}-${i}`, page: 0, system, number: 0, bbox: { x: 0.1 + i * 0.2, y: 0.1 + system * 0.1, w: 0.2, h: 0.05 } }));

describe('correction edits', () => {
  const ms = renumber([...mk(4, 0), ...mk(4, 1)]);
  it('numbers continuously across systems', () => expect(ms.map((m) => m.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]));
  it('split adds a measure and renumbers the rest', () => {
    const out = splitMeasure(ms, 'm0-1', 0.4);
    expect(out.length).toBe(9);
    expect(out.at(-1)!.number).toBe(9);
  });
  it('merge removes one', () => expect(mergeWithNext(ms, 'm0-1').at(-1)!.number).toBe(7));
  it('merge does not cross systems', () => expect(mergeWithNext(ms, 'm0-3').length).toBe(8));
  it('drag boundary keeps neighbours contiguous', () => {
    const out = moveBoundary(ms, 'm0-0', 0.35);
    const a = out.find((m) => m.id === 'm0-0')!, b = out.find((m) => m.id === 'm0-1')!;
    expect(a.bbox.x + a.bbox.w).toBeCloseTo(0.35);
    expect(b.bbox.x).toBeCloseTo(0.35);
    expect(b.bbox.x + b.bbox.w).toBeCloseTo(0.5);
  });
  it('renumber from here', () => expect(renumberFrom(ms, 'm1-0', 20).map((m) => m.number)).toEqual([1, 2, 3, 4, 20, 21, 22, 23]));
  it('mark first as pickup => 0,1,2…', () => expect(togglePickup(ms, 'm0-0').map((m) => m.number)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]));
  it('multi-rest consumes its span', () => {
    const out = setSpan(ms, 'm0-1', 8);
    expect(out.map((m) => m.number)).toEqual([1, 2, 10, 11, 12, 13, 14, 15]);
    expect(findMeasure(out, 5)!.id).toBe('m0-1');
  });
});
