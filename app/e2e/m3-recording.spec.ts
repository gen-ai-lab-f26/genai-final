/** Milestone 3: chunked recording into IndexedDB, Wake Lock, and surviving a killed tab. */
import { chromium, expect, test } from '@playwright/test';
import { execSync } from 'child_process';
import { decodeSession, idbAll, startPractice, uploadReady } from './helpers';

test('a session records the (fake) microphone into stored chunks, holding a wake lock', async ({ page }) => {
  // Headless Chromium refuses real screen wake locks, so stand in a recording fake to check the calls.
  await page.addInitScript(() => {
    const w = window as unknown as { __wake: { requested: number; released: number } };
    w.__wake = { requested: 0, released: 0 };
    Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => {
      w.__wake.requested++;
      const t = new EventTarget() as EventTarget & { release: () => Promise<void> };
      t.release = async () => { w.__wake.released++; };
      return t;
    } } });
  });
  await uploadReady(page);
  await startPractice(page);
  await expect(page.getByTestId('saved')).toContainText('screen kept awake');
  await page.waitForTimeout(10_500);
  await page.getByTestId('end').click();
  await expect(page.getByTestId('recbar')).toBeHidden();
  expect(await page.evaluate(() => (window as unknown as { __wake: object }).__wake)).toEqual({ requested: 1, released: 1 });
  const [s] = await idbAll<{ id: string; duration: number; endedAt?: number; chunkCount: number }>(page, 'sessions');
  expect(s.endedAt).toBeTruthy();
  expect(s.duration).toBeGreaterThan(10);
  const a = await decodeSession(page, s.id);
  console.log(`recorded ${s.duration.toFixed(1)} s in ${a.chunks} chunks (${a.bytes} bytes); decodes to ${a.seconds.toFixed(1)} s, RMS ${a.rms.toFixed(3)}`);
  expect(a.chunks).toBeGreaterThanOrEqual(4); // 3 s timeslice
  expect(a.seconds).toBeGreaterThan(9.5);
  expect(a.rms).toBeGreaterThan(0.01); // it's the fixture WAV, not silence
  await expect(page.getByTestId('session')).toHaveCount(1);
});

test('killing the browser mid-session loses no more than a few seconds', async ({ baseURL }, testInfo) => {
  // A persistent profile so the relaunched browser sees the same IndexedDB; SIGKILL means
  // no unload handlers, no final dataavailable, no chance to flush anything.
  const dir = testInfo.outputPath('profile');
  const opts = { ...testInfo.project.use, baseURL, args: testInfo.project.use.launchOptions?.args } as Parameters<typeof chromium.launchPersistentContext>[1];
  let ctx = await chromium.launchPersistentContext(dir, opts);
  let page = ctx.pages()[0] ?? (await ctx.newPage());
  const url = await uploadReady(page);
  await startPractice(page);
  const t0 = Date.now();
  await page.waitForTimeout(13_000);
  const shown = await page.getByTestId('elapsed').textContent();
  const elapsedAtKill = (Date.now() - t0) / 1000;
  // pgrep + pkill rather than `pkill -e`: BSD/macOS pkill has no -e (echo) flag.
  const pattern = `[u]ser-data-dir=${dir}`;
  const killed = execSync(`pgrep -f -- "${pattern}" || true`).toString().split("\n").filter(Boolean).length;
  execSync(`pkill -9 -f -- "${pattern}" || true`);
  expect(killed).toBeGreaterThan(0);
  console.log(`SIGKILLed ${killed} browser processes`); // every process of that browser, like a crash

  await ctx.close().catch(() => {});

  ctx = await chromium.launchPersistentContext(dir, opts);
  page = ctx.pages()[0] ?? (await ctx.newPage());
  await page.goto(url);
  await expect(page.getByTestId('toast')).toContainText(/Recovered 1 session/);
  await expect(page.getByTestId('session')).toHaveCount(1);
  await expect(page.getByTestId('session')).toContainText('recovered');
  const [s] = await idbAll<{ id: string; duration: number; recovered?: boolean }>(page, 'sessions');
  const a = await decodeSession(page, s.id);
  const lost = elapsedAtKill - s.duration;
  console.log(`killed at ${elapsedAtKill.toFixed(1)} s (bar showed ${shown}); stored ${s.duration.toFixed(1)} s in ${a.chunks} chunks, decodes to ${a.seconds.toFixed(1)} s; lost ${lost.toFixed(1)} s`);
  expect(s.recovered).toBe(true);
  expect(lost).toBeLessThanOrEqual(3.5);
  expect(a.seconds).toBeGreaterThan(elapsedAtKill - 3.5);
  expect(a.rms).toBeGreaterThan(0.01);
  await ctx.close();
});

