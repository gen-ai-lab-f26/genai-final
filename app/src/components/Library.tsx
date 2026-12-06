'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { addScore, deleteScore, listScores } from '@/lib/db';
import { uid } from '@/lib/measures';
import { openPdf, pageSizes } from '@/lib/pdf';
import type { Score } from '@/lib/types';
import { Header } from './Header';

export function Library() {
  const [scores, setScores] = useState<Score[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => { listScores().then(setScores); }, []);

  async function upload(file: File) {
    setError(null);
    if (file.type && file.type !== 'application/pdf') return setError('Please choose a PDF file.');
    setBusy(`Opening ${file.name}…`);
    try {
      const doc = await openPdf(file);
      const score: Score = {
        id: uid(),
        title: file.name.replace(/\.pdf$/i, '').replace(/[-_]+/g, ' '),
        createdAt: Date.now(),
        pageCount: doc.numPages,
        pageSizes: await pageSizes(doc),
        measures: [],
        systems: [],
        detection: { status: 'none' },
      };
      await addScore(score, file);
      router.push(`/score/${score.id}`);
    } catch (e) {
      setError(`Could not open that PDF: ${(e as Error).message}`);
      setBusy(null);
    }
  }

  return (
    <>
      <Header><span className="piece">Your scores</span></Header>
      <main className="library">
        <label
          className={`drop${over ? ' over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) upload(f); }}
        >
          <div style={{ fontWeight: 600, marginBottom: 6 }}>{busy ?? 'Upload a score (PDF)'}</div>
          <div className="hint">Drop a PDF here or choose one. It stays on this device.</div>
          <input type="file" accept="application/pdf" data-testid="upload" style={{ marginTop: 12 }} disabled={!!busy}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); }} />
          {error && <div className="badge warn" style={{ marginTop: 10 }}>{error}</div>}
        </label>
        <section className="card">
          {scores === null ? <div className="empty">Loading…</div> : scores.length === 0 ? <div className="empty">No scores yet.</div> : (
            <ul className="scorelist" data-testid="scorelist">
              {scores.map((s) => (
                <li key={s.id}>
                  <Link className="title" href={`/score/${s.id}`}>{s.title}</Link>
                  <span className="hint">{s.pageCount} page{s.pageCount === 1 ? '' : 's'} · {s.measures.length ? `${new Set(s.measures.map((m) => m.number)).size} measures` : 'measures not detected yet'}</span>
                  <span className="spacer" />
                  <button className="btn small" onClick={async () => {
                    if (!confirm(`Delete “${s.title}” with all its sessions and marks?`)) return;
                    await deleteScore(s.id); setScores(await listScores());
                  }}>Delete</button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </>
  );
}
