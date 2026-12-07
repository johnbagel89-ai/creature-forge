// RoUlti shared UI kit, taken from Creature Forge so every forge looks and works the same:
// saved UI state, icons, collapsible boxes, docks on 4 sides + floating panels + workspaces, menu bar, Z shading wheel,
// themes, colour popup, keys sheet, quick bar, choice rows with a custom number box. Needs forge-ui.css. No three.js.
// Page needs: #menubar > #menus + #status, #app > .dock#dockL / #center(.dock#dockT, #view, .dock#dockB) / .dock#dockR, #floats, #dropMark.
const $ = id => document.getElementById(id);
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------------------------------------------------------- colour maths (sRGB hex strings, like Creature Forge)
export const hexToRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export const rgbToHex = a => '#' + a.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
export const mix = (a, b, f) => { const A = hexToRgb(a), B = hexToRgb(b); return rgbToHex(A.map((v, i) => v + (B[i] - v) * f)); };
export function rgbToHsl([r, g, b]) { // -> { h 0-360, s 0-100, l 0-100 }
  r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, s = 0;
  if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = (mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6; }
  return { h: h * 360, s: s * 100, l: l * 100 };
}
export function hslToHex(h, s, l) { s /= 100; l /= 100; const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = n => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)); return rgbToHex([f(0), f(8), f(4)].map(v => v * 255)); }

// ---------------------------------------------------------------- saved UI state (one slot per forge; the test site keeps its own)
let LS = 'roulti', say = () => {}, SHUT = new Set(), CONTEXT = new Set(), onTheme = () => {}, onColour = () => {};
export const UI = {};
export function saveUI() { try { localStorage.setItem(LS + 'UI', JSON.stringify(UI)); } catch (e) {} }

