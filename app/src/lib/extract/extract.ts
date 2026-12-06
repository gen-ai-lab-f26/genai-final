/** Provider-independent entry point: run an extractor and apply the confidence threshold. */
import type Anthropic from '@anthropic-ai/sdk';
import { extractWithClaude } from './claude';
import { extractWithRules } from './rules';
import { THRESHOLD, type ExtractRequest, type ExtractResponse, type Proposal } from './types';

export async function extract(req: ExtractRequest, opts: { client?: Anthropic; model?: string; threshold?: number }): Promise<ExtractResponse> {
  const provider = opts.client ? 'claude' : 'mock';
  const threshold = opts.threshold ?? THRESHOLD[provider];
  // "Mark this" looks at the last ~20 s only and skips the threshold
  const r = req.forced ? { ...req, transcript: req.transcript.filter((s) => s.t1 >= (req.transcript.at(-1)?.t1 ?? 0) - 20), newFrom: -Infinity } : req;
  const all: Proposal[] = opts.client ? await extractWithClaude(opts.client, opts.model!, r) : extractWithRules(r);
  const keep = req.forced ? all : all.filter((p) => p.confidence >= threshold);
  return { provider, proposals: keep, dropped: all.filter((p) => !keep.includes(p)), threshold };
}
