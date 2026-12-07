/**
 * Server-side runner for the trained measure detector (models/measures.onnx, fetched by
 * `npm run model:fetch`). Loaded once per process. When the file is missing, or
 * STAND_DETECTOR=heuristic is set, available() is false and the browser falls back to
 * the image analysis alone.
 */
import { existsSync } from 'fs';
import path from 'path';
import type { InferenceSession } from 'onnxruntime-node';
import type { ModelBox } from '../detect/model';

export const MODEL_PATH = process.env.STAND_MEASURE_MODEL ?? path.join(process.cwd(), 'models', 'measures.onnx');

export function available() {
  return process.env.STAND_DETECTOR !== 'heuristic' && existsSync(MODEL_PATH);
}

let session: Promise<InferenceSession> | null = null;
async function load() {
  const ort = await import('onnxruntime-node');
  return ort.InferenceSession.create(MODEL_PATH);
}

/** rgb: width*height*3 bytes, row-major. Returns every box of class "system measure". */
export async function detectMeasures(rgb: Uint8Array, width: number, height: number): Promise<ModelBox[]> {
  const ort = await import('onnxruntime-node');
  session ??= load();
  const s = await session;
  const out = await s.run({ [s.inputNames[0]]: new ort.Tensor('uint8', rgb, [1, height, width, 3]) });
  const n = Number(out['num_detections:0'].data[0]);
  const boxes = out['detection_boxes:0'].data as Float32Array; // [y0, x0, y1, x1] per box, 0..1
  const scores = out['detection_scores:0'].data as Float32Array;
  const classes = out['detection_classes:0'].data as Float32Array;
  const res: ModelBox[] = [];
  for (let i = 0; i < n; i++) {
    if (classes[i] !== 1) continue; // 1 = system measure; 2/3 = stave measure / staff
    res.push({ y0: boxes[i * 4], x0: boxes[i * 4 + 1], y1: boxes[i * 4 + 2], x1: boxes[i * 4 + 3], score: scores[i] });
  }
  return res;
}