// ---------------------------------------------------------------- ICONS: 16 x 16 solid vector icons, one colour each
export const circ = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
export const ICONS = { // key: [colour, path, cut lines?]; a path starting with ! fills overlaps (nonzero), the rest cut holes (evenodd)
  file: ['#e8c26a', 'M3 1h6v5h5v9H3zM10 1l4 4h-4z'], tools: ['#8fd0ff', 'M3 1l10 8-4 .6 2.6 5-2 1-2.6-5L3 13z'],
  history: ['#b9a5ff', circ(8, 8, 7) + 'M7.2 4h1.6v3.8l3 1.9-.8 1.3-3.8-2.4z'], add: ['#7ee08a', 'M6.5 2h3v4.5H14v3H9.5V14h-3V9.5H2v-3h4.5z'],
  paint: ['#ff8fb0', 'M8 1s5 5.5 5 9a5 5 0 0 1-10 0c0-3.5 5-9 5-9z'], cut: ['#ffb070', 'M1 6h5v4H1zM10 6h5v4h-5zM7 1h2v14H7z'],
  colors: ['#ff9f6b', circ(8, 8, 7) + circ(4.6, 6.2, 1.7) + circ(7.8, 3.9, 1.7) + circ(11.4, 5.6, 1.7) + circ(11.6, 9.6, 1.6) + circ(6.5, 11.2, 2.2)],
  patterns: ['#d7a8ff', 'M1 1h4.7v4.7H1zM10.3 1H15v4.7h-4.7zM5.7 5.7h4.6v4.6H5.7zM1 10.3h4.7V15H1zM10.3 10.3H15V15h-4.7z'],
  parts: ['#8fb8ff', 'M1 2h4v3H1zM7 3h8v1.4H7zM4 7h4v3H4zM10 8h5v1.4h-5zM4 12h4v3H4zM10 13h5v1.4h-5z'],
  cube: ['#6fd0ff', 'M8 1l6.5 3.5v7L8 15l-6.5-3.5v-7zM2.2 5.3l-.4.8 5.8 3.1v5.5h.8V9.2l5.8-3.1-.4-.8L8 8.4z'],
  repeat: ['#9fe0a8', '!M6 1h9v9h-1.6V2.6H6zM3.5 3.5h9v9h-1.6V5.1H3.5zM1 6h9v9H1z'],
  panes: ['#a8e8ff', 'M1 1h6.5v6.5H1zM8.5 1H15v6.5H8.5zM1 8.5h6.5V15H1zM8.5 8.5H15V15H8.5z'],
  bevel: ['#ffa86b', 'M1 15V7a6 6 0 0 1 6-6h8v14zM3 13h10V3H7a4 4 0 0 0-4 4z'],
  pencil: ['#ffcf6b', 'M11 1.5l3.5 3.5L5 14.5H1.5V11z'], scatter: ['#c3f07a', circ(3, 4, 1.6) + circ(9, 3, 1.3) + circ(13, 7, 1.8) + circ(5, 10, 1.4) + circ(10.5, 12.5, 1.6) + circ(2.5, 14, 1)],
  mat: ['#d8e4f0', circ(8, 8, 7), 'M1 6.6Q8 9.6 15 5.2M1.6 10.8Q8 13.6 14.4 9.2M3.4 3.1Q8 5.4 12.8 2.4M6.2 1.2Q2.8 8 6.4 14.8M10.4 1.4Q12.4 8 9.2 14.8'],
  size: ['#8fe3b0', 'M1 1h6L4.8 3.2 8 6.4 6.4 8 3.2 4.8 1 7zM15 15H9l2.2-2.2L8 9.6 9.6 8l3.2 3.2L15 9z'], sym: ['#a7b8ff', 'M7.3 1h1.4v14H7.3zM6 3L1 13h5zM10 3v10h5z'],
  vfx: ['#c9a0ff', '!M2 14.5l7.5-7.5 1.5 1.5L3.5 16zM11.5 0l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6L8 3.5l2.6-.9zM4.5 3l.5 1.5 1.5.5-1.5.5L4.5 7 4 5.5 2.5 5 4 4.5zM14 8.5l.4 1.1 1.1.4-1.1.4-.4 1.1-.4-1.1-1.1-.4 1.1-.4z'],
  // map pieces
  wall: ['#d98b6a', 'M1 2h6v3H1zM8 2h7v3H8zM1 6.5h3v3H1zM5 6.5h6v3H5zM12 6.5h3v3h-3zM1 11h6v3H1zM8 11h7v3H8z'],
  windows: ['#9fd8ff', 'M1 1h14v14H1zM3 3v4h4V3zM9 3v4h4V3zM3 9v4h4V9zM9 9v4h4V9z'],
  tile: ['#b9c8ff', 'M1 1h4v4H1zM6 1h4v4H6zM11 1h4v4h-4zM1 6h4v4H1zM6 6h4v4H6zM11 6h4v4h-4zM1 11h4v4H1zM6 11h4v4H6zM11 11h4v4h-4z'],
  join: ['#ffd27a', '!M1 1h5v14H1zM6 10h9v5H6zM6 6l4 4H6z'], measure: ['#ffe28a', 'M1 5h14v6H1zM3 5v3h1V5zM6 5v2h1V5zM9 5v3h1V5zM12 5v2h1V5z'],
  roof: ['#e88a6a', 'M8 1l7 7h-2v7H3V8H1zM6.5 10v5h3v-5z'], tree: ['#8fb8ff', 'M1 1h6v3H1zM3.5 4h1.2v9.3H8v1.2H3.5zM4.7 6.3H8v1.2H4.7zM8 5h7v3H8zM8 12h7v3H8z'],
  model: ['#c9b48a', '!M1 7h6v6H1zM9 7h6v6H9zM5 1h6v6H5z'], folder: ['#e8c26a', 'M1 3h5l2 2h7v9H1z'],
  world: ['#c9d4df', circ(8, 8, 7) + circ(8, 8, 4.5)], wedge: ['#6fd0ff', 'M1 14L15 4v10z'], corner: ['#6fd0ff', 'M2 14h13L12 2z'],
  cylinder: ['#6fd0ff', 'M3 3.5a5 2 0 0 1 10 0v9a5 2 0 0 1-10 0z'], ball: ['#6fd0ff', circ(8, 8, 6.5)],
  tag: ['#ffb3de', 'M1 1h7l7 7-7 7-7-7z' + circ(4.5, 4.5, 1.5)], attr: ['#b0c4de', 'M1 2h3v3H1zM6 2.8h9v1.4H6zM1 7h3v3H1zM6 7.8h9v1.4H6zM1 12h3v3H1zM6 12.8h9v1.4H6z'],
  shield: ['#9fe0a8', 'M8 1l6 2.5V8c0 3.5-2.6 6-6 7-3.4-1-6-3.5-6-7V3.5z'], turn: ['#93b89c', 'M8 3a5 5 0 1 1-4.8 3.6l1.9.6A3 3 0 1 0 8 5v2L4.5 4 8 1z'],
  move: ['#8aa9c6', 'M8 0l3 3H9v4h4V5l3 3-3 3V9H9v4h2l-3 3-3-3h2V9H3v2L0 8l3-3v2h4V3H5z'], send: ['#7fe0d0', 'M1 7l14-6-6 14-2-6z'],
  keys: ['#c0c8d8', 'M1 3h14v10H1zM3 5v2h2V5zM6 5v2h2V5zM9 5v2h2V5zM12 5v2h1V5zM4 9v2h8V9z'],
  // creature pieces
  creature: ['#f0a868', circ(3, 7, 1.6) + circ(6, 3.6, 1.6) + circ(10, 3.6, 1.6) + circ(13, 7, 1.6) + 'M4 11.5a4 3.5 0 1 0 8 0a4 3.5 0 1 0-8 0z'],
  poses: ['#7fe0d0', 'M4 2l10 6-10 6z'], compare: ['#c0c8d8', 'M1 3h6v10H1zM9 3h6v10H9z'],
  ref: ['#9fd38a', 'M1 2h14v12H1zM3 12h10L9.5 6.5 7 10 5.5 8.5z' + circ(11.5, 5, 1.2)],
  creator: ['#ffd75e', 'M8 1l2 5h5l-4 3.2 1.6 5.3L8 11.3l-4.6 3.2L5 9.2 1 6h5z'], chain: ['#b0c4de', circ(3, 8, 2.4) + circ(8, 8, 2.4) + circ(13, 8, 2.4)],
  wing: ['#a0d8ff', 'M1 14C3 6 9 2 15 2c-1.5 2-2.5 3.5-2.5 5 .8 0 1.6-.2 2-.6-.8 2-2.2 3.2-3.8 3.6.8.2 1.6.1 2.1-.2C10.5 12.5 6.5 14 1 14z'],
  fin: ['#6ec6c0', 'M2 14C4 9 7 4 14 2c-1.5 4-1.5 8 0 12z'], point: ['#ff7a7a', 'M8 1a4.5 4.5 0 0 1 4.5 4.5C12.5 9 8 15 8 15S3.5 9 3.5 5.5A4.5 4.5 0 0 1 8 1z' + circ(8, 5.5, 1.7)],
  shape: ['#ffcf6b', 'M4.5 1l4 7h-8z' + circ(12, 4.5, 3) + 'M1 10h6v5H1zM12 9l3.2 3-3.2 3-3.2-3z'],
  joints: ['#f2e6c8', '!' + circ(3.5, 12.5, 2.5) + circ(12.5, 3.5, 2.5) + 'M3.6 10.4l6.8-6.8 2 2-6.8 6.8z'],
  rings: ['#ffb3de', 'M8 1.5a7 3 0 1 1 0 6 7 3 0 1 1 0-6zM8 3a5 1.5 0 1 0 0 3 5 1.5 0 1 0 0-3zM8 8.5a7 3 0 1 1 0 6 7 3 0 1 1 0-6zM8 10a5 1.5 0 1 0 0 3 5 1.5 0 1 0 0-3z'],
  feather: ['#ffd9a0', 'M14 1C7 2 4 6.5 4 11.5L1.5 15h1.6L5 12.5C10 12.5 14 8 14 1z'], decal: ['#ff9ad5', 'M2 2h12v6.5H8.5V14H2zM10 10h4l-4 4z'],
  mutate: ['#ff8fe0', 'M8 1l1.6 4.4L14 7l-4.4 1.6L8 13l-1.6-4.4L2 7l4.4-1.6z' + circ(13, 13, 1.6)],
  head: ['', circ(8, 8, 6.8) + circ(5.6, 7, 1.3) + circ(10.4, 7, 1.3)], eye: ['', 'M1 8c2-3.5 4.5-5 7-5s5 1.5 7 5c-2 3.5-4.5 5-7 5S3 11.5 1 8z' + circ(8, 8, 2.3)],
  leg: ['', 'M5 1h4.5v9H14v5H5z'], arm: ['', 'M2 1h4v8h4.5V6H14v9H2z'], tail: ['', 'M3 15C3 8 7 3 14 2c-4 3-6 7-6 13z'], neck: ['', 'M5.5 1h5v14h-5z'], block: ['', 'M2 2h12v12H2z'], // no colour: the part's own
};
export function icon(k, col, cls = 'ic') {
  const d = ICONS[k]; if (!d) return '';
  const nz = d[1][0] === '!', st = col ? ' stroke="rgba(255,255,255,.5)" stroke-width="1.2" paint-order="stroke"' : '';
  return `<svg class="${cls}" viewBox="0 0 16 16" aria-hidden="true"><path fill="${esc(col || d[0])}"${st} fill-rule="${nz ? 'nonzero' : 'evenodd'}" d="${nz ? d[1].slice(1) : d[1]}"/>${d[2] ? `<path class="cut" d="${d[2]}" fill="none" stroke-width="1.1" stroke-linecap="round"/>` : ''}</svg>`;
}
export const ICON_FOR = [['COLOR + MATERIAL', 'colors'], ['COLOR', 'colors'], ['MATERIAL', 'mat'], ['GLOBAL MATERIALS', 'mat'], ['SWATCHES', 'patterns'], ['MORE', 'scatter'], ['FILE', 'file'], ['TOOLS', 'tools'], ['HISTORY', 'history'], ['INSERT', 'add'], ['ADD', 'add'], ['PAINT', 'paint'], ['BUILD', 'wall'],
  ['PART PANEL', 'cube'], ['PART CREATOR', 'creator'], ['PARTS', 'parts'], ['LOOP CUT', 'cut'], ['CREATURE', 'creature'], ['POSES', 'poses'], ['COMPARE', 'compare'], ['COLORS', 'colors'], // Creature Forge; before PART: first match wins
  ['PATTERNS', 'patterns'], ['PATTERN EDITOR', 'patterns'], ['REFERENCE', 'ref'], ['BLOCK', 'cube'], ['CHAIN SEGMENTS', 'chain'], ['CHAIN', 'chain'], ['WING SHAPE', 'wing'], ['WING', 'wing'], ['FIN SHAPE', 'fin'], ['FIN', 'fin'],
  ['ATTACH POINT', 'point'], ['SHAPE', 'shape'], ['JOINTS', 'joints'], ['RINGS', 'rings'], ['FEATHER', 'feather'], ['SKIN', 'wing'], ['PANES', 'panes'], ['EDIT AS SHAPES', 'pencil'], ['SCATTER', 'scatter'],
  ['DECALS', 'decal'], ['DRAW A DECAL', 'decal'], ['MUTATE', 'mutate'], ['VFX', 'vfx'],
  ['EXPLORER', 'tree'], ['PROPERTIES', 'cube'], ['DATA', 'file'], ['APPEARANCE', 'paint'], ['TRANSFORM', 'size'], ['PART', 'cube'], ['COLLISION', 'shield'],
  ['ATTRIBUTES', 'attr'], ['TAGS', 'tag'], ['ADVANCED EDIT', 'pencil'], ['WALL', 'wall'], ['TILE', 'tile'], ['WINDOWS', 'windows'], ['CUT', 'cut'], ['JOIN', 'join'],
  ['MEASURE', 'measure'], ['ROOF', 'roof'], ['BEVEL', 'bevel'], ['REPEAT', 'repeat'], ['MIRROR', 'sym'], ['SIZES', 'size'], ['THEME', 'colors'], ['KEYS', 'keys']];
