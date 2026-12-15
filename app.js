// Page wiring. Every recipe comes from rules.plan (parse -> solve -> exhaustive check -> cap), including chips,
// suggestions and shared links. The simulator asks core.falls, the same check the recipe passed.
import { plan as makePlan, parseNames, DEFAULT_NAMES } from './rules.js';
import { falls, cancelTrace, evalAst } from './core.js';
import { draw, fit, COLORS, CW, CCW } from './art.js';
import { readHash, hashFor, demo, makeClip, deliver } from './share.js';
import { fillCard, esc } from './card.js';
import { SITE_URL } from './config.js';

const $ = id => document.getElementById(id);
const st = { plan: null, nails: false, step: 0, t: 1, removed: 0, simAlpha: null, simDrop: 0, simTilt: 0, simOut: [] };
const thing = () => (st.nails ? 'nail' : 'finger');

// ---------------- og card (?og): 1200 x 630 for a headless screenshot ----------------
const OG = new URLSearchParams(location.search).has('og');
if (OG) {
  document.body.classList.add('og');
  const c = document.createElement('canvas'); c.id = 'og'; c.style.cssText = 'width:1200px;height:630px;border-radius:0';
  document.body.append(c);
  const g = fit(c, 1200, 630), p = makePlan('Ann, Bob, Cat', 'Ann, or both Bob and Cat'), D = demo(p);
  g.fillStyle = '#fff'; g.fillRect(0, 0, 1200, 630);
  g.save(); g.translate(560, 20); draw(g, 620, 590, { ...D.at(1.7).scene }); g.restore(); // 1.7 s: the first person starts to pull out
  g.fillStyle = '#17212b'; g.font = '800 92px system-ui, -apple-system, sans-serif'; g.fillText('nail', 50, 190);
  g.fillStyle = '#c2410c'; g.fillText('fall', 50 + g.measureText('nail').width, 190);
  g.fillStyle = '#17212b'; g.font = '600 38px system-ui, sans-serif';
  ['Wind a string around friends\'', 'fingers. The mug falls exactly', 'when your rule comes true.'].forEach((l, k) => g.fillText(l, 50, 280 + k * 50));
  g.fillStyle = '#5a6773'; g.font = '500 28px system-ui, sans-serif';
  g.fillText('"Ann, or both Bob and Cat"', 50, 470); g.fillText(SITE_URL, 50, 560);
}

// ---------------- rule input ----------------
const namesIn = $('names'), ruleIn = $('ruleIn');
function chips() {
  let names; try { names = parseNames(namesIn.value); } catch { names = []; }
  const n = Math.max(2, Math.min(6, names.length || 3)), a = names[0] || 'Ann', b = names[1] || 'Bob', c = names[2] || 'Cat';
  const list = [['anyone leaves', 'falls if anyone leaves'], ['everyone leaves', 'falls only if everyone leaves']];
  for (let k = 2; k < n - 1 || (n === 3 && k === 2); k++) if (makePlan(namesIn.value, `any ${k} of ${n}`, { suggest: false }).ok) { list.push([`any ${k} of ${n}`, `falls if any ${k} of ${n} leave`]); break; }
  if (n >= 4) list.push([`any ${n - 1} of ${n}`, `falls if any ${n - 1} of ${n} leave`]);
  list.push([`${a}, or both ${b} and ${c}`, `${a} leaves, or both ${b} and ${c} leave`]);
  if (names.length < 4) list.push(['2 of 4 (adds people)', 'falls if any 2 of 4 leave']);
  $('chips').replaceChildren(...list.filter(([, text]) => makePlan(namesIn.value, text, { suggest: false }).ok).map(([label, text]) => Object.assign(document.createElement('button'), { textContent: label, onclick: () => { ruleIn.value = text; update(); } })));
}
function setMode(nails) {
  st.nails = nails;
  document.querySelectorAll('[data-mode]').forEach(x => x.setAttribute('aria-pressed', String((x.dataset.mode === 'nails') === nails)));
  document.querySelectorAll('.thing').forEach(x => { x.textContent = thing(); });
  $('hold').textContent = nails ? 'Nails: in one level row, a hand apart, with room below for the mug.'
    : 'Friends: each point one finger at you, level and side by side in a row, a hand apart. Keep still while you wind.';
}
document.querySelectorAll('[data-mode]').forEach(bn => bn.onclick = () => { setMode(bn.dataset.mode === 'nails'); update(true); });
let timer;
namesIn.oninput = ruleIn.oninput = () => { clearTimeout(timer); timer = setTimeout(() => update(false, true), 250); };
ruleIn.onblur = () => { clearTimeout(timer); update(true); }; // now add names the rule introduced

