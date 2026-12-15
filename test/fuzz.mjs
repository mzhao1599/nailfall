// Fuzz: 300 rules typed as text (random formulas over up to 8 names written in several phrasings, with repeated
// names, filler words and number words, plus a fixed list of hostile inputs) go through rules.plan, the app's one
// entry point. Each must either give a recipe of at most MAX_WRAPS wraps that is right on every subset and means
// what the text meant, or be refused cleanly: a message, and for a too-long rule, verified suggestions under the cap.
// Never a throw. Writes every word (recipes and suggestions) for test/verify.py.
// usage: node test/fuzz.mjs out.json   (exit 1 on any failure)
import { writeFileSync } from 'fs';
import { plan, MAX_WRAPS } from '../rules.js';
import { truthTable, verify } from '../core.js';

const NAMES = ['Ann', 'Bob', 'Cat', 'Dan', 'Eve', 'Fay', 'Gus', 'Hal'];
let seed = 20261214; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const pick = a => a[Math.floor(rnd() * a.length)];
const WORDS = ['', '', 'two', 'three'];
function randAst(n, depth) {
  if (depth === 0 || rnd() < 0.3) return { v: Math.floor(rnd() * n) };
  const kids = [...Array(2 + Math.floor(rnd() * 2))].map(() => randAst(n, depth - 1)), r = rnd();
  if (r < 0.2) return { k: 2 + Math.floor(rnd() * (kids.length - 1)), of: kids };
  return r < 0.6 ? { or: kids } : { and: kids };
}
// one random phrasing; children always in brackets unless a plain name
function say(a, top = true) {
  if (a.v !== undefined) return NAMES[a.v];
  const kid = c => (c.v !== undefined ? NAMES[c.v] : `(${say(c, false)})`);
  if (a.or) { const p = a.or.map(kid); return rnd() < 0.4 ? p.slice(0, -1).join(', ') + ', or ' + p[p.length - 1] : p.join(' or '); }
  if (a.and) { const p = a.and.map(kid); return p.length === 2 && rnd() < 0.5 ? `both ${p[0]} and ${p[1]}` : p.join(' and '); }
  const k = a.k === 2 && rnd() < 0.3 ? 'two' : a.k === 3 && rnd() < 0.3 ? 'three' : String(a.k);
  const lst = a.of.every(c => c.v !== undefined) && top && rnd() < 0.5 ? a.of.map(kid).join(', ') : `(${a.of.map(kid).join(', ')})`;
  return pick([`any ${k} of ${lst}`, `at least ${k} of ${lst}`, `${k} or more of ${lst}`]);
}
const cases = [];
while (cases.length < 245) {
  const n = 2 + Math.floor(rnd() * 7), ast = randAst(n, 3);
  const pre = pick(['', 'falls if ', 'the mug falls if ', 'drops when ']), post = pick(['', ' leave', ' leaves']);
  cases.push({ names: NAMES.slice(0, n).join(pick([', ', ' '])), text: pre + say(ast) + post, ast, n });
}
// chips and thresholds by number
for (let n = 2; n <= 7; n++) cases.push({ names: NAMES.slice(0, n).join(', '), text: 'falls if anyone leaves', ast: { or: NAMES.slice(0, n).map((_, i) => ({ v: i })) }, n });
for (let n = 3; n <= 6; n++) for (let k = 2; k < n; k++) cases.push({ names: '', text: `falls if any ${pick([k, ['', 'one', 'two', 'three', 'four', 'five'][k]])} of ${n} leave`, ast: { k, of: [...Array(n)].map((_, i) => ({ v: i })) }, n });
// hostile: must refuse cleanly, never throw
const HOSTILE = [
  ['Ann, Bob', ''], ['Ann, Bob', '((Ann or Bob)'], ['Ann, Bob', 'Ann or'], ['Ann, Bob', ')Ann('], ['and, Bob', 'Bob'],
  ['Ann, Bob', 'Ann and not Bob'], ['Ann, Bob', 'any 5 of (Ann, Bob)'], ['Ann, Bob', 'any 0 of (Ann, Bob)'], ['Ann Bob', 'any 2 of ()'],
  ['Ann', 'xyzzy'], ['A B C D E F G H', 'anyone'], ['A B C D E F G H I J K L', 'everyone'], ['Ann, Bob', 'Ann unless Bob'],
  ['Ann, Bob', 'any of'], ['Ann, Bob', 'Ann ,, , or , Bob'], ['Ann Bob', 'any 99 of 99'], ['', 'anyone'], ['Ann Ann ann', 'Ann'],
  ['Ann, Bob, Cat', 'Ann or (Ann and Bob)'], ['Ann, Bob, Cat, Dan, Eve', 'any 2 of 5'], ['Ann', '😀 or Ann'], ['Ann, Bob', 'Ann or Bob or'],
  ['Ann, Bob, Cat', 'any 2 of Ann, Bob and Cat or Dan'], ['Ann Bob Cat Dan Eve Fay', 'any 3 of 6'], ['Ann Bob Cat Dan Eve Fay', 'any 2 of 6'],
  ['Ann Bob Cat Dan Eve Fay Gus', 'Ann or any 2 of (Bob, Cat, Dan, Eve)'], ['Ann Bob Cat Dan Eve Fay Gus', 'anyone'],
  ['Ann, Bob', 'Ann (Bob)'], ['Ann', 'ANN'], ['Ann, Bob', '2 of'], ['Ann, Bob', 'any two'], ['<script>', 'anyone'], ['Ann, Bob', 'Ann or Bob)'],
  ['Ann, Bob, Cat', 'everyone or Ann'], ['Ann, Bob, Cat', 'all 2'], ['Ann, Bob, Cat', 'any one of Ann, Bob'], ['Ann, Bob, Cat', 'any one'],
  ['Ann Bob Cat Dan Eve', 'Ann or any 3 of (Bob, Cat, Dan, Eve)'], ['Ann Bob Cat Dan Eve', 'any 2 of 5 or everyone'],
];
for (const [names, text] of HOSTILE) cases.push({ names, text, hostile: true });
if (cases.length !== 300) throw new Error('want 300 cases, have ' + cases.length);

