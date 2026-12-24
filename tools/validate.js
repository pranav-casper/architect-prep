// Usage: node tools/validate.js data/practitioner/*.json data/facts.json
//        node tools/validate.js data/track/lessons/*.json data/track/questions/*.json data/mocks/*.json
// Checks schema, guide-topic tags, the "length must not give away the answer" rule,
// near-duplicate prompts and trap balance, then prints coverage by guide topic.
const fs = require('fs');
const TRAPS = ['system-prompt-enforcement','few-shot-overload','over-engineering','sentiment-escalation','tool-bloat','batch-for-blocking','self-review','text-signal-loops','symptom-fix','wrong-scope','lookalike-detail', 'wrong-fit'];
// Task statements in the official exam guide: domain 1 has 1.1-1.7, domain 2 has 2.1-2.5, and so on.
const TOPICS = { 1: 7, 2: 5, 3: 6, 4: 6, 5: 6 };
const DUP_ERROR = 0.5, DUP_WARN = 0.35, TRAP_MAX_SHARE = 0.25;
// Knowledge and skill lines from guide section 6, keyed like "2.2-k3". Built locally from the
// gitignored guide copy, so line checks run only where that file exists.
const LINES_FILE = require('path').join(__dirname, 'guide-lines.json');
const GUIDE_LINES = fs.existsSync(LINES_FILE) ? JSON.parse(fs.readFileSync(LINES_FILE, 'utf8')) : null;
const lineCov = {};

let errors = [], warns = [], stats = { qs: 0, correctLongest: 0, correctShortest: 0 };
const err = (id, m) => errors.push(`${id}: ${m}`);
const warn = (id, m) => warns.push(`${id}: ${m}`);
const ids = new Set();
const uid = id => { if (ids.has(id)) err(id, 'duplicate id'); ids.add(id); };
const prompts = [];          // [id, prompt] for duplicate detection
const trapCount = {};        // Practitioner wrong options by trap
const coverage = { practitioner: {} };

function checkTopic(id, ts, domain) {
  const m = /^([1-5])\.([1-9])$/.exec(ts || '');
  if (!m) return err(id, `ts must be a guide task statement like "1.4" (got ${ts})`);
  if (+m[1] !== domain) err(id, `ts ${ts} does not match domain ${domain}`);
  if (+m[2] > TOPICS[m[1]]) err(id, `ts ${ts} is not in the guide (domain ${m[1]} has ${m[1]}.1-${m[1]}.${TOPICS[m[1]]})`);
}
function checkLengths(id, texts, correctIdx, maxRatio) {
  const L = texts.map(t => t.length);
  const max = Math.max(...L), min = Math.min(...L);
  if (max / min > maxRatio) err(id, `option lengths too uneven (${L.join('/')}, ratio ${(max/min).toFixed(2)} > ${maxRatio})`);
  stats.qs++;
  const sorted = [...L].sort((a,b)=>b-a);
  if (correctIdx.some(i => L[i] === sorted[0])) stats.correctLongest++;
  if (correctIdx.some(i => L[i] === sorted[sorted.length-1])) stats.correctShortest++;
}
const bump = (o, k) => o[k] = (o[k] || 0) + 1;
function examQuestion(q) {
  uid(q.id);
  if (![1,2,3,4,5].includes(q.domain)) err(q.id, 'domain must be 1-5');
  checkTopic(q.id, q.ts, q.domain);
  if (!['single','multi'].includes(q.type)) err(q.id, 'type must be single|multi');
  if (!q.prompt || q.options?.length !== (q.type === 'multi' ? 5 : 4)) { err(q.id, `needs ${q.type==='multi'?5:4} options`); return; }
  const correct = q.options.map((o,i)=>o.correct?i:-1).filter(i=>i>=0);
  if (q.type === 'single' && correct.length !== 1) err(q.id, 'single needs exactly 1 correct');
  if (q.type === 'multi' && correct.length !== 2) err(q.id, 'multi needs exactly 2 correct');
  if (q.type === 'multi' && !/select two/i.test(q.prompt)) err(q.id, 'multi prompt must say "Select TWO"');
  for (const o of q.options) {
    if (!o.text || !o.rationale) err(q.id, 'each option needs text + rationale');
    if (!o.correct && !TRAPS.includes(o.trap)) err(q.id, `wrong option needs trap from: ${TRAPS.join(', ')} (got ${o.trap})`);
    if (!o.correct && TRAPS.includes(o.trap)) bump(trapCount, o.trap);
  }
  if (!q.takeaway) err(q.id, 'missing takeaway');
  // Every Practitioner question names the guide lines it tests, primary first.
  if (!Array.isArray(q.lines) || !q.lines.length || q.lines.some(l => !/^[1-5]\.[1-9]-[ks][1-9][0-9]?$/.test(l))) err(q.id, 'lines must list guide line ids like "2.2-k3"');
  else for (const l of q.lines) { if (GUIDE_LINES && !GUIDE_LINES[l]) err(q.id, `line ${l} is not in the guide`); bump(lineCov, l); }
  prompts.push([q.id, q.prompt]);
  bump(coverage.practitioner, q.ts);
  checkLengths(q.id, q.options.map(o=>o.text), correct, 1.35);
}