// typing = true while the user is mid-word: names the rule introduces are not written into the names box yet
function update(keepStep = false, typing = false) {
  try { show(keepStep, typing); } catch (e) { // never leave the last recipe on screen under a new rule
    console.error('nailfall:', e);
    show(keepStep, typing, { ok: false, msg: "Something went wrong reading that rule. Try writing it another way.", suggestions: [] });
  }
}
function show(keepStep, typing, failed) {
  if (!failed) chips();
  const p = failed || makePlan(namesIn.value, ruleIn.value), v = $('verdict');
  history.replaceState(null, '', hashFor(namesIn.value, ruleIn.value, st.nails));
  if (p.added?.length && !typing) namesIn.value = p.names.join(', ');
  document.body.classList.toggle('refused', !p.ok);
  if (!p.ok) {
    st.plan = null; // nothing stale to print, rehearse or replay
    v.className = 'refuse';
    v.innerHTML = `<b>No recipe.</b> ${esc(p.msg)}` + (p.suggestions.length ? '<div class="sugg">Nearest that fits:</div>' : '');
    for (const s of p.suggestions) {
      const bn = document.createElement('button'); bn.className = 'small'; bn.style.margin = '4px 6px 0 0';
      bn.textContent = `${s.rule} (${s.names.join(', ')}): ${s.wraps} loops`;
      bn.onclick = () => { namesIn.value = s.names.join(', '); ruleIn.value = `falls if ${s.rule}`; update(); };
      v.append(bn);
    }
    stopPlay(); cancelAnimationFrame(heroAnim);
    return;
  }
  const same = st.plan && st.plan.word.join() === p.word.join() && st.plan.fingers.join() === p.fingers.join();
  st.plan = p;
  $('status').textContent = ''; // a good recipe clears an old error note
  v.className = '';
  const verb = /^(anyone|everyone)$/.test(p.rule) || p.fingers.includes(p.rule) ? ' leaves' : '';
  v.innerHTML = `Falls if <b>${esc(p.rule)}</b>${verb}.<br><b class="big">${p.wraps} loops</b> around ${p.fingers.length} ${thing()}s. ` +
    `Checked on all ${p.checked} ${st.nails ? 'sets of nails that could come out' : 'ways people can leave'}: <b>0 wrong</b>.` +
    (p.added.length ? `<br><span class="muted">Added ${esc(p.added.join(', '))}.</span>` : '') +
    (p.idle.length ? `<br><span class="muted">${esc(p.idle.join(', '))} ${p.idle.length > 1 ? "don't" : "doesn't"} change when it falls, so ${p.idle.length > 1 ? 'they are' : 'is'} left out.</span>` : '');
  if (!same || !keepStep) { st.step = 0; st.t = 1; resetSim(); }
  $('stepSlider').max = p.wraps;
  $('word').textContent = 'As letters: ' + p.word.map(x => p.fingers[Math.abs(x) - 1] + (x > 0 ? CW : CCW)).join(' ');
  simButtons(); renderSteps(); renderSim(); startHero();
}

