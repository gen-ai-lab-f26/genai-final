'use client';
import { useEffect, useState } from 'react';
import { fmt } from '@/lib/session/usePractice';
import { ARTICULATIONS, BOWINGS, DYNAMICS, normalizeContent } from '@/lib/extract/schema';
import { TYPE_COLOR, TYPE_LABEL } from '@/lib/glyphs';
import type { Annotation, AnnotationType } from '@/lib/types';
import { MarkPreview } from './MarkGlyph';

const SUGGEST: Record<AnnotationType, string[]> = {
  fingering: ['0', '1', '2', '3', '4', '1 on A', '2 on D', '3 on G', '4 on E'],
  dynamic: [...DYNAMICS, 'subito p', 'subito f'], bowing: BOWINGS, articulation: ARTICULATIONS, text: ['rit.', 'a tempo', 'less vibrato', 'listen'],
};

interface Props {
  a: Annotation;
  valid: (n: number) => boolean; // does this measure number exist on the score
  mock: boolean;
  onApprove: (a: Annotation) => void;
  onReject: (a: Annotation) => void;
  onShow?: (n: number) => void;
  keys?: boolean; // listen to keyboard shortcuts (only the visible popup card)
  index?: number;
  count?: number;
  onPrev?: () => void;
  onNext?: () => void;
}

/**
 * One proposed mark: preview, measure (or candidates to pick from), quote; approve / edit / reject.
 * Render it with key={a.id} so a different proposal starts from fresh state.
 */
export function ProposalCard({ a, valid, mock, onApprove, onReject, onShow, keys, index, count, onPrev, onNext }: Props) {
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState(a);
  const [chosen, setChosen] = useState<number | null>(a.measure); // measure, or the candidate picked
  const [measureText, setMeasureText] = useState(a.measure != null ? String(a.measure) : '');

  const cur = edit ? draft : a;
  const pick = (n: number) => { setChosen(n); setMeasureText(String(n)); onShow?.(n); };
  const measure = edit ? (/^\d+$/.test(measureText) ? Number(measureText) : null) : chosen;
  const ready = measure != null && valid(measure) && cur.content.trim() !== '';

  const approve = () => {
    if (!ready) return;
    onApprove({ ...cur, measure, content: normalizeContent(cur.type, cur.content), measureCandidates: undefined });
  };

  useEffect(() => {
    if (!keys) return;
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'a' || e.key === 'PageDown') { e.preventDefault(); approve(); }
      else if (k === 'x' || e.key === 'Delete') { e.preventDefault(); onReject(a); }
      else if (k === 'e') { e.preventDefault(); setMeasureText(chosen != null ? String(chosen) : ''); setEdit(true); }
      else if (k === '[' ) onPrev?.();
      else if (k === ']') onNext?.();
      else if (/^[1-9]$/.test(k) && a.measureCandidates?.[Number(k) - 1] != null) pick(a.measureCandidates[Number(k) - 1]);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });

  return (
    <div data-testid="proposal" data-measure={measure ?? ''}>
      <div className="head">
        <span className="kind" style={{ background: TYPE_COLOR[cur.type] }} />
        <b>{TYPE_LABEL[cur.type]}</b>
        <span className="badge ai">AI</span>
        {mock && <span className="badge mock" title="Proposed by the keyword-rule mock, not by Claude">mock</span>}
        {a.forced && <span className="badge">Mark this</span>}
        <span className="spacer" />
        {count != null && count > 0 && (
          <span className="row hint" data-testid="queue-count">
            {count > 1 && <button className="btn small" onClick={onPrev} aria-label="Previous">‹</button>}
            {index! + 1} of {count}
            {count > 1 && <button className="btn small" onClick={onNext} aria-label="Next">›</button>}
          </span>
        )}
      </div>
      <div className="preview">
        <MarkPreview type={cur.type} content={cur.content} />
        <div>
          {measure != null ? (
            <div>Measure <b data-testid="proposal-measure">{measure}</b>{cur.beatHint ? <span className="hint"> · {cur.beatHint}</span> : null}
              {onShow && <button className="btn small" style={{ marginLeft: 6 }} onClick={() => onShow(measure)}>Show</button>}
              {!valid(measure) && <div className="badge warn">no measure {measure} on this score</div>}
            </div>
          ) : <div className="badge warn">Which measure?</div>}
          <div className="hint">{cur.content}</div>
        </div>
      </div>
      {!edit && a.measure == null && (
        <div className="cands" data-testid="candidates">
          {(a.measureCandidates ?? []).map((n, i) => (
            <button key={n} className={`btn small${chosen === n ? ' on' : ''}`} onClick={() => pick(n)} title={`Key ${i + 1}`}>m. {n}</button>
          ))}
          <input className="num-in" placeholder="other" inputMode="numeric" data-testid="cand-other"
            onChange={(e) => { if (/^\d+$/.test(e.target.value)) setChosen(Number(e.target.value)); }} />
        </div>
      )}
      {a.quote && <div className="quote">“{a.quote}”{a.t != null && <> · {fmt(a.t)}</>}{a.confidence != null && <> · {Math.round(a.confidence * 100)}%</>}</div>}
      {edit && (
        <div className="edit" data-testid="edit-form">
          <label>Type</label>
          <select value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value as AnnotationType })}>
            {Object.keys(TYPE_LABEL).map((t) => <option key={t} value={t}>{TYPE_LABEL[t as AnnotationType]}</option>)}
          </select>
          <label>Mark</label>
          <input type="text" list={`sugg-${draft.type}`} value={draft.content} data-testid="edit-content" onChange={(e) => setDraft({ ...draft, content: e.target.value })} />
          <datalist id={`sugg-${draft.type}`}>{SUGGEST[draft.type].map((s) => <option key={s} value={s} />)}</datalist>
          <label>Measure</label>
          <input type="text" inputMode="numeric" value={measureText} data-testid="edit-measure" onChange={(e) => setMeasureText(e.target.value)} />
        </div>
      )}
      <div className="actions">
        <button className="btn ok" data-testid="approve" disabled={!ready} onClick={approve}>Approve <kbd>A</kbd></button>
        {!edit && <button className="btn" data-testid="edit" onClick={() => { setMeasureText(chosen != null ? String(chosen) : ''); setEdit(true); }}>Edit <kbd>E</kbd></button>}
        {edit && <button className="btn" onClick={() => { setEdit(false); setDraft(a); setMeasureText(chosen != null ? String(chosen) : ''); }}>Cancel edit</button>}
        <button className="btn" data-testid="reject" onClick={() => onReject(a)}>Reject <kbd>X</kbd></button>
      </div>
    </div>
  );
}
