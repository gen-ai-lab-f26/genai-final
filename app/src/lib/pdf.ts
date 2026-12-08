'use client';
import type { PDFDocumentProxy } from 'pdfjs-dist';

let lib: typeof import('pdfjs-dist') | null = null;
async function pdfjs() {
  if (!lib) {
    lib = await import('pdfjs-dist');
    lib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  }
  return lib;
}

export async function openPdf(blob: Blob): Promise<PDFDocumentProxy> {
  const p = await pdfjs();
  return p.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
}

/**
 * Render a page to a canvas at the given dpi (PDF user space is 72 dpi).
 * Aborting `signal` cancels the pdf.js render task; the promise then rejects.
 */
export async function renderPage(doc: PDFDocumentProxy, index: number, dpi: number, canvas = document.createElement('canvas'), signal?: AbortSignal) {
  const page = await doc.getPage(index + 1);
  const vp = page.getViewport({ scale: dpi / 72 });
  canvas.width = Math.round(vp.width);
  canvas.height = Math.round(vp.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  signal?.throwIfAborted();
  const task = page.render({ canvas, canvasContext: ctx, viewport: vp });
  const cancel = () => task.cancel();
  signal?.addEventListener('abort', cancel, { once: true });
  try { await task.promise; } finally { signal?.removeEventListener('abort', cancel); }
  return canvas;
}

export async function pageSizes(doc: PDFDocumentProxy) {
  const out: { w: number; h: number }[] = [];
  for (let i = 0; i < doc.numPages; i++) {
    const vp = (await doc.getPage(i + 1)).getViewport({ scale: 1 });
    out.push({ w: vp.width, h: vp.height });
  }
  return out;
}
