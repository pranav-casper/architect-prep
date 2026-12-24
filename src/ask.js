// "Ask Claude" tutor for Practitioner and Deep practice questions.
// GET  /api/ask/status?email=...  -> { enabled, left } so the page knows whether to show the button.
// POST /api/ask                    -> streams Claude's reply as plain text.
//
// Access: only emails in the ALLOWED_EMAILS secret (comma-separated). An email is not a login, so anyone
// who types an allowed email could use it; the daily caps below bound what that can cost.
// Secrets/vars: ANTHROPIC_API_KEY (required), ALLOWED_EMAILS (required), ASK_DAILY_LIMIT (per email,
// default 60), ASK_GLOBAL_LIMIT (all emails, default 300), ASK_MOCK=1 (local testing without the API).
import Anthropic from "@anthropic-ai/sdk";
import s1 from "../data/practitioner/s1.json";
import s2 from "../data/practitioner/s2.json";
import s3 from "../data/practitioner/s3.json";
import s4 from "../data/practitioner/s4.json";
import s5 from "../data/practitioner/s5.json";
import s6 from "../data/practitioner/s6.json";
import facts from "../data/facts.json";

const QUESTIONS = Object.fromEntries([s1, s2, s3, s4, s5, s6, facts].flatMap(s => s.questions.map(q => [q.id, { s, q }])));
const MODEL = "claude-opus-5-5";
const MAX_TURNS = 16, MAX_CHARS = 2000, LETTERS = "ABCDE";
const TRAP_NAMES = {
  "system-prompt-enforcement": "Prompt-only enforcement", "few-shot-overload": "Few-shot overload",
  "over-engineering": "Over-engineering", "sentiment-escalation": "Sentiment-based escalation",
  "tool-bloat": "Tool bloat", "batch-for-blocking": "Batch API for blocking work", "self-review": "Self-review",
  "text-signal-loops": "Text-signal loops", "symptom-fix": "Fixing the symptom", "wrong-scope": "Wrong scope",
  "lookalike-detail": "Lookalike detail", "wrong-fit": "Right idea, wrong situation",
};

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const allowed = (env, email) => (env.ALLOWED_EMAILS || "").toLowerCase().split(",").map(e => e.trim()).filter(Boolean).includes(email);
const today = () => new Date().toISOString().slice(0, 10);
const limits = env => ({ perEmail: +env.ASK_DAILY_LIMIT || 60, global: +env.ASK_GLOBAL_LIMIT || 300 });

async function usage(env, email) {
  const d = today();
  const [mine, all] = await Promise.all([env.PROGRESS.get(`ask:${email}:${d}`), env.PROGRESS.get(`ask:all:${d}`)]);
  return { mine: +mine || 0, all: +all || 0, d };
}

// Take one message from today's allowance. False when it is used up.
// Counts are best-effort (KV is eventually consistent), which is fine for a soft daily cap.
async function spend(env, email) {
  const u = await usage(env, email), L = limits(env), ttl = { expirationTtl: 3 * 86400 };
  if (u.mine >= L.perEmail || u.all >= L.global) return false;
  await Promise.all([env.PROGRESS.put(`ask:${email}:${u.d}`, String(u.mine + 1), ttl), env.PROGRESS.put(`ask:all:${u.d}`, String(u.all + 1), ttl)]);
  return true;
}

// The guide's section 6 lines, uploaded to KV under "guide-lines" from the gitignored local copy.
// Optional: without them the tutor still has the question, every option's explanation and the takeaway.
let guideLines;
async function loadGuideLines(env) {
  if (guideLines === undefined) guideLines = (await env.PROGRESS.get("guide-lines", "json")) || null;
  return guideLines;
}

