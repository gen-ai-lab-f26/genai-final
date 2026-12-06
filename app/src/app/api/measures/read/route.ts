/**
 * Claude-vision half of measure detection. The browser sends one page image plus the
 * systems image analysis found (index, vertical position, measure count). Claude reads
 * what pixels can't: the printed number at each system start, rehearsal letters,
 * multi-measure rests and a pickup bar. Without ANTHROPIC_API_KEY it answers with an
 * empty, clearly-labelled mock reading (numbering then comes from counting alone).
 */
import Anthropic from '@anthropic-ai/sdk';
import { MODEL, anthropic, providers } from '@/lib/server/providers';
import type { PageReading } from '@/lib/measures';

interface Body {
  image: string; // base64 JPEG
  page: number;
  systems: { index: number; top: number; bottom: number; measures: number }[]; // top/bottom 0..1
  firstPage: boolean;
}

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['systems'],
  properties: {
    systems: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['index', 'printed_number', 'measure_count_seen', 'rehearsal_marks', 'multi_rests', 'pickup_measure_index'],
        properties: {
          index: { type: 'integer' },
          printed_number: { type: ['integer', 'null'] },
          measure_count_seen: { type: ['integer', 'null'] },
          rehearsal_marks: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['measure_index', 'label'], properties: { measure_index: { type: 'integer' }, label: { type: 'string' } } } },
          multi_rests: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['measure_index', 'bars'], properties: { measure_index: { type: 'integer' }, bars: { type: 'integer' } } } },
          pickup_measure_index: { type: ['integer', 'null'] },
        },
      },
    },
  },
};

const PROMPT = (b: Body) => `This is page ${b.page + 1} of an instrumental part (sheet music). Image analysis found these staff systems, top to bottom. Positions are fractions of the page height; "measures" is how many measure boxes it found between barlines:
${b.systems.map((s) => `- system ${s.index}: y ${s.top.toFixed(3)}–${s.bottom.toFixed(3)}, ${s.measures} measure boxes`).join('\n')}

For each system report, using measure_index = 0-based position of a measure box within that system:
- printed_number: the measure number printed at the start of the system (usually a small number above the clef), or null if none is printed. Do not guess or compute one.
- measure_count_seen: how many measures (barline to barline) you see in the system, counting a multi-measure rest as one; null if unsure.
- rehearsal_marks: boxed or circled rehearsal letters/numbers and which measure box they sit over.
- multi_rests: multi-measure rests (a thick bar with a number above it): which box and how many bars it stands for.
- pickup_measure_index: ${b.firstPage ? 'only for system 0: 0 if the piece starts with an incomplete pickup (anacrusis) bar, else null. For other systems, null.' : 'null (pickups are only reported on the first page).'}
Report only what is printed. If unsure about an item, leave it out.`;

export async function POST(req: Request) {
  const body = (await req.json()) as Body;
  if (!providers().claude) {
    const reading: PageReading = { systems: [] };
    return Response.json({ provider: 'mock', reading });
  }
  try {
    const msg = await anthropic().messages.create({
      model: MODEL,
      max_tokens: 4000,
      thinking: { type: 'between_tools' },
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: body.image } },
        { type: 'text', text: PROMPT(body) },
      ] }],
    });
    if (msg.stop_reason === 'refusal') return Response.json({ provider: 'claude', error: 'refused', reading: { systems: [] } });
    const text = msg.content.flatMap((c) => (c.type === 'text' ? [c.text] : [])).join('');
    const reading = JSON.parse(text) as PageReading;
    return Response.json({ provider: 'claude', reading, usage: msg.usage });
  } catch (e) {
    const status = e instanceof Anthropic.APIError ? e.status : 500;
    return Response.json({ provider: 'claude', error: String(e), reading: { systems: [] } }, { status: status && status >= 400 ? 502 : 500 });
  }
}
