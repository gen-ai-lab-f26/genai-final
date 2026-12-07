'use client';
/**
 * Browser-side orchestration of measure detection for a whole score:
 * rasterise each page at 150 dpi with pdf.js, run the image analysis, run the server's
 * trained measure model when it is installed and combine the two (see detect/model.ts),
 * ask the server's Claude-vision route to read printed numbers etc., then number everything.
 */
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { renderPage } from '../pdf';
import { applyReading, checkPrinted, fromDetection, renumber, type PageReading } from '../measures';
import type { Measure, SystemInfo } from '../types';
import { combine, type ModelBox } from './model';
import { detectPage, rgbaToGray } from './staff';

async function modelAvailable() {
  try { return ((await (await fetch('/api/measures/detect')).json()) as { available: boolean }).available; }
  catch { return false; }
}

async function modelBoxes(img: ImageData): Promise<ModelBox[] | null> {
  const { width: w, height: h, data } = img;
  const rgb = new Uint8Array(w * h * 3);
  for (let i = 0, j = 0; i < w * h; i++, j += 4) { rgb[i * 3] = data[j]; rgb[i * 3 + 1] = data[j + 1]; rgb[i * 3 + 2] = data[j + 2]; }
  try {
    const res = await fetch('/api/measures/detect', { method: 'POST', headers: { 'content-type': 'application/octet-stream', 'x-width': String(w), 'x-height': String(h) }, body: rgb });
    const j = (await res.json()) as { boxes: ModelBox[]; error?: string };
    return res.ok && !j.error ? j.boxes : null;
  } catch { return null; }
}

export async function detectScore(doc: PDFDocumentProxy, onProgress?: (msg: string) => void) {
  let measures: Measure[] = [];
  let systems: SystemInfo[] = [];
  let provider: 'claude' | 'mock' = 'mock';
  const useModel = await modelAvailable();
  let modelPages = 0;
  for (let p = 0; p < doc.numPages; p++) {
    onProgress?.(`Finding staves and barlines on page ${p + 1} of ${doc.numPages}…`);
    const canvas = await renderPage(doc, p, 150);
    const img = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    let det = detectPage(rgbaToGray(img.data, canvas.width, canvas.height));
    if (useModel) {
      onProgress?.(`Running the measure model on page ${p + 1} of ${doc.numPages}…`);
      const boxes = await modelBoxes(img);
      if (boxes) {
        const c = combine(det, boxes);
        det = c.page;
        if (c.used !== 'image-analysis') modelPages++;
      }
    }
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
  return { measures: renumber(measures), systems, provider, modelPages: useModel ? modelPages : null };
}
