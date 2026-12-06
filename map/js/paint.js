// COLOR + MATERIAL panel (UltiBuild's COLOR + MATERIAL window ported to the web):
// HSL square + hue bar, H / S / L sliders with boxes, hex, RGB, recent colours, APPLY / LIVE / PICK FROM PART,
// every material as a 3D brick tinted with the current colour, T / R / CASTS SHADOW,
// MORE (shade variety, select same, replace everywhere, gradient), SWATCHES (kept for every forge on this computer),
// GLOBAL MATERIALS (a named look in the map; linked parts follow it; same format as UltiBuild so Studio keeps the links).
// Changes paint the selection live: one undo step per drag / click.
import * as THREE from 'three';
import { MATERIALS, threeMaterial, texStuds } from './materials.js';
import { geometry } from './view.js';
import * as K from '../../shared/forge-ui.js';
import { setCustomPalettes } from './studio.js';
import { HTEX_NAMES, htexBase, htexPNG } from './housetex.js';

export const GFOLDER = 'UltiBuild_GlobalMaterials', GTAG = 'UltiBuildGlobal_', GATTR = 'UltiBuildGlobal';
const ALL = { color: true, material: true, transparency: true, reflectance: true, castShadow: true };
const $ = id => document.getElementById(id);
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const btn = (label, fn, cls = 'sm', title) => { const b = el('button', cls, label); b.onclick = fn; if (title) b.title = title; return b; };
const row = (cap, ...kids) => { const r = el('div', 'row'); if (cap != null) r.append(el('span', 'cap', cap)); r.append(...kids); return r; };
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const hexOf = c => K.rgbToHex(c).toUpperCase();

// ---- colour maths (h 0-360, s / l 0-1; colours as [r, g, b] 0-255)
export function hsl(h, s, l) { return K.hexToRgb(K.hslToHex(((h % 360) + 360) % 360, s * 100, l * 100)); }
export function toHsl(c) { const o = K.rgbToHsl(c); return [o.h, o.s / 100, o.l / 100]; }
// Shade variety (UltiBuild PaintOps.varied): lightness +- strength, hue +- strength * 20 degrees, saturation +- strength / 2.
export function varied(c, strength, which = { h: true, s: true, l: true }, rnd = Math.random) {
  let [h, s, l] = toHsl(c); const r = () => rnd() * 2 - 1, dh = r(), ds = r(), dl = r();
  if (which.h) h += dh * strength * 20; if (which.s) s = Math.min(1, Math.max(0, s + ds * strength / 2)); if (which.l) l = Math.min(1, Math.max(0, l + dl * strength));
  return hsl(h, s, l);
}
// Gradient c0 -> c1 along the axis the parts spread out the most. Returns [[node, colour]].
export function gradient(nodes, c0, c1) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const n of nodes) n.props.CFrame.p.forEach((v, i) => { mn[i] = Math.min(mn[i], v); mx[i] = Math.max(mx[i], v); });
  const span = mx.map((v, i) => v - mn[i]), a = span.indexOf(Math.max(...span)), range = span[a];
  return nodes.map((n, i) => { const t = range > 1e-3 ? (n.props.CFrame.p[a] - mn[a]) / range : nodes.length > 1 ? i / (nodes.length - 1) : 0; return [n, c0.map((v, k) => Math.round(v + (c1[k] - v) * t))]; });
}
const sameColor = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 2;
export function matches(p, look, mode) { const c = sameColor(p.Color, look.Color), m = p.Material === look.Material; return mode === 'color' ? c : mode === 'material' ? m : c && m; }
export function paintSelfTest() {
  const P = (x, c) => ({ props: { CFrame: { p: [x, 0, 0] }, Color: c } });
  const g = gradient([P(0), P(10), P(5)], [0, 0, 0], [255, 255, 255]);
  console.assert(g[0][1][0] === 0 && g[1][1][0] === 255 && Math.abs(g[2][1][0] - 128) <= 1, 'gradient along x');
  const c = [120, 120, 120], l0 = toHsl(c)[2];
  for (let i = 0; i < 50; i++) if (Math.abs(toHsl(varied(c, 0.1))[2] - l0) > 0.1 + 0.01) throw new Error('variety out of range');
  const red = [180, 60, 60], [, s0, la] = toHsl(red), [, s2, l2] = toHsl(varied(red, 0.2, { h: true }));
  if (Math.abs(s2 - s0) > 0.02 || Math.abs(l2 - la) > 0.02) throw new Error('hue only keeps saturation + lightness');
  if (!matches({ Color: [1, 2, 3], Material: 'Wood' }, { Color: [1, 2, 3], Material: 'Wood' }, 'both') || matches({ Color: [1, 2, 3] }, { Color: [9, 2, 3] }, 'color')) throw new Error('matches');
  const [h, s, l] = toHsl([200, 100, 50]), back = hsl(h, s, l); if (!sameColor(back, [200, 100, 50])) throw new Error('hsl round trip');
  return 'paint selfTest ok';
}

