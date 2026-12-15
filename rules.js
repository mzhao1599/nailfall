// Plain-words rules -> verified recipe. One pipeline for everything (typed rule, chips, share links, simulator):
// names text + rule text -> AST -> truth table -> core.solve (exhaustive check) -> wrap cap -> recipe or refusal.
import { solve, truthTable, support } from './core.js';

export const MAX_WRAPS = 40;   // longer recipes are refused with the nearest smaller rule
export const MAX_PEOPLE = 6;   // 7 people "anyone leaves" already needs 52 wraps
export const DEFAULT_NAMES = ['Ann', 'Bob', 'Cat', 'Dan', 'Eve', 'Fay'];
export const MAX_RULE_CHARS = 500, MAX_NAMES_CHARS = 400, MAX_DEPTH = 20; // typed text and shared links alike

const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const KEYWORDS = new Set(['and', 'or', 'any', 'of', 'both', 'either', 'anyone', 'anybody', 'someone', 'somebody', 'everyone',
  'everybody', 'all', 'us', 'them', 'not', 'nor', 'neither', 'unless', 'except', 'without', 'but', ...Object.keys(NUM)]);
const FILLER = new Set(['falls', 'fall', 'falling', 'drops', 'drop', 'dropping', 'the', 'mug', 'picture', 'frame', 'cup', 'it',
  'if', 'when', 'whenever', 'once', 'only', 'leaves', 'leave', 'leaving', 'left', 'goes', 'go', 'gone', 'lets', 'let', 'pulls',
  'pull', 'pulled', 'out', 'removes', 'remove', 'removed', 'takes', 'take', 'away', 'finger', 'fingers', 'their', 'his', 'her',
  'does', 'do', 'is', 'are', 'people', 'friends', 'at', 'least', 'more', 'then', 'should', 'with', 'nail', 'nails']);
const NEGATIVE = new Set(['not', 'nor', 'neither', 'unless', 'except', 'without', 'but', 'stays', 'stay', 'staying', 'keeps', 'holds']);

export class RuleError extends Error {}
const fail = msg => { throw new RuleError(msg); };

