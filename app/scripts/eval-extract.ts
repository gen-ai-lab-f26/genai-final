/**
 * Extraction eval: runs every item in fixtures/eval/extraction.json through the extractor
 * (Claude when ANTHROPIC_API_KEY is set, otherwise the rule-based mock), then reports
 * precision on the negatives, precision/recall on the rest, and a threshold sweep.
 *   npx tsx scripts/eval-extract.ts [--set extraction|extraction-holdout] [--provider mock|claude] [--json out.json]
 */
import Anthropic from '@anthropic-ai/sdk';
import { readFileSync, writeFileSync } from 'fs';
import path from 'path';
import { extract } from '../src/lib/extract/extract';
import type { ExtractRequest, Proposal, ScoreStructure } from '../src/lib/extract/types';

interface Exp { type: string; measures: (number | null)[]; cands?: number[]; content?: string }
interface Item { id: string; kind: 'positive' | 'ambiguous' | 'negative'; say: string; context?: string[]; previous?: ExtractRequest['previous']; onScreen?: ExtractRequest['onScreen']; expect: Exp[] }

const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const setName = arg('--set') ?? 'extraction';
const set = JSON.parse(readFileSync(path.join(__dirname, `../fixtures/eval/${setName}.json`), 'utf8')) as { structure: ScoreStructure; items: Item[] };
const provider = arg('--provider') ?? (process.env.ANTHROPIC_API_KEY ? 'claude' : 'mock');
const client = provider === 'claude' ? new Anthropic() : undefined;

function request(it: Item): ExtractRequest {
  const transcript = [
    ...(it.context ?? []).map((text, i) => ({ t0: i * 4, t1: i * 4 + 3, text })),
    ...it.say.split('|').map((text, i) => ({ t0: 20 + i * 4, t1: 23 + i * 4, text: text.trim() })),
  ];
  return { transcript, newFrom: 20, structure: set.structure, onScreen: it.onScreen ?? { from: 1, to: 6 }, previous: it.previous ?? null };
}

const matches = (p: Proposal, e: Exp) =>
  p.type === e.type &&
  e.measures.includes(p.measure) &&
  (p.measure != null || (e.cands ?? []).every((c) => p.measure_candidates?.includes(c))) &&
  (!e.content || new RegExp(e.content, 'i').test(p.content));

async function main() {
  const results: { item: Item; all: Proposal[] }[] = [];
  for (const it of set.items) {
    // threshold 0: keep everything so we can sweep thresholds offline
    const r = await extract(request(it), { client, model: 'claude-sonnet-5-5', threshold: 0 });
    results.push({ item: it, all: r.proposals });
    process.stderr.write('.');
  }
  process.stderr.write('\n');

  const score = (th: number) => {
    let popups = 0, correctPopups = 0, expected = 0, found = 0, negPopups = 0, negItemsSilent = 0, negItems = 0;
    const misses: string[] = [], falses: string[] = [];
    for (const { item, all } of results) {
      const kept = all.filter((p) => p.confidence >= th);
      popups += kept.length;
      if (item.kind === 'negative') {
        negItems++;
        negPopups += kept.length;
        if (!kept.length) negItemsSilent++;
        else falses.push(`${item.id} "${item.say}" -> ${kept.map((p) => `${p.type}:${p.content}@${p.measure}(${p.confidence})`).join(', ')}`);
        continue;
      }
      const used = new Set<Proposal>();
      for (const e of item.expect) {
        expected++;
        const hit = kept.find((p) => !used.has(p) && matches(p, e));
        if (hit) { used.add(hit); found++; } else misses.push(`${item.id} "${item.say}" wanted ${e.type}@${e.measures.join('/')} got ${kept.map((p) => `${p.type}:${p.content}@${p.measure ?? `?[${p.measure_candidates}]`}(${p.confidence})`).join(', ') || 'nothing'}`);
      }
      correctPopups += used.size;
      for (const p of kept) if (!used.has(p)) falses.push(`${item.id} extra ${p.type}:${p.content}@${p.measure}(${p.confidence})`);
    }
    return {
      threshold: th,
      negatives_silent: `${negItemsSilent}/${negItems}`,
      negative_precision: negItemsSilent / negItems, // share of non-instructions that produced no popup
      false_popups_on_negatives: negPopups,
      popup_precision: popups ? correctPopups / popups : 1, // of all popups shown, how many were right
      recall: found / expected,
      misses, falses,
    };
  };

  const sweep = [0.3, 0.4, 0.5, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9].map(score);
  console.log(`set: ${setName}, provider: ${provider}, items: ${set.items.length} (${set.items.filter((i) => i.kind === 'negative').length} negatives)`);
  console.log('threshold | negatives silent | false popups | popup precision | recall');
  for (const s of sweep) console.log(`${s.threshold.toFixed(2).padStart(9)} | ${s.negatives_silent.padStart(16)} | ${String(s.false_popups_on_negatives).padStart(12)} | ${(s.popup_precision * 100).toFixed(0).padStart(14)}% | ${(s.recall * 100).toFixed(0).padStart(5)}%`);
  const { THRESHOLD } = await import('../src/lib/extract/types');
  const chosen = score(THRESHOLD[provider as 'claude' | 'mock']);
  console.log(`\nat the shipped threshold ${chosen.threshold}: negatives silent ${chosen.negatives_silent}, popup precision ${(chosen.popup_precision * 100).toFixed(0)}%, recall ${(chosen.recall * 100).toFixed(0)}%`);
  console.log('misses:\n  ' + (chosen.misses.join('\n  ') || 'none'));
  console.log('false or extra popups:\n  ' + (chosen.falses.join('\n  ') || 'none'));
  const out = arg('--json');
  if (out) writeFileSync(out, JSON.stringify({ provider, sweep: sweep.map((s) => ({ ...s, misses: undefined, falses: undefined })), chosen, raw: results.map((r) => ({ id: r.item.id, proposals: r.all })) }, null, 2));
}
main();
