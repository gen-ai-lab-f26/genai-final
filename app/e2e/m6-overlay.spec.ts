/** Milestone 6: approved marks drawn on the score, placed per type, draggable within the measure, editable. */
import { expect, test, type Page } from '@playwright/test';
import { idbAll, startPractice, uploadReady } from './helpers';

const box = async (page: Page, sel: string) => (await page.locator(sel).first().boundingBox())!;
/** A measure's box and a mark's baseline anchor, both as fractions of the page. */
async function measureBox(page: Page, n: number) {
  // one synchronous read so a scroll in between can't skew it
  return page.evaluate((n) => {
    const pg = document.querySelector('.page')!.getBoundingClientRect();
    const b = document.querySelector(`.page div[data-measure="${n}"]`)!.getBoundingClientRect();
    return { x: (b.x - pg.x) / pg.width, y: (b.y - pg.y) / pg.height, w: b.width / pg.width, h: b.height / pg.height };
  }, n);
}
async function at(page: Page, sel: string) {
  const el = page.locator(sel).first();
  return { x: Number(await el.getAttribute('data-x')), y: Number(await el.getAttribute('data-y')) };
}

test('marks are drawn where the spec puts them, can be dragged and edited, and persist', async ({ page }) => {
  await uploadReady(page);
  await startPractice(page);
  const say = async (t: string) => {
    await page.getByTestId('mock-say').fill(t);
    await page.getByTestId('mock-say').press('Enter');
    await expect(page.getByTestId('popup')).toBeVisible();
  };
  await say('bar thirty, third finger on the D');
  await expect(page.getByTestId('ghost-mark')).toHaveCount(1); // shown as it would be drawn, before approval
  await expect(page.getByTestId('mark')).toHaveCount(0); // ...but not on the score
  const approve = async () => { await page.keyboard.press('a'); await expect(page.getByTestId('popup')).toBeHidden(); };
  await approve();
  await say('make bar thirty pianissimo');
  await approve();
  await say('bar thirty, write listen to the cello');
  await approve();
  await say('up-bow at the pickup to bar thirty-two'); // beat_hint "pickup" -> right end of m.31
  await approve();
  await say('bar thirty-one, down bow');
  await approve();
  await page.getByTestId('end').click();

  await expect(page.getByTestId('mark')).toHaveCount(5);
  const m30 = await measureBox(page, 30);
  const m31 = await measureBox(page, 31);
  const fing = await at(page, '[data-testid=mark][data-type=fingering]');
  const dyn = await at(page, '[data-testid=mark][data-type=dynamic]');
  const txt = await at(page, '[data-testid=mark][data-type=text]');
  // fingering above the staff (baseline above the top line), dynamic below the bottom line, text above the fingering row
  expect(fing.y).toBeLessThan(m30.y);
  expect(dyn.y).toBeGreaterThan(m30.y + m30.h);
  expect(txt.y).toBeLessThan(fing.y);
  for (const b of [fing, dyn, txt]) { expect(b.x).toBeGreaterThanOrEqual(m30.x); expect(b.x).toBeLessThan(m30.x + m30.w); }
  // beat hint: the pickup up-bow sits in the right part of m.31, the unhinted down-bow at its start
  const bows = page.locator('[data-testid=mark][data-type=bowing]');
  const xs = [Number(await bows.nth(0).getAttribute('data-x')), Number(await bows.nth(1).getAttribute('data-x'))].sort();
  expect(xs[1]).toBeGreaterThan(m31.x + m31.w * 0.6);
  expect(xs[0]).toBeLessThan(m31.x + m31.w * 0.3);
  const px = (await box(page, '.page [data-measure="30"]'));
  await page.screenshot({ path: 'test-results/m6-marks.png', clip: { x: px.x - 60, y: px.y - 70, width: 560, height: 170 } });
  const fingPx = await box(page, '[data-testid=mark][data-type=fingering] .hit');

  // drag the fingering far to the right: it stops at the measure's right edge
  const f = page.locator('[data-testid=mark][data-type=fingering] .hit');
  await page.mouse.move(fingPx.x + fingPx.width / 2, fingPx.y + fingPx.height / 2);
  await page.mouse.down();
  await page.mouse.move(fingPx.x + 400, fingPx.y + fingPx.height / 2, { steps: 8 });
  await page.mouse.up();
  const moved = await at(page, '[data-testid=mark][data-type=fingering]');
  expect(moved.x).toBeGreaterThan(fing.x + 0.01); // moved right...
  expect(moved.x).toBeLessThan(m30.x + m30.w); // clamped inside its measure

  // click to edit: change 3 -> 2
  await f.click();
  await page.getByTestId('mark-content').fill('2 on A');
  await page.getByTestId('mark-save').click();
  await expect(page.getByTestId('mark-editor')).toBeHidden();
  await expect.poll(async () => (await idbAll<{ type: string; content: string }>(page, 'annotations')).find((a) => a.type === 'fingering')?.content).toBe('2 on A');
  await expect(page.locator('[data-testid=mark][data-type=fingering]')).toHaveAttribute('data-measure', '30');

  await page.reload();
  await expect(page.getByTestId('mark')).toHaveCount(5);
  const after = await at(page, '[data-testid=mark][data-type=fingering]');
  expect(Math.abs(after.x - moved.x)).toBeLessThan(0.002); // offset persisted
  await page.locator('[data-testid=mark][data-type=fingering] .hit').click();
  await expect(page.getByTestId('mark-content')).toHaveValue('2 on A');
  await page.getByTestId('mark-delete').click();
  await expect(page.getByTestId('mark')).toHaveCount(4);
});
