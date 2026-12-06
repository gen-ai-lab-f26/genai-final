/** A failed chunk write is kept and retried, in order; nothing is dropped. */
import { describe, expect, it, vi } from 'vitest';

const stored: number[] = [];
let failNext = 0;
vi.mock('@/lib/db', () => ({
  appendChunk: vi.fn(async (c: { seq: number }) => {
    if (failNext > 0) { failNext--; throw new Error('QuotaExceededError'); }
    stored.push(c.seq);
  }),
}));

class FakeRecorder extends EventTarget {
  state = 'inactive';
  mimeType = 'audio/webm;codecs=opus';
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onerror = null;
  static isTypeSupported = () => true;
  start() { this.state = 'recording'; }
  emit() { this.ondataavailable?.({ data: new Blob(['x']) }); }
  requestData() {}
  pause() {}
  stop() { this.state = 'inactive'; this.emit(); this.dispatchEvent(new Event('stop')); }
}
vi.stubGlobal('MediaRecorder', FakeRecorder);

describe('SessionRecorder', () => {
  it('retries failed writes and keeps chunk order', async () => {
    const { SessionRecorder } = await import('@/lib/session/recorder');
    const r = new SessionRecorder({} as MediaStream, 's1');
    const errors: string[] = [];
    r.onError = (e) => errors.push(e.message);
    r.start();
    const rec = (r as unknown as { rec: FakeRecorder }).rec;
    rec.emit(); // seq 0 ok
    await new Promise((res) => setTimeout(res, 0));
    failNext = 2;
    rec.emit(); // seq 1 fails
    await new Promise((res) => setTimeout(res, 0));
    expect(r.pending).toBe(1);
    rec.emit(); // seq 2: retry of 1 fails again, 2 waits behind it
    await new Promise((res) => setTimeout(res, 0));
    expect(r.pending).toBe(2);
    await r.stop(); // seq 3 + final flush
    expect(stored).toEqual([0, 1, 2, 3]);
    expect(r.pending).toBe(0);
    expect(errors).toHaveLength(2);
  });
});
