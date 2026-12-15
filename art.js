// One drawing for everything (step art, rehearsal, simulator, hero, share clip, card, social card): a front view of the
// fingers (or nails) in a row, the string coming up from the mug, looping over each finger and running back down
// below the row between loops, the mug hanging under them.
// Convention, the same everywhere: you face the fingers. Clockwise (↻) = up the LEFT side, over the top, down the RIGHT.
export const COLORS = ['#d9480f', '#1c7ed6', '#2b8a3e', '#ae3ec9', '#e67700', '#0c8599'];
export const INK = '#17212b', DONE = '#aab4be';
export const CW = '↻', CCW = '↺';
// how to hold the fingers (or set the nails) before winding: the page, the first step and the card say the same
export const holdText = nails => (nails ? 'The nails stand in one level row, a hand apart, with room below for the mug.'
  : 'Friends each point one finger at the winder, level and side by side in a row, a hand apart, and keep still.');

export function layout(W, H, n, word) {
  const pad = Math.max(18, W * 0.06), gap = n > 1 ? (W - 2 * pad) / n : W - 2 * pad;
  const xs = [...Array(n)].map((_, i) => pad + gap * (i + 0.5));
  const R = Math.max(8, Math.min(W * 0.042, gap * 0.19)), rowY = H * 0.36;
  const most = Math.max(1, ...xs.map((_, i) => word.filter(x => Math.abs(x) === i + 1).length));
  const r0 = R + 5, rMax = Math.max(r0 + 2, Math.min(gap * 0.46, H * 0.3));
  const dr = Math.min(5, (rMax - r0) / Math.max(1, most - 1));
  const laneY = rowY + Math.min(H * 0.2, R + 30), mug = { x: W / 2, y: H * 0.8, s: Math.min(W * 0.11, H * 0.12) };
  // radius of each letter's loop: loops stack outward in winding order
  const count = new Array(n).fill(0), radius = word.map(x => r0 + dr * count[Math.abs(x) - 1]++);
  const top = Math.max(R, ...radius);
  return { W, H, xs, R, rowY, laneY, mug, radius, gap, top };
}

// polyline for the string through the letters `idx` (indices into word); returns {pts, wraps: [{from, to}] per idx}
export function stringPath(L, word, idx, dy = 0) {
  const ring = [L.mug.x, L.mug.y - L.mug.s * 1.15 + dy], pts = [ring], wraps = [];
  idx.forEach((i, s) => {
    const x = word[i], f = Math.abs(x) - 1, cx = L.xs[f], r = L.radius[i], cw = x > 0, lane = L.laneY + (s % 5) * 2.2;
    const x0 = cx + (cw ? -r : r), x1 = cx + (cw ? r : -r), prev = pts[pts.length - 1];
    pts.push([prev[0], lane], [x0, lane]);
    const from = pts.length;
    pts.push([x0, L.rowY]);
    for (let k = 1; k < 16; k++) { const a = cw ? Math.PI + (k / 16) * Math.PI : -(k / 16) * Math.PI; pts.push([cx + r * Math.cos(a), L.rowY + r * Math.sin(a)]); }
    pts.push([x1, L.rowY], [x1, lane]);
    wraps.push({ from: from - 1, to: pts.length - 1 });
  });
  const last = pts[pts.length - 1];
  pts.push([ring[0] + 0.01, last[1]], ring);
  return { pts, wraps };
}

const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
function stroke(g, pts, from, to, t = 1) {
  // draw pts[from..to], only the first fraction t of its length
  let total = 0; for (let k = from; k < to; k++) total += len(pts[k], pts[k + 1]);
  let left = total * t;
  g.beginPath(); g.moveTo(...pts[from]);
  for (let k = from; k < to && left > 0; k++) {
    const d = len(pts[k], pts[k + 1]);
    if (d <= left) g.lineTo(...pts[k + 1]); else { const u = left / d; g.lineTo(pts[k][0] + (pts[k + 1][0] - pts[k][0]) * u, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * u); }
    left -= d;
  }
  g.stroke();
}
function arrowAt(g, pts, k, col, size) {
  const [a, b] = [pts[k], pts[k + 1]], ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  g.fillStyle = col; g.beginPath(); g.moveTo(b[0] + size * Math.cos(ang), b[1] + size * Math.sin(ang));
  g.lineTo(b[0] + size * Math.cos(ang + 2.5), b[1] + size * Math.sin(ang + 2.5)); g.lineTo(b[0] + size * Math.cos(ang - 2.5), b[1] + size * Math.sin(ang - 2.5)); g.fill();
}

