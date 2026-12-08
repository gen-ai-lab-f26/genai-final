'use client';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { renderPage } from '@/lib/pdf';

interface Props {
  doc: PDFDocumentProxy;
  sizes: { w: number; h: number }[];
  overlay?: (page: number) => ReactNode;
  onVisible?: (pages: number[]) => void;
}

/** All pages stacked; each page gets an absolutely positioned overlay in page-relative units. */
export function ScoreView({ doc, sizes, overlay, onVisible }: Props) {
  const visible = useRef(new Set<number>());
  return (
    <div className="pages" data-testid="pages">
      {sizes.map((s, i) => (
        <Page key={i} doc={doc} index={i} size={s} onShown={(shown) => {
          if (shown) visible.current.add(i); else visible.current.delete(i);
          onVisible?.([...visible.current].sort((a, b) => a - b));
        }}>
          {overlay?.(i)}
        </Page>
      ))}
    </div>
  );
}

function Page({ doc, index, size, children, onShown }: { doc: PDFDocumentProxy; index: number; size: { w: number; h: number }; children?: ReactNode; onShown: (v: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(false);
  const [rendered, setRendered] = useState(false);
  const shownCb = useRef(onShown);
  useEffect(() => { shownCb.current = onShown; });

  useEffect(() => {
    const el = ref.current!;
    const ioNear = new IntersectionObserver(([e]) => { if (e.isIntersecting) setNear(true); }, { rootMargin: '1200px 0px' });
    const ioShown = new IntersectionObserver(([e]) => shownCb.current(e.isIntersecting), { threshold: 0.25 });
    ioNear.observe(el); ioShown.observe(el);
    return () => { ioNear.disconnect(); ioShown.disconnect(); };
  }, []);

  useEffect(() => {
    if (!near || rendered) return;
    // Each attempt draws into its own offscreen canvas and is cancelled on cleanup.
    // Rendering straight into the shared canvas let a second attempt (strict mode,
    // a new doc) start while the first was still drawing: pdf.js rejected it and
    // the resized canvas came out scrambled.
    const ac = new AbortController();
    const cssWidth = Math.min(900, ref.current!.clientWidth || 900);
    const dpi = (cssWidth * Math.min(2, window.devicePixelRatio || 1) * 72) / size.w;
    renderPage(doc, index, dpi, undefined, ac.signal).then((off) => {
      if (ac.signal.aborted) return;
      const c = canvas.current!;
      c.width = off.width; c.height = off.height;
      c.getContext('2d')!.drawImage(off, 0, 0);
      setRendered(true);
    }).catch((e) => { if (!ac.signal.aborted) console.error(`Could not render page ${index + 1}`, e); });
    return () => ac.abort();
  }, [near, rendered, doc, index, size.w]);

  return (
    <div className="page" ref={ref} data-page={index} data-rendered={rendered || undefined} style={{ aspectRatio: `${size.w} / ${size.h}` }}>
      <canvas ref={canvas} />
      <div className="ov">{children}</div>
      <span className="pageno">p. {index + 1}</span>
    </div>
  );
}