// Deep practice content is served as a static file, so the Worker reads it from there instead of bundling it twice.
let track;
async function loadTrack(env, url) {
  if (!track) { const r = await env.ASSETS.fetch(new Request(new URL("/track.json", url))); track = r.ok ? await r.json() : null; }
  return track;
}
// Mock exam questions are left out on purpose: they are meant to be answered without help.
async function trackQuestion(env, url, qid) {
  const t = await loadTrack(env, url); if (!t) return null;
  for (const [id, qs] of Object.entries(t.questions)) {
    const q = qs.find(x => x.id === qid), l = t.lessons[id];
    if (q && l) return { s: { title: l.title, setup: "The situation is described in the question itself." }, q, section: l.theory.find(x => x.id === q.t) };
  }
  return null;
}

function systemPrompt({ s, q, section }, order, picked, answered, conf, lines) {
  const shown = order.map((i, k) => `${LETTERS[k]}. ${q.options[i].text}`).join("\n");
  const letterOf = i => LETTERS[order.indexOf(i)];
  const parts = [
    "You are a tutor helping one learner prepare for the Claude Certified Architect – Foundations (CCAR-F) exam. " +
    "They are working through a practice question and have asked you for help with it.",
    "How to help:\n" +
    "- Teach the reasoning, not just the answer: name the rule or principle that decides this question, and why each tempting option fails here.\n" +
    "- Ground what you say in the question, its option explanations and the exam-guide lines below. If the learner asks about something these don't cover, say so plainly and answer only what you are confident is true; never invent product features, flags, settings or numbers.\n" +
    "- Refer to options by the letters the learner sees (A, B, C...), as listed below.\n" +
    "- Be concise: short paragraphs or a short list, usually under 200 words, unless the learner asks for more. Plain language, no em dashes.\n" +
    "- If they seem unsure of a basic idea, explain it with a simple everyday example, then tie it back to the question. Offer one quick check question when it would help them confirm they've got it.",
    answered
      ? "The learner has already answered, so you can discuss which option is correct and why."
      : "The learner has NOT answered yet. Help them understand the scenario, the terms and what the question is really asking, but do not reveal, hint at, rank or rule out any option. If they ask for the answer, say you'll go through it once they've picked one.",
    `<scenario title="${s.title}">\n${s.setup}\n</scenario>`,
    `<question type="${q.type === "multi" ? "multi-select, exactly two correct" : "single answer"}">\n${q.prompt}\n\n${shown}\n</question>`,
  ];
  if (answered) {
    const key = q.options.map((o, i) => (o.correct ? letterOf(i) : null)).filter(Boolean).join(" and ");
    const mine = picked.map(letterOf).join(" and ") || "nothing";
    const ok = q.options.every((o, i) => o.correct === picked.includes(i));
    parts.push(`<learner_answer correct="${ok}" confidence="${conf || "not marked"}">They picked ${mine}. The correct answer is ${key}.</learner_answer>`);
    parts.push("<option_explanations>\n" + order.map((i, k) => {
      const o = q.options[i];
      return `${LETTERS[k]} (${o.correct ? "correct" : `wrong; trap: ${TRAP_NAMES[o.trap] || o.trap}`}): ${o.rationale}`;
    }).join("\n") + `\n</option_explanations>\n<takeaway>${q.takeaway}</takeaway>`);
  }
  if (section && answered) parts.push(`<lesson_section title="${section.h}">\n${section.body}\n</lesson_section>`);
  const g = (q.lines || []).map(l => lines && lines[l] ? `- ${l}: ${lines[l]}` : null).filter(Boolean);
  if (g.length) parts.push(`<exam_guide_lines task_statement="${q.ts}">\n${g.join("\n")}\n</exam_guide_lines>`);
  return parts.join("\n\n");
}

function validMessages(m) {
  if (!Array.isArray(m) || !m.length || m.length > MAX_TURNS) return false;
  return m.every((x, i) => x && (x.role === (i % 2 ? "assistant" : "user")) && typeof x.content === "string" && x.content.trim() && x.content.length <= MAX_CHARS * (x.role === "assistant" ? 4 : 1))
    && m[m.length - 1].role === "user";
}