// ---- 3D material bricks (one small offscreen renderer, pictures cached per material + colour)
let brickR = null; const brickCache = new Map();
function brick(mat, color) {
  const key = mat + '|' + color.join(','); let url = brickCache.get(key); if (url) return url;
  if (!brickR) {
    const R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true }); R.setSize(124, 100); R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping;
    const S = new THREE.Scene(); S.add(new THREE.HemisphereLight(0xdfe8f2, 0x30363f, 1.3)); const sun = new THREE.DirectionalLight(0xffffff, 2); sun.position.set(3, 5, 4); S.add(sun);
    const cam = new THREE.PerspectiveCamera(30, 124 / 100, 0.1, 50); cam.position.set(4.6, 3.6, 5.6); cam.lookAt(0, 0, 0);
    brickR = { R, S, cam, mesh: new THREE.Mesh() }; S.add(brickR.mesh);
  }
  if (brickCache.size > 600) brickCache.clear();
  const b = brickR; b.mesh.geometry = geometry('Block', [4, 1.6, 2.4], texStuds(mat)); b.mesh.material = threeMaterial({ Material: mat, Color: color, Transparency: 0, Reflectance: 0 });
  b.R.render(b.S, b.cam); url = b.R.domElement.toDataURL(); brickCache.set(key, url); return url;
}

export class Paint {
  constructor(app) {
    this.app = app; this.doc = app.doc;
    this.st = { h: 0, s: 0, l: 0.84, Material: 'SmoothPlastic', Transparency: 0, Reflectance: 0, CastShadow: true, live: true, target: null };
    this.vary = { strength: 0.1, which: { h: true, s: true, l: true } }; this.rep = 'both'; this.gradStart = null; this.picking = false; this.armed = null;
    this.light = []; this.heavy = []; // redraw functions: light = every frame of a drag, heavy = lists
    this.build($('paintIn'));
  }
  // ---- state
  color() { return hsl(this.st.h, this.st.s, this.st.l); }
  look() { const s = this.st; return { Color: this.color(), Material: s.Material, Transparency: s.Transparency, Reflectance: s.Reflectance, CastShadow: s.CastShadow }; }
  setFromLook(lk, f = ALL) {
    const s = this.st;
    if (f.color && lk.Color) [s.h, s.s, s.l] = toHsl(lk.Color);
    if (f.material && lk.Material) s.Material = lk.Material;
    if (f.transparency && lk.Transparency != null) s.Transparency = lk.Transparency;
    if (f.reflectance && lk.Reflectance != null) s.Reflectance = lk.Reflectance;
    if (f.castShadow && lk.CastShadow != null) s.CastShadow = lk.CastShadow;
    this.refresh(true);
  }
  refresh(full) { for (const f of this.light) f(); if (full) for (const f of this.heavy) f(); }
  get recent() { return store.get('roultiRecentColors', []); }
  remember() { const hx = K.rgbToHex(this.color()), r = this.recent.filter(x => x !== hx); r.unshift(hx); store.set('roultiRecentColors', r.slice(0, 12)); }
  sel() { return this.doc.partsUnder(this.app.selected()); }

