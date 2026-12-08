# Stand — pitch deck: slide text

All the words in the deck, slide by slide, for editing. Speaker notes are under each slide.
Deck: https://claude.ai/artifact/UBatCWfnU1e1efMq4c5uuv

## 1. cover

- FOR CONSERVATORY STRING PLAYERS
**Stand**
- Say a marking out loud. Approve it with one tap. It’s on your part, at the right bar.
- sunjoograci · Gen AI Lab · December 2026

> Speaker notes: Stand turns what’s said in a lesson or rehearsal into marks on the score. The row of dots is the orchestra we’re about to meet: by the end, everyone has the same marks.

## 2. orchestra

- THE PROBLEM
**An orchestra decides things out loud**
- The conductor stops: “Letter C, everyone down-bow, and lighter.” Eighty players hear it.
- Blue: 64 pencil it in. Red: 16 don’t. Next week, the same stop, the same debate.

> Speaker notes: Every dot is a player. The conductor gives one instruction. Click: about four in five stop, put the instrument down, find the bar and mark it. The rest don’t, because they forgot, didn’t have a pencil, or assumed they’d remember. The 80/20 split is illustrative, not measured.

## 3. ensembles

- THE PROBLEM, AT EVERY SIZE
**Every ensemble has the same gap**
- *Duo*
- One partner marks the rubato. The other plays it from memory.
- *Trio*
- Two agree on the bowing. The third never wrote it down.
- *Quartet*
- Three parts say the viola cues at C. The fourth says nothing.
- *Solo*
- A lesson brings 15–30 instructions. About a third make it to the practice room.
- When not everyone marks, people play the same bars with different intents, and the audience hears it.

> Speaker notes: Blue is a player who marked the decision; red is one who didn’t. It doesn’t take eighty people. A duo, a quartet, even a student alone with last week’s lesson: the decision lives in someone’s memory, and the performance pays for the gap. The 15–30 instructions per lesson and about a third remembered are our interview estimates, not a study.

## 4. why-now

- WHY NOW
**The part is already a screen**
- Players have moved from paper parts to tablets (forScore, iPad) in lessons and rehearsals. A screen on the stand can take a mark without anyone reaching for a pencil.
- Speech-to-text and language models are now cheap and fast enough to listen to a whole rehearsal for about a dollar an hour.
- [__% of students at Eastman read from a tablet: source to add]

> Speaker notes: Paper parts are turning into tablets. Once the part is a screen, a decision spoken in the room can be written onto it directly. The other half of why now: transcription and LLM extraction cost about $0.60–1.20 per recorded hour. The bracketed line is a placeholder for a real adoption figure.

## 5. stack

- HOW IT WORKS
**From a spoken word to a pencil mark**
- THE PART
- THE REHEARSAL
- *PDF part*
- Uploaded once per piece
- *Measure finder*
- Image analysis plus a trained detector; Claude vision reads printed bar numbers
- *Microphone*
- 3-second chunks, crash-safe
- *Deepgram*
- Live speech-to-text
- *Claude*
- Hears an instruction, picks the bar
- *Threshold*
- Low-confidence ideas are dropped
- *You*
- Approve, edit or reject: one tap
- *The score*
- Mark at the bar, linked to the audio
- numbered bars
- Nothing touches the score without a tap, and every mark keeps a link to the moment it was said.

> Speaker notes: Two inputs. The part: a PDF goes through measure detection, image analysis plus a trained MeasureDetector model for piano and scans, and Claude vision reads printed bar numbers and rehearsal letters. The rehearsal: the mic records in 3-second chunks to the browser, Deepgram nova-3 transcribes live, and Claude reads the last 30 seconds plus the score’s layout and proposes a mark only if it heard an instruction. Low-confidence proposals are dropped; the rest wait for one tap. Built in Next.js with IndexedDB storage and the Bravura music font.

## 6. limits

- LIMITS
**What still breaks**
- 01
- *Unusual layouts*
- A piano part split into four staves was first read as four separate lines. That case is fixed; other unusual layouts still need a person to check the bars.
- 02
- *A check after every edit*
- Every mark waits for a tap before it reaches the score. That keeps errors off the part, and it’s also friction in the middle of playing.
- 03
- *Vague references*
- “This one” or “the same notes” with no bar number is often missed: 67% recall on a held-out set of sentences.
- 04
- *Not yet tested in a real room*
- Extraction numbers so far come from a keyword stand-in and synthetic speech, not Claude on real rehearsal audio.

> Speaker notes: Said before anyone else finds it. The four-stave piano bug was found by deliberately testing an edge case; barlines crossing between staves were being rejected as note stems. The approval tap is on purpose, but it costs attention mid-phrase. Single user, single device for now: no ensemble sharing yet.

## 7. testers

- PROGRESS
**What our first testers asked for**
- Dec 5 · Cellist, NYU Steinhardt ’28 · clickable prototype
- Number every measure, so I can say the bar out loud instead of pointing.
- Shipped in v1
- Dec 6 · Cellist, Eastman ’29 · working app
- Nothing goes on the score until I approve it.
- Shipped: approve, edit, reject
- Tell the version we agreed on from the ones we only tried.
- Open: needs ensemble mode
- 12/12
- printed pages where found measures match hand counts
- 39/40
- measures on a skewed phone scan, with the miss flagged
- 0.9 s
- of audio lost when we killed the browser mid-session

> Speaker notes: Two cellists outside the team, no coaching. Both main requests shipped. The open one, telling a settled decision from a debate, is the heart of ensemble mode, which is next. The three numbers are from our own checks on public-domain and synthetic fixtures.

## 8. economics

- UNIT ECONOMICS
**About a dollar per hour of rehearsal**
- $0.60–1.20
- estimated cost per recorded hour, from list prices (not yet measured)
  - Part
  - What drives it
  - Per hour
  - Speech-to-text (Deepgram nova-3)
  - Every minute streamed, talking or playing
  - $0.37–0.54
  - Extraction (Claude Sonnet 5.5)
  - 30–90 calls an hour, about $0.0075 each
  - $0.23–0.68
  - Bar numbers (Claude vision)
  - Once per score, at upload
  - a few cents
- Cost per recorded hour
- $0.60–1.20
- Revenue per recorded hour
- about $1.15
- At $15 a month and 3 recorded hours a week, 50 users cost $90–180 a week and bring in about $175: break-even. Caching the fixed prompt and streaming audio only while someone talks moves it into profit.

> Speaker notes: Cost per hour is an estimate from how the app calls each service at current list prices. Speech-to-text is billed for every streamed minute, including minutes of playing, so it’s the biggest line. Revenue per hour: $15 a month is about $3.46 a week, over 3 recorded hours. Two code changes cut cost: prompt caching on the fixed instructions, and voice-activity detection before sending audio.

## 9. first-50

- GO TO MARKET
**The first 50 come through teachers**
- Studio teacher · 13
- Studio teacher · 13
- Studio teacher · 13
- Chamber coach · 11
- *3 studio teachers at Eastman ≈ 40*
- One teacher recommends it to a studio of 10–15. Teachers win too: their instructions actually get followed.
- *2–3 chamber coaches ≈ 10*
- Quartets and trios are the real test of shared marks.
- *Launch before juries*
- Free through jury season, in exchange for a 15-minute feedback call.
- *Backup channels*
- r/cello, r/violinist, conservatory Discords and group chats.

> Speaker notes: Back to the dots, and this time they’re all blue. Teachers are the multiplier: three studios is about forty students. Coaches bring whole ensembles, which is where shared marks matter most. Timing: recital and jury season, when lesson notes count most.
