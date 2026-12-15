// Share: the rule lives in the #fragment (names, rule text, fingers/nails), never the word: a shared link is parsed
// and checked again like typed text. The drop demo (hero animation and the clip) is one timeline: people pull their
// fingers out one by one, loops cancel, the mug hangs on until the rule comes true, then falls.
import { SITE_URL } from './config.js';
import { draw, demoOrder, INK } from './art.js';
import { falls } from './core.js';
import { idleNote, leaves } from './rules.js';

export function readHash(hash = location.hash) {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  return { names: p.get('n'), rule: p.get('r'), nails: p.get('m') === 'nails' };
}
export function hashFor(names, rule, nails) {
  const p = new URLSearchParams({ n: names, r: rule });
  if (nails) p.set('m', 'nails');
  return '#' + p.toString().replace(/\+/g, '%20');
}

const ease = u => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const T_IN = 1.4, T_STEP = 2.0, T_DROP = 1.8;
export function demo(plan) {
  const w = plan.word, steps = [];
  let vis = w.map((_, i) => i);
  for (const o of demoOrder(plan.fingers, w, falls)) {
    const after = vis.filter(i => Math.abs(w[i]) - 1 !== o.who), st = [], pairs = [];
    for (const i of after) { if (st.length && w[st[st.length - 1]] === -w[i]) pairs.push([st.pop(), i]); else st.push(i); }
    steps.push({ ...o, before: new Set(vis), pairs });
    vis = st;
  }
  const total = T_IN + steps.length * T_STEP + T_DROP;
  // scene + caption at time t (seconds)
  function at(t) {
    const out = plan.fingers.map(() => 0), alpha = w.map(() => 1);
    let caption = [`Falls if ${plan.rule}${leaves(plan)}.`, idleNote(plan)].filter(Boolean).join(' '), drop = 0, tilt = 0;
    const j = Math.min(steps.length - 1, Math.floor((t - T_IN) / T_STEP));
    if (t >= T_IN && j >= 0) {
      const s = steps[j], u = t - T_IN - j * T_STEP, name = plan.fingers[s.who];
      for (let q = 0; q < j; q++) out[steps[q].who] = 1;
      w.forEach((_, i) => { if (!s.before.has(i)) alpha[i] = 0; });
      out[s.who] = ease(u / 0.45);
      w.forEach((x, i) => { if (Math.abs(x) - 1 === s.who) alpha[i] = Math.min(alpha[i], 1 - out[s.who]); });
      const d = 0.8 / Math.max(1, s.pairs.length);
      s.pairs.forEach(([a, b], p) => { const f = 1 - ease((u - 0.5 - p * d) / d); alpha[a] = Math.min(alpha[a], f); alpha[b] = Math.min(alpha[b], f); });
      caption = `${name} pulls out…` + (u > 1.35 ? (s.falls ? ' and it falls!' : ' it still hangs.') : '');
      if (s.falls && u > 1.35) {
        const tau = u - 1.35; drop = 900 * tau * tau; tilt = Math.min(0.5, tau * 0.8);
        if (j === steps.length - 1 && t > total - 0.9) caption = 'Falls exactly when the rule says.';
      }
    }
    return { scene: { fingers: plan.fingers, word: w, out, alpha, drop, tilt, colorAll: true }, caption };
  }
  return { steps, total, at };
}

// A vertical clip (720 x 1280) of the demo, with the rule and the address burned in. MediaRecorder: MP4 where the
// browser records it, else WebM. Returns a File, or null when the browser can't record a canvas.
export async function makeClip(plan, nails, onProgress) {
  if (!HTMLCanvasElement.prototype.captureStream || !globalThis.MediaRecorder) return null;
  const W = 720, H = 1280, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), D = demo(plan), total = D.total + 0.4;
  const paint = t => {
    const { scene, caption } = D.at(t);
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    g.save(); g.translate(0, 200); draw(g, W, 860, { ...scene, nails }); g.restore();
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = INK;
    g.font = '700 60px system-ui, -apple-system, "Segoe UI", sans-serif'; g.fillText('nailfall', W / 2, 80);
    g.font = '600 38px system-ui, -apple-system, "Segoe UI", sans-serif';
    wrapText(g, caption, W / 2, 160, W - 60, 46);
    g.font = '700 40px system-ui, -apple-system, "Segoe UI", sans-serif';
    const uw = g.measureText(SITE_URL).width + 60;
    g.fillStyle = '#17212bd0'; g.beginPath(); g.roundRect((W - uw) / 2, H - 150, uw, 78, 39); g.fill();
    g.fillStyle = '#fff'; g.fillText(SITE_URL, W / 2, H - 111);
  };
  const mime = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(m => MediaRecorder.isTypeSupported?.(m));
  paint(0);
  const rec = new MediaRecorder(c.captureStream(30), mime ? { mimeType: mime, videoBitsPerSecond: 4e6 } : undefined), chunks = [];
  rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
  const stopped = new Promise(r => { rec.onstop = r; });
  rec.start(200);
  const t0 = performance.now();
  await new Promise(res => {
    const tick = () => { const t = (performance.now() - t0) / 1000; paint(Math.min(t, total)); onProgress?.(Math.min(1, t / total)); if (t < total) requestAnimationFrame(tick); else res(); };
    requestAnimationFrame(tick);
  });
  rec.stop(); await stopped;
  const type = (rec.mimeType || mime || 'video/webm').split(';')[0];
  return new File(chunks, `nailfall.${type.includes('mp4') ? 'mp4' : 'webm'}`, { type });
}
export function wrapText(g, text, x, y, maxW, lh) {
  const words = text.split(' '), lines = [''];
  for (const wd of words) { const t = lines[lines.length - 1] ? lines[lines.length - 1] + ' ' + wd : wd; if (g.measureText(t).width > maxW && lines[lines.length - 1]) lines.push(wd); else lines[lines.length - 1] = t; }
  lines.forEach((l, k) => g.fillText(l, x, y + k * lh));
}

// Share a file through the share sheet where there is one, else download it.
export async function deliver(file) {
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'nailfall' }); return 'shared'; } catch (e) { if (e.name === 'AbortError') return 'cancelled'; }
  }
  const a = document.createElement('a'), url = URL.createObjectURL(file);
  a.href = url; a.download = file.name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}
