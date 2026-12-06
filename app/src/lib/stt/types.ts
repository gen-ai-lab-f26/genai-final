import type { TranscriptSegment } from '../types';

export interface SttEvents {
  onInterim: (text: string) => void;
  onFinal: (seg: TranscriptSegment) => void;
  onUtteranceEnd: () => void;
  onStatus: (s: string) => void;
}

/** Streaming speech-to-text. Times are seconds of session audio (pauses excluded). */
export interface Stt {
  readonly provider: 'deepgram' | 'mock';
  start(stream: MediaStream, clock: () => number): Promise<void>;
  pause(): void;
  resume(): void;
  stop(): void;
}

/** Music vocabulary hints for the recogniser. */
export const KEYTERMS = ['spiccato', 'sul tasto', 'sul ponticello', 'down-bow', 'up-bow', 'détaché', 'martelé', 'col legno', 'pizzicato', 'arco', 'subito', 'crescendo', 'diminuendo', 'sforzando', 'pianissimo', 'fortissimo', 'mezzo forte', 'mezzo piano', 'tenuto', 'staccato', 'hooked bowing', 'retake', 'fingering', 'third finger', 'fourth finger', 'rehearsal letter', 'measure', 'pickup'];
