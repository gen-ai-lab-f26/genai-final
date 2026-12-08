# INTENT.md — Stand

**Product:** Stand · **Team:** sunjoograci (solo) · **Product Page:** https://gen-ai-lab-f26.github.io/genai-final/

## Who this is for
Paul Adal, a cellist at the Eastman School of Music (Class of 2029) who
plays chamber music and has weekly private lessons. A second tester, Ruien Ma,
is a cellist at NYU Steinhardt (Class of 2028). Both tried Stand in early
December (see TEST_LOG.md).

They are advanced enough that their musical life already depends on a stack of
separate tools: a score app (forScore) or paper parts, a metronome/tuner app, a
practice journal or the Notes app, and music theory and history knowledge
spread across textbooks, program notes, and their own memory. Each piece works.
The problem is that they are all separate, and that gets much worse once other
people (a teacher, a coach, three quartet partners) are involved.

## Workflow today
- **Scores** live in forScore or on paper. **Tempo and tuning** live in a
  separate metronome/tuner app. **Practice notes** live in a notebook or the
  Notes app. **Tempo goals** live in their head. **Theory and history context**
  (form, harmony, performance practice, the composer's intent) lives in books,
  old class notes, or nowhere.
- In a lesson, the teacher gives 15–30 specific instructions in an hour. The
  student remembers maybe a third and pencils in a few.
- In quartet rehearsal, decisions (bowings, tempos, who cues) are made out
  loud. Each player marks their own part differently or not at all, and the
  same debate happens again next week.
- Before a performance, nobody can easily answer "what did we decide about
  the second movement?"
- Every practice session starts with setup: find the part, open the metronome,
  dig up last week's notes, try to remember what the teacher said. That's
  attention spent on bookkeeping, not on music.

## Workflow with Stand
One workspace per piece: score, metronome/tuner, notes, and context together.

1. Open the piece. The score, your saved tempo targets for each section, and
   your outstanding practice notes are already on the same screen. The
   metronome and tuner are built in and remember settings per passage.
2. Hit record at the start of a lesson or rehearsal (phone on the stand).
3. Afterward, the AI transcribes the session and pulls out each instruction
   or decision, attaching it to a measure or rehearsal letter
   ("m. 112: less vibrato, let the line breathe"; "Letter C: viola cues,
   tempo ~88").
4. The musician reviews a short list (accept / edit / reject). Accepted notes
   appear on the score and in a practice list, and tempo decisions update that
   passage's metronome preset.
5. For ensembles, accepted decisions go on everyone's part. Things that were
   debated but not settled are flagged as open questions for next rehearsal.
6. Optional theory/history context is attached to the piece where it's useful
   (e.g. "recapitulation begins at m. 140", "period practice suggests lighter
   bow strokes here"), clearly labeled as AI-generated.
7. Over weeks, the AI can answer "what has my teacher said about my bow
   distribution?" across every lesson, and build the next practice plan from
   unresolved notes.

## Core claim
Musicians who play for a living or study at demanding conservatories carry a
lot of overhead: tools spread across apps, paper, and memory, and instructions
from lessons and rehearsals that are mostly lost. They will pay for a tool
that puts all of it in one place, captures what they're told automatically,
and attaches it to the score where they practice, so they can spend their
attention on the music instead of on bookkeeping.

## Why this beats a plain chatbot
- **It consolidates; a chatbot adds another window.** A chatbot is one more
  tab next to the score app, the metronome, and the notebook. This replaces
  the stack with one workspace built around the score.
- **It hears your lesson.** With a chatbot you'd have to transcribe the lesson
  and paste it in yourself.
- **It knows your score and your history.** A chatbot doesn't know your
  measure numbers, your tempo targets, or your last 20 lessons. This keeps
  that history and searches across it.
- **Output lands where you practice.** A chatbot's answer stays in a chat
  window. Here it lands on the part you read from, in your metronome presets,
  and on your bandmates' parts.
- **It has shared state.** A quartet needs one agreed version of its
  decisions. A chatbot conversation belongs to one person.
- **What our baseline showed.** When we pasted the same 77 practice
  sentences into a plain AI chat, it understood them about as well as our
  extractor (see TEST_LOG.md). The chat could also count measures from a photo
  of the page. So the gain isn't in understanding sentences. It comes from not
  having to record, transcribe and paste, from the mark landing on the right
  spot of the page, and from approving it with one tap mid-practice.
- **Less prompting, more playing.** The point is to reduce what the musician
  has to think about outside the music. A chatbot needs you to know what to
  ask; this has the context and puts things where they go.

## Where a human checks the AI
The human checks two things: **are my resources where I need them**, and **are
the theory and history insights correct**.

- **Placement and accuracy of notes.** Every extracted note goes through
  accept / edit / reject before it touches the score. Nothing is written to a
  shared ensemble part without a person approving it.
- **Ambiguous locations.** Notes where the AI isn't sure which measure was
  meant ("from the pickup" with no number said) are flagged and not placed
  until the user picks one.
- **Theory and history insights.** Any theory or history context the AI adds
  is labeled as AI-generated, and the user can confirm, correct, or dismiss
  it. This is where errors are most likely (a wrong harmonic analysis, a
  made-up historical claim), so it is opt-in. Version 1 could leave it out
  and ship it once capture and consolidation work.

## Cost per run
One run = one hour of recorded practice, lesson or rehearsal. These are
estimates from how the app calls each service and their list prices, not a
bill.

| Step | How the app uses it | Per hour |
|---|---|---|
| Speech-to-text (Deepgram nova-3, streaming) | Billed for every minute streamed, including minutes spent playing, not talking | $0.37–0.54 |
| Annotation extraction (Claude Sonnet 5.5, $2 / $10 per 1M tokens) | One call each time the player stops talking: ~3,000 tokens in (instructions, last 30 s of transcript, score layout), ~150 out, ≈ $0.0075 a call; 30–90 calls an hour | $0.23–0.68 |
| Reading printed measure numbers (Claude vision) | Once per score at upload, not per session | a few cents per score |
| **Total per run** | | **~$0.60–1.20** |

**AI and hosting per month for 50 users:**

| | Assumption | Per month |
|---|---|---|
| AI (speech-to-text + Claude) | 50 users × ~3 recorded hours a week ≈ 650 hours a month × $0.60–1.20 | ~$390–780 |
| Hosting | One small always-on server for the Next.js app and the measure detector (~114 MB model, needs 1–2 GB RAM). Audio and scores stay in each user's browser, and speech goes from the browser straight to Deepgram, so there is no storage or media bandwidth to pay for | ~$10–25 |
| **Total** | | **~$400–800 (~$8–16 per user)** |

- A $15/month plan from 50 users brings in $750, so this roughly breaks even
  at heavy use and makes money at typical use (fewer recorded hours).
- Two changes in the code would cut the AI bill: cache the fixed part of the
  Claude prompt, and only stream audio to speech-to-text while someone is
  talking. Speech-to-text, not Claude, is the bigger line.
- Prices: Anthropic and Deepgram list prices as of December 2026.

## First 50 users
- **Teachers are the multiplier.** One studio teacher = 10–15 students. Get 3
  teachers at Eastman to recommend it to their studios (~40 users).
  Teachers also benefit: their instructions actually get followed.
- **Chamber music coaches.** One coach oversees several groups. Two or three
  quartets or trios gets ~10 more users, and ensembles are the best test of
  the shared-notes feature.
- **Timing.** Launch before jury and recital season, when lesson notes matter
  most. Offer it free through juries in exchange for a 15-minute feedback
  call.
- **Backup channels.** r/violinist, r/cello, conservatory Discords and group
  chats.

## Not building (yet)
From the v1 design (`docs/superpowers/specs/2026-12-06-live-practice-annotation-design.md`):
- Ensemble/quartet sharing, teacher accounts, multiple users. v1 is one user
  on one device.
- Theory and history context, the "Ask" search, and per-passage tempo
  presets (these exist only in the clickable prototype).
- Listening to the playing itself (pitch, intonation, rhythm). The AI
  listens to speech, not to the music.
- A native iPad app.

## Riskiest assumption
That the AI can tell an instruction about the score from everything else a
musician says while practicing (counting, self-talk, "ugh, again") well
enough that the popups help instead of interrupt. A noisy popup stream is
worse than no feature. Measured so far only with the keyword-rule mock (see
TEST_LOG.md); still needs real practice audio and the Claude extractor.
