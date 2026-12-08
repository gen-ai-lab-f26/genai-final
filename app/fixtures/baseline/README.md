# Plain-AI-chat baseline (Dec 8)

The same inputs as checks 1–4 in TEST_LOG.md, given to a plain AI chat (Claude Sonnet,
the same model family the app uses) with no app prompt, no score structure beyond what a
musician would type, and no tools. It was run blind: the assistant saw only the inputs,
never the answer keys.

- `snippets.txt`: the 77 eval sentences (tuning + held-out), numbered, as pasted into the chat.
  The prompt: "I recorded myself practicing my violin part... for each line, tell me whether
  there's something I should write into my part, which bar and what" plus the part's layout
  (pickup = bar 0, bars 1–52, 11–22 one multi-bar rest, A = 23, B = 37), answer as JSON.
- `extraction-chat.json`: the chat's answer. `ids.json` maps line numbers to eval ids.
- `score_extraction.py` → `extraction-results.txt`: scored with the eval's own rules, both
  strict (content must match the app's notation format) and type+bar only.
- `measures-chat.json`: the chat's measures-per-system count for each of the 13 fixture
  pages (rendered at 110 dpi), asked "how many measures are in each line?". Compare with
  `../scores/expected.json`.