// One name cleaner for the names box and the rule: NFC; keep letters, marks, digits, apostrophes and hyphens; drop
// leading marks/apostrophes/hyphens and trailing hyphens; at most 12 characters (whole graphemes); needs a letter or digit.
const graphemes = globalThis.Intl?.Segmenter ? (seg => s => [...seg.segment(s)].map(x => x.segment))(new Intl.Segmenter('en', { granularity: 'grapheme' })) : s => Array.from(s);
export function normName(raw) {
  const s = graphemes(String(raw).normalize('NFC').replace(/[^\p{L}\p{M}\p{N}'’-]/gu, '').replace(/^[\p{M}'’-]+|-+$/gu, '')).slice(0, 12).join('');
  return /[\p{L}\p{N}]/u.test(s) ? s : '';
}
// case-free key, the same on every machine (no locale): Straß = STRASS, İsmail = ismail, ’ = '
export const nameKey = s => s.normalize('NFC').toUpperCase().toLowerCase().normalize('NFD').replace(/i\u0307/g, 'i').normalize('NFC').replace(/’/g, "'");
const baseKey = k => k.replace(/'s?$/, ''); // "Ann's" and "James'" find Ann and James

// "Ann, Bob Cat" -> ['Ann', 'Bob', 'Cat']. Names are cleaned by normName and must not be a rule word.
export function parseNames(text) {
  const names = [], seen = new Set();
  if (String(text || '').length > MAX_NAMES_CHARS) fail(`That is too many names (over ${MAX_NAMES_CHARS} letters). At most ${MAX_PEOPLE} people fit in one rule.`);
  for (const raw of String(text || '').split(/[\s,;]+/).filter(Boolean)) {
    const nm = normName(raw);
    if (!nm) continue;
    const low = nameKey(nm);
    if (KEYWORDS.has(low) || FILLER.has(low) || NEGATIVE.has(low) || /^\d+$/.test(nm)) fail(`"${nm}" is a rule word, so it can't be a name. Try a nickname.`);
    if (seen.has(low)) continue; // the same person twice is one finger
    seen.add(low); names.push(nm);
  }
  return names;
}

// Parse the rule. `names` may grow: "any 2 of 4" with 3 names adds a default fourth, and a capitalised word in the
// rule that is not a name yet becomes one (reported in `added`).
export function parseRule(text, names) {
  names = names.slice();
  const added = [];
  if (String(text || '').length > MAX_RULE_CHARS) fail(`That rule is too long (over ${MAX_RULE_CHARS} letters).`);
  const toks = String(text || '').replace(/[()]/g, ' $& ').replace(/,/g, ' , ').split(/\s+/).filter(Boolean)
    .map(t => (t === '(' || t === ')' || t === ',' ? t : normName(t))).filter(Boolean);
  // drop filler and "or more" after a number
  const T = [];
  for (let i = 0; i < toks.length; i++) {
    const low = toks[i].toLowerCase();
    if (NEGATIVE.has(low)) fail(`"${toks[i]}": a rule can only say whose leaving drops the mug, not whose staying does.`);
    if (low === 'or' && toks[i + 1]?.toLowerCase() === 'more' && T.length && isNum(T[T.length - 1])) { i++; continue; }
    if (FILLER.has(low)) continue;
    T.push(toks[i]);
  }
  if (!T.length) fail('Type a rule, like "anyone leaves" or "Ann, or both Bob and Cat".');
  let i = 0;
  const peek = () => T[i]?.toLowerCase();
  const nameIdx = tok => {
    const key = nameKey(tok);
    let j = names.findIndex(n => nameKey(n) === key);
    if (j < 0) j = names.findIndex(n => baseKey(nameKey(n)) === baseKey(key));
    if (j < 0) {
      if (!/^[\p{Lu}\p{Lt}\p{Lo}]/u.test(tok)) fail(`I don't know "${tok}". Names: ${names.join(', ') || 'none yet'}. Rule words: and, or, any 2 of, anyone, everyone.`);
      names.push(tok); added.push(tok); j = names.length - 1;
    }
    return { v: j };
  };
  // "everyone"/"anyone" = every name, including ones the rule adds later ("Zed or everyone" = "everyone or Zed"),
  // so the rule means the same after its new names are written into the names box. Filled in after parsing.
  const all = () => Object.assign([], { everyone: true });
  let depth = 0;
  const enter = () => { if (++depth > MAX_DEPTH) fail(`That rule nests more than ${MAX_DEPTH} groups deep.`); };
  const firstN = N => {
    if (N > MAX_PEOPLE) fail(`At most ${MAX_PEOPLE} people.`);
    for (const d of DEFAULT_NAMES) { if (names.length >= N) break; if (!names.some(n => nameKey(n) === nameKey(d))) { names.push(d); added.push(d); } }
    return names.slice(0, N).map((_, j) => ({ v: j }));
  };

  // A run of factors. Joiners, loosest first: ", or" / ", and"; then "or"; then "and". A bare comma (or nothing) is a
  // list and takes the next joiner: "Ann, Bob, or Cat" = Ann or Bob or Cat; "Ann, and Bob or Cat" = Ann and (Bob or Cat).
  function expr(stop) {
    const items = [factor()], ops = [];
    while (i < T.length && !stop.has(peek())) {
      let op = null, loose = false;
      if (peek() === ',') { i++; const nx = peek(); if (nx === 'and' || nx === 'or') { op = nx; loose = true; i++; } }
      else if (peek() === 'and' || peek() === 'or') op = T[i++].toLowerCase();
      if (i >= T.length || stop.has(peek())) fail('The rule ends too early: something is missing after the last "and"/"or".');
      ops.push({ op, loose }); items.push(factor());
    }
    for (let j = ops.length - 1, next = { op: 'or', loose: false }; j >= 0; j--) { if (ops[j].op === null) ops[j] = next; else next = ops[j]; }
    const segs = [[items[0]]], segOps = [[]], looseOps = [];
    ops.forEach((o, j) => { if (o.loose) { looseOps.push(o.op); segs.push([items[j + 1]]); segOps.push([]); } else { segs[segs.length - 1].push(items[j + 1]); segOps[segOps.length - 1].push(o.op); } });
    return andOr(segs.map((sg, q) => andOr(sg, segOps[q])), looseOps);
  }
  // "either X or Y" / "both X and Y" are one group that closes after its last part. The first part of "either" may be a
  // run of "and"s ("either Ann and Bob or Cat"); every other part is one factor. "either of"/"both of" take a list.
  function group(kind) {
    const op = kind === 'either' ? 'or' : 'and';
    i++;
    if (peek() === 'of') { i++; return { [op]: list() }; }
    enter();
    const first = [factor()];
    if (op === 'or') while (peek() === 'and') { i++; first.push(factor()); }
    const kids = [first.length > 1 ? { and: first } : first[0]];
    let loose = null;
    for (;;) {
      // before the joiner, a bare comma lists another part: "either Ann, Bob, or Cat"
      if (loose === null && peek() === ',' && T[i + 1] !== undefined && ![',', ')', 'and', 'or'].includes(T[i + 1].toLowerCase())) { i++; kids.push(factor()); continue; }
      const l = peek() === op ? false : peek() === ',' && T[i + 1]?.toLowerCase() === op ? true : null;
      if (l === null || (loose !== null && l !== loose)) break;
      loose = l; i += l ? 2 : 1;
      if (i >= T.length) fail(`The rule ends too early: something is missing after "${op}".`);
      kids.push(factor());
    }
    depth--;
    if (loose === null) fail(op === 'or' ? '"either" needs an "or", like "Ann and either Bob or Cat".' : '"both" needs an "and", like "both Bob and Cat".');
    return { [op]: kids };
  }
  function count() { const t = T[i++].toLowerCase(); return /^\d+$/.test(t) ? +t : NUM[t]; }
  function list() {
    const p = peek();
    if (p === '(') {
      i++; enter(); const items = [];
      while (peek() !== ')') { if (i >= T.length) fail('A "(" is never closed.'); if (peek() === ',') { i++; continue; } items.push(expr(new Set([',', ')']))); }
      i++; depth--;
      // "any 2 of (Ann and Bob and Cat)" means the list Ann, Bob, Cat
      if (items.length === 1 && (items[0].and || items[0].or) && (items[0].and || items[0].or).every(c => c.v !== undefined)) return items[0].and || items[0].or;
      return items;
    }
    if (p === 'us' || p === 'them' || p === 'everyone' || p === 'everybody' || p === 'all') { i++; if (isNum(T[i])) return firstN(count()); return all(); }
    if (isNum(T[i])) return firstN(count());
    // a plain list of names: "Ann, Bob and Cat", "Ann, Bob, or Cat". An "or" ends the list after the name it adds; after an
    // "and" it ends the list before it: "any 2 of Ann, Bob and Cat, or Dan" = (any 2 of the three) or Dan.
    const items = [], isName = t => t !== undefined && !isNum(t) && !KEYWORDS.has(t.toLowerCase()) && !['(', ')', ','].includes(t);
    let anded = false;
    while (i < T.length && peek() !== ')') {
      const orAt = peek() === 'or' ? 1 : peek() === ',' && T[i + 1]?.toLowerCase() === 'or' ? 2 : 0;
      if (orAt) { if (anded || !items.length || !isName(T[i + orAt])) break; i += orAt; items.push(nameIdx(T[i++])); break; }
      if (peek() === ',' || peek() === 'and') { anded ||= peek() === 'and'; i++; continue; }
      if (!isName(T[i])) break;
      items.push(nameIdx(T[i++]));
    }
    if (!items.length) fail('After "of", list the people, like "any 2 of Ann, Bob and Cat".');
    return items;
  }
  function threshold(k) {
    if (!(k >= 0)) fail('I need a number after "any".');
    let of;
    if (peek() === 'of') { i++; of = list(); } else of = all(); // "any 2" = any 2 of everyone
    return { k, of };
  }
  function factor() {
    const p = peek();
    if (p === undefined) fail('The rule ends too early.');
    if (p === '(') { i++; enter(); const e = expr(new Set([')'])); if (peek() !== ')') fail('A "(" is never closed.'); i++; depth--; return e; }
    if (p === 'either' || p === 'both') return group(p);
    if (p === ')') fail('There is a ")" with no "(".');
    if (p === ',' || p === 'and' || p === 'or') fail(`"${T[i]}" needs a person or group on both sides.`);
    if (['anyone', 'anybody', 'someone', 'somebody'].includes(p)) { i++; return { or: all() }; }
    if (['everyone', 'everybody'].includes(p) || (p === 'all' && !isNum(T[i + 1]))) { i++; return { and: all() }; }
    if (p === 'any') {
      i++;
      if (peek() === 'one' && T[i + 1]?.toLowerCase() !== 'of') { i++; return { or: all() }; }
      if (isNum(T[i])) return threshold(count());
      if (peek() === 'of') { i++; return { or: list() }; }
      return { or: all() };
    }
    if (p === 'all' && isNum(T[i + 1])) { i++; return { and: firstN(count()) }; }
    if (isNum(T[i])) { const k = count(); if (peek() !== 'of') fail(`"${k}" of whom? Try "any ${k} of Ann, Bob and Cat".`); return threshold(k); }
    if (KEYWORDS.has(p)) fail(`"${T[i]}" can't go there.`);
    return nameIdx(T[i++]);
  }
  let ast = expr(new Set());
  if (i < T.length) fail(`I couldn't read the rule from "${T[i]}" on.`);
  if (!names.length) fail('Add some names first.');
  const everyone = names.map((_, j) => ({ v: j }));
  ast = (function fill(a) {
    if (a.v !== undefined) return a;
    const key = a.and ? 'and' : a.or ? 'or' : 'of', kids = a[key].everyone ? everyone : a[key].map(fill);
    return key === 'of' ? { k: a.k, of: kids } : { [key]: kids };
  })(ast);
  return { ast, names, added };
}
// and binds tighter than or
function andOr(items, ops) {
  const ors = [[items[0]]];
  ops.forEach((op, j) => { if (op === 'and') ors[ors.length - 1].push(items[j + 1]); else ors.push([items[j + 1]]); });
  const terms = ors.map(a => (a.length > 1 ? { and: a } : a[0]));
  return terms.length > 1 ? { or: terms } : terms[0];
}
const isNum = t => t !== undefined && (/^\d+$/.test(t) || NUM[t.toLowerCase()] !== undefined);

// ---- simplify (constants, single children, thresholds) and print as rule text the parser reads back ----
export function simplify(a) {
  if (a.v !== undefined || a.c !== undefined) return a;
  if (a.and || a.or) {
    const isAnd = !!a.and, kids = [];
    for (const c of (a.and || a.or).map(simplify)) {
      if (c.c !== undefined) { if (c.c !== isAnd) return { c: !isAnd }; continue; }
      if (isAnd ? c.and : c.or) kids.push(...(isAnd ? c.and : c.or)); else kids.push(c);
    }
    if (!kids.length) return { c: isAnd };
    // "Ann or Ann" = Ann; absorption: "Ann or (Ann and Bob)" = Ann, "Ann and (Ann or Bob)" = Ann
    const have = new Set(kids.map(c => JSON.stringify(c))), seen = new Set(), inner = isAnd ? 'or' : 'and';
    const out = kids.filter(c => { const k = JSON.stringify(c); if (seen.has(k)) return false; seen.add(k); return !c[inner]?.some(x => have.has(JSON.stringify(x))); });
    return out.length === 1 ? out[0] : isAnd ? { and: out } : { or: out };
  }
  let k = a.k; const kids = [];
  for (const c of a.of.map(simplify)) { if (c.c === true) k--; else if (c.c !== false) kids.push(c); }
  if (k <= 0) return { c: true };
  if (k > kids.length) return { c: false };
  if (k === 1) return simplify({ or: kids });
  if (k === kids.length) return simplify({ and: kids });
  return { k, of: kids };
}
// Print as rule text the parser reads back. Every and inside an or (and or inside an and) gets brackets, so a mixed rule
// shows exactly how it was built. "anyone"/"everyone"/"any k of N" only when `names` are all the people (whole).
export function printRule(a, names, whole = true, top = true) {
  const everyone = kids => whole && kids.length === names.length && kids.length > 1 && kids.every((c, j) => c.v === j);
  const kid = c => printRule(c, names, whole, false), wrap = t => (top ? t : `(${t})`);
  if (a.c !== undefined) return a.c ? 'always' : 'never';
  if (a.v !== undefined) return names[a.v];
  if (a.or) return everyone(a.or) ? 'anyone' : wrap(a.or.map(kid).join(' or '));
  if (a.and) {
    if (everyone(a.and)) return 'everyone';
    const parts = a.and.map(kid);
    return top && parts.length === 2 ? `both ${parts[0]} and ${parts[1]}` : wrap(parts.join(' and '));
  }
  if (everyone(a.of)) return `any ${a.k} of ${names.length}`;
  return `any ${a.k} of (${a.of.map(kid).join(', ')})`;
}
// " leaves" after a rule that names one person or everyone at once ("Falls if anyone leaves", "Falls if Ann leaves")
export const leaves = p => (/^(anyone|everyone)$/.test(p.rule) || p.fingers.includes(p.rule) ? ' leaves' : '');
// "Cat doesn't change when it falls." for people the rule leaves out; '' when there are none
export const idleNote = p => (p.idle?.length ? `${p.idle.join(', ')} ${p.idle.length > 1 ? "don't" : "doesn't"} change when it falls.` : '');

// one structural map over the AST; leaf(v) replaces each {v}
const mapAst = (a, leaf) => a.v !== undefined ? leaf(a.v) : a.c !== undefined ? a
  : a.and ? { and: a.and.map(c => mapAst(c, leaf)) } : a.or ? { or: a.or.map(c => mapAst(c, leaf)) } : { k: a.k, of: a.of.map(c => mapAst(c, leaf)) };
const relabel = (a, map) => mapAst(a, v => ({ v: map.get(v) }));
const fix = (a, j, val) => mapAst(a, v => (v === j ? { c: val } : { v }));
// fingers the rule names, in index order
function usedFingers(a) { const u = new Set(); (function walk(x) { if (x.v !== undefined) u.add(x.v); (x.and || x.or || x.of || []).forEach(walk); })(a); return [...u].sort((p, q) => p - q); }

// Core of plan(): rule AST over `names` -> verified recipe over the fingers that matter, uncapped.
function build(ast, names) {
  ast = simplify(ast);
  if (ast.c !== undefined) return { refuse: 'constant', msg: ast.c ? 'That rule is always true, so the mug would never hang.' : 'That rule can never come true, so no winding is needed: just hang the mug on a hook.' };
  const idx = usedFingers(ast);
  if (idx.length > MAX_PEOPLE) return { refuse: 'people', msg: `That rule uses ${idx.length} people; the most is ${MAX_PEOPLE} (7 already needs 52 wraps).` };
  const map = new Map(idx.map((v, j) => [v, j]));
  let fingers = idx.map(j => names[j]), local = relabel(ast, map);
  // drop people whose leaving never matters ("Ann or (Ann and Bob)": Bob)
  const sup = support(truthTable(local, fingers.length), fingers.length);
  const idle = fingers.filter((_, j) => !sup.includes(j));
  if (idle.length) { // their leaving never matters, so "never leaves" is the same rule
    local = relabel(simplify(mapAst(local, v => (sup.includes(v) ? { v } : { c: false }))), new Map(sup.map((v, j) => [v, j])));
    fingers = sup.map(j => fingers[j]);
  }
  const n = fingers.length, t0 = performance.now(), r = solve(local, n), ms = performance.now() - t0;
  if (r.error) return { refuse: 'unverified', msg: 'No winding passed the check for this rule.' };
  return { ast: local, fingers, idle: [...idle, ...names.filter((_, j) => !idx.includes(j))], word: r.word, strategy: r.strategy, checked: r.checked, wrong: r.wrong, ms };
}

// Nearest smaller rules for a refused one: one step = one person drops out, or one "any k" asks for one more. Breadth
// first; the first depth with any rule under the cap wins; best = keeps the most people, then the longest recipe.
function suggest(ast, fingers) {
  const seen = new Set(), out = [];
  let layer = [{ ast, fingers }];
  for (let depth = 1; depth <= 3 && !out.length; depth++) {
    const next = [];
    for (const { ast: a, fingers: f } of layer) {
      const nb = [];
      f.forEach((_, j) => { const g = f.filter((__, q) => q !== j), m = new Map(g.map((_, q) => [q < j ? q : q + 1, q])); nb.push({ ast: relabel(simplify(fix(a, j, false)), m), fingers: g, kind: 'drop' }); });
      (function bump(node, path) {
        if (node.k !== undefined && node.k < node.of.length) nb.push({ ast: replaceAt(a, path, { k: node.k + 1, of: node.of }), fingers: f, kind: 'raise' });
        (node.and || node.or || node.of || []).forEach((c, q) => bump(c, [...path, q]));
      })(a, []);
      for (const s of nb) {
        const key = s.fingers.join(',') + '|' + JSON.stringify(s.ast);
        if (seen.has(key)) continue; seen.add(key);
        const b = build(s.ast, s.fingers);
        if (b.refuse === 'constant') continue;
        if (b.word && b.word.length <= MAX_WRAPS) out.push({ names: b.fingers, rule: printRule(b.ast, b.fingers), wraps: b.word.length, kind: s.kind, ast: b.ast, word: b.word });
        else if (b.word) next.push(s);
      }
    }
    layer = next.slice(0, 60);
  }
  out.sort((x, y) => y.names.length - x.names.length || y.wraps - x.wraps);
  const pick = [], kinds = new Set();
  for (const s of out) if (!kinds.has(s.kind) && !pick.some(p => p.rule === s.rule && p.names.join() === s.names.join())) { pick.push(s); kinds.add(s.kind); }
  return pick.slice(0, 2);
}
function replaceAt(a, path, node) {
  if (!path.length) return node;
  const [q, ...rest] = path, key = a.and ? 'and' : a.or ? 'or' : 'of';
  const kids = a[key].slice(); kids[q] = replaceAt(kids[q], rest, node);
  return { ...a, [key]: kids };
}

// The one entry point. Returns {ok: true, fingers, word, wraps, rule, ...} or {ok: false, msg, suggestions}.
export function plan(namesText, ruleIn, { suggest: offer = true } = {}) {
  try {
    const names0 = parseNames(namesText);
    const { ast, names, added } = parseRule(ruleIn, names0);
    const b = build(ast, names);
    const base = { names, added };
    if (b.refuse) return { ok: false, ...base, kind: b.refuse, msg: b.msg, suggestions: b.refuse === 'people' && offer ? suggestPeople(ast, names) : [] };
    const rule = printRule(b.ast, b.fingers, !b.idle.length);
    if (b.word.length > MAX_WRAPS) {
      return { ok: false, ...base, kind: 'long', wraps: b.word.length, rule, fingers: b.fingers,
        msg: `"${rule}" needs ${b.word.length} loops. That is too long to wind by hand (the limit here is ${MAX_WRAPS}).`, suggestions: offer ? suggest(b.ast, b.fingers) : [] };
    }
    return { ok: true, ...base, rule, ast: b.ast, fingers: b.fingers, idle: b.idle, word: b.word, wraps: b.word.length, checked: b.checked, wrong: b.wrong, strategy: b.strategy, ms: b.ms,
      loops: b.fingers.map((_, j) => ({ cw: b.word.filter(x => x === j + 1).length, ccw: b.word.filter(x => x === -(j + 1)).length })) };
  } catch (e) {
    if (e instanceof RuleError) return { ok: false, kind: 'parse', msg: e.message, suggestions: [] };
    throw e;
  }
}
// too many people: keep the first MAX_PEOPLE the rule uses
function suggestPeople(ast, names) {
  let a = simplify(ast); const used = usedFingers(a);
  for (const j of used.slice(MAX_PEOPLE)) a = fix(a, j, false);
  const keep = used.slice(0, MAX_PEOPLE), b = build(relabel(simplify(a), new Map(keep.map((v, q) => [v, q]))), keep.map(j => names[j]));
  if (!b.word) return [];
  if (b.word.length <= MAX_WRAPS) return [{ names: b.fingers, rule: printRule(b.ast, b.fingers), wraps: b.word.length, kind: 'drop', ast: b.ast, word: b.word }];
  return suggest(b.ast, b.fingers);
}
