/** Milestone 5: approval popup queue. Nothing reaches the score without approval. */
import { expect, test } from '@playwright/test';
import { idbAll, startPractice, uploadReady } from './helpers';

type Ann = { status: string; measure: number | null; type: string; content: string; forced?: boolean; createdAt: number };

test('queue, keyboard, candidates, edit, Mark this, review at End', async ({ page }) => {
  await uploadReady(page);
  await startPractice(page);
  const say = async (t: string) => { await page.getByTestId('mock-say').fill(t); await page.getByTestId('mock-say').press('Enter'); };
  const popup = page.getByTestId('popup');
  const anns = async () => (await idbAll<Ann>(page, 'annotations')).sort((a, b) => a.createdAt - b.createdAt);

  await say('okay, from the top');
  await say('that was flat');
  await page.waitForTimeout(700);
  await expect(popup).toBeHidden(); // no popup for talk

  await say('bar twelve, third finger on the D');
  await expect(popup).toBeVisible();
  await expect(page.getByTestId('queue-count')).toHaveText(/1 of 1/);
  await expect(page.getByTestId('proposal-measure')).toHaveText('12');
  await expect(page.getByTestId('measure-highlight')).toHaveCount(1); // measure 12 lit on the score
  await say('staccato in measure three');
  await expect(page.getByTestId('queue-count')).toHaveText(/1 of 2/);

  // recording continues behind the card
  const t1 = await page.getByTestId('elapsed').textContent();
  await page.waitForTimeout(1500);
  expect(await page.getByTestId('elapsed').textContent()).not.toBe(t1);
  expect((await anns()).every((a) => a.status === 'proposed')).toBe(true); // ignored ≠ approved

  await page.keyboard.press('a'); // approve the fingering
  await expect(page.getByTestId('queue-count')).toHaveText(/1 of 1/);
  await expect(page.getByTestId('proposal')).toContainText('staccato');
  await page.keyboard.press('x'); // reject
  await expect(popup).toBeHidden();

  // unresolved measure: candidates must be chosen before approving
  await say('from the pickup, up-bow');
  await expect(page.getByTestId('candidates')).toBeVisible();
  await expect(page.getByTestId('approve')).toBeDisabled();
  await page.keyboard.press('a'); // does nothing yet
  await expect(popup).toBeVisible();
  await page.keyboard.press('2'); // second candidate
  await expect(page.getByTestId('approve')).toBeEnabled();
  const chosen = Number(await page.getByTestId('proposal-measure').textContent());
  await page.getByTestId('approve').click();
  await expect(popup).toBeHidden();

  // edit type/content/measure, then approve
  await say('bar five down bow');
  await page.getByTestId('edit').click();
  await page.getByTestId('edit-content').fill('up');
  await page.getByTestId('edit-measure').fill('6');
  await page.getByTestId('approve').click();
  await expect(popup).toBeHidden();

  // Mark this with nothing recognisable still opens a card (keyboard shortcut M)
  await say('hmm, something about this spot');
  await page.waitForTimeout(500);
  await expect(popup).toBeHidden();
  await page.keyboard.press('m');
  await expect(popup).toBeVisible();
  await expect(page.getByTestId('proposal')).toContainText('Mark this');

  await page.getByTestId('end').click();
  await expect(page.getByTestId('toast')).toContainText('1 proposed mark');
  await expect(page.getByTestId('review')).toContainText('something about this spot');

  const all = await anns();
  const approved = all.filter((a) => a.status === 'approved');
  expect(approved.map((a) => [a.type, a.content, a.measure])).toEqual([
    ['fingering', '3 on D', 12], ['bowing', 'up', chosen], ['bowing', 'up', 6],
  ]);
  expect(all.filter((a) => a.status === 'rejected')).toHaveLength(1);
  expect(all.filter((a) => a.status === 'proposed' && a.forced)).toHaveLength(1);
  await page.screenshot({ path: 'test-results/m5-review.png' });
});
