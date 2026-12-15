// Kill-test parity: every one of the 66 kill-test rules (test/killtest-rules.json, copied from
// proof/kill/nailfall/results.json) is solved by core.solve with no cap, and its label is read back by the app's
// parser (same truth table, matched by name). Writes {ast, n, word, falls[mask]} per rule for test/verify.py, the
// independent Python checker. Also asserts no word is longer than the kill-test's, and that the shipped threshold
// table is correct. usage: node test/kill.mjs out.json   (exit 1 on any failure)
import { readFileSync, writeFileSync } from 'fs';
import { solve, truthTable, falls, verify, THRESHOLDS } from '../core.js';
import { parseRule } from '../rules.js';

const RULES = JSON.parse(readFileSync(new URL('./killtest-rules.json', import.meta.url)));
const NAMES = ['Ann', 'Bob', 'Cat', 'Dan', 'Eve', 'Fay', 'Gus'];
let fails = 0;
const bad = msg => { console.log('FAIL ' + msg); fails++; };
const out = { rules: [], thresholds: [] };
let maxMs = 0;
for (const r of RULES) {
  const t0 = performance.now(), s = solve(r.ast, r.n), ms = performance.now() - t0;
  maxMs = Math.max(maxMs, ms);
  if (s.error) { bad(`${r.label}: ${s.error}`); continue; }
  if (s.word.length > r.len) bad(`${r.label}: ${s.word.length} wraps, kill-test had ${r.len}`);
  // the parser reads the label to the same rule
  const names = r.cat === 'realistic' ? [...new Set(r.label.match(/\b(Ann|Bob|Cat|Dan|Eve|Fay|Gus)\b/g))] : NAMES.slice(0, r.n);
  const text = r.label.replace(/\(n=\d+\)/, '');
  let parsedOk = false;
  try {
    const p = parseRule(text, names);
    const tA = truthTable(p.ast, p.names.length), tK = truthTable(r.ast, r.n);
    const idx = names.map(nm => p.names.indexOf(nm));
    parsedOk = p.names.length === names.length && [...tK].every((v, m) => { let pm = 0; idx.forEach((q, j) => { if ((m >> j) & 1) pm |= 1 << q; }); return tA[pm] === v; });
  } catch (e) { bad(`${r.label}: parse error ${e.message}`); }
  if (!parsedOk) bad(`${r.label}: parsed to a different rule`);
  out.rules.push({ label: r.label, ast: r.ast, n: r.n, word: s.word, killLen: r.len, falls: [...Array(1 << r.n)].map((_, m) => falls(s.word, m) ? 1 : 0) });
}
for (const [key, w] of Object.entries(THRESHOLDS)) {
  const [s, k] = key.split(':').map(Number), t = truthTable({ k, of: [...Array(s)].map((_, i) => ({ v: i })) }, s);
  if (verify(w, t, s)) bad(`threshold ${key} wrong`);
  out.thresholds.push({ key, s, k, word: w });
}
writeFileSync(process.argv[2] || 'kill-out.json', JSON.stringify(out));
const shorter = out.rules.filter(r => r.word.length < r.killLen).length;
console.log(`${out.rules.length} rules solved, ${out.rules.reduce((a, r) => a + (1 << r.n), 0)} subsets, ${shorter} shorter than the kill-test, worst solve ${maxMs.toFixed(1)} ms; ${out.thresholds.length} table words`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
