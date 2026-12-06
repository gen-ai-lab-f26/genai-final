'use client';
import { fmt, type PracticeState } from '@/lib/session/usePractice';
import type { ReactNode } from 'react';

interface Props {
  state: PracticeState;
  elapsed: number;
  saved: number;
  wake: 'on' | 'off' | 'unsupported';
  onPause: () => void;
  onResume: () => void;
  onEnd: () => void;
  onMark?: () => void;
  children?: ReactNode; // live transcript / STT status
}

/** Slim top bar during a session: time, recording indicator, Mark this, Pause, End. */
export function PracticeBar({ state, elapsed, saved, wake, onPause, onResume, onEnd, onMark, children }: Props) {
  const paused = state === 'paused';
  return (
    <div className={`recbar${paused ? ' paused' : ''}`} data-testid="recbar" data-state={state}>
      {!paused && <span className="pulse" />}
      <span className="time" data-testid="elapsed">{fmt(elapsed)}</span>
      <span style={{ fontSize: 12, opacity: 0.85 }} data-testid="saved" data-saved={saved.toFixed(1)}>
        {paused ? 'Paused' : 'Recording'} · saved to {fmt(saved)}
        {wake === 'on' ? ' · screen kept awake' : wake === 'unsupported' ? ' · keep the screen on yourself (no Wake Lock here)' : ' · screen may sleep'}
      </span>
      <span className="spacer" />
      {children}
      {onMark && <button className="btn mark" data-testid="mark-this" onClick={onMark} title="Shortcut: M">Mark this</button>}
      {paused ? <button className="btn" onClick={onResume}>Resume</button> : <button className="btn" data-testid="pause" onClick={onPause} disabled={state !== 'recording'}>Pause</button>}
      <button className="btn" data-testid="end" onClick={onEnd} disabled={state === 'stopping'}>End</button>
    </div>
  );
}