// Deep practice track: one lesson file and one question file per objective.
const GROUPS = ['mechanism', 'planning', 'exploring', 'extraction'];
const TEST_SIZE = { deep: 10, standard: 7 };   // questions in a topic's test
const lessons = {}, trackQs = {};
const DOC_URL = /^https:\/\/(code|platform)\.claude\.com\/docs\//;
function lesson(d) {
  uid('lesson:' + d.id); lessons[d.id] = d;
  if (!GROUPS.includes(d.group)) err(d.id, `group must be one of ${GROUPS.join(', ')}`);
  if (!TEST_SIZE[d.depth]) err(d.id, 'depth must be deep or standard');
  for (const k of ['title', 'why', 'minutes']) if (!d[k]) err(d.id, `missing ${k}`);
  for (const t of d.ts || []) checkTopic(d.id, t, +t[0]);
  const secs = new Set((d.theory || []).map(t => t.id));
  if (secs.size < 3 || secs.size !== d.theory.length) err(d.id, 'needs at least 3 theory sections with unique ids');
  for (const t of d.theory || []) { if (!t.h || !t.body) err(d.id, `${t.id} needs h and body`); }
  if (!d.example?.situation || !d.example?.answer || !d.example?.thinking?.length) err(d.id, 'needs a worked example');
  if (!d.contrast?.cols || !d.contrast?.rows?.length || d.contrast.rows.some(r => r.length !== d.contrast.cols.length)) err(d.id, 'contrast rows must match its columns');
  if (!(d.cues?.length >= 3) || d.cues.some(c => !c.say || !c.pick || !c.because)) err(d.id, 'needs at least 3 cues with say, pick and because');
  if (!d.sources?.length || d.sources.some(x => !x.label || !DOC_URL.test(x.url))) err(d.id, 'sources must be labelled official docs URLs');
}
function trackQuestions(d) {
  trackQs[d.obj] = d.questions;
  for (const q of d.questions) {
    examQuestion(q);
    if (!q.id.startsWith(`dp-${d.obj}-`)) err(q.id, `id must start with dp-${d.obj}-`);
    if (!q.t) err(q.id, 'needs t, the theory section that teaches it');
    checkSrc(q);
  }
}
function checkSrc(q) { if (q.src !== 'guide' && (!Array.isArray(q.src) || !q.src.length || q.src.some(u => !DOC_URL.test(u)))) err(q.id, 'src must be "guide" or a list of official docs URLs'); }
const MOCK_DOMAINS = { 1: 16, 2: 11, 3: 12, 4: 12, 5: 9 };
function mock(d) {
  const all = d.scenarios.flatMap(s => s.questions), by = {};
  if (d.scenarios.length !== 4 || d.scenarios.some(s => s.questions.length !== 15)) err(d.mock, 'a mock needs 4 scenarios of 15 questions');
  for (const s of d.scenarios) if (!/^s[1-6]$/.test(s.sid)) err(d.mock, `sid must be s1-s6 (got ${s.sid})`);
  for (const q of all) { examQuestion(q); checkSrc(q); bump(by, q.domain); if (!q.id.startsWith(d.mock + '-')) err(q.id, `id must start with ${d.mock}-`); }
  for (const [k, n] of Object.entries(MOCK_DOMAINS)) if (Math.abs((by[k] || 0) - n) > 2) err(d.mock, `domain ${k} has ${by[k] || 0} questions, aim for ${n}`);
}

