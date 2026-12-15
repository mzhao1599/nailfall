// Printable recipe card: the rule, the check, loop counts per finger, every step as a small picture, the
// convention, and the link. Filled into #printCard just before window.print().
import { draw, CW, CCW } from './art.js';
import { SITE_URL } from './config.js';
import { idleNote } from './rules.js';

export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
function snap(plan, nails, opts, W, H) {
  const c = document.createElement('canvas'); c.width = W * 2; c.height = H * 2;
  const g = c.getContext('2d'); g.scale(2, 2);
  draw(g, W, H, { fingers: plan.fingers, word: plan.word, nails, ...opts });
  return c.toDataURL('image/png');
}
export function fillCard(el, plan, nails, link) {
  const thing = nails ? 'nail' : 'finger';
  const steps = plan.word.map((x, k) => {
    const nm = plan.fingers[Math.abs(x) - 1];
    return `<figure><figcaption>${k + 1}. ${esc(nm)} ${x > 0 ? CW + ' clockwise' : CCW + ' counter'}</figcaption><img alt="" src="${snap(plan, nails, { upto: k + 1, active: k, t: 1 }, 220, 150)}"></figure>`;
  }).join('');
  const rows = plan.fingers.map((nm, j) => `<tr><td>${esc(nm)}</td><td>${plan.loops[j].cw + plan.loops[j].ccw}</td><td>${plan.loops[j].cw} ${CW}</td><td>${plan.loops[j].ccw} ${CCW}</td></tr>`).join('');
  el.innerHTML = `<h1>nailfall: the mug falls if ${esc(plan.rule)}</h1>
<p><b>${plan.wraps} loops</b> around ${plan.fingers.length} ${thing}s (${plan.fingers.map(esc).join(', ')}). Checked on all ${plan.checked} sets of ${nails ? 'nails that could come out' : 'people who could leave'}: 0 wrong.${idleNote(plan) ? ' ' + esc(idleNote(plan)) : ''}</p>
<p><b>Set up:</b> ${nails ? 'the nails stand in one level row, a hand apart, with room below for the mug.' : 'friends each point one finger at the winder, level and side by side in a row, a hand apart, and keep still.'}</p>
<p><b>How to read the pictures:</b> face the ${thing}s. ${CW} clockwise = up the LEFT side, over the top, down the RIGHT side. ${CCW} = the other way.
Tie one end of the string to the mug's handle, wind the steps in order, keeping the string below all the ${thing}s between loops, then tie the other end to the handle too.
Don't test by pulling ${thing}s out halfway: that undoes the winding. Count the loops instead:</p>
<table><tr><th>${nails ? 'Nail' : 'Finger'}</th><th>Loops</th><th>Clockwise</th><th>Counter</th></tr>${rows}</table>
<p><img alt="" style="width:60%;display:block" src="${snap(plan, nails, { colorAll: true }, 440, 260)}"></p>
<div class="steps">${steps}</div>
<p>The maths is checked on every combination; real string can still slip, so wind snugly and rehearse once. Rule link: ${esc(link)} (${esc(SITE_URL)})</p>`;
}
