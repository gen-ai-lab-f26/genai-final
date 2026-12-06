'use client';
/**
 * Records a practice session into IndexedDB as it happens. MediaRecorder emits a
 * chunk every CHUNK_MS; each chunk is written straight away (with the session's
 * running duration in the same transaction), so a crash or a killed tab loses at
 * most the chunk in flight. Nothing here touches the network.
 */
import { appendChunk } from '../db';
import type { AudioChunk } from '../types';

export const CHUNK_MS = 3000;

export function pickMime() {
  for (const m of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/ogg;codecs=opus']) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) return m;
  }
  return '';
}

export class SessionRecorder {
  private rec: MediaRecorder;
  private seq = 0;
  private activeMs = 0;
  private since: number | null = null;
  private writes: Promise<void> = Promise.resolve();
  private unsaved: AudioChunk[] = []; // chunks whose write failed: kept in memory, retried with the next one
  onError?: (e: Error) => void;
  onSaved?: (seconds: number) => void;
  readonly mimeType: string;

  constructor(stream: MediaStream, private sessionId: string) {
    const mimeType = pickMime();
    this.rec = new MediaRecorder(stream, mimeType ? { mimeType, audioBitsPerSecond: 48000 } : undefined);
    this.mimeType = this.rec.mimeType || mimeType || 'audio/webm';
    this.rec.ondataavailable = (e) => {
      if (!e.data.size) return;
      this.unsaved.push({ sessionId: this.sessionId, seq: this.seq++, blob: e.data, t: this.elapsed() });
      // serialise writes so chunks land in order even if one transaction is slow
      this.writes = this.writes.then(() => this.flush());
    };
    this.rec.onerror = (e) => this.onError?.(new Error(String((e as ErrorEvent).message ?? 'recorder error')));
  }

  private async flush() {
    while (this.unsaved.length) {
      const c = this.unsaved[0];
      try {
        await appendChunk(c);
      } catch (err) {
        this.onError?.(err as Error); // keep it; the next chunk (or stop) retries
        return;
      }
      this.unsaved.shift();
      this.onSaved?.(c.t);
    }
  }
  get pending() { return this.unsaved.length; }

  /** Seconds of audio recorded so far (pauses excluded). */
  elapsed() { return (this.activeMs + (this.since != null ? performance.now() - this.since : 0)) / 1000; }
  get state() { return this.rec.state; }

  start() { this.rec.start(CHUNK_MS); this.since = performance.now(); }
  pause() {
    if (this.rec.state !== 'recording') return;
    this.rec.requestData();
    this.rec.pause();
    this.activeMs += performance.now() - (this.since ?? performance.now());
    this.since = null;
  }
  resume() { if (this.rec.state === 'paused') { this.rec.resume(); this.since = performance.now(); } }

  /** Flush the last chunk and wait until everything is stored. */
  async stop() {
    if (this.rec.state !== 'inactive') {
      const stopped = new Promise<void>((r) => this.rec.addEventListener('stop', () => r(), { once: true }));
      if (this.since != null) { this.activeMs += performance.now() - this.since; this.since = null; }
      this.rec.stop();
      await stopped;
    }
    await this.writes;
    await this.flush(); // one last try for anything that failed earlier
    return this.elapsed();
  }
}
