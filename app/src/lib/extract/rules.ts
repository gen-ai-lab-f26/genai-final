/**
 * MOCK extractor used when there is no ANTHROPIC_API_KEY. Keyword rules, not a model:
 * it exists so the whole loop can be built and tested, and as a baseline in the eval.
 */
import { normalizeContent } from './schema';
import type { ExtractRequest, Proposal } from './types';
import type { AnnotationType } from '../types';

const NUM: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100 };
const ORD: Record<string, number> = { open: 0, first: 1, second: 2, third: 3, fourth: 4, '1st': 1, '2nd': 2, '3rd': 3, '4th': 4 };
const NUMWORD = '(?:\\d+|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)';

function num(w: string): number {
  if (/^\d+$/.test(w)) return Number(w);
  return w.split(/[- ]/).reduce((a, p) => a + (NUM[p] ?? 0), 0);
}

const DYN: [RegExp, string][] = [
  [/\bsubito\s+(pianissimo|piano|forte|fortissimo|mezzo[- ]piano|mezzo[- ]forte|pp|p|f|ff)\b/, 'subito'],
  [/\b(mezzo[- ]piano|mezzo[- ]forte|pianissimo|fortissimo|forte[- ]?piano|sforzando|sforzato|crescendo|decrescendo|diminuendo|piano|forte)\b/, ''],
  [/\b(sfz|fp|mf|mp|pp|ff)\b/, ''],
];
const BOW: [RegExp, string][] = [
  [/\bdown[- ]?bows?\b/, 'down'], [/\bup[- ]?bows?\b/, 'up'], [/\bhooked\b|\bhook (it|them|the)\b/, 'hooked'],
  [/\b(retake|re-take|lift)\b/, 'retake'], [/\b(end|stop) the slur\b/, 'slur-end'], [/\bslur(red)?\b/, 'slur-start'],
];
const ART = /\b(spiccato|staccato|staccatissimo|accents?|tenuto|marcato|martel[eé]|d[eé]tach[eé]|sautill[eé]|portato|pizz(?:icato)?|arco|sul tasto|sul ponticello|col legno)\b/;
const FING = new RegExp(`\\b(?:(open|first|second|third|fourth|1st|2nd|3rd|4th)\\s+finger|(?:finger|fingering)\\s+(${NUMWORD})|(open)\\s+string|(?:use|with)\\s+(?:the\\s+)?(\\d|one|two|three|four)\\b(?!\\s*(?:bars?|measures?|beats?)))`);
const STRING = /\b(?:on|on the|sul)\s+(e|a|d|g|c)(?:\s*string)?\b/i;
const TEXT = /\b(?:write|note|remember to|don'?t forget to|pencil in)\s*(?:that|down)?\s*[:,]?\s*['"“]?([^'"”.]+)/;
const TEMPO = /\b(ritardando|rit\.?|rallentando|rall\.?|a tempo|accelerando|poco a poco|less vibrato|more vibrato|no vibrato|senza vib(?:rato)?)\b/;

