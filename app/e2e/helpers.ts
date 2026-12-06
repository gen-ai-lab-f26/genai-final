import { expect, type Page } from '@playwright/test';
import path from 'path';

export const fx = (f: string) => path.resolve(__dirname, '../fixtures/scores', f);

/** Upload a fixture, wait for detection, accept the measures. Returns the score URL. */
export async function uploadReady(page: Page, file = 'etude-pickup-multirest-violin.pdf') {
  await page.goto('/');
  await page.getByTestId('upload').setInputFiles(fx(file));
  await page.waitForURL(/\/score\//);
  await page.getByTestId('measures-done').click({ timeout: 60_000 });
  return page.url();
}

/** Read a whole IndexedDB store from the page. */
export function idbAll<T = Record<string, unknown>>(page: Page, store: string): Promise<T[]> {
  return page.evaluate((store) => new Promise<T[]>((res, rej) => {
    const r = indexedDB.open('stand');
    r.onsuccess = () => {
      const q = r.result.transaction(store).objectStore(store).getAll();
      q.onsuccess = () => { res(q.result as T[]); r.result.close(); };
      q.onerror = () => rej(q.error);
    };
    r.onerror = () => rej(r.error);
  }), store);
}

/** Concatenate a session's stored chunks, decode them, and report duration and loudness. */
export function decodeSession(page: Page, sessionId: string) {
  return page.evaluate((sessionId) => new Promise<{ seconds: number; rms: number; chunks: number; bytes: number }>((res, rej) => {
    const r = indexedDB.open('stand');
    r.onsuccess = () => {
      const q = r.result.transaction('chunks').objectStore('chunks').index('bySession').getAll(sessionId);
      q.onsuccess = async () => {
        try {
          const chunks = (q.result as { seq: number; blob: Blob }[]).sort((a, b) => a.seq - b.seq);
          const blob = new Blob(chunks.map((c) => c.blob), { type: 'audio/webm' });
          const buf = await new AudioContext().decodeAudioData(await blob.arrayBuffer());
          const d = buf.getChannelData(0);
          let s = 0;
          for (let i = 0; i < d.length; i++) s += d[i] * d[i];
          res({ seconds: buf.duration, rms: Math.sqrt(s / d.length), chunks: chunks.length, bytes: blob.size });
        } catch (e) { rej(e); }
      };
    };
  }), sessionId);
}

export async function startPractice(page: Page) {
  await page.getByTestId('start').click();
  await expect(page.getByTestId('recbar')).toHaveAttribute('data-state', 'recording');
}