  // ---- global materials: Configurations in the map's UltiBuild_GlobalMaterials folder (Color3 attribute etc., UltiBuild format)
  gfolder(create) { let f = this.doc.root.kids.find(k => k.name === GFOLDER); if (!f && create) f = this.doc.add({ c: 'Folder', n: GFOLDER }); return f; }
  globals() { return (this.gfolder()?.kids || []).filter(g => g.cls === 'Configuration' && g.attrs.Id).sort((a, b) => a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1); }
  global(id) { return this.globals().find(g => g.attrs.Id === id); }
  globalLook(g) { const a = g.attrs; return { Color: (a.Color?.Color3 || [1, 1, 1]).map(v => Math.round(v * 255)), Material: a.Material || 'SmoothPlastic', Transparency: a.Transparency || 0, Reflectance: a.Reflectance || 0, CastShadow: a.CastShadow !== false }; }
  setGlobalLook(g, lk) {
    const d = this.doc; d.set(g, 'a:Color', { Color3: lk.Color.map(v => v / 255) }); d.set(g, 'a:Material', lk.Material); d.set(g, 'a:MaterialVariant', '');
    d.set(g, 'a:Transparency', lk.Transparency); d.set(g, 'a:Reflectance', lk.Reflectance); d.set(g, 'a:CastShadow', lk.CastShadow);
  }
  linked(g) { const id = g.attrs.Id, out = []; for (const n of this.doc.walk()) if (this.doc.isPart(n) && n.attrs[GATTR] === id) out.push(n); return out; }
  unlink(parts) { for (const n of parts) { const id = n.attrs[GATTR]; if (id) { this.doc.set(n, 'a:' + GATTR, undefined); this.doc.set(n, 'tags', n.tags.filter(t => t !== GTAG + id)); } } }
  link(parts, g) { this.unlink(parts); const id = g.attrs.Id, lk = this.globalLook(g); for (const n of parts) { this.doc.set(n, 'a:' + GATTR, id); this.doc.set(n, 'tags', [...n.tags, GTAG + id]); this.write(n, lk, ALL); } }
  write(n, lk, f) {
    const d = this.doc;
    if (f.color) d.set(n, 'p:Color', lk.Color.slice()); if (f.material) { d.set(n, 'p:Material', lk.Material); d.set(n, 'p:MaterialVariant', undefined); }
    if (f.transparency) d.set(n, 'p:Transparency', lk.Transparency); if (f.reflectance) d.set(n, 'p:Reflectance', lk.Reflectance); if (f.castShadow) d.set(n, 'p:CastShadow', lk.CastShadow);
  }
  // json for a new part made by a tool: global link or shade variety from its LOOK row
  styleNew(j, look) {
    const g = look?.global && this.global(look.global);
    if (g) { Object.assign(j.p, this.globalLook(g)); j.a = { ...(j.a || {}), [GATTR]: g.attrs.Id }; j.t = [...(j.t || []), GTAG + g.attrs.Id]; }
    else if (look?.vary && j.p.Color) j.p.Color = varied(j.p.Color, look.vary);
    return j;
  }

