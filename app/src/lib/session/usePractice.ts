'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { putSession, updateSession } from '../db';
import { uid } from '../measures';
import type { Score, Session } from '../types';
import { SessionRecorder } from './recorder';
import { keepAwake } from './wakelock';

export type PracticeState = 'idle' | 'starting' | 'recording' | 'paused' | 'stopping';

/** Owns one live practice session: mic, recorder, wake lock. */
export function usePractice(score: Score | null | undefined) {
  const [state, setState] = useState<PracticeState>('idle');
  const [session, setSession] = useState<Session | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [saved, setSaved] = useState(0);
  const [wake, setWake] = useState<'on' | 'off' | 'unsupported'>('off');
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<SessionRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const releaseWake = useRef<(() => void) | null>(null);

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
      r.onSaved = (t) => setSaved(t);
      r.onError = (e) => setError(`Saving audio failed: ${e.message}. Recording continues in memory; don't close the tab.`);
      rec.current = r;
      r.start();
      releaseWake.current = keepAwake(setWake);
      setSession(s);
      setElapsed(0);
      setSaved(0);
      setState('recording');
    } catch (e) {
      setError(`Couldn't start the microphone: ${(e as Error).message}`);
      setState('idle');
    }
  }, [score, state]);

  const pause = useCallback(() => { rec.current?.pause(); setState('paused'); }, []);
  const resume = useCallback(() => { rec.current?.resume(); setState('recording'); }, []);

  const stop = useCallback(async () => {
    const r = rec.current;
    if (!r || !session) return null;
    setState('stopping');
    const duration = await r.stop();
    stream.current?.getTracks().forEach((t) => t.stop());
    releaseWake.current?.();
    await updateSession(session.id, (s) => ({ ...s, endedAt: Date.now(), duration: Math.max(s.duration, duration) }));
    rec.current = null;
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

  return { state, session, elapsed, saved, wake, error, start, pause, resume, stop, recorder: rec };
}

export const fmt = (s: number) => {
  const m = Math.floor(s / 60), r = Math.floor(s % 60);
  return `${m}:${String(r).padStart(2, '0')}`;
};
