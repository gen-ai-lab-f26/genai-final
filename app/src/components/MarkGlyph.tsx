'use client';
import { marksWidth, runs, runWidth } from '@/lib/glyphs';
import type { AnnotationType } from '@/lib/types';

/** Draws one mark as SVG, baseline-left at (x, y), with `sp` = one staff space in SVG units. */
export function MarkGlyph({ type, content, x, y, sp }: { type: AnnotationType; content: string; x: number; y: number; sp: number }) {
  const rs = runs(type, content);
  // left edge of each run: previous runs' widths plus a small gap
  const starts = rs.map((_, i) => x + rs.slice(0, i).reduce((acc, r) => acc + (runWidth(r) + 0.4) * sp, 0));
  return (
    <>
      {rs.map((r, i) => {
        const at = starts[i];
        if (r.kind === 'arc') {
          const w = r.width * sp, h = sp * 1.1;
          const d = r.dir === 'full' ? `M${at},${y} Q${at + w / 2},${y - h * 2} ${at + w},${y}`
            : r.dir === 'start' ? `M${at},${y} Q${at + w * 0.45},${y - h * 1.8} ${at + w},${y - h * 1.3}`
            : `M${at},${y - h * 1.3} Q${at + w * 0.55},${y - h * 1.8} ${at + w},${y}`;
          return <path key={i} d={d} fill="none" stroke="currentColor" strokeWidth={sp * 0.16} strokeLinecap="round" />;
        }
        if (r.kind === 'glyph') return <text key={i} x={at} y={y} className="glyph" fontSize={r.size * sp} fill="currentColor">{r.text}</text>;
        return <text key={i} x={at} y={y} fontSize={r.size * sp} fontStyle={r.italic ? 'italic' : undefined} fontFamily="Georgia, 'Times New Roman', serif" fill="currentColor">{r.text}</text>;
      })}
    </>
  );
}

/** Small standalone preview (popup, lists). */
export function MarkPreview({ type, content, height = 44 }: { type: AnnotationType; content: string; height?: number }) {
  // previews are drawn larger than on the page so a fingering digit is readable at a glance
  const sp = 11;
  const w = Math.max(44, marksWidth(runs(type, content)) * sp + 16);
  return (
    <svg viewBox={`0 0 ${w} 44`} style={{ height, width: (w * height) / 44, color: 'var(--pencil)' }} aria-label={`${type}: ${content}`}>
      <MarkGlyph type={type} content={content} x={8} y={type === 'dynamic' ? 26 : 32} sp={sp} />
    </svg>
  );
}
