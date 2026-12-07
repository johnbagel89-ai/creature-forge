// P1 building tools (UltiBuild ported to the web).
// CLICK tools (WALL, TILE, WINDOWS, CUT, JOIN, PAINT, MEASURE) take the left click in the 3D view.
// SELECTION tools (ROOF, BEVEL, REPEAT, MIRROR, SIZES) work on the current selection: blue ghosts preview, APPLY (or Enter) builds.
// Every action is one undo step. Maths lives in build.js.
import * as THREE from 'three';
import { MATERIALS } from './materials.js';
import { Doc } from './doc.js';
import { cfToMatrix, matrixToCF, LIGHT_DEF } from './view.js';
import { FX_DEF, FX_PRESETS } from './postfx.js';
import * as M from './build.js';
import { setBoxIcon, iconKey, showPane, icon } from '../../shared/forge-ui.js';
import { TMATS, TMAT_NAMES, BIOMES, SHAPES, SCATTER_KINDS, WATER, newData, brush, ramp, stamp, autoPaint, heightmap, carve, scatterSpots, prop, heightAt, BLOXY_DEF, bloxyOpts } from './terrain.js';
import { GEN, PRESETS, BASES, MASKS, EDGES, presetKind, runGen, surprise, paintLayers, wetness, leavesOf, rng } from './terragen.js';
import { PALETTES, CAPS, rockCluster, waterLayers, zNudge, part as studioPart, capPlate, cliffStack, CLIFF_DEF, mossStroke, MOSS_MAX, SPAM, SPAM_DEF, hiddenParts } from './studio.js';
import { LIB_TOOLS } from './library.js';
import { HOUSE_TOOLS, dragBuild } from './house.js';
import { PLAY_TOOLS } from './play.js';
import { STARTERS, KINDS, ROWS, COLOR_KEYS, makeDecor, DecorPreview, library, saveRecipe, dropRecipe, recipe, decorNames, grow, reach, SKEL } from './decor.js';

const $ = id => document.getElementById(id);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const hex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const shade = (c, k) => c.map(v => Math.round(Math.min(255, v * k)));
const fmt = v => +(+v).toFixed(2);
const clamp01 = v => Math.max(0, Math.min(1, v));
const RED = 0xff5a4e;
const isBlock = n => n.props.Shape === 'Block' && n.cls !== 'MeshPart' && n.cls !== 'TrussPart';
const inModelWith = (n, attr) => { for (let p = n.parent; p; p = p.parent) if (p.attrs?.[attr]) return true; return false; };
const GLASS = { Color: [170, 205, 230], Material: 'Glass', Transparency: 0.6 };
function btn(label, fn, cls = 'sm', title = '') { const b = Object.assign(document.createElement('button'), { textContent: label, className: cls, title }); b.onclick = fn; return b; }
// Apply a THREE.Matrix4 to every part in a JSON tree (copies made by REPEAT / WINDOWS).
function xform(j, mat) { if (j.p?.CFrame) j.p.CFrame = matrixToCF(mat.clone().multiply(cfToMatrix(j.p.CFrame))); (j.k || []).forEach(k => xform(k, mat)); return j; }
const jsonParts = j => [...(j.p?.CFrame && j.p.Size ? [j.p] : []), ...(j.k || []).flatMap(jsonParts)];
function mirrorJSON(j, o, m) { if (j.p?.CFrame && j.p.Size) Object.assign(j.p, M.mirrorPart(j.p, o, m)); (j.k || []).forEach(k => mirrorJSON(k, o, m)); return j; }

