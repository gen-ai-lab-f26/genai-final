/**
 * Mints a short-lived Deepgram token for the browser's live-transcription socket.
 * The real DEEPGRAM_API_KEY stays on the server. Without a key: { provider: 'mock' }.
 */
import { providers } from '@/lib/server/providers';

export async function POST() {
  if (!providers().deepgram) return Response.json({ provider: 'mock' });
  const r = await fetch('https://api.deepgram.com/v1/auth/grant', {
    method: 'POST',
    headers: { Authorization: `Token ${process.env.DEEPGRAM_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ ttl_seconds: 60 }),
  });
  if (!r.ok) return Response.json({ provider: 'deepgram', error: `token request failed (${r.status})` }, { status: 502 });
  const j = (await r.json()) as { access_token: string; expires_in: number };
  return Response.json({ provider: 'deepgram', token: j.access_token, expires_in: j.expires_in }, { headers: { 'cache-control': 'no-store' } });
}
