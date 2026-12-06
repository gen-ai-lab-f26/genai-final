import type { AnnotationType, TranscriptSegment } from '../types';

/** Output of the propose_annotation tool (the spec's schema). */
export interface Proposal {
  type: AnnotationType;
  measure: number | null;
  measure_candidates?: number[];
  beat_hint?: string | null;
  content: string;
  spoken_quote: string;
  confidence: number;
}

export interface ScoreStructure {
  first: number;
  last: number;
  rehearsal_letters: { letter: string; measure: number }[];
  pickups: { before_measure: number; numbered: number }[];
  multi_measure_rests: { from: number; to: number }[];
  count: number;
}

export interface ExtractRequest {
  /** last ~30 s of transcript; segments with t0 >= newFrom have not been looked at yet */
  transcript: TranscriptSegment[];
  newFrom: number;
  structure: ScoreStructure;
  onScreen: { from: number; to: number } | null;
  previous: { type: string; measure: number | null; content: string } | null;
  forced?: boolean; // "Mark this": no threshold, look at the last ~20 s
}

export interface ExtractResponse {
  provider: 'claude' | 'mock';
  proposals: Proposal[];
  dropped: Proposal[]; // below threshold (kept for debugging and the eval)
  threshold: number;
  error?: string;
}

/** Confidence thresholds, tuned with scripts/eval-extract.ts (see the PR for the sweep). */
export const THRESHOLD = { claude: 0.7, mock: 0.6 } as const;