  // ---- painting (inside an open doc transaction)
  targets() { const g = this.st.target && this.doc.get(this.st.target); if (this.st.target && !g) this.st.target = null; return g ? this.linked(g) : this.sel(); }
  writeLook(f) {
    const lk = this.look(), g = this.st.target && this.doc.get(this.st.target);
    if (g) this.setGlobalLook(g, lk);
    const parts = this.targets(); for (const n of parts) this.write(n, lk, f);
    if (!g) this.unlink(parts); // painted by hand: no longer follows its global
    return parts;
  }
  variant(v) {
    const ps = this.doc.partsUnder(this.app.selected()); if (!ps.length) return this.app.status('Select parts to texture');
    this.doc.run(v ? 'Texture ' + v : 'No texture', () => { for (const n of ps) { if (v) this.doc.set(n, 'p:Material', htexBase(v)); this.doc.set(n, 'p:MaterialVariant', v || undefined); } });
    this.app.status(v ? `${v} on ${ps.length} parts` : 'Texture removed');
  }
  paint(f, label, force) {
    this.refresh(true);
    if (!(this.st.live || force || this.st.target)) return;
    if (!this.st.target && !this.sel().length) return;
    let n = 0; this.doc.run(label, () => { n = this.writeLook(f).length; });
    if (f.color) this.remember();
    this.app.status(`${label}: ${n} part${n === 1 ? '' : 's'}`); this.refresh(true);
  }
  paintParts(parts, f, label) { // PAINT tool clicks: the panel's look on these parts
    if (!parts.length) return this.app.status('Nothing to paint');
    const lk = this.look(); this.doc.run(label, () => { for (const n of parts) this.write(n, lk, f); this.unlink(parts); });
    if (f.color) { this.remember(); this.refresh(true); }
    this.app.status(`${label}: ${parts.length} part${parts.length === 1 ? '' : 's'}`);
  }
  paintEach(pairs, label) { // [[node, colour]]: one undo step
    if (!pairs.length) return this.app.status('Select parts first');
    this.doc.run(label, () => { for (const [n, c] of pairs) this.doc.set(n, 'p:Color', c); this.unlink(pairs.map(p => p[0])); });
    this.app.status(`${label}: ${pairs.length} part(s)`);
  }
  // drags: one undo step per drag; the view updates live, the panels when it ends
  dragStart(f) { this.dragF = null; if ((this.st.live || this.st.target) && (this.st.target || this.sel().length)) { this.doc.begin('Paint'); this.dragF = f; } }
  dragMove() { this.refresh(); if (!this.dragF) return; const parts = this.writeLook(this.dragF); this.app.view.sync({ added: new Set(), removed: new Set(), changed: new Set(parts.map(n => n.id)) }); }
  dragEnd() { const f = this.dragF; this.dragF = null; if (f) { this.doc.commit(); if (f.color) this.remember(); } this.refresh(true); }
  draggable(area, f, onPos) {
    area.style.touchAction = 'none';
    const at = e => { const r = area.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; };
    let raf = 0, last = null;
    area.onpointerdown = e => { if (e.button) return; area.setPointerCapture(e.pointerId); this.dragStart(f); onPos(...at(e)); this.dragMove(); };
    area.onpointermove = e => { if (!area.hasPointerCapture(e.pointerId)) return; last = at(e); if (!raf) raf = requestAnimationFrame(() => { raf = 0; onPos(...last); this.dragMove(); }); };
    area.onpointerup = area.onpointercancel = () => { if (raf) { cancelAnimationFrame(raf); raf = 0; if (last) { onPos(...last); this.dragMove(); } } last = null; this.dragEnd(); };
  }
  // PICK FROM PART: the next click in the view takes that part's look
  togglePick(on = !this.picking) { this.picking = on; this.refresh(true); if (on) this.app.status('PICK FROM PART: click a part in the view (Esc = stop)'); }
  pickFrom(n) { this.picking = false; if (!n || !this.doc.isPart(n)) { this.refresh(true); return this.app.status('No part there'); } this.setFromLook(n.props); this.app.status(`Picked ${hexOf(n.props.Color)}, ${n.props.Material}`); }
  selectSame(mode, lk = this.look()) {
    const out = [...this.doc.walk()].filter(n => this.doc.isPart(n) && matches(n.props, lk, mode));
    this.app.select(out); this.app.status(`${out.length} part(s) with the same ${mode === 'both' ? 'colour + material' : mode}`);
  }
  show(q = 'color') { const t = $('paintIn').querySelector(`[data-q="${q}"]`); if (t) K.flash(t); }

