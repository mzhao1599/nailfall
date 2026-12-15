// Plain-words rules -> verified recipe. One pipeline for everything (typed rule, chips, share links, simulator):
// names text + rule text -> AST -> truth table -> core.solve (exhaustive check) -> wrap cap -> recipe or refusal.
import { solve, truthTable, support, falls } from './core.js';

export const MAX_WRAPS = 40;   // longer recipes are refused with the nearest smaller rule
export const MAX_PEOPLE = 6;   // 7 people "anyone leaves" already needs 52 wraps
export const DEFAULT_NAMES = ['Ann', 'Bob', 'Cat', 'Dan', 'Eve', 'Fay'];

const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const KEYWORDS = new Set(['and', 'or', 'any', 'of', 'both', 'either', 'anyone', 'anybody', 'someone', 'somebody', 'everyone',
  'everybody', 'all', 'us', 'them', 'not', 'nor', 'neither', 'unless', 'except', 'without', 'but', ...Object.keys(NUM)]);
const FILLER = new Set(['falls', 'fall', 'falling', 'drops', 'drop', 'dropping', 'the', 'mug', 'picture', 'frame', 'cup', 'it',
  'if', 'when', 'whenever', 'once', 'only', 'leaves', 'leave', 'leaving', 'left', 'goes', 'go', 'gone', 'lets', 'let', 'pulls',
  'pull', 'pulled', 'out', 'removes', 'remove', 'removed', 'takes', 'take', 'away', 'finger', 'fingers', 'their', 'his', 'her',
  'does', 'do', 'is', 'are', 'people', 'friends', 'at', 'least', 'more', 'then', 'will', 'should', 'with', 'nail', 'nails']);
const NEGATIVE = new Set(['not', 'nor', 'neither', 'unless', 'except', 'without', 'but', 'stays', 'stay', 'staying', 'keeps', 'holds']);

export class RuleError extends Error {}
const fail = msg => { throw new RuleError(msg); };

