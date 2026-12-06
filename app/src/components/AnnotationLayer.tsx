'use client';
import { useEffect, useRef, useState } from 'react';
import { marksWidth, runs, TYPE_LABEL } from '@/lib/glyphs';
import { findMeasure } from '@/lib/measures';
import { anchor, beatFraction, clampOffset, zoneOf } from '@/lib/placement';
import { fmt } from '@/lib/session/usePractice';
import type { Annotation, AnnotationType, Measure, SystemInfo } from '@/lib/types';
import { MarkGlyph } from './MarkGlyph';

interface Props {
  page: number;
  size: { w: number; h: number }; // PDF points
  measures: Measure[];
  systems: SystemInfo[];
  marks: Annotation[]; // approved marks (+ the proposal being reviewed, drawn as a ghost)
  ghostId?: string;
  interactive: boolean;
  onChange: (a: Annotation) => void;
  onDelete: (a: Annotation) => void;
  onPlay?: (a: Annotation) => void;
}

/** SVG overlay of the marks on one page, in PDF point units so it scales with the page. */
export function AnnotationLayer({ page, size, measures, systems, marks, ghostId, interactive, onChange, onDelete, onPlay }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const W = size.w, H = size.h;

  // lay out: resolve measure, slot within (measure, zone)
  const slots = new Map<string, number>();
  const placed = marks.flatMap((a) => {
    if (a.measure == null) return [];
    const m = findMeasure(measures, a.measure);
    if (!m || m.page !== page) return [];
    const sys = systems.find((s) => s.page === m.page && s.index === m.system);
    const sp = sys?.staffSpace ?? m.bbox.h / 4;
    const k = `${m.id}|${zoneOf(a)}`;
    const slot = beatFraction(a.beatHint) == null ? (slots.get(k) ?? 0) : 0;
    if (beatFraction(a.beatHint) == null) slots.set(k, slot + 1);
    const cur = drag?.id === a.id ? { ...a, offset: { dx: drag.dx, dy: drag.dy } } : a;
    const p = anchor(cur, m.bbox, sp, slot, W / H);
    const base = anchor({ ...a, offset: undefined }, m.bbox, sp, slot, W / H);
    return [{ a, m, sp, x: p.x, y: p.y, baseF: (base.x - m.bbox.x) / m.bbox.w, w: marksWidth(runs(a.type, a.content)) * sp * (H / W) }];
  });

  function startDrag(e: React.PointerEvent, it: (typeof placed)[number]) {
    if (!interactive || it.a.id === ghostId) return;
    e.stopPropagation();
    const el = e.currentTarget as Element;
    el.setPointerCapture(e.pointerId);
    const r = svg.current!.getBoundingClientRect();
    const x0 = e.clientX, y0 = e.clientY;
    const o = it.a.offset ?? { dx: 0, dy: 0 };
    let moved = false;
    let cur = o;
    const move = (ev: PointerEvent) => {
      const ddx = (ev.clientX - x0) / r.width / it.m.bbox.w;
      const ddy = (ev.clientY - y0) / r.height / it.m.bbox.h;
      if (Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) > 3) moved = true;
      cur = clampOffset(o.dx + ddx, o.dy + ddy, it.baseF, it.w, it.m.bbox);
      setDrag({ id: it.a.id, ...cur });
    };
    const up = () => {
      el.removeEventListener('pointermove', move as EventListener);
      el.removeEventListener('pointerup', up);
      setDrag(null);
      if (moved) onChange({ ...it.a, offset: cur });
      else {
        // a tap plays the moment it was said (when there's a recording) and opens the editor
        if (sel !== it.a.id) onPlay?.(it.a);
        setSel((s) => (s === it.a.id ? null : it.a.id));
      }
    };
    el.addEventListener('pointermove', move as EventListener);
    el.addEventListener('pointerup', up);
  }

  const selected = placed.find((p) => p.a.id === sel);
  return (
    <>
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} style={{ pointerEvents: 'none' }}>
        {/* text row first so the marks closer to the staff win overlapping clicks */}
        {[...placed].sort((p, q) => Number(zoneOf(q.a) === 'text') - Number(zoneOf(p.a) === 'text')).map((it) => {
          const sp = it.sp * H;
          const [top, bottom] = zoneOf(it.a) === 'text' ? [1.5, 0.4] : it.a.type === 'dynamic' ? [1.6, 0.5] : [2.1, 0.3];
          const x = it.x * W, y = it.y * H;
          const ghost = it.a.id === ghostId;
          return (
            <g key={it.a.id} className={`mark${ghost ? ' proposed' : ''}${sel === it.a.id ? ' sel' : ''}`} data-testid={ghost ? 'ghost-mark' : 'mark'}
              data-id={it.a.id} data-measure={it.a.measure ?? ''} data-type={it.a.type} data-x={it.x.toFixed(4)} data-y={it.y.toFixed(4)}
              style={{ pointerEvents: interactive && !ghost ? 'auto' : 'none', touchAction: 'none' }}
              onPointerDown={(e) => startDrag(e, it)}>
              <rect className="hit" x={x - sp * 0.4} y={y - sp * top} width={it.w * W + sp * 0.8} height={sp * (top + bottom)} rx={sp * 0.4} />
              <MarkGlyph type={it.a.type} content={it.a.content} x={x} y={y} sp={sp} />
            </g>
          );
        })}
      </svg>
      {selected && interactive && (
        <MarkEditor key={selected.a.id} a={selected.a} left={selected.x} top={selected.y + 0.012}
          onClose={() => setSel(null)} onChange={(a) => { onChange(a); setSel(null); }} onDelete={(a) => { onDelete(a); setSel(null); }} onPlay={onPlay} />
      )}
    </>
  );
}