// ---------------- step player ----------------
let stepG, simG, heroG;
function sizeCanvases() {
  const w = $('stepCanvas').clientWidth || 340;
  stepG = fit($('stepCanvas'), w, Math.round(Math.min(360, w * 0.72)));
  simG = fit($('simCanvas'), $('simCanvas').clientWidth || 340, Math.round(Math.min(320, ($('simCanvas').clientWidth || 340) * 0.66)));
  heroG = fit($('heroCanvas'), $('heroCanvas').clientWidth || 340, Math.round(Math.min(300, ($('heroCanvas').clientWidth || 340) * 0.62)));
}
const cssW = c => c.width / Math.min(2, devicePixelRatio || 1), cssH = c => c.height / Math.min(2, devicePixelRatio || 1);
function stepWords(p, k) { // text for "after k steps", 0 = before the first
  const thingS = thing();
  if (k === 0) return `<b>Start:</b> ${st.nails ? 'the nails stand in a level row' : 'friends point one finger each at you, level, side by side in a row'}. Tie one end of the string to the mug's handle and hold the mug below the ${thingS}s. Tap Next for loop 1.`;
  const x = p.word[k - 1], nm = esc(p.fingers[Math.abs(x) - 1]), cw = x > 0;
  const how = cw ? `up the <b>left</b> side of ${nm}'s ${thingS}, over the top, down the <b>right</b>` : `up the <b>right</b> side of ${nm}'s ${thingS}, over the top, down the <b>left</b>`;
  const end = k === p.wraps ? ` <b>Last loop.</b> Bring the string down and tie it to the handle too. Let go of the mug gently.` : '';
  return `<b>${k} of ${p.wraps}: ${nm} ${cw ? CW + ' clockwise' : CCW + ' counterclockwise'}.</b> From below, ${how}.${end}`;
}
function countsAt(p, k) { return p.fingers.map((_, j) => ({ cw: p.word.slice(0, k).filter(x => x === j + 1).length, ccw: p.word.slice(0, k).filter(x => x === -(j + 1)).length })); }
function renderSteps() {
  const p = st.plan; if (!p) return;
  const k = st.step, c = $('stepCanvas');
  draw(stepG, cssW(c), cssH(c), { fingers: p.fingers, word: p.word, nails: st.nails, upto: k, active: k - 1, t: st.t, highlight: k ? Math.abs(p.word[k - 1]) - 1 : -1 });
  const key = [p.word, p.fingers, st.nails, k].join('|');
  if (renderSteps.shown === key) return; // mid-animation frame: canvas only
  renderSteps.shown = key;
  $('stepText').innerHTML = stepWords(p, k);
  $('stepSlider').value = k;
  $('back').disabled = k === 0; $('next').disabled = k === p.wraps;
  $('counts').replaceChildren(...countsAt(p, k).map((n, j) => {
    const d = document.createElement('div'); d.style.borderColor = COLORS[j % COLORS.length];
    d.innerHTML = `<b style="color:${COLORS[j % COLORS.length]}">${esc(p.fingers[j])}</b><span style="font-size:1.05rem;font-weight:700">${n.cw + n.ccw}</span><br><span class="muted">${n.cw}${CW} ${n.ccw}${CCW}</span>`;
    return d;
  }));
}
let anim = 0;
function goStep(k, animate = true) {
  const p = st.plan; if (!p) return;
  st.step = Math.max(0, Math.min(p.wraps, k));
  cancelAnimationFrame(anim);
  if (!animate || st.step === 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) { st.t = 1; renderSteps(); return; }
  const t0 = performance.now();
  const tick = () => { st.t = Math.min(1, (performance.now() - t0) / 650); renderSteps(); if (st.t < 1) anim = requestAnimationFrame(tick); };
  tick();
}
$('next').onclick = () => { stopPlay(); goStep(st.step + 1); };
$('back').onclick = () => { stopPlay(); goStep(st.step - 1, false); };
$('stepSlider').oninput = e => { stopPlay(); goStep(+e.target.value, false); };
let playTimer = 0;
function stopPlay() { clearInterval(playTimer); playTimer = 0; $('play').textContent = 'Play all'; }
$('play').onclick = () => {
  if (playTimer) return stopPlay();
  if (st.step >= st.plan.wraps) goStep(0, false);
  $('play').textContent = 'Pause';
  playTimer = setInterval(() => { if (st.step >= st.plan.wraps) return stopPlay(); goStep(st.step + 1); }, 1100);
};