export function iconKey(title) { const t = title.replace(/^\/\/\s*/, '').trim(), m = ICON_FOR.find(([pre]) => t.startsWith(pre) && (t.length === pre.length || ' :+·'.includes(t[pre.length]))); return m ? m[1] : null; }

// ---------------------------------------------------------------- BOXES: click a title to fold it (remembered by title); ADVANCED OPTIONS folds
const boxKey = b => b.dataset.pane || b.querySelector(':scope > .t').textContent;
export function initBox(b) {
  const t = b.querySelector(':scope > .t'), k = boxKey(b), ik = iconKey(t.textContent);
  if (ik && !t.querySelector('.ic')) { t.insertAdjacentHTML('afterbegin', icon(ik)); t.classList.add('hasIc'); }
  t.tabIndex = 0; t.setAttribute('role', 'button');
  b.classList.toggle('closed', k in UI.closed ? UI.closed[k] : SHUT.has(k));
  t.setAttribute('aria-expanded', String(!b.classList.contains('closed')));
  for (const d of b.querySelectorAll('details.adv')) initAdv(d, k);
}
export function setBoxIcon(b, k) { const t = b.querySelector(':scope > .t'); t.querySelector(':scope > .ic')?.remove(); if (ICONS[k]) { t.insertAdjacentHTML('afterbegin', icon(k)); t.classList.add('hasIc'); } }
export function initAdv(d, k) { d.open = !!UI.adv[k]; d.ontoggle = () => { UI.adv[k] = d.open; saveUI(); }; }
export function toggleBox(t) { const b = t.parentElement, shut = !b.classList.contains('closed'); b.classList.toggle('closed', shut); t.setAttribute('aria-expanded', String(!shut)); UI.closed[boxKey(b)] = shut; saveUI(); }
export function adv(host) { // an ADVANCED OPTIONS fold inside a box; returns where its rows go
  const d = document.createElement('details'); d.className = 'adv'; d.innerHTML = '<summary>ADVANCED OPTIONS</summary><div class="advIn"></div>';
  host.appendChild(d); initAdv(d, boxKey(host.closest('.box'))); return d.lastChild;
}
export function section(host, title, open) { const b = document.createElement('div'); b.className = 'box'; b.innerHTML = `<div class="t">// ${esc(title)}</div>`; host.appendChild(b); initBox(b); if (open) b.classList.remove('closed'); return b; }
export function showPane(b) { tabIn(b); const dk = b.closest('.dock'); b.classList.remove('gone', 'hide'); if (dk) $('app').classList.remove('no' + dk.id.slice(4)); if (b.classList.contains('closed')) toggleBox(b.querySelector(':scope > .t')); }
export function flash(el) { // open every folded box around el, scroll to it, make it flash (the quick bar's jump)
  tabIn(el.closest('.box'));
  for (let b = el.closest('.box'); b; b = b.parentElement.closest('.box')) { if (b.dataset.pane) showPane(b); else if (b.classList.contains('closed')) toggleBox(b.querySelector(':scope > .t')); }
  const d = el.closest('details'); if (d) d.open = true;
  el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
}

// ---------------------------------------------------------------- ROWS: a caption + buttons (+ a box for your own number)
export function choiceRow(caption, items, get, set, o = {}) { // items: [[value, label, title?]]; o.custom: number box (o.min, o.step, o.unit)
  const row = document.createElement('div'), r = document.createElement('span'); r.className = 'row'; if (o.title) row.title = o.title;
  if (o.custom) { row.className = 'snapRow'; row.innerHTML = `<div class="lbl">${esc(caption)}</div>`; } // caption on top: buttons + the number box fit one line
  else { row.className = 'row'; row.innerHTML = `<span class="cap">${esc(caption)}</span>`; }
  row.appendChild(r);
  const bs = items.map(([v, l, t]) => { const b = document.createElement('button'); b.textContent = l; if (t) b.title = t; b.onclick = () => { set(v); refresh(); }; b.dataset.v = v; r.appendChild(b); return [v, b]; });
  let box = null;
  if (o.custom) {
    box = Object.assign(document.createElement('input'), { type: 'number', className: 'snapN', min: o.min ?? 0, step: o.step ?? 'any', title: 'Type your own ' + (o.unit || 'value') + ' (Enter)' });
    box.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') box.blur(); };
    box.onchange = () => { const v = parseFloat(box.value); if (Number.isFinite(v) && v >= (o.min ?? 0)) set(v); refresh(); };
    r.appendChild(box);
  }
  function refresh() { const cur = get(); for (const [v, b] of bs) b.classList.toggle('on', v === cur); if (box && document.activeElement !== box) box.value = typeof cur === 'number' ? cur : ''; }
  refresh(); row.refresh = refresh; return row;
}
export const rowItems = row => [...row.querySelectorAll('button')].map(b => ({ l: b.textContent, f: () => b.click(), on: () => b.classList.contains('on') }));

