/**
 * Annotation extraction. Called by the browser at the end of each utterance (and by
 * "Mark this"). Stateless: the key stays here, the transcript and score structure come
 * in, proposals go out. Failures return an error and no proposals; the recording is
 * unaffected because it never depends on this call.
 */
import { extract } from '@/lib/extract/extract';
import type { ExtractRequest } from '@/lib/extract/types';
import { MODEL, anthropic, providers } from '@/lib/server/providers';

export async function POST(req: Request) {
  const body = (await req.json()) as ExtractRequest;
  const useClaude = providers().claude;
  try {
    const t0 = Date.now();
    const out = await extract(body, useClaude ? { client: anthropic(), model: MODEL } : {});
    return Response.json({ ...out, ms: Date.now() - t0 });
  } catch (e) {
    return Response.json({ provider: useClaude ? 'claude' : 'mock', proposals: [], dropped: [], threshold: 0, error: String(e) }, { status: 502 });
  }
}