// ---------------- rehearsal: full screen, one step at a time, checks every 5 loops ----------------
const rh = { k: 0, check: false, speak: false };
let rhG;
function rhRender() {
  const p = st.plan, c = $('rhCanvas');
  rhG = fit(c, c.clientWidth, Math.max(160, c.parentElement.clientHeight - 330));
  draw(rhG, cssW(c), cssH(c), { fingers: p.fingers, word: p.word, nails: st.nails, upto: rh.k, active: rh.k - 1, t: 1, highlight: rh.k ? Math.abs(p.word[rh.k - 1]) - 1 : -1 });
  $('rhStep').textContent = rh.k ? `Loop ${rh.k} of ${p.wraps}` : 'Ready';
  $('rhText').innerHTML = stepWords(p, rh.k);
  const chk = $('rhCheck');
  chk.classList.toggle('on', rh.check);
  if (rh.check) chk.innerHTML = `<b>Check before going on.</b> Count the loops on each ${thing()}: ` + countsAt(p, rh.k).map((n, j) => `${esc(p.fingers[j])} ${n.cw + n.ccw} (${n.cw}${CW} ${n.ccw}${CCW})`).join(', ') + '. If a count is off, go Back and redo from the last check.';
  $('rhBack').disabled = rh.k === 0;
  $('rhNext').textContent = rh.k === p.wraps ? 'Done' : 'Next ▶ (or tap anywhere)';
  if (rh.speak && globalThis.speechSynthesis) { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance($('rhText').textContent)); }
}
function rhMove(d) {
  const p = st.plan;
  if (d > 0 && rh.k === p.wraps) return rhClose();
  if (d > 0 && !rh.check && rh.k > 0 && rh.k % 5 === 0 && rh.k < p.wraps) { rh.check = true; return rhRender(); }
  rh.check = false; rh.k = Math.max(0, Math.min(p.wraps, rh.k + d)); rhRender();
}
function rhClose() { $('rehearse').classList.remove('on'); globalThis.speechSynthesis?.cancel(); goStep(rh.k, false); }
$('rehearseBtn').onclick = () => { if (!st.plan) return; stopPlay(); rh.k = st.step >= st.plan.wraps ? 0 : st.step; rh.check = false; $('rehearse').classList.add('on'); rhRender(); };
$('rehearse').onclick = e => { if (!e.target.closest('button')) rhMove(1); };
$('rhNext').onclick = () => rhMove(1);
$('rhBack').onclick = () => rhMove(-1);
$('rhExit').onclick = rhClose;
$('rhSpeak').onclick = () => { rh.speak = !rh.speak; $('rhSpeak').setAttribute('aria-pressed', String(rh.speak)); rhRender(); };
addEventListener('keydown', e => {
  if (!$('rehearse').classList.contains('on')) return;
  if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'Enter') { e.preventDefault(); rhMove(1); }
  else if (e.key === 'ArrowLeft') rhMove(-1); else if (e.key === 'Escape') rhClose();
});

// ---------------- simulator ----------------
let simAnim = 0, simMsgTimer = 0;
function resetSim() { cancelAnimationFrame(simAnim); clearTimeout(simMsgTimer); st.removed = 0; st.simAlpha = null; st.simDrop = 0; st.simTilt = 0; st.simOut = []; $('simMsg').textContent = ''; $('simMsg').className = ''; }
function simButtons() {
  const p = st.plan;
  $('simBtns').replaceChildren(...p.fingers.map((nm, j) => {
    const bn = document.createElement('button'); bn.textContent = nm; bn.style.color = COLORS[j % COLORS.length];
    bn.setAttribute('aria-pressed', String(!!((st.removed >> j) & 1)));
    bn.onclick = () => toggle(j);
    return bn;
  }), Object.assign(document.createElement('button'), { textContent: 'Put everyone back', onclick: () => { resetSim(); simButtons(); renderSim(); } }));
}
function renderSim() {
  const p = st.plan, c = $('simCanvas'); if (!p) return;
  draw(simG, cssW(c), cssH(c), { fingers: p.fingers, word: p.word, nails: st.nails, colorAll: true, out: st.simOut, alpha: st.simAlpha || undefined, drop: st.simDrop, tilt: st.simTilt });
}
function toggle(j) {
  const p = st.plan, before = st.removed;
  cancelAnimationFrame(simAnim);
  st.removed ^= 1 << j; simButtons();
  const m = st.removed, f = falls(p.word, m), rule = evalAst(p.ast, m);
  const tr = cancelTrace(p.word, m), outT = p.fingers.map((_, q) => ((m >> q) & 1 ? 1 : 0)), outF = p.fingers.map((_, q) => ((before >> q) & 1 ? 1 : 0));
  const who = p.fingers.filter((_, q) => (m >> q) & 1);
  const msg = $('simMsg'); msg.textContent = ''; msg.className = '';
  clearTimeout(simMsgTimer); // the verdict comes on a timer, not the animation (rAF stops in a background tab)
  simMsgTimer = setTimeout(() => {
    msg.className = f ? 'falls' : 'hangs';
    msg.textContent = (who.length ? `${who.join(', ')} out: ` : 'Everyone in: ') + (f ? 'the string slides off and the mug falls.' : `it still hangs (${tr.left.length} loops can't come undone).`) +
      ` The rule says ${rule ? 'fall' : 'hang'} ${rule === f ? '✓' : '✗'}`;
  }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1200);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches, t0 = performance.now(), d = 0.7 / Math.max(1, tr.pairs.length);
  const tick = () => {
    const u = reduce ? 9 : (performance.now() - t0) / 1000, e = Math.min(1, u / 0.35);
    st.simOut = outT.map((v, q) => outF[q] + (v - outF[q]) * e);
    const a = p.word.map((x, i) => ((m >> (Math.abs(x) - 1)) & 1 ? 1 - e : 1));
    tr.pairs.forEach(([i, k], q) => { const fa = Math.max(0, Math.min(1, 1 - (u - 0.45 - q * d) / d)); a[i] = Math.min(a[i], fa); a[k] = Math.min(a[k], fa); });
    st.simAlpha = a;
    const tf = u - 1.2; st.simDrop = f && tf > 0 ? Math.min(cssH($('simCanvas')), 900 * tf * tf) : 0; st.simTilt = f && tf > 0 ? Math.min(0.5, tf) : 0;
    renderSim();
    if (u < 2.4) simAnim = requestAnimationFrame(tick);
  };
  tick();
}

