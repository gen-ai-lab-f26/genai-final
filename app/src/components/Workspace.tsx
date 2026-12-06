'use client';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { getPdf, getScore } from '@/lib/db';
import { openPdf } from '@/lib/pdf';
import type { Score } from '@/lib/types';
import { Header } from './Header';
import { ScoreView } from './ScoreView';

export function Workspace() {
  const { id } = useParams<{ id: string }>();
  const [score, setScore] = useState<Score | null | undefined>(undefined);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);

  useEffect(() => {
    (async () => {
      const s = await getScore(id);
      setScore(s ?? null);
      const pdf = s && (await getPdf(id));
      if (pdf) setDoc(await openPdf(pdf));
    })();
  }, [id]);

  if (score === undefined) return <div className="empty">Loading score…</div>;
  if (score === null) return (<><Header /><div className="empty">That score isn’t on this device. <a href="/">Back to your scores</a></div></>);

  return (
    <>
      <Header><span className="piece"><b data-testid="title">{score.title}</b> · {score.pageCount} p.</span></Header>
      <div className="ws">
        <div>{doc && <ScoreView doc={doc} sizes={score.pageSizes} />}</div>
        <aside className="side" />
      </div>
    </>
  );
}
