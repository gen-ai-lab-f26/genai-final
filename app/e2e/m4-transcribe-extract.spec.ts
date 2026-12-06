/** Milestone 4: transcript → /api/extract → proposals (stored as proposals only). Mock STT + mock extractor. */
import { expect, test } from '@playwright/test';
import { idbAll, startPractice, uploadReady } from './helpers';

test('token route never exposes a key; mock is explicit', async ({ request }) => {
  const r = await (await request.post('/api/stt/token')).json();
  expect(r).toEqual({ provider: 'mock' });
});

test('spoken instructions become proposals, negatives do not', async ({ page }) => {
  await uploadReady(page);
  await startPractice(page);
  await expect(page.getByTestId('live')).toContainText('mock');
  const say = async (t: string) => { await page.getByTestId('mock-say').fill(t); await page.getByTestId('mock-say').press('Enter'); };

  await say('one, two, three, four');
  await say('ugh, again');
  await expect(page.getByTestId('transcript')).toContainText('ugh, again');
  await page.waitForTimeout(800);
  expect(await idbAll(page, 'annotations')).toHaveLength(0);

  await say('bar twelve, third finger on the D');
  await expect.poll(async () => (await idbAll(page, 'annotations')).length).toBe(1);
  const [a] = await idbAll<{ status: string; measure: number; type: string; content: string; t: number; quote: string }>(page, 'annotations');
  expect(a).toMatchObject({ status: 'proposed', measure: 12, type: 'fingering', content: '3 on D' });
  expect(a.t).toBeGreaterThan(0);

  await page.getByTestId('end').click();
  const [s] = await idbAll<{ transcript: { text: string }[]; sttProvider: string }>(page, 'sessions');
  expect(s.sttProvider).toBe('mock');
  expect(s.transcript.map((x) => x.text)).toEqual(['one, two, three, four', 'ugh, again', 'bar twelve, third finger on the D']);
});