// TERRAIN > BLOXY presets (here: TOOLS below reads them; the settings default is terrain.js BLOXY_DEF)
const BLOXY_PRESETS = { // name -> height-map preset + part settings
  'MOSSY COAST': { gen: 'MEADOW', st: {} },
  'HIGHLAND CLIFFS': { gen: 'HIGHLANDS', st: { cap: 'inset', step: 6, rot: 10, cliff: 2, layers: 2 } },
  'AUTUMN VALE': { gen: 'AUTUMN', st: { palette: 'AUTUMN', step: 3, cell: 14, messy: 1 } },
  'SNOW PEAKS': { gen: 'ALPINE', st: { palette: 'SNOWY', cap: 'over', step: 8, cell: 20, rot: 12, cliff: 3 } },
  'DESERT MESA': { gen: 'MESA', st: { palette: 'DESERT', cap: 'none', step: 6, cell: 20, rot: 5, layers: 3 } },
  'DARK ISLES': { gen: 'ISLANDS', st: { palette: 'DARK', cap: 'inset', rot: 14 } },
};
const TOOLS = {
  // ---------------- click tools
  wall: dragBuild({
    title: 'WALL', clicks: true,
    help: 'WALL: drag to draw a wall (or click a start, click the end). The next wall starts at its end. Right-click or Esc ends the chain. Ctrl = straight, Shift = off the grid.',
    s: { h: 8, t: 1, look: { Color: [214, 214, 208], Material: 'SmoothPlastic' } },
    ui(T, s) { T.chips('HEIGHT', s, 'h', [4, 8, 10, 12, 16], null, true); T.chips('THICK', s, 't', [0.5, 1, 2], null, true); T.look('LOOK', s.look); T.note('Corners join with seamless wedges. Walls go in the Walls folder.'); },
    point(T, s, e) {
      const st = T.st; let p;
      if (st.y === undefined) { // first point: on the surface under the mouse (a wall side = that wall's base), else the ground
        const h = T.pick(e);
        const y = !h ? 0 : h.normal.y > 0.7 ? h.point.y : h.F.p.y - (Math.abs(h.F.X.y) * h.F.s[0] + Math.abs(h.F.Y.y) * h.F.s[1] + Math.abs(h.F.Z.y) * h.F.s[2]) / 2;
        p = T.ground(e, y);
      } else p = T.ground(e, st.y);
      if (!p) return null;
      T.snap(p, e);
      if (e.ctrlKey && st.last) { if (Math.abs(p.x - st.last.x) > Math.abs(p.z - st.last.z)) p.z = st.last.z; else p.x = st.last.x; }
      return p;
    },
    piece(a, b, s) {
      const d = b.clone().sub(a); d.y = 0; const L = d.length(); if (L < 0.05) return null;
      const X = d.divideScalar(L), Y = V(0, 1, 0);
      return M.piece('Block', [L, s.h, s.t], M.cf(a.clone().add(b).multiplyScalar(0.5).setY(a.y + s.h / 2), X, Y, X.clone().cross(Y)));
    },
    hover(T, s, e) {
      const p = this.point(T, s, e); if (!p) return;
      const q = T.st.last && this.piece(T.st.last, p, s);
      T.view.ghost([T.dot(p), ...(q ? [q] : [])]);
      if (q) T.app.status(`WALL ${fmt(q.Size[0])} studs · click to place · right-click ends`);
    },
    click(T, s, e) {
      const p = this.point(T, s, e); if (!p) return; const st = T.st;
      if (!st.last) { Object.assign(st, { last: p, first: p.clone(), y: p.y, walls: [] }); return T.app.status('WALL: click the end point'); }
      const q = this.piece(st.last, p, s); if (!q) return;
      const closes = st.walls.length >= 2 && p.distanceTo(st.first) < 0.05, look = { ...s.look, Color: s.look.Color.slice() };
      T.doc.run('Wall', () => {
        const folder = T.folder('Walls'), prev = st.walls.length ? T.doc.get(st.walls.at(-1)) : null;
        if (prev) { const A = M.frameOf(prev), Q = M.frameOfPiece(q); Q.q = q; if (Math.abs(A.X.dot(Q.X)) < 0.999) T.joinApply(M.joinPlan(A, A.X.clone(), Q, Q.X.clone().negate(), 'wedge'), look, folder); }
        const node = T.addPart(folder, 'Wall', q, look); st.walls.push(node.id);
        const first = closes && T.doc.get(st.walls[0]);
        if (first) { const A = M.frameOf(node), F = M.frameOf(first); if (Math.abs(A.X.dot(F.X)) < 0.999) T.joinApply(M.joinPlan(A, A.X.clone(), F, F.X.clone().negate(), 'wedge'), look, folder); }
      });
      if (closes) { T.st = {}; T.view.ghost([]); T.app.status('Loop closed. Click to start a new wall'); } else st.last = p;
    },
    cancel(T) { if (!T.st.last) return false; T.st = {}; T.view.ghost([]); T.app.status('Chain ended. Click to start a new wall'); return true; },
  }, 'last'),

  tile: {
    title: 'TILE', clicks: true,
    help: 'TILE: hover a face of a block part (floor, wall, roof) and click to cover it with tiles.',
    s: { size: 2, gap: 0.1, pattern: 'grid', look: { Color: [202, 203, 209], Material: 'CeramicTiles' } },
    ui(T, s) { T.chips('SIZE', s, 'size', [1, 2, 4], null, true); T.chips('GAP', s, 'gap', [0, 0.1, 0.2], null, true); T.chips('PATTERN', s, 'pattern', ['grid', 'brick', 'checker'], ['GRID', 'BRICK', 'CHECKER']); T.look('LOOK', s.look); T.note('Tiles sit just above the face. CHECKER uses a darker second shade. Up to 3000 tiles a click.'); },
    plan(T, s, e) {
      const h = T.pick(e, n => !inModelWith(n, 'UltiBuildTiles')); if (!h) return null;
      if (!isBlock(h.node)) return { err: 'Tiles go on block parts' };
      const i = M.faceAxis(h.F, h.normal); if (i < 0) return { err: 'Hover a flat face' };
      const ax = M.axesOf(h.F), sign = Math.sign(ax[i].dot(h.normal)), [ui, vi] = [0, 1, 2].filter(k => k !== i);
      const U = h.F.s[ui], Vv = h.F.s[vi], base = h.F.p.clone().addScaledVector(ax[i], sign * (h.F.s[i] / 2 + 0.07));
      const tiles = M.tileLayout(U, Vv, s.size, s.gap, s.pattern).map(([cu, cv, su, sv, sh]) => {
        const size = []; size[i] = 0.1; size[ui] = su; size[vi] = sv;
        return { q: M.piece('Block', size, M.cf(base.clone().addScaledVector(ax[ui], cu).addScaledVector(ax[vi], cv), h.F.X, h.F.Y, h.F.Z)), sh };
      });
      return { h, tiles, U, Vv };
    },
    hover(T, s, e) { const p = this.plan(T, s, e); T.view.ghost(p?.tiles ? p.tiles.slice(0, 600).map(t => t.q) : []); if (p) T.app.status(p.err || `${fmt(p.U)} x ${fmt(p.Vv)} STUDS // ${p.tiles.length} TILES · click to tile`); },
    click(T, s, e) {
      const p = this.plan(T, s, e); if (!p || p.err) return;
      if (p.tiles.length > 3000) return T.app.status(`${p.tiles.length} tiles is too many: use bigger tiles (max 3000)`);
      const dark = shade(s.look.Color, 0.82);
      T.doc.run('Tiles', () => { const m = T.doc.add({ c: 'Model', n: 'Tiles', a: { UltiBuildTiles: true } }, p.h.node.parent); for (const t of p.tiles) T.addPart(m, 'Tile', t.q, { ...s.look, Color: t.sh ? dark : s.look.Color.slice() }); });
      T.view.ghost([]); T.app.status(`${p.tiles.length} tiles placed`);
    },
  },

  windows: {
    title: 'WINDOWS', clicks: true,
    help: 'WINDOWS: hover the side of a wall (a block part) and click. Holes are cut and windows set in them.',
    s: { src: 'simple', w: 3, h: 4, cols: 0, rows: 0, spacing: 2, margin: 1, fit: false, flip: false, look: { Color: [55, 58, 64], Material: 'Metal' } },
    ui(T, s) {
      T.chips('WINDOW', s, 'src', ['simple', 'sel'], ['SIMPLE', 'FROM SELECTION']);
      if (s.src === 'simple') { T.num('WIDTH', s, 'w', 0.5); T.num('HEIGHT', s, 'h', 0.5); T.look('FRAME', s.look); T.chips('SIZE', s, 'fit', [false, true], ['KEEP', 'FIT WALL']); }
      else { T.buttons(['USE SELECTION', () => this.grab(T, s)]); T.note(s.tpl ? `Using ${s.tpl.name}: ${fmt(s.tpl.w)} x ${fmt(s.tpl.h)} studs. Its thin side goes into the wall.` : 'Select your window model, then press USE SELECTION.'); T.chips('FACING', s, 'flip', [false, true], ['AS MODELLED', 'FLIP']); }
      T.chips('COLS', s, 'cols', [0, 1, 2, 3, 4], ['AUTO', '1', '2', '3', '4'], true); T.chips('ROWS', s, 'rows', [0, 1, 2, 3], ['AUTO', '1', '2', '3'], true);
      T.num('SPACING', s, 'spacing', 0); T.num('MARGIN', s, 'margin', 0);
    },
    grab(T, s) { // template = the selection; its thinnest flat side is its depth (goes into the wall), up stays up
      const top = T.doc.topmost(T.app.selected()), parts = T.doc.partsUnder(top); if (!parts.length) return T.app.status('Select your window model first');
      const b = T.view.bounds(parts), c = b.getCenter(V()), z = b.getSize(V()), alongZ = z.z <= z.x;
      const X = alongZ ? V(1, 0, 0) : V(0, 0, 1), Y = V(0, 1, 0), Z = X.clone().cross(Y);
      s.tpl = { name: top[0].name, json: top.map(n => T.doc.toJSON(n)), inv: new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(c).invert(), w: alongZ ? z.x : z.z, h: z.y };
      T.render(); T.app.status(`Window: ${s.tpl.name}. Now hover a wall`);
    },
    plan(T, s, e) {
      const h = T.pick(e, n => !inModelWith(n, 'RoUltiWindows')); if (!h) return null;
      if (!isBlock(h.node)) return { err: 'Hover a wall (a block part)' };
      const i = M.faceAxis(h.F, h.normal); if (i < 0 || Math.abs(h.normal.y) > 0.5) return { err: 'Hover the SIDE of a wall' };
      const simple = s.src === 'simple'; if (!simple && !s.tpl) return { err: 'Select your window model and press USE SELECTION' };
      const ax = M.axesOf(h.F), [o1, o2] = [0, 1, 2].filter(k => k !== i), vi = Math.abs(ax[o1].y) > Math.abs(ax[o2].y) ? o1 : o2, ui = o1 === vi ? o2 : o1;
      const g = M.windowGrid(h.F.s[ui], h.F.s[vi], simple ? s.w : s.tpl.w, simple ? s.h : s.tpl.h, s.cols, s.rows, s.spacing, s.margin, simple && s.fit);
      if (!g) return { err: 'No window fits on this wall with these settings' };
      const D = h.F.s[i], up = ax[vi].clone().multiplyScalar(Math.sign(ax[vi].y) || 1);
      let right = ax[ui].clone(); if (right.clone().cross(up).dot(h.normal) < 0) right.negate(); // window front faces out of the hovered side
      const holes = g.cells.map(([x, y]) => { const lo = [], hi = []; lo[ui] = x - g.w / 2; hi[ui] = x + g.w / 2; lo[vi] = y - g.h / 2; hi[vi] = y + g.h / 2; lo[i] = -D / 2 - 1; hi[i] = D / 2 + 1; return { lo, hi }; });
      const centres = g.cells.map(([x, y]) => h.F.p.clone().addScaledVector(ax[ui], x).addScaledVector(ax[vi], y));
      return { h, g, D, up, right, holes, centres, simple };
    },
    windowsOf(s, p) { // simple windows: a frame of 4 bars + a glass pane, as pieces with their look
      const out = [], b = Math.min(0.4, p.g.w / 4, p.g.h / 4), N = p.right.clone().cross(p.up);
      for (const c of p.centres) {
        const F = { p: c, X: p.right, Y: p.up, Z: N }, w = p.g.w, h = p.g.h, D = p.D;
        for (const sy of [-1, 1]) out.push({ ...M.place(F, M.box([w, b, D], V(0, sy * (h / 2 - b / 2), 0))), look: 'frame' });
        for (const sx of [-1, 1]) out.push({ ...M.place(F, M.box([b, h - 2 * b, D], V(sx * (w / 2 - b / 2), 0, 0))), look: 'frame' });
        out.push({ ...M.place(F, M.box([w - 2 * b, h - 2 * b, 0.2], V())), look: 'glass' });
      }
      return out;
    },
    tplMats(s, p) { return p.centres.map(c => { let X = p.right.clone(), Z = X.clone().cross(p.up); if (s.flip) { X.negate(); Z.negate(); } return new THREE.Matrix4().makeBasis(X, p.up, Z).setPosition(c).multiply(s.tpl.inv); }); },
    hover(T, s, e) {
      const p = this.plan(T, s, e); if (!p || p.err) { T.view.ghost([]); if (p) T.app.status(p.err); return; }
      const holes = p.holes.map(hb => ({ ...M.place(p.h.F, M.box(hb.hi.map((v, k) => v - hb.lo[k]), V(...hb.lo.map((v, k) => (v + hb.hi[k]) / 2)))), tint: RED }));
      const wins = p.simple ? this.windowsOf(s, p) : this.tplMats(s, p).flatMap(mat => s.tpl.json.flatMap(jsonParts).map(q => ({ Shape: q.Shape || 'Block', Size: q.Size, CFrame: matrixToCF(mat.clone().multiply(cfToMatrix(q.CFrame))) })));
      T.view.ghost([...holes, ...wins]); T.app.status(`${p.g.cols} x ${p.g.rows} WINDOWS · click to cut them in`);
    },
    click(T, s, e) {
      const p = this.plan(T, s, e); if (!p || p.err) return;
      T.doc.run('Windows', () => {
        T.replace(p.h.node, M.cutPieces(p.h.F, p.holes));
        const m = T.doc.add({ c: 'Model', n: 'Windows', a: { RoUltiWindows: true } }, p.h.node.parent);
        if (p.simple) for (const q of this.windowsOf(s, p)) T.addPart(m, q.look === 'glass' ? 'Glass' : 'Frame', q, q.look === 'glass' ? GLASS : s.look);
        else for (const mat of this.tplMats(s, p)) for (const j of s.tpl.json) T.doc.add(xform(Doc.reid(structuredClone(j)), mat), m);
      });
      T.view.ghost([]); T.app.status(`${p.centres.length} windows cut in. Undo = Ctrl+Z`);
    },
  },

  cut: {
    title: 'CUT', clicks: true,
    help: 'CUT: click the HOLE part first (it shows red), then click block parts to cut the hole out of them.',
    s: { after: 'keep' },
    ui(T, s) { const H = T.st.hole && T.doc.get(T.st.hole); T.note(H ? `HOLE: ${H.name}. Click parts to cut.` : 'Click the part that is the hole.'); T.chips('HOLE AFTER', s, 'after', ['keep', 'delete'], ['KEEP', 'DELETE']); T.buttons(['NEW HOLE', () => { T.st.hole = null; T.render(); this.show(T); }]); },
    open(T) { const sel = T.doc.partsUnder(T.app.selected()); if (sel.length === 1) T.st.hole = sel[0].id; },
    show(T, extra = []) { const H = T.st.hole && T.doc.get(T.st.hole); T.view.ghost([...(H ? [{ ...M.piece(H.props.Shape, H.props.Size, H.props.CFrame), tint: RED }] : []), ...extra]); },
    hover(T) { this.show(T); },
    click(T, s, e) {
      const H = T.st.hole && T.doc.get(T.st.hole), h = T.pick(e, n => n !== H); if (!h) return;
      if (!H) { T.st.hole = h.node.id; T.render(); this.show(T); return T.app.status(`Hole: ${h.node.name}. Now click parts to cut`); }
      if (!isBlock(h.node)) return T.app.status('CUT works on block parts');
      const hb = M.holeBox(h.F, M.frameOf(H)); if (!hb) return T.app.status('The hole is turned against that part: line them up first');
      const ps = M.cutPieces(h.F, [hb]);
      if (ps.length === 1 && ps[0].Size.every((v, k) => Math.abs(v - h.F.s[k]) < 1e-3)) return T.app.status('The hole does not touch that part');
      T.doc.run('Cut', () => { if (ps.length) T.replace(h.node, ps); else T.doc.remove(h.node); if (s.after === 'delete') T.doc.remove(H); });
      if (s.after === 'delete') { T.st.hole = null; T.render(); }
      this.show(T); T.app.status(`Cut: ${ps.length} pieces left`);
    },
  },

  join: {
    title: 'JOIN', clicks: true,
    help: 'JOIN: click a face of a block part, then a face of another. Facing faces close the gap; a corner joins seamlessly.',
    s: { mode: 'wedge' },
    ui(T, s) { T.chips('CORNER', s, 'mode', ['wedge', 'outer'], ['SEAMLESS WEDGE', 'OUTER']); T.note('SEAMLESS: both parts stop at the inside corner and wedges fill the outside. OUTER: both stretch to the outside corner.'); },
    hover(T, s, e) {
      const A = T.st.a && T.doc.get(T.st.a.id), h = T.pick(e);
      T.view.ghost([...(A ? [{ ...M.piece('Block', A.props.Size, A.props.CFrame), tint: RED }] : []), ...(h && h.node !== A ? [M.piece(h.node.props.Shape, h.node.props.Size, h.node.props.CFrame)] : [])]);
    },
    click(T, s, e) {
      const h = T.pick(e); if (!h) return;
      if (!isBlock(h.node) || M.faceAxis(h.F, h.normal) < 0) return T.app.status('Pick a flat face of a block part');
      const A = T.st.a && T.doc.get(T.st.a.id);
      if (!A) { T.st.a = { id: h.node.id, n: h.normal.clone() }; return T.app.status('Now click a face on the other part'); }
      const plan = M.joinPlan(M.frameOf(A), T.st.a.n, h.F, h.normal, s.mode); if (plan.err) return T.app.status(plan.err);
      T.doc.run('Join', () => T.joinApply(plan, T.styleOf(A), A.parent));
      T.st.a = null; T.app.status(`Joined (${plan.kind}). Click a face to join again`);
    },
    cancel(T) { if (!T.st.a) return false; T.st.a = null; T.view.ghost([]); T.app.status('JOIN: click a face'); return true; },
  },

  paint: {
    title: 'PAINT', clicks: true,
    help: 'PAINT: click parts to paint them with the COLOR + MATERIAL panel\'s look. Alt+click takes a part\'s look into the panel. APPLY paints the selection.',
    s: { what: 'both' },
    ui(T, s) {
      T.chips('PAINT', s, 'what', ['both', 'color', 'material'], ['ALL', 'COLOUR', 'MATERIAL']);
      T.buttons(['APPLY TO SELECTION', () => this.apply(T, s), 'sm pri'], ['SELECT SAME', () => T.app.paint.selectSame(s.what)]);
      T.buttons(['OPEN COLOR + MATERIAL', () => T.app.paint.show('color')]);
      T.note('Colour, material, T / R and shadow come from the COLOR + MATERIAL panel. ALL = every one of them.');
    },
    fields(s) { return s.what === 'color' ? { color: true } : s.what === 'material' ? { material: true } : { color: true, material: true, transparency: true, reflectance: true, castShadow: true }; },
    click(T, s, e) {
      const h = T.pick(e); if (!h) return;
      if (e.altKey) return T.app.paint.pickFrom(h.node);
      T.app.paint.paintParts([h.node], this.fields(s), 'Paint');
    },
    apply(T, s) { T.app.paint.paintParts(T.doc.partsUnder(T.app.selected()), this.fields(s), 'Paint'); },
  },

  measure: {
    title: 'MEASURE', clicks: true,
    help: 'MEASURE: click a point, then another. Points snap to corners, edge middles and face centres. Nothing is added to the map.',
    s: { snap: true },
    ui(T, s) { T.chips('SNAP', s, 'snap', [true, false], ['ON', 'OFF']); T.buttons(['CLEAR', () => T.clearMeasures()]); T.note('Measurements stay until CLEAR.'); },
    point(T, s, e) {
      const h = T.pick(e); if (!h) { const g = T.ground(e, 0); return g && T.snap(g, e); }
      if (!s.snap) return h.point.clone();
      const r = T.view.el.getBoundingClientRect(); let best = null, bd = 14;
      for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) for (const c of [-1, 0, 1]) {
        if (!a && !b && !c) continue;
        const w = M.toWorld(h.F, V(a * h.F.s[0] / 2, b * h.F.s[1] / 2, c * h.F.s[2] / 2)), v = w.clone().project(T.view.cam);
        const d = Math.hypot(r.left + (v.x + 1) / 2 * r.width - e.clientX, r.top + (1 - v.y) / 2 * r.height - e.clientY);
        if (d < bd) { bd = d; best = w; }
      }
      return best || h.point.clone();
    },
    hover(T, s, e) {
      const p = this.point(T, s, e); if (!p) return;
      T.view.ghost([T.dot(p)]);
      if (T.st.a) { T.line(T.st.a, p); const d = p.clone().sub(T.st.a); T.app.status(`${fmt(d.length())} studs · X ${fmt(d.x)} Y ${fmt(d.y)} Z ${fmt(d.z)}`); }
    },
    click(T, s, e) {
      const p = this.point(T, s, e); if (!p) return;
      if (!T.st.a) { T.st.a = p; return; }
      T.addMeasure(T.st.a, p); T.st.a = null; T.line(null);
    },
    cancel(T) { if (!T.st.a) return false; T.st.a = null; T.line(null); return true; },
    close(T) { T.line(null); },
  },

  // ---------------- selection tools
  roof: {
    title: 'ROOF',
    help: 'ROOF: select the part (or parts) to roof over, pick a type, APPLY (or Enter).',
    s: { kind: 'gable', angle: 30, over: 1, thick: 1, look: { Color: [117, 64, 52], Material: 'RoofShingles' } },
    ui(T, s) {
      T.chips('TYPE', s, 'kind', ['gable', 'hip', 'shed', 'flat'], ['GABLE', 'HIP', 'SHED', 'FLAT']);
      if (s.kind === 'flat') T.chips('THICK', s, 'thick', [0.5, 1, 2], null, true); else T.chips('ANGLE', s, 'angle', [20, 30, 45, 60], null, true);
      T.chips('OVERHANG', s, 'over', [0, 0.5, 1, 2], null, true); T.look('LOOK', s.look); T.buttons(['APPLY', () => this.apply(T, s), 'sm pri']);
      T.note('One selected part: the roof follows its turn. Several: it covers their box. The ridge runs along the long side.');
    },
    footprint(T) {
      const parts = T.doc.partsUnder(T.app.selected()); if (!parts.length) return null;
      if (parts.length === 1) return M.frameOf(parts[0]);
      const b = T.view.bounds(parts); return { p: b.getCenter(V()), X: V(1, 0, 0), Y: V(0, 1, 0), Z: V(0, 0, 1), s: b.getSize(V()).toArray() };
    },
    pieces(T, s) { const F = this.footprint(T); return F && M.roofPieces(F, s.kind, s.angle, s.over, s.thick); },
    preview(T, s) { const ps = this.pieces(T, s); T.view.ghost(ps || []); if (!ps) T.app.status('ROOF: select the part (or parts) to roof over'); },
    apply(T, s) {
      const ps = this.pieces(T, s); if (!ps) return T.app.status('Select the part (or parts) to roof over');
      T.doc.run('Roof', () => { const m = T.doc.add({ c: 'Model', n: 'Roof' }, T.doc.root); for (const q of ps) T.addPart(m, 'Roof', q, s.look); });
      T.app.status(`${s.kind.toUpperCase()} roof added (${ps.length} parts)`);
    },
  },

  bevel: {
    title: 'BEVEL',
    help: 'BEVEL: select block parts, set the bevel, APPLY (or Enter). Each part becomes a Model of plain parts.',
    s: { w: 0.5, segs: 1, edges: 'vertical' },
    ui(T, s) {
      T.chips('EDGES', s, 'edges', ['vertical', 'top'], ['UPRIGHT 4', 'TOP 4']); T.chips('WIDTH', s, 'w', [0.25, 0.5, 1, 2], null, true);
      T.chips('SEGMENTS', s, 'segs', [1, 2, 3, 4, 6], ['CHAMFER', '2', '3', '4', '6']); T.buttons(['APPLY', () => this.apply(T, s), 'sm pri']);
      T.note('UPRIGHT = the 4 edges along the part\'s own Y (pillars, wall ends). TOP = the 4 edges round the top face (tables, ledges).');
    },
    parts(T) { return T.doc.partsUnder(T.app.selected()).filter(isBlock); },
    preview(T, s) { const ps = this.parts(T); T.view.ghost(ps.flatMap(n => M.bevelPieces(M.frameOf(n), s.w, s.segs, s.edges))); if (!ps.length) T.app.status('BEVEL: select block parts'); },
    apply(T, s) {
      const parts = this.parts(T); if (!parts.length) return T.app.status('Select block parts to bevel');
      const made = [];
      T.doc.run('Bevel', () => { for (const n of parts) { const ps = M.bevelPieces(M.frameOf(n), s.w, s.segs, s.edges), m = T.doc.add({ c: 'Model', n: n.name }, n.parent, n.parent.kids.indexOf(n)); T.doc.move(n, m); T.replace(n, ps); made.push(m); } });
      T.app.select(made); T.app.status(`Bevelled ${parts.length} part${parts.length > 1 ? 's' : ''}`);
    },
  },

  repeat: {
    title: 'REPEAT',
    help: 'REPEAT: select what to copy, set the pattern, APPLY (or Enter). Blue boxes show the copies.',
    s: { mode: 'line', count: 3, axis: 'X', flip: false, gap: 0, rows: 0, axis2: 'Z', angle: 360, radius: 0 },
    ui(T, s) {
      T.chips('MODE', s, 'mode', ['line', 'ring'], ['LINE / GRID', 'RING']); T.num('COPIES', s, 'count', 1, 1);
      if (s.mode === 'line') { T.chips('AXIS', s, 'axis', ['X', 'Y', 'Z']); T.chips('DIRECTION', s, 'flip', [false, true], ['+', '-']); T.num('GAP', s, 'gap', -1e9); T.num('ROWS', s, 'rows', 0, 1); if (s.rows) T.chips('ROW AXIS', s, 'axis2', ['X', 'Y', 'Z'].filter(a => a !== s.axis)); }
      else { T.chips('ANGLE', s, 'angle', [90, 180, 360], null, true); T.num('RADIUS', s, 'radius', 0); T.note('Turns round the up axis. RADIUS 0 = spin in place; more = the centre sits that far in -X. 360 = spread evenly round.'); }
      T.buttons(['APPLY', () => this.apply(T, s), 'sm pri']);
    },
    mats(T, s) {
      const top = T.doc.topmost(T.app.selected()), parts = T.doc.partsUnder(top); if (!parts.length) return null;
      const b = T.view.bounds(parts), size = b.getSize(V()), c = b.getCenter(V()), out = [], k = { X: 0, Y: 1, Z: 2 };
      if (s.mode === 'line') {
        const ax2 = s.axis2 === s.axis ? ['X', 'Y', 'Z'].find(a => a !== s.axis) : s.axis2;
        const d1 = V().setComponent(k[s.axis], s.flip ? -1 : 1), d2 = V().setComponent(k[ax2], 1), st1 = size.getComponent(k[s.axis]) + s.gap, st2 = size.getComponent(k[ax2]) + s.gap;
        for (let j = 0; j <= s.rows; j++) for (let i = 0; i <= s.count; i++) if (i || j) { const t = d1.clone().multiplyScalar(i * st1).addScaledVector(d2, j * st2); out.push(new THREE.Matrix4().makeTranslation(t.x, t.y, t.z)); }
      } else {
        const C = c.clone().add(V(-s.radius, 0, 0)), step = (s.angle >= 360 ? 360 / (s.count + 1) : s.angle / s.count) * Math.PI / 180;
        for (let i = 1; i <= s.count; i++) out.push(new THREE.Matrix4().makeTranslation(C.x, C.y, C.z).multiply(new THREE.Matrix4().makeRotationY(i * step)).multiply(new THREE.Matrix4().makeTranslation(-C.x, -C.y, -C.z)));
      }
      return { top, parts, mats: out };
    },
    preview(T, s) {
      const r = this.mats(T, s); if (!r) { T.view.ghost([]); return T.app.status('REPEAT: select what to copy'); }
      T.view.ghost(r.mats.flatMap(mat => r.parts.map(n => ({ Shape: n.props.Shape, Size: n.props.Size, CFrame: matrixToCF(mat.clone().multiply(cfToMatrix(n.props.CFrame))) }))));
    },
    apply(T, s) {
      const r = this.mats(T, s); if (!r) return T.app.status('Select what to copy');
      const added = [];
      T.doc.run('Repeat', () => { for (const mat of r.mats) for (const n of r.top) added.push(T.doc.add(xform(Doc.reid(T.doc.toJSON(n)), mat), n.parent)); });
      T.app.select(added); T.app.status(`${added.length} copies made (now selected)`);
    },
  },

  mirror: {
    title: 'MIRROR',
    help: 'MIRROR: select what to mirror, pick the axis and the mirror line, APPLY (or Enter).',
    s: { axis: 'X', at: 'edge' },
    ui(T, s) {
      T.chips('AXIS', s, 'axis', ['X', 'Z', 'XZ']); T.chips('MIRROR LINE', s, 'at', ['edge', 'centre', 'world'], ['EDGE +', 'CENTRE', 'WORLD 0']);
      T.buttons(['APPLY', () => this.apply(T, s), 'sm pri']);
      T.note('EDGE + = the copy appears touching the + side. CENTRE = flipped in place. XZ = 3 copies (a 4-way build).');
    },
    planes(T, s) {
      const top = T.doc.topmost(T.app.selected()), parts = T.doc.partsUnder(top); if (!parts.length) return null;
      const b = T.view.bounds(parts), c = b.getCenter(V()), pl = a => { const m = a === 'X' ? V(1, 0, 0) : V(0, 0, 1), o = s.at === 'world' ? V() : s.at === 'centre' ? c.clone() : c.clone().setComponent(a === 'X' ? 0 : 2, a === 'X' ? b.max.x : b.max.z); return [o, m]; };
      const sets = s.axis === 'XZ' ? [[pl('X')], [pl('Z')], [pl('X'), pl('Z')]] : [[pl(s.axis)]];
      return { top, parts, sets };
    },
    preview(T, s) {
      const r = this.planes(T, s); if (!r) { T.view.ghost([]); return T.app.status('MIRROR: select what to mirror'); }
      T.view.ghost(r.sets.flatMap(set => r.parts.map(n => { let p = { ...n.props }; for (const [o, m] of set) p = { ...p, ...M.mirrorPart(p, o, m) }; return { Shape: p.Shape, Size: p.Size, CFrame: p.CFrame }; })));
    },
    apply(T, s) {
      const r = this.planes(T, s); if (!r) return T.app.status('Select what to mirror');
      const added = [];
      T.doc.run('Mirror', () => { for (const set of r.sets) for (const n of r.top) { const j = Doc.reid(T.doc.toJSON(n)); for (const [o, m] of set) mirrorJSON(j, o, m); added.push(T.doc.add(j, n.parent)); } });
      T.app.select(added); T.app.status(`${added.length} mirrored ${added.length > 1 ? 'copies' : 'copy'} (now selected). MeshParts are turned, not truly mirrored`);
    },
  },

  sizes: {
    title: 'SIZES',
    help: 'SIZES: finds parts whose size is off the SNAP step. Parts thinner than half a step are left alone on purpose.',
    s: {},
    ui(T) {
      T.note(`Step: ${T.step()} studs (the SNAP setting; OFF = 1).`);
      T.buttons(['CHECK SELECTION', () => this.check(T, false)], ['CHECK ALL', () => this.check(T, true)]);
      T.buttons(['FIX SELECTED', () => this.fix(T), 'sm pri']);
    },
    off(T, parts) { const st = T.step(); return parts.filter(n => n.props.Size.some(d => d >= st / 2 - 1e-6 && Math.abs(d / st - Math.round(d / st)) > 1e-3)); },
    check(T, all) {
      const parts = all ? [...T.doc.walk()].filter(n => T.doc.isPart(n)) : T.doc.partsUnder(T.app.selected()), bad = this.off(T, parts);
      T.app.select(bad); T.app.status(`${bad.length} of ${parts.length} parts are off the ${T.step()}-stud step${bad.length ? ' (now selected: FIX SELECTED rounds them)' : ''}`);
    },
    fix(T) {
      const st = T.step(), bad = this.off(T, T.doc.partsUnder(T.app.selected())); if (!bad.length) return T.app.status('Nothing to fix in the selection');
      T.doc.run('Fix sizes', () => { for (const n of bad) T.doc.set(n, 'p:Size', n.props.Size.map(d => (d < st / 2 ? d : Math.max(st, Math.round(d / st) * st)))); });
      T.app.status(`Fixed ${bad.length} part${bad.length > 1 ? 's' : ''} (sizes rounded about their centre)`);
    },
  },

  // ---- P2 terrain (terrain.js data + export, terragen.js generator, decor.js makers). TERRAIN box: these tools work on the one Terrain in the map.
  terrain: {
    title: 'TERRAIN', clicks: true, terrain: true,
    help: 'TERRAIN: pick a KIND (SMOOTH, VOXEL, BLOXY) and a PRESET, then GENERATE. Changes preview live, APPLY (Enter) keeps them, Esc drops them. Then SCULPT, LAND, PATH, CAVE, SCATTER, DECOR.',
    s: { N: 128, kind: 'smooth', preset: 'MEADOW', spreset: 'MOSSY COAST', st: { ...BLOXY_DEF }, seed: 1234, g: { ...GEN, ...PRESETS.MEADOW.gen }, maxH: 120, live: true },
    key: s => JSON.stringify([s.N, s.kind, s.preset, s.seed, s.g]),
    open(T) {
      const s = T.cur, d = T.app.terrain.node()?.props;
      if (d?.Gen) { s.g = { ...GEN, ...d.Gen }; delete s.g.seed; s.seed = d.Gen.seed ?? s.seed; if (PRESETS[d.Biome]) s.preset = d.Biome; s.N = d.N; }
      if (d) { s.kind = d.Style === 'bloxy' ? 'bloxy' : d.Style === 'blocky' ? 'voxel' : 'smooth'; if (d.Bloxy) s.st = bloxyOpts(d); }
      T.st.key = this.key(s);
    },
    ui(T, s) {
      const TR = T.app.terrain, node = TR.node(), d = node?.props, g = s.g, pending = !!T.st.prev;
      const setP = (k, v) => { T.doc.run('Terrain ' + k, () => T.doc.set(node, 'p:' + k, v)); T.render(); };
      T.row('KIND', ...[['smooth', 'SMOOTH', 'Real Roblox smooth terrain (voxels, soft slopes)'], ['voxel', 'VOXEL', 'Stepped columns: blocky voxel look, Parts on export'], ['bloxy', 'BLOXY', 'Hand-built style: turned rock blocks, caps, layers (Deepwoken style); Parts on export']]
        .map(([k, l, tip]) => btn(l, () => this.setKind(T, s, k), s.kind === k ? 'sm on' : 'sm', tip + (d ? '. Turns the current map into this kind (Ctrl+Z undoes)' : ''))));
      T.chips('SIZE', s, 'N', [64, 128, 256], ['256', '512', '1024 STUDS']);
      const usePreset = k => { s.preset = k; s.g = { ...GEN, ...PRESETS[k].gen }; s.fresh = true; T.render(); T.refresh(); };
      if (s.kind === 'bloxy') T.row('PRESET', ...Object.entries(BLOXY_PRESETS).map(([k, P]) => btn(k, () => { s.spreset = k; s.st = { ...BLOXY_DEF, ...P.st }; usePreset(P.gen); }, s.spreset === k ? 'sm on' : 'sm', `Height map ${P.gen} built from blocks`)));
      else T.row('PRESET', ...Object.keys(PRESETS).filter(k => presetKind(k) === s.kind).map(k => btn(k, () => usePreset(k), s.preset === k ? 'sm on' : 'sm', 'Generator, ground paint, water look, colours and plants for ' + k)));
      T.row('SEED', T.numInput(s, 'seed', 1, 1), btn('NEW SEED', () => { s.seed = 1 + Math.floor(Math.random() * 1e6); T.render(); T.refresh(); }, 'sm', 'Same settings, another world'),
        btn('SURPRISE ME', () => { const x = surprise(); s.preset = x.name; s.g = x.g; s.seed = x.seed; s.fresh = true; T.render(); T.refresh(); }, 'sm', 'A random preset with its knobs nudged'));
      T.buttons(['GENERATE', () => this.make(T, s), 'sm pri'], ['NEW FLAT', () => { if (!node || confirm('Replace the terrain with flat grass? (Ctrl+Z brings it back)')) { this.drop(T); TR.create(newData(s.N)); T.render(); } }]);
      if (pending) { T.buttons(['APPLY (Enter)', () => this.apply(T, s), 'sm pri'], ['DISCARD (Esc)', () => this.cancel(T)]); T.note('PREVIEW: not in the map yet. APPLY keeps it (one undo step); closing the tool keeps it too.'); }
      T.chips('LIVE PREVIEW', s, 'live', [true, false], ['ON', 'OFF']);
      if (s.kind === 'bloxy') { // on a bloxy map the rows change the map itself (live, one undo step a change); otherwise they are for GENERATE
        const live = d?.Style === 'bloxy' && !pending; if (live && !T.st.bxTimer) T.st.bx = bloxyOpts(d);
        T.fold('BLOXY BLOCKS', () => { studioRows(T, live ? T.st.bx : s.st); if (live) T.note(`${TR.parts || 0} parts. Sculpt, paint, sea and plants all work on it: soft ground (grass, sand, snow, mud) gets a cap in its colour, rock paint makes rock blocks.`); }, true);
      }
      T.fold('SHAPE', () => {
        T.chips('BASE', g, 'base', BASES, BASES.map(b => b.toUpperCase()));
        T.chips('MASK', g, 'mask', MASKS, MASKS.map(b => b.toUpperCase()));
        T.chips('MAP EDGE', g, 'edge', EDGES, ['AS IS', 'SINK TO SEA', 'CLIFF WALL']);
        T.chips('HEIGHT', g, 'height', [10, 30, 60, 100, 160], null, true);
        T.chips('FEATURE SIZE', g, 'scale', [80, 140, 200, 300], null, true);
      }, true);
      T.fold('DETAIL', () => {
        T.chips('OCTAVES', g, 'oct', [2, 3, 5, 7], null, true);
        T.chips('ROUGHNESS', g, 'rough', [0.35, 0.5, 0.6, 0.7], null, true);
        T.chips('LACUNARITY', g, 'lac', [1.8, 2, 2.3, 2.7], null, true);
        T.chips('WARP', g, 'warp', [0, 0.3, 0.6, 1], null, true);
        T.chips('CURVE', g, 'curve', [0.7, 1, 1.4, 2], ['SOFT', '1', 'VALLEYS', 'PEAKS'], true);
        T.chips('TERRACES', g, 'terraces', [0, 3, 5, 8, 12], ['OFF', '3', '5', '8', '12'], true);
        if (g.terraces) T.chips('STEP EDGE', g, 'tsharp', [1.5, 3, 6], ['SOFT', 'MID', 'SHARP'], true);
        T.chips('PLATEAU CAP', g, 'plateau', [1, 0.85, 0.7, 0.55], ['OFF', 'HIGH', 'MID', 'LOW'], true);
      });
      T.fold('WATER + RIVERS', () => {
        T.row('SEA', ...[[null, 'OFF'], [0.1, 'LOW'], [0.2, 'MID'], [0.3, 'HIGH'], [0.45, 'FLOOD']].map(([v, l]) => btn(l, () => { g.sea = v; T.render(); T.refresh(); }, g.sea === v ? 'sm on' : 'sm', 'Water line, as a share of HEIGHT')));
        T.chips('LAKES', g, 'lakes', [true, false], ['ON', 'OFF']);
        T.chips('RIVERS', g, 'rivers', [0, 1, 2, 3, 5], null, true);
        if (g.rivers) { T.chips('RIVER WIDTH', g, 'rwidth', [6, 10, 16, 24], null, true); T.chips('RIVER DEPTH', g, 'rdepth', [2, 4, 6, 10], null, true); }
        T.note('Lakes fill every hollow deeper than 1 stud. Rivers start high and run downhill to the sea or the map edge.');
      });
      T.fold('EROSION', () => {
        T.chips('RAIN DROPS', g, 'drops', [0, 15000, 40000, 100000], ['OFF', '15K', '40K', '100K'], true);
        if (g.drops) T.chips('WEAR', g, 'erode', [0.25, 0.5, 0.8, 1.2], null, true);
        T.chips('LANDSLIDE', g, 'thermal', [0, 1, 3, 6], ['OFF', '1', '3', '6'], true);
        if (g.thermal) T.chips('SLIDE ANGLE', g, 'talus', [30, 40, 50], ['30°', '40°', '50°'], true);
        T.note('RAIN DROPS carve gullies and drop silt in the valleys; LANDSLIDE slumps slopes steeper than the angle. Big maps + many drops take a second.');
      });
      if (!d) return T.note('No terrain yet. GENERATE makes one from the PRESET; NEW FLAT = flat grass.');
      if (pending) return;
      T.row('SEA LEVEL', btn('OFF', () => setP('Sea', null), d.Sea == null ? 'sm on' : 'sm'), Object.assign(T.numInput({ v: d.Sea ?? '' }, 'v', -1000, 0.5), { placeholder: 'OFF', title: 'Sea level in studs', onchange: e => { const v = e.target.value.trim(); setP('Sea', v === '' || !Number.isFinite(+v) ? null : +v); } }));
      if (s.kind === 'voxel') {
        T.row('STEP', ...[1, 2, 4, 8].map(v => btn(String(v), () => setP('Step', v), d.Step === v ? 'sm on' : 'sm', `Columns step ${v} studs`)));
        const cap = d.Cap || { t: 0, side: 'Ground' }, side = document.createElement('select'); for (const k of TMAT_NAMES) side.add(new Option(k, k, false, k === cap.side)); side.onchange = () => setP('Cap', { ...cap, side: side.value });
        T.row('TOP LAYER', ...[0, 1, 2, 4].map(v => btn(v ? v + ' STUD' : 'OFF', () => setP('Cap', { ...cap, t: v }), cap.t === v ? 'sm on' : 'sm', 'Grass / ground on top, SIDES under it')), side);
      }
      T.fold('LOOK: WATER, GRASS, COLOURS', () => {
        const W = d.Water || WATER, wset = (k, v) => setP('Water', { ...W, [k]: v });
        T.row('WATER', T.color(W.Color, v => wset('Color', v)), ...[[0, 'MURKY'], [0.3, 'CLEAR'], [0.7, 'GLASS']].map(([v, l]) => btn(l, () => wset('Transparency', v), Math.abs(W.Transparency - v) < 0.05 ? 'sm on' : 'sm', 'Water see-through')));
        T.row('WAVES', ...[[0, 'FLAT'], [0.15, 'SOFT'], [0.4, 'ROUGH'], [1, 'STORM']].map(([v, l]) => btn(l, () => wset('WaveSize', v), W.WaveSize === v ? 'sm on' : 'sm')), ...[[4, 'SLOW'], [10, 'MID'], [30, 'FAST']].map(([v, l]) => btn(l, () => wset('WaveSpeed', v), W.WaveSpeed === v ? 'sm on' : 'sm')));
        const G = d.Grass || { on: false, len: 0.5 };
        T.row('GRASS', btn(G.on ? 'ON' : 'OFF', () => setP('Grass', { ...G, on: !G.on }), G.on ? 'sm on' : 'sm', "Roblox's animated grass on Grass / LeafyGrass (Terrain Decoration)"), ...[0.2, 0.5, 0.8, 1].map(v => btn('LEN ' + v, () => setP('Grass', { on: true, len: v }), G.on && G.len === v ? 'sm on' : 'sm')));
        T.note('Grass hides small props. The export tries Terrain.Decoration; if Studio refuses, it prints how to tick it by hand.');
        const used = [...new Set(d.M)].sort((a, b) => a - b), C = d.MatColors || {};
        for (const m of used) { const name = TMAT_NAMES[m]; T.row(name.toUpperCase(), T.color(C[name] || TMATS[m][1], v => setP('MatColors', { ...C, [name]: v })), ...(C[name] ? [btn('RESET', () => { const c = { ...C }; delete c[name]; setP('MatColors', c); }, 'sm', 'Back to the Roblox default')] : [])); }
        T.note('Material colours are map-wide in Roblox (Terrain:SetMaterialColor): every Grass cell gets the same green.');
      });
      T.row('PAINT + PLANTS', btn('AUTO PAINT', () => TR.edit('Auto paint', w => repaint(w, null, s.preset)), 'sm', 'Ground by slope, height, wetness and water in the PRESET layers'), btn('GROW ECOSYSTEM', () => growAll(T), 'sm pri', 'Plants by plant logic: forests spread, reeds at the shore, rocks on scree'), btn('CLEAR PROPS', () => clearProps(T)));
      const file = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', hidden: true });
      file.onchange = () => { const f = file.files[0]; if (!f) return; const img = new Image(); img.onload = () => { TR.edit('Heightmap', w => heightmap(w, img, s.maxH)); URL.revokeObjectURL(img.src); }; img.src = URL.createObjectURL(f); };
      T.row('HEIGHTMAP', btn('LOAD IMAGE', () => file.click(), 'sm', 'A grey picture: white = high, black = low'), T.numInput(s, 'maxH', 4, 4), file);
      T.note(`${d.N} x ${d.N} cells of 4 studs (${d.N * 4} studs)${d.Caves?.length ? `, ${d.Caves.length} caves` : ''}. Export: SMOOTH = a ModuleScript RoUltiTerrain that writes Roblox terrain, water look, colours and caves (SEND TO STUDIO runs it); VOXEL + BLOXY = Parts.`);
    },
    // settings changed: preview the new world (not in the doc yet)
    preview(T, s) {
      const d = T.app.terrain.node()?.props, bx = T.st.bx;
      if (bx && d?.Style === 'bloxy' && !T.st.prev && JSON.stringify(bx) !== JSON.stringify(bloxyOpts(d))) { // BLOXY rows on a bloxy map: write after a short pause
        clearTimeout(T.st.bxTimer); T.st.bxTimer = setTimeout(() => { T.st.bxTimer = null; const n = T.app.terrain.node(); if (!n) return; Object.assign(s.st, bx); T.doc.run('Bloxy blocks', () => T.doc.set(n, 'p:Bloxy', { ...bx })); T.app.status(`Bloxy: ${T.app.terrain.parts} parts`); }, 160);
      }
      const k = this.key(s); if (k === T.st.key || !s.live || !d) return;
      T.st.key = k; clearTimeout(T.st.timer); T.app.status('Generating…');
      T.st.timer = setTimeout(() => { const t0 = performance.now(); T.st.prev = this.gen(s, T.app.terrain.node()?.props); T.st.prevKey = k; T.app.terrain.preview(T.st.prev); T.render(); T.app.status(`Preview ${s.preset} in ${Math.round(performance.now() - t0)} ms: APPLY (Enter) keeps it, Esc drops it`); }, 180);
    },
    make(T, s) { // GENERATE: build now, straight into the map
      const node = T.app.terrain.node(); if (node && !T.st.prev && !confirm('Replace the terrain? (Ctrl+Z brings it back)')) return;
      clearTimeout(T.st.timer); const t0 = performance.now(), d = T.st.prev && T.st.prevKey === this.key(s) ? T.st.prev : this.gen(s, node?.props); // a preview still on its timer is for older settings
      T.st.prev = null; T.st.key = this.key(s); s.fresh = false; // a new preset brings its own style; after that the VOXEL step / top layer / GRASS choices stay
      const name = s.kind === 'bloxy' ? s.spreset : s.preset;
      T.doc.run('Generate ' + name, () => {
        T.app.terrain.create(d, 'Generate ' + name); const f = T.doc.root.kids.find(k => k.cls === 'Folder' && k.name === 'Scatter'); if (f) T.doc.remove(f); // old plants were for the old ground
      });
      T.render();
      T.app.status(`${name} generated in ${Math.round(performance.now() - t0)} ms${s.kind === 'bloxy' ? ` (${T.app.terrain.parts} parts)` : ''}. GROW ECOSYSTEM plants it.`);
    },
    // the height map for this KIND: SMOOTH forces smooth, VOXEL forces stepped columns (presets bring their own step + top layer)
    gen(s, keep) {
      const d = runGen(s.N, s.preset, s.g, s.seed, s.fresh ? null : keep);
      if (s.kind === 'voxel') { if (d.Style !== 'blocky') Object.assign(d, { Style: 'blocky', Step: d.Step || 4, Cap: d.Cap || { t: 1, side: 'Ground' } }); }
      else if (s.kind === 'bloxy') Object.assign(d, { Style: 'bloxy', Bloxy: { ...s.st } });
      else d.Style = 'smooth';
      return d;
    },
    // KIND button: the panel shows that kind's presets; an existing map is turned into it (one undo step)
    setKind(T, s, k) {
      this.drop(T); s.kind = k; const node = T.app.terrain.node(), d = node?.props;
      if (k === 'bloxy') { if (!d) { const P = BLOXY_PRESETS[s.spreset]; s.preset = P.gen; s.g = { ...GEN, ...PRESETS[P.gen].gen }; s.fresh = true; } }
      else if (presetKind(s.preset) !== k) { s.preset = Object.keys(PRESETS).find(n => presetKind(n) === k); s.g = { ...GEN, ...PRESETS[s.preset].gen }; s.fresh = true; }
      T.st.key = this.key(s); // before the doc change: its refresh must not start a generator preview
      if (d) {
        T.doc.run('Terrain kind ' + k, () => {
          if (k === 'bloxy' && d.Style !== 'bloxy') { T.doc.set(node, 'p:Style', 'bloxy'); if (!d.Bloxy) T.doc.set(node, 'p:Bloxy', { ...s.st }); }
          if (k === 'voxel' && d.Style !== 'blocky') { T.doc.set(node, 'p:Style', 'blocky'); if (!d.Cap) T.doc.set(node, 'p:Cap', { t: 1, side: 'Ground' }); }
          if (k === 'smooth' && d.Style !== 'smooth') T.doc.set(node, 'p:Style', 'smooth');
        });
        T.app.status(`Terrain is now ${k.toUpperCase()}. Ctrl+Z undoes`);
      }
      T.render();
    },
    apply(T, s) { if (T.st.prev) this.make(T, s); },
    drop(T) { clearTimeout(T.st.timer); if (!T.st.prev) return false; T.st.prev = null; T.app.terrain.cancelStroke(); return true; },
    cancel(T) { const had = this.drop(T); if (had) { T.st.key = this.key(T.cur); T.render(); T.app.status('Preview dropped'); } return had; },
    close(T) { clearTimeout(T.st.timer); if (T.st.prev) this.make(T, T.cur); },
  },

  sculpt: {
    title: 'SCULPT', clicks: true, terrain: true,
    help: 'SCULPT: drag on the terrain. Shift = the opposite (RAISE / LOWER). One undo step a drag.',
    s: { mode: 'raise', size: 16, strength: 4, mat: 'Rock', terrace: 4 },
    ui(T, s) {
      T.chips('BRUSH', s, 'mode', ['raise', 'lower', 'smooth', 'flatten', 'noise', 'terrace', 'ramp', 'paint', 'water', 'dry'], ['RAISE', 'LOWER', 'SMOOTH', 'FLATTEN', 'NOISE', 'TERRACE', 'RAMP', 'PAINT', 'WATER', 'DRY']);
      T.chips('SIZE', s, 'size', [8, 16, 32, 64], null, true);
      if (!['paint', 'water', 'dry', 'ramp'].includes(s.mode)) T.chips('STRENGTH', s, 'strength', [1, 2, 4, 8], null, true);
      if (s.mode === 'terrace') T.chips('STEP', s, 'terrace', [2, 4, 8], null, true);
      if (s.mode === 'paint') groundRow(T, s);
      T.note({ flatten: 'FLATTEN: to the height where the drag starts.', ramp: 'RAMP: drag from one point to another: a straight slope, SIZE wide.', water: 'WATER: fills hollows up to 1 stud over the height where the drag starts.', dry: 'DRY: removes painted water (not the sea).', paint: 'PAINT: the ground material.' }[s.mode] || 'Drag on the terrain.');
    },
    hover(T, s, e) { T.app.terrain.showRing(T.app.terrain.hit(e), s.mode === 'ramp' ? s.size / 2 : s.size); },
    down(T, s, e) {
      const TR = T.app.terrain, p = TR.hit(e); if (!p) return;
      if (!TR.begin()) return T.app.status('Make a terrain first: TERRAIN > GENERATE or NEW FLAT');
      T.st.p0 = p; T.st.last = p; T.st.ref = { level: s.mode === 'water' ? p.y + 1 : p.y }; T.st.mode = e.shiftKey ? ({ raise: 'lower', lower: 'raise' }[s.mode] || s.mode) : s.mode;
      if (s.mode !== 'ramp') { brush(TR.work, T.st.mode, p, s, T.st.ref); TR.live(); }
    },
    drag(T, s, e) {
      const TR = T.app.terrain, p = TR.hit(e); this.hover(T, s, e); if (!TR.work || !p) return;
      if (s.mode === 'ramp') { T.st.last = p; return T.line(T.st.p0, p); }
      if (p.distanceTo(T.st.last) < Math.max(1, s.size * 0.25)) return;
      T.st.last = p; brush(TR.work, T.st.mode, p, s, T.st.ref); TR.live();
    },
    up(T, s) {
      const TR = T.app.terrain; if (!TR.work) return; T.line(null);
      if (s.mode === 'ramp' && !ramp(TR.work, T.st.p0, T.st.last, s.size)) { TR.cancelStroke(); return T.app.status('RAMP: drag from one point to another'); }
      TR.end(s.mode.toUpperCase()); T.app.status(`${s.mode.toUpperCase()} done`);
    },
    close(T) { T.app.terrain.showRing(null); T.app.terrain.cancelStroke(); T.line(null); },
  },

  land: {
    title: 'LAND', clicks: true, terrain: true,
    help: 'LAND: click the terrain to stamp a shape. One undo step a click.',
    s: { shape: 'hill', size: 40, height: 20, paint: true },
    ui(T, s) {
      T.chips('SHAPE', s, 'shape', SHAPES, SHAPES.map(x => x.toUpperCase()));
      T.chips('SIZE', s, 'size', [20, 40, 80, 160], null, true);
      T.chips('HEIGHT', s, 'height', [5, 10, 20, 40, 80], null, true);
      T.chips('AUTO PAINT', s, 'paint', [true, false], ['ON', 'OFF']);
      T.note('ISLAND also turns the sea on (just over the old ground) if it was off. AUTO PAINT repaints the ground around it by slope and height.');
    },
    hover(T, s, e) { T.app.terrain.showRing(T.app.terrain.hit(e), s.size); },
    click(T, s, e) {
      const TR = T.app.terrain, p = TR.hit(e); if (!p) return T.app.status(TR.node() ? 'Click on the terrain' : 'Make a terrain first: TERRAIN > GENERATE or NEW FLAT');
      TR.edit(s.shape.toUpperCase(), w => {
        stamp(w, s.shape, p, s.size, s.height, 1 + Math.floor(Math.random() * 1e6));
        if (s.paint) repaint(w, (i, j) => Math.hypot(w.Ox + i * 4 + 2 - p.x, w.Oz + j * 4 + 2 - p.z) < s.size * 1.35);
      });
    },
    close(T) { T.app.terrain.showRing(null); },
  },

  path: {
    title: 'PATH', clicks: true, terrain: true,
    help: 'PATH: click points along the way, then CARVE (Enter). Esc drops the points.',
    s: { kind: 'path', width: 6, grade: 15, mat: 'Ground', depth: 3 },
    ui(T, s) {
      const kinds = { path: [6, 'Ground'], road: [12, 'Asphalt'], river: [10, 'Sand'] };
      T.row('KIND', ...Object.keys(kinds).map(k => btn(k.toUpperCase(), () => { s.kind = k; [s.width, s.mat] = kinds[k]; T.render(); }, s.kind === k ? 'sm on' : 'sm')));
      T.chips('WIDTH', s, 'width', [4, 6, 8, 12, 16], null, true);
      if (s.kind === 'river') T.chips('DEPTH', s, 'depth', [2, 3, 5, 8], null, true); else T.chips('MAX SLOPE %', s, 'grade', [5, 10, 15, 25], null, true);
      groundRow(T, s);
      T.buttons(['CARVE (Enter)', () => this.apply(T, s), 'sm pri'], ['UNDO POINT', () => { T.st.pts?.pop(); this.draw(T); }], ['CLEAR', () => this.cancel(T)]);
      T.note(`${T.st.pts?.length || 0} points. A path keeps its slope under MAX SLOPE; a river only runs downhill and fills with water.`);
    },
    draw(T, extra) {
      if (T.st.lineObj) { T.view.scene.remove(T.st.lineObj); T.st.lineObj = null; }
      const pts = [...(T.st.pts || []), ...(extra ? [extra] : [])].map(p => p.clone().setY(p.y + 0.6)); if (pts.length < 2) return;
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xffe28a, depthTest: false })); l.renderOrder = 20; l.raycast = () => {};
      T.view.scene.add(T.st.lineObj = l);
    },
    hover(T, s, e) { const p = T.app.terrain.hit(e); T.app.terrain.showRing(p, s.width / 2); if (T.st.pts?.length) this.draw(T, p); },
    click(T, s, e) {
      const p = T.app.terrain.hit(e); if (!p) return T.app.status(T.app.terrain.node() ? 'Click on the terrain' : 'Make a terrain first: TERRAIN > GENERATE or NEW FLAT');
      (T.st.pts ||= []).push(p); this.draw(T); T.render(); T.app.status(`${s.kind.toUpperCase()}: ${T.st.pts.length} points. Enter = CARVE`);
    },
    apply(T, s) {
      const pts = T.st.pts || []; if (pts.length < 2) return T.app.status('Click 2 or more points first');
      T.doc.run('Carve ' + s.kind, () => { // one undo step: the carve + props cleared off the way
        T.app.terrain.edit('Carve ' + s.kind, w => carve(w, pts, s));
        const f = T.doc.root.kids.find(k => k.cls === 'Folder' && k.name === 'Scatter'), seg = (q, a, b) => { const ab = b.clone().sub(a).setY(0), t = clamp01(V(q[0] - a.x, 0, q[2] - a.z).dot(ab) / Math.max(1e-6, ab.lengthSq())); return Math.hypot(q[0] - a.x - ab.x * t, q[2] - a.z - ab.z * t); };
        for (const m of [...(f?.kids || [])]) { const q = T.doc.partsUnder([m])[0]?.props.CFrame.p; if (q && pts.some((a, i) => i && seg(q, pts[i - 1], a) < s.width / 2 + 2)) T.doc.remove(m); }
      });
      this.cancel(T); T.app.status(`${s.kind.toUpperCase()} carved`);
    },
    cancel(T) { const had = !!T.st.pts?.length; T.st.pts = []; this.draw(T); if (T.name === 'path' || T.name === 'cave') T.render(); return had; },
    close(T) { T.st.pts = []; this.draw(T); T.app.terrain.showRing(null); },
  },

  cave: {
    title: 'CAVE', clicks: true, terrain: true,
    help: 'CAVE: TUNNEL = click the mouth on the ground, then points further in (each goes DEPTH under the ground), CARVE (Enter). ROOM = one click. WORMS = random caves.',
    s: { mode: 'tunnel', r: 6, depth: 10, count: 6, len: 120 },
    ui(T, s) {
      const d = T.app.terrain.d;
      T.chips('KIND', s, 'mode', ['tunnel', 'room', 'worms'], ['TUNNEL', 'ROOM', 'WORMS']);
      T.chips('RADIUS', s, 'r', [3, 5, 8, 12, 20], null, true);
      if (s.mode !== 'worms') T.chips('DEPTH', s, 'depth', [0, 6, 12, 24, 40], null, true);
      if (s.mode === 'tunnel') { T.buttons(['CARVE (Enter)', () => this.apply(T, s), 'sm pri'], ['UNDO POINT', () => { T.st.pts?.pop(); TOOLS.path.draw(T); T.render(); }], ['CLEAR POINTS', () => TOOLS.path.cancel(T)]); T.note(`${T.st.pts?.length || 0} points. The first point is the mouth (on the ground); the next ones sink DEPTH studs under the ground there.`); }
      if (s.mode === 'worms') { T.chips('COUNT', s, 'count', [3, 6, 12, 20], null, true); T.chips('LENGTH', s, 'len', [60, 120, 240], null, true); T.buttons(['ADD WORM CAVES', () => this.worms(T, s), 'sm pri']); }
      T.buttons(['UNDO LAST CAVE', () => T.app.terrain.edit('Undo cave', w => w.Caves.pop())], ['CLEAR ALL CAVES', () => T.app.terrain.edit('Clear caves', w => { w.Caves = []; })]);
      T.note(`${d?.Caves?.length || 0} caves. They show as see-through orange tubes here and are carved into the real terrain on export (SMOOTH style only: Terrain:FillBall with Air).`);
    },
    hover(T, s, e) { const p = T.app.terrain.hit(e); T.app.terrain.showRing(p, s.r); if (T.st.pts?.length && p) TOOLS.path.draw(T, p.clone().setY(p.y - s.depth)); },
    click(T, s, e) {
      const TR = T.app.terrain, p = TR.hit(e); if (!p) return T.app.status(TR.node() ? 'Click on the terrain' : 'Make a terrain first');
      if (s.mode === 'room') {
        const c = p.clone().setY(p.y - Math.max(s.depth, s.r * 0.6)), r = Math.random, pts = [c, ...[0, 1, 2].map(() => c.clone().add(V((r() - 0.5) * s.r * 1.6, (r() - 0.5) * s.r * 0.5, (r() - 0.5) * s.r * 1.6)))];
        return TR.edit('Cave room', w => w.Caves.push({ p: pts.map(q => [q.x, q.y, q.z].map(v => Math.round(v * 100) / 100)), r: s.r }));
      }
      if (s.mode === 'worms') return this.worms(T, s, p);
      (T.st.pts ||= []).push(T.st.pts.length ? p.clone().setY(p.y - s.depth) : p.clone().setY(p.y - s.r * 0.25)); TOOLS.path.draw(T); T.render();
    },
    apply(T, s) {
      const pts = T.st.pts || []; if (pts.length < 2) return T.app.status('TUNNEL: click the mouth, then 1 or more points further in');
      T.app.terrain.edit('Cave tunnel', w => w.Caves.push({ p: pts.map(q => [q.x, q.y, q.z].map(v => Math.round(v * 100) / 100)), r: s.r }));
      TOOLS.path.cancel(T); T.app.status('Tunnel carved (see-through here; real on export)');
    },
    worms(T, s, at) { // random-walk caves; half start at the surface (a mouth), half deep inside
      const TR = T.app.terrain, d = TR.d; if (!d) return T.app.status('Make a terrain first');
      TR.edit('Worm caves', w => {
        for (let k = 0; k < (at ? 1 : s.count); k++) {
          const r = Math.random, x0 = at ? at.x : d.Ox + 20 + r() * (d.N * 4 - 40), z0 = at ? at.z : d.Oz + 20 + r() * (d.N * 4 - 40), mouth = at || r() < 0.5;
          let p = V(x0, heightAt(d, x0, z0) - (mouth ? s.r * 0.3 : s.r * 2 + 6), z0), yaw = r() * 6.28, pitch = mouth ? -0.45 : 0;
          const pts = [p.clone()];
          for (let t = 0; t < s.len / (s.r * 1.5); t++) {
            yaw += (r() - 0.5) * 0.9; pitch = Math.max(-0.6, Math.min(0.3, pitch * 0.7 + (r() - 0.5) * 0.5));
            p = p.clone().add(V(Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch)).multiplyScalar(s.r * 1.5));
            p.x = Math.max(d.Ox + s.r, Math.min(d.Ox + d.N * 4 - s.r, p.x)); p.z = Math.max(d.Oz + s.r, Math.min(d.Oz + d.N * 4 - s.r, p.z));
            p.y = Math.max(d.Base + s.r + 2, Math.min(heightAt(d, p.x, p.z) - s.r * 1.2, p.y)); pts.push(p.clone());
          }
          w.Caves.push({ p: pts.map(q => [q.x, q.y, q.z].map(v => Math.round(v * 100) / 100)), r: s.r * (0.8 + Math.random() * 0.4) });
        }
      });
      T.render();
    },
    cancel(T) { return TOOLS.path.cancel(T); },
    close(T) { TOOLS.path.close(T); },
  },

  scatter: {
    title: 'SCATTER', clicks: true, terrain: true,
    help: 'SCATTER: drag on the terrain to plant props, FILL ALL, or GROW ECOSYSTEM (plant logic). Shift + drag removes them. One undo step a drag.',
    s: { kind: 'OAK', density: 2, size: 24, slope: 30, minH: -1000, maxH: 1000, on: 'ANY', wet: 'ANY', clump: 0, space: 0, max: 900 },
    ui(T, s) {
      const k = document.createElement('select');
      for (const n of decorNames()) k.add(new Option(n + (STARTERS[n] ? '' : ' (saved)'), n, false, n === s.kind));
      for (const n of SCATTER_KINDS) k.add(new Option('simple ' + n, n, false, n === s.kind));
      k.onchange = () => { s.kind = k.value; }; T.row('KIND', k);
      T.chips('DENSITY', s, 'density', [0.5, 1, 2, 4, 8], null, true);
      T.chips('BRUSH', s, 'size', [8, 16, 32, 64], null, true);
      T.fold('PLANT RULES', () => {
        T.chips('MAX SLOPE', s, 'slope', [15, 30, 45, 90], ['15°', '30°', '45°', 'ANY']);
        T.chips('WATER', s, 'wet', ['ANY', 'DRY', 'DAMP', 'WET', 'SHORE'], null);
        T.chips('CLUMP', s, 'clump', [0, 0.3, 0.6, 0.85], ['OFF', 'LIGHT', 'PATCHES', 'GROVES']);
        T.chips('SPACING', s, 'space', [0, 3, 6, 12], ['OFF', '3', '6', '12'], true);
        const on = document.createElement('select'); for (const g of ['ANY', ...TMAT_NAMES]) on.add(new Option(g === 'ANY' ? 'ANY GROUND' : g, g, false, g === s.on)); on.onchange = () => { s.on = on.value; };
        T.row('ON', on);
        T.row('HEIGHT', T.numInput(s, 'minH', -1000, 1), T.numInput(s, 'maxH', -1000, 1));
      }, true);
      T.buttons(['FILL ALL', () => scatterAll(T, [[s.kind, s.density]], null, this.rules(T, s)), 'sm pri'], ['CLEAR THIS KIND', () => clearProps(T, s.kind)]);
      T.row('ECOSYSTEM', btn('GROW', () => growAll(T, s.max), 'sm pri', 'The PRESET plants: forests spread from seed trees, undergrowth, reeds and lily pads at the water, rocks on scree, flowers in clearings'), btn('CLEAR ALL', () => clearProps(T)), T.numInput(s, 'max', 10, 50));
      T.note('DENSITY = props per 1000 square studs. WATER: how close to water (SHORE = at the edge). Props skip water, roads and slopes over MAX SLOPE; they go in the Scatter folder. GROW plants up to the number on its row.');
    },
    rules(T, s) { const d = T.app.terrain.d; return { slope: s.slope, minH: s.minH, maxH: s.maxH, on: s.on, wet: s.wet, clump: s.clump, space: s.space, wetMap: d && s.wet !== 'ANY' ? wetness(d) : null, taken: s.space ? propSpots(T) : null }; },
    hover(T, s, e) { T.app.terrain.showRing(T.app.terrain.hit(e), s.size); },
    dab(T, s, p, erase) {
      const TR = T.app.terrain, d = TR.d, added = new Set(), removed = new Set();
      if (erase) { const f = T.doc.root.kids.find(k => k.cls === 'Folder' && k.name === 'Scatter'); for (const m of [...(f?.kids || [])]) { const q = T.doc.partsUnder([m])[0]?.props.CFrame.p; if (q && Math.hypot(q[0] - p.x, q[2] - p.z) < s.size) { for (const n of T.doc.walk(m)) removed.add(n.id); T.doc.remove(m); } } }
      else for (const n of addProps(T, scatterSpots(d, { p, r: s.size }, s.density, this.rules(T, s), Math.random, 200), s.kind)) for (const x of T.doc.walk(n)) added.add(x.id);
      T.view.sync({ added, removed, changed: new Set() });
    },
    down(T, s, e) { const p = T.app.terrain.hit(e); if (!p) return; T.doc.begin(e.shiftKey ? 'Erase props' : 'Scatter'); T.st.on = true; T.st.last = p; T.st.erase = e.shiftKey; this.dab(T, s, p, e.shiftKey); },
    drag(T, s, e) { const p = T.app.terrain.hit(e); this.hover(T, s, e); if (!T.st.on || !p || p.distanceTo(T.st.last) < s.size * 0.7) return; T.st.last = p; this.dab(T, s, p, T.st.erase); },
    up(T) { if (T.st.on) { T.st.on = false; T.doc.commit(); } },
    close(T) { this.up(T); T.app.terrain.showRing(null); },
  },

  decor: {
    title: 'DECOR', clicks: true, terrain: true, place: true,
    help: 'DECOR: make a tree, bush, plant, rock, log or mushroom, then click the terrain (or a part) to place it. Trees: drag the white joints in the preview to bend them.',
    s: { name: 'OAK', o: structuredClone(STARTERS.OAK), n: 0, count: 1, spread: 16, mix: 0.3 },
    // the preview: the maker at the origin (no variety), with the tree's joints as weight points
    draw(T, s) {
      const pv = T.st.pv; if (!pv) return;
      const m = T.st.model = makeDecor({ ...s.o, vary: 0 }, V(), 0, rng(s.o.seed), null, s.name); T.st.sk = m.sk;
      pv.show(m, s.o.kind === 'tree' ? m.sk : null, T.st.bone, T.st.part);
    },
    preview(T, s) { this.draw(T, s); },
    edit(T, s, fn) { const sk = structuredClone(T.st.sk); fn(sk); s.o.bones = sk.bones; s.o.leaves = sk.leaves; T.st.pv.keepView = true; T.render(); },
    ui(T, s) {
      const o = s.o, lib = library();
      if (!T.st.pv) {
        const pv = T.st.pv = new DecorPreview(); const loop = () => { if (T.st.pv?.frame()) requestAnimationFrame(loop); }; requestAnimationFrame(loop);
        pv.onPick = id => { T.st.bone = T.st.bone === id ? null : id; T.render(); };
        pv.onDrag = (id, p) => { const sk = T.st.sk; reach(sk, id, p); s.o.bones = structuredClone(sk.bones); s.o.leaves = structuredClone(sk.leaves); T.st.bone = id; pv.keepView = true; this.draw(T, s); };
        pv.onPart = ix => { T.st.part = ix; T.render(); };
        pv.onPartDrag = (ix, off) => { const e = this.pe(s, ix); T.st.d0 ??= (e.d || [0, 0, 0]).slice(); e.d = T.st.d0.map((v, k) => fmt(v + off.getComponent(k))); pv.keepView = true; this.draw(T, s); };
        pv.onPartTurn = (ix, deg) => { const e = this.pe(s, ix); T.st.t0 ??= e.turn || 0; e.turn = Math.round(T.st.t0 + deg); pv.keepView = true; this.draw(T, s); };
        pv.onPartScale = (ix, f) => { const e = this.pe(s, ix); T.st.s0 ??= e.sc || 1; e.sc = fmt(Math.max(0.05, T.st.s0 * f)); pv.keepView = true; this.draw(T, s); };
        pv.onPoint = (ix, sg, dv) => { // POINTS: drag a corner / edge / face; that side moves, the opposite side stays
          const e = this.pe(s, ix), m = T.st.model, P = m.k[m.ix.indexOf(ix)].p, r = P.CFrame.r;
          const st = T.st.pt0 ??= { grow: (e.grow || [0, 0, 0]).slice(), d: (e.d || [0, 0, 0]).slice(), size: P.Size.slice(), ax: [V(r[0], r[3], r[6]), V(r[1], r[4], r[7]), V(r[2], r[5], r[8])] };
          const g = st.grow.slice(), d = V(...st.d);
          for (let k = 0; k < 3; k++) { if (!sg[k]) continue; let dl = dv.dot(st.ax[k]); if (st.size[k] + sg[k] * dl < 0.1) dl = (0.1 - st.size[k]) / sg[k]; g[k] = fmt(st.grow[k] + sg[k] * dl); d.addScaledVector(st.ax[k], dl / 2); }
          e.grow = g; e.d = d.toArray().map(fmt); pv.keepView = true; this.draw(T, s);
        };
        pv.onDrop = () => { T.st.d0 = T.st.t0 = T.st.s0 = T.st.pt0 = null; T.render(); };
      }
      if (T.st.big) { if (!T.st.pv.cv.classList.contains('big')) this.big(T, true); } else T.opts.append(T.st.pv.cv);
      this.draw(T, s);
      T.buttons([T.st.big ? 'BACK TO PANEL (Esc)' : 'EDIT IN VIEW', () => this.big(T, !T.st.big), 'sm pri'], ...(o.pe || o.pa ? [['RESET HAND EDITS', () => { delete o.pe; delete o.pa; T.st.part = null; T.render(); }]] : []));
      if (T.st.part != null) this.partRows(T, s);
      else T.note('EDIT: click a part in the preview to pick it (any maker): drag it to move, then size, turn, colour, copy or delete it. Drag = turn the view, wheel = zoom, right-drag = pan.');
      T.row('MAKER', ...Object.entries(KINDS).map(([k, l]) => btn(l, () => { const first = Object.keys(STARTERS).find(n => STARTERS[n].kind === k); this.load(T, s, first, STARTERS[first]); }, o.kind === k ? 'sm on' : 'sm')));
      const mine = Object.keys(lib).filter(n => lib[n].kind === o.kind);
      T.row('START FROM', ...Object.keys(STARTERS).filter(n => STARTERS[n].kind === o.kind).map(n => btn(n, () => this.load(T, s, n, STARTERS[n]), s.name === n ? 'sm on' : 'sm')), ...mine.map(n => btn('★ ' + n, () => this.load(T, s, n, lib[n]), s.name === n ? 'sm on' : 'sm', 'Saved in this browser')));
      for (const [key, label, vals, names] of ROWS[o.kind]) if (typeof vals[0] !== 'number') T.chips(label, o, key, vals, names);
      T.chips('STYLE', o, 'style', ['blocky', 'smooth'], ['BLOCKY', 'SMOOTH']);
      T.slider('VARIETY', o, 'vary', 0, 1, 0.05);
      T.row('COLOURS', ...COLOR_KEYS[o.kind].map(([k, l]) => Object.assign(T.color(o[k] || [128, 128, 128], v => { o[k] = v; T.render(); }), { title: l })));
      if (o.kind === 'tree') {
        const b = T.st.bone && T.st.sk?.bones.find(x => x.id === T.st.bone), side = () => V(Math.cos(T.st.pv.yaw), 0, -Math.sin(T.st.pv.yaw)).multiplyScalar(Math.random() < 0.5 ? 1 : -1);
        if (b) {
          T.row('BRANCH ' + b.id, btn('+ BRANCH', () => this.edit(T, s, sk => { T.st.bone = SKEL.branch(sk, b.id, side()); }), 'sm', 'A new branch off the end of this one'), btn('SPLIT', () => this.edit(T, s, sk => { T.st.bone = SKEL.split(sk, b.id); }), 'sm', 'A new joint in the middle: bend it there'),
            btn('MIRROR', () => this.edit(T, s, sk => SKEL.mirror(sk, b.id)), 'sm', 'A copy on the other side (X)'), btn(T.st.sk.leaves.some(l => l.bone === b.id) ? '− LEAVES' : '+ LEAVES', () => this.edit(T, s, sk => SKEL.leaves(sk, b.id)), 'sm'),
            btn('DELETE', () => this.edit(T, s, sk => { SKEL.remove(sk, b.id); T.st.bone = null; }), 'sm'));
          T.row('SIZE', btn('THICKER', () => this.edit(T, s, sk => SKEL.scale(sk, b.id, 'w', 1.2)), 'sm'), btn('THINNER', () => this.edit(T, s, sk => SKEL.scale(sk, b.id, 'w', 1 / 1.2)), 'sm'),
            btn('LONGER', () => this.edit(T, s, sk => SKEL.scale(sk, b.id, 'len', 1.2)), 'sm'), btn('SHORTER', () => this.edit(T, s, sk => SKEL.scale(sk, b.id, 'len', 1 / 1.2)), 'sm'),
            ...(T.st.sk.leaves.some(l => l.bone === b.id) ? [btn('LEAVES +', () => this.edit(T, s, sk => SKEL.scale(sk, b.id, 's', 1.2)), 'sm'), btn('LEAVES −', () => this.edit(T, s, sk => SKEL.scale(sk, b.id, 's', 1 / 1.2)), 'sm')] : []));
        }
        if (o.bones) T.buttons(['BACK TO NUMBERS', () => { delete o.bones; delete o.leaves; T.st.bone = null; T.render(); }]);
        T.note(b ? 'Drag a joint to bend its branch; the trunk bends from the ground up. Click empty space to turn the view.' : 'SKELETON: drag a white joint (weight point) to lean or bend that branch. Click a joint to pick it: add branches, split, mirror, leaves.' + (o.bones ? ' Hand-made skeleton: the numbers in ADVANCED wait until BACK TO NUMBERS.' : ''));
      }
      T.fold('ADVANCED OPTIONS', () => {
        for (const [key, label, vals] of ROWS[o.kind]) if (typeof vals[0] === 'number') vals.length > 2 ? T.slider(label, o, key, Math.min(...vals) * (vals[0] ? 0.5 : 1), Math.max(...vals) * 1.5, Number.isInteger(vals[1]) && Number.isInteger(vals.at(-1)) ? 1 : 0.05) : T.chips(label, o, key, vals, ['OFF', 'ON']);
        T.row('SEED', T.numInput(o, 'seed', 1, 1), btn('NEW SHAPE', () => { o.seed = 1 + Math.floor(Math.random() * 1e6); T.render(); }, 'sm'));
        if (o.kind === 'tree') { T.slider('BLOSSOM', o, 'blossom', 0, 20, 1); T.chips('SNOW', o, 'snow', [0, 1], ['OFF', 'ON']); }
        for (const [k, l] of [['m1', 'MATERIAL'], ['m2', 'LEAF MATERIAL']]) if (o[k]) { const m = document.createElement('select'); for (const x of MATERIALS) m.add(new Option(x, x, false, x === o[k])); m.onchange = () => { o[k] = m.value; T.render(); }; T.row(l, m); }
        T.note('SMOOTH swaps blocks for Cylinders and Balls. VARIETY 0 = every copy is this one; higher = new shape, size and shade each time.');
      });
      T.buttons(['SAVE TO LIBRARY', () => { const n = prompt('Name for this maker', s.name.replace(/^★ /, '')); if (!n) return; saveRecipe(n.toUpperCase(), o); s.name = n.toUpperCase(); T.render(); T.app.status(`Saved ${s.name}: it is in START FROM and in SCATTER > KIND`); }, 'sm pri'],
        ...(lib[s.name] ? [['DELETE SAVED', () => { if (confirm('Delete ' + s.name + '?')) { dropRecipe(s.name); T.render(); } }]] : []));
      T.placeRow(); T.slider('SPAM', s, 'count', 1, 12, 1);
      if (s.count > 1) { T.slider('SPREAD', s, 'spread', 2, 80, 1); T.slider('SIZE MIX', s, 'mix', 0, 0.8, 0.05); }
      T.note('Click the terrain or a part to place. SPAM > 1: a clump per click, each turned and sized at random (pines on mountains, clumps of three). Models go in the Decor folder; SCATTER plants them too.');
    },
    // SPAM: copies around the click, dropped onto whatever is under them, each turned + sized at random
    yaw(T) { return T.place.yaw ? T.place.yaw * Math.PI / 180 : (T.st.yaw ??= Math.random() * 6.28); }, // PLACE turn set (R) = that turn, else a random one each time
    spam(T, s, p) {
      const n = s.count || 1, out = []; p = p.clone().add(V(0, T.place.dy, 0));
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.28, d = i ? Math.sqrt(Math.random()) * (s.spread || 16) : 0, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
        const hit = i ? new THREE.Raycaster(V(x, p.y + 60, z), V(0, -1, 0)).intersectObjects([...T.view.pickable, ...(T.app.terrain.mesh && T.app.terrain.group.visible ? [T.app.terrain.mesh] : [])], true)[0] : null;
        const at = i ? (hit ? hit.point : V(x, p.y, z)) : p, k = 1 + (Math.random() - 0.5) * 2 * (s.mix ?? 0.3) * (n > 1 ? 1 : 0);
        const m = makeDecor(s.o, at, i ? Math.random() * 6.28 : this.yaw(T), rng(s.o.vary ? s.o.seed + s.n + i : s.o.seed), null, s.name);
        if (k !== 1) for (const q of m.k) { q.p.Size = q.p.Size.map(v => fmt(v * k)); const c = q.p.CFrame.p; q.p.CFrame = { ...q.p.CFrame, p: [at.x + (c[0] - at.x) * k, at.y + (c[1] - at.y) * k, at.z + (c[2] - at.z) * k].map(fmt) }; }
        out.push(m);
      }
      return out;
    },
    // hand edits on one part (decor.js handEdits): o.pe[number]
    pe(s, ix) { return ((s.o.pe ||= {})[ix] ||= {}); },
    partRows(T, s) {
      const ix = T.st.part, e = this.pe(s, ix), m = T.st.model, P = m?.k[m.ix.indexOf(ix)]?.p; if (!P) { T.st.part = null; return; }
      e.sc ??= 1; e.turn ??= 0; e.d ??= [0, 0, 0];
      T.row('PART ' + ix, btn('COPY', () => { const k = m.base + (s.o.pa ||= []).push(ix) - 1; s.o.pe[k] = { ...structuredClone(e), d: [e.d[0] + 1.5, e.d[1], e.d[2]] }; T.st.part = k; T.render(); }, 'sm', 'A copy beside it (drag it where you want)'),
        btn('DELETE', () => { e.del = 1; T.st.part = null; T.render(); }, 'sm'), btn('RESET', () => { delete s.o.pe[ix]; T.render(); }, 'sm', 'Back to how the maker made it'), btn('DONE', () => { T.st.part = null; T.render(); }, 'sm'));
      T.row('MOVE X Y Z', ...[0, 1, 2].map(k => T.numInput(e.d, k, -1000, 0.1)));
      T.slider('PART SIZE', e, 'sc', 0.2, 3, 0.05); T.slider('PART TURN', e, 'turn', -180, 180, 1);
      const mat = document.createElement('select'); for (const x of MATERIALS) mat.add(new Option(x, x, false, x === P.Material)); mat.onchange = () => { e.Material = mat.value; T.render(); };
      T.row('PART LOOK', T.color(P.Color, v => { e.Color = v; T.render(); }), mat);
      T.note('Drag the orange part to move it. Hand edits are saved with the maker (SAVE TO LIBRARY) and go on every copy you place; with VARIETY above 0 they can land on other parts.');
    },
    // the decor editor fills the main view (and back)
    big(T, on) {
      const pv = T.st.pv; T.st.big = on; T.st.exit?.remove(); T.st.exit = null; T.st.modes?.remove(); T.st.modes = null;
      if (on) {
        pv.cv.classList.add('big'); $('view').append(pv.cv); T.st.exit = btn('BACK TO PANEL (Esc)', () => this.big(T, false), 'sm pri decorExit'); $('view').append(T.st.exit);
        const bar = T.st.modes = document.createElement('div'); bar.className = 'decorModes'; // the transform icons, for the picked part
        for (const [m, ic, l] of [['move', 'move', 'MOVE (G)'], ['turn', 'turn', 'TURN (R)'], ['size', 'size', 'SIZE (T)'], ['points', 'pencil', 'POINTS (Tab): corners, edges, faces']]) { const b = btn('', () => this.mode(T, m), 'sm' + (pv.tmode === m ? ' on' : ''), l); b.dataset.m = m; b.innerHTML = icon(ic); bar.append(b); }
        $('view').append(bar); pv.keepView = false; T.app.status('DECOR EDIT VIEW: drag = turn, wheel = zoom, right-drag = pan; click parts or joints to edit. Esc = back'); }
      else pv.cv.classList.remove('big');
      T.render();
    },
    // keys in the decor edit view: G move, R turn, T size, Tab points, Delete = the picked part (never the map's parts)
    key(T, s, e) {
      if (!T.st.big || e.ctrlKey || e.metaKey) return false;
      const k = e.key.toLowerCase(), mode = { g: 'move', r: 'turn', t: 'size' }[k];
      if (mode) this.mode(T, mode); else if (k === 'tab') this.mode(T, T.st.pv.tmode === 'points' ? 'move' : 'points');
      else if (k === 'delete' || k === 'backspace') { if (T.st.part != null) { this.pe(s, T.st.part).del = 1; T.st.part = null; T.render(); } }
      else return false;
      return true;
    },
    mode(T, m) { const pv = T.st.pv; pv.tmode = m; for (const b of T.st.modes?.children || []) b.classList.toggle('on', b.dataset.m === m); this.draw(T, T.cur); T.app.status(`DECOR ${m.toUpperCase()}: ${{ move: 'drag the picked part', turn: 'drag left / right on the picked part', size: 'drag up / down on the picked part', points: 'drag a blue corner, edge or face point of the picked part' }[m]}${T.st.part == null ? ' (click a part first)' : ''}`); },
    cancel(T) { if (T.st.big) { this.big(T, false); return true; } if (T.st.part != null) { T.st.part = null; T.render(); return true; } return false; },
    load(T, s, name, o) { s.name = name; s.o = structuredClone(o); T.st.bone = null; T.st.part = null; if (T.st.pv) T.st.pv.keepView = false; T.render(); },
    spot(T, e) { const p = T.app.terrain.hit(e); if (p) return p; const h = T.pick(e); return h ? h.point : T.ground(e, 0); },
    hover(T, s, e) {
      const p = this.spot(T, e); if (!p) return T.view.ghost([]);
      T.view.ghost(makeDecor(s.o, p.clone().add(V(0, T.place.dy, 0)), this.yaw(T), rng(s.o.vary ? s.o.seed + s.n : s.o.seed)).k.map(q => ({ ...q.p, tint: 0x9fe08a })));
    },
    click(T, s, e) {
      const p = this.spot(T, e); if (!p) return;
      const ms = this.spam(T, s, p);
      T.doc.run('Place ' + s.name, () => { for (const m of ms) T.doc.add(m, T.folder('Decor')); }); s.n += ms.length; T.st.yaw = Math.random() * 6.28;
      T.app.status(`${ms.length} × ${s.name} placed (${ms.reduce((a, m) => a + m.k.length, 0)} parts)`);
    },
    close(T) { T.view.ghost([]); T.st.exit?.remove(); T.st.modes?.remove(); const pv = T.st.pv; if (pv) { pv.cv.remove(); pv.r.dispose(); pv.r.forceContextLoss(); } T.st.pv = null; },
  },
  light: {
    title: 'LIGHT', terrain: true,
    help: 'LIGHT: sun, sky, fog + SHADERS (ReShade-style: occlusion, bloom, colour grade, vignette, depth of field). COPY LIGHTING LINE sets Studio to match.',
    s: {},
    preview(T) { T.view.applyLight(); },
    ui(T) {
      const L = T.view.light, set = o => { Object.assign(L, o); T.view.applyLight(); T.render(); };
      T.row('LOOK', ...Object.entries(LIGHT_PRESETS).map(([k, o]) => btn(k, () => set({ ...LIGHT_DEF, ...o }), 'sm')));
      T.slider('TIME', L, 'time', 0, 24, 0.1);
      T.slider('SUN TURN', L, 'turn', 0, 360, 1);
      T.chips('DAY CYCLE', L, 'cycle', [false, true], ['OFF', 'ON']);
      T.chips('SKY', L, 'sky', [false, true], ['EDITOR', 'SKY']);
      T.slider('FOG', L, 'fog', 0, 1, 0.01);
      T.row('HAZE', T.color(L.haze, v => set({ haze: v })));
      T.fold('ADVANCED OPTIONS', () => {
        T.slider('SUN', L, 'sun', 0, 2, 0.05); T.slider('AMBIENT', L, 'amb', 0, 2, 0.05); T.slider('SHINE', L, 'env', 0, 1.5, 0.05); T.slider('EXPOSURE', L, 'exp', 0.4, 2, 0.05);
      });
      this.shaders(T);
      T.buttons(['COPY LIGHTING LINE', () => { navigator.clipboard.writeText(lightingLua(L) + ' ' + T.view.fx.lua(a => `Color3.fromRGB(${a.join(', ')})`)).then(() => T.app.status('Copied: paste it in the Studio command bar, press Enter'), () => T.app.status('Copy failed')); }, 'sm pri']);
      T.note('Textures: Roblox\'s own material packs. Low sun (TIME 7 or 17) shows the bumps best. SKY swaps the editor background for the sky colour.');
    },
    // SHADERS: ReShade-style stack. Roblox gets Bloom / ColorCorrection / DepthOfField / SunRays; occlusion, vibrance, split tone, vignette, sharpen, grain stay editor-only
    shaders(T) {
      const F = T.view.fx, s = F.s, set = o => { Object.assign(s, o); F.apply(); T.render(); };
      const pre = Object.keys(FX_PRESETS).map(k => btn(k, () => set({ ...FX_DEF, ...FX_PRESETS[k] }), 'sm'));
      T.row('SHADERS', ...pre);
      T.chips('EFFECTS', s, 'on', [false, true], ['OFF', 'ON']);
      if (!s.on) return T.note('SHADERS: pick a look above, or ON to tune every effect like ReShade.');
      const sl = (label, key, lo, hi, st) => { const r = T.slider(label, s, key, lo, hi, st); r.querySelectorAll('input').forEach(i => i.addEventListener('input', () => F.apply())); return r; };
      T.fold('LIGHT + SHADOW', () => { sl('OCCLUSION', 'ao', 0, 1.5, 0.05); sl('BLOOM', 'bloom', 0, 2, 0.05); sl('BLOOM SIZE', 'bloomSize', 0, 1, 0.05); sl('BLOOM FROM', 'bloomThresh', 0, 1, 0.05); sl('SUN RAYS', 'rays', 0, 1, 0.05); }, true);
      T.fold('COLOUR', () => {
        sl('BRIGHTNESS', 'bright', -0.3, 0.3, 0.01); sl('CONTRAST', 'contrast', -0.5, 0.5, 0.01); sl('SATURATION', 'sat', -1, 1, 0.01); sl('VIBRANCE', 'vibrance', -1, 1, 0.01);
        sl('WARMTH', 'temp', -1, 1, 0.01); sl('TINT', 'tint', -1, 1, 0.01);
        T.row('SPLIT TONE', T.color(s.shadow, v => set({ shadow: v })), T.color(s.high, v => set({ high: v }))); sl('SPLIT', 'split', 0, 1, 0.01);
      }, true);
      T.fold('LENS', () => { sl('VIGNETTE', 'vignette', 0, 1, 0.01); sl('SHARPEN', 'sharpen', 0, 1, 0.01); sl('GRAIN', 'grain', 0, 1, 0.01); sl('COLOUR FRINGE', 'ca', 0, 1, 0.01); sl('DEPTH BLUR', 'dof', 0, 1, 0.01); sl('FOCUS AT', 'focus', 5, 300, 1); });
      T.note('Studio gets BLOOM, BRIGHTNESS / CONTRAST / SATURATION / WARMTH (ColorCorrection), DEPTH BLUR and SUN RAYS. OCCLUSION, VIBRANCE, SPLIT TONE, VIGNETTE, SHARPEN, GRAIN, FRINGE are only for the editor and screenshots.');
    },
  },
};
// ---- STUDIO-STYLE building (part terrain, after the Deepwoken-style terrain tutorial)
// TERRAIN > BLOXY: the block settings rows (terrain.js draws the blocks from the height map)
function studioRows(T, s) {
  paletteRow(T, s);
  T.chips('GRASS CAP', s, 'cap', CAPS, ['FLUSH', 'INSET', 'OVERHANG', 'NONE']);
  T.slider('CAP THICK', s, 'thick', 0.2, 4, 0.1); T.slider('TURN', s, 'rot', 0, 30, 1); T.slider('MESSY GRASS', s, 'messy', 0, 3, 0.1);
  T.fold('PART OPTIONS', () => {
    T.slider('BLOCK SIZE', s, 'cell', 8, 48, 2); T.slider('STEP HEIGHT', s, 'step', 1, 12, 0.5); T.slider('TILT', s, 'tilt', 0, 10, 0.5);
    if (s.cap === 'inset') T.slider('INSET', s, 'inset', 0.2, 4, 0.1);
    T.slider('LAYERS', s, 'layers', 0, 3, 1); T.slider('CLIFF ROCKS', s, 'cliff', 0, 4, 1); T.slider('MERGE', s, 'merge', 1, 6, 1);
    T.slider('DETAILED AREA', s, 'core', 0.2, 1.5, 0.05); T.chips('WATER PLANES', s, 'water', [false, true], ['OFF', 'ON']);
    T.row('PART SEED', T.numInput(s, 'seed', 1, 1), btn('NEW SHAPE', () => { s.seed = 1 + Math.floor(Math.random() * 1e6); T.render(); }, 'sm'));
    T.note('Grass sits on rock; caps a third sunk in, a hair apart so tops never Z-fight. DETAILED AREA: outside it, bigger plainer blocks (background).');
  });
}
const STUDIO_TOOLS = {
  rocks: spamTool('ROCKS', 'ROCKS: click or drag to spam big turned rock blocks (they get smaller as they rise) with grass on top. One undo step a drag.',
    { size: 10, count: 2, levels: 2, taper: 0.75, rot: 90, tilt: 6, cap: 'flush', thick: 1, inset: 1, messy: 1, palette: 'MOSSY' },
    (T, s) => { T.slider('SIZE', s, 'size', 2, 60, 1); T.slider('BLOCKS', s, 'count', 1, 8, 1); T.slider('STACK', s, 'levels', 1, 6, 1); T.chips('GRASS CAP', s, 'cap', CAPS, ['FLUSH', 'INSET', 'OVERHANG', 'NONE']);
      T.fold('ADVANCED OPTIONS', () => { T.slider('NARROW UP', s, 'taper', 0.4, 1, 0.05); T.slider('TURN', s, 'rot', 0, 90, 1); T.slider('TILT', s, 'tilt', 0, 30, 1); T.slider('CAP THICK', s, 'thick', 0.2, 4, 0.1); if (s.cap === 'inset') T.slider('INSET', s, 'inset', 0.2, 4, 0.1); T.slider('MESSY GRASS', s, 'messy', 0, 3, 0.1); }); },
    rockCluster, 'Big masses in the back make the map feel huge; keep walk areas flat. Mix dark and bright (PALETTE).'),
  pillars: spamTool('PILLARS', 'PILLARS: click or drag: tall stacked columns that narrow as they rise (basalt, hoodoos), capped.', { ...SPAM_DEF, size: 6, count: 3, tall: 1.2 }, spamRows, SPAM.PILLARS, 'TALL stretches them; TURN 0 = straight stacks.'),
  slabs: spamTool('SLABS', 'SLABS: click or drag: flat plates stacked and shifted (shelf stone, layered outcrops).', { ...SPAM_DEF, size: 10, count: 2 }, spamRows, SPAM.SLABS, 'TALL = more plates. Good on slopes and at cliff feet.'),
  boulders: spamTool('BOULDERS', 'BOULDERS: click or drag: chunky tumbled blocks, half sunk, moss on top.', { ...SPAM_DEF, size: 6, count: 4, tilt: 12 }, spamRows, SPAM.BOULDERS, 'TILT tumbles them more. Use [ and ] to sink them deeper.'),
  pebbles: spamTool('PEBBLES', 'PEBBLES: click or drag: lots of small flat stones (riverbeds, path edges).', { ...SPAM_DEF, size: 6, count: 4, cap: 'none' }, spamRows, SPAM.PEBBLES, 'COUNT x 6 stones in SIZE studs.'),
  water: {
    title: 'WATER PLANES', clicks: true, terrain: true,
    help: 'WATER PLANES: click where the water top goes: a dark bottom, a see-through middle and a top plane (the part way to do water).',
    place: true, s: { w: 48, d: 48, depth: 4, palette: 'MOSSY', rise: 0.5 },
    sample(s) { return waterLayers(V(), Math.min(s.w, 24), Math.min(s.d, 24), s, PALETTES[s.palette] || PALETTES.MOSSY); },
    preview(T, s) { T.samplePv(this.sample(s)); },
    ui(T, s) { T.samplePv(this.sample(s), true); paletteRow(T, s); T.placeRow(); T.slider('WIDTH', s, 'w', 4, 400, 2); T.slider('LENGTH', s, 'd', 4, 400, 2); T.slider('DEPTH', s, 'depth', 1, 20, 0.5); T.slider('RAISE', s, 'rise', -4, 8, 0.25); T.note('No CanCollide: players walk on the bottom. Glass top shines in the LIGHT panel.'); },
    at(T, s, e) { const p = ROCK_SPOT(T, e); return p && p.clone().add(V(0, s.rise, 0)); },
    make(T, s, p) { return T.placed(waterLayers(p, s.w, s.d, s, PALETTES[s.palette] || PALETTES.MOSSY), p); },
    hover(T, s, e) { const p = this.at(T, s, e); T.view.ghost(p ? this.make(T, s, p).map(q => ({ ...q.p, tint: 0x6fb6e8 })) : []); },
    click(T, s, e) { const p = this.at(T, s, e); if (!p) return; T.doc.run('Water planes', () => { const m = T.doc.add({ c: 'Model', n: 'Water' }, T.folder('Studio')); for (const q of this.make(T, s, p)) T.doc.add(q, m); }); T.app.status('Water placed'); },
  },
  // UltiBuild's CAP / CLIFF / GRASS (studio.js capPlate, cliffStack, mossStroke); they sit under DECOR in the TERRAIN box
  cap: {
    title: 'CAP', clicks: true, terrain: true,
    help: 'CAP: click a part (also inside models) or a terrain block: a plate on its top face (any turn), overhanging the sides. Or select parts and CAP SELECTION.',
    s: { palette: 'MOSSY', thick: 0.6, over: 0.3, messy: 1 },
    sample(s) { const F = { p: V(0, 2.5, 0), X: V(1, 0, 0), Y: V(0, 1, 0), Z: V(0, 0, 1), s: [8, 5, 8] }, pal = PALETTES[s.palette] || PALETTES.MOSSY; return [studioPart('Rock', F.s, F.p, F, pal.rock[1] || pal.rock[0], pal.rockMat[0]), ...this.makeF(F, s, rng(3))]; },
    preview(T, s) { T.samplePv(this.sample(s)); },
    ui(T, s) {
      T.samplePv(this.sample(s), true); paletteRow(T, s); T.slider('THICK', s, 'thick', 0.1, 4, 0.1); T.slider('OVERHANG', s, 'over', -2, 2, 0.05); T.slider('MESSY GRASS', s, 'messy', 0, 3, 0.1);
      T.buttons(['CAP SELECTION', () => this.apply(T, s), 'sm pri']);
      T.note('OVERHANG below 0 = inset: a rock rim shows. Thin caps = modern sleek look; thick = old blocky games. Messy bits only on flat-topped parts.');
    },
    make(T, s, n, r) { return this.makeF(M.frameOf(n), s, r); },
    makeF(F, s, r) { const pal = PALETTES[s.palette] || PALETTES.MOSSY, c = capPlate(F, s.thick, s.over, { top: pal.grass, topMat: pal.grassMat }, r); if (!c) return []; return [c.part, ...(c.axis === 1 ? messyFor({ ...F, s: F.s.map((v, i) => (i === 1 ? v : v + 2 * s.over)) }, { ...s, thick: s.thick * 0.8 }, r, pal) : [])]; },
    // a doc part (any depth, inside models too) or one block of the BLOXY / VOXEL terrain (instanced mesh)
    target(T, e) {
      const r = T.view.ray(e.clientX, e.clientY), tm = T.app.terrain.mesh;
      const hits = [...(tm ? r.intersectObject(tm, true) : []), ...r.intersectObjects(T.view.pickable.filter(m => m.visible), false)].sort((a, b) => a.distance - b.distance);
      for (const h of hits) {
        const n = T.doc.get(h.object.userData.id); if (n) { if (n.props.Locked) continue; return { node: n, F: M.frameOf(n) }; }
        if (h.instanceId == null) continue;
        const m = new THREE.Matrix4(); h.object.getMatrixAt(h.instanceId, m); m.premultiply(h.object.matrixWorld);
        const p = V(), q = new THREE.Quaternion(), sc = V(); m.decompose(p, q, sc);
        return { F: { p, X: V(1, 0, 0).applyQuaternion(q), Y: V(0, 1, 0).applyQuaternion(q), Z: V(0, 0, 1).applyQuaternion(q), s: [sc.x, sc.y, sc.z] } };
      }
      return null;
    },
    hover(T, s, e) { const h = this.target(T, e); T.view.ghost(h ? this.makeF(h.F, s, rng(1)).map(q => ({ ...q.p, tint: 0x9fe08a })) : []); },
    click(T, s, e) {
      const h = this.target(T, e); if (!h) return T.app.status('CAP: click a part or a terrain block');
      if (h.node) return this.add(T, [h.node], s);
      const L = this.makeF(h.F, s, rng(Math.floor(Math.random() * 1e6))); if (!L.length) return;
      T.doc.run('Cap', () => { const d = T.folder('Decor'), m = d.kids.find(k => k.cls === 'Model' && k.name === 'Caps') || T.doc.add({ c: 'Model', n: 'Caps' }, d); for (const q of L) T.doc.add(q, m); });
      T.app.status(`${L.length} cap parts added (Decor > Caps)`);
    },
    add(T, ps, s) { let k = 1, n = 0; T.doc.run('Cap', () => { for (const p of ps) for (const q of this.make(T, s, p, rng(Math.floor(Math.random() * 1e6) + k++))) { T.doc.add(q, p.parent, p.parent.kids.indexOf(p) + 1); n++; } }); T.app.status(`${n} cap parts added`); },
    apply(T, s) { const ps = T.doc.partsUnder(T.app.selected()).filter(isBlock); if (!ps.length) return T.app.status('Select block parts to cap'); this.add(T, ps, s); },
    close(T) { T.view.ghost([]); },
  },
  cliff: {
    title: 'CLIFF', clicks: true, terrain: true, place: true,
    help: 'CLIFF: click two corners on the ground: stacked rock slabs, each smaller and turned, with caps. R turns it, [ ] sinks / lifts it.',
    s: { ...CLIFF_DEF },
    sample(s) { return cliffStack(V(-8, 0, -6), V(8, 0, 6), s, rng(s.seed)); },
    preview(T, s) { T.samplePv(this.sample(s)); },
    ui(T, s) {
      T.samplePv(this.sample(s), true);
      T.row('PRESET', ...Object.entries(CLIFF_PRESETS).map(([k, P]) => btn(k, () => { Object.assign(s, CLIFF_DEF, P, { palette: s.palette, seed: s.seed }); T.render(); T.refresh(); }, 'sm')));
      paletteRow(T, s); T.slider('HEIGHT', s, 'height', 2, 160, 1); T.slider('LAYERS', s, 'layers', 1, 16, 1);
      T.slider('INSET', s, 'inset', -3, 6, 0.1); T.chips('CAP', s, 'cap', [true, false], ['ON', 'OFF']);
      T.fold('SHAPE', () => {
        T.slider('CURVE', s, 'curve', 0.3, 3, 0.05); T.slider('VARY HEIGHTS', s, 'vary', 0, 1, 0.05); T.slider('SPLIT', s, 'split', 1, 6, 1);
        T.note('INSET below 0 = an overhang (wider on top). CURVE above 1 = steep foot and a narrow top; below 1 = a fast step-in then straight. SPLIT breaks each layer into chunks.');
      }, true);
      T.fold('MESSY', () => { T.slider('TURN', s, 'jitter', 0, 45, 1); T.slider('TILT', s, 'tilt', 0, 15, 0.5); T.slider('WANDER', s, 'wander', 0, 6, 0.1); });
      T.fold('EXTRAS', () => { T.slider('LEDGES', s, 'ledges', 0, 12, 1); T.slider('RUBBLE', s, 'rubble', 0, 30, 1); T.slider('CAP THICK', s, 'capThick', 0.1, 3, 0.05); T.slider('CAP OVERHANG', s, 'capOver', -1.5, 2, 0.05); T.slider('MESSY GRASS', s, 'messy', 0, 3, 0.1); });
      T.row('SHAPE SEED', T.numInput(s, 'seed', 1, 1), btn('NEW SHAPE', () => { s.seed = 1 + Math.floor(Math.random() * 1e6); T.render(); T.refresh(); }, 'sm'));
      T.placeRow(); T.note('First click = one corner, second = the other. Esc drops the first corner. The view ghost shows the real cliff.');
    },
    spot(T, e) { const p = T.app.terrain.hit(e); if (p) return p; const h = T.pick(e); return h ? h.point : T.ground(e, 0); },
    make(T, s, a, b) { return T.placed(cliffStack(a, b, s, rng(s.seed)), V((a.x + b.x) / 2, Math.min(a.y, b.y), (a.z + b.z) / 2)); },
    hover(T, s, e) { const p = this.spot(T, e); if (!p) return; const a = T.st.a; T.view.ghost(a ? this.make(T, s, a, p).map(q => ({ ...q.p, tint: 0xcfd6e0 })) : [T.dot(p)]); },
    click(T, s, e) {
      const p = this.spot(T, e); if (!p) return;
      if (!T.st.a) { T.st.a = p; return T.app.status('CLIFF: now click the other corner'); }
      const L = this.make(T, s, T.st.a, p); T.st.a = null; T.view.ghost([]); if (!L.length) return T.app.status('CLIFF: the corners are too close');
      T.doc.run('Cliff', () => { const m = T.doc.add({ c: 'Model', n: 'Cliff' }, T.folder('Decor')); for (const q of L) T.doc.add(q, m); }); T.app.status(`Cliff: ${L.length} parts`);
      s.seed = 1 + Math.floor(Math.random() * 1e6); T.refresh(); // the next cliff gets its own shape
    },
    cancel(T) { if (!T.st.a) return false; T.st.a = null; T.view.ghost([]); T.app.status('First corner dropped'); return true; },
    close(T) { T.st.a = null; T.view.ghost([]); },
  },
  grass: {
    title: 'GRASS', clicks: true, terrain: true,
    help: 'GRASS: LINE = click points along a surface, Enter builds; BRUSH = drag. Moss cushions + grass tufts on any surface (floors, walls, rocks).',
    s: { mode: 'brush', kind: 'both', width: 4, density: 1, blade: 0.8, moss: [72, 96, 50], grass: [106, 140, 66] },
    sample(s) { const flat = p => ({ p: V(p.x, 0, p.z), n: V(0, 1, 0) }), F = { X: V(1, 0, 0), Y: V(0, 1, 0), Z: V(0, 0, 1) }; return [studioPart('Ground', [16, 1, 8], V(0, -0.5, 0), F, [120, 110, 96], 'Slate'), ...mossStroke([V(-5, 0, 0), V(5, 0, 0)], [V(0, 1, 0), V(0, 1, 0)], { ...s, width: Math.min(s.width, 6) }, rng(4), flat)]; },
    preview(T, s) { T.samplePv(this.sample(s)); },
    ui(T, s) {
      T.samplePv(this.sample(s), true);
      T.chips('MODE', s, 'mode', ['brush', 'line'], ['BRUSH (DRAG)', 'LINE (CLICKS + ENTER)']); T.chips('MAKE', s, 'kind', ['both', 'moss', 'grass'], ['MOSS + GRASS', 'MOSS', 'GRASS']);
      T.slider('WIDTH', s, 'width', 0.5, 30, 0.5); T.slider('DENSITY', s, 'density', 0.1, 5, 0.1); T.slider('BLADE HEIGHT', s, 'blade', 0.2, 4, 0.1);
      T.row('COLOURS', Object.assign(T.color(s.moss, v => { s.moss = v; T.refresh(); }), { title: 'Moss' }), Object.assign(T.color(s.grass, v => { s.grass = v; T.refresh(); }), { title: 'Grass blades' }));
      if (s.mode === 'line') T.buttons(['BUILD (Enter)', () => this.apply(T, s), 'sm pri'], ['CLEAR POINTS (Esc)', () => this.cancel(T)]);
      T.note(`Denser and bigger in the middle, thinning at the edges. No collide, no shadow; new strokes go through old ones. Up to ${MOSS_MAX} parts a stroke.`);
    },
    // the surface under the mouse / under a spot: point + normal (old moss and blades do not count)
    hitList(T, ray) { const tm = T.app.terrain.mesh, hits = ray.intersectObjects([...(tm ? [tm] : []), ...T.view.pickable.filter(m => m.visible)], true); return hits.find(h => !['Moss', 'Blade'].includes(T.doc.get(h.object.userData.id)?.name)); },
    surf(h) { if (!h) return null; const n = (h.face?.normal || V(0, 1, 0)).clone(); if (h.instanceId != null) { const im = new THREE.Matrix4(); h.object.getMatrixAt(h.instanceId, im); n.transformDirection(im); } n.transformDirection(h.object.matrixWorld); return { p: h.point.clone(), n }; },
    at(T, e) { return this.surf(this.hitList(T, T.view.ray(e.clientX, e.clientY))); },
    build(T, s, pts) {
      if (!pts.length) return; const cast = (o, d) => this.surf(this.hitList(T, new THREE.Raycaster(o, d.clone().normalize(), 0, d.length())));
      const L = mossStroke(pts.map(q => q.p), pts.map(q => q.n), s, Math.random, cast); T.view.ghost([]); if (!L.length) return T.app.status('GRASS: nothing under the stroke');
      T.doc.run('Grass', () => { const m = T.doc.add({ c: 'Model', n: 'Grass' }, T.folder('Decor')); for (const q of L) T.doc.add(q, m); }); T.app.status(`Grass: ${L.length} parts`);
    },
    dots(T) { T.view.ghost((T.st.pts || []).map(q => T.dot(q.p))); },
    hover(T, s, e) { const h = this.at(T, e); if (s.mode === 'brush' && h) T.app.terrain.showRing(h.p, s.width / 2); },
    down(T, s, e) { const h = this.at(T, e); if (!h) return; T.st.pts ||= []; T.st.pts.push(h); this.dots(T); T.st.on = s.mode === 'brush'; },
    drag(T, s, e) { this.hover(T, s, e); if (!T.st.on) return; const h = this.at(T, e); if (h && h.p.distanceTo(T.st.pts.at(-1).p) > Math.max(0.5, s.width * 0.4)) { T.st.pts.push(h); this.dots(T); } },
    up(T, s) { if (!T.st.on) return; T.st.on = false; const P = T.st.pts; T.st.pts = null; this.build(T, s, P || []); },
    apply(T, s) { const P = T.st.pts; T.st.pts = null; this.build(T, s, P || []); },
    cancel(T) { if (!T.st.pts?.length) return false; T.st.pts = null; T.view.ghost([]); return true; },
    close(T) { T.st.pts = null; T.view.ghost([]); T.app.terrain.showRing(null); },
  },
  optimize: {
    title: 'OPTIMIZE',
    help: 'OPTIMIZE: find parts nobody can see (fully inside another solid block) and tiny bits; REMOVE deletes them (one undo step). Nothing selected = the whole map.',
    s: { hidden: true, tiny: 0 },
    find(T, s) {
      const sel = T.app.selected(), parts = T.doc.partsUnder(sel.length ? sel : T.doc.root.kids).filter(n => n.props.Size && n.props.CFrame), go = new Set();
      if (s.hidden) for (const id of hiddenParts(parts.map(n => ({ id: n.id, ...M.frameOf(n), solid: isBlock(n) && !(n.props.Transparency > 0) })))) go.add(id);
      if (s.tiny) for (const n of parts) if (Math.max(...n.props.Size) < s.tiny) go.add(n.id);
      return [parts, [...go].map(id => T.doc.get(id))];
    },
    ui(T, s) {
      T.chips('HIDDEN INSIDE', s, 'hidden', [true, false], ['FIND', 'SKIP']); T.slider('TINY UNDER', s, 'tiny', 0, 2, 0.05);
      const [all, go] = this.find(T, s);
      T.note(`${go.length} of ${all.length} parts can go (red in the view)${T.app.selected().length ? ' in the selection' : ' in the whole map'}.`);
      T.buttons([`REMOVE ${go.length}`, () => this.apply(T, s), 'sm pri']);
      T.note('Fewer parts = faster maps on phones. Also: UNGROUP is free, but every part counts, so prefer bigger plain blocks (BLOXY MERGE, bigger BLOCK SIZE). Baking parts into one mesh needs Roblox to upload the mesh (Studio\'s 3D Importer), so the browser cannot do it yet.');
    },
    preview(T, s) { T.view.ghost(this.find(T, s)[1].map(n => ({ ...n.props, tint: 0xff4d4d }))); },
    apply(T, s) { const go = this.find(T, s)[1]; if (!go.length) return T.app.status('Nothing to remove'); T.doc.run('Optimize', () => { for (const n of go) T.doc.remove(n); }); T.app.status(`Optimized: removed ${go.length} hidden / tiny parts`); T.render(); },
    close(T) { T.view.ghost([]); },
  },
  roughen: {
    title: 'ROUGHEN',
    help: 'ROUGHEN: break the grid on the selection: turn, size and shade each part a little; FIX Z-FIGHT nudges overlapping tops apart.',
    s: { rot: 8, tilt: 2, size: 0.1, shade: 0.06 },
    ui(T, s) {
      T.slider('TURN', s, 'rot', 0, 45, 1); T.slider('TILT', s, 'tilt', 0, 15, 0.5); T.slider('SIZE', s, 'size', 0, 0.5, 0.01); T.slider('SHADE', s, 'shade', 0, 0.3, 0.01);
      T.buttons(['ROUGHEN', () => this.apply(T, s), 'sm pri'], ['FIX Z-FIGHT', () => this.zfix(T)]);
      T.note('Not locked to one plane: small random turns make part terrain look natural. Run FIX Z-FIGHT after layering grass.');
    },
    parts(T) { return T.doc.partsUnder(T.app.selected()); },
    apply(T, s) {
      const ps = this.parts(T); if (!ps.length) return T.app.status('Select parts to roughen'); const r = Math.random, D = Math.PI / 180;
      T.doc.run('Roughen', () => { for (const n of ps) {
        const m = cfToMatrix(n.props.CFrame), pos = V().setFromMatrixPosition(m); m.setPosition(0, 0, 0);
        m.premultiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler((r() - 0.5) * 2 * s.tilt * D, (r() - 0.5) * 2 * s.rot * D, (r() - 0.5) * 2 * s.tilt * D))).setPosition(pos);
        T.doc.set(n, 'p:CFrame', matrixToCF(m)); T.doc.set(n, 'p:Size', n.props.Size.map(v => fmt(v * (1 + (r() - 0.5) * 2 * s.size))));
        const k = 1 + (r() - 0.5) * 2 * s.shade; T.doc.set(n, 'p:Color', n.props.Color.map(v => Math.round(Math.min(255, v * k))));
      } });
      T.app.status(`Roughened ${ps.length} parts`);
    },
    zfix(T) {
      const ps = this.parts(T); if (!ps.length) return T.app.status('Select parts first');
      const list = ps.map(n => { const F = M.frameOf(n), c = []; for (const a of [-1, 1]) for (const b of [-1, 1]) for (const e of [-1, 1]) c.push(F.p.clone().addScaledVector(F.X, a * F.s[0] / 2).addScaledVector(F.Y, b * F.s[1] / 2).addScaledVector(F.Z, e * F.s[2] / 2));
        return { id: n.id, top: Math.max(...c.map(v => v.y)), box: [Math.min(...c.map(v => v.x)), Math.min(...c.map(v => v.z)), Math.max(...c.map(v => v.x)), Math.max(...c.map(v => v.z))] }; });
      const dy = zNudge(list); if (!dy.size) return T.app.status('No Z-fighting tops found');
      T.doc.run('Fix Z-fight', () => { for (const [id, y] of dy) { const n = T.doc.get(id), c = structuredClone(n.props.CFrame); c.p[1] = fmt(c.p[1] + y); T.doc.set(n, 'p:CFrame', c); } });
      T.app.status(`Nudged ${dy.size} parts apart (Z-fight fixed)`);
    },
  },
};
const ROCK_SPOT = (T, e) => STUDIO_TOOLS.rocks.spot(T, e);
const CLIFF_PRESETS = { // CLIFF > PRESET: a starting point, every number stays editable
  'STEPPED': { layers: 5, inset: 1.2, curve: 1, jitter: 6 },
  'MESA': { layers: 3, inset: 0.3, curve: 2, vary: 0.4, ledges: 2, rubble: 6, jitter: 3 },
  'SPIRE': { height: 40, layers: 8, inset: 0.6, curve: 0.8, jitter: 12, tilt: 2, wander: 0.8 },
  'OVERHANG': { layers: 5, inset: -0.8, curve: 1.6, jitter: 5, capOver: 0.8 },
  'BROKEN': { layers: 4, split: 3, jitter: 14, tilt: 4, wander: 1.5, rubble: 12, vary: 0.5 },
  'LAYERED': { height: 22, layers: 10, inset: 0.4, vary: 0.6, jitter: 3, ledges: 4 },
};
// a brush tool that spams clusters like ROCKS: the view ghost is the real next cluster (same seed), the panel shows a turntable sample
function spamRows(T, s) {
  T.slider('SIZE', s, 'size', 1, 60, 0.5); T.slider('COUNT', s, 'count', 1, 12, 1); T.slider('TALL', s, 'tall', 0.3, 3, 0.05); T.chips('CAP', s, 'cap', CAPS, ['FLUSH', 'INSET', 'OVERHANG', 'NONE']);
  T.fold('ADVANCED OPTIONS', () => { T.slider('TURN', s, 'rot', 0, 90, 1); T.slider('TILT', s, 'tilt', 0, 40, 1); T.slider('CAP THICK', s, 'thick', 0.1, 3, 0.05); if (s.cap === 'inset') T.slider('INSET', s, 'inset', 0.2, 4, 0.1); T.slider('MESSY GRASS', s, 'messy', 0, 3, 0.1); });
}
function spamTool(title, help, s, rows, gen, note) {
  return {
    title, clicks: true, terrain: true, place: true, help, s: { gap: 8, palette: 'MOSSY', ...s },
    sample(T, s) { return gen(V(), s, rng(T.st.seed ??= 1 + Math.floor(Math.random() * 1e6))); },
    preview(T, s) { T.samplePv(this.sample(T, s)); },
    ui(T, s) { T.samplePv(this.sample(T, s), true); paletteRow(T, s); rows(T, s); T.slider('DRAG GAP', s, 'gap', 2, 40, 1); T.placeRow(); T.note(note + ' The view ghost is the exact next one; NEW SHAPE rolls another.'); T.buttons(['NEW SHAPE', () => { T.st.seed = null; T.refresh(); }]); },
    spot(T, e) { const p = T.app.terrain.hit(e); if (p) return p; const h = T.pick(e); return h ? h.point : T.ground(e, 0); },
    make(T, s, p) { const L = T.placed(gen(p, s, rng(T.st.seed ??= 1 + Math.floor(Math.random() * 1e6))), p); T.st.seed = null; return L; },
    hover(T, s, e) { if (T.st.list) return; const p = this.spot(T, e); T.view.ghost(p ? T.placed(gen(p, s, rng(T.st.seed ??= 1 + Math.floor(Math.random() * 1e6))), p).map(q => ({ ...q.p, tint: q.n === 'Grass' ? 0x9fe08a : 0xcfd6e0 })) : []); },
    down(T, s, e) { const p = this.spot(T, e); if (!p) return; T.st.list = this.make(T, s, p); T.st.last = p; this.show(T); },
    drag(T, s, e) { if (!T.st.list) return; const p = this.spot(T, e); if (!p || p.distanceTo(T.st.last) < s.gap) return; T.st.last = p; T.st.list.push(...this.make(T, s, p)); this.show(T); },
    up(T) { const L = T.st.list; T.st.list = null; T.view.ghost([]); if (!L?.length) return; T.doc.run(title, () => { const m = T.doc.add({ c: 'Model', n: title[0] + title.slice(1).toLowerCase() }, T.folder('Studio')); for (const q of L) T.doc.add(q, m); }); T.app.status(`${title}: ${L.length} parts`); T.refresh(); },
    show(T) { T.view.ghost(T.st.list.map(q => ({ ...q.p, tint: q.n === 'Grass' ? 0x9fe08a : 0xcfd6e0 }))); },
    close(T) { T.st.list = null; T.view.ghost([]); },
  };
}
function messyFor(F, s, r, pal) { const out = []; for (let i = Math.round(s.messy * (1 + r() * 2)); i > 0; i--) out.push(...rockMessy(F, s, r, pal)); return out; }
function rockMessy(F, s, r, pal) { // one small grass slab on an edge of the top (same as the generator's messy grass)
  const side = Math.floor(r() * 4), u = r() - 0.5, e = 0.5 - r() * 0.15, x = side < 2 ? (side ? e : -e) * F.s[0] : u * F.s[0], z = side < 2 ? u * F.s[2] : (side === 2 ? e : -e) * F.s[2], t = s.thick * (0.5 + r() * 0.6);
  const yaw = new THREE.Quaternion().setFromAxisAngle(F.Y, (r() - 0.5) * 1.2), X = F.X.clone().applyQuaternion(yaw), Z = F.Z.clone().applyQuaternion(yaw);
  return [studioPart('Grass', [1.2 + r() * Math.min(5, F.s[0] * 0.3), t, 1 + r() * Math.min(4, F.s[2] * 0.3)], F.p.clone().addScaledVector(F.X, x).addScaledVector(F.Z, z).addScaledVector(F.Y, F.s[1] / 2 + t * 0.3 + r() * 0.05), { X, Y: F.Y, Z }, pal.grass[Math.floor(r() * pal.grass.length)], pal.grassMat)];
}
function paletteRow(T, s) {
  T.row('PALETTE', ...Object.entries(PALETTES).map(([k, p]) => { const b = btn((p.custom ? '★ ' : '') + k, () => { s.palette = k; T.render(); T.refresh(); }, s.palette === k ? 'sm on' : 'sm', p.custom ? 'Your palette (COLOR + MATERIAL > SWATCHES > PALETTES)' : ''); b.style.borderBottom = `3px solid ${hex(p.grass[0])}`; b.style.borderTop = `3px solid ${hex(p.rock[1] || p.rock[0])}`; return b; }),
    btn('+ MY PALETTES', () => T.app.paint.show('pals'), 'sm', 'Make your own rock + top colours under SWATCHES'));
}
Object.assign(TOOLS, STUDIO_TOOLS, LIB_TOOLS, HOUSE_TOOLS, PLAY_TOOLS);
const LIGHT_PRESETS = { NOON: { time: 13 }, MISTY: { time: 15.5, fog: 0.45, sky: true, amb: 1.15, sun: 0.8, haze: [178, 196, 214] }, DUSK: { time: 17.6, sky: true, fog: 0.12, haze: [230, 170, 130] }, NIGHT: { time: 22, sky: true, amb: 1.4, fog: 0.1, haze: [60, 70, 110] } };
// the LIGHT panel as one Studio command-bar line (Lighting + Atmosphere)
function lightingLua(L) {
  const c = a => `Color3.fromRGB(${a.map(Math.round).join(', ')})`;
  return `local L = game:GetService("Lighting") L.ClockTime = ${fmt(L.time)} L.Brightness = ${fmt(L.sun * 2)} L.ExposureCompensation = ${fmt(Math.log2(L.exp / 1.05))} `
    + `L.EnvironmentSpecularScale = ${fmt(Math.min(1, L.env * 2))} L.EnvironmentDiffuseScale = ${fmt(Math.min(1, L.amb * 0.6))} L.OutdoorAmbient = ${c(L.haze.map(v => v * 0.55 * L.amb))} `
    + `local a = L:FindFirstChildOfClass("Atmosphere") or Instance.new("Atmosphere", L) a.Density = ${fmt(L.fog * 0.6)} a.Offset = 0.25 a.Haze = ${fmt(L.fog * 2.5)} a.Color = ${c(L.haze)} a.Decay = ${c(L.haze.map(v => v * 0.7))} a.Glare = 0`;
}
export const CLICK_TOOLS = Object.keys(TOOLS).filter(k => TOOLS[k].clicks && !TOOLS[k].terrain);
export const SELECTION_TOOLS = Object.keys(TOOLS).filter(k => !TOOLS[k].clicks && !TOOLS[k].terrain);
const T_ORDER = ['terrain', 'sculpt', 'land', 'path', 'cave', 'scatter', 'decor', 'cap', 'cliff', 'grass', 'rocks', 'pillars', 'slabs', 'boulders', 'pebbles', 'water']; // the TERRAIN box: CAP / CLIFF / GRASS right under DECOR
export const TERRAIN_TOOLS = Object.keys(TOOLS).filter(k => TOOLS[k].terrain).sort((a, b) => (T_ORDER.indexOf(a) + 1 || 99) - (T_ORDER.indexOf(b) + 1 || 99));

