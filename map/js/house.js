// P4 HOUSE BUILDER (Bloxburg / Sims style): ROOM draws floor + walls on the grid (rooms that touch share walls), DOOR / WINDOW cut into
// walls, STAIRS go up one storey and cut the floor above, HOUSE = floors, cutaway views, auto roof, trims, room looks, furniture ideas.
// Tree: Folder Houses > Model House (RoUltiHouse, Base, Storey) > Model "Floor N" (Level, FloorY) > Model room (HouseRoom, Rect) > parts.
import * as THREE from 'three';
import * as M from './build.js';
import { HTEX_NAMES, htexBase, htexPNG } from './housetex.js';
import { zip } from '../../shared/forge-ui.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const fmt = v => +(+v).toFixed(2);
const RED = 0xff5a4e;
export const ROOM_TYPES = { // floor look, wall look: [r, g, b, Material, HOUSE texture (MaterialVariant) or none]
  LIVING: [[150, 110, 75, 'WoodPlanks', 'WidePlank'], [226, 220, 206, 'Plaster']], KITCHEN: [[222, 222, 216, 'CeramicTiles', 'Checker'], [236, 232, 220, 'Plaster']],
  BEDROOM: [[168, 150, 140, 'Carpet'], [205, 215, 226, 'Plaster']], BATH: [[235, 240, 245, 'CeramicTiles', 'HexTile'], [225, 238, 240, 'CeramicTiles', 'SubwayTile']],
  SHOP: [[190, 190, 185, 'Concrete'], [232, 232, 226, 'SmoothPlastic']], STORAGE: [[140, 140, 135, 'Concrete'], [170, 165, 155, 'Brick']], HALL: [[160, 120, 85, 'WoodPlanks', 'Herringbone'], [226, 220, 206, 'Plaster', 'Wainscot']],
};
const lookOf = a => ({ Color: a.slice(0, 3), Material: a[4] ? htexBase(a[4]) : a[3], ...(a[4] ? { MaterialVariant: a[4] } : {}) });
const up = (n, attr) => { for (let p = n; p; p = p.parent) if (p.attrs?.[attr] !== undefined) return p; return null; };
export const houseOf = n => up(n, 'RoUltiHouse'), roomOf = n => up(n, 'HouseRoom'), levelNode = n => up(n, 'Level');
const rectOf = r => String(r.attrs.Rect).split(',').map(Number);

// shared house state (the HOUSE box): current floor, storey height, cutaway view
export const HOUSE_DEF = { level: 1, storey: 12, walls: 'up', floors: 'all', inside: false };
const houses = T => (T.doc.root.kids.find(k => k.cls === 'Folder' && k.name === 'Houses')?.kids || []).filter(h => h.attrs.RoUltiHouse);
const rooms = (T, h) => [...T.doc.walk(h)].filter(n => n.attrs.HouseRoom);
function houseAt(T, x, z, pad = 1) { // the house whose rooms are under (or touch) x, z
  for (const h of houses(T)) for (const r of rooms(T, h)) { const [x0, z0, x1, z1] = rectOf(r); if (x >= x0 - pad && x <= x1 + pad && z >= z0 - pad && z <= z1 + pad) return h; }
  return null;
}
const houseTouching = (T, r) => { for (const h of houses(T)) for (const k of rooms(T, h)) { const [x0, z0, x1, z1] = rectOf(k); if (r[0] <= x1 + 0.01 && r[2] >= x0 - 0.01 && r[1] <= z1 + 0.01 && r[3] >= z0 - 0.01) return h; } return null; }; // a new room that touches or overlaps a room joins its house
const wallsOn = (T, h, L) => (h ? [...T.doc.walk(h)].filter(n => n.attrs.HouseWall && levelNode(n)?.attrs.Level === L) : []);

