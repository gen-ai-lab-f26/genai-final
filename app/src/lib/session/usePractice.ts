'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { appendTranscript, putAnnotation, putSession, updateSession } from '../db';
import type { ExtractRequest, ExtractResponse } from '../extract/types';
import { uid } from '../measures';
import { DeepgramStt } from '../stt/deepgram';
import { MockStt } from '../stt/mock';
import type { Stt } from '../stt/types';
import type { Annotation, Score, Session, TranscriptSegment } from '../types';
import { SessionRecorder } from './recorder';
import { keepAwake } from './wakelock';

export type PracticeState = 'idle' | 'starting' | 'recording' | 'paused' | 'stopping';

export type ExtractContext = Pick<ExtractRequest, 'structure' | 'onScreen' | 'previous'>;
export const WINDOW_S = 30; // transcript sent on each utterance end
export const MARK_WINDOW_S = 20; // "Mark this" looks back this far

/** Owns one live practice session: mic, recorder, wake lock, transcription and extraction. */
export function usePractice(score: Score | null | undefined, opts: { sttProvider: 'deepgram' | 'mock' | null; context: () => ExtractContext; onProposals: (a: Annotation[]) => void }) {
  const [state, setState] = useState<PracticeState>('idle');
  const [session, setSession] = useState<Session | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [saved, setSaved] = useState(0);
  const [wake, setWake] = useState<'on' | 'off' | 'unsupported'>('off');
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<SessionRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const releaseWake = useRef<(() => void) | null>(null);
  const stt = useRef<Stt | null>(null);
  const [transcript, setTranscript] = useState<TranscriptSegment[]>([]);
  const [interim, setInterim] = useState('');
  const [sttStatus, setSttStatus] = useState('');
  const [extractInfo, setExtractInfo] = useState<{ provider: string; ms?: number; dropped: number; error?: string } | null>(null);
  const segs = useRef<TranscriptSegment[]>([]);
  const processed = useRef(0); // segments before this index have been sent for extraction
  const inflight = useRef<Promise<void>>(Promise.resolve());
  const sessionRef = useRef<Session | null>(null);
  const seen = useRef(new Set<string>());
  const optsRef = useRef(opts);
  useEffect(() => { optsRef.current = opts; });
  const [sttProvider, setSttProvider] = useState<'deepgram' | 'mock' | null>(null);

  /** Send the recent transcript to /api/extract; store anything proposed as 'proposed' annotations. */
  const runExtraction = useCallback((forced: boolean) => {
    const job = async () => {
      const s = sessionRef.current;
      if (!s || !score) return;
      const now = rec.current?.elapsed() ?? 0;
      const all = segs.current;
      const win = all.filter((x) => x.t1 >= now - (forced ? MARK_WINDOW_S : WINDOW_S));
      const fresh = all.slice(processed.current);
      if (!forced && !fresh.length) return;
      // "Mark this" with nothing new: the newest utterance is what the musician means
      const newFrom = fresh[0]?.t0 ?? win.at(-1)?.t0 ?? now;
      processed.current = all.length;
      const body: ExtractRequest = { ...optsRef.current.context(), transcript: win, newFrom, forced };
      let r: ExtractResponse & { ms?: number };
      try {
        const res = await fetch('/api/extract', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
        r = await res.json();
      } catch (e) {
        setExtractInfo({ provider: '?', dropped: 0, error: (e as Error).message });
        return; // the recording carries on regardless
      }
      setExtractInfo({ provider: r.provider, ms: r.ms, dropped: r.dropped.length, error: r.error });
      // never re-propose something already proposed this session (same type, content and measure)
      const key = (p: { type: string; content: string; measure: number | null }) => `${p.type}|${p.content}|${p.measure}`;
      let props = r.proposals.filter((p) => !seen.current.has(key(p)));
      if (forced && !props.length) {
        // nothing recognisable: still give the musician a card to fill in
        const last = win.at(-1)?.text ?? '';
        props = [{ type: 'text', content: last, measure: null, measure_candidates: body.onScreen ? [body.onScreen.from, body.onScreen.from + 1, body.onScreen.from + 2] : [], beat_hint: null, spoken_quote: last, confidence: 0 }];
      }
      const anns: Annotation[] = props.map((p) => {
        const seg = win.find((x) => p.spoken_quote && x.text.toLowerCase().includes(p.spoken_quote.toLowerCase().slice(0, 20))) ?? win.at(-1);
        return {
          id: uid(), scoreId: score.id, sessionId: s.id, status: 'proposed', type: p.type, content: p.content,
          measure: p.measure, measureCandidates: p.measure_candidates?.length ? p.measure_candidates : undefined,
          beatHint: p.beat_hint ?? undefined, t: seg?.t0 ?? now, quote: p.spoken_quote, confidence: p.confidence, forced, createdAt: Date.now(),
        };
      });
      anns.forEach((a) => seen.current.add(key(a)));
      for (const a of anns) await putAnnotation(a); // stored as proposals: nothing is on the score yet
      if (anns.length) optsRef.current.onProposals(anns);
    };
    inflight.current = inflight.current.then(job, job);
    return inflight.current;
  }, [score]);

  useEffect(() => {
    if (state !== 'recording' && state !== 'paused') return;
    const t = setInterval(() => setElapsed(rec.current?.elapsed() ?? 0), 250);
    return () => clearInterval(t);
  }, [state]);

  const start = useCallback(async () => {
    if (!score || state !== 'idle') return;
    setError(null);
    setState('starting');
    try {
      const ms = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } });
      stream.current = ms;
      const s: Session = { id: uid(), scoreId: score.id, startedAt: Date.now(), duration: 0, mimeType: '', chunkCount: 0, transcript: [] };
      const r = new SessionRecorder(ms, s.id);
      s.mimeType = r.mimeType;
      await putSession(s); // the record exists before the first chunk
      r.onSaved = (t) => { setSaved(t); if (!r.pending) setError(null); };
      r.onError = (e) => setError(`Saving audio failed (${e.message}). The unsaved part is kept in memory and retried every few seconds — don't close the tab.`);
      rec.current = r;
      r.start();
      releaseWake.current = keepAwake(setWake);
      sessionRef.current = s;
      segs.current = [];
      processed.current = 0;
      seen.current = new Set();
      setTranscript([]);
      setInterim('');
      const ev = {
        onInterim: setInterim,
        onFinal: (seg: TranscriptSegment) => {
          segs.current = [...segs.current, seg];
          setTranscript(segs.current);
          setInterim('');
          appendTranscript(s.id, [seg]).catch(() => {});
        },
        onUtteranceEnd: () => { runExtraction(false); },
        onStatus: setSttStatus,
      };
      const engine: Stt = opts.sttProvider === 'deepgram' ? new DeepgramStt(ev) : new MockStt(ev);
      await updateSession(s.id, (x) => ({ ...x, sttProvider: engine.provider }));
      stt.current = engine;
      setSttProvider(engine.provider);
      // transcription is best effort: if it fails the session keeps recording
      engine.start(ms, () => r.elapsed()).catch((e) => setSttStatus(`not transcribing: ${e.message}`));
      setSession(s);
      setElapsed(0);
      setSaved(0);
      setState('recording');
    } catch (e) {
      setError(`Couldn't start the microphone: ${(e as Error).message}`);
      setState('idle');
    }
  }, [score, state, opts.sttProvider, runExtraction]);

  const pause = useCallback(() => { rec.current?.pause(); stt.current?.pause(); setState('paused'); }, []);
  const resume = useCallback(() => { rec.current?.resume(); stt.current?.resume(); setState('recording'); }, []);
  /** "Mark this": extraction on the last ~20 s with no confidence threshold. */
  const markThis = useCallback(() => {
    if (interim) {
      const now = rec.current?.elapsed() ?? 0;
      segs.current = [...segs.current, { t0: Math.max(0, now - 3), t1: now, text: interim }];
    }
    return runExtraction(true);
  }, [interim, runExtraction]);
  /** Mock STT only: treat typed text as a spoken utterance. */
  const say = useCallback((text: string) => { (stt.current as MockStt | null)?.say?.(text); }, []);

  const stop = useCallback(async () => {
    const r = rec.current;
    if (!r || !session) return null;
    setState('stopping');
    stt.current?.stop();
    stt.current = null;
    const duration = await r.stop();
    await inflight.current; // let a running extraction land its proposals
    stream.current?.getTracks().forEach((t) => t.stop());
    releaseWake.current?.();
    await updateSession(session.id, (s) => ({ ...s, endedAt: Date.now(), duration: Math.max(s.duration, duration) }));
    rec.current = null;
    sessionRef.current = null;
    const done = session;
    setSession(null);
    setState('idle');
    return done;
  }, [session]);

  // warn before closing the tab mid-session (audio up to the last chunk is safe regardless)
  useEffect(() => {
    if (state === 'idle') return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [state]);

  return { state, session, elapsed, saved, wake, error, start, pause, resume, stop, transcript, interim, sttStatus, extractInfo, markThis, say, sttProvider: sttProvider ?? opts.sttProvider };
}

export const fmt = (s: number) => {
  const m = Math.floor(s / 60), r = Math.floor(s % 60);
  return `${m}:${String(r).padStart(2, '0')}`;
};
