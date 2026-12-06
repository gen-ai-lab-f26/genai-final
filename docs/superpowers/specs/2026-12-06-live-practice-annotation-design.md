# Stand: live practice annotation (design)

Date: 2026-12-06 · Status: draft, awaiting approval

## Intent

Stand is a single workspace for one piece of music, aimed at conservatory-level string players (see [INTENT.md](../../../INTENT.md)). This design covers the first working version of the core loop. The existing [prototype/index.html](../../../prototype/index.html) only simulates it.

1. The musician uploads a score as a **PDF**.
2. The app finds the measures on each page and their numbers.
3. The musician presses **Start practice** and practices as usual. The session is recorded.
4. An AI listens in. When the musician says something that belongs on the music ("bar 34, third finger on the D", "make that a subito piano", "up-bow at the pickup to C"), it drafts an annotation. A **popup** asks the musician to approve, edit or reject it, and practice continues without stopping the recording.
5. Approved annotations (fingerings, dynamics, bowings, text notes) are drawn on the score at the right measure.
6. The musician can play back past sessions, and jump to the moment each annotation was spoken.

Why: musicians lose most of what they decide or are told during practice and lessons, and marking a part by hand breaks concentration. Speaking a marking out loud and confirming it with one tap keeps their attention on the music.

## Goals

- Upload a PDF and have measures numbered and outlined on every page with little or no manual fixing for a typical printed part.
- Record an entire practice session (30–90 min) without dropping audio.
- Live, spoken-instruction → proposed annotation → approve popup, with roughly 2–5 s latency from the end of the sentence to the popup.
- Annotations drawn on the score in recognizable notation-style form, and kept on the score after reload.
- A session list with playback, and annotations linked to their moment in the recording.

## Non-goals (v1)

- Ensemble or quartet sharing, teacher accounts, and multiple users. v1 is a single user on a single device.
- Theory and history context, the "Ask" search, and tempo presets per passage. These exist in the prototype only.
- Pitch, intonation or rhythm analysis of the playing itself. The AI listens to **speech**, not to the music.
- Placing annotations on a specific notehead. v1 places them by measure, with the user able to nudge them within the measure.
- Optical music recognition (reading the notes themselves).
- A native iPad app.

## Anti-goals (failure even if it "works")

- Popups interrupting practice for things that weren't instructions (self-talk, counting out loud, "ugh"). A noisy popup stream is worse than no feature.
- Anything written to the score without explicit approval.
- Losing a session recording because a network call failed.
- Measure numbers that are silently wrong. If detection is unsure, show it.

## Constraints

- Scores arrive as PDFs. These are mostly clean printed parts (IMSLP, publisher PDFs), sometimes phone scans.
- Practice happens with an instrument playing loudly next to the mic. Speech usually happens in the pauses.
- API keys (Claude, speech-to-text) must not be shipped to the browser.
- Cost target from INTENT: roughly $0.30–0.55 per hour of recorded practice.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | Web app with a small server. The browser records audio and streams it to a real-time speech-to-text service, Claude extracts annotations, and the server holds the keys. | Needs hosting and paid APIs. This is the only option that is reliable enough to be a product. |
| B | Browser only. It uses the browser's built-in speech recognition and a Claude key the user pastes in. | Free and fast to build, but works reliably only in Chrome, stops and restarts mid-session, and handles instrument noise poorly. Demo-grade. |
| C | Native iPad app. | It's where musicians read scores, and it supports Pencil. But it's far more work and slower to iterate. It makes sense later. |

The user picked **A**.

## Decided

- **Score format:** PDF. The user said this is what musicians actually have.
- **Platform:** web app with a server-side component (approach A).
- **Listening mode:** always on during a session, but a popup appears only when the model is confident the speech was an instruction about the score. A **"Mark this"** button (and keyboard shortcut) forces extraction from the last ~20 s of speech when the user wants it. This was my proposal and the user accepted it along with approach A.
- **Approval:** every annotation goes through a popup before it reaches the score.

## Design

### 1. Score upload and measure detection

- The PDF is rendered in the browser with pdf.js.
- On upload, each page is rasterized at about 150 dpi and sent to the server. A measure-detection step there returns, per page, a list of **systems**, each with its measures as `{number, bbox}` in page-relative coordinates.
- Recommended method (the builder may adjust): a **hybrid**.
  - Image analysis finds staff systems (horizontal line projections) and barlines (long vertical runs that span the staff). This gives precise boxes.
  - Claude vision (Sonnet 5.5) reads the page for things image analysis can't: printed measure numbers at the start of each system, rehearsal letters, multi-measure rests, pickup bars, repeats and first or second endings. These set the numbering.
  - Numbering runs continuously across pages. If the counts and the printed numbers disagree, that system is flagged.
- **Correction UI:** a "Measures" mode shows the boxes over the PDF. The user can drag boundaries, split or merge a measure, renumber from a given measure onward, and mark a measure as a pickup. Flagged systems are highlighted. Detection results are saved, so this happens once per score.