// one side of a room: the stretch of line not already covered by a wall of the same floor (rooms that touch share it)
function freeSpans(T, walls, axis, line, a, b) {
  let spans = [[a, b]];
  for (const w of walls) {
    const F = M.frameOf(w), along = axis === 'x' ? Math.abs(F.X.x) > 0.99 : Math.abs(F.X.z) > 0.99; if (!along) continue;
    if (Math.abs((axis === 'x' ? F.p.z : F.p.x) - line) > F.s[2] / 2 + 0.01) continue; // a full wall on the line, or one of its two skins
    const c = axis === 'x' ? F.p.x : F.p.z, lo = c - F.s[0] / 2, hi = c + F.s[0] / 2;
    spans = spans.flatMap(([s, e]) => (hi <= s || lo >= e ? [[s, e]] : [[s, Math.max(s, lo)], [Math.min(e, hi), e]]).filter(([s2, e2]) => e2 - s2 > 0.05));
  }
  return spans;
}
// DOUBLE-SIDED WALLS: a wall is two half-thick skins, each with its own look. Face (attribute) = the way its open side points:
// the room that side looks into is the smallest room around the point just off that side (none = outside).
const FACE = { 'x+': V(1, 0, 0), 'x-': V(-1, 0, 0), 'z+': V(0, 0, 1), 'z-': V(0, 0, -1) };
export const EXTERIOR = [226, 220, 206, 'Plaster']; // new outside skins
const inRect = (p, R) => p.x > R[0] + 0.01 && p.x < R[2] - 0.01 && p.z > R[1] + 0.01 && p.z < R[3] - 0.01;
function facePoint(w) { const F = M.frameOf(w); return F.p.clone().addScaledVector(FACE[w.attrs.Face], F.s[2] / 2 + 0.1); }
function roomFacing(w, rs) { const p = facePoint(w); let best = null, ba = Infinity; for (const r of rs) { const R = rectOf(r), a = (R[2] - R[0]) * (R[3] - R[1]); if (a < ba && inRect(p, R)) { best = r; ba = a; } } return best; }
const levelRooms = lv => [...walkN(lv)].filter(n => n.attrs.HouseRoom);
function* walkN(n) { yield n; for (const k of n.kids) yield* walkN(k); }
// the wall parts whose side faces room r (old one-part walls: the room's own)
export function roomWalls(r) { const lv = levelNode(r), rs = levelRooms(lv); return [...walkN(lv)].filter(w => w.attrs.HouseWall && (w.attrs.Face ? roomFacing(w, rs) === r : roomOf(w) === r)); }
export const sideRoom = w => (w.attrs.Face ? roomFacing(w, levelRooms(levelNode(w))) : roomOf(w)); // the room a wall side looks into
const outsideWalls = lv => { const rs = levelRooms(lv); return [...walkN(lv)].filter(w => w.attrs.HouseWall && w.attrs.Face && !roomFacing(w, rs)); };
// same side of the same straight wall line, facing the same room (PLAY paint: one click = one wall side)
export function wallSide(w) {
  const lv = levelNode(w); if (!lv || !w.attrs.Face) return [w]; const rs = levelRooms(lv), r = roomFacing(w, rs), F = M.frameOf(w), ax = Math.abs(F.X.x) > 0.99 ? 'z' : 'x';
  return [...walkN(lv)].filter(k => k.attrs.HouseWall && k.attrs.Face === w.attrs.Face && Math.abs(M.frameOf(k).p[ax] - F.p[ax]) < 0.02 && roomFacing(k, rs) === r);
}
const setLook = (T, n, lk) => { T.doc.set(n, 'p:Color', lk.Color.slice()); T.doc.set(n, 'p:Material', lk.Material); T.doc.set(n, 'p:MaterialVariant', lk.MaterialVariant); };
const lookOfPart = n => ({ Color: n.props.Color, Material: n.props.Material, MaterialVariant: n.props.MaterialVariant });
// the look room r's walls have now (its first facing skin), else its type's look
const roomLook = r => { const w = roomWalls(r).find(k => k.attrs.Face); return w ? lookOfPart(w) : lookOf((ROOM_TYPES[r.attrs.HouseRoom] || ROOM_TYPES.LIVING)[1]); };
// a skin cut where a room side starts / ends (world coordinates along the wall), so every piece faces one room
function splitAt(T, w, cuts) {
  const F = M.frameOf(w), alongX = Math.abs(F.X.x) > 0.99, sg = alongX ? F.X.x : F.X.z, c0 = alongX ? F.p.x : F.p.z, L = F.s[0];
  const us = [-L / 2, ...cuts.map(v => (v - c0) * sg).filter(u => u > -L / 2 + 0.05 && u < L / 2 - 0.05).sort((a, b) => a - b), L / 2];
  if (us.length === 2) return [w];
  return replaceKeep(T, w, us.slice(1).map((u, i) => M.piece('Block', [u - us[i], F.s[1], F.s[2]], M.cf(F.p.clone().addScaledVector(F.X, (u + us[i]) / 2), F.X, F.Y, F.Z))));
}
// floor slab + the walls a new room needs (pieces: { Shape, Size, CFrame, inner, Face })
export function roomPieces(T, s, H, rect, y, house) {
  const [x0, z0, x1, z1] = rect, t = s.thick, hh = H.storey, walls = wallsOn(T, house, H.level), out = { floor: M.piece('Block', [x1 - x0, 1, z1 - z0], M.cf(V((x0 + x1) / 2, y - 0.5, (z0 + z1) / 2), V(1, 0, 0), V(0, 1, 0), V(0, 0, 1))), walls: [] };
  // dir = into the room. Outer skins of x-walls cover the corners; inner skins of z-walls stop at the x-walls' inner skins (no overlaps, no gaps)
  const side = (axis, line, dir, inner, a, b) => { for (const [s0, e0] of freeSpans(T, walls, axis, line, a, b)) {
    const c = (s0 + e0) / 2, X = axis === 'x' ? V(1, 0, 0) : V(0, 0, 1), k = inner ? dir : -dir;
    out.walls.push({ ...M.piece('Block', [e0 - s0, hh, t / 2], M.cf(axis === 'x' ? V(c, y + hh / 2, line + k * t / 4) : V(line + k * t / 4, y + hh / 2, c), X, V(0, 1, 0), X.clone().cross(V(0, 1, 0)))), inner, Face: (axis === 'x' ? 'z' : 'x') + (k > 0 ? '+' : '-') });
  } };
  for (const [ln, dir] of [[z0, 1], [z1, -1]]) { side('x', ln, dir, false, x0 - t / 2, x1 + t / 2); side('x', ln, dir, true, x0, x1); }
  for (const [ln, dir] of [[x0, 1], [x1, -1]]) { side('z', ln, dir, false, z0, z1); side('z', ln, dir, true, z0 + t / 2, z1 - t / 2); }
  if (s.ceiling) out.ceiling = M.piece('Block', [x1 - x0, 0.5, z1 - z0], M.cf(V((x0 + x1) / 2, y + hh - 0.25, (z0 + z1) / 2), V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)));
  return out;
}
function levelModel(T, house, L, y) {
  return house.kids.find(k => k.attrs.Level === L) || T.doc.add({ c: 'Model', n: 'Floor ' + L, a: { Level: L, FloorY: y } }, house, house.kids.filter(k => (k.attrs.Level || 0) < L).length);
}
// a part cut into pieces keeps its attributes (HouseWall, ...) on every piece
function replaceKeep(T, n, pieces) { const a = { ...n.attrs }, out = T.replace(n, pieces); for (const p of out) for (const [k, v] of Object.entries(a)) T.doc.set(p, 'a:' + k, v); return out; }
// cut the hole frame HF out of part n (no overlap = untouched, all of it = removed); true when it changed
function cutOut(T, n, HF) {
  const F = M.frameOf(n), hb = M.holeBox(F, HF); if (!hb) return false; const ps = M.cutPieces(F, [hb]);
  if (ps.length === 1 && ps[0].Size.every((v, k) => Math.abs(v - F.s[k]) < 1e-3)) return false;
  if (ps.length) replaceKeep(T, n, ps); else T.doc.remove(n); return true;
}

