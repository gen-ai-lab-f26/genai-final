'use client';
import { useEffect, useRef, useState } from 'react';
import { fmt } from '@/lib/session/usePractice';
import type { TranscriptSegment } from '@/lib/types';

interface Props {
  ready: boolean; // the speech engine is running
  sttProvider: 'deepgram' | 'mock' | null;
  sttStatus: string;
  transcript: TranscriptSegment[];
  interim: string;
  extractInfo: { provider: string; ms?: number; dropped: number; error?: string } | null;
  onSay: (text: string) => void;
}

/** Side panel during a session: what the AI heard, and (mock only) a box to type speech. */
export function LivePanel({ ready, sttProvider, sttStatus, transcript, interim, extractInfo, onSay }: Props) {
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [transcript.length, interim]);
  return (
    <section className="card" data-testid="live">
      <h3>Listening <span className="badge ai">AI</span></h3>
      <div className="row hint" style={{ marginBottom: 6 }}>
        Speech: {sttProvider === 'mock' ? <span className="badge mock">mock</span> : <span className="badge ok">Deepgram</span>} {sttStatus}
      </div>
      <div className="row hint">
        Annotations: {extractInfo?.provider === 'claude' ? <span className="badge ai">Claude</span> : <span className="badge mock">mock rules</span>}
        {extractInfo && !extractInfo.error && <span>last check {extractInfo.ms ?? '?'} ms{extractInfo.dropped ? `, ${extractInfo.dropped} low-confidence ignored` : ''}</span>}
        {extractInfo?.error && <span style={{ color: 'var(--rec-text)' }}>extraction failed ({extractInfo.error}); recording unaffected</span>}
      </div>
      {sttProvider === 'mock' && (
        <form className="row" style={{ margin: '10px 0 4px' }} onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) { onSay(text.trim()); setText(''); }
          (document.activeElement as HTMLElement | null)?.blur(); // like speaking: hands free for the shortcuts
        }}>
          <input data-testid="mock-say" value={text} disabled={!ready} onChange={(e) => setText(e.target.value)} placeholder="Type what you'd say out loud…"
            style={{ flex: 1, font: 'inherit', color: 'inherit', background: 'rgba(255,255,255,.08)', border: '1px dashed var(--warn)', borderRadius: 2, padding: '5px 8px' }}
            onKeyDown={(e) => e.stopPropagation()} />
          <button className="btn small" type="submit">Say</button>
        </form>
      )}
      <div className="transcript" data-testid="transcript">
        {transcript.length === 0 && !interim && <p className="hint">Nothing heard yet.</p>}
        {transcript.map((s, i) => <p key={i}><span className="t">{fmt(s.t0)}</span>{s.text}</p>)}
        {interim && <p style={{ opacity: 0.6 }}>{interim}…</p>}
        <div ref={end} />
      </div>
    </section>
  );
}
