// Combines the question banks into one self-contained page at dist/index.html.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const read = f => JSON.parse(fs.readFileSync(path.join(root, 'data', f), 'utf8'));
// Friendly names for the exam guide's task statements, used by Weak spots.
const topics = read('topics.json');
// One file per scenario in data/practitioner/, in id order (s1.json, s2.json, ...).
const scenarios = fs.readdirSync(path.join(root, 'data', 'practitioner')).filter(f => f.endsWith('.json')).sort().map(f => read(path.join('practitioner', f)));
// Short recall questions for the Facts drill, kept apart so scenario modes and the exam stay scenario-only.
const facts = fs.existsSync(path.join(root, 'data', 'facts.json')) ? read('facts.json') : null;
const data = JSON.stringify({ topics, practitioner: { scenarios, facts } }).replace(/</g, '\\u003c');
// Deep practice: one lesson and one question file per objective, plus the held-out mocks. The site loads this
// as /track.json when someone opens Deep practice, so the other paths stay light.
const all = dir => { const d = path.join(root, 'data', dir); return fs.existsSync(d) ? fs.readdirSync(d).filter(f => f.endsWith('.json')).sort().map(f => read(path.join(dir, f))) : []; };
const lessons = Object.fromEntries(all('track/lessons').map(l => [l.id, l]));
const ORDER = ['config-mechanism', 'context-fork', 'review-config', 'ci-cli', 'review-false-positives', 'mcp-setup',
  'plan-vs-direct', 'dynamic-decomposition', 'parallel-calls', 'goal-vs-procedure', 'complete-subagent-prompts',
  'builtin-tool-choice', 'codebase-exploration', 'long-exploration-context',
  'extraction-schemas', 'human-review-routing', 'sync-vs-batch'];
const track = {
  order: ORDER.filter(id => lessons[id]), lessons,
  questions: Object.fromEntries(all('track/questions').map(d => [d.obj, d.questions])),
  mocks: all('mocks'),
};
const missing = ORDER.filter(id => !lessons[id] || !track.questions[id]);
if (missing.length) console.warn(`warning: Deep practice has no lesson or questions for ${missing.join(', ')}`);
const trackJson = JSON.stringify(track);
const page = fs.readFileSync(path.join(root, 'src', 'index.html'), 'utf8').replace('/*__DATA__*/null', () => data)
  .replace('/*__DEEP__*/', () => fs.readFileSync(path.join(root, 'src', 'deep.js'), 'utf8'));
// dist/ is one self-contained file, so the lessons go inside it.
const html = page.replace('/*__TRACK__*/null', () => trackJson.replace(/</g, '\\u003c'));
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist', 'index.html'), html);
// Standalone site for static hosting (Cloudflare Pages): same page inside a full HTML document.
const site = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="description" content="CCAR-F exam prep with theory lessons, topic tests, exam-style questions and mock exams.">
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#3c2e2a"/><path d="M18 47 32 16l14 31" fill="none" stroke="#fdfdfb" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M23 39q9-9 18 0" fill="none" stroke="#fdfdfb" stroke-width="4" stroke-linecap="round"/><circle cx="32" cy="15" r="5.5" fill="#e6e3ee" stroke="#3c2e2a" stroke-width="2.5"/></svg>')}">
<style>:root{padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}img{max-width:100%}</style>
</head>
<body>
${page}
</body>
</html>
`;
fs.mkdirSync(path.join(root, 'public'), { recursive: true });
fs.writeFileSync(path.join(root, 'public', 'index.html'), site);
fs.writeFileSync(path.join(root, 'public', 'track.json'), trackJson);
console.log(`built: ${scenarios.length} scenarios, ${scenarios.reduce((s, x) => s + x.questions.length, 0)} practitioner questions, ${facts ? facts.questions.length : 0} facts, ${(page.length / 1024).toFixed(0)} KB; Deep practice: ${track.order.length} lessons, ${Object.values(track.questions).flat().length} questions, ${track.mocks.length} mocks, ${(trackJson.length / 1024).toFixed(0)} KB`);
