/**
 * The one data-access module. v1 keeps everything (PDFs, audio, records) in the
 * browser's IndexedDB; swapping this file for a server-backed implementation is the
 * migration path once accounts and ensembles arrive.
 */
'use client';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Annotation, AudioChunk, Score, Session, TranscriptSegment } from './types';

interface StandDB extends DBSchema {
  scores: { key: string; value: Score };
  pdfs: { key: string; value: { scoreId: string; blob: Blob } };
  sessions: { key: string; value: Session; indexes: { byScore: string } };
  chunks: { key: [string, number]; value: AudioChunk; indexes: { bySession: string } };
  annotations: { key: string; value: Annotation; indexes: { byScore: string; bySession: string } };
}

let dbp: Promise<IDBPDatabase<StandDB>> | null = null;
function db() {
  if (!dbp) {
    dbp = openDB<StandDB>('stand', 1, {
      upgrade(d) {
        d.createObjectStore('scores', { keyPath: 'id' });
        d.createObjectStore('pdfs', { keyPath: 'scoreId' });
        d.createObjectStore('sessions', { keyPath: 'id' }).createIndex('byScore', 'scoreId');
        d.createObjectStore('chunks', { keyPath: ['sessionId', 'seq'] }).createIndex('bySession', 'sessionId');
        const a = d.createObjectStore('annotations', { keyPath: 'id' });
        a.createIndex('byScore', 'scoreId');
        a.createIndex('bySession', 'sessionId');
      },
    });
    // ask the browser not to evict recordings under storage pressure
    navigator.storage?.persist?.().catch(() => {});
  }
  return dbp;
}

// scores
export async function listScores() { return (await (await db()).getAll('scores')).sort((a, b) => b.createdAt - a.createdAt); }
export async function getScore(id: string) { return (await db()).get('scores', id); }
export async function putScore(s: Score) { await (await db()).put('scores', s); }
export async function getPdf(scoreId: string) { return (await (await db()).get('pdfs', scoreId))?.blob; }
export async function addScore(s: Score, pdf: Blob) {
  const tx = (await db()).transaction(['scores', 'pdfs'], 'readwrite');
  await Promise.all([tx.objectStore('scores').put(s), tx.objectStore('pdfs').put({ scoreId: s.id, blob: pdf }), tx.done]);
}
export async function deleteScore(id: string) {
  const d = await db();
  for (const s of await d.getAllFromIndex('sessions', 'byScore', id)) await deleteSession(s.id);
  for (const a of await d.getAllFromIndex('annotations', 'byScore', id)) await d.delete('annotations', a.id);
  await d.delete('pdfs', id);
  await d.delete('scores', id);
}

// sessions + audio
export async function listSessions(scoreId: string) {
  return (await (await db()).getAllFromIndex('sessions', 'byScore', scoreId)).sort((a, b) => b.startedAt - a.startedAt);
}
export async function getSession(id: string) { return (await db()).get('sessions', id); }
export async function putSession(s: Session) { await (await db()).put('sessions', s); }
/** Read-modify-write a session in one transaction (so a concurrent chunk write isn't lost). */
export async function updateSession(id: string, f: (s: Session) => Session) {
  const tx = (await db()).transaction('sessions', 'readwrite');
  const s = await tx.store.get(id);
  if (s) await tx.store.put(f(s));
  await tx.done;
}
/** Store one audio chunk and bump the session's duration in the same transaction. */
export async function appendChunk(c: AudioChunk) {
  const tx = (await db()).transaction(['chunks', 'sessions'], 'readwrite');
  await tx.objectStore('chunks').put(c);
  const s = await tx.objectStore('sessions').get(c.sessionId);
  if (s) await tx.objectStore('sessions').put({ ...s, duration: Math.max(s.duration, c.t), chunkCount: Math.max(s.chunkCount, c.seq + 1) });
  await tx.done;
}
/** Append transcript segments without racing the chunk writer (same store, separate transaction). */
export async function appendTranscript(sessionId: string, segs: TranscriptSegment[]) {
  const tx = (await db()).transaction('sessions', 'readwrite');
  const s = await tx.store.get(sessionId);
  if (s) await tx.store.put({ ...s, transcript: [...s.transcript, ...segs] });
  await tx.done;
}
export async function getChunks(sessionId: string) {
  return (await (await db()).getAllFromIndex('chunks', 'bySession', sessionId)).sort((a, b) => a.seq - b.seq);
}
export async function getAudio(sessionId: string, mimeType: string) {
  const chunks = await getChunks(sessionId);
  return new Blob(chunks.map((c) => c.blob), { type: mimeType });
}
export async function deleteSession(id: string) {
  const d = await db();
  for (const c of await d.getAllFromIndex('chunks', 'bySession', id)) await d.delete('chunks', [c.sessionId, c.seq]);
  await d.delete('sessions', id);
}
/** Sessions that never got an end time (the tab was killed): close them using what was stored. */
export async function recoverSessions(scoreId: string) {
  const out: Session[] = [];
  for (const s of await listSessions(scoreId)) {
    if (!s.endedAt) {
      const fixed = { ...s, endedAt: s.startedAt + s.duration * 1000, recovered: true };
      await updateSession(s.id, (x) => ({ ...x, endedAt: fixed.endedAt, recovered: true }));
      out.push(fixed);
    }
  }
  return out;
}

// annotations
export async function listAnnotations(scoreId: string) {
  return (await (await db()).getAllFromIndex('annotations', 'byScore', scoreId)).sort((a, b) => a.createdAt - b.createdAt);
}
export async function putAnnotation(a: Annotation) { await (await db()).put('annotations', a); }
export async function deleteAnnotation(id: string) { await (await db()).delete('annotations', id); }
