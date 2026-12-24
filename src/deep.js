/* ---------- Deep practice: 17 topics, each one lesson page and one test, plus two mock exams ----------
   Built into the page by tools/build.js. Content comes from data/track and data/mocks. It loads on demand
   (/track.json), so the other paths stay as light as before. None of these questions appear in other modes.
   Progress lives in saved "deepP": r = lessons read, m = mock results, q = latest answer per question
   (1 right, 0 wrong). */
let TRACK = /*__TRACK__*/null;
const GROUPS = {
  mechanism: ["Picking the right Claude Code mechanism", "Where an instruction, a rule or a limit belongs."],
  planning: ["Planning and delegating work", "How much to plan, split up or hand over."],
  exploring: ["Exploring code without losing the thread", "Finding what matters with limited context."],
  extraction: ["Extraction, review and batch choices", "Schemas, human review and when to wait."],
};
const MOCK_BAR = 85;   // our own bar for a mock, not an official one
async function loadTrack() {
  if (!TRACK) { const r = await fetch("/track.json"); if (!r.ok) throw new Error("track " + r.status); TRACK = await r.json(); }
  return TRACK;
}
const dState = () => ({ r: {}, q: {}, m: {}, ...(saved.get("deepP") || {}) });
function dSave(change) { const s = dState(); change(s); saved.set("deepP", s); return s; }
const dQs = id => TRACK.questions[id] || [];
// A topic is done when the lesson is read and every question in its test has been answered right.
function dStatus(id, s = dState()) {
  const qs = dQs(id), tried = qs.filter(q => q.id in s.q).length, right = qs.filter(q => s.q[q.id] === 1).length;
  return { n: qs.length, tried, right, read: !!s.r[id], done: !!s.r[id] && qs.length > 0 && right === qs.length };
}
const dNext = s => { const st = id => dStatus(id, s); return TRACK.order.find(id => !st(id).done && (st(id).read || st(id).tried)) || TRACK.order.find(id => !st(id).done) || null; };
// Lesson text: paragraphs, lists and fenced code. Everything is escaped first.
function rich(t) {
  return String(t).split(/```[a-z]*\n?/).map((part, i) => {
    if (i % 2) return `<pre class="code">${esc(part.replace(/\n$/, ""))}</pre>`;
    if (!part.trim()) return "";
    const inline = x => esc(x).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
    return part.trim().split(/\n{2,}/).map(block => {
      const out = []; let list = null;
      for (const l of block.split("\n")) {
        const m = l.match(/^\s*([-*]|\d+\.)\s+(.*)/), tag = m && (/\d/.test(m[1]) ? "ol" : "ul");
        if (m) { if (!list || list.tag !== tag) out.push(list = { tag, items: [] }); list.items.push(inline(m[2])); }
        else { list = null; const p = out[out.length - 1]; typeof p === "string" ? out[out.length - 1] = p + " " + inline(l.trim()) : out.push(inline(l.trim())); }
      }
      return out.map(x => typeof x === "string" ? `<p>${x}</p>` : `<${x.tag}>${x.items.map(i => `<li>${i}</li>`).join("")}</${x.tag}>`).join("");
    }).join("");
  }).join("");
}

const inl = t => rich(t).replace(/^<p>|<\/p>$/g, "");
const BACK = `<button class="link back" id="back" type="button"></button>`;
const backTo = (label, fn) => { const b = $("#back"); if (b) { b.textContent = "← " + label; b.onclick = fn; } };

/* ---------- Home ---------- */
async function deepHome() {
  keyHandler = null; topbar();
  if (!TRACK) show(`<div class="card stack"><p class="lede">Loading the lessons…</p></div>`);
  try { await loadTrack(); } catch { show(`<div class="card stack"><h2>Couldn't load the lessons.</h2><p class="lede">Check your connection and try again.</p><div class="row"><button class="btn" id="again" type="button">Try again</button></div></div>`); $("#again").onclick = deepHome; return; }
  const run = saved.get("runM"); if (run && !run.left) return mockResume(run);
  const s = dState(), nx = dNext(s), x = nx && dStatus(nx, s), n = TRACK.order.length, doneN = TRACK.order.filter(id => dStatus(id, s).done).length;
  const label = id => { const y = dStatus(id, s); return y.done ? "Done" : y.tried ? `${y.right} of ${y.n} right` : y.read ? "Theory read" : `${TRACK.lessons[id].minutes} min read`; };
  const mockLine = m => { const r = s.m[m.mock]; return r ? `${r.pct}%, ${r.ok} of ${r.n} right` : run && run.m === m.mock ? "Paused. Pick it up where you left off" : "60 new questions, 120 minutes"; };
  show(`<div class="stack" style="gap:20px">
    <div class="card stack" style="gap:16px">${BACK}
      <h1 style="font-size:clamp(1.7rem,5.5vw,2.2rem)">Deep practice</h1>
      <p class="lede">${n} topics. Read the theory, then take the test. Questions you miss come back until you get them right.</p>
      <div class="progress" aria-hidden="true"><div style="width:${doneN / n * 100}%"></div></div>
      <span class="hint">${doneN} of ${n} done</span>
      ${nx ? `<div class="row"><button class="btn" id="dNext" type="button">${x.read || x.tried ? "Take the test" : "Read"}: ${esc(TRACK.lessons[nx].title)}</button></div>` : `<p>You've finished every topic.</p>`}
    </div>
    ${Object.entries(GROUPS).map(([g, [name, desc]]) => { const ids = TRACK.order.filter(id => TRACK.lessons[id].group === g); return ids.length ? `<div class="level"><div><h2>${name}</h2><span class="hint">${desc}</span></div><div class="lessons">${ids.map(id => `<button class="lesson ${dStatus(id, s).done ? "done" : id === nx ? "next" : ""}" data-id="${id}" type="button"><span class="sw" style="background:var(--d${TRACK.lessons[id].ts[0][0]})"></span><span class="ln">${esc(TRACK.lessons[id].title)}</span><span class="lc">${label(id)}</span></button>`).join("")}</div></div>` : ""; }).join("")}
    ${TRACK.mocks.length ? `<div class="level"><div><h2>Mock exams</h2><span class="hint">These questions appear nowhere else, and answers stay hidden until the end.</span></div>
      <div class="options-grid">${TRACK.mocks.map((m, i) => `<button class="choice" data-mock="${m.mock}" type="button"><b>Mock ${i + 1}</b><span>${mockLine(m)}</span></button>`).join("")}</div></div>` : ""}
  </div>`);
  backTo("All paths", choosePath);
  if (nx) $("#dNext").onclick = () => x.read || x.tried ? testStart(nx) : lessonPage(nx);
  app.querySelectorAll("[data-id]").forEach(b => b.onclick = () => lessonPage(b.dataset.id));
  app.querySelectorAll("[data-mock]").forEach(b => b.onclick = () => mockIntro(b.dataset.mock));
}

/* ---------- Lesson: one page, then the test ---------- */
const partExample = l => `<h2>Worked example</h2><p>${inl(l.example.situation)}</p><b>Thinking it through</b><ol>${l.example.thinking.map(t => `<li>${inl(t)}</li>`).join("")}</ol><div class="feedback good">${rich(l.example.answer)}</div>`;
const partCompare = l => `<h2>Side by side</h2><p>${inl(l.contrast.intro || "")}</p><div class="tablebox"><table><thead><tr>${l.contrast.cols.map(c => `<th>${inl(c)}</th>`).join("")}</tr></thead><tbody>${l.contrast.rows.map(r => `<tr>${r.map((c, i) => i ? `<td>${inl(c)}</td>` : `<th>${inl(c)}</th>`).join("")}</tr>`).join("")}</tbody></table></div>`;
const partCues = l => `<h2>How to spot it</h2><div class="cues">${l.cues.map(c => `<div><span>${inl(c.say)}</span><b>${inl(c.pick)}</b><span class="hint">${inl(c.because)}</span></div>`).join("")}</div>
  ${(l.drift || []).length ? `<h2>Where the exam guide and today's docs differ</h2>${l.drift.map(d => `<div class="scenario-box stack" style="gap:6px"><span><b>Guide:</b> ${inl(d.guide)}</span><span><b>Docs:</b> ${inl(d.docs)}</span><span><b>In the exam:</b> ${inl(d.exam)}</span></div>`).join("")}` : ""}
  <p class="hint">Sources: ${l.sources.map(x => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.label)}</a>`).join(" · ")}</p>`;
// `at` jumps to the section that teaches something you missed. `back` is where the back link and the button at the end lead.
function lessonPage(id, at, back) {
  keyHandler = null; topbar();
  const l = TRACK.lessons[id], x = dStatus(id);
  show(`<div class="card lesson-body">${BACK}<h1 style="font-size:clamp(1.6rem,5vw,2.1rem)">${esc(l.title)}</h1><p class="why">${inl(l.why)}</p>
    ${l.theory.map(t => `<section id="s-${t.id}" class="${t.id === at ? "hit" : ""}"><h2>${inl(t.h)}</h2>${rich(t.body)}</section>`).join("")}${partExample(l)}${partCompare(l)}${partCues(l)}
    <div class="row"><span class="spacer"></span><button class="btn" id="test" type="button">${back ? "Back to the test" : x.done ? `Take the test again (${x.n})` : x.tried ? `Continue the test (${x.n - x.right} left)` : `Take the test (${x.n} questions)`}</button></div></div>`);
  backTo(back ? "Back" : "Deep practice", back || deepHome);
  $("#test").onclick = back || (() => { dSave(s => s.r[id] = 1); testStart(id); });
  if (!back && !x.n) $("#test").disabled = true;
  const el = at && $("#s-" + at); if (el) setTimeout(() => el.scrollIntoView({ block: "start" }), 60);
}

/* ---------- Test: the shared question card with its own marking ---------- */
const srcLine = q => Array.isArray(q.src) ? `<span class="hint">From the docs: ${q.src.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(u.split("#")[0].replace(/\/$/, "").split("/").pop().replace(/\.md$/, "").replace(/-/g, " "))}</a>`).join(", ")}</span>` : "";
// Asks what you have not got right yet. Once everything is right, it asks the whole set again.
function testStart(id) {
  const l = TRACK.lessons[id], s = dState(), left = dQs(id).filter(q => s.q[q.id] !== 1);
  const box = { id: "deep", title: l.title, setup: "" }, deck = shuffle(left.length ? left : dQs(id)).map(q => ({ s: box, q }));
  if (!deck.length) return lessonPage(id);
  P = { opts: { mode: "deep", timed: false }, deck, i: 0, log: [], t0: Date.now(), budget: 0, timerId: null,
    head: l.title, leave: deepHome, save: () => {},   // each answer is saved as it is given, so leaving loses nothing
    mark: (qid, ok) => dSave(s => s.q[qid] = ok ? 1 : 0),
    after: (q, ok) => `${ok ? "" : `<button class="link" data-sec="${q.t}" type="button">Read the part of the lesson that covers this</button>`}${srcLine(q)}`,
    bind: () => app.querySelectorAll("[data-sec]").forEach(b => b.onclick = () => lessonPage(id, b.dataset.sec, () => { P.i++; P.i >= P.deck.length ? P.finish() : pracCard(); })),
    finish: () => testDone(id) };
  pracCard();
}
function testDone(id) {
  keyHandler = null; topbar();
  const l = TRACK.lessons[id], n = P.log.length, ok = P.log.filter(x => x.ok).length, x = dStatus(id), nx = dNext(dState());
  const miss = P.log.filter(y => !y.ok).map(y => P.deck.find(d => d.q.id === y.id).q), secs = [...new Set(miss.map(q => q.t))].map(t => l.theory.find(y => y.id === t)).filter(Boolean);
  show(`<div class="card stack" style="gap:20px">${BACK}<span class="eyebrow">${esc(l.title)}</span>
    <div class="row" style="align-items:flex-end;gap:20px"><div class="score">${ok}/${n}</div><p class="lede">${miss.length ? "Read the parts below, then try the ones you missed again." : "All right. This topic is done."}</p></div>
    ${miss.length ? `<div class="stack" style="gap:10px"><h3 class="section-title">Read again</h3><div class="lessons">${secs.map(t => `<button class="lesson" data-t="${t.id}" type="button"><span class="ln">${inl(t.h)}</span><span class="lc">Open</span></button>`).join("")}</div></div>
    <div class="stack" style="gap:10px"><h3 class="section-title">What you missed</h3><div class="revisit">${miss.map(q => `<div>${inl(q.takeaway)}</div>`).join("")}</div></div>` : ""}
    <div class="row">${miss.length ? `<button class="btn" id="redo" type="button">Try the ${miss.length} I missed</button>` : nx ? `<button class="btn" id="nxt" type="button">Next: ${esc(TRACK.lessons[nx].title)}</button>` : ""}<button class="btn ghost" id="home" type="button">All topics</button></div></div>`);
  backTo("Deep practice", deepHome);
  app.querySelectorAll("[data-t]").forEach(b => b.onclick = () => lessonPage(id, b.dataset.t, () => testStart(id)));
  if (miss.length) $("#redo").onclick = () => testStart(id); else if (nx) $("#nxt").onclick = () => lessonPage(nx);
  $("#home").onclick = deepHome;
  if (x.done) burst($(".score"));
}

/* ---------- Mock exams: 60 unseen questions, no feedback until the end ---------- */
const mockOf = m => TRACK.mocks.find(x => x.mock === m);
const mockDeck = m => mockOf(m).scenarios.flatMap(s => s.questions.map(q => ({ s, q })));
const rightOn = (q, a) => !!a && q.options.every((o, i) => o.correct === a.includes(i));
// The same option order every time you come back to a question in this sitting.
function fixedOrder(n, seed) { const a = [...Array(n).keys()]; let h = 2166136261; for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619); for (let i = n - 1; i > 0; i--) { h = Math.imul(h ^ (h >>> 13), 1274126177); const j = (h >>> 0) % (i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
let MT = null;
function mockIntro(m) {
  const s = dState(), run = saved.get("runM"), k = TRACK.mocks.findIndex(x => x.mock === m) + 1;
  if (s.m[m]) return mockReview(m);
  if (run && run.m === m) return mockResume(run);
  const doneN = TRACK.order.filter(id => dStatus(id, s).done).length, n = TRACK.order.length;
  keyHandler = null;
  show(`<div class="card stack" style="gap:18px">${BACK}<span class="eyebrow">Mock ${k}</span><h1 style="font-size:clamp(1.7rem,5.5vw,2.2rem)">60 new questions, 120 minutes.</h1>
    <div class="rules"><div class="rule"><span class="n">1</span><div><b>One try</b><span>The score only means something the first time you see these questions.</span></div></div>
    <div class="rule"><span class="n">2</span><div><b>No feedback until the end</b><span>You can go back, change answers and flag questions, like the real exam.</span></div></div></div>
    ${doneN < n ? `<p class="hint">You have finished ${doneN} of ${n} topics. The score tells you more once you have done them all.</p>` : ""}
    ${run ? `<p class="hint">You have another mock paused. Finish that one first.</p>` : ""}
    <div class="row"><button class="btn" id="go" type="button" ${run ? "disabled" : ""}>Start mock ${k}</button></div></div>`);
  backTo("Deep practice", deepHome);
  $("#go").onclick = () => { const r = { m, i: 0, a: {}, f: [], el: 0, seed: Date.now() }; saved.set("runM", r); mockResume(r); };
}
function mockResume(r) { delete r.left; r.t0 = Date.now() - r.el * 1000; mockCard(r); }
function mockSave(r) { r.el = Math.round((Date.now() - r.t0) / 1000); const { t0, ...keep } = r; saved.set("runM", keep); }
function mockCard(r) {
  const deck = mockDeck(r.m), n = deck.length, { s, q } = deck[r.i], need = q.type === "multi" ? 2 : 1, order = fixedOrder(q.options.length, q.id + r.seed);
  const sel = new Set(r.a[q.id] || []), answered = deck.filter(x => (r.a[x.q.id] || []).length === (x.q.type === "multi" ? 2 : 1)).length;
  topbar();
  show(`<div class="stack"><div class="progress" aria-hidden="true"><div style="width:${answered / n * 100}%"></div></div><div class="card stack" style="gap:18px">
    <div class="qmeta"><span>Question ${r.i + 1} of ${n}</span><span class="row" style="gap:12px"><span class="timer" id="timer"></span><button class="link" id="leave" type="button">Pause</button></span></div>
    <details class="scenario-box" ${!r.i || deck[r.i - 1].s !== s ? "open" : ""}><summary><b>Scenario: ${esc(s.title)}</b></summary><p style="margin-top:6px">${fmt(s.setup)}</p></details>
    <p class="qprompt">${fmt(q.prompt)}</p>
    <div class="opts">${order.map((o, k) => `<button class="opt ${sel.has(o) ? "sel" : ""}" type="button" data-o="${o}" aria-pressed="${sel.has(o)}"><span class="key">${KEYS[k]}</span><span class="txt">${fmt(q.options[o].text)}</span></button>`).join("")}</div>
    <div class="row"><span class="spacer"></span><button class="pill ${r.f.includes(q.id) ? "on" : ""}" id="flag" type="button">${r.f.includes(q.id) ? "Flagged" : "Flag"}</button></div>
    <div class="row"><button class="btn ghost" id="pv" type="button" ${r.i ? "" : "disabled"}>Back</button><button class="link" id="grid" type="button">All questions (${answered} answered)</button><span class="spacer"></span><button class="btn" id="nx" type="button">${r.i + 1 < n ? "Next" : "Review and finish"}</button></div></div></div>`);
  clearInterval(MT);
  const tick = () => { const el = $("#timer"); if (!el) return clearInterval(MT); const left = n * 120 - (Date.now() - r.t0) / 1000; el.textContent = fmtTime(left) + " left"; el.classList.toggle("over", left < 0); };
  tick(); MT = setInterval(tick, 1000);
  const btns = [...app.querySelectorAll(".opt")];
  const pick = b => { const o = +b.dataset.o; if (sel.has(o)) sel.delete(o); else { if (need === 1) sel.clear(); if (sel.size >= need) return; sel.add(o); } r.a[q.id] = [...sel]; mockSave(r); btns.forEach(x => { const on = sel.has(+x.dataset.o); x.classList.toggle("sel", on); x.setAttribute("aria-pressed", on); }); };
  btns.forEach(b => b.onclick = () => pick(b));
  $("#flag").onclick = () => { r.f = r.f.includes(q.id) ? r.f.filter(x => x !== q.id) : [...r.f, q.id]; mockSave(r); $("#flag").classList.toggle("on", r.f.includes(q.id)); $("#flag").textContent = r.f.includes(q.id) ? "Flagged" : "Flag"; };
  const go = i => { r.i = i; mockSave(r); mockCard(r); };
  const nx = () => r.i + 1 < n ? go(r.i + 1) : mockGrid(r);
  $("#pv").onclick = () => go(r.i - 1); $("#nx").onclick = nx; $("#grid").onclick = () => mockGrid(r);
  $("#leave").onclick = () => { r.left = 1; mockSave(r); clearInterval(MT); deepHome(); };
  keyHandler = e => { const k = "abcde".indexOf(e.key.toLowerCase()); if (k >= 0 && btns[k]) pick(btns[k]); if (e.key === "Enter" && e.target.tagName !== "BUTTON") nx(); };
}
function mockGrid(r) {
  keyHandler = null;
  const deck = mockDeck(r.m), full = x => (r.a[x.q.id] || []).length === (x.q.type === "multi" ? 2 : 1), open = deck.filter(x => !full(x)).length;
  show(`<div class="card stack" style="gap:18px"><span class="eyebrow">Your answers</span><p class="lede">${open ? `${open} question${open > 1 ? "s" : ""} still need${open > 1 ? "" : "s"} an answer.` : "Every question has an answer."}${r.f.length ? ` ${r.f.length} flagged.` : ""}</p>
    <div class="qgrid">${deck.map((x, i) => `<button type="button" data-i="${i}" class="${full(x) ? "full" : ""} ${r.f.includes(x.q.id) ? "flag" : ""}" aria-label="Question ${i + 1}, ${full(x) ? "answered" : "not answered"}${r.f.includes(x.q.id) ? ", flagged" : ""}">${i + 1}</button>`).join("")}</div>
    <span class="hint">Filled means answered. A ring means flagged. Unanswered questions count as wrong.</span>
    <div class="row"><button class="btn ghost" id="bk" type="button">Keep working</button><span class="spacer"></span><button class="btn" id="end" type="button">Finish and see my score</button></div></div>`);
  app.querySelectorAll("[data-i]").forEach(b => b.onclick = () => { r.i = +b.dataset.i; mockSave(r); mockCard(r); });
  $("#bk").onclick = () => mockCard(r);
  let armed = !open;
  $("#end").onclick = () => { if (!armed) { armed = true; $("#end").textContent = `Finish with ${open} blank?`; return; } mockFinish(r); };
}
function mockFinish(r) {
  clearInterval(MT); mockSave(r);
  const deck = mockDeck(r.m), dom = {}, wrong = []; let ok = 0;
  const now = Date.now();
  dSave(s => {
    deck.forEach(({ q }) => { const good = rightOn(q, r.a[q.id]), d = dom[q.domain] || (dom[q.domain] = [0, 0]); d[1]++; if (good) { d[0]++; ok++; } else wrong.push([q.id, r.a[q.id] || []]); });
    s.m[r.m] = { t: now, ok, n: deck.length, pct: Math.round(ok / deck.length * 100), dom, wrong, sec: r.el };
  });
  saved.del("runM"); mockReview(r.m);
}
function mockReview(m) {
  keyHandler = null;
  const x = dState().m[m], deck = mockDeck(m), k = TRACK.mocks.findIndex(y => y.mock === m) + 1, byId = Object.fromEntries(deck.map(d => [d.q.id, d]));
  const lessonFor = q => TRACK.order.find(id => TRACK.lessons[id].ts[0] === q.ts) || TRACK.order.find(id => TRACK.lessons[id].ts.includes(q.ts));
  show(`<div class="card stack" style="gap:24px">${BACK}<span class="eyebrow">Mock ${k} results</span>
    <div class="row" style="align-items:flex-end;gap:20px"><div class="score">${x.pct}%</div><p class="lede">${x.ok} of ${x.n} right in ${fmtTime(x.sec)}. ${x.pct >= MOCK_BAR ? "That is the level to aim for." : `Aim for ${MOCK_BAR}% or better.`}</p></div>
    <div class="bars">${Object.entries(x.dom).map(([d, [a, b]]) => `<div class="bar-row"><div class="lbl"><span>${esc(DOMAINS[d].name)}</span><span>${a}/${b}</span></div><div class="bar"><div style="width:${a / b * 100}%;background:var(--d${d})"></div></div></div>`).join("")}</div>
    <p class="hint">The real exam reports a scaled score, so a percentage here does not convert to exam points.</p>
    ${x.wrong.length ? `<div class="stack" style="gap:12px"><h3 class="section-title">The ${x.wrong.length} you missed</h3>${x.wrong.map(([id, picked]) => { const { q } = byId[id] || {}; if (!q) return ""; const les = lessonFor(q);
      return `<details class="scenario-box miss"><summary><b>${fmt(q.takeaway)}</b></summary><div class="stack" style="gap:10px;margin-top:10px"><p>${fmt(q.prompt)}</p>${q.options.map((o, i) => `<div class="mopt ${o.correct ? "right" : picked.includes(i) ? "wrong" : ""}"><b>${o.correct ? "Correct" : picked.includes(i) ? "You picked" : "Wrong"}:</b> ${fmt(o.text)}<br><span class="hint">${fmt(o.rationale)}</span></div>`).join("")}${srcLine(q)}${les ? `<button class="link" data-l="${les}" type="button">Lesson: ${esc(TRACK.lessons[les].title)}</button>` : ""}</div></details>`; }).join("")}</div>` : ""}
  </div>`);
  backTo("Deep practice", deepHome);
  app.querySelectorAll("[data-l]").forEach(b => b.onclick = () => lessonPage(b.dataset.l));
}