// terrain helpers for the tools above
function groundRow(T, s) {
  const m = document.createElement('select'); for (const k of TMAT_NAMES) m.add(new Option(k, k, false, k === s.mat)); m.onchange = () => { s.mat = m.value; T.render(); };
  const chips = ['Grass', 'Ground', 'Rock', 'Sand', 'Snow', 'Mud', 'Asphalt', 'Cobblestone'].map(k => { const b = btn('', () => { s.mat = k; T.render(); }, 'chip', k); b.style.background = hex(TMATS[TMAT_NAMES.indexOf(k)][1]); if (s.mat === k) b.classList.add('on'); return b; });
  T.row('GROUND', m, ...chips);
}
function repaint(w, region, name = w.Biome) { if (PRESETS[name]) paintLayers(w, PRESETS[name].paint, region); else autoPaint(w, BIOMES[name] || BIOMES.MEADOW, region); }
const propSpots = T => (T.doc.root.kids.find(k => k.cls === 'Folder' && k.name === 'Scatter')?.kids || []).map(m => T.doc.partsUnder([m])[0]?.props.CFrame.p).filter(Boolean).map(p => V(p[0], p[1], p[2]));
function addProps(T, spots, kind, leaves) { // inside a doc transaction
  const d = T.app.terrain.d, f = T.folder('Scatter'), o = recipe(kind);
  if (!o) { const lv = leaves || leavesOf(d?.Biome) || BIOMES[d?.Biome]?.leaves; return spots.map(p => T.doc.add(prop(kind, p, Math.random, lv), f)); }
  const lv = leaves && ['tree', 'bush'].includes(o.kind) && !o.snow ? leaves : null;
  return spots.map(p => { const m = makeDecor(o, p, Math.random() * 6.28, rng(1 + Math.floor(Math.random() * 1e9)), lv, kind); m.a.RoUltiScatter = kind; return T.doc.add(m, f); });
}
function scatterAll(T, list, leaves, rules = { slope: 30, minH: -1000, maxH: 1000, on: 'ANY' }) {
  const d = T.app.terrain.d; if (!d) return T.app.status('Make a terrain first');
  let n = 0; T.doc.run('Fill props', () => { for (const [kind, density] of list) n += addProps(T, scatterSpots(d, null, density, rules, Math.random, 3000), kind, leaves).length; });
  T.app.status(`${n} props planted (Scatter folder)`);
}
function growAll(T, max = 900) { // plant logic: the preset's ecosystem
  const d = T.app.terrain.d; if (!d) return T.app.status('Make a terrain first');
  const eco = PRESETS[d.Biome]?.eco || PRESETS.MEADOW.eco, leaves = leavesOf(d.Biome), t0 = performance.now(), list = grow(d, eco, { max }), count = {};
  let parts = 0, n = 0;
  T.doc.run('Grow ecosystem', () => { for (const { name, p } of list) { if (parts > 25000) break; const [m] = addProps(T, [p], name, leaves); parts += m.kids.length; n++; count[name] = (count[name] || 0) + 1; } });
  T.app.status(`Grew ${n} plants + rocks (${parts} parts) in ${Math.round(performance.now() - t0)} ms: ${Object.entries(count).map(([k, v]) => v + ' ' + k).join(', ')}`);
}
function clearProps(T, kind) {
  const f = T.doc.root.kids.find(k => k.cls === 'Folder' && k.name === 'Scatter'); if (!f) return T.app.status('No props');
  const gone = f.kids.filter(m => !kind || m.attrs.RoUltiScatter === kind);
  T.doc.run('Clear props', () => { for (const m of gone) T.doc.remove(m); if (!f.kids.length) T.doc.remove(f); });
  T.app.status(`${gone.length} props removed`);
}
export const toolTitle = k => TOOLS[k].title;
export const toolHelp = k => TOOLS[k].help || TOOLS[k].title;
export const toolFlag = (k, f) => !!TOOLS[k][f]; // hidden = in no list (LIBRARY opens it), house = HOUSE box

