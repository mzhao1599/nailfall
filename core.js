// nailfall core: a string-winding word that drops the mug exactly when a rule about who leaves is true.
// A word is a list of letters: +i = one clockwise loop around finger i (1-based), -i = counterclockwise.
// The mug falls when the fingers in `removed` are pulled out iff the word, with those letters deleted, reduces to
// nothing in the free group (adjacent x, -x cancel). Ported from the kill-test (proof/kill/nailfall/code/core.mjs).
// No length cap here: rules.js applies it. Every word this file returns has been checked on all 2^n subsets.
import { SEARCHED } from './thresholds.js';

export const inv = w => w.slice().reverse().map(x => -x);
export function reduce(w) {
  const s = [];
  for (const x of w) { if (s.length && s[s.length - 1] === -x) s.pop(); else s.push(x); }
  return s;
}
export const comm = (u, v) => reduce([...u, ...v, ...inv(u), ...inv(v)]);
const cat = (...ws) => reduce(ws.flat());
export const drop = (w, mask) => w.filter(x => !((mask >> (Math.abs(x) - 1)) & 1));
export const falls = (w, mask) => reduce(drop(w, mask)).length === 0;

// ---- rules as ASTs: {v: i} (true iff finger i removed) | {and: [...]} | {or: [...]} | {k, of: [...]} | {c: bool}
export function evalAst(a, m) {
  if (a.c !== undefined) return a.c;
  if (a.v !== undefined) return ((m >> a.v) & 1) === 1;
  if (a.and) return a.and.every(c => evalAst(c, m));
  if (a.or) return a.or.some(c => evalAst(c, m));
  if (a.k !== undefined) return a.of.filter(c => evalAst(c, m)).length >= a.k;
  throw new Error('bad rule');
}
export function truthTable(ast, n) { const t = new Uint8Array(1 << n); for (let m = 0; m < 1 << n; m++) t[m] = evalAst(ast, m) ? 1 : 0; return t; }
// fingers whose leaving can change the outcome
export function support(t, n) {
  const sup = [];
  for (let b = 0; b < n; b++) for (let m = 0; m < 1 << n; m++) if (!((m >> b) & 1) && t[m] !== t[m | (1 << b)]) { sup.push(b); break; }
  return sup;
}

// Exhaustive check: number of subsets where the word disagrees with the truth table (0 = correct).
export function verify(w, t, n) {
  let bad = 0;
  for (let m = 0; m < 1 << n; m++) if (falls(w, m) !== (t[m] === 1)) bad++;
  return bad;
}

function minimalSets(pred, n) {
  const res = [];
  for (let m = 0; m < 1 << n; m++) if (pred(m)) {
    let minimal = true;
    for (let b = 0; b < n; b++) if ((m >> b) & 1 && pred(m & ~(1 << b))) { minimal = false; break; }
    if (minimal) res.push(m);
  }
  return res;
}
const dnfTerms = (t, n) => minimalSets(m => t[m] === 1, n);
const cnfClauses = (t, n) => { const full = (1 << n) - 1; return minimalSets(c => t[full & ~c] === 0, n); };
const bits = (m, n) => { const r = []; for (let i = 0; i < n; i++) if ((m >> i) & 1) r.push(i); return r; };

// balanced commutator tree: trivial iff some part is trivial (when sound; verify() decides)
function orTree(ws) {
  const items = ws.map(w => w.slice());
  while (items.length > 1) {
    items.sort((a, b) => a.length - b.length);
    const a = items.shift(), b = items.shift();
    items.push(comm(a, b));
  }
  return items[0];
}
const brunnian = idx => orTree(idx.map(i => [i + 1]));

// threshold library: "s:k" -> word over 1..s that falls iff at least k of s are removed
const LIB = {};
for (let s = 2; s <= 6; s++) {
  const P = [...Array(s)].map((_, i) => i + 1);
  LIB[`${s}:1`] = brunnian(P.map(i => i - 1));
  LIB[`${s}:${s - 1}`] = reduce([...P, ...inv(P.slice().reverse())]);
  LIB[`${s}:${s}`] = P;
}
for (const [key, w] of Object.entries(SEARCHED)) if (!LIB[key] || LIB[key].length > w.length) LIB[key] = w;
export const THRESHOLDS = LIB;

// if t is "at least k of its support", the library word relabelled onto those fingers
function thresholdWord(t, n) {
  const sup = support(t, n);
  if (sup.length < 2) return [];
  for (let k = 1; k <= sup.length; k++) {
    let ok = true;
    for (let m = 0; m < 1 << n && ok; m++) { let c = 0; for (const b of sup) c += (m >> b) & 1; if ((c >= k) !== (t[m] === 1)) ok = false; }
    if (ok) { const w = LIB[`${sup.length}:${k}`]; return w ? [w.map(x => Math.sign(x) * (sup[Math.abs(x) - 1] + 1))] : []; }
  }
  return [];
}