// ---------------- hero: the drop demo, looping ----------------
let heroAnim = 0, heroStart = 0, heroSeen = true;
new IntersectionObserver(([e]) => { heroSeen = e.isIntersecting; if (heroSeen && st.plan && !document.body.classList.contains('refused')) startHero(); else cancelAnimationFrame(heroAnim); }).observe($('heroCanvas'));
function startHero() {
  cancelAnimationFrame(heroAnim);
  const p = st.plan, D = demo(p), c = $('heroCanvas');
  heroStart = performance.now();
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tick = () => {
    const t = reduce ? D.total - 0.95 : ((performance.now() - heroStart) / 1000) % (D.total + 1);
    const { scene, caption } = D.at(Math.min(t, D.total));
    draw(heroG, cssW(c), cssH(c), { ...scene, nails: st.nails });
    if ($('heroCap').textContent !== caption) $('heroCap').textContent = caption;
    if (!reduce && heroSeen) heroAnim = requestAnimationFrame(tick);
  };
  tick();
}

// ---------------- share ----------------
const link = () => `https://${SITE_URL}/${hashFor(namesIn.value, ruleIn.value, st.nails)}`;
const say = t => { $('shareMsg').textContent = t; };
$('copyLink').onclick = async () => {
  const url = link();
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ url, title: 'nailfall', text: st.plan ? `The mug falls if ${st.plan.rule}` : '' }); return say('Shared.'); }
    await navigator.clipboard.writeText(url); say('Link copied: ' + url);
  } catch (e) { if (e.name !== 'AbortError') say('Copy this link: ' + url); }
};
$('clipBtn').onclick = async () => {
  if (!st.plan) return;
  const bn = $('clipBtn'); bn.disabled = true;
  try {
    const f = await makeClip(st.plan, st.nails, k => { bn.textContent = `Recording ${Math.round(k * 100)}%`; });
    if (!f) say("This browser can't record the clip. Try Chrome, Edge or Safari.");
    else { const how = await deliver(f); say(how === 'downloaded' ? `Saved ${f.name}.` : how === 'shared' ? 'Shared.' : ''); }
  } finally { bn.disabled = false; bn.textContent = 'Save drop clip'; }
};
const cardReady = () => { if (st.plan) fillCard($('printCard'), st.plan, st.nails, link()); };
addEventListener('beforeprint', cardReady);
$('printBtn').onclick = async () => {
  if (!st.plan) return;
  cardReady();
  // pictures are data URLs; wait for them to load (not decode(), which can stall under display:none), at most 2 s
  const loaded = [...$('printCard').querySelectorAll('img')].map(i => (i.complete ? null : new Promise(r => { i.onload = i.onerror = r; }))).filter(Boolean);
  await Promise.race([Promise.all(loaded), new Promise(r => setTimeout(r, 2000))]);
  print();
};

// ---------------- start ----------------
if (!OG) start();
function start() {
const h = readHash();
if (h.rule) { namesIn.value = h.names || ''; ruleIn.value = h.rule; }
setMode(h.nails);
addEventListener('hashchange', () => { const q = readHash(); if (q.rule && (q.rule !== ruleIn.value || (q.names || '') !== namesIn.value || q.nails !== st.nails)) { namesIn.value = q.names || ''; ruleIn.value = q.rule; setMode(q.nails); update(); } });
let lastW = 0;
new ResizeObserver(() => { const w = $('stepCanvas').clientWidth; if (w && w !== lastW) { lastW = w; sizeCanvases(); if (st.plan) { renderSteps(); renderSim(); startHero(); } } }).observe(document.body);
sizeCanvases();
update();
if (!st.plan && !h.rule) { namesIn.value = DEFAULT_NAMES.slice(0, 3).join(', '); ruleIn.value = 'falls if anyone leaves'; update(); }
}