// ---------------------------------------------------------------- LAYOUT: docks on all four sides of the view. Left / right hold columns, top / bottom hold rows.
// Drag a panel title: into a column / row, onto an edge (= a new column / row), or over the view (= floating).
export const panes = () => [...document.querySelectorAll('.box[data-pane]')];
const DOCKS = { L: 'dockL', R: 'dockR', T: 'dockT', B: 'dockB' }, ROWS = d => d === 'T' || d === 'B', INNER = { L: true, R: false, T: true, B: false };
const DOCK_NAMES = { L: 'left', R: 'right', T: 'top', B: 'bottom' };
const cols = d => [...$(DOCKS[d]).children].filter(c => c.classList.contains('side'));
function newCol(d, size) { const c = document.createElement('aside'); c.className = 'side ' + (ROWS(d) ? 'rowd' : 'col'); c.style[ROWS(d) ? 'height' : 'width'] = (size || (ROWS(d) ? 230 : 290)) + 'px'; return c; }
function tidyDocks() { // empty columns / rows go; each keeps one splitter on its view side
  for (const d of 'LRTB') {
    const k = $(DOCKS[d]); k.querySelectorAll(':scope > .dsplit').forEach(x => x.remove());
    for (const c of cols(d)) {
      if (!c.querySelector(':scope > .box[data-pane]')) { c.remove(); continue; }
      const sp = document.createElement('div'); sp.className = 'dsplit'; sp.title = 'Drag: ' + (ROWS(d) ? 'height' : 'width'); k.insertBefore(sp, INNER[d] ? c.nextSibling : c); hookSplit(sp, c, d);
    }
  }
}
function hookSplit(sp, c, d) {
  sp.onpointerdown = e => {
    const R = ROWS(d), p0 = R ? e.clientY : e.clientX, s0 = R ? c.offsetHeight : c.offsetWidth, sg = INNER[d] ? 1 : -1; sp.setPointerCapture(e.pointerId);
    sp.onpointermove = ev => { c.style[R ? 'height' : 'width'] = Math.round(Math.max(R ? 80 : 180, Math.min(R ? innerHeight * 0.7 : 900, s0 + ((R ? ev.clientY : ev.clientX) - p0) * sg))) + 'px'; };
    sp.onpointerup = () => { sp.onpointermove = sp.onpointerup = null; saveLayout(); };
  };
}
export function layoutNow() {
  const a = $('app'), L = { v: 2, docks: {}, float: {}, hid: [] };
  for (const d of 'LRTB') { L.docks[d] = cols(d).map(c => ({ size: parseFloat(c.style[ROWS(d) ? 'height' : 'width']) || 0, panes: [...c.children].filter(x => x.dataset && x.dataset.pane).map(x => x.dataset.pane) })); L['no' + d] = a.classList.contains('no' + d); }
  for (const b of panes()) {
    const k = b.dataset.pane; if (b.classList.contains('gone')) L.hid.push(k);
    if (b.parentElement.id === 'floats') L.float[k] = [parseFloat(b.style.left) || 0, parseFloat(b.style.top) || 0, b.offsetWidth || parseFloat(b.style.width) || 290, parseFloat(b.style.height) || 0];
  }
  return L;
}
let LAYOUT0 = null;
export function applyLayout(L) {
  if (!L.v) L = { docks: { L: [{ size: parseFloat(L.lw) || 286, panes: L.left || [] }], R: [{ size: parseFloat(L.rw) || 316, panes: L.right || [] }] }, float: L.float, hid: L.hid, noL: L.noL, noR: L.noR }; // saved by Creature Forge's one-column version
  const a = $('app'), by = new Map(panes().map(b => [b.dataset.pane, b])), hold = document.createDocumentFragment();
  for (const b of by.values()) { const hid = b.classList.contains('hide'); b.classList.remove('gone', 'dragging'); b.style.cssText = ''; hold.appendChild(b); b.classList.toggle('hide', hid); }
  for (const d of 'LRTB') {
    for (const c of cols(d)) c.remove();
    for (const col of (L.docks || {})[d] || []) { const c = newCol(d, col.size); for (const k of col.panes) { const b = by.get(k); if (b && b.parentNode === hold) c.appendChild(b); } if (c.children.length) $(DOCKS[d]).appendChild(c); }
  }
  for (const [k, [x, y, w, h]] of Object.entries(L.float || {})) { const b = by.get(k); if (!b || b.parentNode !== hold) continue; $('floats').appendChild(b); placeFloat(b, x, y, w, h); }
  if (hold.children.length) { let c = cols('L')[0] || cols('R')[0]; if (!c) { c = newCol('L'); $('dockL').appendChild(c); } c.append(...hold.children); } // panels newer than the saved layout
  for (const k of L.hid || []) if (by.has(k)) by.get(k).classList.add('gone');
  for (const d of 'LRTB') a.classList.toggle('no' + d, !!L['no' + d]);
  tidyDocks();
}
function placeFloat(b, x, y, w, h) {
  b.style.width = Math.max(200, w || 290) + 'px'; if (h) b.style.height = h + 'px';
  b.style.left = Math.max(0, Math.min(innerWidth - 80, x)) + 'px'; b.style.top = Math.max(30, Math.min(innerHeight - 30, y)) + 'px';
}
export function saveLayout() { UI.layout = layoutNow(); saveUI(); }
export let pdrag = null; // a panel title held / dragged (read it live: K.pdrag)
let paneMoved = 0;
function dropSpot(x, y, b) { // { c, before }: into a column / row; { d, at }: a new column / row; null: float
  const a = $('app'), E = 26, inR = r => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  for (const d of 'LRTB') {
    if (a.classList.contains('no' + d)) continue; const R = ROWS(d);
    for (const c of cols(d)) {
      const r = c.getBoundingClientRect(); if (!inR(r)) continue;
      const lo = R ? y - r.top : x - r.left, hi = R ? r.bottom - y : r.right - x;
      if (lo < E || hi < E) { const after = hi < lo; return { d, at: after ? c.nextSibling : c, mark: R ? [r.left, (after ? r.bottom : r.top) - 3, r.width, 6] : [(after ? r.right : r.left) - 3, r.top, 6, r.height] }; }
      let before = null, m = null;
      for (const q of [...c.children].filter(q => q !== b && q.dataset && q.dataset.pane && q.offsetParent)) {
        const qr = q.getBoundingClientRect();
        if (R ? x < qr.left + qr.width / 2 : y < qr.top + qr.height / 2) { before = q; m = (R ? qr.left : qr.top) - 5; break; } m = (R ? qr.right : qr.bottom) + 3;
      }
      if (m == null) m = (R ? r.left : r.top) + 6;
      return { c, before, mark: R ? [m, r.top + 6, 3, r.height - 12] : [r.left + 8, m, r.width - 16, 3] };
    }
  }
  const v = $('view').getBoundingClientRect(); if (!inR(v)) return null;
  const Z = 48, z = x - v.left < Z ? 'L' : v.right - x < Z ? 'R' : y - v.top < Z ? 'T' : v.bottom - y < Z ? 'B' : '';
  if (!z) return null; // the middle of the view: float
  return { d: z, at: INNER[z] ? null : $(DOCKS[z]).firstChild, mark: z === 'L' ? [v.left, v.top, 6, v.height] : z === 'R' ? [v.right - 6, v.top, 6, v.height] : z === 'T' ? [v.left, v.top, v.width, 6] : [v.left, v.bottom - 6, v.width, 6] };
}
function hookLayout() {
  for (const b of document.querySelectorAll('.dock .side > .box')) if (!b.dataset.pane) b.dataset.pane = boxKey(b);
  tidyDocks(); LAYOUT0 = layoutNow();
  if (UI.layout) applyLayout(UI.layout);
  document.addEventListener('pointerdown', e => {
    const fb = e.target.closest?.('#floats > .box'); if (fb && fb !== $('floats').lastElementChild) $('floats').appendChild(fb); // click a float = to the front
    const t = e.target.closest?.('.box[data-pane] > .t'); if (!t || e.button !== 0 || e.target.closest('button,input,select')) return;
    pdrag = { b: t.parentElement, x: e.clientX, y: e.clientY, on: false };
  });
  addEventListener('pointermove', e => {
    if (!pdrag) return; const b = pdrag.b;
    if (!pdrag.on) {
      if (Math.hypot(e.clientX - pdrag.x, e.clientY - pdrag.y) < 6) return;
      const r = b.getBoundingClientRect(); pdrag.on = true; pdrag.ox = Math.min(e.clientX - r.left, 260); pdrag.oy = e.clientY - r.top;
      if (b.parentElement.id !== 'floats') { $('floats').appendChild(b); b.style.width = Math.max(240, Math.min(320, r.width)) + 'px'; b.style.height = ''; }
      b.classList.add('dragging'); document.body.style.cursor = 'grabbing'; document.body.style.userSelect = 'none'; getSelection().removeAllRanges();
    }
    b.style.left = (e.clientX - pdrag.ox) + 'px'; b.style.top = (e.clientY - pdrag.oy) + 'px';
    const sp = dropSpot(e.clientX, e.clientY, b), m = $('dropMark');
    if (sp) { const [l, t, w, h] = sp.mark; Object.assign(m.style, { display: 'block', left: l + 'px', top: t + 'px', width: w + 'px', height: h + 'px' }); } else m.style.display = 'none';
  });
  addEventListener('pointerup', e => {
    if (!pdrag) { if (e.target.closest?.('#floats > .box')) saveLayout(); return; } // a float was resized
    const { b, on } = pdrag; pdrag = null; if (!on) return;
    paneMoved = performance.now(); b.classList.remove('dragging'); document.body.style.cursor = document.body.style.userSelect = ''; $('dropMark').style.display = 'none';
    const sp = dropSpot(e.clientX, e.clientY, b), nm = b.dataset.pane.replace('// ', '');
    if (sp && sp.d) { const c = newCol(sp.d); b.style.cssText = ''; c.appendChild(b); $(DOCKS[sp.d]).insertBefore(c, sp.at || null); $('app').classList.remove('no' + sp.d); say(nm + ': new ' + DOCK_NAMES[sp.d] + (ROWS(sp.d) ? ' row' : ' column') + ' (drag its inner edge to size it)'); }
    else if (sp) { sp.c.insertBefore(b, sp.before); b.style.cssText = ''; say(nm + ' docked'); }
    else { placeFloat(b, parseFloat(b.style.left), parseFloat(b.style.top), b.offsetWidth); say(nm + ' floating: drag its title to a side, an edge or into a column to dock it'); }
    tidyDocks(); saveLayout();
  });
  document.addEventListener('click', e => { const t = e.target.closest('.side .box > .t, #floats .box > .t'); if (t && performance.now() - paneMoved > 300) toggleBox(t); });
  document.addEventListener('keydown', e => { const t = e.target.closest?.('.side .box > .t, #floats .box > .t'); if (t && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); toggleBox(t); } }, true);
}
const workspaces = () => UI.workspaces || (UI.workspaces = {});
export const SEP = { sep: true };
export function windowItems() { // the WINDOW menu: every panel, the four docks, workspaces, reset
  return [...panes().filter(b => !CONTEXT.has(b.dataset.pane)).map(b => ({ l: b.dataset.pane.replace('// ', ''), ic: iconKey(b.dataset.pane), on: () => !b.classList.contains('gone'),
    f: () => { b.classList.toggle('gone'); if (!b.classList.contains('gone')) { b.classList.remove('closed'); b.scrollIntoView({ block: 'nearest' }); } saveLayout(); } })), SEP,
  ...[['noL', 'Left dock'], ['noR', 'Right dock'], ['noT', 'Top dock'], ['noB', 'Bottom dock']].map(([c, l]) => ({ l, on: () => !$('app').classList.contains(c), f: () => { $('app').classList.toggle(c); saveLayout(); } })), SEP,
  { l: 'Workspace', sub: () => [{ l: 'Default', f: () => { applyLayout(LAYOUT0); saveLayout(); say('Default layout'); } }, ...Object.keys(workspaces()).map(n => ({ l: n, f: () => { applyLayout(workspaces()[n]); saveLayout(); say('Workspace ' + n); } })), SEP,
    { l: 'Save current as…', f: () => { const n = (prompt('Workspace name (e.g. Building, Painting, Terrain)') || '').trim().slice(0, 24); if (n) { workspaces()[n] = layoutNow(); saveUI(); say('Workspace ' + n + ' saved'); } } },
    { l: 'Delete…', f: () => { const n = prompt('Delete which workspace? ' + Object.keys(workspaces()).join(', ')); if (n && workspaces()[n]) { delete workspaces()[n]; saveUI(); say('Workspace ' + n + ' deleted'); } } }] },
  { l: 'Show all panels', f: () => { panes().forEach(b => b.classList.remove('gone')); saveLayout(); } },
  { l: 'Dock all floating panels', f: () => { let c = cols('R')[0] || cols('L')[0]; if (!c) { c = newCol('R'); $('dockR').appendChild(c); } [...$('floats').children].forEach(b => { b.style.cssText = ''; c.appendChild(b); }); tidyDocks(); saveLayout(); } },
  { l: 'Reset layout', f: () => { applyLayout(LAYOUT0); saveLayout(); say('Layout reset'); } }];
}

