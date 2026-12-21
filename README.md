# Architect Prep

A study app for the Claude Certified Architect Foundations exam (CCAR-F). It has two paths.

- **Learner** starts with a short animated tour of the exam, then teaches 30 concepts, one per task statement in the official exam guide. It has three levels: Foundations (friendly questions), Applied (short realistic situations) and an Exam bridge into Practitioner. Each level is made of short lessons, one per domain. A wrong answer opens a plain explanation and then a similar question, and missed ideas come back in later lessons. A level unlocks at 70% right on the first try in the level before it.
- **Practitioner** has 151 exam-style scenario questions that together test every knowledge and skill line in section 6 of the official exam guide, including multi-select ones. Every option is explained and every wrong option names its trap. Sessions are a practice set of 12, 24 or 48 questions, a 60-question timed exam simulation, a focus set on one domain or scenario (same sizes), an endless session that keeps going until you press Finish, a review of questions you got wrong, or a weak-spots set. Weak spots is built from your own answer history: missed questions come back after a gap (20 minutes, then a day) until you get them right twice in a row, and the rest of the set comes from the guide lines you miss most, with confident mistakes weighted double. Questions you have not seen come first. A **Facts drill** adds 64 short recall questions in `data/facts.json` (where CLAUDE.md, rules, commands, skills and MCP config live; CLI flags; stop_reason; tool_choice; Batches; the Claude Code GitHub Action; and which question wording points to which kind of fix). Facts feed Review missed and Weak spots but never the scenario sets or the exam. Questions marked `beyond` come from Anthropic's Claude Code docs, not the exam guide.

Progress (lessons, seen and missed questions, runs in progress) is saved under the email you enter and synced across devices.

## Layout

- `src/index.html` is the app: markup, styles and logic in one file.
- `data/learner.json` holds the Learner concepts. `data/practitioner/s1.json` to `s6.json` hold one Practitioner scenario each.
- Every concept and question has a `ts` tag naming the exam guide task statement it tests (for example `"2.2"`). Practitioner questions also have a `lines` list naming the exact guide lines they test (for example `"2.2-k3"`). When the gitignored `tools/guide-lines.json` is present, the validator checks those ids and reports any guide line with no question.
- `tools/validate.js` checks the banks. It fails a question when option lengths differ too much, when its `ts` tag is wrong, or when its prompt is a near-duplicate of another. It fails the bank when the correct answer is too often the longest or the shortest option, warns when one trap dominates, and prints coverage by task statement.
- `tools/WRITING-BRIEF.md` is the brief for writing new questions. It expects a local copy of the exam guide at `tools/exam-guide.txt`, which is gitignored.
- `tools/build.js` inlines the banks into the page and writes `public/index.html`.
- `src/worker.js` serves the site and the progress API.

## Commands

```bash
node tools/validate.js data/learner.json data/practitioner/*.json
```

```bash
node tools/build.js
```

## Deploying to Cloudflare Workers

The repo includes `wrangler.jsonc`. The Worker in `src/worker.js` serves `public/` and a small `/api/progress` endpoint that stores each learner's progress in Workers KV, keyed by the email they enter. There is no sign-in, so anyone who types an email can read or reset that email's progress. Wrangler creates the KV namespace on the first deploy.

### Ask Claude

Every Practitioner question has an "Ask Claude" tutor chat, served by `src/ask.js` at `/api/ask`. It sends the question, the options in the order the learner sees them, the learner's answer and confidence, every option's explanation and the exam-guide lines the question tests to Claude Opus 5.5, and streams the reply back. Before the learner answers, it explains the scenario without revealing or ruling out options.

It needs two Worker secrets, set with `npx wrangler secret put <NAME>`:

- `ANTHROPIC_API_KEY`: the Claude API key.
- `ALLOWED_EMAILS`: a comma-separated list of emails that may use it. An email is not a login, so the daily caps below bound the cost if someone else types an allowed email.

Optional variables: `ASK_DAILY_LIMIT` (messages per email per day, default 60) and `ASK_GLOBAL_LIMIT` (all emails, default 300). The guide lines it uses come from the KV key `guide-lines`, uploaded from the gitignored `tools/guide-lines.json`; without it the tutor still has the question and its explanations. For local testing without an API key, put `ASK_MOCK=1` and `ALLOWED_EMAILS=...` in the gitignored `.dev.vars`.

To run it locally with a simulated KV store:

```bash
npx wrangler dev
```

- Build command: `node tools/build.js`
- Deploy command: `npx wrangler deploy`

Connect the repo once in the Cloudflare dashboard and every push to `main` redeploys.
