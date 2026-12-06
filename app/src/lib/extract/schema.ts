/** The single tool Claude may call, with the spec's schema, plus content normalisation per type. */
import type { AnnotationType } from '../types';
import type { Proposal } from './types';

export const DYNAMICS = ['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'fp', 'sfz', 'sf', 'fz', 'cresc.', 'dim.'];
export const BOWINGS = ['down', 'up', 'slur-start', 'slur-end', 'hooked', 'retake'];
export const ARTICULATIONS = ['spiccato', 'staccato', 'accent', 'tenuto', 'marcato', 'martelé', 'détaché', 'legato', 'sautillé', 'portato', 'staccatissimo', 'pizz.', 'arco', 'sul tasto', 'sul ponticello', 'col legno'];

export const PROPOSE_TOOL = {
  name: 'propose_annotation',
  description:
    'Propose ONE mark to write on the musician\'s printed part. Call it only for an instruction about what should be written on the score. ' +
    'Never call it for counting, singing along, self-talk, evaluations of how something went ("that was flat"), frustration ("ugh, again"), ' +
    'or anything that is not a marking. Call it once per distinct marking. The musician approves every proposal, but a wrong popup interrupts practice, so when in doubt, do not call it.',
  strict: true,
  input_schema: {
    type: 'object' as const,
    additionalProperties: false,
    required: ['type', 'measure', 'measure_candidates', 'beat_hint', 'content', 'spoken_quote', 'confidence'],
    properties: {
      type: { type: 'string', enum: ['fingering', 'dynamic', 'bowing', 'articulation', 'text'] },
      measure: { type: ['integer', 'null'], description: 'Measure number on this score, resolved from relative references. null if it cannot be determined with confidence.' },
      measure_candidates: { type: 'array', items: { type: 'integer' }, description: 'When measure is null: the 2-4 most likely measures. Otherwise [].' },
      beat_hint: { type: ['string', 'null'], description: 'Where in the measure, if said: "beat 3", "last note", "pickup", "second half". null otherwise.' },
      content: {
        type: 'string',
        description:
          'fingering: digit(s) 0-4, optionally a sequence "1-2-4", optionally " on <string>" e.g. "3 on D". ' +
          `dynamic: one of ${DYNAMICS.join(', ')} or "subito X" (e.g. "subito p"). ` +
          `bowing: one of ${BOWINGS.join(', ')}. ` +
          `articulation: e.g. ${ARTICULATIONS.slice(0, 8).join(', ')}. ` +
          'text: the short note to write, as the musician would pencil it (e.g. "listen to cello", "rit.", "less vibrato").',
      },
      spoken_quote: { type: 'string', description: 'The exact words from the transcript this comes from.' },
      confidence: { type: 'number', description: '0-1: how sure you are this is an instruction to mark the score AND that type, measure and content are right.' },
    },
  },
};

const WORD_DYN: Record<string, string> = {
  pianissimo: 'pp', piano: 'p', 'mezzo piano': 'mp', 'mezzo-piano': 'mp', 'mezzo forte': 'mf', 'mezzo-forte': 'mf', forte: 'f', fortissimo: 'ff',
  sforzando: 'sfz', sforzato: 'sfz', 'forte piano': 'fp', fortepiano: 'fp', crescendo: 'cresc.', cresc: 'cresc.', diminuendo: 'dim.', decrescendo: 'dim.', dim: 'dim.',
};

/** Bring model or rule output into the canonical content form for each type. */
export function normalizeContent(type: AnnotationType, raw: string): string {
  const c = raw.trim();
  const l = c.toLowerCase();
  switch (type) {
    case 'dynamic': {
      const sub = /^(?:sub(?:ito)?\.?\s+)(.+)$/.exec(l);
      if (sub) return `subito ${normalizeContent('dynamic', sub[1])}`;
      if (WORD_DYN[l]) return WORD_DYN[l];
      return DYNAMICS.includes(l) ? l : l.replace(/\s+/g, '');
    }
    case 'bowing': {
      if (/down/.test(l)) return 'down';
      if (/up/.test(l)) return 'up';
      if (/hook/.test(l)) return 'hooked';
      if (/retake|lift/.test(l)) return 'retake';
      if (/slur/.test(l)) return /end|stop/.test(l) ? 'slur-end' : 'slur-start';
      return l;
    }
    case 'fingering': {
      const m = /^([0-4](?:\s*[-–,]\s*[0-4])*)(?:\s*(?:on|sul)?\s*(?:the\s+)?([EADGC])(?:\s*string)?)?$/i.exec(c);
      if (m) return `${m[1].replace(/\s*[-–,]\s*/g, '-')}${m[2] ? ` on ${m[2].toUpperCase()}` : ''}`;
      return c;
    }
    case 'articulation': return l.replace(/s$/, '') === 'accent' ? 'accent' : l;
    default: return c;
  }
}

/** Clamp and clean a proposal coming from the model. */
export function cleanProposal(p: Proposal, last: number): Proposal {
  const inRange = (n: number) => Number.isInteger(n) && n >= 0 && n <= last + 1;
  const measure = p.measure != null && inRange(p.measure) ? p.measure : null;
  let cands = (p.measure_candidates ?? []).filter(inRange);
  if (measure != null) cands = [];
  return {
    ...p,
    measure,
    measure_candidates: [...new Set(cands)].slice(0, 6),
    beat_hint: p.beat_hint || null,
    content: normalizeContent(p.type, p.content),
    confidence: Math.max(0, Math.min(1, Number(p.confidence) || 0)),
  };
}
