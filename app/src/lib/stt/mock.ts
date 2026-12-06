'use client';
/**
 * MOCK speech-to-text, used when the server has no DEEPGRAM_API_KEY. It does not
 * listen: the practice panel shows a text box, and what you type there is treated
 * exactly like a finished utterance from the recogniser.
 */
import type { Stt, SttEvents } from './types';

export class MockStt implements Stt {
  readonly provider = 'mock' as const;
  private clock: () => number = () => 0;
  private lastT1 = 0;
  constructor(private ev: SttEvents) {}
  async start(_stream: MediaStream, clock: () => number) { this.clock = clock; this.ev.onStatus('mock: type what you would say'); }
  pause() {}
  resume() {}
  stop() {}
  /** Simulate an utterance that ends now; roughly 2.5 words per second of speech. */
  say(text: string) {
    const t1 = this.clock();
    const dur = Math.max(0.8, text.split(/\s+/).length / 2.5);
    const t0 = Math.max(this.lastT1, t1 - dur);
    this.lastT1 = t1;
    this.ev.onFinal({ t0, t1, text });
    this.ev.onUtteranceEnd();
  }
}