export class Tools {
  constructor(app) {
    this.app = app; this.doc = app.doc; this.view = app.view; this.name = null; this.st = {}; this.place = { yaw: 0, dy: 0 }; // place: turn + height for placing tools (R, [ ])
    this.s = Object.fromEntries(Object.entries(TOOLS).map(([k, t]) => [k, structuredClone(t.s)]));
    this.box = $('toolBox'); this.opts = $('toolOpts'); this.meas = [];
    try { this.folds = JSON.parse(localStorage.getItem('mapFolds')) || {}; } catch { this.folds = {}; }
  }
  get t() { return TOOLS[this.name]; }
  get clicks() { return !!this.t?.clicks; }
  get cur() { return this.s[this.name]; }
  open(name) {
    this.close(); this.name = name; this.st = {};
    this.t.open?.(this);
    $('toolTitle').textContent = '// ' + this.t.title; setBoxIcon(this.box, iconKey(this.t.title)); showPane(this.box);
    this.render(); this.refresh(); if (this.t.clicks || !this.t.preview) this.app.status(this.t.help);
  }
  close() { if (!this.name) return; this.t.close?.(this); this.view.ghost([]); const pv = this.st.spv; if (pv) { pv.cv.remove(); pv.r.dispose(); pv.r.forceContextLoss(); } this.name = null; this.st = {}; this.box.classList.add('hide'); }
  // a turntable of what the tool makes with these settings (first = put it at the top of the panel)
  samplePv(parts, first) {
    let pv = this.st.spv;
    if (!pv) { pv = this.st.spv = new DecorPreview(); pv.cv.title = 'What this makes with these settings: drag = turn, wheel = zoom'; const loop = () => { if (this.st.spv === pv && pv.frame()) requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
    if (first) this.opts.append(pv.cv); pv.keepView = !pv.spin; pv.show({ k: parts });
  }
  // placing tools: R turns 15 degrees (Shift = back), [ ] lowers / raises 0.5 stud (Shift = 2); the tool calls placed() on what it makes
  placed(parts, pivot) {
    const P = this.place; if (!P.yaw && !P.dy) return parts;
    const m = new THREE.Matrix4().makeTranslation(pivot.x, pivot.y + P.dy, pivot.z).multiply(new THREE.Matrix4().makeRotationY(P.yaw * Math.PI / 180)).multiply(new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z));
    for (const q of parts) xform(q, m); return parts;
  }
  placeRow() {
    const P = this.place, upd = () => { this.app.status(`PLACE: turn ${P.yaw}°, height ${P.dy > 0 ? '+' : ''}${P.dy} studs`); };
    const i1 = this.numInput(P, 'yaw', -360, 15), i2 = this.numInput(P, 'dy', -1000, 0.5); i1.oninput = i2.oninput = upd;
    this.row('PLACE', i1, i2, btn('RESET', () => { P.yaw = 0; P.dy = 0; this.render(); this.refresh(); }, 'sm'));
    this.note('PLACE: TURN (degrees) and HEIGHT (studs, below 0 = into the ground). Keys while placing: R / Shift+R turn 15°, [ lower, ] raise (Shift = 2 studs).');
  }
  key(e) { // keys a tool takes before the editor's own (true = taken)
    if (this.t?.key?.(this, this.cur, e)) return true;
    if (!this.t?.place || e.ctrlKey || e.metaKey) return false;
    const P = this.place, k = e.key.toLowerCase();
    if (k === 'r') P.yaw = ((P.yaw + (e.shiftKey ? -15 : 15)) % 360 + 360) % 360;
    else if (k === '[' || k === '{') P.dy = fmt(P.dy - (e.shiftKey ? 2 : 0.5));
    else if (k === ']' || k === '}') P.dy = fmt(P.dy + (e.shiftKey ? 2 : 0.5));
    else return false;
    this.app.status(`PLACE: turn ${P.yaw}°, height ${P.dy > 0 ? '+' : ''}${P.dy} studs`); this.render(); this.refresh(); if (this.view.lastMove) this.hover(this.view.lastMove);
    return true;
  }
  render() { this.opts.replaceChildren(); const tip = document.createElement('div'); tip.className = 'ttip'; tip.textContent = this.t.help.replace(/^[A-Z +]+: /, ''); this.opts.append(tip); this.t.ui(this, this.cur); }
  refresh() { if (this.name) this.t.preview?.(this, this.cur); }
  hover(e) { this.t?.hover?.(this, this.cur, e); }
  click(e) { this.t?.click?.(this, this.cur, e); }
  get drags() { return !!this.t?.down; } // terrain brushes: press, drag, release
  down(e) { this.t.down(this, this.cur, e); }
  drag(e) { this.t.drag?.(this, this.cur, e); }
  up(e) { this.t.up?.(this, this.cur, e); }
  cancel() { return !!this.t?.cancel?.(this, this.cur); }
  apply() { this.t?.apply?.(this, this.cur); }
  step() { return this.view.grid_ || 1; }

  // ---- option rows
  row(label, ...els) { // Creature Forge row: a caption, then the controls
    const r = document.createElement('div'); r.className = 'row';
    const l = document.createElement('span'); l.className = 'cap'; l.textContent = label; const v = document.createElement('span'); v.className = 'row tv'; v.append(...els);
    r.append(l, v); this.opts.append(r); return v;
  }
  numInput(s, key, min = 0, step = 0.5) {
    const i = Object.assign(document.createElement('input'), { type: 'number', value: s[key], min, step, className: 'tnum' });
    i.onchange = () => { const v = +i.value; if (i.value !== '' && Number.isFinite(v) && v >= min) { s[key] = v; this.render(); this.refresh(); } else i.value = s[key]; };
    return i;
  }
  slider(label, s, key, min, max, step) { // drag = live (refresh), let go = rebuild the panel
    const v = +s[key] || 0; min = Math.min(min, v); max = Math.max(max, v);
    const r = Object.assign(document.createElement('input'), { type: 'range', min, max, step, value: v }), n = this.numInput(s, key, Math.min(0, min), step);
    r.oninput = () => { s[key] = +r.value; n.value = r.value; this.refresh(); }; r.onchange = () => this.render();
    const row = this.row(label, r, n); row.classList.add('slide'); return row;
  }
  num(label, s, key, min = 0, step = 0.5) { this.row(label, this.numInput(s, key, min, step)); }
  chips(label, s, key, values, names, custom) {
    if (custom && values.every(v => typeof v === 'number')) { // a number you can pick freely: a slider + box (Creature Forge style)
      const lo = Math.min(...values), hi = Math.max(...values), raw = (hi - lo) / 100 || 0.01, p = 10 ** Math.floor(Math.log10(raw)), nice = [1, 2, 5, 10].map(k => k * p).find(x => x >= raw);
      return this.slider(label, s, key, lo, hi, values.every(Number.isInteger) && hi - lo >= 4 ? Math.max(1, nice) : nice);
    }
    const els = values.map((v, i) => { const b = btn(names ? names[i] : String(v), () => { s[key] = v; this.render(); this.refresh(); }); if (s[key] === v) b.classList.add('on'); return b; });
    if (custom) els.push(this.numInput(s, key, 0, 0.1));
    this.row(label, ...els);
  }
  // UltiBuild's LOOK rows: colour + recent colours, material, GLOBAL link, shade VARY for new parts
  look(label, look) {
    const P = this.app.paint, use = lk => { look.Color = lk.Color.slice(); if (lk.Material) look.Material = lk.Material; this.render(); this.refresh(); };
    look.vary ??= 0;
    const c = Object.assign(document.createElement('input'), { type: 'color', value: hex(look.Color), title: 'Colour' });
    c.oninput = () => { look.Color = rgb(c.value); this.refresh(); };
    const recent = P.recent.slice(0, 6).map(h => { const b = btn('', () => use({ Color: rgb(h) }), 'chip', 'Recent colour ' + h.toUpperCase()); b.style.background = h; return b; });
    this.row(label, c, ...recent, btn('= PANEL', () => use(P.look()), 'sm', 'Take the COLOR + MATERIAL panel\'s colour + material'));
    const m = document.createElement('select'); m.title = 'Material'; for (const k of MATERIALS) m.add(new Option(k, k, false, k === look.Material));
    m.onchange = () => { look.Material = m.value; this.refresh(); };
    const pick = btn('PICK', () => { const p = this.doc.partsUnder(this.app.selected())[0]; if (!p) return this.app.status('Select a part to copy its look'); use(p.props); }, 'sm', 'Copy colour + material from the selected part');
    this.row('MATERIAL', m, pick);
    const gs = P.globals();
    if (gs.length) this.row('GLOBAL', ...gs.map(g => {
      const id = g.attrs.Id, b = btn('', () => { look.global = look.global === id ? undefined : id; this.render(); this.refresh(); }, 'lookChip', `GLOBAL ${g.name}: new parts link to it (click again = off)`);
      b.style.background = hex(P.globalLook(g).Color); b.classList.toggle('on', look.global === id); return b;
    }));
    this.chips('VARY', look, 'vary', [0, 0.05, 0.1, 0.2], ['OFF', '5%', '10%', '20%']);
  }
  // a fold of rows (open / shut remembered per tool + title)
  fold(title, fill, open = false) {
    const d = document.createElement('details'), key = this.name + '/' + title; d.className = 'adv'; d.innerHTML = '<summary></summary><div class="advIn"></div>'; d.firstChild.textContent = title;
    d.open = this.folds[key] ?? open; d.ontoggle = () => { this.folds[key] = d.open; localStorage.setItem('mapFolds', JSON.stringify(this.folds)); };
    this.opts.append(d); const keep = this.opts; this.opts = d.lastChild; try { fill(); } finally { this.opts = keep; }
  }
  color(c, set) { const i = Object.assign(document.createElement('input'), { type: 'color', value: hex(c) }); i.onchange = () => set(rgb(i.value)); return i; }
  buttons(...list) { this.row('', ...list.map(([l, fn, cls]) => btn(l, fn, cls || 'sm'))); }
  note(text) { const d = document.createElement('div'); d.className = 'tnote'; d.textContent = text; this.opts.append(d); }

  // ---- 3D helpers
  pick(e, ok = () => true) {
    const hits = this.view.ray(e.clientX, e.clientY).intersectObjects(this.view.pickable.filter(m => m.visible), false);
    for (const h of hits) {
      const n = this.doc.get(h.object.userData.id); if (!n || n.props.Locked || !ok(n)) continue;
      const F = M.frameOf(n), l = h.face?.normal || V(0, 1, 0);
      return { node: n, F, point: h.point.clone(), normal: V().addScaledVector(F.X, l.x).addScaledVector(F.Y, l.y).addScaledVector(F.Z, l.z).normalize() };
    }
    return null;
  }
  ground(e, y = 0) { const p = V(); return this.view.ray(e.clientX, e.clientY).ray.intersectPlane(new THREE.Plane(V(0, 1, 0), -y), p) ? p : null; }
  snap(p, e) { const s = this.view.grid_; if (s && !e.shiftKey) { p.x = Math.round(p.x / s) * s; p.z = Math.round(p.z / s) * s; } return p; }
  dot(p) { return { ...M.piece('Ball', [0.6, 0.6, 0.6], M.cf(p, V(1, 0, 0), V(0, 1, 0), V(0, 0, 1))), tint: 0xffffff }; }
  line(a, b) { // the rubber-band line of a measure in progress
    if (this.rub) { this.view.scene.remove(this.rub); this.rub = null; }
    if (a) { this.rub = this.mkLine(a, b); this.view.scene.add(this.rub); }
  }
  mkLine(a, b) { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), new THREE.LineBasicMaterial({ color: 0xffe28a, depthTest: false })); l.renderOrder = 20; l.raycast = () => {}; return l; }
  addMeasure(a, b) {
    const d = b.clone().sub(a), line = this.mkLine(a, b), lab = document.createElement('div');
    lab.className = 'mlabel'; lab.textContent = `${fmt(d.length())} · X ${fmt(d.x)} Y ${fmt(d.y)} Z ${fmt(d.z)}`;
    this.view.scene.add(line); this.view.el.append(lab); this.meas.push({ mid: a.clone().add(b).multiplyScalar(0.5), line, lab });
    this.app.status(`Measured ${fmt(d.length())} studs`);
  }
  clearMeasures() { for (const m of this.meas) { this.view.scene.remove(m.line); m.lab.remove(); } this.meas = []; }
  tick() {
    if (!this.meas.length) return;
    const r = this.view.el.getBoundingClientRect();
    for (const m of this.meas) { const v = m.mid.clone().project(this.view.cam); m.lab.style.display = v.z > 1 ? 'none' : ''; m.lab.style.left = (v.x + 1) / 2 * r.width + 'px'; m.lab.style.top = (1 - v.y) / 2 * r.height + 'px'; }
  }

  // ---- doc helpers (call inside doc.run)
  folder(name) { return this.doc.root.kids.find(k => k.cls === 'Folder' && k.name === name) || this.doc.add({ c: 'Folder', n: name }, this.doc.root); }
  addPart(parent, name, q, style = {}, index) { const { look, tint, ...piece } = q, { global, vary, ...st } = style; return this.doc.add(this.app.paint.styleNew({ c: 'Part', n: name, p: { ...structuredClone(st), ...piece } }, style), parent, index); }
  styleOf(n) { const { Size, CFrame, Shape, ...rest } = n.props; return structuredClone(rest); }
  // n becomes pieces[0]; the other pieces are added next to it with n's look.
  replace(n, pieces) {
    const [first, ...rest] = pieces, st = this.styleOf(n); let i = n.parent.kids.indexOf(n);
    this.doc.set(n, 'p:Shape', first.Shape); this.doc.set(n, 'p:Size', first.Size); this.doc.set(n, 'p:CFrame', first.CFrame);
    return [n, ...rest.map(q => this.addPart(n.parent, n.name, q, st, ++i))];
  }
  // Apply a joinPlan: resize parts (a frame with .q is a piece not added yet: it is changed in place), add the corner wedges.
  joinApply(plan, style, parent) {
    if (plan.err) return;
    for (const r of plan.resize) { if (r.F.q) Object.assign(r.F.q, { Size: r.Size, CFrame: r.CFrame }); else { this.doc.set(r.F.n, 'p:Size', r.Size); this.doc.set(r.F.n, 'p:CFrame', r.CFrame); } }
    for (const q of plan.wedges) this.addPart(parent, 'JoinWedge', q, style);
  }
}