// ---- cutaway (view only, never exported): called by View.updateNode for every part
export function cutaway(H, n, m) {
  if (H.walls === 'up' && H.floors === 'all' && !H.inside) return;
  const lv = levelNode(n), roof = up(n, 'HouseRoof'); if (!lv && !roof) return;
  const L = lv?.attrs.Level, down = H.walls === 'down';
  if (roof) { if (H.inside || down || H.floors !== 'all') m.visible = false; return; }
  if ((H.floors === 'below' && L > H.level) || (H.floors === 'only' && L !== H.level)) { m.visible = false; return; }
  if (n.attrs.HouseCeil && (H.inside || down)) { m.visible = false; return; }
  if (!down) return;
  if (up(n, 'HouseOpening') || n.attrs.HouseCrown) { m.visible = false; return; }
  if (n.attrs.HouseWall) { // walls down: a 1-stud stub at the foot; wall pieces above doors vanish
    const h = n.props.Size[1], bottom = n.props.CFrame.p[1] - h / 2;
    if (bottom > (lv.attrs.FloorY ?? bottom) + 0.1) { m.visible = false; return; }
    if (h > 1) { m.matrix.multiply(new THREE.Matrix4().makeTranslation(0, -(h - 1) / 2, 0)).multiply(new THREE.Matrix4().makeScale(1, 1 / h, 1)); m.matrix.decompose(m.position, m.quaternion, m.scale); m.updateMatrixWorld(); }
  }
}

// ---- DOOR / WINDOW: one opening where you click on a wall side
function opening(kind) {
  const door = kind === 'door';
  return {
    title: door ? 'DOOR' : 'WINDOW', clicks: true, house: true,
    help: door ? 'DOOR: click the side of a wall: a door-sized hole from the floor up, a frame and a door (or an open arch). Shift = off the grid.'
      : 'WINDOW: click the side of a wall: one window, its bottom at SILL height. Shift = off the grid. (WINDOWS fills a whole wall.)',
    s: door ? { w: 4, h: 7, style: 'door', look: { Color: [120, 82, 52], Material: 'Wood' }, trim: { Color: [238, 236, 230], Material: 'SmoothPlastic' } }
      : { w: 4, h: 4, sill: 3, look: { Color: [238, 236, 230], Material: 'SmoothPlastic' } },
    ui(T, s) {
      T.chips('WIDTH', s, 'w', door ? [3, 4, 6, 8] : [2, 3, 4, 6], null, true); T.chips('HEIGHT', s, 'h', door ? [6, 7, 8, 10] : [2, 3, 4, 6], null, true);
      if (door) { T.chips('STYLE', s, 'style', ['door', 'double', 'open'], ['DOOR', 'DOUBLE', 'OPEN ARCH']); if (s.style !== 'open') T.look('DOOR', s.look); T.look('FRAME', s.trim); }
      else { T.chips('SILL', s, 'sill', [1, 2, 3, 4], null, true); T.look('FRAME', s.look); }
      T.note('The hole snaps along the wall (SNAP size). Walls made by ROOM keep their wall tag on the cut pieces, so cutaway views still work.');
    },
    plan(T, s, e) {
      const h = T.pick(e, n => !up(n, 'HouseOpening')); if (!h) return null;
      if (h.node.props.Shape !== 'Block' || h.node.cls === 'MeshPart') return { err: 'Click the side of a wall (a block part)' };
      const i = M.faceAxis(h.F, h.normal); if (i < 0 || Math.abs(h.normal.y) > 0.5) return { err: 'Click the SIDE of a wall' };
      const ax = M.axesOf(h.F), [o1, o2] = [0, 1, 2].filter(k => k !== i), vi = Math.abs(ax[o1].y) > Math.abs(ax[o2].y) ? o1 : o2, ui = o1 === vi ? o2 : o1;
      const L = h.F.s[ui], Hh = h.F.s[vi], sg = Math.sign(ax[vi].y) || 1, g = e.shiftKey ? 0 : T.step();
      let a = h.point.clone().sub(h.F.p).dot(ax[ui]); if (g) a = Math.round(a / g) * g;
      if (L < s.w + 0.2) return { err: `The wall is ${fmt(L)} studs: too short for a ${s.w}-stud ${kind}` };
      a = Math.max(-L / 2 + s.w / 2, Math.min(L / 2 - s.w / 2, a));
      const b0 = door ? 0 : s.sill, b1 = b0 + s.h; if (b1 > Hh - 0.3) return { err: `Too tall for this wall (${fmt(Hh)} studs)` };
      // the clicked skin + its twin behind it (double-sided wall): both get the hole; t0..t1 = the whole wall across
      const n = ax[i], lv = levelNode(h.node), sameLine = k => { const G = M.frameOf(k); return k.props.Shape === 'Block' && Math.abs(G.X.dot(ax[ui])) > 0.99 && M.faceAxis(G, n) >= 0 && Math.abs(G.p.clone().sub(h.F.p).dot(n)) <= h.F.s[i] / 2 + G.s[M.faceAxis(G, n)] / 2 + 0.01; };
      const cut = h.node.attrs.HouseWall && lv ? [...walkN(lv)].filter(k => k.attrs.HouseWall && sameLine(k)) : [h.node];
      let t0 = Infinity, t1 = -Infinity; for (const k of cut) { const G = M.frameOf(k), d = G.p.clone().sub(h.F.p).dot(n), j = M.faceAxis(G, n); t0 = Math.min(t0, d - G.s[j] / 2); t1 = Math.max(t1, d + G.s[j] / 2); }
      const lo = [], hi = []; lo[ui] = a - s.w / 2; hi[ui] = a + s.w / 2; lo[i] = t0 - 1; hi[i] = t1 + 1;
      const u0 = door ? -1 : b0; if (sg > 0) { lo[vi] = -Hh / 2 + u0; hi[vi] = -Hh / 2 + b1; } else { lo[vi] = Hh / 2 - b1; hi[vi] = Hh / 2 - u0; }
      const upV = ax[vi].clone().multiplyScalar(sg), c = h.F.p.clone().addScaledVector(ax[ui], a).addScaledVector(upV, -Hh / 2 + b0 + s.h / 2).addScaledVector(n, (t0 + t1) / 2);
      let right = ax[ui].clone(); if (right.clone().cross(upV).dot(h.normal) < 0) right.negate();
      const HF = { p: M.toWorld(h.F, V(...[0, 1, 2].map(k => (lo[k] + hi[k]) / 2))), X: ax[0], Y: ax[1], Z: ax[2], s: [0, 1, 2].map(k => hi[k] - lo[k]) };
      return { h, hole: { lo, hi }, HF, cut, F: { p: c, X: right, Y: upV, Z: right.clone().cross(upV) }, D: t1 - t0 };
    },
    pieces(s, p) { // [piece, look key, name]
      const F = p.F, w = s.w, h = s.h, D = p.D, b = 0.3, out = [];
      out.push([M.place(F, M.box([w + 2 * b, b, D + 0.2], V(0, h / 2 + b / 2, 0))), 'trim', 'Frame']);
      for (const sx of [-1, 1]) out.push([M.place(F, M.box([b, h + (door ? 0 : 2 * b), D + 0.2], V(sx * (w / 2 + b / 2), 0, 0))), 'trim', 'Frame']);
      if (!door) { out.push([M.place(F, M.box([w + 2 * b, b, D + 0.4], V(0, -h / 2 - b / 2, 0))), 'trim', 'Sill']); out.push([M.place(F, M.box([w, h, 0.2], V())), 'glass', 'Glass']); return out; }
      if (s.style === 'door') out.push([M.place(F, M.box([w, h, 0.3], V())), 'look', 'Door']);
      if (s.style === 'double') for (const sx of [-1, 1]) out.push([M.place(F, M.box([w / 2 - 0.05, h, 0.3], V(sx * w / 4, 0, 0))), 'look', 'Door']);
      return out;
    },
    hover(T, s, e) {
      const p = this.plan(T, s, e); if (!p || p.err) { T.view.ghost([]); if (p) T.app.status(p.err); return; }
      T.view.ghost([{ ...M.place(p.h.F, M.box(p.hole.hi.map((v, k) => v - p.hole.lo[k]), V(...p.hole.lo.map((v, k) => (v + p.hole.hi[k]) / 2)))), tint: RED }, ...this.pieces(s, p).map(([q]) => q)]);
      T.app.status(`${this.title} ${s.w} x ${s.h} · click to cut it in`);
    },
    click(T, s, e) {
      const p = this.plan(T, s, e); if (!p || p.err) return;
      const looks = { look: s.look, trim: door ? s.trim : s.look, glass: { Color: [170, 205, 230], Material: 'Glass', Transparency: 0.6 } };
      T.doc.run(this.title, () => {
        for (const n of p.cut) cutOut(T, n, p.HF); // both skins of a double-sided wall
        const m = T.doc.add({ c: 'Model', n: door ? 'Door' : 'Window', a: { HouseOpening: kind } }, p.h.node.parent);
        for (const [q, k, name] of this.pieces(s, p)) T.addPart(m, name, q, looks[k]);
      });
      T.view.ghost([]); T.app.status(`${this.title} added. Undo = Ctrl+Z`);
    },
  };
}

