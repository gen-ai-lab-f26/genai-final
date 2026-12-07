/** Milestone 2: in-browser detection on fixtures, flagged systems highlighted, and every correction tool. */
import { expect, test, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'fs';
import path from 'path';

const fx = (f: string) => path.resolve(__dirname, '../fixtures/scores', f);
const expected = JSON.parse(readFileSync(fx('expected.json'), 'utf8'));

async function upload(page: Page, file: string) {
  await page.goto('/');
  await page.getByTestId('upload').setInputFiles(fx(file));
  await page.waitForURL(/\/score\//);
  await expect(page.getByTestId('measures-done')).toBeVisible({ timeout: 60_000 });
}
const numbers = (page: Page) => page.getByTestId('mbox').evaluateAll((els) => els.map((e) => Number((e as HTMLElement).dataset.measure)));

test('browser detection matches the hand count on the etude and the edit tools work', async ({ page }) => {
  await upload(page, 'etude-pickup-multirest-violin.pdf');
  const exp = expected['etude-pickup-multirest-violin'].pages[0];
  await expect(page.getByTestId('mbox')).toHaveCount(exp.boxes);
  await expect(page.getByTestId('vision-mock')).toBeVisible(); // counting-only numbering is announced
  let ns = await numbers(page);
  expect(ns[0]).toBe(1);

  // mark as pickup: first box becomes 0 and everything shifts down
  await page.locator('[data-testid=mbox]').first().click();
  await page.getByTestId('pickup').click();
  ns = await numbers(page);
  expect(ns.slice(0, 3)).toEqual([0, 1, 2]);

  // renumber from here: measure 11 is the 12-bar rest, so the next box is 23
  await page.locator('[data-testid=mbox][data-measure="12"]').click();
  await page.getByTestId('renumber-input').fill('23');
  await page.getByTestId('renumber').click();
  ns = await numbers(page);
  expect(ns.at(-1)).toBe(exp.last);

  // split with shift-click, then merge back
  const box = page.locator('[data-testid=mbox][data-measure="3"]');
  const bb = (await box.boundingBox())!;
  await box.click({ modifiers: ['Shift'], position: { x: bb.width / 2, y: bb.height / 2 } });
  await expect(page.getByTestId('mbox')).toHaveCount(exp.boxes + 1);
  await page.locator('[data-testid=mbox][data-measure="3"]').click();
  await page.getByTestId('merge').click();
  await expect(page.getByTestId('mbox')).toHaveCount(exp.boxes);

  // drag a boundary: measure 4's right edge moves 30px left, measure 5 widens by the same
  const m4 = page.locator('[data-testid=mbox][data-measure="4"]');
  const m5 = page.locator('[data-testid=mbox][data-measure="5"]');
  const [a0, b0] = [(await m4.boundingBox())!, (await m5.boundingBox())!];
  const h = (await m4.getByTestId('handle').boundingBox())!;
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(h.x + h.width / 2 - 15, h.y + h.height / 2, { steps: 3 });
  await page.mouse.move(h.x + h.width / 2 - 30, h.y + h.height / 2, { steps: 3 });
  await page.mouse.up();
  const [a1, b1] = [(await m4.boundingBox())!, (await m5.boundingBox())!];
  expect(a1.width).toBeLessThan(a0.width - 20);
  expect(b1.x).toBeLessThan(b0.x - 20);
  expect(Math.abs(b1.x + b1.width - (b0.x + b0.width))).toBeLessThan(2);

  // edits persist
  await page.reload();
  await expect(page.getByTestId('mbox')).toHaveCount(exp.boxes);
  ns = await numbers(page);
  expect(ns[0]).toBe(0);
  expect(ns.at(-1)).toBe(exp.last);
});

test('phone scan: systems flagged and highlighted', async ({ page }) => {
  await upload(page, 'beethoven-violin1-p1-phone-scan.pdf');
  const exp = expected['beethoven-violin1-p1-phone-scan'].pages[0];
  const n = await page.getByTestId('mbox').count();
  console.log(`scan: ${n} boxes detected in the browser, ${exp.boxes} expected`);
  expect(n).toBeGreaterThanOrEqual(Math.floor(exp.boxes * 0.9));
  await expect(page.getByTestId('sysflag')).toHaveCount(exp.systems);
  await expect(page.getByTestId('flaglist')).toContainText('skewed scan');
  await page.screenshot({ path: 'test-results/m2-scan-flagged.png' });
});

for (const f of ['beethoven-op18-1-ii-violin1', 'mozart-k80-i-cello', 'haydn-op74-1-iii-viola']) {
  test(`${f}: browser detection equals the hand count`, async ({ page }) => {
    await upload(page, `${f}.pdf`);
    const exp = expected[f].pages.reduce((a: number, p: { boxes: number }) => a + p.boxes, 0);
    // pages render lazily but detection covers every page
    await expect(page.getByTestId('mbox')).toHaveCount(exp);
    await expect(page.getByTestId('sysflag')).toHaveCount(0);
  });
}

// Grand staff: one box per measure spanning both staves. The only flags are the systems
// where a key change with no notes was folded out (2 in the Joplin, 1 in the Schumann).
for (const [f, folded] of [['joplin-maple-leaf-rag-piano', 2], ['schumann-clara-polonaise-op1-1-piano', 1]] as const) {
  test(`${f}: browser detection equals the expected count`, async ({ page }) => {
    await upload(page, `${f}.pdf`);
    const exp = expected[f].pages.reduce((a: number, p: { boxes: number }) => a + p.boxes, 0);
    await expect(page.getByTestId('mbox')).toHaveCount(exp);
    await expect(page.getByTestId('sysflag')).toHaveCount(folded);
  });
}

// LilyPond-engraved piano score the image analysis alone gets wrong: the trained model
// (models/measures.onnx, `npm run model:fetch`) reads the lines it can't.
test('rachmaninoff (LilyPond): the trained model reads the grand staves', async ({ page }) => {
  test.skip(!existsSync(path.resolve(__dirname, '../models/measures.onnx')), 'measure model not installed');
  test.setTimeout(120_000);
  await upload(page, 'rachmaninoff-prelude-op3-2-piano-lilypond.pdf');
  await expect(page.getByTestId('model-note')).toContainText('trained measure model read');
  // pages 1-3: 13 + 18 + 17 measures; page 4 is 15 (one sliver box at a line start)
  await expect(page.getByTestId('mbox')).toHaveCount(63);
  await page.screenshot({ path: 'test-results/m2-rachmaninoff.png', fullPage: true });
});
