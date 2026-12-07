import type { Box } from './detect/staff';
export type { Box };

/** One measure box on a page. Coordinates are page-relative (0..1). */
export interface Measure {
  id: string;
  page: number; // 0-based
  system: number; // index within the page
  bbox: Box; // staff region of the measure (top staff line to bottom staff line)
  number: number; // display number (derived by renumber())
  pickup?: boolean; // anacrusis / incomplete bar: does not consume a number
  span?: number; // multi-measure rest covering `span` bars (default 1)
  letter?: string; // rehearsal letter printed at this measure
  anchor?: number; // a number fixed by the user ("renumber from here") or a printed number
  anchorSource?: 'user' | 'printed';
}

export interface SystemInfo {
  page: number;
  index: number;
  bbox: Box;
  staffSpace: number;
  flags: string[];
  printedStart?: number | null; // number printed at the start of the system (vision)
}

export interface Score {
  id: string;
  title: string;
  createdAt: number;
  pageCount: number;
  pageSizes: { w: number; h: number }[]; // PDF points
  measures: Measure[]; // sorted in reading order
  systems: SystemInfo[];
  detection: {
    status: 'none' | 'running' | 'done' | 'error';
    visionProvider?: 'claude' | 'mock';
    modelPages?: number | null; // pages where the trained measure model was used; null = model not installed
    reviewed?: boolean; // user confirmed in the Measures mode
    error?: string;
  };
}

export type AnnotationType = 'fingering' | 'dynamic' | 'bowing' | 'articulation' | 'text';

export interface Annotation {
  id: string;
  scoreId: string;
  sessionId?: string;
  measure: number | null; // measure number; null while unresolved
  measureCandidates?: number[];
  type: AnnotationType;
  content: string;
  beatHint?: string;
  offset?: { dx: number; dy: number }; // user nudge, as a fraction of the measure box
  status: 'proposed' | 'approved' | 'rejected';
  t?: number; // seconds into the session recording when it was said
  quote?: string;
  confidence?: number;
  forced?: boolean; // produced by "Mark this"
  createdAt: number;
  decidedAt?: number; // when approved or rejected
}

export interface TranscriptSegment {
  t0: number; // seconds into the session
  t1: number;
  text: string;
}

export interface Session {
  id: string;
  scoreId: string;
  startedAt: number;
  endedAt?: number; // missing = still recording, or the tab died (recovered on load)
  duration: number; // seconds of audio stored
  mimeType: string;
  chunkCount: number;
  transcript: TranscriptSegment[];
  sttProvider?: 'deepgram' | 'mock';
  recovered?: boolean;
}

export interface AudioChunk {
  sessionId: string;
  seq: number;
  blob: Blob;
  t: number; // seconds of audio up to the end of this chunk
}