// Bloxburg-style building: press, drag, release = one piece (click, click still works). key = the tool's start point in T.st.
// After a drag, pressing away from the chain end starts a new chain.
export function dragBuild(t, key) {
  t.down = function (T, s, e) {
    if (T.st[key] && T.st.dragged) { const q = this.point(T, s, e), p = q?.p || q; if (p?.isVector3 && p.distanceTo(T.st[key]) > 1.5) { T.st = {}; T.view.ghost([]); } }
    const fresh = !T.st[key], dragged = T.st.dragged; if (fresh) this.click(T, s, e); Object.assign(T.st, { down: [e.clientX, e.clientY], fresh, dragged });
  };
  t.drag = function (T, s, e) { this.hover(T, s, e); };
  t.up = function (T, s, e) { const d = T.st.down, moved = !!d && Math.hypot(e.clientX - d[0], e.clientY - d[1]) > 6; if (T.st.fresh && !moved) return; this.click(T, s, e); if (moved) T.st.dragged = true; };
  return t;
}

// ---- HOUSE box rows shared by the tools
function floorRow(T) { const H = T.app.house; T.chips('FLOOR', H, 'level', [1, 2, 3, 4], ['1', '2', '3', '4']); T.chips('STOREY', H, 'storey', [10, 12, 14, 16], null, true); }
function syncView(T) { const k = JSON.stringify(T.app.house); if (k !== T.app.houseKey) { T.app.houseKey = k; T.app.view.resyncAll(); } } // cutaway settings changed: redraw

