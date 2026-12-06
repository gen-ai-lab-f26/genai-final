/** Extraction with Claude: one propose_annotation tool, called zero or more times. */
import type Anthropic from '@anthropic-ai/sdk';
import { cleanProposal, PROPOSE_TOOL } from './schema';
import { SYSTEM, userMessage } from './prompt';
import type { ExtractRequest, Proposal } from './types';

export async function extractWithClaude(client: Anthropic, model: string, req: ExtractRequest): Promise<Proposal[]> {
  const msg = await client.messages.create({
    model,
    max_tokens: 1500,
    thinking: { type: 'between_tools' }, // no up-front thinking: this is on the 2–5 s latency path
    output_config: { effort: 'low' },
    system: SYSTEM,
    tools: [PROPOSE_TOOL],
    tool_choice: { type: 'auto' },
    messages: [{ role: 'user', content: userMessage(req) }],
  });
  if (msg.stop_reason === 'refusal') return [];
  return msg.content
    .filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use' && b.name === PROPOSE_TOOL.name)
    .map((b) => cleanProposal(b.input as Proposal, req.structure.last));
}