// Strategy: Shannon-style pivot DP over subfunctions, f = f0 OR (v AND f1) or f = f1 AND (v OR f0), with CNF, single
// term/clause and library words as leaves. Each subfunction keeps its shortest verified candidate.
function pivotWord(tt, n) {
  const memo = new Map(), N = 1 << n;
  function rec(t) {
    const key = t.join('');
    if (memo.has(key)) return memo.get(key);
    let allT = true, allF = true;
    for (let m = 0; m < N; m++) { if (t[m]) allF = false; else allT = false; }
    let best;
    if (allT) best = { c: 'T' }; else if (allF) best = { c: 'F' };
    else {
      const cands = [], terms = dnfTerms(t, n), clauses = cnfClauses(t, n);
      if (terms.length === 1) cands.push(bits(terms[0], n).map(i => i + 1));
      if (clauses.length === 1) cands.push(brunnian(bits(clauses[0], n)));
      cands.push(cat(...clauses.map(c => brunnian(bits(c, n)))));
      cands.push(...thresholdWord(t, n));
      for (const v of support(t, n)) {
        const f0 = new Uint8Array(N), f1 = new Uint8Array(N);
        for (let m = 0; m < N; m++) { f0[m] = t[m & ~(1 << v)]; f1[m] = t[m | (1 << v)]; }
        const r0 = rec(f0), r1 = rec(f1);
        const vAndF1 = r1.c === 'T' ? [v + 1] : r1.c === 'F' ? null : cat([v + 1], r1.w);
        if (vAndF1) cands.push(r0.c === 'F' ? vAndF1 : comm(r0.w, vAndF1));
        const vOrF0 = r0.c === 'F' ? [v + 1] : comm([v + 1], r0.w);
        cands.push(r1.c === 'T' ? vOrF0 : cat(r1.w, vOrF0));
      }
      cands.sort((a, b) => a.length - b.length);
      best = { w: cands.find(w => verify(w, t, n) === 0) || cands[0] };
    }
    memo.set(key, best);
    return best;
  }
  return rec(tt).w;
}
// direct compile: or -> commutator tree, and -> product. Unsound when a name repeats; verify() throws those out.
function astWord(a) {
  if (a.v !== undefined) return [a.v + 1];
  if (a.and) return cat(...a.and.map(astWord));
  if (a.or) return orTree(a.or.map(astWord));
  throw new Error('no direct form');
}

// Shortest verified word for a monotone rule over n fingers. Returns {word, strategy, checked, wrong: 0} or
// {error} when the rule is constant or no candidate passes the exhaustive check (never an unverified word).
export function solve(ast, n) {
  const t = truthTable(ast, n);
  if (t[0] === 1) return { error: 'always' };
  if (t[(1 << n) - 1] === 0) return { error: 'never' };
  for (let m = 0; m < 1 << n; m++) for (let b = 0; b < n; b++) if (t[m] && !t[m | (1 << b)]) return { error: 'not-monotone' };
  const cands = [];
  const add = (name, f) => { try { const w = f(); if (w && w.length) cands.push({ name, w }); } catch { /* no such form */ } };
  add('cnf', () => cat(...cnfClauses(t, n).map(c => brunnian(bits(c, n)))));
  add('dnf', () => orTree(dnfTerms(t, n).map(m => bits(m, n).map(i => i + 1))));
  add('direct', () => astWord(ast));
  add('pivot', () => pivotWord(t, n));
  for (const w of thresholdWord(t, n)) add('table', () => w);
  const ok = cands.map(c => ({ ...c, wrong: verify(c.w, t, n) })).filter(c => c.wrong === 0).sort((a, b) => a.w.length - b.w.length);
  if (!ok.length) return { error: 'unverified' };
  return { word: ok[0].w, strategy: ok[0].name, checked: 1 << n, wrong: 0, rejected: cands.length - ok.length };
}

// For the simulator: with `mask` removed, which letters are left and in what order they cancel.
// Returns {kept: [index], pairs: [[i, j]] in cancel order, left: [index]} (indices into w); falls iff left is empty.
export function cancelTrace(w, mask) {
  const kept = [], pairs = [], st = [];
  w.forEach((x, i) => {
    if ((mask >> (Math.abs(x) - 1)) & 1) return;
    kept.push(i);
    if (st.length && w[st[st.length - 1]] === -x) pairs.push([st.pop(), i]); else st.push(i);
  });
  return { kept, pairs, left: st };
}
