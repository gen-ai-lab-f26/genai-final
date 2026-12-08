# Stand

<!-- This file is your Product Page. Replace everything in [brackets] with your own words.
     Your page updates about a minute after you commit. Never put an API key here: this page is public. -->

For conservatory string players: say a marking out loud while you practice, approve it with one tap, and it's pencilled onto your score at the right bar.

[See it work](#see-it-work) · [Demo video](https://drive.google.com/file/d/1yvbRhRFQq3EdK0-k74YX6YwMdBCrrOGA/view) · [Slides (PDF)](https://drive.google.com/file/d/1i0dTudA_CBH8pQLS4o_bINZqxdz3Yrv7/view) · [Code](https://github.com/gen-ai-lab-f26/genai-final)

## Who it's for

**The person:** conservatory cellists we tested with: one at the Eastman School of Music (Class of 2029) and one at NYU Steinhardt (Class of 2028).

**Today:** Scores live in forScore or on paper, the metronome and tuner in another app, practice notes in a notebook or the Notes app. A teacher gives 15–30 specific instructions in a lesson, and the student remembers maybe a third. Marking the part by hand means stopping, putting the instrument down and finding the pencil and the bar. In an orchestra rehearsal everyone has to do that at once, it eats rehearsal time, and some people forget to mark at all. That rehearsal is the situation Stand is built for.

**With Stand:** They open the piece, press Start practice and play. When they say "bar 12, third finger on the D", a small card slides into the corner. One tap approves it, and the fingering appears on that bar of the score. The recording keeps going, and later they can jump back to the moment each mark was spoken.

## See it work

![Stand during a practice session: three approved marks on the etude (a fingering and pp in bar 3, a down-bow in bar 4), and an approval card for a text note in bar 5](demo.png)

*Screenshot from the working app in mock mode (no API keys): the "speech" was typed into the stand-in box, and the score is a synthetic test etude.*

[Watch the demo video](https://drive.google.com/file/d/1yvbRhRFQq3EdK0-k74YX6YwMdBCrrOGA/view) · [Slides (PDF)](https://drive.google.com/file/d/1i0dTudA_CBH8pQLS4o_bINZqxdz3Yrv7/view) · [Both in one folder](https://drive.google.com/drive/folders/1r7lRMzz7TFGWUPfjrDk0NdTWNmVxVlL8)

## How it works

1. **In:** a PDF of the part, and the microphone while you practice.
2. **The AI:** speech-to-text (Deepgram) transcribes what you say; Claude reads the last 30 seconds of transcript plus the score's structure and, only if it hears an instruction about the score, proposes one mark (fingering, dynamic, bowing, articulation or a text note) at a measure. Claude vision also reads printed measure numbers and rehearsal letters off the page.
3. **What code checks:** image analysis (and a trained measure detector for piano and scans) finds every measure box; numbering runs across pages and flags systems where counts and printed numbers disagree; proposals under a confidence threshold are dropped; a mark whose bar can't be resolved can't be approved until you pick one; audio is saved in 3-second chunks so a crash loses seconds, not the session.
4. **Where a person approves:** every proposal goes through a corner card (Approve / Edit / Reject). Nothing touches the score without a tap. Anything left unanswered goes to a review list at the end.
5. **Out:** marks drawn on the score in notation font, kept after reload, each linked to the moment in the recording where it was said.

## Evidence

Baseline: the same inputs given to a plain AI chat (Claude, no app prompt, run blind against the answer keys). It understood the sentences and counted the measures about as well as Stand. Where Stand differs is what happens around that: it listens live, knows where each bar is on the page, and puts the approved mark there. (Our other baseline, a pencil, hasn't been timed yet.) The full log is in [TEST_LOG.md](https://github.com/gen-ai-lab-f26/genai-final/blob/main/TEST_LOG.md). The extraction checks below used a keyword-rule stand-in, not Claude, and synthetic inputs.

| Check | Baseline | Stand |
| --- | --- | --- |
| Measures found on 12 printed pages match hand counts | 11/12 pages (counts only, no positions) | Pass (12/12 pages) |
| A skewed phone scan doesn't fail silently | 40/40 measures | Pass (39/40 measures, every system flagged) |
| Instructions proposed, counting and self-talk ignored (57 sentences) | 24/24 silent, 91% right type and bar | Pass (24/24 negatives silent, 94% recall) |
| Same, held-out set (20 sentences) | 8/8 silent, 83% right type and bar | Partial (8/8 negatives silent, 67% recall) |
| Meant to break it: kill the browser mid-recording | n/a (a chat doesn't record) | Pass (0.9 s of audio lost) |

### Outside testers

Two cellists outside the team tried it on December 5 and 6.

- **Steinhardt cellist (Class of 2028), clicking through our prototype:** measures have to be numbered, so a player can say "bar 34" out loud instead of pointing or pencilling. Stand now numbers every measure on the score and lets you check the numbers.
- **Eastman cellist (Class of 2029), using the working app:** nothing should go on the score until it's approved, which is how every mark works now. They also pointed out that ensembles debate a phrase before settling it, so the app has to tell the suggestion that was agreed from the ones that were only tried out. That isn't built yet: v1 is for one player, and ensemble mode is the next step.

### What broke, and what we changed

Piano scores came out with each hand as its own line, because barlines that run from one staff into the next were taken for note stems. We now group staves joined at the left edge into one system and require a barline to cross the whole system, and for LilyPond engravings and old scans we added a trained measure detector. Both piano test scores now match their hand counts on every page.

## What it costs

**Per run:** about **$0.60–1.20 per hour of recorded practice**. This is an estimate from how the app calls each service and their current list prices, not a measurement:

| Part | How the app uses it | Per hour |
| --- | --- | --- |
| Speech-to-text (Deepgram nova-3, streaming, with music keyterms) | Billed for every minute streamed, including the minutes you're playing, not talking | $0.37–0.54 |
| Annotation extraction (Claude Sonnet 5.5, $2 / $10 per million tokens) | One call each time you stop talking: about 3,000 tokens in (instructions, 30 s of transcript, the score's layout) and 150 out, about $0.0075 a call; 30–90 calls an hour | $0.23–0.68 |
| Reading measure numbers (Claude vision) | Once per score when you upload it, not per session | a few cents per score |

**At 50 users:** about **$90–180 a week**, assuming each user records their lessons and rehearsals, about 3 hours a week, 150 hours in all. A $15/month plan brings in about $175 a week from 50 users, so this just about breaks even. Two fixes in the code would cut the cost: cache the fixed part of the Claude prompt, and only send audio to speech-to-text when someone is talking.

## Our call

**Ready for real users, with more testing needed for collaborative situations.**

For one player, the core loop works: measures were found exactly on all 12 printed test pages, a browser crash lost under a second of recording, and nothing reaches the score without the player's approval. Both outside testers' main requests (numbered measures, approval first) are in the app. What isn't ready is the group setting Stand is ultimately for: telling a settled decision from a debate, and sharing marks across a section or orchestra. The AI extraction has also only been tested with a keyword stand-in so far, not with Claude on real rehearsal audio.

## Build log

### Ideation & build studio · November 24

Wrote INTENT.md: one workspace per piece for conservatory string players, with lessons and rehearsals captured and turned into marks on the score. Working through who it's for, the biggest cost of marking by hand turned out not to be solo practice but rehearsal: in an orchestra, everyone has to stop and put their instrument down to mark the same thing, and some people forget. That rehearsal became the real use case.

### Build studio · December 1

Built a clickable prototype of the whole workspace (score, metronome/tuner, notes, AI context, "Ask"), simulated with no AI behind it. Testers (Dec 5–6) asked for numbered measures, so you can say a bar out loud, and for approval before anything goes on the score. Both are in v1. A third point, telling a settled ensemble decision from a debate, is still open.

### Final demo · December 8

Shipped a working v1 of the core loop as a Next.js app: PDF upload with measure detection and a correction tool, chunked recording with crash recovery, live transcription, Claude extraction with an eval, the approval card, marks drawn on the score, and session playback that jumps to each mark. Next: run it with Claude and real practice audio, put it in front of more outside testers, then build ensemble sharing.

## Who did what

sunjoograci: everything (solo project): product idea, INTENT, prototype, app, testing.

Models and tools used: Claude Code (for building); in the app, Claude (annotation extraction and reading printed measure numbers), Deepgram nova-3 (speech-to-text), MeasureDetector (trained measure detection, MIT); Next.js, pdf.js, IndexedDB, Bravura music font, Playwright and Vitest.
