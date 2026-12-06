/** Milestone 7: session list and player; markers on the timeline; tap a mark to play from that moment. */
import { expect, test, type Page } from '@playwright/test';
import { idbAll, startPractice, uploadReady } from './helpers';

const playerT = async (page: Page) => Number(await page.getByTestId('player-time').getAttribute('data-t'));
const audioState = (page: Page) => page.getByTestId('audio').evaluate((a: HTMLAudioElement) => ({ t: a.currentTime, paused: a.paused }));

test('sessions list, timeline markers, and jump-to-moment from a mark', async ({ page }) => {
  await uploadReady(page);
  await startPractice(page);
  const sayApprove = async (t: string) => {
    await page.getByTestId('mock-say').fill(t);
    await page.getByTestId('mock-say').press('Enter');
    await expect(page.getByTestId('popup')).toBeVisible();
    await page.keyboard.press('a');
    await expect(page.getByTestId('popup')).toBeHidden();
  };
  await page.waitForTimeout(5000);
  await sayApprove('bar twelve, third finger on the D');
  await page.waitForTimeout(6000);
  await sayApprove('bar thirty, down bow');
  await page.waitForTimeout(3000);
  await page.getByTestId('end').click();

  // list: date, duration, number of annotations
  const row = page.getByTestId('session');
  await expect(row).toHaveCount(1);
  await expect(page.getByTestId('session-meta')).toHaveText(/^0:1[3-6] · 2 marks$/);

  const anns = (await idbAll<{ t: number; type: string }>(page, 'annotations')).sort((a, b) => a.t - b.t);
  console.log('spoken at', anns.map((a) => `${a.type} ${a.t.toFixed(2)} s`).join(', '));

  // tap the fingering on the score: player opens and plays from ~3 s before it was said
  await page.locator('[data-testid=mark][data-type=fingering] .hit').click();
  await expect(page.getByTestId('player')).toBeVisible();
  await expect.poll(async () => (await audioState(page)).paused).toBe(false);
  const s1 = await audioState(page);
  console.log(`tap fingering -> audio at ${s1.t.toFixed(2)} s (expected ≈ ${(anns[0].t - 3).toFixed(2)})`);
  expect(Math.abs(s1.t - (anns[0].t - 3))).toBeLessThan(1);
  await page.waitForTimeout(1200);
  expect((await audioState(page)).t).toBeGreaterThan(s1.t + 0.5); // actually playing
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('mark-editor')).toBeHidden();

  // markers on the timeline at each spoken moment; clicking one seeks there
  const markers = page.getByTestId('marker');
  await expect(markers).toHaveCount(2);
  expect(Number(await markers.nth(1).getAttribute('data-t'))).toBeCloseTo(anns[1].t, 1);
  await markers.nth(1).click();
  await expect.poll(async () => Math.abs((await audioState(page)).t - (anns[1].t - 3)) < 1).toBe(true);
  console.log(`marker 2 -> audio at ${(await audioState(page)).t.toFixed(2)} s (expected ≈ ${(anns[1].t - 3).toFixed(2)}), player shows ${await playerT(page)}`);
  await expect(page.getByTestId('measure-highlight')).toHaveCount(1); // the mark's measure is shown on the score
  await page.screenshot({ path: 'test-results/m7-player.png' });
});