// ---------------------------------------------------------------- MENU BAR: items { l, k (key hint), f, on (check), sub, ic (icon), sep }
function buildMenu(items) {
  const m = document.createElement('div'); m.className = 'menu';
  for (const it of items) {
    if (it.sep) { m.appendChild(Object.assign(document.createElement('div'), { className: 'msep' })); continue; }
    const r = document.createElement('div'), on = it.on ? it.on() : undefined; r.className = 'mi' + (it.sub ? ' sub' : '');
    r.innerHTML = `<span class="ck">${on ? '✓' : ''}</span>${it.ic ? icon(it.ic) : ''}<span>${esc(it.l)}</span><span class="k">${it.sub ? '▸' : esc(it.k || '')}</span>`;
    if (it.sub) r.appendChild(buildMenu(it.sub())); else r.onclick = e => { e.stopPropagation(); closeMenus(); it.f(); };
    m.appendChild(r);
  }
  return m;
}
let openTop = null, MENUS = {};
export function closeMenus() { document.querySelectorAll('#menubar > .menu').forEach(m => m.remove()); document.querySelectorAll('#menubar .top').forEach(t => t.classList.remove('open')); openTop = null; }
function openMenu(t) { closeMenus(); openTop = t; t.classList.add('open'); const m = buildMenu(MENUS[t.dataset.m]()); m.style.left = t.offsetLeft + 'px'; m.style.top = '30px'; $('menubar').appendChild(m); }
export function menuBar(menus) { // menus: { NAME: () => items }
  MENUS = menus;
  for (const k of Object.keys(MENUS)) {
    const t = document.createElement('button'); t.className = 'top'; t.textContent = k[0] + k.slice(1).toLowerCase(); t.dataset.m = k;
    t.onclick = e => { e.stopPropagation(); openTop === t ? closeMenus() : openMenu(t); }; t.onmouseenter = () => { if (openTop && openTop !== t) openMenu(t); }; $('menus').appendChild(t);
  }
  document.addEventListener('pointerdown', e => { if (openTop && !e.target.closest('#menubar')) closeMenus(); });
  addEventListener('keydown', e => { if (openTop && e.key === 'Escape') { closeMenus(); e.stopPropagation(); } }, true);
}

