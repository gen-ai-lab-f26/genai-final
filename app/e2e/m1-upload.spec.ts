/** Milestone 1: upload a PDF, render it with pdf.js, keep it in IndexedDB across reloads. */
import { expect, test } from '@playwright/test';
import path from 'path';

const pdf = path.resolve(__dirname, '../fixtures/scores/beethoven-op18-1-ii-violin1.pdf');

test('uploaded score renders and survives a reload', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('mockbar')).toBeVisible(); // mocks are announced
  await page.getByTestId('upload').setInputFiles(pdf);
  await page.waitForURL(/\/score\//);
  await expect(page.getByTestId('title')).toHaveText(/beethoven op18 1 ii violin1/i);
  await expect(page.locator('.page')).toHaveCount(3);
  await expect(page.locator('.page[data-page="0"][data-rendered]')).toBeVisible();
  // the canvas has actual ink on it
  const inked = await page.locator('.page[data-page="0"] canvas').evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let dark = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] < 100) dark++;
    return dark / (c.width * c.height);
  });
  expect(inked).toBeGreaterThan(0.01);

  const url = page.url();
  await page.reload();
  await expect(page.getByTestId('title')).toHaveText(/beethoven/i);
  await expect(page.locator('.page[data-page="0"][data-rendered]')).toBeVisible();

  await page.goto('/');
  await expect(page.getByTestId('scorelist')).toContainText(/beethoven/i);
  await page.goto(url);
  await expect(page.locator('.page')).toHaveCount(3);
});
