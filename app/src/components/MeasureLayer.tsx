'use client';
import { useRef, type PointerEvent as RPE } from 'react';
import { moveBoundary, moveLeftEdge, sortMeasures, splitMeasure } from '@/lib/measures';
import type { Measure, SystemInfo } from '@/lib/types';

const pct = (v: number) => `${v * 100}%`;

interface Props {
  page: number;
  measures: Measure[];
  systems: SystemInfo[];
  editable: boolean;
  selected?: string | null;
  highlight?: number[]; // measure numbers to pulse (popup)
  onSelect?: (id: string | null) => void;
  onChange?: (ms: Measure[], commit: boolean) => void;
  onMeasureClick?: (m: Measure) => void;
}

/** Measure boxes for one page. In edit mode: drag edges, shift-click to split, flagged systems highlighted. */
export function MeasureLayer({ page, measures, systems, editable, selected, highlight, onSelect, onChange, onMeasureClick }: Props) {
  const ov = useRef<HTMLDivElement>(null);
  const onPage = sortMeasures(measures.filter((m) => m.page === page));
  const xOf = (e: { clientX: number }) => {
    const r = ov.current!.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
  };

  function drag(e: RPE, id: string, left: boolean) {
    e.stopPropagation();
    e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    let latest = measures;
    const move = (ev: PointerEvent) => {
      latest = left ? moveLeftEdge(measures, id, xOf(ev)) : moveBoundary(measures, id, xOf(ev));
      onChange?.(latest, false);
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      onChange?.(latest, true);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  }

  const hl = highlight?.length ? onPage.filter((m) => highlight.some((n) => n >= m.number && n < m.number + (m.pickup ? 1 : m.span ?? 1))) : [];

  return (
    <div ref={ov} style={{ position: 'absolute', inset: 0, pointerEvents: editable || onMeasureClick ? undefined : 'none' }}>
      {editable && systems.filter((s) => s.page === page && s.flags.length).map((s) => (
        <div key={`f${s.index}`}>
          <div className="sysflag" data-testid="sysflag" style={{ left: pct(s.bbox.x - 0.01), top: pct(s.bbox.y - 0.012), width: pct(s.bbox.w + 0.02), height: pct(s.bbox.h + 0.024) }} />
          <div className="sysflag-label" style={{ left: pct(s.bbox.x + s.bbox.w * 0.35), top: pct(s.bbox.y - 0.012) }} title={s.flags.join('; ')}>⚠ {s.flags[0]}{s.flags.length > 1 ? ` (+${s.flags.length - 1})` : ''}</div>
        </div>
      ))}
      {onPage.map((m, i) => {
        const prev = onPage[i - 1];
        const firstInSystem = !prev || prev.system !== m.system;
        const label = m.span && m.span > 1 ? `${m.number}–${m.number + m.span - 1}` : `${m.number}${m.pickup ? ' (pickup)' : ''}`;
        if (!editable) {
          return (
            <div key={m.id} className="mbox" data-measure={m.number}
              style={{ left: pct(m.bbox.x), top: pct(m.bbox.y), width: pct(m.bbox.w), height: pct(m.bbox.h), border: 0, cursor: onMeasureClick ? 'pointer' : undefined }}
              onClick={() => onMeasureClick?.(m)}>
              {firstInSystem && <span className="num" style={{ background: 'transparent', color: 'var(--muted)', top: -14 }}>{m.number}</span>}
            </div>
          );
        }
        return (
          <div key={m.id} role="button" tabIndex={0} data-testid="mbox" data-measure={m.number} data-id={m.id}
            className={`mbox${selected === m.id ? ' sel' : ''}${m.pickup ? ' pickup' : ''}`}
            style={{ left: pct(m.bbox.x), top: pct(m.bbox.y), width: pct(m.bbox.w), height: pct(m.bbox.h) }}
            onClick={(e) => {
              e.stopPropagation();
              if (e.shiftKey) onChange?.(splitMeasure(measures, m.id, xOf(e)), true);
              else onSelect?.(m.id);
            }}>
            <span className="num">{label}</span>
            {m.letter && <span className="letter">{m.letter}</span>}
            {firstInSystem && <span className="handle left" data-testid="handle-left" onPointerDown={(e) => drag(e, m.id, true)} />}
            <span className="handle" data-testid="handle" onPointerDown={(e) => drag(e, m.id, false)} />
          </div>
        );
      })}
      {hl.map((m) => (
        <div key={`h${m.id}`} className="mhl" data-testid="measure-highlight" style={{ left: pct(m.bbox.x), top: pct(m.bbox.y - 0.01), width: pct(m.bbox.w), height: pct(m.bbox.h + 0.02) }} />
      ))}
    </div>
  );
}
