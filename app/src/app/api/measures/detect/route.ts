/**
 * Trained measure detector (see src/lib/server/measureModel.ts). GET says whether the model
 * is installed; POST takes one page as raw RGB bytes (x-width / x-height headers) and
 * returns its measure boxes. The browser combines them with its own image analysis.
 */
import { connection } from 'next/server';
import { available, detectMeasures } from '@/lib/server/measureModel';

export async function GET() {
  await connection();
  return Response.json({ available: available() });
}

export async function POST(req: Request) {
  if (!available()) return Response.json({ available: false, boxes: [] });
  const w = Number(req.headers.get('x-width')), h = Number(req.headers.get('x-height'));
  const rgb = new Uint8Array(await req.arrayBuffer());
  if (!w || !h || rgb.length !== w * h * 3) return Response.json({ error: 'expected x-width * x-height * 3 RGB bytes' }, { status: 400 });
  try {
    return Response.json({ available: true, boxes: await detectMeasures(rgb, w, h) });
  } catch (e) {
    return Response.json({ available: true, error: String(e), boxes: [] }, { status: 500 });
  }
}
