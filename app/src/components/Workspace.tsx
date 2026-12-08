'use client';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { deleteAnnotation, getPdf, getScore, listAnnotations, listSessions, putAnnotation, putScore, recoverSessions } from '@/lib/db';
import { detectScore } from '@/lib/detect/run';
import { checkPrinted, findMeasure, scoreStructure } from '@/lib/measures';
import { openPdf } from '@/lib/pdf';
import { fmt, usePractice } from '@/lib/session/usePractice';
import type { Annotation, Measure, Score, Session, SystemInfo } from '@/lib/types';
import { AnnotationLayer } from './AnnotationLayer';
import { LivePanel } from './LivePanel';
import { PopupQueue } from './PopupQueue';
import { ProposalCard } from './ProposalCard';
import { useProviders } from './useProviders';
import { PracticeBar } from './PracticeBar';
import { SessionPlayer } from './SessionPlayer';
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
  const [sessions, setSessions] = useState<Session[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [highlight, setHighlight] = useState<number[]>([]);
  const [ghost, setGhost] = useState<Annotation | null>(null);
  const [player, setPlayer] = useState<{ id: string; seek: { t: number; n: number } | null } | null>(null);
  const visiblePages = useRef<number[]>([0]);
  const providers = useProviders();
  // latest values for callbacks that outlive a render (extraction context, End)
  const scoreRef = useRef<Score | null>(null);
  const annRef = useRef<Annotation[]>([]);
  useEffect(() => { scoreRef.current = score ?? null; annRef.current = annotations; });

  /** Score context sent with each extraction: structure, what's on screen, the last approved mark. */
  const context = useCallback(() => {
    const s = scoreRef.current!;
    const vis = s.measures.filter((m) => visiblePages.current.includes(m.page));
    const prev = annRef.current.filter((a) => a.status === 'approved').sort((a, b) => (b.decidedAt ?? 0) - (a.decidedAt ?? 0))[0];
    return {
      structure: scoreStructure(s.measures),
      onScreen: vis.length ? { from: Math.min(...vis.map((m) => m.number)), to: Math.max(...vis.map((m) => m.number + (m.span ?? 1) - 1)) } : null,
      previous: prev ? { type: prev.type, measure: prev.measure, content: prev.content } : null,
    };
  }, []);
  const practice = usePractice(score, {
    sttProvider: providers ? (providers.deepgram ? 'deepgram' : 'mock') : null,
    context,
    onProposals: (a) => setAnnotations((x) => [...x, ...a]),
  });

  const save = useCallback(async (s: Score) => { setScore(s); await putScore(s); }, []);

  const runDetection = useCallback(async (s: Score, d: PDFDocumentProxy) => {
    setProgress('Starting measure detection…');
    await save({ ...s, detection: { status: 'running' } });
    try {
      const r = await detectScore(d, setProgress);
      const next: Score = { ...s, measures: r.measures, systems: r.systems, detection: { status: 'done', visionProvider: r.provider, modelPages: r.modelPages } };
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
      const rec = await recoverSessions(id);
      if (rec.length) setToast(`Recovered ${rec.length} session${rec.length > 1 ? 's' : ''} that ended unexpectedly (${rec.map((r) => fmt(r.duration)).join(', ')} of audio saved).`);
      setSessions(await listSessions(id));
      setAnnotations(await listAnnotations(id));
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

  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(null), 6000); return () => clearTimeout(t); } }, [toast]);

  // "Mark this" keyboard shortcut during a session
  useEffect(() => {
    if (practice.state !== 'recording' && practice.state !== 'paused') return;
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.toLowerCase() === 'm') { e.preventDefault(); practice.markThis(); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [practice.state, practice.markThis]); // eslint-disable-line react-hooks/exhaustive-deps

  async function saveMark(a: Annotation) {
    setAnnotations((xs) => xs.map((x) => (x.id === a.id ? a : x))); // show it at once, then persist
    await putAnnotation(a);
  }
  async function removeMark(a: Annotation) {
    await deleteAnnotation(a.id);
    setAnnotations((xs) => xs.filter((x) => x.id !== a.id));
  }

  async function decide(a: Annotation, status: 'approved' | 'rejected') {
    const next = { ...a, status, decidedAt: Date.now() };
    setAnnotations((xs) => xs.map((x) => (x.id === a.id ? next : x)));
    await putAnnotation(next);
  }
  const valid = (n: number) => !!score && !!findMeasure(score.measures, n);
  const showMeasure = (n: number) => {
    setHighlight([n]);
    document.querySelector(`.page [data-measure="${n}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  /** Tap on a mark / marker: open its session and play from a few seconds before it was said. */
  const playMark = (a: Annotation) => {
    if (!a.sessionId || a.t == null) return;
    setPlayer({ id: a.sessionId, seek: { t: a.t, n: Date.now() } });
  };

  async function endPractice() {
    const done = await practice.stop();
    if (!done) return;
    setSessions(await listSessions(done.scoreId));
    setHighlight([]);
    setGhost(null);
    const left = annRef.current.filter((a) => a.sessionId === done.id && a.status === 'proposed').length;
    if (left) setToast(`${left} proposed mark${left > 1 ? 's' : ''} not handled yet: they're waiting in “To review”.`);
  }

  if (score === undefined) return <div className="empty">Loading score…</div>;
  if (score === null) return (<><Header /><div className="empty">That score isn’t on this device. <Link href="/">Back to your scores</Link></div></>);

  const editing = mode === 'measures' && practice.state === 'idle';
  const live = practice.state !== 'idle';
  const queue = annotations.filter((a) => a.status === 'proposed' && live && a.sessionId === practice.session?.id);
  const review = annotations.filter((a) => a.status === 'proposed' && !(live && a.sessionId === practice.session?.id));
  const mockExtract = providers ? !providers.claude : true;
  const marks = annotations.filter((a) => a.status === 'approved');
  if (live && ghost && ghost.measure != null && queue.some((q) => q.id === ghost.id)) marks.push(ghost);
  return (
    <>
      {live && (
        <PracticeBar state={practice.state} elapsed={practice.elapsed} saved={practice.saved} wake={practice.wake}
          onPause={practice.pause} onResume={practice.resume} onEnd={endPractice} onMark={() => practice.markThis()} />
      )}
      <Header>
        <span className="piece"><b data-testid="title">{score.title}</b> · {score.pageCount} p.</span>
        <span className="spacer" />
        {!live && (
          <button className="btn rec" data-testid="start" onClick={practice.start} disabled={score.detection.status !== 'done'}
            title={score.detection.reviewed ? '' : 'Measures not checked yet: numbers may be off'}><span className="dot" aria-hidden="true" /> Start practice</button>
        )}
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
            <ScoreView doc={doc} sizes={score.pageSizes} onVisible={(v) => { if (v.length) visiblePages.current = v; }} overlay={(p) => (
              <>
                <MeasureLayer page={p} measures={score.measures} systems={score.systems} editable={editing}
                  selected={selected} onSelect={setSelected} onChange={(ms, commit) => onMeasures(ms, commit)}
                  highlight={editing ? [] : highlight} />
                {!editing && (
                  <AnnotationLayer page={p} size={score.pageSizes[p]} measures={score.measures} systems={score.systems} marks={marks}
                    ghostId={ghost?.id} interactive onChange={saveMark} onDelete={removeMark} onPlay={live ? undefined : playMark} />
                )}
              </>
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
          {live && (
            <LivePanel ready={practice.state === 'recording' || practice.state === 'paused'} sttProvider={practice.sttProvider} sttStatus={practice.sttStatus} transcript={practice.transcript} interim={practice.interim}
              extractInfo={practice.extractInfo} onSay={practice.say} />
          )}
          {!live && !editing && review.length > 0 && (
            <section className="card reviewlist" data-testid="review">
              <h3>To review ({review.length})</h3>
              <p className="hint" style={{ marginTop: 0 }}>Proposed during practice and not handled yet. Nothing is on the score until you approve it.</p>
              {review.map((a) => (
                <div className="item" key={a.id}>
                  <ProposalCard a={a} valid={valid} mock={mockExtract} onApprove={(x) => decide(x, 'approved')} onReject={(x) => decide(x, 'rejected')}
                    onShow={showMeasure} />
                </div>
              ))}
            </section>
          )}
          {practice.error && <section className="card" style={{ borderColor: 'var(--rec-text)' }}><p className="hint" style={{ color: 'var(--rec-text)', margin: 0 }}>{practice.error}</p></section>}
          {!editing && !live && player && sessions.find((x) => x.id === player.id) && (
            <SessionPlayer key={player.id} session={sessions.find((x) => x.id === player.id)!} seek={player.seek}
              marks={annotations.filter((a) => a.sessionId === player.id)} onClose={() => setPlayer(null)}
              onShowMark={(a) => { if (a.measure != null) showMeasure(a.measure); }} />
          )}
          {!editing && !live && (
            <section className="card">
              <h3>Sessions</h3>
              {sessions.length === 0 ? <p className="hint">No sessions yet. Press Start practice.</p> : (
                <ul className="sesslist" data-testid="sesslist">
                  {sessions.map((x) => {
                    const n = annotations.filter((a) => a.sessionId === x.id && a.status === 'approved').length;
                    const open = annotations.filter((a) => a.sessionId === x.id && a.status === 'proposed').length;
                    return (
                      <li key={x.id} data-testid="session" data-duration={x.duration.toFixed(1)} className={player?.id === x.id ? 'cur' : ''}>
                        <button className="btn small" data-testid="open-session" onClick={() => setPlayer({ id: x.id, seek: null })} aria-label="Play session">▶</button>
                        <span>{new Date(x.startedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>
                        <span className="hint" data-testid="session-meta">{fmt(x.duration)} · {n} mark{n === 1 ? '' : 's'}{open ? ` · ${open} to review` : ''}</span>
                        {x.recovered && <span className="badge warn" title="The tab closed mid-session; audio up to the last saved chunk was kept.">recovered</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}
          {score.detection.status === 'error' && (
            <section className="card"><h3>Detection failed</h3><p className="hint">{score.detection.error}</p>
              <button className="btn" onClick={() => doc && runDetection(score, doc)}>Try again</button></section>
          )}
        </aside>
      </div>
      {live && (
        <PopupQueue queue={queue} valid={valid} mock={mockExtract} onShow={showMeasure} onFocus={(a, ms) => { setGhost(a); setHighlight(ms); }}
          onApprove={(a) => decide(a, 'approved')} onReject={(a) => decide(a, 'rejected')} />
      )}
      {toast && <div className="toast" data-testid="toast">{toast}</div>}
    </>
  );
}
