// Parser test: English phrasings and what they mean, written here as plain truth functions (not by the parser). Each
// recipe must drop the mug on exactly the right sets of people (own free-group reduction, matched by name), the shown
// rule must bracket every and/or mix and read back to the same recipe, and writing the rule's new names into the names
// box must not change the recipe. AMBIGUOUS phrasings only need the brackets and the read-back.
// usage: node test/parse.mjs [path/to/rules.js]   (exit 1 on any failure; an older rules.js fails on meaning)
const mod = process.argv[2] ? new URL(process.argv[2], `file://${process.cwd()}/`).href : '../rules.js';
const { plan } = await import(mod);

const NAMES = 'Ann, Bob, Cat, Dan';
const k = (n, ...xs) => R => xs.filter(x => R.has(x)).length >= n;
// [rule text, meaning over the set R of people who left, names box (default NAMES)]
const CASES = [
  ['Ann and either Bob or Cat', R => R.has('Ann') && (R.has('Bob') || R.has('Cat'))],
  ['Ann, and Bob or Cat', R => R.has('Ann') && (R.has('Bob') || R.has('Cat'))],
  ['Ann leaves and either Bob or Cat leaves', R => R.has('Ann') && (R.has('Bob') || R.has('Cat'))],
  ['the mug falls if Ann leaves, and Bob or Cat leaves', R => R.has('Ann') && (R.has('Bob') || R.has('Cat'))],
  ['Ann, and either Bob or Cat', R => R.has('Ann') && (R.has('Bob') || R.has('Cat'))],
  ['Ann and (Bob or Cat)', R => R.has('Ann') && (R.has('Bob') || R.has('Cat'))],
  ['either Bob or Cat, and Ann', R => R.has('Ann') && (R.has('Bob') || R.has('Cat'))],
  ['both Ann and either Bob or Cat', R => R.has('Ann') && (R.has('Bob') || R.has('Cat'))],
  ['Ann and either Bob or Cat or Dan', R => R.has('Ann') && (R.has('Bob') || R.has('Cat') || R.has('Dan'))],
  ['both Ann and Bob, or Cat', R => (R.has('Ann') && R.has('Bob')) || R.has('Cat')],
  ['both Ann and Bob or Cat', R => (R.has('Ann') && R.has('Bob')) || R.has('Cat')],
  ['Ann and Bob, or Cat', R => (R.has('Ann') && R.has('Bob')) || R.has('Cat')],
  ['either Ann and Bob or Cat', R => (R.has('Ann') && R.has('Bob')) || R.has('Cat')],
  ['Ann or both Bob and Cat', R => R.has('Ann') || (R.has('Bob') && R.has('Cat'))],
  ['Ann, or both Bob and Cat', R => R.has('Ann') || (R.has('Bob') && R.has('Cat'))],
  ['Ann leaves, or both Bob and Cat leave', R => R.has('Ann') || (R.has('Bob') && R.has('Cat'))],
  ['Ann, or Bob and Cat', R => R.has('Ann') || (R.has('Bob') && R.has('Cat'))],
  ['either Ann or both Bob and Cat', R => R.has('Ann') || (R.has('Bob') && R.has('Cat'))],
  ['Ann or Bob and Cat', R => R.has('Ann') || (R.has('Bob') && R.has('Cat'))],
  ['Ann or Bob, and Cat', R => (R.has('Ann') || R.has('Bob')) && R.has('Cat')],
  ['either Ann or Bob', R => R.has('Ann') || R.has('Bob')],
  ['either Ann or Bob or Cat', R => R.has('Ann') || R.has('Bob') || R.has('Cat')],
  ['either of Ann and Bob', R => R.has('Ann') || R.has('Bob')],
  ['both Ann and Bob', R => R.has('Ann') && R.has('Bob')],
  ['either Ann, Bob, or Cat', R => R.has('Ann') || R.has('Bob') || R.has('Cat')],
  ['either Ann, Bob or Cat', R => R.has('Ann') || R.has('Bob') || R.has('Cat')],
  ['Dan and either Ann, Bob, or Cat', R => R.has('Dan') && (R.has('Ann') || R.has('Bob') || R.has('Cat'))],
  ['both Ann, Bob, and Cat', R => R.has('Ann') && R.has('Bob') && R.has('Cat')],
  ['both Ann, Bob and Cat, or Dan', R => (R.has('Ann') && R.has('Bob') && R.has('Cat')) || R.has('Dan')],
  ['both of Ann and Bob', R => R.has('Ann') && R.has('Bob')],
  ['Ann, Bob, or Cat', R => R.has('Ann') || R.has('Bob') || R.has('Cat')],
  ['Ann, Bob or Cat', R => R.has('Ann') || R.has('Bob') || R.has('Cat')],
  ['Ann, Bob, and Cat', R => R.has('Ann') && R.has('Bob') && R.has('Cat')],
  ['Ann, Bob and Cat', R => R.has('Ann') && R.has('Bob') && R.has('Cat')],
  ['either Ann or Bob, and either Cat or Dan', R => (R.has('Ann') || R.has('Bob')) && (R.has('Cat') || R.has('Dan'))],
  ['either Ann or Bob and either Cat or Dan', R => (R.has('Ann') || R.has('Bob')) && (R.has('Cat') || R.has('Dan'))],
  ['Ann or Bob, and Cat or Dan', R => (R.has('Ann') || R.has('Bob')) && (R.has('Cat') || R.has('Dan'))],
  ['(Ann or Bob) and (Cat or Dan)', R => (R.has('Ann') || R.has('Bob')) && (R.has('Cat') || R.has('Dan'))],
  ['both Ann and Bob, or both Cat and Dan', R => (R.has('Ann') && R.has('Bob')) || (R.has('Cat') && R.has('Dan'))],
  ['Ann and Bob, or Cat and Dan', R => (R.has('Ann') && R.has('Bob')) || (R.has('Cat') && R.has('Dan'))],
  ['Ann and Bob or Cat and Dan', R => (R.has('Ann') && R.has('Bob')) || (R.has('Cat') && R.has('Dan'))],
  ['Ann and Bob, and Cat or Dan', R => R.has('Ann') && R.has('Bob') && (R.has('Cat') || R.has('Dan'))],
  ['any 2 of Ann, Bob, and Cat', k(2, 'Ann', 'Bob', 'Cat')],
  ['any 2 of Ann, Bob, or Cat', k(2, 'Ann', 'Bob', 'Cat')],
  ['any two of Ann, Bob or Cat', k(2, 'Ann', 'Bob', 'Cat')],
  ['any 2 of Ann, Bob and Cat, or Dan', R => k(2, 'Ann', 'Bob', 'Cat')(R) || R.has('Dan')],
  ['any 2 of Ann, Bob and Cat or Dan', R => k(2, 'Ann', 'Bob', 'Cat')(R) || R.has('Dan')],
  ['Dan or any 2 of Ann, Bob and Cat', R => k(2, 'Ann', 'Bob', 'Cat')(R) || R.has('Dan')],
  ['Dan, and any 2 of Ann, Bob and Cat', R => k(2, 'Ann', 'Bob', 'Cat')(R) && R.has('Dan')],
  ['Dan and any 2 of (Ann, Bob, Cat)', R => k(2, 'Ann', 'Bob', 'Cat')(R) && R.has('Dan')],
  ['at least 3 of Ann, Bob, Cat, and Dan', k(3, 'Ann', 'Bob', 'Cat', 'Dan')],
  ['any one of Ann or Bob', R => R.has('Ann') || R.has('Bob')],
  ["Ann's finger or Bob's finger leaves", R => R.has('Ann') || R.has('Bob')],
  ['anyone leaves', R => R.size > 0],
  ['everyone leaves', R => R.size === 4],
  ['any 3 of us', k(3, 'Ann', 'Bob', 'Cat', 'Dan')],
  ['Ann or Ann or Bob', R => R.has('Ann') || R.has('Bob')],
  ['anyone and Ann and Bob', R => R.has('Ann') && R.has('Bob')],
  ['everyone or Ann or Bob', R => R.has('Ann') || R.has('Bob')],
  // "everyone" means every name, including ones the rule adds, so word order doesn't matter
  ['Zed or everyone', R => R.has('Zed'), 'Ann, Bob, Cat'],
  ['everyone or Zed', R => R.has('Zed'), 'Ann, Bob, Cat'],
  ['Zed and either Ann or Bob', R => R.has('Zed') && (R.has('Ann') || R.has('Bob')), 'Ann, Bob'],
  // names are cleaned the same way in the box and the rule
  ["James' and Ann", R => R.has("James'") && R.has('Ann'), "James', Ann"],
  ['James and Ann', R => R.has("James'") && R.has('Ann'), "James', Ann"],
  ['Maximilianusx or Bob', R => R.has('Maximilianus') || R.has('Bob'), 'Maximilianusx, Bob'],
  ['प्रिया and Ann', R => R.has('प्रिया') && R.has('Ann'), 'प्रिया, Ann'],
  ['ismail or Ann', R => R.has('İsmail') || R.has('Ann'), 'İsmail, Ann'],
  ['José or Ann', R => R.has('José') || R.has('Ann'), 'José, Ann'],
  ['Straß or Ann', R => R.has('STRASS') || R.has('Ann'), 'STRASS, Ann'],
];
// readings that are honestly ambiguous: only brackets and read-back are checked
const AMBIGUOUS = ['Ann leaves and Bob or Cat leaves', 'Ann or Bob and Cat or Dan', 'either Ann and Bob or Cat and Dan',
  'Dan and either Ann or Bob and Cat', 'Ann, Bob, and Cat or Dan', 'Ann and Bob or Cat'];