// ---------------------------------------------------------------- PIE (hold Z): four choices round the pointer. Held: release picks. Tapped: stays open for a click.
export function pie({ caption = 'SHADING', items, cur, pick, key = 'z' }) { // items: [[value, label] x4] = top, left, right, bottom
  const el = document.createElement('div'); el.id = 'pie'; el.className = 'hide'; el.innerHTML = `<div class="cap">${esc(caption)}</div><div class="ring"></div><div class="pt"></div>`;
  const POS = [[0, -78], [-130, 0], [130, 0], [0, 78]];
  items.forEach(([v, l], i) => { const b = document.createElement('button'); b.dataset.v = v; b.textContent = l; b.style.left = POS[i][0] + 'px'; b.style.top = POS[i][1] + 'px'; b.onclick = () => close(v); el.appendChild(b); });
  document.body.appendChild(el);
  let P = null, last = null;
  const aim = (x, y) => {
    const dx = x - P.x, dy = y - P.y, far = Math.hypot(dx, dy) > 28;
    P.hi = !far ? null : Math.abs(dx) > Math.abs(dy) ? items[dx < 0 ? 1 : 2][0] : items[dy < 0 ? 0 : 3][0];
    for (const b of el.querySelectorAll('button')) b.classList.toggle('hi', b.dataset.v === P.hi);
    const pt = el.querySelector('.pt'), a = Math.atan2(dy, dx); pt.style.display = far ? 'block' : 'none'; pt.style.transform = `translate(${Math.cos(a) * 13}px,${Math.sin(a) * 13}px)`;
  };
  const open = () => {
    const v = $('view').getBoundingClientRect(), inV = last && last[0] >= v.left && last[0] <= v.right && last[1] >= v.top && last[1] <= v.bottom;
    const x = Math.min(Math.max(inV ? last[0] : (v.left + v.right) / 2, 150), innerWidth - 150), y = Math.min(Math.max(inV ? last[1] : (v.top + v.bottom) / 2, 110), innerHeight - 100);
    P = { x, y, t: performance.now(), hi: null }; el.style.left = x + 'px'; el.style.top = y + 'px'; el.classList.remove('hide');
    for (const b of el.querySelectorAll('button')) { b.classList.toggle('cur', b.dataset.v === cur()); b.classList.remove('hi'); } el.querySelector('.pt').style.display = 'none';
  };
  const close = v => { if (!P) return; P = null; el.classList.add('hide'); if (v) pick(v); };
  addEventListener('pointermove', e => { last = [e.clientX, e.clientY]; if (P) aim(e.clientX, e.clientY); }, true);
  addEventListener('keydown', e => {
    if (P && e.key === 'Escape') { e.stopPropagation(); return close(); }
    if (e.key.toLowerCase() !== key || e.ctrlKey || e.metaKey || e.altKey || e.repeat || P) return;
    if (e.target.closest?.('input,textarea,select,[contenteditable]')) return;
    e.preventDefault(); e.stopPropagation(); open();
  }, true);
  addEventListener('keyup', e => { if (!P || e.key.toLowerCase() !== key) return; if (P.hi) close(P.hi); else if (performance.now() - P.t > 350) close(); });
  addEventListener('pointerdown', e => { if (P && !e.target.closest('#pie')) { e.stopPropagation(); e.preventDefault(); aim(e.clientX, e.clientY); close(P.hi); } }, true); // a click while aiming picks that one
  return { open, close, get on() { return !!P; } };
}

// ---------------------------------------------------------------- THEMES for the page (kept between visits): presets, or CUSTOM from four colours
export const THEMES = {
  SLATE: { bg: '#0a0c0f', panel: '#11151a', accent: '#8ea3b8', view: '#0a1030' },
  ICE: { bg: '#08111a', panel: '#0d1922', accent: '#7fc4e8', view: '#06182c' },
  EMBER: { bg: '#120c0a', panel: '#1a1210', accent: '#d9925c', view: '#1c0f0c' },
  MOSS: { bg: '#0a0f0b', panel: '#111a13', accent: '#8fbf8a', view: '#0b1a10' },
  ROSE: { bg: '#120a10', panel: '#1a1018', accent: '#d68fb5', view: '#1a0c1c' },
  MONO: { bg: '#0b0b0b', panel: '#151515', accent: '#b0b0b0', view: '#161616' },
  LIGHT: { bg: '#e6eaef', panel: '#f7f8fa', accent: '#46688a', view: '#cdd6e0', light: true },
};
export function applyTheme() {
  const t = Object.assign({}, THEMES.SLATE, THEMES[UI.theme] || {}, UI.theme === 'CUSTOM' ? UI.custom : {});
  const lt = !!t.light, ink = lt ? '#ffffff' : '#07080a', far = lt ? '#000000' : '#ffffff';
  const v = { bg: t.bg, panel: t.panel, accent: t.accent, view: t.view, ink, hover: mix(t.panel, t.accent, 0.13), pri: mix(t.panel, t.accent, 0.16),
    light: mix(t.accent, far, 0.6), dim: mix(t.accent, t.bg, 0.45), faint: mix(t.accent, t.panel, 0.75), text: mix(t.accent, far, 0.75), tdim: mix(t.accent, t.bg, 0.2) };
  const st = document.documentElement.style;
  for (const k in v) st.setProperty('--' + k, v[k]);
  st.setProperty('--accRGB', hexToRgb(t.accent).join(','));
  st.setProperty('color-scheme', lt ? 'light' : 'dark');
  onTheme({ view: t.view, accent: t.accent, mid: mix(t.view, t.accent, 0.42), line: mix(t.view, t.accent, 0.16), light: lt }); // the 3D view: background + grid lines
}
export function toggleTheme() {
  const old = $('themeBox'); if (old) { old.remove(); return; }
  const b = document.createElement('div'); b.id = 'themeBox'; b.className = 'box'; b.innerHTML = '<div class="t">// THEME</div>';
  const r = document.createElement('div'); r.className = 'row';
  for (const k of [...Object.keys(THEMES), 'CUSTOM']) {
    const x = document.createElement('button'); x.textContent = k; x.classList.toggle('on', (UI.theme || 'SLATE') === k);
    if (THEMES[k]) x.style.borderLeft = '6px solid ' + THEMES[k].accent;
    x.onclick = () => { UI.theme = k; if (k === 'CUSTOM' && !UI.custom) UI.custom = { ...THEMES.SLATE }; saveUI(); applyTheme(); toggleTheme(); toggleTheme(); };
    r.appendChild(x);
  }
  b.appendChild(r);
  if (UI.theme === 'CUSTOM') for (const [k, cap] of [['accent', 'ACCENT'], ['panel', 'PANELS'], ['bg', 'PAGE'], ['view', 'VIEW']]) {
    const row = document.createElement('div'); row.className = 'row'; row.innerHTML = `<span class="cap">${cap}</span>`;
    const c = document.createElement('input'); c.type = 'color'; c.value = UI.custom[k]; c.oninput = () => { UI.custom[k] = c.value; applyTheme(); }; c.onchange = saveUI;
    row.appendChild(c); b.appendChild(row);
  }
  const cl = document.createElement('div'); cl.className = 'row'; const x = document.createElement('button'); x.textContent = 'CLOSE'; x.className = 'pri'; x.onclick = toggleTheme; cl.appendChild(x); b.appendChild(cl);
  $('view').appendChild(b); initBox(b); b.classList.remove('closed');
}

