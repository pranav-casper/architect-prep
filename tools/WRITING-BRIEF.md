# Writing brief for new questions

This brief is for anyone (person or agent) adding questions to the Architect Prep banks. The app is a study tool for the Claude Certified Architect Foundations exam (CCAR-F).

## Source of truth

- `tools/exam-guide.txt` is the official exam guide (it is gitignored; it is a local copy). Section 6 lists every task statement ("ts") with the knowledge and skills it tests. Section 9 has 12 sample questions that show the target style and difficulty. Section 17 lists in-scope and out-of-scope topics.
- Every question must test a knowledge or skill line from section 6, and its `ts` tag must be that task statement (for example `"2.2"`).
- `tools/guide-lines.json` (gitignored, built from the guide) lists all 240 section 6 lines with ids like `"2.2-k3"` (task statement 2.2, third "Knowledge of" bullet) or `"1.4-s2"` (second "Skills in" bullet). Every Practitioner question has a `lines` array naming the lines its key and rationales actually turn on, primary line first.
- Facts may come from two places: the exam guide, and Anthropic's official docs (code.claude.com/docs and platform.claude.com/docs). Never invent product features, CLI flags, config keys, API fields or numbers, and never write one from memory: open the page and check it. Wrong options may describe things that do not exist only when the rationale says so plainly (as the guide's sample question 10 does).
- When a deciding fact comes from the docs and not the guide, cite the page. Track and mock questions list it in `src`; Facts questions are marked `beyond`.
- When the docs and the guide disagree (for example the guide's Task tool is now called Agent), do not make the difference the deciding detail. Use the guide's wording in the question and mention the current name in the rationale.
- Covering a guide line once is not readiness. A bank can touch all 240 lines and still leave a skill untested, so check depth per objective as well as coverage.
- Do not copy or lightly reword the guide's 12 sample questions, or any question already in `data/`. Read the existing questions for your scenario first and test a different situation or angle.
- Out-of-scope topics (guide section 17) must not appear.

## Writing style

- Plain, concrete, active voice. Short sentences. No em dashes. No hype words.
- Practitioner prompts set up a specific production situation with concrete details (numbers, tool names, file names, log observations), then ask one clear question. Two to five sentences.
- Exactly one defensible best answer (or exactly two for multi-select). A knowledgeable reviewer reading the guide must agree with the key without hesitation.
- Wrong options must be plausible things a real engineer might try, not jokes or obviously broken ideas.
- Rationales: one or two sentences each, saying why the option is right or exactly why it fails here.
- Takeaway: one sentence that states the rule to remember.

## Practitioner question format (data/practitioner/sN.json)

```json
{
  "id": "s1q10", "domain": 1, "ts": "1.4", "lines": ["1.4-s1", "1.4-k2"], "type": "single",
  "prompt": "...",
  "options": [
    { "text": "...", "correct": true,  "trap": null, "rationale": "..." },
    { "text": "...", "correct": false, "trap": "system-prompt-enforcement", "rationale": "..." }
  ],
  "takeaway": "..."
}
```

- `domain` is the first digit of `ts`.
- `type` "single" has 4 options with exactly 1 correct. `type` "multi" has 5 options with exactly 2 correct, and the prompt must end with "Select TWO."
- Every wrong option has a `trap` from this list. Use the one that names why it fails:
  - `system-prompt-enforcement`: relying on prompt wording when a rule must always hold
  - `few-shot-overload`: piling on examples when criteria or structure is the real gap
  - `over-engineering`: classifiers, new infrastructure or extra agents when a small change works
  - `sentiment-escalation`: escalating on tone instead of policy triggers or explicit requests
  - `tool-bloat`: giving an agent more tools than its role needs
  - `batch-for-blocking`: using the Batches API for work someone is waiting on
  - `self-review`: having the same session check its own work
  - `text-signal-loops`: ending an agent loop by parsing words instead of stop_reason
  - `symptom-fix`: patching what is visible instead of the root cause
  - `wrong-scope`: putting config, rules or context at the wrong level
- Spread traps across the list. `symptom-fix` and `wrong-scope` are already overused in the bank, so use each for at most 1 in 6 wrong options. Use the under-used ones where they genuinely fit.

## Mechanical rules the validator enforces

Run `node tools/validate.js <your file> ...` and fix every FAIL.

- Option lengths: the longest option may be at most 1.35x the shortest. Count characters. Make the options close in length.
- The correct answer must not give itself away by length. Across your batch, the correct option should be the longest no more than about 30% of the time and the shortest at least 20% of the time.
- Near-duplicate prompts across the whole bank fail validation.
- `ts` must be a real task statement and match `domain`.

## Deep practice track (data/track/)

Each topic is one lesson page and one test. The lesson comes first, so every question in a test must be answerable from the lesson above it.

### Lesson format (data/track/lessons/<topic>.json)

```json
{
  "id": "context-fork", "group": "mechanism", "title": "Short title", "ts": ["3.2"], "depth": "deep", "minutes": 8,
  "why": "What goes wrong in a real project without this idea.",
  "theory": [ { "id": "t1", "h": "Heading", "body": "Text with **bold**, `code`, lists and fenced code." } ],
  "example": { "situation": "...", "thinking": ["step", "step"], "answer": "..." },
  "contrast": { "intro": "...", "cols": ["", "Option A", "Option B"], "rows": [["When it loads", "...", "..."]] },
  "cues": [ { "say": "wording in a scenario", "pick": "the choice it points to", "because": "..." } ],
  "drift": [ { "guide": "the guide's wording", "docs": "what the docs say now", "exam": "how to answer" } ],
  "sources": [ { "label": "...", "url": "https://..." } ]
}
```

- `group` is `mechanism`, `planning`, `exploring` or `extraction`. `depth` is `deep` or `standard` and sets the length of the test.
- Teach how it works and why before when to use it. Start from the problem, give the mechanism, then a worked example. A reader who finishes the lesson should be able to answer a question whose wording they have never seen.
- If the lesson reports what happened in a real run, someone must have run it.

### Question format (data/track/questions/<topic>.json)

`{ "obj": "context-fork", "questions": [ ... ] }`: 10 questions for a deep topic, 7 for a standard one, in the Practitioner question format plus:

- `id`: `dp-<topic>-01` and up.
- `t`: the theory section that teaches the answer. If no section does, fix the lesson or drop the question.
- `src`: a list of doc URLs, or `"guide"`, that prove the key.

### Options that make people read the question

If every wrong option is bad practice anywhere, the right one can be picked without reading the question. The first bank has this flaw: a small model that saw only the options found the key 93% of the time. So in the track and the mocks:

- Every wrong option must be the best answer to some slightly different situation, and its rationale says which ("This fits when ..., but here ..."). Use the trap `wrong-fit` for these.
- One or two facts in the prompt decide. Keep reasons and benefits out of the options: state the action only.
- At least half of a topic's questions share their options with another question in the same topic: the same four choices, a different situation, a different key.
- No careless or extreme options ("always", "paste everything", "tell it firmly").
- There is still exactly one best answer. Difficulty comes from the decision, never from vague or trick wording.

### Mock format (data/mocks/mN.json)

Two 60-question mocks, each with 4 scenarios of 15 questions and domains close to the blueprint (27/18/20/20/15). Mock questions appear in no other mode, so a mock score is always on unseen questions.

### Checks before new content ships

1. A writer drafts from the sources.
2. A different model fact-checks every key, rationale and lesson claim against the cited page.
3. A blind solver answers each question without the key (`node tools/blind-test.js --model sonnet <files>`). A disagreement means the question is fixed or cut, not argued for.
4. A second solver sees only the options (`node tools/blind-test.js --model haiku --options-only <files>`). If it finds the answer much more often than chance, the options give it away. Aim for 55% or lower.
5. `tools/validate.js` passes.

Never use or ask for real exam questions, and never use third-party question dumps. Keep personal results, score reports and the guide text out of this repo.
