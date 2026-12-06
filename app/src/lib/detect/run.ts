'use client';
/**
 * Browser-side orchestration of measure detection for a whole score:
 * rasterise each page at 150 dpi with pdf.js, run the image analysis, ask the
 * server's Claude-vision route to read printed numbers etc., then number everything.
 */
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { renderPage } from '../pdf';
import { applyReading, checkPrinted, fromDetection, renumber, type PageReading } from '../measures';
import type { Measure, SystemInfo } from '../types';
import { detectPage, rgbaToGray } from './staff';

export async function detectScore(doc: PDFDocumentProxy, onProgress?: (msg: string) => void) {
  let measures: Measure[] = [];
  let systems: SystemInfo[] = [];
  let provider: 'claude' | 'mock' = 'mock';
  for (let p = 0; p < doc.numPages; p++) {
    onProgress?.(`Finding staves and barlines on page ${p + 1} of ${doc.numPages}…`);
    const canvas = await renderPage(doc, p, 150);
    const img = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    const det = detectPage(rgbaToGray(img.data, canvas.width, canvas.height));
    const got = fromDetection(p, det);
    measures = measures.concat(got.measures);
    systems = systems.concat(got.systems);
    onProgress?.(`Reading measure numbers on page ${p + 1}…`);
    try {
      const jpeg = canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
      const res = await fetch('/api/measures/read', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ image: jpeg, page: p, firstPage: p === 0,
          systems: det.systems.map((s, i) => ({ index: i, top: s.bbox.y, bottom: s.bbox.y + s.bbox.h, measures: s.measures.length })) }),
      });
      const j = (await res.json()) as { provider: 'claude' | 'mock'; reading: PageReading; error?: string };
      provider = j.provider;
      if (j.error) systems = systems.map((s) => (s.page === p ? { ...s, flags: [...s.flags, 'measure-number reading failed'] } : s));
      const merged = applyReading(measures, systems, p, j.reading);
      measures = merged.measures;
      systems = merged.systems;
    } catch {
      systems = systems.map((s) => (s.page === p ? { ...s, flags: [...s.flags, 'measure-number reading failed'] } : s));
    }
  }
  systems = checkPrinted(measures, systems);
  return { measures: renumber(measures), systems, provider };
}
