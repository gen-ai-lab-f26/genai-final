# TEST_LOG.md: baseline, checks, testers, fixes

Log as you go. A check you ran beats a check you planned. Never invent a result, a tester or a quote, and label anything simulated or synthetic.

## 1. Baseline

*The easy option your product has to beat: doing it by hand, or pasting it into a plain AI chat.*

- **Baselines we used:**
  1. **Plain AI chat** (run Dec 8, checks 1–4). We gave the same inputs to a plain Claude chat (Sonnet, the same model family the app uses) with no app prompt and no tools. For checks 3–4 it got the 77 sentences pasted in as one list, plus the part's layout a musician would type (pickup, bars 1–52, the long rest, letters A and B). For checks 1–2 it got each page as an image and the question "how many measures are in each line?". It ran blind: it saw only the inputs, never the answer keys. Prompts, answers and the scoring script are in `app/fixtures/baseline/`.
  2. **Pencil**, which is what string players do today. The player stops, puts the instrument down, finds the bar and writes. In an orchestra rehearsal everyone does that at once, and some forget. **Not timed yet.**
- **Model or tool:** Claude Sonnet in a plain chat; pencil and paper

## 2. Checks (at least five, one meant to break it)

All five were run with the code in `app/` (re-checked Dec 8; unit tests: 39 passed, 4 skipped). Commands are in `app/README.md`. Inputs are synthetic or public-domain fixtures, labelled below.

**Important:** checks 3 and 4 used the **keyword-rule mock** extractor (`src/lib/extract/rules.ts`), not Claude, because no `ANTHROPIC_API_KEY` was set. The Claude numbers are still to be measured.

| # | Check | Input | Baseline result | Our result | Notes |
| --- | --- | --- | --- | --- | --- |
| 1 | Measures found on printed parts match hand counts (`npm run detect:report`) | 6 public-domain scores engraved with Verovio (violin, viola, cello, piano), 12 pages, hand-counted in `fixtures/scores/expected.json` | Chat: 11/12 pages exact (one bar short on the etude's first line, the one with the pickup). Gives counts only, not where each bar is on the page | 12/12 pages exact (all systems match) | Piano pages flag narrow key-change boxes for a check instead of guessing |
| 2 | A phone scan doesn't fail silently | Simulated skewed phone scan of a Beethoven violin page (`make_scan.py`), 40 measures | Chat: 40/40, every line right. No warning needed, but also no positions | 39/40 measures found; all 10 systems flagged "skewed scan" | The one miss is visible to the user, which is what the design asks for |
| 3 | Instructions become proposals; non-instructions stay silent (`npm run eval:extract`) | Tuning set: 57 written utterances, 24 of them negatives (counting, self-talk) | Chat: 24/24 negatives silent; right type and bar for 91% (31/34). Only 47% also in the notation format the score needs ("3rd finger on D" instead of "3 on D") | Mock: 24/24 negatives silent, 100% popup precision, 94% recall at threshold 0.6 | Synthetic text, not real audio. Misses: "third finger", "accent the second beat" (no measure said) |
| 4 | Same, on a held-out set never used for tuning (`--set extraction-holdout`) | 20 written utterances, 8 negatives | Chat: 8/8 negatives silent; right type and bar for 83% (10/12), same as the mock on that measure | Mock: 8/8 negatives silent, 80% precision, 67% recall | Worse than on the tuning set: relative phrasing ("this one up-bow", "and staccato on the same notes") is missed |
| 5 | Meant to break it: kill the browser mid-recording (`e2e/m3-recording.spec.ts`) | Fake mic (espeak-ng speech over a synthesized violin line), browser SIGKILLed 13 s into a session, then relaunched | n/a: a plain chat doesn't record. Its stand-in, a phone voice memo, wasn't tested | 12.1 s of audio recovered, 0.9 s lost | Re-run Dec 8 on commit `756b1c0`: "killed at 13.0 s; stored 12.1 s in 4 chunks, decodes to 12.1 s; lost 0.9 s". Session is closed from what was stored and marked "recovered" |

**What the baseline taught us.** A plain AI chat understands the sentences and counts the measures about as well as Stand does. Its misses were about placement, not understanding: "the pickup to letter B" was left without a bar, and "retake", "pizz" and "sul tasto" were filed as text instead of bowing or articulation. So the case for Stand rests on everything around understanding: listening live instead of recording, transcribing and pasting afterwards; knowing where each bar sits on the page so a mark can be drawn there; and approving with one tap without putting the instrument down. It does not rest on being smarter about language. Checks 3–4 compare the chat with our keyword stand-in, not with Stand's Claude extractor, which we still haven't run (no API key).

## 3. Outside testers (2–3, no coaching)

*People outside your team. Hand it over, stay quiet, and write down what happens.*

Neither tester was coached: each got the prototype or app with no walkthrough or instructions, and we only watched and took notes.

| Tester (role, not name) | Date | What they tried | Where they got stuck | What we changed |
| --- | --- | --- | --- | --- |
| Cellist, NYU Steinhardt, Class of 2028 | Dec 5 | Clicked through the prototype (`prototype/index.html`), a mockup with no AI behind it | Measures need to be numbered so a player can say a bar out loud instead of pointing or writing it in, as they usually would | Every measure is now numbered on the score, with the numbers checked in the Measures panel (v1 app, Dec 6) |
| Cellist, Eastman School of Music, Class of 2029 | Dec 6 | Used the working app (`app/`, v1) | (1) Edits must be approved before they go on the score. (2) Ensembles often debate a phrase before settling, so the app must tell which suggestion was the one actually agreed on | (1) Every mark goes through an Approve / Edit / Reject card first. (2) Not built yet: ensemble mode is out of scope for v1; flagging debated-but-unsettled points as open questions is in INTENT.md |

## 4. One real failure, and the fix

- **What broke:** Piano (grand-staff) scores came out as one box per staff, with each hand on its own line. Real barlines were rejected as stems because they run from one staff into the next.
- **How we found it:** We noticed it while deliberately testing an edge case: a piano score where each hand was split across two staves, four staves in all. The test scores for the fix were Joplin, *Maple Leaf Rag*, and Clara Schumann, Polonaise op. 1 no. 1.
- **What we changed:** Staves joined by a line at their left edge are now grouped into one system, and a barline must run unbroken from the top staff to the bottom one (commit `5cf2a9c`). For LilyPond engravings and old scans, where image analysis still split the hands, we added a trained measure detector (MeasureDetector, converted to ONNX) and use it line by line where it fits better (commit `e5ebdb0`).
- **How we checked the fix:** The two piano scores were added to the fixtures with answer keys; unit tests, `npm run detect:report` (all 5 piano pages exact) and an in-browser e2e test on a Rachmaninoff LilyPond score.

## 5. Known limits

*What it still can't do, or does badly. Say it before someone else finds it.*

- **No result yet with Claude or real speech-to-text.** Every extraction number above is the keyword mock on written sentences. The end-to-end test uses synthetic speech (espeak-ng) over a synthesized violin, not a real instrument in a real room.
- **Relative references are weak.** "This one", "the same notes", "from the pickup" without a number are often missed or need the user to pick the measure.
- **Scans are rough.** A skewed phone scan loses measures and flags every system; real phone photos (curved pages, shadows) have not been tried.
- **Single user, single device.** Everything is stored in the browser (IndexedDB). No sharing with a teacher or quartet, no sync, no backup.
- **Not built yet:** theory/history context, the "Ask" search, per-passage tempo presets (prototype only); placing a mark on a specific note (v1 places by measure).
- **Long sessions on iPad/iOS Safari** (storage quota, backgrounding) haven't been tested.
