'use client';
import { useState } from 'react';
import { deleteMeasure, mergeWithNext, renumberFrom, setSpan, splitMeasure, togglePickup } from '@/lib/measures';
import type { Measure, Score, SystemInfo } from '@/lib/types';

interface Props {
  score: Score;
  selected: string | null;
  onChange: (ms: Measure[], systems?: SystemInfo[]) => void;
  onRedetect: () => void;
  onDone: () => void;
}

/** Side panel of the Measures mode: tools for the selected measure and the list of flagged systems. */
export function MeasurePanel({ score, selected, onChange, onRedetect, onDone }: Props) {
  const m = score.measures.find((x) => x.id === selected);
  const [num, setNum] = useState('');
  const flagged = score.systems.filter((s) => s.flags.length);
  const ms = score.measures;
  return (
    <>
      <section className="card">
        <h3>Measures</h3>
        <p className="hint" style={{ marginTop: 0 }}>
          {new Set(ms.map((x) => x.page + ':' + x.system)).size} systems, {ms.length} boxes, numbered {ms[0]?.number ?? '–'}–{ms.length ? Math.max(...ms.map((x) => x.number + (x.span ?? 1) - 1)) : '–'}.
          {' '}Drag a box edge to move a barline. <kbd>Shift</kbd>-click inside a box to split it there.
        </p>
        {score.detection.modelPages != null && (
          <p className="hint" data-testid="model-note">
            {score.detection.modelPages > 0
              ? <>The trained measure model read {score.detection.modelPages} of {score.pageCount} page{score.pageCount === 1 ? '' : 's'} (multi-staff or hard-to-read lines); image analysis read the rest.</>
              : <>Image analysis read every page; the trained measure model wasn&apos;t needed.</>}
          </p>
        )}
        {score.detection.visionProvider === 'mock' && (
          <p className="hint" data-testid="vision-mock"><span className="badge mock">mock</span> Printed numbers, rehearsal letters, multi-measure rests and pickups were <b>not read</b> (no Claude key). Numbering is by counting boxes only — check it against the print.</p>
        )}
        {m ? (
          <div data-testid="mtools">
            <div style={{ fontWeight: 600, margin: '6px 0' }}>Measure {m.number}{m.pickup ? ' (pickup)' : ''}{m.span && m.span > 1 ? ` – ${m.number + m.span - 1} (rest)` : ''} · page {m.page + 1}</div>
            <div className="row" style={{ marginBottom: 6 }}>
              <button className="btn small" onClick={() => onChange(splitMeasure(ms, m.id, m.bbox.x + m.bbox.w / 2))}>Split in half</button>
              <button className="btn small" data-testid="merge" onClick={() => onChange(mergeWithNext(ms, m.id))}>Merge with next</button>
              <button className={`btn small${m.pickup ? ' on' : ''}`} data-testid="pickup" onClick={() => onChange(togglePickup(ms, m.id))}>Pickup</button>
              <button className="btn small" onClick={() => onChange(deleteMeasure(ms, m.id))}>Delete box</button>
            </div>
            <div className="row" style={{ marginBottom: 6 }}>
              <label className="hint">Renumber from here:</label>
              <input className="num-in" data-testid="renumber-input" inputMode="numeric" value={num} placeholder={String(m.number)} onChange={(e) => setNum(e.target.value)} />
              <button className="btn small" data-testid="renumber" disabled={!/^\d+$/.test(num)} onClick={() => { onChange(renumberFrom(ms, m.id, Number(num))); setNum(''); }}>Apply</button>
            </div>
            <div className="row">
              <label className="hint">Multi-measure rest of</label>
              <input className="num-in" type="number" min={1} value={m.span ?? 1} onChange={(e) => onChange(setSpan(ms, m.id, Number(e.target.value)))} />
              <span className="hint">bars</span>
            </div>
          </div>
        ) : <p className="hint">Select a measure to edit it.</p>}
      </section>
      <section className="card">
        <h3>Needs a look ({flagged.length})</h3>
        {flagged.length === 0 ? <p className="hint">No flagged systems.</p> : (
          <ul className="flaglist" data-testid="flaglist">
            {flagged.map((s) => (
              <li key={`${s.page}-${s.index}`}>
                Page {s.page + 1}, system {s.index + 1}: {s.flags.join('; ')}{' '}
                <button className="btn small" onClick={() => onChange(ms, score.systems.map((x) => (x === s ? { ...x, flags: [] } : x)))}>Looks right</button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="row">
        <button className="btn primary" data-testid="measures-done" onClick={onDone}>Done checking</button>
        <button className="btn" onClick={() => { if (confirm('Throw away the current boxes and run detection again?')) onRedetect(); }}>Re-run detection</button>
      </div>
    </>
  );
}