// "Ann, Bob Cat" -> ['Ann', 'Bob', 'Cat']. Names are letters/digits, up to 12 characters, not a rule word.
export function parseNames(text) {
  const names = [], seen = new Set();
  for (const raw of String(text || '').split(/[\s,;]+/).filter(Boolean)) {
    const nm = raw.replace(/[^\p{L}\p{N}'’-]/gu, '').slice(0, 12);
    if (!nm) continue;
    const low = nm.toLowerCase();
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
  const toks = String(text || '').replace(/[()]/g, ' $& ').replace(/,/g, ' , ').split(/\s+/).filter(Boolean)
    .map(t => t.replace(/^[^\p{L}\p{N}(),]+|[^\p{L}\p{N}(),]+$/gu, '')).filter(Boolean);
  // drop filler, "or more" after a number, and "either"/"both" (they only group; and binds tighter than or anyway)
  const T = [];
  for (let i = 0; i < toks.length; i++) {
    const low = toks[i].toLowerCase();
    if (NEGATIVE.has(low)) fail(`"${toks[i]}": a rule can only say whose leaving drops the mug, not whose staying does.`);
    if (low === 'or' && toks[i + 1]?.toLowerCase() === 'more' && T.length && isNum(T[T.length - 1])) { i++; continue; }
    if (FILLER.has(low) || low === 'either' || low === 'both') continue;
    T.push(toks[i]);
  }
  if (!T.length) fail('Type a rule, like "anyone leaves" or "Ann, or both Bob and Cat".');
  let i = 0;
  const peek = () => T[i]?.toLowerCase();
  const nameIdx = tok => {
    let j = names.findIndex(n => n.toLowerCase() === tok.toLowerCase());
    if (j < 0) {
      if (!/^\p{Lu}/u.test(tok)) fail(`I don't know "${tok}". Names: ${names.join(', ') || 'none yet'}. Rule words: and, or, any 2 of, anyone, everyone.`);
      names.push(tok); added.push(tok); j = names.length - 1;
    }
    return { v: j };
  };
  const all = () => { if (!names.length) fail('Add some names first.'); return names.map((_, j) => ({ v: j })); };
  const firstN = N => {
    if (N > MAX_PEOPLE) fail(`At most ${MAX_PEOPLE} people.`);
    for (const d of DEFAULT_NAMES) { if (names.length >= N) break; if (!names.some(n => n.toLowerCase() === d.toLowerCase())) { names.push(d); added.push(d); } }
    return names.slice(0, N).map((_, j) => ({ v: j }));
  };

  // a run of factors joined by ',', 'and', 'or' (or nothing); a comma takes the next explicit joiner, and binds tighter
  function expr(stop) {
    const items = [factor()], ops = [];
    while (i < T.length && !stop.has(peek())) {
      let op = ',';
      if (peek() === ',') { i++; if (peek() === 'and' || peek() === 'or') op = T[i++].toLowerCase(); }
      else if (peek() === 'and' || peek() === 'or') op = T[i++].toLowerCase();
      if (i >= T.length || stop.has(peek())) fail('The rule ends too early: something is missing after the last "and"/"or".');
      ops.push(op); items.push(factor());
    }
    for (let j = ops.length - 1, next = 'or'; j >= 0; j--) { if (ops[j] === ',') ops[j] = next; else next = ops[j]; }
    const ors = [[items[0]]];
    ops.forEach((op, j) => { if (op === 'and') ors[ors.length - 1].push(items[j + 1]); else ors.push([items[j + 1]]); });
    const terms = ors.map(a => (a.length > 1 ? { and: a } : a[0]));
    return terms.length > 1 ? { or: terms } : terms[0];
  }
  function count() { const t = T[i++].toLowerCase(); return /^\d+$/.test(t) ? +t : NUM[t]; }
  function list() {
    const p = peek();
    if (p === '(') {
      i++; const items = [];
      while (peek() !== ')') { if (i >= T.length) fail('A "(" is never closed.'); if (peek() === ',') { i++; continue; } items.push(expr(new Set([',', ')']))); }
      i++;
      // "any 2 of (Ann and Bob and Cat)" means the list Ann, Bob, Cat
      if (items.length === 1 && (items[0].and || items[0].or) && (items[0].and || items[0].or).every(c => c.v !== undefined)) return items[0].and || items[0].or;
      return items;
    }
    if (p === 'us' || p === 'them' || p === 'everyone' || p === 'everybody' || p === 'all') { i++; if (isNum(T[i])) return firstN(count()); return all(); }
    if (isNum(T[i])) return firstN(count());
    const items = [];
    while (i < T.length && !['or', ')'].includes(peek())) { if (peek() === ',' || peek() === 'and') { i++; continue; } if (isNum(T[i]) || KEYWORDS.has(peek()) || peek() === '(') break; items.push(nameIdx(T[i++])); }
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
    if (p === '(') { i++; const e = expr(new Set([')'])); if (peek() !== ')') fail('A "(" is never closed.'); i++; return e; }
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
  const ast = expr(new Set());
  if (i < T.length) fail(`I couldn't read the rule from "${T[i]}" on.`);
  return { ast, names, added };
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
    return kids.length === 1 ? kids[0] : isAnd ? { and: kids } : { or: kids };
  }
  let k = a.k; const kids = [];
  for (const c of a.of.map(simplify)) { if (c.c === true) k--; else if (c.c !== false) kids.push(c); }
  if (k <= 0) return { c: true };
  if (k > kids.length) return { c: false };
  if (k === 1) return simplify({ or: kids });
  if (k === kids.length) return simplify({ and: kids });
  return { k, of: kids };
}
export function printRule(a, names, top = true) {
  const everyone = kids => kids.length === names.length && kids.length > 1 && kids.every((c, j) => c.v === j);
  if (a.c !== undefined) return a.c ? 'always' : 'never';
  if (a.v !== undefined) return names[a.v];
  const wrap = s => (top ? s : `(${s})`);
  if (a.or) return everyone(a.or) ? 'anyone' : wrap(a.or.map(c => printRule(c, names, false)).join(' or '));
  if (a.and) {
    if (everyone(a.and)) return 'everyone';
    const parts = a.and.map(c => printRule(c, names, false));
    return parts.length === 2 ? `both ${parts[0]} and ${parts[1]}` : wrap(parts.join(' and '));
  }
  if (everyone(a.of)) return `any ${a.k} of ${names.length}`;
  return `any ${a.k} of (${a.of.map(c => printRule(c, names, false)).join(', ')})`;
}
export const ruleText = (a, names) => printRule(a, names);

// relabel the AST onto the fingers that matter (in names order)
function relabel(a, map) {
  if (a.v !== undefined) return { v: map.get(a.v) };
  if (a.c !== undefined) return a;
  if (a.and) return { and: a.and.map(c => relabel(c, map)) };
  if (a.or) return { or: a.or.map(c => relabel(c, map)) };
  return { k: a.k, of: a.of.map(c => relabel(c, map)) };
}
const fix = (a, j, val) => {
  if (a.v !== undefined) return a.v === j ? { c: val } : a;
  if (a.c !== undefined) return a;
  if (a.and) return { and: a.and.map(c => fix(c, j, val)) };
  if (a.or) return { or: a.or.map(c => fix(c, j, val)) };
  return { k: a.k, of: a.of.map(c => fix(c, j, val)) };
};

// Core of plan(): rule AST over `names` -> verified recipe over the fingers that matter, uncapped.
function build(ast, names) {
  const n0 = names.length;
  if (n0 > 16) return { refuse: 'people', msg: `At most ${MAX_PEOPLE} people.` };
  ast = simplify(ast);
  if (ast.c !== undefined) return { refuse: 'constant', msg: ast.c ? 'That rule is always true, so the mug would never hang.' : 'That rule can never come true, so no winding is needed: just hang the mug on a hook.' };
  const used = new Set(); (function walk(a) { if (a.v !== undefined) used.add(a.v); (a.and || a.or || a.of || []).forEach(walk); })(ast);
  if (used.size > MAX_PEOPLE) return { refuse: 'people', msg: `That rule uses ${used.size} people; the most is ${MAX_PEOPLE} (7 already needs 52 wraps).` };
  const idx = [...used].sort((a, b) => a - b), map = new Map(idx.map((v, j) => [v, j]));
  let fingers = idx.map(j => names[j]), local = relabel(ast, map);
  // drop people whose leaving never matters ("Ann or (Ann and Bob)": Bob)
  const sup = support(truthTable(local, fingers.length), fingers.length);
  const idle = fingers.filter((_, j) => !sup.includes(j));
  if (idle.length) { const m2 = new Map(sup.map((v, j) => [v, j])); for (const j of fingers.map((_, j) => j).filter(j => !sup.includes(j)).reverse()) local = simplify(fix(local, j, false)); local = relabel(local, m2); fingers = sup.map(j => fingers[j]); }
  const n = fingers.length, t0 = performance.now(), r = solve(local, n), ms = performance.now() - t0;
  if (r.error) return { refuse: 'unverified', msg: 'No winding passed the check for this rule.' };
  return { ast: local, fingers, idle: [...idle, ...names.filter((_, j) => !used.has(j))], word: r.word, strategy: r.strategy, checked: r.checked, wrong: r.wrong, ms };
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
      f.forEach((_, j) => { const g = f.filter((__, q) => q !== j), m = new Map(g.map((_, q) => [q < j ? q : q + 1, q])); m.set(j, -1); nb.push({ ast: relabelDrop(simplify(fix(a, j, false)), m), fingers: g, kind: 'drop' }); });
      (function bump(node, path) {
        if (node.k !== undefined && node.k < node.of.length) nb.push({ ast: replaceAt(a, path, { k: node.k + 1, of: node.of }), fingers: f, kind: 'raise' });
        (node.and || node.or || node.of || []).forEach((c, q) => bump(c, [...path, q]));
      })(a, []);
      for (const s of nb) {
        const key = s.fingers.join(',') + '|' + JSON.stringify(s.ast);
        if (seen.has(key)) continue; seen.add(key);
        const b = build(s.ast, s.fingers);
        if (b.refuse === 'constant') continue;
        if (b.word && b.word.length <= MAX_WRAPS) out.push({ names: b.fingers, rule: ruleText(b.ast, b.fingers), wraps: b.word.length, kind: s.kind, ast: b.ast, word: b.word });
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
function relabelDrop(a, m) {
  if (a.c !== undefined) return a;
  if (a.v !== undefined) return { v: m.get(a.v) };
  if (a.and) return { and: a.and.map(c => relabelDrop(c, m)) };
  if (a.or) return { or: a.or.map(c => relabelDrop(c, m)) };
  return { k: a.k, of: a.of.map(c => relabelDrop(c, m)) };
}
function replaceAt(a, path, node) {
  if (!path.length) return node;
  const [q, ...rest] = path, key = a.and ? 'and' : a.or ? 'or' : 'of';
  const kids = a[key].slice(); kids[q] = replaceAt(kids[q], rest, node);
  return { ...a, [key]: kids };
}

// The one entry point. Returns {ok: true, fingers, word, wraps, rule, ...} or {ok: false, msg, suggestions}.
export function plan(namesText, ruleText_) {
  try {
    const names0 = parseNames(namesText);
    const { ast, names, added } = parseRule(ruleText_, names0);
    const b = build(ast, names);
    const base = { names, added };
    if (b.refuse) return { ok: false, ...base, kind: b.refuse, msg: b.msg, suggestions: b.refuse === 'people' ? suggestPeople(ast, names) : [] };
    const rule = ruleText(b.ast, b.fingers);
    if (b.word.length > MAX_WRAPS) {
      return { ok: false, ...base, kind: 'long', wraps: b.word.length, rule, fingers: b.fingers,
        msg: `"${rule}" needs ${b.word.length} wraps. That is too long to wind by hand (the limit here is ${MAX_WRAPS}).`, suggestions: suggest(b.ast, b.fingers) };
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
  let a = simplify(ast); const used = []; (function walk(x) { if (x.v !== undefined && !used.includes(x.v)) used.push(x.v); (x.and || x.or || x.of || []).forEach(walk); })(a);
  used.sort((p, q) => p - q);
  for (const j of used.slice(MAX_PEOPLE)) a = fix(a, j, false);
  const keep = used.slice(0, MAX_PEOPLE), b = build(relabelDrop(simplify(a), new Map(keep.map((v, q) => [v, q]))), keep.map(j => names[j]));
  if (!b.word) return [];
  if (b.word.length <= MAX_WRAPS) return [{ names: b.fingers, rule: ruleText(b.ast, b.fingers), wraps: b.word.length, kind: 'drop', ast: b.ast, word: b.word }];
  return suggest(b.ast, b.fingers);
}

// For the simulator and tests: does the mug fall with these fingers out? (same check as verify)
export const fallsWith = (word, outMask) => falls(word, outMask);
