// Asks a model to answer questions without the key, to catch wrong keys and give-away options.
// Runs through the Claude Code sign-in on this machine (no API key).
//   node tools/blind-test.js --model sonnet data/mocks/m1.json data/track/questions/*.json
//   node tools/blind-test.js --model haiku --options-only data/mocks/m1.json
// --options-only hides the situation and the question. A score far above chance means the options give the answer away.
// Prints every disagreement with the key, and writes all answers to --out if given.
const fs = require('fs'), os = require('os'), path = require('path'), { execFile } = require('child_process');
const args = process.argv.slice(2), take = (f, d) => { const i = args.indexOf(f); return i < 0 ? d : args.splice(i, 2)[1]; };
const model = take('--model', 'sonnet'), out = take('--out'), size = +take('--batch', 8), par = +take('--parallel', 6);
const bare = args.includes('--options-only') && !!args.splice(args.indexOf('--options-only'), 1);
const items = args.flatMap(f => { const d = JSON.parse(fs.readFileSync(f)); return d.scenarios ? d.scenarios.flatMap(s => s.questions.map(q => ({ q, setup: `${s.title}. ${s.setup}` }))) : d.questions.map(q => ({ q, setup: d.setup || '' })); });
// A fixed shuffle per question, so a rerun shows the same order.
const order = (n, seed) => { let h = 7; for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0; const a = [...Array(n).keys()]; for (let i = n - 1; i > 0; i--) { h = (h * 1103515245 + 12345) >>> 0; const j = (h >>> 8) % (i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const L = 'ABCDE';
items.forEach(x => x.order = order(x.q.options.length, x.q.id));
// Answers come back as option text, not letters: questions that share options are easy to mix up by letter.
const norm = t => t.toLowerCase().replace(/^[a-e][.)]\s+/, '').replace(/[^a-z0-9]+/g, '');
const find = (q, t) => { const n = norm(t || ''); if (!n) return -1; const i = q.options.findIndex(o => norm(o.text) === n); return i >= 0 ? i : q.options.findIndex(o => norm(o.text).startsWith(n) || n.startsWith(norm(o.text))); };
const text = x => `### ${x.q.id} (${x.q.type === 'multi' ? 'choose exactly 2' : 'choose 1'})\n` + (bare ? '' : `${x.setup ? `Scenario: ${x.setup}\n` : ''}${x.q.prompt}\n`) + x.order.map((o, i) => `${L[i]}. ${x.q.options[o].text}`).join('\n');
const schema = JSON.stringify({ type: 'object', additionalProperties: false, required: ['answers'], properties: { answers: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'reason', 'pick', 'rival'], properties: { id: { type: 'string' }, reason: { type: 'string' }, pick: { type: 'array', items: { type: 'string' }, description: 'The full text of each chosen option, copied exactly, without its letter' }, rival: { type: 'string', description: 'The full text of another option that is just as defensible, or empty' } } } } } });
const intro = bare
  ? 'Each item shows only the answer options of a multiple-choice question about building with Claude Code, the Claude Agent SDK, the Claude API and MCP. The question itself is hidden. Guess the correct option from the options alone. Give one short sentence of reason, then copy the text of the option or options you pick.'
  : 'Answer these professional certification questions about building with Claude Code, the Claude Agent SDK, the Claude API and MCP. Pick the best answer for the situation. Give one or two sentences of reason, then copy the text of the option or options you pick. If another option is just as defensible given exactly what the question says, name it in rival. Otherwise leave rival empty.';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blind-'));
const ask = batch => new Promise(done => {
  const p = execFile('claude', ['-p', '--model', model, '--tools', '', '--output-format', 'json', '--json-schema', schema], { cwd: dir, maxBuffer: 1e8, timeout: 540000 }, (err, stdout) => {
    let a = []; try { a = JSON.parse(stdout).structured_output.answers; } catch { console.error(`no answer for ${batch.map(x => x.q.id).join(' ')}${err ? ': ' + String(err.message).slice(0, 120) : ''}`); }
    done(batch.map(x => ({ x, a: a.find(y => y.id === x.q.id) })));
  });
  p.stdin.end(`${intro}\n\n${batch.map(text).join('\n\n')}`);
});
(async () => {
  const batches = []; for (let i = 0; i < items.length; i += size) batches.push(items.slice(i, i + size));
  const res = []; await Promise.all(Array.from({ length: par }, async () => { while (batches.length) res.push(...await ask(batches.shift())); }));
  fs.rmSync(dir, { recursive: true, force: true });
  let right = 0, n = 0, chance = 0; const log = [];
  for (const { x, a } of res.sort((p, q) => p.x.q.id.localeCompare(q.x.q.id))) {
    if (!a) continue; n++; chance += x.q.type === 'multi' ? 0.1 : 0.25;
    const pick = a.pick.map(t => find(x.q, t)), key = x.q.options.map((o, i) => o.correct ? i : -1).filter(i => i >= 0);
    const ok = pick.length === key.length && key.every(k => pick.includes(k)); if (ok) right++;
    const r = find(x.q, a.rival), rival = r >= 0 && !pick.includes(r) ? r : null;
    log.push({ id: x.q.id, ok, pick, key, rival, reason: a.reason });
    if (!bare && (!ok || rival != null)) console.log(`${ok ? 'RIVAL' : 'DIFFERS'} ${x.q.id}\n  picked: ${pick.map(i => x.q.options[i]?.text).join(' | ')}\n  key:    ${key.map(i => x.q.options[i].text).join(' | ')}${rival != null ? `\n  rival:  ${x.q.options[rival]?.text}` : ''}\n  why:    ${a.reason}`);
  }
  if (out) fs.writeFileSync(out, JSON.stringify(log, null, 1));
  console.log(`${model}${bare ? ', options only' : ''}: ${right} of ${n} match the key (${Math.round(right / n * 100)}%); guessing would give about ${Math.round(chance / n * 100)}%`);
})();