  // ---- the panel
  build(host) {
    const S = this.st, L = f => this.light.push(f), H = f => this.heavy.push(f);
    const sub = el('div', 'note pSub'); host.append(sub);
    L(() => { const g = S.target && this.doc.get(S.target); sub.textContent = g ? `EDITING GLOBAL: ${g.name.toUpperCase()}  //  ${this.linked(g).length} LINKED PARTS` : S.live ? 'PAINTS THE SELECTION LIVE' : 'LIVE OFF: PRESS APPLY'; sub.classList.toggle('on', !!g); });

    // COLOR: saturation (x) / lightness (y) square + hue bar
    const cb = K.section(host, 'COLOR');
    const pick = el('div', 'pPick'); pick.dataset.q = 'color'; cb.append(pick);
    const sq = el('canvas', 'pSq'); sq.width = 230; sq.height = 150; const ring = el('div', 'pRing'), sqW = el('div', 'pSqW'); sqW.append(sq, ring);
    const hue = el('div', 'pHue'), hueMark = el('div', 'pMark h'); hue.append(hueMark); pick.append(sqW, hue);
    let sqHue = -1;
    const drawSq = () => { // exact HSL: S across, L up (white top, black bottom)
      if (sqHue === Math.round(S.h)) return; sqHue = Math.round(S.h);
      const g = sq.getContext('2d'), w = sq.width, h = sq.height, img = g.createImageData(w, h);
      for (let x = 0; x < w; x++) { const s = x / (w - 1); for (let y = 0; y < h; y++) { const c = hsl(S.h, s, 1 - y / (h - 1)), i = (y * w + x) * 4; img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2]; img.data[i + 3] = 255; } }
      g.putImageData(img, 0, 0);
    };
    this.draggable(sqW, { color: true }, (x, y) => { S.s = x; S.l = 1 - y; });
    this.draggable(hue, { color: true }, (_, y) => { S.h = y * 360; });
    L(() => { drawSq(); ring.style.left = S.s * 100 + '%'; ring.style.top = (1 - S.l) * 100 + '%'; ring.style.borderColor = S.l > 0.6 ? '#07080a' : '#fff'; hueMark.style.top = S.h / 360 * 100 + '%'; });
    // current colour, hex, RGB
    const prev = el('div', 'pPrev'), hexBox = Object.assign(el('input'), { type: 'text', maxLength: 7, spellcheck: false, className: 'pHex' }), rgbT = el('span', 'note');
    hexBox.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') hexBox.blur(); };
    hexBox.onchange = () => { let v = hexBox.value.trim(); if (v[0] !== '#') v = '#' + v; if (/^#[0-9a-f]{6}$/i.test(v)) { this.setFromLook({ Color: K.hexToRgb(v) }, { color: true }); this.paint({ color: true }, 'Color ' + v.toUpperCase()); } else this.refresh(true); };
    cb.append(row(null, prev, hexBox, rgbT));
    L(() => { const c = this.color(); prev.style.background = K.rgbToHex(c); if (document.activeElement !== hexBox) hexBox.value = hexOf(c); rgbT.textContent = `RGB ${c.join(', ')}`; });
    // H / S / L sliders with number boxes
    const slider = (host2, label, grad, get, set, toText, fromText, f, q) => {
      const bar = el('div', 'pBar'), mark = el('div', 'pMark'); bar.append(mark);
      const box = Object.assign(el('input'), { type: 'text', className: 'pNum' }); box.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') box.blur(); };
      box.onchange = () => { const n = parseFloat(box.value.replace(',', '.')); if (Number.isFinite(n)) { set(Math.min(1, Math.max(0, fromText(n)))); this.paint(f, label + ' ' + box.value); } else this.refresh(true); };
      const r = row(null, el('b', 'pLab', label), bar, box); if (q) r.dataset.q = q; host2.append(r);
      this.draggable(bar, f, x => set(x));
      L(() => { bar.style.background = grad(); mark.style.left = get() * 100 + '%'; if (document.activeElement !== box) box.value = toText(get()); });
    };
    const hueGrad = () => 'linear-gradient(90deg,' + [0, 60, 120, 180, 240, 300, 360].map(a => `hsl(${a},100%,50%)`).join(',') + ')', pct = v => Math.round(v * 100) + '%';
    hue.style.background = hueGrad().replace('90deg', '180deg');
    slider(cb, 'H', hueGrad, () => S.h / 360, v => { S.h = v * 360; }, v => Math.round(v * 360) + '°', n => n / 360, { color: true });
    slider(cb, 'S', () => `linear-gradient(90deg,hsl(${S.h},0%,${S.l * 100}%),hsl(${S.h},100%,${S.l * 100}%))`, () => S.s, v => { S.s = v; }, pct, n => n / 100, { color: true });
    slider(cb, 'L', () => `linear-gradient(90deg,#000,hsl(${S.h},${S.s * 100}%,50%),#fff)`, () => S.l, v => { S.l = v; }, pct, n => n / 100, { color: true });
    const recentRow = el('div', 'chips pRecent'); cb.append(recentRow);
    H(() => { recentRow.replaceChildren(...this.recent.map(hx => { const b = btn('', () => { this.setFromLook({ Color: K.hexToRgb(hx) }, { color: true }); this.paint({ color: true }, 'Color ' + hx.toUpperCase()); }, 'chip', hx.toUpperCase()); b.style.background = hx; return b; })); });
    const liveB = btn('LIVE', () => { S.live = !S.live; this.refresh(true); }, '', 'LIVE: the selection changes while you pick'), pickB = btn('PICK FROM PART', () => this.togglePick(), '', 'Eyedropper: click a part in the view to take its colour, material, transparency, reflectance and shadow');
    cb.append(row(null, btn('APPLY', () => this.paint(ALL, 'Apply look', true), 'pri', 'Paint the selection with everything here'), liveB, pickB));
    L(() => { liveB.classList.toggle('on', S.live); pickB.classList.toggle('on', this.picking); });

    // MATERIAL: every material as a brick in the current colour
    const mb = K.section(host, 'MATERIAL');
    const grid = el('div', 'pMats'); grid.dataset.q = 'mat'; mb.append(grid);
    const cells = MATERIALS.map(m => { const c = el('button', 'pMat'), img = el('img'); img.alt = ''; c.append(img, el('span', null, m.toUpperCase())); c.title = m; c.onclick = () => { S.Material = m; this.paint({ material: true }, 'Material ' + m); }; grid.append(c); return [m, c, img]; });
    let brickKey = '';
    H(() => { const col = this.color(), k = col.join(','); for (const [m, c, img] of cells) { c.classList.toggle('on', m === S.Material); if (k !== brickKey) img.src = brick(m, col); } brickKey = k; });
    L(() => { for (const [m, c] of cells) c.classList.toggle('on', m === S.Material); });
    slider(mb, 'T', () => `linear-gradient(90deg,${K.rgbToHex(this.color())},var(--bg))`, () => S.Transparency, v => { S.Transparency = Math.round(v * 100) / 100; }, v => v.toFixed(2), n => n, { transparency: true });
    slider(mb, 'R', () => 'linear-gradient(90deg,#07080a,#fff)', () => S.Reflectance, v => { S.Reflectance = Math.round(v * 100) / 100; }, v => v.toFixed(2), n => n, { reflectance: true });
    mb.append(el('div', 'note', 'T = TRANSPARENCY   R = REFLECTANCE'));
    const shB = btn('CASTS SHADOW', () => { S.CastShadow = !S.CastShadow; this.paint({ castShadow: true }, 'Cast shadow ' + (S.CastShadow ? 'on' : 'off')); }, '');
    mb.append(row('SHADOW', shB)); L(() => shB.classList.toggle('on', S.CastShadow));
    // HOUSE TEXTURES: Bloxburg-style surfaces = Roblox MaterialVariants (the part keeps its colour; the material becomes the variant's base)
    const hb = K.section(host, 'HOUSE TEXTURES'), hg = el('div', 'pMats');
    hg.append(...HTEX_NAMES.map(v => { const c = el('button', 'pMat'), img = el('img'); img.src = htexPNG(v, 'color'); img.alt = ''; c.append(img, el('span', null, v.toUpperCase())); c.title = `${v}: MaterialVariant on ${htexBase(v)}`; c.onclick = () => this.variant(v); return c; }));
    hb.append(hg, row(null, btn('NO TEXTURE', () => this.variant(null), 'sm', 'Back to the plain Roblox material')), el('div', 'note', 'Exports as MaterialVariants (folder RoUltiMaterials; SEND TO STUDIO puts them in MaterialService). Upload the pictures in Studio: HOUSE > TEXTURES PNG.'));

    // MORE: shade variety, select by look, replace everywhere, gradient
    const more = K.section(host, 'MORE'), V = this.vary;
    const vBs = [0.05, 0.1, 0.2].map(v => [v, btn(Math.round(v * 100) + '%', () => { V.strength = v; this.refresh(true); })]);
    more.append(row('VARIETY', ...vBs.map(x => x[1])));
    const chBs = [['h', 'HUE'], ['s', 'SAT'], ['l', 'LIGHT']].map(([k, l]) => [k, btn(l, () => { V.which[k] = !V.which[k]; this.refresh(true); })]);
    more.append(row('CHANGE', ...chBs.map(x => x[1]), btn('VARY SHADES', () => {
      if (!V.which.h && !V.which.s && !V.which.l) return this.app.status('Turn on at least one of HUE / SAT / LIGHT');
      this.paintEach(this.sel().map(n => [n, varied(n.props.Color, V.strength, V.which)]), 'Vary shades');
    }, 'sm pri')));
    L(() => { for (const [v, b] of vBs) b.classList.toggle('on', V.strength === v); for (const [k, b] of chBs) b.classList.toggle('on', V.which[k]); });
    more.append(row('SELECT', btn('SAME COLOR', () => this.selectSame('color')), btn('SAME MATERIAL', () => this.selectSame('material')), btn('SAME BOTH', () => this.selectSame('both'))));
    const rBs = [['color', 'COLOR'], ['material', 'MATERIAL'], ['both', 'BOTH']].map(([k, l]) => [k, btn(l, () => { this.rep = k; this.refresh(true); })]);
    more.append(row('REPLACE', ...rBs.map(x => x[1])));
    more.append(row(null, btn("REPLACE SELECTED PART'S LOOK EVERYWHERE", () => {
      const first = this.sel()[0]; if (!first) return this.app.status('Select one part that has the look to replace');
      const from = structuredClone(first.props), to = this.look(), f = this.rep === 'color' ? { color: true } : this.rep === 'material' ? { material: true } : { color: true, material: true };
      const hits = [...this.doc.walk()].filter(n => this.doc.isPart(n) && matches(n.props, from, this.rep));
      this.doc.run('Replace look', () => { for (const n of hits) this.write(n, to, f); this.unlink(hits); });
      this.app.status(`Replaced on ${hits.length} part(s) in the map`);
    })));
    L(() => { for (const [k, b] of rBs) b.classList.toggle('on', this.rep === k); });
    const gSw = el('span', 'pSw');
    more.append(row('GRADIENT', gSw, btn('START = CURRENT', () => { this.gradStart = this.color(); gSw.style.background = K.rgbToHex(this.gradStart); this.app.status('Gradient start set. Pick the end colour, then PAINT'); }),
      btn('PAINT', () => { if (!this.gradStart) return this.app.status('Press START = CURRENT first (with the start colour picked)'); this.paintEach(gradient(this.sel(), this.gradStart, this.color()), 'Gradient'); }, 'sm pri')));
    more.append(el('div', 'note', "VARIETY: random small shade changes on the selection. SELECT: every part in the map with the current pick's look. REPLACE: select a part; every part with its look gets the current pick. GRADIENT: start colour to the current colour along the selection's longest side."));

    // SWATCHES (kept in this browser for every forge)
    const swb = K.section(host, 'SWATCHES');
    const addSw = k => { const sw = store.get('roultiSwatches', []); sw.push({ k, c: K.rgbToHex(this.color()), m: S.Material }); store.set('roultiSwatches', sw); this.refresh(true); this.app.status('Swatch saved (' + k + ')'); };
    swb.append(row('SAVE', btn('COLOR', () => addSw('color')), btn('MATERIAL', () => addSw('material')), btn('BOTH', () => addSw('both'))));
    const swGrid = el('div', 'pSwatches'); swb.append(swGrid, el('div', 'note', 'Click a swatch to use it (paints the selection). Right-click to delete.'));
    H(() => {
      swGrid.replaceChildren(...store.get('roultiSwatches', []).map((s, i) => {
        const c = el('button', 'pSwatch' + (s.k === 'both' ? ' both' : '')), col = K.hexToRgb(s.c);
        if (s.k === 'color') { const f = el('span'); f.style.background = s.c; c.append(f); } else { const img = el('img'); img.src = brick(s.m, s.k === 'both' ? col : [190, 190, 190]); c.append(img); }
        c.title = s.k === 'color' ? s.c.toUpperCase() : s.k === 'material' ? s.m : `${s.c.toUpperCase()} ${s.m}`;
        c.onclick = () => { const f = s.k === 'color' ? { color: true } : s.k === 'material' ? { material: true } : { color: true, material: true }; this.setFromLook({ Color: col, Material: s.m }, f); this.paint(f, 'Swatch'); };
        c.oncontextmenu = e => { e.preventDefault(); const sw = store.get('roultiSwatches', []); sw.splice(i, 1); store.set('roultiSwatches', sw); this.refresh(true); };
        return c;
      }));
    });

    // PALETTES: named rock + top colour sets; they join every PALETTE row (BLOXY, ROCKS, CLIFF, CAP...)
    const pals = () => store.get('roultiPalettes', []), savePals = L => { store.set('roultiPalettes', L); setCustomPalettes(L); this.refresh(true); const TR = this.app.terrain; if (TR) { TR.sig = []; TR.sync(); } this.app.tools?.name && this.app.tools.render(); };
    const palBox = el('div', 'pPals'); palBox.dataset.q = 'pals';
    swb.append(el('div', 'cap', 'PALETTES'), row(null, btn('+ NEW PALETTE', () => {
      const n = (prompt('Palette name') || '').trim().toUpperCase().replace(/[^\w -]/g, ''); if (!n) return;
      if (pals().some(P => P.n === n) || ['MOSSY', 'AUTUMN', 'SNOWY', 'DESERT', 'DARK'].includes(n)) return this.app.status('That name is taken');
      savePals([...pals(), { n, rock: [[this.color(), S.Material]], top: [[this.color(), S.Material]] }]); this.app.status(`Palette ${n}: pick colours, then + ROCK / + TOP`);
    }, 'pri')), palBox, el('div', 'note', 'Pick a colour + material (or click a swatch), then + ROCK or + TOP adds it. Right-click a colour to drop it. Rock shades mix at random; the first TOP material is the cap material.'));
    H(() => {
      palBox.replaceChildren(...pals().map((P, i) => {
        const chips = key => P[key].map(([c, m], k) => { const b = el('button', 'pSw'); b.style.background = K.rgbToHex(c); b.title = `${K.rgbToHex(c).toUpperCase()} ${m}`; b.oncontextmenu = e => { e.preventDefault(); if (P[key].length < 2) return this.app.status('A palette needs one colour each'); const L = pals(); L[i][key].splice(k, 1); savePals(L); }; return b; });
        const add = key => btn('+ ' + (key === 'rock' ? 'ROCK' : 'TOP'), () => { const L = pals(); L[i][key].push([this.color(), S.Material]); savePals(L); }, 'sm', 'Add the current colour + material');
        const r = el('div', 'pPal'); r.append(row(P.n, btn('DELETE', () => { if (confirm('Delete palette ' + P.n + '?')) savePals(pals().filter((_, k) => k !== i)); }, 'sm warn')), row('ROCK', ...chips('rock'), add('rock')), row('TOP', ...chips('top'), add('top')));
        return r;
      }));
    });
    setCustomPalettes(pals());

    // GLOBAL MATERIALS
    const gb = K.section(host, 'GLOBAL MATERIALS');
    gb.append(el('div', 'note', `A global is a named look saved in the map (${GFOLDER}, same as UltiBuild in Studio). Parts you ASSIGN follow it: EDIT the global and every linked part changes.`));
    gb.append(row(null, btn('+ NEW FROM CURRENT', () => {
      let g; this.doc.run('New global material', () => { g = this.doc.add({ c: 'Configuration', n: 'Global ' + (this.globals().length + 1), a: { Id: crypto.randomUUID().toUpperCase() } }, this.gfolder(true)); this.setGlobalLook(g, this.look()); });
      this.app.status(`Created ${g.name}. Select parts and press ASSIGN`); this.refresh(true);
    }, 'pri')));
    const gList = el('div', 'pGlobals'); gb.append(gList);
    H(() => {
      gList.replaceChildren(...this.globals().map(g => {
        const lk = this.globalLook(g), on = S.target === g.id, r = el('div', 'pGlobal' + (on ? ' on' : ''));
        const img = el('img'); img.src = brick(lk.Material, lk.Color);
        const name = Object.assign(el('input'), { type: 'text', value: g.name }); name.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') name.blur(); };
        name.onchange = () => { if (name.value.trim() && name.value !== g.name) this.doc.run('Rename global', () => this.doc.set(g, 'name', name.value.trim())); };
        const info = el('div', 'note', `${this.linked(g).length} PARTS  //  ${hexOf(lk.Color)}  //  ${lk.Material.toUpperCase()}`);
        const del = btn(this.armed === g.id ? 'SURE?' : 'DELETE', () => {
          if (this.armed !== g.id) { this.armed = g.id; this.refresh(true); setTimeout(() => { if (this.armed === g.id) { this.armed = null; this.refresh(true); } }, 3000); return; }
          this.armed = null; const parts = this.linked(g);
          this.doc.run('Delete ' + g.name, () => { this.unlink(parts); this.doc.remove(g); }); if (on) S.target = null;
          this.app.status(`Deleted ${g.name}; its ${parts.length} part(s) keep their look`); this.refresh(true);
        }, 'sm warn');
        const edit = btn('EDIT', () => { if (on) { S.target = null; this.app.status('Back to painting the selection'); } else { S.target = g.id; this.setFromLook(lk); this.app.status(`Editing ${g.name}: every change updates all linked parts`); } this.refresh(true); }, 'sm' + (on ? ' on' : ''));
        const acts = el('div', 'row');
        acts.append(btn('ASSIGN', () => { const parts = this.sel(); if (!parts.length) return this.app.status('Select parts to link to ' + g.name); this.doc.run('Assign ' + g.name, () => this.link(parts, g)); this.app.status(`${parts.length} part(s) now follow ${g.name}`); this.refresh(true); }),
          btn('SELECT', () => this.app.select(this.linked(g))), edit,
          btn('UNLINK', () => { const parts = this.sel(); this.doc.run('Unlink', () => this.unlink(parts)); this.app.status(`Unlinked ${parts.length} selected part(s); they keep their look`); this.refresh(true); }), del);
        const right = el('div', 'pGRight'); right.append(name, info, acts); r.append(img, right); return r;
      }));
    });
    this.refresh(true);
  }
}
