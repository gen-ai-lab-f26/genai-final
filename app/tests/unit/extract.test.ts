/** Extraction: content normalisation, prompt building, and the mock extractor against the eval set. */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { extract } from '@/lib/extract/extract';
import { userMessage } from '@/lib/extract/prompt';
import { cleanProposal, normalizeContent } from '@/lib/extract/schema';
import type { ExtractRequest } from '@/lib/extract/types';

const set = JSON.parse(readFileSync(path.join(__dirname, '../../fixtures/eval/extraction.json'), 'utf8'));
const req = (say: string, extra: Partial<ExtractRequest> = {}): ExtractRequest => ({
  transcript: [{ t0: 20, t1: 23, text: say }], newFrom: 20, structure: set.structure, onScreen: { from: 1, to: 6 }, previous: null, ...extra,
});

describe('content normalisation', () => {
  it.each([
    ['dynamic', 'Subito Piano', 'subito p'], ['dynamic', 'crescendo', 'cresc.'], ['dynamic', 'mezzo forte', 'mf'],
    ['bowing', 'Down-bow', 'down'], ['bowing', 'end slur', 'slur-end'], ['fingering', '3 on the d string', '3 on D'],
    ['fingering', '1, 2, 4', '1-2-4'], ['articulation', 'Accents', 'accent'],
  ] as const)('%s %s -> %s', (t, raw, out) => expect(normalizeContent(t, raw)).toBe(out));
  it('drops out-of-range measures and clamps confidence', () => {
    const p = cleanProposal({ type: 'dynamic', measure: 999, measure_candidates: [3, 3, 999], content: 'p', spoken_quote: '', confidence: 7 }, 52);
    expect(p).toMatchObject({ measure: null, measure_candidates: [3], confidence: 1 });
  });
});

describe('prompt', () => {
  it('marks new lines and carries the score structure', () => {
    const m = userMessage(req('bar 3 down bow', { transcript: [{ t0: 1, t1: 2, text: 'old line' }, { t0: 20, t1: 23, text: 'bar 3 down bow' }] }));
    expect(m).toMatch(/^ {4}\[1\.0s\] old line$/m);
    expect(m).toMatch(/^NEW \[20\.0s\] bar 3 down bow$/m);
    expect(m).toContain('A=m.23, B=m.37');
    expect(m).toContain('m.11–22');
  });
});

describe('mock extractor', () => {
  it('stays silent on every negative in the eval set at the shipped threshold', async () => {
    for (const it of set.items.filter((i: { kind: string }) => i.kind === 'negative')) {
      const r = await extract(req(it.say, { previous: it.previous ?? null }), {});
      expect(r.proposals, it.say).toEqual([]);
    }
  });
  it('Mark this always yields a card, even with nothing recognisable', async () => {
    const r = await extract(req('hmm, something about this spot', { forced: true }), {});
    expect(r.proposals).toHaveLength(1);
    expect(r.proposals[0]).toMatchObject({ type: 'text', measure: null });
  });
});