function drawMug(g, L, dy, tilt = 0) {
  const { x, y, s } = L.mug;
  g.save(); g.translate(x, y + dy); g.rotate(tilt);
  g.strokeStyle = INK; g.lineWidth = Math.max(1.5, s * 0.06);
  g.beginPath(); g.arc(0, -s * 1.15, s * 0.16, 0, 2 * Math.PI); g.stroke(); // the ring both string ends tie to
  g.beginPath(); g.moveTo(0, -s * 1.0); g.lineTo(0, -s * 0.62); g.stroke();
  g.fillStyle = '#f3d9b1'; g.beginPath(); g.roundRect(-s * 0.7, -s * 0.62, s * 1.4, s * 1.25, s * 0.18); g.fill(); g.stroke();
  g.beginPath(); g.arc(s * 0.7, 0, s * 0.36, -Math.PI / 2, Math.PI / 2); g.stroke(); // handle
  g.beginPath(); g.moveTo(-s * 0.7, -s * 0.62); g.lineTo(-s * 0.36, -s * 1.0); g.lineTo(s * 0.36, -s * 1.0); g.lineTo(s * 0.7, -s * 0.62); g.stroke();
  g.restore();
}

// shorten a name to `room` px so long names never run into each other; cached, since it runs every frame
const labels = new Map();
function fitLabel(g, name, room) {
  const key = `${g.font}|${name}|${Math.round(room)}`;
  if (!labels.has(key)) {
    let label = name;
    if (g.measureText(label).width > room) { const cs = Array.from(name); while (cs.length > 1 && g.measureText(cs.join('') + '…').width > room) cs.pop(); label = cs.join('') + '…'; }
    if (labels.size > 500) labels.clear();
    labels.set(key, label);
  }
  return labels.get(key);
}
function drawFinger(g, L, i, name, opts) {
  const x = L.xs[i], y = L.rowY - (opts.lift || 0), R = L.R, a = opts.alpha ?? 1;
  g.save(); g.globalAlpha = a;
  if (opts.nails) {
    g.fillStyle = '#868e96'; g.beginPath(); g.arc(x, y, R * 0.75, 0, 2 * Math.PI); g.fill();
    g.fillStyle = '#495057'; g.beginPath(); g.arc(x, y, R * 0.35, 0, 2 * Math.PI); g.fill();
  } else {
    g.fillStyle = '#f1c7a5'; g.strokeStyle = '#b07d5b'; g.lineWidth = 1.5;
    g.beginPath(); g.arc(x, y, R, 0, 2 * Math.PI); g.fill(); g.stroke();
    g.fillStyle = '#fbe9e7'; g.beginPath(); g.ellipse(x, y - R * 0.15, R * 0.5, R * 0.6, 0, 0, 2 * Math.PI); g.fill(); g.stroke();
  }
  if (opts.ring) { g.strokeStyle = opts.ring; g.lineWidth = 3; g.beginPath(); g.arc(x, y, R + 4, 0, 2 * Math.PI); g.stroke(); }
  const fs = Math.max(11, Math.min(L.W * 0.045, L.gap * 0.26));
  g.font = `650 ${fs}px system-ui, -apple-system, "Segoe UI", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'bottom';
  g.fillStyle = opts.color || INK;
  const label = fitLabel(g, name, Math.max(fs * 1.6, L.gap - 6));
  const ly = L.rowY - L.top - 6 - (opts.lift || 0);
  g.fillText(label, x, ly);
  if (opts.strike) { const w = g.measureText(label).width, ty = ly - fs * 0.4; g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(x - w / 2, ty); g.lineTo(x + w / 2, ty); g.stroke(); }
  g.restore();
}

// Draw a scene. s = {fingers, word, nails, upto, active, t, out (0..1 per finger), alpha (per letter),
// drop (px the mug has fallen), tilt, highlight (finger index), bg}
export function draw(g, W, H, s) {
  const n = s.fingers.length, word = s.word, L = layout(W, H, n, word);
  g.save();
  g.fillStyle = s.bg || '#fff'; g.fillRect(0, 0, W, H);
  const upto = s.upto ?? word.length, alpha = s.alpha || [], drop = s.drop || 0, lw = Math.max(2, Math.min(6, W / 160));
  const shown = [...Array(upto)].map((_, i) => i).filter(i => (alpha[i] ?? 1) > 0);
  const active = s.active ?? -1;
  // fingers first, string over them
  s.fingers.forEach((nm, i) => {
    const out = s.out?.[i] || 0;
    drawFinger(g, L, i, nm, { nails: s.nails, lift: out * L.R * 1.5, alpha: 1 - out * 0.75, strike: out > 0.5, color: COLORS[i % COLORS.length],
      ring: s.highlight === i ? COLORS[i % COLORS.length] : null });
  });
  const P = stringPath(L, word, shown, drop);
  g.lineCap = 'round'; g.lineJoin = 'round';
  const fall = drop > 0 ? Math.min(1, drop / (H * 0.3)) : 0;
  // connecting runs and loops; the active loop drawn last, partly, in its finger's colour with an arrow
  g.globalAlpha = 1 - fall;
  g.strokeStyle = DONE; g.lineWidth = lw * 0.8;
  const activePos = shown.indexOf(active);
  const endAt = activePos >= 0 ? P.wraps[activePos].from : P.pts.length - 1;
  stroke(g, P.pts, 0, activePos >= 0 ? endAt : P.pts.length - 1);
  shown.forEach((i, k) => {
    if (i === active) return;
    const w = P.wraps[k], f = Math.abs(word[i]) - 1;
    g.globalAlpha = (alpha[i] ?? 1) * (1 - fall);
    g.strokeStyle = s.colorAll ? COLORS[f % COLORS.length] : DONE; g.lineWidth = lw;
    stroke(g, P.pts, w.from, w.to);
  });
  if (activePos >= 0) {
    const w = P.wraps[activePos], f = Math.abs(word[active]) - 1, col = COLORS[f % COLORS.length], t = s.t ?? 1;
    g.globalAlpha = 1; g.strokeStyle = col; g.lineWidth = lw * 1.6;
    const lead = activePos > 0 ? P.wraps[activePos - 1].to : 0;
    stroke(g, P.pts, lead, w.to, t); // the run along the bottom into this loop, then the loop
    if (t > 0.6) arrowAt(g, P.pts, w.from + 8, col, lw * 4);
    if (t >= 1) arrowAt(g, P.pts, w.to - 1, col, lw * 3.5);
  }
  g.globalAlpha = 1;
  drawMug(g, L, drop, s.tilt || 0);
  g.restore();
  return L;
}

// Scripted demo for the hero and the share clip: take people out one by one; the mug hangs on until the rule comes true.
// Returns [{who, falls}] for a largest set that keeps it hanging, then the one that drops it.
export function demoOrder(fingers, word, fallsFn) {
  const n = fingers.length;
  let best = 0;
  for (let m = 0; m < 1 << n; m++) if (!fallsFn(word, m) && popcount(m) > popcount(best)) best = m;
  const order = []; let m = 0;
  for (let i = 0; i < n; i++) if ((best >> i) & 1) { m |= 1 << i; order.push({ who: i, mask: m, falls: false }); }
  for (let i = 0; i < n; i++) if (!((m >> i) & 1) && fallsFn(word, m | (1 << i))) { order.push({ who: i, mask: m | (1 << i), falls: true }); break; }
  return order;
}
const popcount = m => { let c = 0; while (m) { c += m & 1; m >>= 1; } return c; };

// HiDPI canvas sized to its CSS box
export function fit(canvas, cssW, cssH) {
  const d = Math.min(2, globalThis.devicePixelRatio || 1);
  canvas.width = Math.round(cssW * d); canvas.height = Math.round(cssH * d);
  canvas.style.height = cssH + 'px';
  const g = canvas.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0);
  return g;
}
