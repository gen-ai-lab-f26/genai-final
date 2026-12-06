import 'server-only';
import Anthropic from '@anthropic-ai/sdk';

/** Which real services are configured. Anything missing falls back to an obvious mock. */
export const providers = () => ({
  claude: !!process.env.ANTHROPIC_API_KEY && process.env.STAND_FORCE_MOCK !== '1',
  deepgram: !!process.env.DEEPGRAM_API_KEY && process.env.STAND_FORCE_MOCK !== '1',
});

export const MODEL = 'claude-sonnet-5-5';

let client: Anthropic | null = null;
export function anthropic() {
  if (!client) client = new Anthropic(); // reads ANTHROPIC_API_KEY on the server only
  return client;
}