for (const f of process.argv.slice(2)) {
  const d = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (d.theory) lesson(d);
  else if (d.obj) trackQuestions(d);
  else if (d.mock) mock(d);
  else if (d.scenarios || d.questions) {
    for (const s of d.scenarios || [d]) {
      uid(s.id);
      for (const k of ['title','setup']) if (!s[k]) err(s.id, `missing ${k}`);
      for (const q of s.questions || []) examQuestion(q);
    }
  } else err(f, 'not a lesson, test, mock or question bank');
}

// Lessons and questions have to agree with each other once both are loaded.
for (const [o, qs] of Object.entries(trackQs)) {
  const l = lessons[o]; if (!l) continue;
  const secs = new Set(l.theory.map(t => t.id));
  for (const q of qs) if (!secs.has(q.t)) err(q.id, `theory section ${q.t} is not in the ${o} lesson`);
  if (qs.length !== TEST_SIZE[l.depth]) err(o, `has ${qs.length} questions, a ${l.depth} topic needs ${TEST_SIZE[l.depth]}`);
}
if (Object.keys(lessons).length) console.log(`lessons: ${Object.keys(lessons).length}, with questions: ${Object.keys(lessons).filter(o => trackQs[o]).length}`);

// Near-duplicate prompts: Jaccard similarity of word 3-grams.
const grams = t => { const w = t.toLowerCase().replace(/[^a-z0-9_.$#]+/g, ' ').trim().split(' '); const g = new Set(); for (let i = 0; i + 2 < w.length; i++) g.add(w.slice(i, i + 3).join(' ')); return g; };
const G = prompts.map(([id, p]) => [id, grams(p)]);
for (let i = 0; i < G.length; i++) for (let j = i + 1; j < G.length; j++) {
  const [a, ga] = G[i], [b, gb] = G[j];
  let inter = 0; for (const x of ga) if (gb.has(x)) inter++;
  const sim = inter / (ga.size + gb.size - inter || 1);
  if (sim >= DUP_ERROR) err(`${a}/${b}`, `prompts are near-duplicates (similarity ${sim.toFixed(2)})`);
  else if (sim >= DUP_WARN) warn(`${a}/${b}`, `prompts are similar (${sim.toFixed(2)})`);
}

// Trap balance across Practitioner wrong answers.
const trapTotal = Object.values(trapCount).reduce((a, b) => a + b, 0);
for (const [t, n] of Object.entries(trapCount)) if (t !== 'wrong-fit' && trapTotal >= 40 && n / trapTotal > TRAP_MAX_SHARE) warn('traps', `${t} is ${(n / trapTotal * 100).toFixed(0)}% of wrong answers (aim for under ${TRAP_MAX_SHARE * 100}%)`);

// Coverage by guide topic.
const all = Object.entries(TOPICS).flatMap(([d, n]) => Array.from({ length: n }, (_, i) => `${d}.${i + 1}`));
for (const [kind, cov] of Object.entries(coverage)) {
  if (!Object.keys(cov).length) continue;
  console.log(`${kind} coverage: ` + all.map(t => `${t}:${cov[t] || 0}`).join(' '));
  const missing = all.filter(t => !cov[t]);
  if (missing.length) warn(kind, `no questions for topics ${missing.join(', ')}`);
}
if (GUIDE_LINES && Object.keys(lineCov).length) {
  const ids = Object.keys(GUIDE_LINES), untested = ids.filter(l => !lineCov[l]);
  console.log(`guide lines tested: ${ids.length - untested.length} of ${ids.length}`);
  if (untested.length) warn('lines', `${untested.length} guide lines have no Practitioner question: ${untested.join(', ')}`);
}
if (trapTotal) console.log('traps: ' + Object.entries(trapCount).sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t} ${n}`).join(', '));

const pl = stats.qs ? stats.correctLongest / stats.qs : 0;
const ps = stats.qs ? stats.correctShortest / stats.qs : 0;
console.log(`questions: ${stats.qs}, correct is longest: ${(pl*100).toFixed(0)}%, correct is shortest: ${(ps*100).toFixed(0)}%`);
if (stats.qs >= 8 && pl > 0.35) err('bank', `correct answer is the longest option ${(pl*100).toFixed(0)}% of the time (max 35%)`);
if (stats.qs >= 8 && ps < 0.12) err('bank', `correct answer is almost never the shortest (${(ps*100).toFixed(0)}%); make some correct answers the shortest`);
if (warns.length) console.log('WARN\n' + warns.join('\n'));
if (errors.length) { console.log('FAIL\n' + errors.join('\n')); process.exit(1); }
console.log('PASS');