// typos are refused, not turned into new people
const REFUSE = ['2of Ann', 'Ann or 3rd', 'Ann or zed', 'either Ann, Bob', 'both Ann'];

let fails = 0;
const bad = (r, msg) => { console.log(`FAIL "${r}": ${msg}`); fails++; };
const reduce = w => { const s = []; for (const x of w) { if (s.length && s[s.length - 1] === -x) s.pop(); else s.push(x); } return s; };
const subsets = people => [...Array(1 << people.length)].map((_, m) => new Set(people.filter((_, j) => (m >> j) & 1)));
const fallsFor = (p, R) => reduce(p.word.filter(x => !R.has(p.fingers[Math.abs(x) - 1]))).length === 0;
// the shown rule: an and/or mix only with brackets, never "both A and B or C"
function shownOk(r, p) {
  if (/\band\b/.test(p.rule) && /\bor\b/.test(p.rule) && !p.rule.includes('(')) bad(r, `shows "${p.rule}" with no brackets`);
  if (/\bboth\b[^()]*\bor\b/.test(p.rule)) bad(r, `shows "${p.rule}"`);
  const back = plan(p.fingers.join(', '), p.rule);
  if (!back.ok || back.word.join() !== p.word.join()) bad(r, `shown "${p.rule}" does not read back`);
  const again = plan(p.names.join(', '), r);
  if (!again.ok || again.word.join() !== p.word.join() || again.fingers.join() !== p.fingers.join()) bad(r, 'changes once its names are written into the names box');
}
for (const [r, mean, names = NAMES] of CASES) {
  let p;
  try { p = plan(names, r); } catch (e) { bad(r, 'threw ' + e.message); continue; }
  if (!p.ok) { bad(r, 'refused: ' + p.msg); continue; }
  const wrong = subsets(p.names).filter(R => fallsFor(p, R) !== mean(R));
  if (wrong.length) { bad(r, `built "${p.rule}": wrong when ${wrong.slice(0, 2).map(R => `{${[...R].join(', ')}}`).join(', ')} leave`); continue; }
  shownOk(r, p);
}
for (const r of AMBIGUOUS) { const p = plan(NAMES, r); if (!p.ok) bad(r, 'refused: ' + p.msg); else shownOk(r, p); }
for (const r of REFUSE) { const p = plan(NAMES, r); if (p.ok) bad(r, `should be refused, built "${p.rule}"`); }
console.log(`${CASES.length} phrasings with a meaning, ${AMBIGUOUS.length} ambiguous`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
