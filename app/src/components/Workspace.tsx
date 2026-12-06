'use client';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getPdf, getScore, putScore } from '@/lib/db';
import { detectScore } from '@/lib/detect/run';
import { checkPrinted } from '@/lib/measures';
import { openPdf } from '@/lib/pdf';
import type { Measure, Score, SystemInfo } from '@/lib/types';
import { Header } from './Header';
import { MeasureLayer } from './MeasureLayer';
import { MeasurePanel } from './MeasurePanel';
import { ScoreView } from './ScoreView';

type Mode = 'read' | 'measures';

export function Workspace() {
  const { id } = useParams<{ id: string }>();
  const [score, setScore] = useState<Score | null | undefined>(undefined);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [mode, setMode] = useState<Mode>('read');
  const [progress, setProgress] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const scoreRef = useRef<Score | null>(null);
  scoreRef.current = score ?? null;

  const save = useCallback(async (s: Score) => { setScore(s); await putScore(s); }, []);

  const runDetection = useCallback(async (s: Score, d: PDFDocumentProxy) => {
    setProgress('Starting measure detection…');
    await save({ ...s, detection: { status: 'running' } });
    try {
      const r = await detectScore(d, setProgress);
      const next: Score = { ...s, measures: r.measures, systems: r.systems, detection: { status: 'done', visionProvider: r.provider } };
      await save(next);
      setMode('measures'); // first look always goes through the check
    } catch (e) {
      await save({ ...s, detection: { status: 'error', error: (e as Error).message } });
    }
    setProgress(null);
  }, [save]);

  useEffect(() => {
    (async () => {
      const s = await getScore(id);
      setScore(s ?? null);
      const pdf = s && (await getPdf(id));
      if (!s || !pdf) return;
      const d = await openPdf(pdf);
      setDoc(d);
      if (s.detection.status === 'none' || s.detection.status === 'running') runDetection(s, d);
      else if (!s.detection.reviewed) setMode('measures');
    })();
  }, [id, runDetection]);

  const onMeasures = useCallback((ms: Measure[], commit: boolean, systems?: SystemInfo[]) => {
    const s = scoreRef.current!;
    const sys = checkPrinted(ms, systems ?? s.systems);
    const next = { ...s, measures: ms, systems: sys };
    if (commit) save(next); else setScore(next);
  }, [save]);

  if (score === undefined) return <div className="empty">Loading score…</div>;
  if (score === null) return (<><Header /><div className="empty">That score isn’t on this device. <a href="/">Back to your scores</a></div></>);

  const editing = mode === 'measures';
  return (
    <>
      <Header>
        <span className="piece"><b data-testid="title">{score.title}</b> · {score.pageCount} p.</span>
        <span className="spacer" />
        <div className="modes">
          <button className={`btn${mode === 'read' ? ' on' : ''}`} onClick={() => setMode('read')}>Score</button>
          <button className={`btn${editing ? ' on' : ''}`} data-testid="mode-measures" onClick={() => setMode('measures')}>
            Measures{score.systems.some((s) => s.flags.length) && <span className="badge warn" style={{ marginLeft: 6 }}>{score.systems.filter((s) => s.flags.length).length}</span>}
          </button>
        </div>
      </Header>
      {progress && <div className="mockbar" data-testid="progress" style={{ background: 'var(--ai-soft)', color: 'var(--ai)', borderColor: 'var(--ai)' }}>{progress}</div>}
      <div className="ws" onClick={() => setSelected(null)}>
        <div>
          {doc && (
            <ScoreView doc={doc} sizes={score.pageSizes} overlay={(p) => (
              <MeasureLayer page={p} measures={score.measures} systems={score.systems} editable={editing}
                selected={selected} onSelect={setSelected} onChange={(ms, commit) => onMeasures(ms, commit)} />
            )} />
          )}
        </div>
        <aside className="side" onClick={(e) => e.stopPropagation()}>
          {editing && score.detection.status === 'done' && (
            <MeasurePanel score={score} selected={selected}
              onChange={(ms, systems) => onMeasures(ms, true, systems)}
              onRedetect={() => doc && runDetection({ ...score, measures: [], systems: [] }, doc)}
              onDone={() => { save({ ...score, detection: { ...score.detection, reviewed: true } }); setMode('read'); setSelected(null); }} />
          )}
          {score.detection.status === 'error' && (
            <section className="card"><h3>Detection failed</h3><p className="hint">{score.detection.error}</p>
              <button className="btn" onClick={() => doc && runDetection(score, doc)}>Try again</button></section>
          )}
        </aside>
      </div>
    </>
  );
}