export const HOUSE_TOOLS = {
  room: dragBuild({
    title: 'ROOM', clicks: true, house: true,
    help: 'ROOM: click one corner, then the opposite one: a floor and walls go up one storey. Rooms that touch share walls. Pick the FLOOR first. Shift = off the grid.',
    s: { type: 'LIVING', thick: 1, grid: 2, ceiling: false },
    preview: syncView,
    ui(T, s) {
      T.chips('TYPE', s, 'type', Object.keys(ROOM_TYPES)); floorRow(T);
      T.chips('GRID', s, 'grid', [1, 2, 4], null, true); T.chips('WALL THICK', s, 'thick', [0.5, 1, 2], null, true); T.chips('CEILING', s, 'ceiling', [false, true], ['NO', 'YES']);
      T.note('TYPE sets the floor + wall look (change it later in HOUSE > ROOM LOOK) and what furniture HOUSE suggests. Floor 2+ needs a floor 1 room under it.');
    },
    point(T, s, e) {
      const H = T.app.house, st = T.st; let y = st.y;
      if (y === undefined) {
        const h = T.pick(e), tp = T.app.terrain.hit(e), g0 = h?.point || tp || T.ground(e, 0); if (!g0) return null;
        const hs = houseAt(T, g0.x, g0.z, 2);
        if (hs) y = hs.attrs.Base + (H.level - 1) * H.storey; else if (H.level > 1) return { err: 'Floor ' + H.level + ': start over a floor 1 room (or pick FLOOR 1)' }; else y = h && h.normal.y > 0.7 ? h.point.y : tp ? tp.y : 0;
      }
      const p = T.ground(e, y); if (!p) return null;
      const g = e.shiftKey ? 0 : s.grid; if (g) { p.x = Math.round(p.x / g) * g; p.z = Math.round(p.z / g) * g; }
      return { p, y };
    },
    rect(a, b) { const r = [Math.min(a.x, b.x), Math.min(a.z, b.z), Math.max(a.x, b.x), Math.max(a.z, b.z)]; return r[2] - r[0] >= 2 && r[3] - r[1] >= 2 ? r.map(fmt) : null; },
    hover(T, s, e) {
      const q = this.point(T, s, e); if (!q || q.err) { T.view.ghost([]); if (q?.err) T.app.status(q.err); return; }
      const a = T.st.a; if (!a) return T.view.ghost([T.dot(q.p)]);
      const r = this.rect(a, q.p); if (!r) return T.view.ghost([T.dot(a), T.dot(q.p)]);
      const P = roomPieces(T, s, T.app.house, r, T.st.y, houseTouching(T, r));
      T.view.ghost([{ ...P.floor, tint: 0x9fe08a }, ...P.walls, ...(P.ceiling ? [P.ceiling] : [])]);
      T.app.status(`ROOM ${fmt(r[2] - r[0])} x ${fmt(r[3] - r[1])} studs · ${P.walls.length} new walls · click to build`);
    },
    click(T, s, e) {
      const q = this.point(T, s, e); if (!q) return; if (q.err) return T.app.status(q.err);
      if (!T.st.a) { T.st.a = q.p; T.st.y = q.y; return T.app.status('ROOM: click the opposite corner'); }
      const r = this.rect(T.st.a, q.p); if (!r) return T.app.status('Too small: at least 2 x 2 studs');
      const H = T.app.house, [fl, wl] = ROOM_TYPES[s.type], y = T.st.y; let room;
      T.doc.run('Room', () => {
        let h = houseTouching(T, r);
        if (!h) h = T.doc.add({ c: 'Model', n: 'House', a: { RoUltiHouse: true, Base: y - (H.level - 1) * H.storey, Storey: H.storey } }, T.folder('Houses'));
        const P = roomPieces(T, s, H, r, y, h), lv = levelModel(T, h, H.level, y), old = levelRooms(lv), before = wallsOn(T, h, H.level);
        // no two floors in one spot (they flicker): a room drawn over other rooms cuts a hole in their floors
        const HF = M.frameOfPiece(M.piece('Block', [r[2] - r[0], 3, r[3] - r[1]], M.cf(V((r[0] + r[2]) / 2, y - 0.5, (r[1] + r[3]) / 2), V(1, 0, 0), V(0, 1, 0), V(0, 0, 1))));
        for (const f of [...walkN(lv)].filter(n => n.attrs.HouseFloor && Math.abs(n.props.CFrame.p[1] + n.props.Size[1] / 2 - y) < 0.05)) cutOut(T, f, HF);
        room = T.doc.add({ c: 'Model', n: s.type[0] + s.type.slice(1).toLowerCase(), a: { HouseRoom: s.type, Rect: r.join(',') } }, lv);
        T.doc.set(T.addPart(room, 'Floor', P.floor, lookOf(fl)), 'a:HouseFloor', true);
        for (const { inner, Face, ...q } of P.walls) { // outer skins: the look of the room they face (drawn inside another room), else outside
          const out = !inner && roomFacing({ props: q, attrs: { Face } }, old), w = T.addPart(room, 'Wall', q, inner ? lookOf(wl) : out ? roomLook(out) : lookOf(EXTERIOR));
          T.doc.set(w, 'a:HouseWall', true); T.doc.set(w, 'a:Face', Face);
        }
        // skins already there that now face this room (a shared wall): cut at the room's ends, take this room's look
        const all = [...old, room], [ax0, az0, ax1, az1] = r;
        for (const w of before.filter(k => k.attrs.Face)) {
          const F = M.frameOf(w), alongX = Math.abs(F.X.x) > 0.99, fp = facePoint(w), c = alongX ? F.p.x : F.p.z, [a, b] = alongX ? [ax0, ax1] : [az0, az1];
          if (!((alongX ? fp.z > az0 && fp.z < az1 : fp.x > ax0 && fp.x < ax1) && c + F.s[0] / 2 > a + 0.01 && c - F.s[0] / 2 < b - 0.01)) continue;
          for (const k of splitAt(T, w, [a, b])) if (roomFacing(k, all) === room) setLook(T, k, lookOf(wl));
        }
        if (P.ceiling) T.doc.set(T.addPart(room, 'Ceiling', P.ceiling, { Color: [240, 240, 236], Material: 'Plaster' }), 'a:HouseCeil', true);
      });
      T.st = {}; T.view.ghost([]); T.app.status(`${room.name} built. Click for the next room, or DOOR / WINDOW / STAIRS`);
    },
    cancel(T) { if (!T.st.a) return false; T.st = {}; T.view.ghost([]); T.app.status('ROOM: click the first corner'); return true; },
  }, 'a'),
  fence: dragBuild({
    title: 'RAILING', clicks: true, house: true,
    help: 'RAILING: drag (or click, click) along a porch, deck or yard: posts, rails and balusters. It chains on from the end; right-click or Esc ends. Ctrl = straight, Shift = off the grid.',
    s: { style: 'railing', h: 3, gap: 6, look: { Color: [238, 236, 230], Material: 'SmoothPlastic' } },
    ui(T, s) { T.chips('STYLE', s, 'style', ['railing', 'picket', 'posts', 'panel'], ['RAILING', 'PICKET', 'POSTS', 'GLASS']); T.chips('HEIGHT', s, 'h', [2, 3, 4, 6], null, true); T.chips('POST GAP', s, 'gap', [4, 6, 8, 12], null, true); T.look('LOOK', s.look); },
    point(T, s, e) {
      let p; if (T.st.y === undefined) { const h = T.pick(e), tp = T.app.terrain.hit(e); p = h && h.normal.y > 0.7 ? h.point.clone() : tp || T.ground(e, 0); } else p = T.ground(e, T.st.y);
      if (!p) return null; if (!e.shiftKey) { const g = T.step(); p.x = Math.round(p.x / g) * g; p.z = Math.round(p.z / g) * g; }
      const a = T.st.a; if (e.ctrlKey && a) { if (Math.abs(p.x - a.x) > Math.abs(p.z - a.z)) p.z = a.z; else p.x = a.x; } return p;
    },
    pieces(a, b, s) { // [piece, glass?]
      const d = b.clone().sub(a); d.y = 0; const L = d.length(); if (L < 0.5) return [];
      const X = d.divideScalar(L), Y = V(0, 1, 0), F = { p: a.clone().add(b).multiplyScalar(0.5).setY(a.y), X, Y, Z: X.clone().cross(Y) }, h = s.h, out = [], put = (size, c, g) => out.push([M.place(F, M.box(size, c)), g]);
      const n = Math.max(1, Math.ceil(L / s.gap)); for (let i = 0; i <= n; i++) put([0.5, h + 0.3, 0.5], V(-L / 2 + i * L / n, (h + 0.3) / 2, 0));
      if (s.style === 'posts') return out;
      if (s.style === 'panel') { put([L, h - 0.4, 0.15], V(0, h / 2, 0), true); put([L, 0.25, 0.4], V(0, h, 0)); return out; }
      if (s.style === 'picket') { for (const y of [h * 0.3, h * 0.7]) put([L, 0.2, 0.15], V(0, y, -0.15)); for (let x = -L / 2 + 0.6; x < L / 2 - 0.3; x += 0.9) put([0.5, h, 0.12], V(x, h / 2, 0)); return out; }
      put([L, 0.25, 0.45], V(0, h, 0)); put([L, 0.2, 0.3], V(0, 0.4, 0)); for (let x = -L / 2 + 0.8; x < L / 2 - 0.4; x += 0.8) put([0.18, h - 0.6, 0.18], V(x, (h + 0.4) / 2, 0)); return out;
    },
    hover(T, s, e) { const p = this.point(T, s, e); if (!p) return T.view.ghost([]); const ps = T.st.a ? this.pieces(T.st.a, p, s) : []; T.view.ghost([T.dot(p), ...ps.map(([q]) => q)]); if (T.st.a) T.app.status(`RAILING ${fmt(p.distanceTo(T.st.a))} studs · ${ps.length} parts`); },
    click(T, s, e) {
      const p = this.point(T, s, e); if (!p) return; if (!T.st.a) { T.st.a = p; T.st.y = p.y; return T.app.status('RAILING: drag or click to the end'); }
      const ps = this.pieces(T.st.a, p, s); if (!ps.length) return;
      T.doc.run('Railing', () => { const m = T.doc.add({ c: 'Model', n: 'Railing' }, T.folder('Props')); for (const [q, g] of ps) T.addPart(m, g ? 'Glass' : 'Rail', q, g ? { Color: [170, 205, 230], Material: 'Glass', Transparency: 0.6 } : s.look); });
      T.st.a = p; T.app.status(`Railing: ${ps.length} parts. Keep going; right-click / Esc ends`);
    },
    cancel(T) { if (!T.st.a) return false; T.st = {}; T.view.ghost([]); T.app.status('RAILING: start a new line'); return true; },
  }, 'a'),
  door: opening('door'),
  hwindow: opening('window'),
  stairs: {
    title: 'STAIRS', clicks: true, place: true, house: true,
    help: 'STAIRS: click a floor: straight stairs up one storey (R turns them 15°, use 90° steps in houses). The floor above gets a hole.',
    s: { w: 4, run: 1.5, look: { Color: [150, 110, 75], Material: 'WoodPlanks' } },
    preview: syncView,
    ui(T, s) { floorRow(T); T.chips('WIDTH', s, 'w', [3, 4, 6], null, true); T.chips('STEP DEPTH', s, 'run', [1, 1.5, 2], null, true); T.look('LOOK', s.look); T.placeRow(); },
    plan(T, s, e) {
      const h = T.pick(e), p = h && h.normal.y > 0.7 ? h.point.clone() : T.app.terrain.hit(e) || T.ground(e, 0); if (!p) return null;
      if (!e.shiftKey) { p.x = Math.round(p.x); p.z = Math.round(p.z); }
      const H = T.app.house, n = Math.max(2, Math.round(H.storey)), rise = H.storey / n, X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
      const steps = Array.from({ length: n }, (_, i) => ({ c: 'Part', n: 'Step', p: M.piece('Block', [s.w, rise * (i + 1), s.run], M.cf(p.clone().add(V(0, rise * (i + 1) / 2, s.run * (i + 0.5))), X, Y, Z)) }));
      const hole = { c: 'Part', n: 'Hole', p: M.piece('Block', [s.w + 0.4, 3, s.run * n], M.cf(p.clone().add(V(0, H.storey - 0.5, s.run * n / 2)), X, Y, Z)) };
      T.placed([...steps, hole], p); return { steps, hole, node: h?.node, top: p.y + H.storey };
    },
    hover(T, s, e) { const P = this.plan(T, s, e); T.view.ghost(P ? [...P.steps.map(q => q.p), { ...P.hole.p, tint: RED }] : []); },
    click(T, s, e) {
      const P = this.plan(T, s, e); if (!P) return; const HF = M.frameOfPiece(P.hole.p); let cut = 0;
      const slabs = [...T.doc.walk()].filter(n => n.attrs.HouseFloor && Math.abs(n.props.CFrame.p[1] + n.props.Size[1] / 2 - P.top) < 0.05);
      T.doc.run('Stairs', () => {
        const parent = P.node && (roomOf(P.node) || levelNode(P.node)) || T.folder('Props'), m = T.doc.add({ c: 'Model', n: 'Stairs', a: { HouseStairs: true } }, parent);
        for (const q of P.steps) T.addPart(m, 'Step', q.p, s.look);
        for (const n of slabs) if (cutOut(T, n, HF)) cut++;
      });
      T.view.ghost([]); T.app.status(`Stairs added${cut ? `, hole cut in ${cut} floor${cut > 1 ? 's' : ''} above` : ' (no floor above yet: build the room upstairs, then place stairs again or CUT)'}`);
    },
    close(T) { T.view.ghost([]); },
  },
  house: {
    title: 'HOUSE', house: true,
    help: 'HOUSE: floors and cutaway views, AUTO ROOF, trims, room looks and furniture ideas for the selected house or rooms (none selected = every house).',
    s: { kind: 'gable', angle: 30, over: 1, wall: { Color: [226, 220, 206], Material: 'Plaster' }, floor: { Color: [150, 110, 75], Material: 'WoodPlanks' }, trim: { Color: [238, 236, 230], Material: 'SmoothPlastic' }, wallTex: '', floorTex: '' },
    targets(T) { // { houses, rooms } from the selection
      const sel = T.app.selected(); let rs = [], hs = [];
      for (const n of sel) { const r = roomOf(n); if (r) rs.push(r); else if (n.attrs.Level !== undefined || n.attrs.RoUltiHouse || n.name === 'Houses') rs.push(...[...T.doc.walk(n)].filter(k => k.attrs.HouseRoom)); }
      if (!sel.length) rs = houses(T).flatMap(h => rooms(T, h));
      rs = [...new Set(rs)]; hs = [...new Set(rs.map(houseOf).filter(Boolean))]; return { rooms: rs, houses: hs };
    },
    ui(T, s) {
      const H = T.app.house, tg = this.targets(T), ch = (label, key, vals, names) => { T.chips(label, H, key, vals, names); };
      T.note(tg.houses.length ? `${tg.houses.length} house${tg.houses.length > 1 ? 's' : ''}, ${tg.rooms.length} room${tg.rooms.length > 1 ? 's' : ''} ${T.app.sel.length ? 'selected' : '(all)'}.` : 'No house yet: use ROOM.');
      floorRow(T);
      ch('WALLS', 'walls', ['up', 'down'], ['UP', 'DOWN (cutaway)']); ch('SHOW', 'floors', ['all', 'below', 'only'], ['ALL FLOORS', 'THIS + BELOW', 'THIS FLOOR']); ch('VIEW', 'inside', [false, true], ['EXTERIOR', 'INTERIOR']);
      T.note('Cutaway views only change the view, never the export.');
      T.fold('ROOF', () => {
        T.chips('TYPE', s, 'kind', ['gable', 'hip', 'shed', 'flat'], ['GABLE', 'HIP', 'SHED', 'FLAT']); if (s.kind !== 'flat') T.chips('ANGLE', s, 'angle', [20, 30, 45], null, true); T.chips('OVERHANG', s, 'over', [0, 1, 2], null, true);
        T.buttons(['AUTO ROOF', () => this.roof(T, s), 'sm pri']); T.note('Roofs the top floor of each house (replaces its old auto roof).');
      }, true);
      T.fold('TRIMS', () => { T.look('TRIM', s.trim); T.buttons(['BASEBOARDS', () => this.trims(T, s, false)], ['CROWN', () => this.trims(T, s, true)], ['CLEAR', () => this.clearTrims(T)]); T.note('Strips along the inside of the walls; doors leave gaps.'); });
      T.fold('ROOM LOOK', () => {
        T.look('WALLS', s.wall); this.texRow(T, s, 'WALL TEXTURE', 'wallTex'); T.look('FLOOR', s.floor); this.texRow(T, s, 'FLOOR TEXTURE', 'floorTex');
        T.buttons(['PAINT WALLS', () => this.paint(T, 'HouseWall', s.wall, s.wallTex)], ['PAINT FLOORS', () => this.paint(T, 'HouseFloor', s.floor, s.floorTex)], ['BY TYPE', () => this.byType(T)]);
        T.buttons(['PAINT OUTSIDE', () => this.paint(T, 'outside', s.wall, s.wallTex)]);
        T.note('Walls are double-sided: each room paints only its own side. PAINT OUTSIDE = the outer side of the house (WALLS look).');
      }, true);
      T.fold('TEXTURES', () => { T.buttons(['TEXTURES PNG', () => this.pngs(T), 'sm pri']); T.note('HOUSE textures are Roblox MaterialVariants. TEXTURES PNG = a zip of every picture + how to load them in Studio (Material Manager).'); });
      T.fold('FURNITURE', () => this.furniture(T), true);
    },
    preview: syncView,
    roof(T, s) {
      const { houses: hs } = this.targets(T); if (!hs.length) return T.app.status('No house: build rooms first');
      let n = 0;
      T.doc.run('Auto roof', () => {
        for (const h of hs) {
          for (const r of h.kids.filter(k => k.attrs.HouseRoof)) T.doc.remove(r);
          const top = Math.max(...rooms(T, h).map(r => levelNode(r).attrs.Level)), lv = h.kids.find(k => k.attrs.Level === top), rs = rooms(T, lv);
          const R = rs.map(rectOf).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]), y = lv.attrs.FloorY, st = h.attrs.Storey || T.app.house.storey, t = 0.5;
          const F = { p: V((R[0] + R[2]) / 2, y + st / 2, (R[1] + R[3]) / 2), X: V(1, 0, 0), Y: V(0, 1, 0), Z: V(0, 0, 1), s: [R[2] - R[0] + 2 * t, st, R[3] - R[1] + 2 * t] };
          const m = T.doc.add({ c: 'Model', n: 'Roof', a: { HouseRoof: true } }, h); for (const q of M.roofPieces(F, s.kind, s.angle, s.over, 1)) { T.addPart(m, 'Roof', q, { Color: [117, 64, 52], Material: 'RoofShingles' }); n++; }
        }
      });
      T.app.status(`Auto roof: ${n} parts on ${hs.length} house${hs.length > 1 ? 's' : ''}`);
    },
    trims(T, s, crown) {
      const { rooms: rs } = this.targets(T); if (!rs.length) return T.app.status('No rooms: build rooms first'); let n = 0;
      T.doc.run(crown ? 'Crown' : 'Baseboards', () => {
        for (const r of rs) {
          const [x0, z0, x1, z1] = rectOf(r), lv = levelNode(r), y = lv.attrs.FloorY, st = houseOf(r).attrs.Storey || T.app.house.storey;
          const walls = wallsOn(T, houseOf(r), lv.attrs.Level), rsLv = levelRooms(lv), sh = 0.6, th = 0.2; let m = null;
          for (const w of walls) {
            const F = M.frameOf(w), bot = F.p.y - F.s[1] / 2, topY = F.p.y + F.s[1] / 2, t = F.s[2];
            if (crown ? topY < y + st - 0.05 : bot > y + 0.05) continue;
            const alongX = Math.abs(F.X.x) > 0.99, line = alongX ? F.p.z : F.p.x, c = alongX ? F.p.x : F.p.z;
            // a skin of a double-sided wall: only the ones facing this room, the strip on its open side
            const sides = w.attrs.Face ? (roomFacing(w, rsLv) === r ? [[line, FACE[w.attrs.Face][alongX ? 'z' : 'x']]] : []) : alongX ? [[z0, 1], [z1, -1]] : [[x0, 1], [x1, -1]];
            const e = w.attrs.Face ? t : t / 2, [lo, hi] = alongX ? [x0 + e, x1 - e] : [z0 + e, z1 - e]; // inside the walls across the ends
            for (const [ln, dir] of sides) {
              if (!w.attrs.Face && Math.abs(line - ln) > 0.01) continue;
              const a = Math.max(lo, c - F.s[0] / 2), b = Math.min(hi, c + F.s[0] / 2); if (b - a < 0.2) continue;
              const off = ln + dir * (t / 2 + th / 2), yy = crown ? y + st - sh / 2 : y + sh / 2, X = alongX ? V(1, 0, 0) : V(0, 0, 1);
              m ||= T.doc.add({ c: 'Model', n: crown ? 'Crown' : 'Baseboards', a: { HouseTrim: true } }, r);
              T.doc.set(T.addPart(m, crown ? 'Crown' : 'Baseboard', M.piece('Block', [b - a, sh, th], M.cf(alongX ? V((a + b) / 2, yy, off) : V(off, yy, (a + b) / 2), X, V(0, 1, 0), X.clone().cross(V(0, 1, 0)))), s.trim), crown ? 'a:HouseCrown' : 'a:HouseBase', true); n++;
            }
          }
        }
      });
      T.app.status(`${n} ${crown ? 'crown' : 'baseboard'} strips`);
    },
    clearTrims(T) { const tr = this.targets(T).rooms.flatMap(r => r.kids.filter(k => k.attrs.HouseTrim)); if (!tr.length) return T.app.status('No trims'); T.doc.run('Clear trims', () => tr.forEach(k => T.doc.remove(k))); T.app.status(`Removed ${tr.length} trim sets`); },
    texRow(T, s, label, key) { const sel = document.createElement('select'); sel.add(new Option('NONE (plain material)', '')); for (const v of HTEX_NAMES) sel.add(new Option(v, v, false, s[key] === v)); sel.onchange = () => { s[key] = sel.value; }; T.row(label, sel); },
    paint(T, attr, look, tex) {
      const tg = this.targets(T), ps = [...new Set(attr === 'outside' ? [...new Set(tg.rooms.map(levelNode))].flatMap(outsideWalls) : tg.rooms.flatMap(r => attr === 'HouseWall' ? roomWalls(r) : [...T.doc.walk(r)].filter(n => n.attrs[attr])))];
      if (!ps.length) return T.app.status(tg.rooms.length ? 'Nothing to paint' : 'No rooms: build rooms first');
      T.doc.run('Room look', () => ps.forEach(n => { T.doc.set(n, 'p:Color', look.Color.slice()); T.doc.set(n, 'p:Material', tex ? htexBase(tex) : look.Material); T.doc.set(n, 'p:MaterialVariant', tex || undefined); })); T.app.status(`Painted ${ps.length} parts`);
    },
    pngs(T) {
      const b64 = u => Uint8Array.from(atob(u.split(',')[1]), ch => ch.charCodeAt(0)), files = HTEX_NAMES.flatMap(v => [{ name: `${v}_color.png`, data: b64(htexPNG(v, 'color')) }, { name: `${v}_normal.png`, data: b64(htexPNG(v, 'normal')) }]);
      files.push({ name: 'HOW TO.txt', data: 'Map Forge HOUSE textures = Roblox MaterialVariants.\r\n1. SEND TO STUDIO (or the .rbxmx + move folder RoUltiMaterials\'s MaterialVariants into MaterialService).\r\n2. Studio: View > Material Manager, pick each RoUlti variant (same name as the files).\r\n3. Set Color Map = <name>_color.png and Normal Map = <name>_normal.png (Studio uploads them).\r\nThe pictures are grey: the part colour tints them, like Roblox materials.\r\n' });
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(zip(files)), download: 'RoUlti_HouseTextures.zip' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000);
      T.app.status(`Textures zip: ${HTEX_NAMES.length} textures`);
    },
    byType(T) {
      const rs = this.targets(T).rooms; let n = 0;
      T.doc.run('Room look by type', () => { for (const r of rs) { const [fl, wl] = ROOM_TYPES[r.attrs.HouseRoom] || ROOM_TYPES.LIVING; for (const p of [...roomWalls(r), ...[...T.doc.walk(r)].filter(k => k.attrs.HouseFloor)]) { setLook(T, p, lookOf(p.attrs.HouseWall ? wl : fl)); n++; } } });
      T.app.status(`${n} parts painted by room type`);
    },
    furniture(T) { // library models tagged for the selected rooms' types (or furniture in general)
      const types = [...new Set(this.targets(T).rooms.map(r => r.attrs.HouseRoom))], lib = T.app.library;
      const list = lib.items.filter(i => (types.length && T.app.sel.length ? types.includes(i.tags.room) : i.tags.kind === 'furniture' || i.tags.room)).slice(0, 16);
      T.note(types.length && T.app.sel.length ? `For ${types.join(', ')}:` : 'Select a room for ideas that fit it. All furniture:');
      if (!list.length) return T.note('Nothing in the LIBRARY yet: IMPORT or SAVE SELECTION there (tag ROOM sets the room).');
      T.buttons(...list.map(i => [i.name.slice(0, 14), () => lib.pick(i)]));
    },
  },
};

export function houseSelfTest() {
  const walls = [{ props: { Size: [10, 12, 1], CFrame: { p: [5, 6, 0], r: [1, 0, 0, 0, 1, 0, 0, 0, 1] } } }];
  const sp = freeSpans(null, walls, 'x', 0, -2, 14); console.assert(sp.length === 2 && sp[0][1] === 0 && sp[1][0] === 10, 'shared wall spans ' + JSON.stringify(sp));
  console.assert(freeSpans(null, walls, 'x', 4, -2, 14).length === 1, 'other line untouched');
  const skin = [{ props: { Size: [10, 12, 0.5], CFrame: { p: [5, 6, 0.25], r: [1, 0, 0, 0, 1, 0, 0, 0, 1] } } }];
  console.assert(freeSpans(null, skin, 'x', 0, -2, 14).length === 2, 'a skin covers its wall line');
  console.assert(roomFacing({ props: skin[0].props, attrs: { Face: 'z+' } }, [{ attrs: { Rect: '0,0,10,10' } }, { attrs: { Rect: '-5,-5,20,20' } }]).attrs.Rect === '0,0,10,10', 'the smallest room around the open side');
  return 'house selfTest ok';
}
