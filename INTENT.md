# INTENT.md — Stand

**Product:** Stand · **Team:** Katherine Graci · **Product Page:** https://gen-ai-lab-f26.github.io/genai-final/

For conservatory and professional string players: say a marking out loud,
approve it with one tap, and it's on your part at the right bar.

## Who this is for
Professional and classical musicians in training who spend a lot of time annotating their scores in and out of rehearsal. Paul Adal, a cellist at the Eastman School of Music (Class of 2029) who plays
chamber music and has weekly lessons, and Ruien Ma, a cellist at NYU
Steinhardt (Class of 2028). Both tried Stand in early December (TEST_LOG.md).
Both already practice from parts on a screen or on paper, in lessons,
chamber groups and orchestra.

## Workflow today
- The conductor stops: "Measure 64, everyone mark that fortissimo and
  accented." Eighty players hear it. Some put their instrument down and pencil
  it in; some don't. Next week the conductor stops in the same place to say it
  again.
- In a quartet, one player marks the bowing and another doesn't, so people
  play the same bars with different intentions, and the audience hears it.
- In a lesson, a teacher gives 15–30 instructions; about a third reach
  practice (our interview estimate, not a study).

## Workflow with Stand
1. Upload the part once as a PDF. Stand finds every measure, numbers it, and
   shows the numbers so you can check them.
2. Press Start and play. The phone or tablet on the stand listens.
3. Say "bar 34, third finger on the D." A card slides into the corner.
4. One tap approves it (or edit, or reject). The fingering appears on bar 34,
   linked to the moment in the recording where it was said.
5. Anything left unanswered goes to a review list at the end.

## Core claim
A decision spoken in a lesson or rehearsal should end up on the part without
the player stopping to write it. Stand turns speech into a mark at the right
bar, so more of what's decided gets played.

## Why this beats a plain chatbot
Our baseline (TEST_LOG.md) gave a plain AI chat the same 77 practice sentences
and the same score pages. It understood the sentences and counted the measures
about as well as Stand. The difference is everything around that:
- **It listens live.** With a chat you record, transcribe and paste
  afterwards, by which time the moment has passed.
- **It knows where each bar is on the page**, so the mark is drawn on your
  part. A chat gives you text to copy by hand.
- **One tap, instrument stays up.** Approving takes a tap, not a typed prompt.

## Where a human checks the AI
- **Every mark waits for Approve / Edit / Reject.** Nothing touches the score
  without a tap. This is also friction mid-playing, which we accept for now.
- **Unclear bars are held back.** If the bar can't be resolved ("this one",
  "from the pickup"), the mark can't be approved until you pick one.
- **Measure numbers are shown for checking**, and unusual layouts are flagged.
- Low-confidence proposals are dropped before they reach you.

## What it costs
Estimated from how the app calls each service at list prices (not yet measured).

| Part | What drives it | Per recorded hour |
|---|---|---|
| Speech-to-text (Deepgram nova-3) | Every minute streamed, talking or playing | $0.37–0.54 |
| Extraction (Claude Sonnet 5.5) | 30–90 calls an hour, about $0.0075 each | $0.23–0.68 |
| Bar numbers (Claude vision) | Once per score, at upload | a few cents per score |
| **Total** | | **$0.60–1.20** |

**50 users, per month:** 3 recorded hours a week each is $90–180 a week, about
**$390–780 a month for AI**. Hosting is one small server for the app and the
measure detector, about **$10–25 a month** (audio and scores stay in the
browser, so there's no storage to pay for). **Total: about $400–800 a month.**
At $15 a month, 50 users bring in about $750 a month (about $1.15 per recorded
hour): break-even. Caching the fixed prompt and streaming audio only while
someone talks moves it into profit.

## First 50 users
- **3 studio teachers at Eastman ≈ 40 users.** One teacher recommends it to a
  studio of 10–15, and teachers get more of their lesson into practice.
- **2–3 chamber coaches ≈ 10 users.** Quartets and trios are the real test of
  shared marks.
- **Launch before juries:** free through jury season in exchange for a
  15-minute feedback call.
- **Backup channels:** r/cello, r/violinist, conservatory Discords and group
  chats.
