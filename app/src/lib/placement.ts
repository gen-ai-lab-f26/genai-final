/**
 * Where a mark sits inside its measure box (spec §5): fingerings, bowings and
 * articulations above the staff, text higher up in italics, dynamics below.
 * beat_hint shifts horizontally; several marks in one zone of a measure line up
 * left to right; the user's drag is stored as an offset relative to the box.
 */
import type { Annotation, Box } from './types';

export type Zone = 'above' | 'text' | 'below';
export const zoneOf = (a: Pick<Annotation, 'type'>): Zone => (a.type === 'dynamic' ? 'below' : a.type === 'text' ? 'text' : 'above');

const ORD: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

/** Fraction across the measure (0..1) for a spoken position, or null if none can be read. */
export function beatFraction(hint: string | undefined | null, beats = 4): number | null {
  if (!hint) return null;
  const h = hint.toLowerCase();
  if (/pick-?up|last (note|beat)|end|second half|upbeat into/.test(h)) return 0.78;
  if (/first (note|beat)|downbeat|start|beginning/.test(h)) return 0.06;
  if (/middle|halfway/.test(h)) return 0.45;
  const m = /beat\s+(\d|one|two|three|four|five|six)|(\d|first|second|third|fourth|fifth|sixth)\s+beat/.exec(h);
  if (m) {
    const n = Number(m[1] ?? m[2]) || ORD[m[1] ?? m[2]] || 1;
    return 0.06 + ((Math.min(n, beats) - 1) / beats) * 0.88;
  }
  return null;
}

/**
 * Anchor of a mark in page-relative units (0..1): baseline-left point.
 * `slot` = index among marks in the same measure and zone without a beat hint.
 * `sp` = staff space as a fraction of page height; `aspect` = page width / height.
 */
export function anchor(a: Annotation, box: Box, sp: number, slot: number, aspect: number) {
  const zone = zoneOf(a);
  const f = beatFraction(a.beatHint) ?? Math.min(0.85, 0.06 + slot * 0.3);
  const x = box.x + f * box.w;
  const y = zone === 'above' ? box.y - 1.2 * sp : zone === 'text' ? box.y - 3.6 * sp : box.y + box.h + 3.4 * sp;
  const dx = (a.offset?.dx ?? 0) * box.w;
  const dy = (a.offset?.dy ?? 0) * box.h;
  void aspect;
  return { x: x + dx, y: y + dy };
}

/** Keep a dragged mark inside its measure horizontally and near the staff vertically. */
export function clampOffset(dx: number, dy: number, base: number, markW: number, box: Box) {
  // base = fraction of the box where the mark starts before offset
  const minDx = -base;
  const maxDx = Math.max(minDx, 1 - base - markW / box.w);
  return { dx: Math.max(minDx, Math.min(maxDx, dx)), dy: Math.max(-2.5, Math.min(2.5, dy)) };
}
