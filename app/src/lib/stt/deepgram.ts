'use client';
/**
 * Deepgram live transcription straight from the browser, authenticated with a
 * short-lived token minted by /api/stt/token (the API key never reaches the client).
 * Audio goes as WebM/Opus from a second MediaRecorder on the same stream; the
 * session recording does not depend on this socket at all.
 */
import { KEYTERMS, type Stt, type SttEvents } from './types';

const PARAMS = new URLSearchParams({
  model: 'nova-3', language: 'en', smart_format: 'true', interim_results: 'true',
  utterance_end_ms: '1200', vad_events: 'true', endpointing: '400', numerals: 'false',
});
KEYTERMS.forEach((k) => PARAMS.append('keyterm', k));

export class DeepgramStt implements Stt {
  readonly provider = 'deepgram' as const;
  private ws: WebSocket | null = null;
  private rec: MediaRecorder | null = null;
  private keepAlive: ReturnType<typeof setInterval> | null = null;
  private offset = 0; // session time at which the current socket's audio starts
  private stopped = false;
  private paused = false;
  private stream!: MediaStream;
  private clock!: () => number;

  constructor(private ev: SttEvents) {}

  async start(stream: MediaStream, clock: () => number) {
    this.stream = stream;
    this.clock = clock;
    await this.connect();
  }

  private async connect() {
    const r = await fetch('/api/stt/token', { method: 'POST' });
    const j = await r.json();
    if (!j.token) throw new Error(j.error ?? 'no speech-to-text token');
    this.offset = this.clock();
    const ws = new WebSocket(`wss://api.deepgram.com/v1/listen?${PARAMS}`, ['bearer', j.token]);
    this.ws = ws;
    ws.onopen = () => {
      this.ev.onStatus('listening');
      const rec = new MediaRecorder(this.stream, { mimeType: 'audio/webm;codecs=opus' });
      rec.ondataavailable = (e) => { if (e.data.size && ws.readyState === WebSocket.OPEN && !this.paused) ws.send(e.data); };
      rec.start(250);
      this.rec = rec;
      this.keepAlive = setInterval(() => { if (this.paused && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'KeepAlive' })); }, 5000);
    };
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data as string);
      if (d.type === 'Results') {
        const text: string = d.channel?.alternatives?.[0]?.transcript ?? '';
        if (!text) return;
        if (d.is_final) this.ev.onFinal({ t0: this.offset + d.start, t1: this.offset + d.start + d.duration, text });
        else this.ev.onInterim(text);
        if (d.speech_final) this.ev.onUtteranceEnd();
      } else if (d.type === 'UtteranceEnd') this.ev.onUtteranceEnd();
    };
    ws.onclose = () => {
      this.cleanup();
      if (this.stopped) return;
      // tokens are short-lived, sockets drop: reconnect with a fresh token, keep recording regardless
      this.ev.onStatus('reconnecting');
      setTimeout(() => this.connect().catch((e) => this.ev.onStatus(`offline: ${e.message}`)), 1000);
    };
    ws.onerror = () => this.ev.onStatus('connection error');
  }

  private cleanup() {
    if (this.keepAlive) clearInterval(this.keepAlive);
    if (this.rec && this.rec.state !== 'inactive') this.rec.stop();
    this.rec = null;
  }

  pause() { this.paused = true; this.rec?.pause(); }
  resume() { this.paused = false; this.rec?.resume(); }
  stop() {
    this.stopped = true;
    this.cleanup();
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ type: 'CloseStream' }));
    this.ws?.close();
  }
}
