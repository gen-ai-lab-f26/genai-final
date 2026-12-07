# Stand: live practice annotation (v1)

The first working version of the loop in
[docs/superpowers/specs/2026-12-06-live-practice-annotation-design.md](../docs/superpowers/specs/2026-12-06-live-practice-annotation-design.md):
upload a PDF part, check the detected measures, practice with the recording on, say what belongs on
the music, approve it from a corner card, see it pencilled on the score, and play back any session
from the moment a mark was spoken.

## Run

```bash
npm install
```

```bash
ANTHROPIC_API_KEY=... DEEPGRAM_API_KEY=... npm run dev
```

Both keys are read on the server only. Without a key, that part runs on a clearly marked mock:

| Missing key | Stand-in | How it shows |
|---|---|---|
| `ANTHROPIC_API_KEY` | Measure reading returns nothing (numbering by counting only); annotation extraction uses keyword rules (`src/lib/extract/rules.ts`) | striped MOCK MODE banner, `mock` badges on the Measures panel and every proposal card |
| `DEEPGRAM_API_KEY` | `MockStt`: doesn't listen; a "Type what you'd say" box stands in for speech | banner, `mock` badge in the Listening panel |

`STAND_FORCE_MOCK=1` forces both mocks even with keys set (the e2e suite uses it so it is deterministic).

### Trained measure model (optional, recommended for piano and scans)

```bash
npm run model:fetch      # downloads models/measures.onnx (~114 MB)
```

Measure boxes come from image analysis (`src/lib/detect/staff.ts`), which is exact on
single-staff parts but splits the hands or misses barlines on many piano scores and scans.
With the model installed, the server also runs [MeasureDetector](https://github.com/OMR-Research/MeasureDetector)
(Pacha & Waloschek, MIT; Faster R-CNN converted to ONNX by `scripts/convert-model.py`, about 4 s
a page on CPU), and `src/lib/detect/model.ts` picks, line by line, whichever reading fits:
the model for multi-staff lines and pages the image analysis can't read, the image analysis
everywhere else. The Measures panel says how many pages the model read. Without the file, or
with `STAND_DETECTOR=heuristic`, only the image analysis runs. `npm run model:report` scores
the combination on the fixtures.

## Checks

The tests need two things `npm install` doesn't provide:

- **Poppler** (`pdftoppm`), which the detection tests and `detect:report` use to rasterize the fixture PDFs.
  macOS: `brew install poppler`. Debian/Ubuntu: `sudo apt install poppler-utils`.
- **Playwright's Chromium**, for the e2e suite: `npx playwright install chromium`.

```bash
npm test                 # unit: detection vs hand counts, numbering/edit tools, extraction
```

```bash
npm run detect:report    # per-page detected vs expected measure counts on the fixtures
```

```bash
npm run eval:extract     # extraction eval (Claude if ANTHROPIC_API_KEY is set, else the mock)
```

```bash
npm run eval:extract -- --set extraction-holdout
```

```bash
npm run e2e              # Playwright, fake mic = fixtures/audio/practice-speech.wav
```

The e2e config builds the app and starts it on port 3210 with Chrome's
`--use-fake-device-for-media-stream --use-file-for-fake-audio-capture=<wav>`.

## Layout

- `src/lib/db.ts`: the single data-access module (IndexedDB: scores, PDFs, sessions, audio chunks, annotations)
- `src/lib/detect/staff.ts`: image analysis (staves, barlines, skew); `src/lib/detect/model.ts` combines it with the trained model's boxes (`src/app/api/measures/detect`); `src/lib/detect/run.ts` runs it per page and asks `/api/measures/read` (Claude vision) for printed numbers, letters, multi-rests, pickups
- `src/lib/measures.ts`: numbering and the correction edits
- `src/lib/session/`: recorder (3 s chunks straight to IndexedDB), wake lock, the practice hook
- `src/lib/stt/`: Deepgram streaming client and the mock
- `src/lib/extract/`: tool schema, prompt, Claude call, rule mock, threshold
- `src/app/api/`: `measures/read`, `extract`, `stt/token` (short-lived Deepgram token), `status`
- `src/components/`: workspace, measure layer and panel, popup queue, annotation overlay, session player

## Fixtures

- `fixtures/scores/`: public-domain parts engraved with Verovio from music21-corpus encodings
  (`generate.py`), a simulated phone scan (`make_scan.py`), and hand-counted `expected.json`;
  `rachmaninoff-prelude-op3-2-piano-lilypond.pdf` is from the Mutopia Project (CC BY-SA 4.0).
- `fixtures/audio/practice-speech.wav`: espeak-ng speech over a synthesized bowed-string line
  (`python3 fixtures/audio/make_wav.py`; utterances and timings in `script.json`).
- `fixtures/eval/`: extraction eval sets and saved results.