let fails = 0;
const bad = (c, msg) => { console.log(`FAIL [${c.names}] "${c.text}": ${msg}`); fails++; };
const items = [], tally = { recipe: 0 };
let worstMs = 0;
for (const c of cases) {
  let r;
  const t0 = performance.now();
  try { r = plan(c.names, c.text); } catch (e) { bad(c, 'threw ' + e.stack); continue; }
  worstMs = Math.max(worstMs, performance.now() - t0);
  if (r.ok) {
    tally.recipe++;
    const n = r.fingers.length, t = truthTable(r.ast, n);
    if (r.wraps > MAX_WRAPS) bad(c, `${r.wraps} wraps over the cap`);
    if (verify(r.word, t, n) !== 0 || r.wrong !== 0 || r.checked !== 1 << n) bad(c, 'word not verified');
    // the recipe means what the text meant: compare with the generating formula, people matched by name
    if (c.ast) {
      const tc = truthTable(c.ast, c.n), idx = r.fingers.map(f => NAMES.indexOf(f));
      for (let m = 0; m < 1 << c.n; m++) { let lm = 0; idx.forEach((q, j) => { if ((m >> q) & 1) lm |= 1 << j; }); if (tc[m] !== t[lm]) { bad(c, `means something else at subset ${m}`); break; } }
    }
    items.push({ label: c.text, n, ast: r.ast, word: r.word });
  } else {
    tally[r.kind] = (tally[r.kind] || 0) + 1;
    if (!r.msg || typeof r.msg !== 'string') bad(c, 'refused with no message');
    if (r.kind === 'long' && !r.suggestions.length) bad(c, 'too long but no smaller rule offered');
    for (const s of r.suggestions) {
      if (s.wraps > MAX_WRAPS || s.word.length !== s.wraps || verify(s.word, truthTable(s.ast, s.names.length), s.names.length) !== 0) bad(c, `suggestion "${s.rule}" not verified under the cap`);
      // the suggestion's text reads back to the same recipe
      const back = plan(s.names.join(', '), s.rule);
      if (!back.ok || back.word.join() !== s.word.join()) bad(c, `suggestion "${s.rule}" does not read back`);
      items.push({ label: 'suggestion: ' + s.rule, n: s.names.length, ast: s.ast, word: s.word });
    }
    if (c.ast && r.kind !== 'long' && r.kind !== 'people' && r.kind !== 'constant') bad(c, `refused a generated rule: ${r.msg}`);
  }
}
writeFileSync(process.argv[2] || 'fuzz-out.json', JSON.stringify({ items }));
console.log(`${cases.length} rules: ${JSON.stringify(tally)}; ${items.length} words written; worst plan ${worstMs.toFixed(1)} ms`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