function mockStream(text) {
  const enc = new TextEncoder();
  return new ReadableStream({
    async start(c) { for (const w of text.split(/(?<= )/)) { c.enqueue(enc.encode(w)); await new Promise(r => setTimeout(r, 15)); } c.close(); },
  });
}

export async function handleAsk(request, env, url) {
  if (url.pathname === "/api/ask/status") {
    const email = (url.searchParams.get("email") || "").trim().toLowerCase();
    if (!allowed(env, email) || (!env.ANTHROPIC_API_KEY && env.ASK_MOCK !== "1")) return json({ enabled: false });
    const u = await usage(env, email), L = limits(env);
    return json({ enabled: true, left: Math.max(0, Math.min(L.perEmail - u.mine, L.global - u.all)) });
  }
  if (request.method !== "POST") return json({ error: "method not allowed" }, 405);

  let body;
  try { body = await request.json(); } catch { return json({ error: "invalid json" }, 400); }
  const email = String(body.email || "").trim().toLowerCase();
  if (!allowed(env, email)) return json({ error: "Ask Claude isn't enabled for this email." }, 403);
  if (!env.ANTHROPIC_API_KEY && env.ASK_MOCK !== "1") return json({ error: "Ask Claude isn't set up yet." }, 503);
  const item = QUESTIONS[body.qid] || await trackQuestion(env, url, body.qid);
  if (!item) return json({ error: "unknown question" }, 400);
  const n = item.q.options.length;
  const order = Array.isArray(body.order) && body.order.length === n && new Set(body.order).size === n && body.order.every(i => Number.isInteger(i) && i >= 0 && i < n) ? body.order : [...Array(n).keys()];
  const picked = Array.isArray(body.picked) ? body.picked.filter(i => Number.isInteger(i) && i >= 0 && i < n) : [];
  if (!validMessages(body.messages)) return json({ error: "invalid messages" }, 400);

  if (!await spend(env, email)) return json({ error: "You've reached today's Ask Claude limit. It resets at midnight UTC." }, 429);

  const system = systemPrompt(item, order, picked, !!body.answered, body.conf, await loadGuideLines(env));
  const headers = { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" };
  if (env.ASK_MOCK === "1") return new Response(mockStream(`(Mock reply for ${body.qid}, ${body.answered ? "after" : "before"} answering.) The deciding rule here is in the takeaway. **Key idea:** ${item.q.takeaway}`), { headers });

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        const s = client.beta.messages.stream({
          model: MODEL,
          max_tokens: 4000,                         // a tutor reply is short; this caps cost per message
          output_config: { effort: "medium" },
          cache_control: { type: "ephemeral" },     // follow-up messages reuse the cached question context
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",                     // if Opus declines, the API retries on a fallback model
          system,
          messages: body.messages.map(m => ({ role: m.role, content: m.content })),
        });
        for await (const event of s) {
          if (event.type === "content_block_delta" && event.delta.type === "text_delta") controller.enqueue(enc.encode(event.delta.text));
        }
        const final = await s.finalMessage();
        if (final.stop_reason === "refusal") controller.enqueue(enc.encode("\n\nClaude couldn't answer that one. Try rephrasing your question."));
        else if (final.stop_reason === "max_tokens") controller.enqueue(enc.encode("\n\n(Reply cut short. Ask me to continue.)"));
      } catch (err) {
        const msg = err instanceof Anthropic.RateLimitError ? "Claude is busy right now. Try again in a minute."
          : err instanceof Anthropic.AuthenticationError ? "Ask Claude's API key isn't working. Check the ANTHROPIC_API_KEY secret."
          : err instanceof Anthropic.APIError ? `Claude returned an error (${err.status}). Try again.`
          : "Couldn't reach Claude. Try again.";
        controller.enqueue(enc.encode(`\n\n${msg}`));
      }
      controller.close();
    },
  });
  return new Response(stream, { headers });
}