// ---------------------------------------------------------------- COLOUR POPUP: every colour box opens this instead of the browser picker.
// The box keeps the value and gets the same input / change events, so every tool works as before.
function colourPopup() {
  const box = document.createElement('div'); box.className = 'cpop hide'; document.body.appendChild(box);
  const K = { H: ['HUE', 360], S: ['SATURATION', 100], L: ['LIGHTNESS', 100] };
  box.innerHTML = '<canvas class="cpSV" width="234" height="130" title="Click or drag: pick a colour (side = colour strength, up = brighter)"></canvas><div class="cpTop"><div class="cpSw"></div><button class="cpEye" title="Pick a colour from anywhere on the screen">EYEDROP</button></div><div class="row"><span class="cap">HEX</span><input type="text" class="cpHex" maxlength="7" spellcheck="false"></div>' +
    Object.entries(K).map(([k, [n, mx]]) => `<div class="lbl"><span>${n}</span></div><div class="cpBar cpB${k}"></div><div class="row slide"><input type="range" class="cp${k}" min="0" max="${mx}" step="1" aria-label="${n}"><input type="number" class="cpN${k}" min="0" max="${mx}" step="1" aria-label="${n}"></div>`).join('') +
    '<div class="row"><button class="cpOk pri">DONE</button><span class="note">Esc / click outside = done</span></div>';
  const q = c => box.querySelector('.' + c), hsl = { h: 0, s: 0, l: 50 }; let inp = null;
  const hex = () => hslToHex(hsl.h, hsl.s, hsl.l);
  const sv = q('cpSV'), toHsv = () => { const s = hsl.s / 100, l = hsl.l / 100, v = l + s * Math.min(l, 1 - l); return [v ? 2 * (1 - l / v) : 0, v]; };
  const drawSV = () => {
    const g = sv.getContext('2d'), w = sv.width, h = sv.height;
    g.fillStyle = `hsl(${hsl.h},100%,50%)`; g.fillRect(0, 0, w, h);
    let gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#fff'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, '#000'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const [s2, v] = toHsv(), x = s2 * w, y = (1 - v) * h; g.lineWidth = 2; g.strokeStyle = v > 0.55 ? '#000' : '#fff'; g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.stroke();
  };
  const paint = skipHex => {
    const { h, s, l } = hsl;
    q('cpSw').style.background = hex(); if (!skipHex) q('cpHex').value = hex();
    q('cpBH').style.background = 'linear-gradient(90deg,' + [0, 60, 120, 180, 240, 300, 360].map(a => `hsl(${a},${s}%,${l}%)`).join(',') + ')';
    q('cpBS').style.background = `linear-gradient(90deg,hsl(${h},0%,${l}%),hsl(${h},100%,${l}%))`;
    q('cpBL').style.background = `linear-gradient(90deg,#000,hsl(${h},${s}%,50%),#fff)`;
    for (const k of 'HSL') { const v = Math.round(hsl[k.toLowerCase()]); if (document.activeElement !== q('cp' + k)) q('cp' + k).value = v; if (document.activeElement !== q('cpN' + k)) q('cpN' + k).value = v; }
    drawSV();
  };
  const push = () => { if (!inp) return; inp.value = hex(); inp.dispatchEvent(new Event('input', { bubbles: true })); };
  const pickSV = e => {
    const r = sv.getBoundingClientRect(), s2 = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), v = Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height)), l = v * (1 - s2 / 2);
    hsl.l = l * 100; hsl.s = (l <= 0 || l >= 1) ? hsl.s : (v - l) / Math.min(l, 1 - l) * 100; paint(); push();
  };
  sv.onpointerdown = e => { sv.setPointerCapture(e.pointerId); pickSV(e); }; sv.onpointermove = e => { if (sv.hasPointerCapture(e.pointerId)) pickSV(e); };
  const eye = q('cpEye'); if (!window.EyeDropper) eye.style.display = 'none';
  eye.onclick = () => new EyeDropper().open().then(r => { q('cpHex').value = r.sRGBHex; q('cpHex').oninput(); }).catch(() => {});
  for (const k of 'HSL') for (const c of ['cp' + k, 'cpN' + k]) q(c).oninput = () => { const v = parseFloat(q(c).value); if (!isFinite(v)) return; hsl[k.toLowerCase()] = Math.max(0, Math.min(K[k][1], v)); paint(); push(); };
  q('cpHex').oninput = () => { let v = q('cpHex').value.trim(); if (!/^#?[0-9a-f]{6}$/i.test(v)) return; if (v[0] !== '#') v = '#' + v; Object.assign(hsl, rgbToHsl(hexToRgb(v))); paint(true); push(); };
  for (const i of box.querySelectorAll('input')) i.addEventListener('keydown', e => { if (e.key !== 'Escape' && e.key !== 'Enter') e.stopPropagation(); });
  const close = () => { if (!inp) return; const i = inp; inp = null; if (box.contains(document.activeElement)) document.activeElement.blur(); box.classList.add('hide'); onColour(false); i.dispatchEvent(new Event('change', { bubbles: true })); };
  const open = i => {
    if (inp) close(); inp = i; Object.assign(hsl, rgbToHsl(hexToRgb(i.value || '#808080')));
    box.classList.remove('hide'); paint(); const r = i.getBoundingClientRect(), bw = box.offsetWidth, bh = box.offsetHeight;
    box.style.left = Math.max(4, Math.min(innerWidth - bw - 4, r.left)) + 'px'; box.style.top = (r.bottom + 4 + bh < innerHeight ? r.bottom + 4 : Math.max(4, r.top - bh - 4)) + 'px';
    onColour(true);
  };
  q('cpOk').onclick = close;
  document.addEventListener('click', e => { const t = e.target; if (t instanceof HTMLInputElement && t.type === 'color' && !t.disabled) { e.preventDefault(); open(t); } }, true);
  document.addEventListener('pointerdown', e => { if (inp && !box.contains(e.target) && e.target !== inp) close(); }, true);
  document.addEventListener('keydown', e => { if (inp && (e.key === 'Escape' || e.key === 'Enter')) { e.stopPropagation(); e.preventDefault(); close(); } }, true);
  return { open, close, get on() { return !!inp; } };
}
export let cpop = null;

// ---------------------------------------------------------------- OVERLAY: a list in the middle of the page (keys sheet, tips)
export function openOv(title, fill) {
  let ov = $('ovBox');
  if (!ov) {
    ov = document.createElement('div'); ov.id = 'ovBox'; ov.className = 'hide';
    ov.innerHTML = '<div class="box"><div class="t" id="ovTitle"></div><div id="ovBody"></div><div class="row"><button id="ovClose" class="pri">CLOSE</button></div></div>';
    document.body.appendChild(ov); $('ovClose').onclick = () => ov.classList.add('hide');
    ov.addEventListener('pointerdown', e => { if (e.target === ov) ov.classList.add('hide'); });
    addEventListener('keydown', e => { if (!ov.classList.contains('hide') && e.key === 'Escape') { e.stopPropagation(); ov.classList.add('hide'); } }, true);
  }
  $('ovTitle').textContent = '// ' + title; const b = $('ovBody'); b.innerHTML = ''; fill(b); ov.classList.remove('hide');
}
export function showKeys(KEYS) { openOv('KEYS', b => { b.innerHTML = '<div class="keys">' + KEYS.map(([k, t]) => `<b>${esc(k)}</b><span>${esc(t)}</span>`).join('') + '</div>'; }); }

// ---------------------------------------------------------------- QUICK BAR: round icons over the selection; the app places it every frame
export function quickBar(el) {
  let key = '';
  return {
    set(name, items) { // items: [[id, iconKey, label, fn, title?]]
      const k = name == null ? '' : name + '|' + items.map(x => x[0]).join(','); if (k === key) return; key = k;
      el.innerHTML = ''; el.classList.toggle('on', name != null); if (name == null) return;
      el.insertAdjacentHTML('beforeend', `<span class="nm">${esc(name)}</span>`);
      items.forEach(([, ik, l, fn, t], i) => { const b = document.createElement('button'); b.dataset.l = l; b.title = t || l; b.style.setProperty('--c', ICONS[ik][0]); b.style.animationDelay = (60 + i * 45) + 'ms'; b.innerHTML = icon(ik); b.onclick = fn; el.appendChild(b); });
    },
    place(x, y, W, H, gizmo) { // x, y: the top middle of the selection in view pixels (null = hide); gizmo: its [x, y] to stay clear of
      if (!el.classList.contains('on')) return;
      if (x == null) { el.style.visibility = 'hidden'; return; }
      el.style.visibility = ''; const hw = el.offsetWidth / 2;
      if (gizmo && Math.abs(x - gizmo[0]) < hw + 60 && y > gizmo[1] - 90) y = gizmo[1] - 90;
      el.style.left = Math.max(hw + 6, Math.min(W - hw - 6, x)) + 'px'; el.style.top = Math.max(el.offsetHeight + 46, Math.min(H - 8, y)) + 'px';
    },
  };
}

// ---------------------------------------------------------------- SETUP: call once the page's boxes are in place (and the 3D view, for onTheme)
// ---------------------------------------------------------------- WORKSPACE TABS (game-style): tabs on top of a dock; each tab shows only its boxes
// tabs: [[label, icon, [box ids]]]; ALL comes first. A box in no tab always shows (tool options, explorer...). The tab is remembered.
let TABS = null, setTab = null;
function tabIn(b) { if (b?.classList.contains('tabOut') && TABS) setTab(TABS.find(t => t[2].includes(b.id))?.[0] || 'ALL'); } // a box asked for: its tab opens
export function dockTabs(host, tabs) {
  const bar = document.createElement('div'); bar.id = 'dtabs'; host.prepend(bar); TABS = tabs;
  const all = [['ALL', 'panes', null, 'Every panel'], ...tabs], listed = new Set(tabs.flatMap(t => t[2]));
  setTab = name => {
    const t = all.find(x => x[0] === name) || all[0]; UI.dtab = t[0]; saveUI();
    for (const id of listed) $(id)?.classList.toggle('tabOut', !!t[2] && !t[2].includes(id));
    for (const b of bar.children) b.classList.toggle('on', b.dataset.t === t[0]);
  };
  for (const [l, ic, , tip] of all) { const b = document.createElement('button'); b.dataset.t = l; b.innerHTML = icon(ic) + '<span>' + esc(l) + '</span>'; b.title = tip || l; b.onclick = () => setTab(l); bar.append(b); }
  setTab(UI.dtab || 'ALL'); return setTab;
}
// ---------------------------------------------------------------- HOTBAR (game-style build bar at the bottom of the view)
// cats: [[name, icon, [[key, label, icon, tip]]]]. o.pick(key) runs a slot, o.on(key) = is it the active one. Keys: 1-9 = a slot of the open
// category (hb.key(n)), ` = next category (hb.next()). hb.show(key) opens the category holding key. Returns { draw, key, next, show }.
export function hotbar(host, cats, o) {
  const el = document.createElement('div'); el.id = 'hotbar'; host.append(el);
  let cur = cats.some(c => c[0] === UI.hcat) ? UI.hcat : cats[0][0];
  const cat = () => cats.find(c => c[0] === cur), go = n => { cur = n; UI.hcat = n; saveUI(); draw(); };
  function draw() {
    el.innerHTML = ''; const tabs = document.createElement('div'), slots = document.createElement('div'); tabs.className = 'hbTabs'; slots.className = 'hbSlots';
    for (const [n, ic, list] of cats) { const b = document.createElement('button'); b.innerHTML = icon(ic) + '<span>' + esc(n) + '</span>'; b.className = n === cur ? 'on' : ''; if (list.some(x => o.on(x[0]))) b.classList.add('live'); b.title = n + ' (` = next category)'; b.onclick = () => go(n); tabs.append(b); }
    cat()[2].forEach(([k, l, ic, tip], i) => { const b = document.createElement('button'); b.className = 'slot' + (o.on(k) ? ' on' : ''); b.innerHTML = (i < 9 ? `<i>${i + 1}</i>` : '') + icon(ic) + '<span>' + esc(l) + '</span>'; b.title = (tip || l) + (i < 9 ? `  [${i + 1}]` : ''); b.onclick = () => o.pick(k); slots.append(b); });
    el.append(slots, tabs);
  }
  draw();
  return {
    draw, key(n) { const s = cat()[2][n - 1]; if (!s) return false; o.pick(s[0]); return true; },
    next() { const i = cats.findIndex(c => c[0] === cur); go(cats[(i + 1) % cats.length][0]); say('HOTBAR: ' + cur); },
    show(k) { const c = cats.find(c => c[2].some(x => x[0] === k)); if (c && c[0] !== cur) { cur = c[0]; UI.hcat = cur; } draw(); },
  };
}

export function setup(o) {
  LS = o.key; say = o.say || say; SHUT = new Set(o.shut || []); CONTEXT = new Set(o.context || []); onTheme = o.onTheme || onTheme; onColour = o.onColour || onColour; // onColour(open): the colour popup opened / closed
  try { Object.assign(UI, JSON.parse(localStorage.getItem(LS + 'UI')) || {}); } catch (e) {}
  UI.closed ||= {}; UI.adv ||= {};
  for (const b of document.querySelectorAll('.dock .side > .box, #props > .box')) initBox(b);
  hookLayout();
  cpop = colourPopup();
  applyTheme();
}

// ---------------------------------------------------------------- ZIP: stored (no compression); files = [{ name, data: string | ArrayBuffer | Uint8Array }] -> Blob
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u) { let c = 0xffffffff; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
export function zip(files) { // stored (no compression) zip
  const enc = new TextEncoder(), chunks = [], central = []; let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : new Uint8Array(f.data), crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    [[0, 0x04034b50, 4], [4, 20, 2], [6, 0, 2], [8, 0, 2], [10, 0, 2], [12, 0x21, 2], [14, crc, 4], [18, data.length, 4], [22, data.length, 4], [26, name.length, 2], [28, 0, 2]].forEach(([o, v, s]) => s === 4 ? h.setUint32(o, v, true) : h.setUint16(o, v, true));
    const c = new DataView(new ArrayBuffer(46));
    [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0, 2], [10, 0, 2], [12, 0, 2], [14, 0x21, 2], [16, crc, 4], [20, data.length, 4], [24, data.length, 4], [28, name.length, 2], [30, 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, off, 4]].forEach(([o, v, s]) => s === 4 ? c.setUint32(o, v, true) : c.setUint16(o, v, true));
    chunks.push(new Uint8Array(h.buffer), name, data); central.push(new Uint8Array(c.buffer), name);
    off += 30 + name.length + data.length;
  }
  const cdSize = central.reduce((s, x) => s + x.length, 0), e = new DataView(new ArrayBuffer(22));
  [[0, 0x06054b50, 4], [8, files.length, 2], [10, files.length, 2], [12, cdSize, 4], [16, off, 4]].forEach(([o, v, s]) => s === 4 ? e.setUint32(o, v, true) : e.setUint16(o, v, true));
  return new Blob([...chunks, ...central, new Uint8Array(e.buffer)]);
}