function MarkEditor({ a, left, top, onClose, onChange, onDelete, onPlay }: { a: Annotation; left: number; top: number; onClose: () => void; onChange: (a: Annotation) => void; onDelete: (a: Annotation) => void; onPlay?: (a: Annotation) => void }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  const [type, setType] = useState<AnnotationType>(a.type);
  const [content, setContent] = useState(a.content);
  const [measure, setMeasure] = useState(String(a.measure ?? ''));
  return (
    <div className="card editrow" data-testid="mark-editor" onClick={(e) => e.stopPropagation()}
      style={{ position: 'absolute', left: `${Math.min(left, 0.6) * 100}%`, top: `${top * 100}%`, zIndex: 20, padding: 10, width: 260, boxShadow: '0 4px 16px rgba(0,0,0,.15)' }}>
      <div className="row" style={{ marginBottom: 6 }}>
        <select value={type} onChange={(e) => setType(e.target.value as AnnotationType)}>
          {Object.keys(TYPE_LABEL).map((t) => <option key={t} value={t}>{TYPE_LABEL[t as AnnotationType]}</option>)}
        </select>
        <input value={content} onChange={(e) => setContent(e.target.value)} data-testid="mark-content" style={{ flex: 1, minWidth: 0 }} />
      </div>
      <div className="row" style={{ marginBottom: 6 }}>
        <span className="hint">m.</span>
        <input value={measure} onChange={(e) => setMeasure(e.target.value)} style={{ width: 56 }} inputMode="numeric" data-testid="mark-measure" />
        {a.t != null && a.sessionId && onPlay && <button className="btn small" data-testid="mark-play" onClick={() => onPlay(a)}>▶ {fmt(a.t)}</button>}
      </div>
      {a.quote && <div className="hint" style={{ fontStyle: 'italic', marginBottom: 6 }}>“{a.quote}”</div>}
      <div className="row">
        <button className="btn small ok" data-testid="mark-save" onClick={() => onChange({ ...a, type, content, measure: /^\d+$/.test(measure) ? Number(measure) : a.measure, offset: Number(measure) !== a.measure ? undefined : a.offset })}>Save</button>
        {a.offset && <button className="btn small" onClick={() => onChange({ ...a, offset: undefined })}>Reset position</button>}
        <button className="btn small" data-testid="mark-delete" onClick={() => onDelete(a)}>Delete</button>
        <span className="spacer" />
        <button className="btn small" onClick={onClose}>×</button>
      </div>
    </div>
  );
}
