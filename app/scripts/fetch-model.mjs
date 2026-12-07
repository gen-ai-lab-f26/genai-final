/**
 * Downloads the trained measure detector to models/measures.onnx (about 114 MB).
 * It is MeasureDetector's Faster R-CNN ResNet-50 (Pacha & Waloschek, MIT licence,
 * https://github.com/OMR-Research/MeasureDetector), converted to ONNX by
 * scripts/convert-model.py. Without it the app uses image analysis alone.
 */
import { createWriteStream, existsSync, mkdirSync, renameSync, statSync } from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';

const URL = 'https://github.com/gen-ai-lab-f26/genai-final/releases/download/measure-model-v1/measures.onnx';
const out = path.join(import.meta.dirname, '..', 'models', 'measures.onnx');
if (existsSync(out) && statSync(out).size > 100e6) {
  console.log(`already there: ${out}`);
  process.exit(0);
}
mkdirSync(path.dirname(out), { recursive: true });
console.log(`downloading ${URL}`);
const res = await fetch(URL);
if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
await pipeline(Readable.fromWeb(res.body), createWriteStream(out + '.part'));
renameSync(out + '.part', out);
console.log(`saved ${out} (${(statSync(out).size / 1e6).toFixed(0)} MB)`);
