/**
 * How each annotation is drawn. Glyphs come from Bravura (SMuFL); words in italics
 * as a musician would pencil them. Sizes are in staff spaces (SMuFL: 1 em = 4 spaces).
 */
import type { AnnotationType } from './types';

export type Run =
  | { kind: 'glyph'; text: string; size: number } // Bravura, size in staff spaces (em)
  | { kind: 'word'; text: string; size: number; italic?: boolean; bold?: boolean }
  | { kind: 'arc'; dir: 'start' | 'end' | 'full'; width: number }; // slur sketch, width in spaces

const DYN_LETTERS: Record<string, string> = { p: '', m: '', f: '', r: '', s: '', z: '', n: '' };
const FINGER = (d: string) => String.fromCodePoint(0xed10 + Number(d));
const ART_GLYPH: Record<string, string> = { accent: '', staccato: '', tenuto: '', staccatissimo: '', marcato: '' };
const ART_WORD: Record<string, string> = {
  spiccato: 'spicc.', 'sul tasto': 's.t.', 'sul ponticello': 's.p.', 'col legno': 'c.l.', 'martelé': 'mart.', martele: 'mart.',
  'détaché': 'dét.', detache: 'dét.', 'sautillé': 'saut.', sautille: 'saut.', portato: 'port.', pizz: 'pizz.', 'pizz.': 'pizz.', pizzicato: 'pizz.',
};

export function runs(type: AnnotationType, content: string): Run[] {
  const c = content.trim();
  switch (type) {
    case 'fingering': {
      const m = /^([0-4](?:-[0-4])*)(?: on ([A-G]))?$/.exec(c);
      if (!m) return [{ kind: 'word', text: c, size: 1.5 }];
      const out: Run[] = [{ kind: 'glyph', text: m[1].split('-').map(FINGER).join(''), size: 4 }];
      if (m[2]) out.push({ kind: 'word', text: m[2], size: 1.3, italic: true });
      return out;
    }
    case 'dynamic': {
      const sub = /^subito (.+)$/.exec(c);
      if (sub) return [{ kind: 'word', text: 'sub.', size: 1.6, italic: true }, ...runs('dynamic', sub[1])];
      if (/^[pmfrszn]+$/.test(c)) return [{ kind: 'glyph', text: [...c].map((x) => DYN_LETTERS[x]).join(''), size: 4 }];
      return [{ kind: 'word', text: c, size: 1.7, italic: true }];
    }
    case 'bowing':
      if (c === 'down') return [{ kind: 'glyph', text: '', size: 4 }];
      if (c === 'up') return [{ kind: 'glyph', text: '', size: 4 }];
      if (c === 'retake') return [{ kind: 'glyph', text: '', size: 4 }];
      if (c === 'slur-start') return [{ kind: 'arc', dir: 'start', width: 4 }];
      if (c === 'slur-end') return [{ kind: 'arc', dir: 'end', width: 4 }];
      if (c === 'hooked') return [{ kind: 'arc', dir: 'full', width: 3 }, { kind: 'word', text: 'hook', size: 1.2, italic: true }];
      return [{ kind: 'word', text: c, size: 1.5, italic: true }];
    case 'articulation': {
      const l = c.toLowerCase();
      if (ART_GLYPH[l]) return [{ kind: 'glyph', text: ART_GLYPH[l], size: 4 }];
      return [{ kind: 'word', text: ART_WORD[l] ?? c, size: 1.6, italic: true }];
    }
    default:
      return [{ kind: 'word', text: c, size: 1.6, italic: true }];
  }
}

/** Rough advance width of a run in staff spaces (good enough for placement and hit boxes). */
export function runWidth(r: Run): number {
  if (r.kind === 'arc') return r.width;
  if (r.kind === 'glyph') return [...r.text].length * r.size * 0.32;
  return r.text.length * r.size * 0.5;
}
export const marksWidth = (rs: Run[]) => rs.reduce((a, r) => a + runWidth(r), 0) + Math.max(0, rs.length - 1) * 0.4;

export const TYPE_LABEL: Record<AnnotationType, string> = { fingering: 'Fingering', dynamic: 'Dynamic', bowing: 'Bowing', articulation: 'Articulation', text: 'Text' };
export const TYPE_COLOR: Record<AnnotationType, string> = {
  fingering: 'var(--k-fingering)', bowing: 'var(--k-bowing)', dynamic: 'var(--k-dynamic)', articulation: 'var(--k-articulation)', text: 'var(--k-text)',
};