### 2. Practice session

- **Start practice** asks for mic permission and then starts two things in parallel:
  1. **Recording:** `MediaRecorder` (Opus/WebM) writes chunks to local storage every few seconds, so a crash or network drop loses at most a few seconds.
  2. **Live transcription:** the audio is streamed to a real-time speech-to-text API. Deepgram or AssemblyAI both work. Use a short-lived token minted by the server, so the browser never holds the real key. Turn on music and vocabulary hints ("spiccato", "sul tasto", "down-bow", ordinal fingers, measure/bar/letter).
- Session UI: the score stays the main view. A slim top bar shows the elapsed time, a recording indicator, a **Mark this** button, Pause and End.

### 3. Extraction (when the AI decides to propose)

- When the speech-to-text service reports the end of an utterance, the server sends the **last ~30 s of transcript plus the score's structure** (measure numbers, rehearsal letters, pickups, and the measure currently on screen) to Claude with a single `propose_annotation` tool. Recommended model: Sonnet 5.5 for cost and latency; Opus 5.5 only if quality testing shows it's needed.
- Tool output: `{ type: fingering | dynamic | bowing | articulation | text, measure: number | null, measure_candidates?: number[], beat_hint?: string, content, spoken_quote, confidence }`.
  - `content` is structured per type: fingering = digit(s) plus an optional string; dynamic = `pp…ff, fp, sfz, cresc., dim., subito X`; bowing = down/up/slur-start/slur-end/hooked/retake; articulation = spiccato, staccato, accent, tenuto, etc.
- The model is told to call the tool **only** for instructions about the score, and to stay silent for counting, self-talk and general frustration. Anything below a confidence threshold is dropped, unless the user pressed **Mark this**.
- Relative references ("same bar", "from the pickup", "two bars before C") are resolved against the score's structure and the previous approved annotation. If the measure can't be resolved, return `measure: null` with candidates.

### 4. The approval popup

- A non-modal card that slides into a corner of the score. Recording continues behind it.
- It shows the proposed mark as it would be drawn, the measure (with that measure highlighted on the score), and the spoken quote.
- Actions: **Approve** (one tap, or a keyboard shortcut / foot-pedal key), **Edit** (change the type, content or measure), **Reject**.
- If the measure is unresolved, the card shows the candidate measures as buttons, and it can't be approved until one is chosen.
- Several proposals form a queue. The card shows "1 of 3". Cards that are ignored don't time out into approval. Anything left unhandled at End goes to a review list.

### 5. Drawing annotations on the score

- Annotations are an SVG overlay positioned on each measure box, and they scale with zoom.
- Default placement inside the measure box: fingerings and bowings above the staff, dynamics below, text above in italics. Use `beat_hint` to shift horizontally when it's given.
- Glyphs come from a SMuFL music font (Bravura or Petaluma) so marks look like notation, not app UI. Approved marks use a pencil-like color, distinct from the print.
- The user can drag a mark within its measure, edit it or delete it. Each mark links to its source session and timestamp.

### 6. Sessions and playback

- A session list per score shows the date, duration and number of annotations.
- The player has a timeline with markers at each annotation's spoken moment. Tapping a mark on the score (or a marker) plays from a few seconds before that moment.

### Data and storage

- Entities: `Score {id, title, pdf, pages[], measures[]}`, `Session {id, scoreId, startedAt, duration, audio, transcript[]}`, `Annotation {id, scoreId, measure, type, content, offset, status, sessionId, t, quote}`.
- **v1 storage (my call):** the browser's IndexedDB for the PDFs, audio and all records. The server is stateless and only holds keys and proxies the AI calls. This fits single-user v1 and keeps audio private. The move to server storage comes with accounts and ensembles later, so keep data access behind one small module.

### Stack (my call, the builder may substitute equivalents)

- Next.js (TypeScript) on Vercel, with API routes for measure detection, the extraction call and speech-to-text token minting.
- pdf.js for rendering. Image analysis for barlines runs server-side (Python/OpenCV as a separate function) or client-side in a canvas worker. The builder picks.
- Reuse the visual language of the existing prototype (palette, the note-kind colors, the AI badge).

## Left to the builder

- Choosing between Deepgram and AssemblyAI after a quick test with an instrument playing nearby.
- The exact confidence threshold and prompt wording. Tune these against a handful of recorded practice clips, including clips with no instructions in them.
- Barline-detection implementation details and where they run.
- The specific SMuFL font and glyph mapping.
- The audio chunk size and storage format details.

## Open risks

- **Measure detection on scans.** Phone photos with skew or curvature will detect poorly. The correction UI is the backstop, and if it's painful the feature fails.
- **False-positive popups.** This is the top UX risk (see Anti-goals). Test with real practice audio early.
- **Long-session browser limits.** IndexedDB quota and iOS Safari backgrounding can stop recording. Keep the screen awake during a session (Wake Lock API).
