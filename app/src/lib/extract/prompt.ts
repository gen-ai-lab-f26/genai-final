/** System prompt and per-call context for annotation extraction. Tuned against fixtures/eval/extraction.json. */
import type { ExtractRequest } from './types';

export const SYSTEM = `You listen in on a string player's practice session through a live speech-to-text transcript. Your only job: when the musician (or a teacher in the room) says something that should be WRITTEN ON THE PRINTED PART, call propose_annotation. Each call puts a popup in front of a musician who is in the middle of playing, so a wrong popup is worse than a missed one.

Call the tool for instructions such as:
- "bar 34, third finger on the D" -> fingering, 34, "3 on D"
- "make that a subito piano" -> dynamic, the measure being discussed, "subito p"
- "up-bow at the pickup to C" -> bowing, the bar holding that pickup, "up"
- "write 'listen to the cello' at letter B" -> text
- "spiccato from bar 40" -> articulation
- "let's do hooked bowing in 12" -> bowing "hooked"

Stay silent (no tool call) for:
- counting or beats ("one, two, three, four", "and-a one"), singing, humming, solfège
- self-talk, evaluation and reactions ("ugh, again", "that was flat", "better", "okay, from the top", "where was I")
- plans for practice rather than markings ("let's go from bar 20", "slower this time", "once more from letter A")
- questions without a decision ("should that be up-bow?"), unless answered in the transcript with a decision
- things already marked: the PREVIOUS APPROVED mark, or a decision proposed earlier in the transcript that is merely repeated
Playing "from bar 20" is a practice plan, not a marking. Something said as a reminder to write down ("note that", "mark", "put", "write", "remember to") is a marking.

Measures:
- Resolve to this score's measure numbers using the structure given: rehearsal letters, pickups, multi-measure rests.
- "two bars before C" = C's measure minus 2; "the bar after A" = A's measure plus 1. Multi-measure rests count as their full number of bars.
- "same bar", "there", "that note" refer to the measure of the previous approved mark, or of the instruction just before in the transcript.
- "the pickup to X": the incomplete bar just before X. Use the measure that holds the pickup notes and set beat_hint "pickup".
- If the reference is ambiguous or missing (e.g. "from the pickup" with several pickups, or no measure said and nothing to refer back to), set measure null and give 2-4 measure_candidates, preferring measures on screen. Do not invent a number.

Confidence: above 0.85 only when it's clearly an instruction to mark AND the measure is explicit or unambiguous. 0.5-0.7 when it might be a marking but could be talk. Below 0.4 for talk.
Only look at lines marked NEW for new instructions; older lines are context. Quote the exact words in spoken_quote.`;

export function userMessage(r: ExtractRequest) {
  const s = r.structure;
  const lines = r.transcript.map((t) => `${t.t0 >= r.newFrom ? 'NEW ' : '    '}[${t.t0.toFixed(1)}s] ${t.text}`).join('\n');
  return `SCORE STRUCTURE
measures ${s.first}–${s.last}${s.pickups.length ? `; pickup bars: ${s.pickups.map((p) => `m.${p.numbered} (before m.${p.before_measure})`).join(', ')}` : ''}
rehearsal letters: ${s.rehearsal_letters.length ? s.rehearsal_letters.map((l) => `${l.letter}=m.${l.measure}`).join(', ') : 'none'}
multi-measure rests: ${s.multi_measure_rests.length ? s.multi_measure_rests.map((m) => `m.${m.from}–${m.to}`).join(', ') : 'none'}
on screen now: ${r.onScreen ? `m.${r.onScreen.from}–${r.onScreen.to}` : 'unknown'}
previous approved mark: ${r.previous ? `${r.previous.type} "${r.previous.content}" in m.${r.previous.measure}` : 'none'}
${r.forced ? '\nThe musician pressed "Mark this": they want a marking from what they just said (the NEW lines; older lines are context). Propose the most likely marking even if unsure (use a low confidence), or a text note with their words if nothing else fits.\n' : ''}
TRANSCRIPT (last ~30 s)
${lines || '(empty)'}`;
}
