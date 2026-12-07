/**
 * The trained measure model combined with image analysis (detect/model.ts). Runs only when
 * models/measures.onnx is installed (`npm run model:fetch`); about 4 s a page on CPU.
 */
import { existsSync } from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { expected } from '../../scripts/detect-report';
import { runModel } from '../../scripts/model-report';
import { MODEL_PATH } from '@/lib/server/measureModel';

const DIR = path.join(__dirname, '../../fixtures/scores');
const per = (d: Awaited<ReturnType<typeof runModel>>[number]) => d.det.systems.map((s) => s.measures.length);

describe.skipIf(!existsSync(MODEL_PATH))('trained measure model + image analysis', () => {
  // the fixtures the image analysis already gets right must not change
  for (const key of ['beethoven-op18-1-ii-violin1', 'joplin-maple-leaf-rag-piano', 'schumann-clara-polonaise-op1-1-piano']) {
    it(`${key}: still the hand count on every line`, async () => {
      const pages = await runModel(path.join(DIR, key + '.pdf'));
      pages.forEach((p, i) => expect(per(p)).toEqual(expected[key].pages[i].boxesPerSystem));
    }, 120_000);
  }

  // LilyPond-engraved (Mutopia, CC BY-SA 4.0): the image analysis alone splits the hands and
  // misses barlines here. Counts from the printed measure numbers (m. 1 is a pickup).
  it('Rachmaninoff Prelude op. 3 no. 2 (LilyPond): pages 1-3 match the printed numbers', async () => {
    const pages = await runModel(path.join(DIR, 'rachmaninoff-prelude-op3-2-piano-lilypond.pdf'));
    expect(per(pages[0])).toEqual([4, 3, 3, 3]);
    expect(per(pages[1])).toEqual([3, 3, 3, 3, 3, 3]);
    expect(per(pages[2])).toEqual([3, 3, 3, 5, 3]);
    expect(pages[1].used).not.toBe('image-analysis');
  }, 120_000);
});