const IMPERATIVE = /\b(make|play|use|put|add|mark|write|take|start|try|let'?s|should be|needs?|it'?s|that'?s|change|keep|do|go)\b/;
const EVALUATIVE = /\b(was|were|sounded|wasn'?t|too (?:loud|soft|fast|slow)|better|worse|again|ugh|oops|hmm)\b/;
const SELF_TALK = /\b(i need to|i keep|i'?m|i have to|i should practi[cs]e|let me|i can'?t|i always)\b/;
const STRONG = /\b(finger|bow|subito|slur|hooked|retake|write|mark|pencil)\b/;
const PRACTICE_PLAN = /\b(from|starting at|go back to|once more|one more time|again from|let'?s go)\b.*\b(bar|measure|letter|top|beginning)\b/;

interface Ref { measure: number | null; candidates: number[]; beat: string | null; explicit: boolean; contextual?: boolean }

function resolveMeasure(text: string, req: ExtractRequest): Ref {
  const s = req.structure;
  const letter = (L: string) => s.rehearsal_letters.find((x) => x.letter.toUpperCase() === L.toUpperCase())?.measure;
  const onScreen = req.onScreen ? Array.from({ length: Math.min(4, req.onScreen.to - req.onScreen.from + 1) }, (_, i) => req.onScreen!.from + i) : [];
  let m: RegExpExecArray | null;
  if ((m = new RegExp(`\\b(${NUMWORD})\\s+(bars?|measures?)\\s+(before|after)\\s+(?:letter\\s+)?([A-Z])\\b`, 'i').exec(text))) {
    const base = letter(m[4]);
    if (base != null) return { measure: base + (m[3].toLowerCase() === 'before' ? -1 : 1) * num(m[1].toLowerCase()), candidates: [], beat: null, explicit: true };
  }
  if ((m = /\bpick-?up\s+(?:to|into)\s+(?:letter\s+)?([A-Z])\b/i.exec(text))) {
    const base = letter(m[1]);
    if (base != null) return { measure: base - 1, candidates: [], beat: 'pickup', explicit: true };
  }
  if ((m = new RegExp(`\\bpick-?up\\s+(?:to|into)\\s+(?:bar|measure)\\s+(${NUMWORD})`, 'i').exec(text))) {
    return { measure: num(m[1].toLowerCase()) - 1, candidates: [], beat: 'pickup', explicit: true };
  }
  if ((m = new RegExp(`\\b(?:bar|measure|m\\.)\\s*(?:number\\s+)?(${NUMWORD})\\b`, 'i').exec(text))) {
    // self-correction: "bar fifty... no, fifty-one"
    const fix = new RegExp(`\\bno,?\\s+(?:bar\\s+|measure\\s+)?(${NUMWORD})\\b`, 'i').exec(text.slice(m.index));
    return { measure: num((fix ?? m)[1].toLowerCase()), candidates: [], beat: null, explicit: true };
  }
  if ((m = /\b(?:the\s+)?(bar|measure)\s+(after|before)\s+(?:letter\s+)?([A-Z])\b/i.exec(text))) {
    const base = letter(m[3]);
    if (base != null) return { measure: base + (m[2].toLowerCase() === 'after' ? 1 : -1), candidates: [], beat: null, explicit: true };
  }
  if ((m = /\b(?:at|in|before|after)\s+(?:letter|rehearsal)\s+([A-Z])\b|\bletter\s+([A-Z])\b/i.exec(text))) {
    const base = letter(m[1] ?? m[2]);
    if (base != null) return { measure: base, candidates: [], beat: null, explicit: true };
  }
  if (/\b(?:the|from the) pick-?up\b/i.test(text)) {
    const p = s.pickups.map((x) => x.numbered);
    return { measure: null, candidates: (p.length ? p : onScreen).slice(0, 4), beat: 'pickup', explicit: false, contextual: true };
  }
  if ((m = new RegExp(`\\b(?:in|at)\\s+(${NUMWORD})\\b(?!\\s*(?:bars?|measures?|beats?|seconds?))`, 'i').exec(text))) {
    const n = num(m[1].toLowerCase());
    if (n >= s.first && n <= s.last) return { measure: n, candidates: [], beat: null, explicit: true };
  }
  if (/\b(same (bar|measure|place|spot|note)|there|that note|that bar)\b/i.test(text)) {
    if (req.previous?.measure != null) return { measure: req.previous.measure, candidates: [], beat: null, explicit: false, contextual: true };
    // otherwise the last bar named earlier in the transcript
    for (const seg of [...req.transcript].reverse().filter((x) => x.t0 < req.newFrom)) {
      const r = resolveMeasure(seg.text, { ...req, transcript: [], previous: null });
      if (r.explicit) return { ...r, explicit: false, contextual: true };
    }
  }
  return { measure: null, candidates: onScreen, beat: null, explicit: false };
}

function classify(t: string): { type: AnnotationType; content: string } | null {
  let m: RegExpExecArray | null;
  if ((m = FING.exec(t))) {
    const d = m[1] ? ORD[m[1]] : m[2] ? num(m[2]) : m[3] ? 0 : num(m[4]);
    if (d <= 4) {
      const str = STRING.exec(t);
      return { type: 'fingering', content: `${d}${str ? ` on ${str[1].toUpperCase()}` : ''}` };
    }
  }
  for (const [re, kind] of BOW) if (re.test(t)) return { type: 'bowing', content: kind };
  for (const [re, kind] of DYN) {
    if ((m = re.exec(t))) return { type: 'dynamic', content: normalizeContent('dynamic', kind === 'subito' ? `subito ${m[1]}` : m[1]) };
  }
  if ((m = ART.exec(t))) return { type: 'articulation', content: normalizeContent('articulation', m[1].replace(/^pizzicato$/, 'pizz.')) };
  if ((m = TEMPO.exec(t))) return { type: 'text', content: m[1].replace(/^ritardando$/, 'rit.').replace(/^rallentando$/, 'rall.') };
  if ((m = TEXT.exec(t))) return { type: 'text', content: m[1].trim().replace(/\s+(?:in|at)\s+(?:bar|measure|letter)\b.*$/, '') };
  return null;
}

export function extractWithRules(req: ExtractRequest): Proposal[] {
  const fresh = req.transcript.filter((s) => s.t0 >= req.newFrom);
  const segs = req.forced && !fresh.length ? req.transcript.slice(-1) : fresh;
  const out: Proposal[] = [];
  for (const seg of segs) {
    for (const clause of seg.text.split(/(?<=[.!?;])\s+|\s+(?:and then|then)\s+/)) {
      const t = clause.toLowerCase();
      const c = classify(t);
      if (!c) continue;
      let ref = resolveMeasure(clause, req);
      if (!ref.explicit && clause !== seg.text) {
        const whole = resolveMeasure(seg.text, req); // "bar fifty... no, fifty-one, fourth finger"
        if (whole.explicit) ref = whole;
      }
      // confidence = how much this sounds like an instruction to mark the score
      let conf = 0.45;
      if (ref.explicit) conf += 0.2;
      else if (ref.contextual) conf += 0.15;
      if (IMPERATIVE.test(t)) conf += 0.15;
      if (STRONG.test(t)) conf += 0.1;
      if (EVALUATIVE.test(t) && !IMPERATIVE.test(t)) conf -= 0.35;
      if (SELF_TALK.test(t)) conf -= 0.3;
      if (/\?\s*$/.test(clause)) conf -= 0.3;
      if (PRACTICE_PLAN.test(t) && c.type === 'text') conf -= 0.3;
      // a repeat of the mark just approved is not a new marking
      if (req.previous && c.type === req.previous.type && normalizeContent(c.type, c.content) === req.previous.content && (ref.measure == null || ref.measure === req.previous.measure)) conf -= 0.4;
      out.push({ type: c.type, content: c.content, measure: ref.measure, measure_candidates: ref.measure == null ? ref.candidates : [],
        beat_hint: ref.beat, spoken_quote: clause.trim(), confidence: Math.round(Math.max(0, Math.min(1, conf)) * 100) / 100 });
    }
  }
  if (req.forced && !out.length && segs.length) {
    const last = segs[segs.length - 1];
    const ref = resolveMeasure(last.text, req);
    out.push({ type: 'text', content: last.text.trim(), measure: ref.measure, measure_candidates: ref.measure == null ? ref.candidates : [], beat_hint: null, spoken_quote: last.text.trim(), confidence: 0.3 });
  }
  return out;
}
