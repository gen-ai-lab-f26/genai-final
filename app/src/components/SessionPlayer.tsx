'use client';
import { useEffect, useRef, useState } from 'react';
import { getAudio } from '@/lib/db';
import { TYPE_COLOR, TYPE_LABEL } from '@/lib/glyphs';
import { fmt } from '@/lib/session/usePractice';
import type { Annotation, Session } from '@/lib/types';

export const LEAD_S = 3; // playback starts this long before the spoken moment

interface Props {
  session: Session;
  marks: Annotation[]; // this session's annotations (approved and still proposed)
  seek?: { t: number; n: number } | null; // request to play from t (n changes per request)
  onClose: () => void;
  onShowMark?: (a: Annotation) => void;
}

/** Plays a stored session; markers on the timeline at each annotation's spoken moment. */
export function SessionPlayer({ session, marks, seek, onClose, onShowMark }: Props) {
  const audio = useRef<HTMLAudioElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const [playing, setPlaying] = useState(false);
  const dur = Math.max(session.duration, 0.1);

  useEffect(() => {
    let u: string | null = null;
    getAudio(session.id, session.mimeType).then((b) => { u = URL.createObjectURL(b); setUrl(u); });
    return () => { if (u) URL.revokeObjectURL(u); };
  }, [session.id, session.mimeType]);

  const playFrom = async (t: number) => {
    const a = audio.current;
    if (!a) return;
    const target = Math.max(0, Math.min(dur - 0.05, t));
    if (a.readyState < 1) await new Promise((r) => a.addEventListener('loadedmetadata', r, { once: true }));
    a.currentTime = target;
    setNow(target);
    await a.play().catch(() => {});
  };

  useEffect(() => { if (seek && url) playFrom(seek.t - LEAD_S); }, [seek?.n, url]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = marks.filter((m) => m.t != null && m.status !== 'rejected').sort((a, b) => a.t! - b.t!);
  return (
    <section className="card" data-testid="player">
      <div className="row" style={{ marginBottom: 4 }}>
        <h3 style={{ margin: 0 }}>Session {new Date(session.startedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</h3>
        <span className="spacer" />
        <button className="btn small" onClick={onClose} aria-label="Close player">×</button>
      </div>
      {url && (
        <audio ref={audio} src={url} preload="auto" data-testid="audio"
          onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
      )}
      <div className="row">
        <button className="btn small" data-testid="play" disabled={!url} onClick={() => (playing ? audio.current?.pause() : playFrom(now >= dur - 0.1 ? 0 : now))}>{playing ? '❚❚ Pause' : '▶ Play'}</button>
        <span className="hint" data-testid="player-time" data-t={now.toFixed(2)}>{fmt(now)} / {fmt(dur)}</span>
        {session.recovered && <span className="badge warn">recovered</span>}
      </div>
      <div className="timeline" data-testid="timeline"
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); playFrom(((e.clientX - r.left) / r.width) * dur); }}>
        <div className="prog" style={{ width: `${Math.min(100, (now / dur) * 100)}%` }} />
        {shown.map((m) => (
          <button key={m.id} className="tick" data-testid="marker" data-t={m.t!.toFixed(2)}
            title={`${TYPE_LABEL[m.type]} ${m.content}${m.measure != null ? `, m. ${m.measure}` : ''} at ${fmt(m.t!)}${m.status === 'proposed' ? ' (not approved yet)' : ''}`}
            style={{ left: `${(m.t! / dur) * 100}%`, background: TYPE_COLOR[m.type], opacity: m.status === 'proposed' ? 0.45 : 1 }}
            onClick={(e) => { e.stopPropagation(); playFrom(m.t! - LEAD_S); onShowMark?.(m); }} />
        ))}
      </div>
      <div className="transcript">
        {session.transcript.length === 0 && <p className="hint">{session.sttProvider === 'mock' ? 'No transcript (speech-to-text was mocked; only typed lines are kept).' : 'No speech transcribed.'}</p>}
        {session.transcript.map((s, i) => (
          <p key={i} style={{ cursor: 'pointer', fontWeight: now >= s.t0 && now < s.t1 + 0.5 ? 600 : undefined }} onClick={() => playFrom(s.t0 - 1)}>
            <span className="t">{fmt(s.t0)}</span>{s.text}
          </p>
        ))}
      </div>
    </section>
  );
}
