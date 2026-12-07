// PLAY MODE (Bloxburg / Sims style): a game build bar instead of the Studio panels, on the same map as PRO mode.
// BUILD: rooms, walls, doors, windows, stairs, railings, roof. DECORATE: furniture follows the mouse, backs onto the nearest wall,
// turns red when it hits something; drag placed furniture to move it, click it for TURN / COPY / SELL. PAINT: one click = one wall
// side or a room's floor (Shift = every wall of that room). Starter furniture is built from Parts here (exports to Roblox as is).
import * as THREE from 'three';
import * as K from '../../shared/forge-ui.js';
import { Doc } from './doc.js';
import { makeItem, xform, flat, boundsOf, LIB_TOOLS } from './library.js';
import { HTEX_NAMES, htexBase, htexPNG } from './housetex.js';
import { roomOf, levelNode, wallSide, roomWalls, sideRoom, ROOM_TYPES, HOUSE_TOOLS } from './house.js';
import { cfToMatrix, matrixToCF } from './view.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---- starter furniture: parts in studs, front = -Z, back = +Z (backs onto walls), [0, 0, 0] = bottom middle
const C = { oak: [176, 132, 90], walnut: [92, 64, 46], white: [242, 240, 235], grey: [128, 132, 138], black: [34, 34, 38], cream: [232, 222, 204], sage: [138, 160, 130], navy: [62, 82, 120],
  blush: [214, 160, 160], green: [86, 140, 76], steel: [196, 200, 206], gold: [212, 176, 92], terra: [186, 106, 74], marble: [234, 234, 230], water: [150, 200, 230] };
const B = (n, s, at, col, mat = 'SmoothPlastic', o = {}) => ({ n, s, at, col, mat, ...o }); // s = [w, h, d]; at = the part's bottom middle
const cyl = (n, dia, h, at, col, mat, o) => B(n, [dia, h, dia], at, col, mat, { shape: 'Cylinder', ...o });
const ball = (n, dia, at, col, mat) => B(n, [dia, dia, dia], at, col, mat, { shape: 'Ball' });
const legs = (w, d, h, t, col, inset = 0.15) => [-1, 1].flatMap(sx => [-1, 1].map(sz => B('Leg', [t, h, t], [sx * (w / 2 - inset - t / 2), 0, sz * (d / 2 - inset - t / 2)], col, 'Wood')));
function sofa(w, c) {
  const d = 3.4, n = w > 5 ? 2 : 1, cw = (w - 1.6) / n, soft = c.map(v => Math.min(255, v + 14));
  return [...legs(w, d, 0.5, 0.4, C.walnut, 0.3), B('Base', [w, 1.3, d], [0, 0.5, 0], c, 'Fabric'), B('Back', [w, 2.4, 0.9], [0, 1.8, d / 2 - 0.45], c, 'Fabric'),
    ...[-1, 1].map(sx => B('Arm', [0.8, 1.2, d], [sx * (w / 2 - 0.4), 1.8, 0], c, 'Fabric')),
    ...Array.from({ length: n }, (_, i) => B('Cushion', [cw - 0.1, 0.55, d - 1], [-(w - 1.6) / 2 + cw * (i + 0.5), 1.8, -0.45], soft, 'Fabric'))];
}
function counter(extra = []) { return [B('Cabinet', [4, 2.7, 2.4], [0, 0, 0.05], C.white), B('Top', [4, 0.3, 2.6], [0, 2.7, 0], C.marble, 'Marble'), B('Line', [0.06, 2.2, 0.05], [0, 0.3, -1.17], C.grey), ...[-1, 1].map(s => B('Handle', [0.8, 0.12, 0.1], [s * 1, 2.2, -1.2], C.steel, 'Metal')), ...extra]; }
function bed(w, blanket) {
  const n = w > 4 ? 2 : 1;
  return [...legs(w, 8.4, 0.4, 0.4, C.walnut), B('Frame', [w, 1, 8.4], [0, 0.4, 0], C.walnut, 'Wood'), B('Mattress', [w - 0.4, 0.9, 8], [0, 1.4, 0], C.white, 'Fabric'),
    B('Blanket', [w - 0.2, 0.25, 5.4], [0, 2.25, -1.4], blanket, 'Fabric'), B('Headboard', [w + 0.2, 4, 0.5], [0, 0.4, 4.45], C.walnut, 'Wood'),
    ...Array.from({ length: n }, (_, i) => B('Pillow', [(w - 1) / n - 0.2, 0.5, 1.4], [n > 1 ? (i ? 1 : -1) * (w - 1) / 4 : 0, 2.3, 2.8], C.white, 'Fabric'))];
}
function books(x0, x1, y) { const out = [], cols = [C.terra, C.navy, C.sage, C.gold, C.blush, C.walnut]; let x = x0, i = 0; while (x < x1 - 0.3) { const w = [0.3, 0.22, 0.35, 0.26, 0.4][i % 5], h = [1.1, 1.25, 0.95, 1.3, 1.05][(i * 3) % 5]; out.push(B('Book', [w, h, 0.9], [x + w / 2, y, -0.1], cols[i % cols.length])); x += w + 0.03; i++; } return out; }
// [name, catalogue group, place, parts]
const FURN = [
  ['Sofa', 'LIVING', 'on-floor', () => sofa(8, C.sage)],
  ['Armchair', 'LIVING', 'on-floor', () => sofa(3.8, C.blush)],
  ['Coffee Table', 'LIVING', 'on-floor', () => [B('Top', [5, 0.3, 2.6], [0, 1.3, 0], C.oak, 'Wood'), ...legs(5, 2.6, 1.3, 0.3, C.walnut), B('Shelf', [4.4, 0.2, 2], [0, 0.4, 0], C.walnut, 'Wood')]],
  ['TV Stand', 'LIVING', 'on-floor', () => [B('Cabinet', [6, 1.8, 1.6], [0, 0, 0], C.walnut, 'Wood'), ...[-1, 1].map(s => B('Door', [2.8, 1.4, 0.05], [s * 1.45, 0.2, -0.82], C.oak, 'Wood')),
    B('Foot', [1.2, 0.1, 0.8], [0, 1.8, 0.3], C.black), B('TV', [5, 2.8, 0.25], [0, 1.9, 0.3], C.black), B('Screen', [4.7, 2.5, 0.05], [0, 2.05, 0.15], [20, 24, 32], 'Glass')]],
  ['Rug', 'LIVING', 'on-floor', () => [B('Rug', [7, 0.1, 5], [0, 0, 0], C.navy, 'Fabric'), B('Middle', [5.8, 0.12, 3.8], [0, 0, 0], C.cream, 'Fabric')]],
  ['Bookshelf', 'LIVING', 'on-floor', () => [...[-1, 1].map(s => B('Side', [0.25, 7, 1.4], [s * 1.875, 0, 0], C.oak, 'Wood')), ...[0, 1.7, 3.4, 5.1, 6.75].map(y => B('Shelf', [3.5, 0.25, 1.4], [0, y, 0], C.oak, 'Wood')),
    B('Back', [4, 7, 0.1], [0, 0, 0.65], C.walnut, 'Wood'), ...[0.25, 1.95, 3.65].flatMap(y => books(-1.7, 1.7, y))]],
  ['Floor Lamp', 'LIGHTS', 'on-floor', () => [cyl('Base', 1.4, 0.2, [0, 0, 0], C.black, 'Metal'), cyl('Pole', 0.2, 4.4, [0, 0.2, 0], C.gold, 'Metal'), ball('Bulb', 0.6, [0, 4.3, 0], C.cream, 'Neon'), cyl('Shade', 1.8, 1.3, [0, 4.4, 0], C.cream, 'Fabric', { tr: 0.15 })]],
  ['Ceiling Light', 'LIGHTS', 'ceiling', () => [cyl('Shade', 1.8, 0.8, [0, 0, 0], C.cream, 'Fabric'), ball('Bulb', 0.6, [0, 0.1, 0], C.cream, 'Neon'), cyl('Rod', 0.12, 1.4, [0, 0.8, 0], C.gold, 'Metal'), cyl('Canopy', 0.9, 0.15, [0, 2.2, 0], C.white)]],
  ['Plant', 'DECOR', 'on-floor', () => [cyl('Pot', 1.4, 1.3, [0, 0, 0], C.terra, 'Concrete'), cyl('Soil', 1.2, 0.1, [0, 1.25, 0], C.walnut, 'Ground'), ball('Leaves', 2, [0, 1.3, 0], C.green, 'Grass'), ball('Leaves', 1.4, [0.5, 2.5, -0.2], C.green, 'Grass'), ball('Leaves', 1.2, [-0.5, 2.7, 0.3], [70, 124, 64], 'Grass')]],
  ['Painting', 'DECOR', 'on-wall', () => [B('Frame', [3.4, 2.4, 0.15], [0, 0, 0], C.walnut, 'Wood'), B('Canvas', [3, 2, 0.05], [0, 0.2, -0.09], C.cream), B('Sun', [1.2, 0.8, 0.02], [-0.6, 0.5, -0.12], C.terra), B('Hill', [1, 1.1, 0.02], [0.6, 0.6, -0.12], C.navy)]],
  ['Wall Shelf', 'DECOR', 'on-wall', () => [B('Plank', [4, 0.25, 1], [0, 0, 0], C.oak, 'Wood'), B('Vase', [0.5, 0.9, 0.5], [-1.2, 0.25, 0], C.sage, 'Ceramic'), ...books(-0.4, 1.6, 0.25)]],
  ['Dining Table', 'KITCHEN', 'on-floor', () => [B('Top', [6, 0.35, 3.6], [0, 2.8, 0], C.oak, 'Wood'), ...legs(6, 3.6, 2.8, 0.4, C.walnut)]],
  ['Dining Chair', 'KITCHEN', 'on-floor', () => [...legs(1.9, 1.9, 1.8, 0.25, C.walnut, 0.05), B('Seat', [1.9, 0.3, 1.9], [0, 1.8, 0], C.oak, 'Wood'), B('Cushion', [1.7, 0.2, 1.7], [0, 2.1, -0.05], C.cream, 'Fabric'), B('Back', [1.9, 2.4, 0.25], [0, 2.1, 0.825], C.walnut, 'Wood')]],
  ['Counter', 'KITCHEN', 'on-floor', () => counter()],
  ['Kitchen Sink', 'KITCHEN', 'on-floor', () => counter([B('Basin', [2.4, 0.05, 1.5], [0, 3, -0.1], [70, 74, 80], 'Metal'), cyl('Tap', 0.2, 1, [0, 3, 0.8], C.steel, 'Metal'), B('Spout', [0.2, 0.2, 0.8], [0, 3.8, 0.45], C.steel, 'Metal')])],
  ['Stove', 'KITCHEN', 'on-floor', () => [B('Body', [3, 2.7, 2.4], [0, 0, 0.05], C.steel, 'Metal'), B('Top', [3, 0.3, 2.6], [0, 2.7, 0], C.black), B('Oven', [2.2, 1.2, 0.05], [0, 0.6, -1.17], [20, 22, 26], 'Glass'),
    ...[-1, 1].flatMap(sx => [-1, 1].map(sz => cyl('Burner', 0.9, 0.06, [sx * 0.7, 3, sz * 0.6], [60, 60, 64], 'Metal'))), ...[-1.05, -0.35, 0.35, 1.05].map(x => B('Knob', [0.2, 0.2, 0.15], [x, 2.25, -1.22], C.black))]],
  ['Fridge', 'KITCHEN', 'on-floor', () => [B('Body', [3.4, 7, 2.8], [0, 0, 0], C.steel, 'Metal'), B('Gap', [3.3, 0.06, 0.05], [0, 4.6, -1.42], C.grey), B('Handle', [0.15, 1.6, 0.25], [1.3, 5.1, -1.5], C.grey, 'Metal'), B('Handle', [0.15, 1.8, 0.25], [1.3, 2.4, -1.5], C.grey, 'Metal')]],
  ['Double Bed', 'BEDROOM', 'on-floor', () => bed(6, C.navy)],
  ['Single Bed', 'BEDROOM', 'on-floor', () => bed(3.6, C.blush)],
  ['Nightstand', 'BEDROOM', 'on-floor', () => [B('Body', [2, 2, 1.8], [0, 0, 0], C.oak, 'Wood'), B('Drawer', [1.7, 0.06, 0.05], [0, 1.2, -0.92], C.walnut), ball('Knob', 0.2, [0, 1.4, -0.95], C.gold, 'Metal'),
    cyl('LampBase', 0.6, 0.1, [0.4, 2, 0.3], C.gold, 'Metal'), cyl('Stem', 0.12, 0.8, [0.4, 2.1, 0.3], C.gold, 'Metal'), ball('Bulb', 0.3, [0.4, 2.7, 0.3], C.cream, 'Neon'), cyl('Shade', 0.8, 0.6, [0.4, 2.7, 0.3], C.cream, 'Fabric')]],
  ['Wardrobe', 'BEDROOM', 'on-floor', () => [B('Body', [4.6, 7.6, 2.2], [0, 0, 0], C.walnut, 'Wood'), B('Top', [4.8, 0.3, 2.4], [0, 7.6, 0], C.walnut, 'Wood'), B('Split', [0.06, 7, 0.05], [0, 0.3, -1.12], [60, 42, 30]), ...[-1, 1].map(s => B('Handle', [0.12, 1.2, 0.12], [s * 0.3, 3.4, -1.18], C.gold, 'Metal'))]],
  ['Desk', 'BEDROOM', 'on-floor', () => [B('Top', [5, 0.3, 2.4], [0, 2.8, 0], C.oak, 'Wood'), B('Side', [0.3, 2.8, 2.2], [-2.35, 0, 0], C.white), B('Drawers', [1.6, 2.8, 2.2], [1.6, 0, 0], C.white), ...[0.8, 1.7].map(y => B('Drawer', [1.4, 0.06, 0.05], [1.6, y, -1.12], C.grey))]],
  ['Toilet', 'BATH', 'on-floor', () => [B('Base', [1.2, 1.4, 1.6], [0, 0, -0.1], C.white, 'Plastic'), B('Seat', [1.7, 0.25, 2.1], [0, 1.4, -0.2], C.white, 'Plastic'), B('Tank', [2, 1.8, 0.8], [0, 1.4, 1], C.white, 'Plastic'), B('Flush', [0.3, 0.1, 0.2], [0.6, 3.2, 1], C.steel, 'Metal')]],
  ['Bathtub', 'BATH', 'on-floor', () => [B('Bottom', [6.4, 0.4, 3.2], [0, 0, 0], C.white, 'Plastic'), ...[-1, 1].map(s => B('Side', [6.4, 1.6, 0.3], [0, 0.4, s * 1.45], C.white, 'Plastic')), ...[-1, 1].map(s => B('End', [0.3, 1.6, 2.6], [s * 3.05, 0.4, 0], C.white, 'Plastic')),
    B('Water', [5.8, 0.05, 2.6], [0, 1.4, 0], C.water, 'Glass', { tr: 0.4 }), B('Tap', [0.2, 0.6, 0.2], [2.7, 2, 1.2], C.steel, 'Metal')]],
  ['Bath Sink', 'BATH', 'on-floor', () => [B('Vanity', [3, 2.6, 1.8], [0, 0, 0], C.white), B('Top', [3.2, 0.25, 2], [0, 2.6, 0], C.marble, 'Marble'), B('Basin', [1.8, 0.05, 1.1], [0, 2.85, -0.1], [200, 205, 210]), B('Tap', [0.18, 0.6, 0.18], [0, 2.85, 0.7], C.steel, 'Metal'), B('Spout', [0.18, 0.18, 0.5], [0, 3.27, 0.5], C.steel, 'Metal')]],
  ['Mirror', 'BATH', 'on-wall', () => [B('Frame', [2.4, 3.2, 0.15], [0, 0, 0], C.gold, 'Metal'), B('Glass', [2.1, 2.9, 0.05], [0, 0.15, -0.09], [200, 220, 235], 'Glass', { refl: 0.5 })]],
  ['Bench', 'OUTDOOR', 'on-floor', () => [...[-0.6, 0, 0.6].map(z => B('Slat', [6, 0.2, 0.5], [0, 1.6, z], C.oak, 'Wood')), ...[-1, 1].map(s => B('Leg', [0.4, 1.6, 1.8], [s * 2.5, 0, 0], C.black, 'Metal')), B('Back', [6, 1.2, 0.2], [0, 2.2, 0.9], C.oak, 'Wood')]],
];
const UP = [0, -1, 0, 1, 0, 0, 0, 0, 1]; // a Roblox cylinder runs along its X: this stands it up
function furnJson(name, group, parts) {
  return { c: 'Model', n: name, a: { RoUltiFurniture: group }, k: parts.map(q => ({ c: 'Part', n: q.n, p: { Shape: q.shape || 'Block', Size: q.shape === 'Cylinder' ? [q.s[1], q.s[0], q.s[2]] : q.s.slice(),
    CFrame: { p: [q.at[0], q.at[1] + q.s[1] / 2, q.at[2]], r: q.shape === 'Cylinder' ? UP.slice() : [1, 0, 0, 0, 1, 0, 0, 0, 1] }, Color: q.col.slice(), Material: q.mat, Transparency: q.tr || 0, Reflectance: q.refl || 0 } })) };
}
let STARTERS = null; // library-style items, made the first time DECORATE opens (thumbnails take a moment)
export function starters() {
  return STARTERS ||= FURN.map(([n, g, place, f]) => { const it = makeItem(furnJson(n, g, f())); it.id = 'starter:' + n; it.group = g; Object.assign(it.tags, { place, kind: g === 'LIGHTS' ? 'light' : g === 'DECOR' ? 'decor' : 'furniture', room: ROOM_TYPES[g] ? g : '' }); return it; });
}

// ---- feedback: a little pop when something lands, soft sounds
let AC = null; export const SND = { on: localStorage.getItem('mapSound') !== '0' };
export function sound(kind) {
  if (!SND.on) return;
  try {
    AC ||= new AudioContext(); const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime, [f0, f1] = { ok: [520, 880], no: [190, 130], tick: [720, 760], paint: [380, 640] }[kind];
    o.type = kind === 'no' ? 'square' : 'triangle'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + 0.08);
    g.gain.setValueAtTime(0.045, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15); o.connect(g).connect(AC.destination); o.start(t); o.stop(t + 0.16);
  } catch { /* no sound */ }
}
export function pop(T, node) {
  const ms = T.doc.partsUnder([node]).map(p => T.view.meshes.get(p.id)).filter(Boolean); if (!ms.length || ms.length > 400) return;
  const box = new THREE.Box3(); ms.forEach(m => box.expandByObject(m)); const c = box.getCenter(V()); c.y = box.min.y;
  const base = ms.map(m => ({ m, p: m.position.clone(), s: m.scale.clone() })), t0 = performance.now();
  const step = () => {
    const t = Math.min(1, (performance.now() - t0) / 240), k = 1 - 0.22 * (1 - t) ** 2 + 0.07 * Math.sin(t * Math.PI);
    for (const b of base) { if (!b.m.parent) continue; b.m.position.copy(b.p).sub(c).multiplyScalar(k).add(c); b.m.scale.copy(b.s).multiplyScalar(k); }
    if (t < 1) requestAnimationFrame(step);
  };
  step();
}

// ---- what a click grabs: the piece of furniture (the top Model under a room / floor / folder; a loose part = itself). Walls, floors, doors, stairs, roofs: no.
const STRUCT = ['HouseWall', 'HouseFloor', 'HouseCeil', 'HouseBase', 'HouseCrown'];
export function furnitureOf(n) {
  if (!n || STRUCT.some(a => n.attrs[a])) return null; let top = n;
  for (let p = n.parent; p && p.cls === 'Model' && !p.attrs.HouseRoom && p.attrs.Level === undefined && !p.attrs.RoUltiHouse; p = p.parent) top = p;
  return top.attrs.HouseOpening || top.attrs.HouseStairs || top.attrs.HouseRoof || top.attrs.HouseTrim ? null : top;
}
const hide = (T, node, on) => { for (const p of T.doc.partsUnder([node])) { const m = T.view.meshes.get(p.id); if (!m) continue; if (on) m.visible = false; else T.view.updateNode(p); } };
const outline = (T, nodes, tint) => T.view.ghost(T.doc.partsUnder(nodes).slice(0, 400).map(p => ({ Shape: p.props.Shape, Size: p.props.Size, CFrame: p.props.CFrame, tint })));
const LP = LIB_TOOLS.libplace;

export const PLAY_TOOLS = {
  // Sims-style placing: grid 0.5, backs onto a wall within reach, red = blocked, R = turn 90
  pplace: {
    title: 'PLACE', clicks: true, hidden: true,
    help: 'PLACE: the item follows the mouse and backs onto a wall when near one. R = turn 90°, Shift = free (no grid, no wall snap, no checks). Click = place, right-click / Esc = stop.',
    s: { grid: 0.5 },
    ui(T) { T.note(T.st.item ? T.st.item.name : 'Pick an item in the DECORATE bar.'); },
    key(T, s, e) {
      if (e.key.toLowerCase() !== 'r' || e.ctrlKey || e.metaKey || !T.st.item) return false;
      T.st.yaw = ((T.st.yaw || 0) + (e.shiftKey ? -90 : 90) + 360) % 360; T.st.turned = true; if (T.view.lastMove) PLAY_TOOLS.pplace.hover(T, s, T.view.lastMove); return true;
    },
    make(T, s, e) {
      const it = T.st.item; if (!it) return null;
      if (it.tags.place === 'on-wall' || it.tags.place === 'ceiling') { // the library's PLACE rules: back on the wall / under the ceiling
        const m = LP.make.call({ ...LP, item: () => it }, T, { on: it.tags.place, snap: e.shiftKey ? 0 : s.grid }, e); return m && { ...m, ok: true };
      }
      const h = T.pick(e, n => !n.attrs.HouseWall), tp = T.app.terrain.hit(e), cam = T.view.cam.position; let p = null, node = null;
      if (h && h.normal.y > 0.5 && !(tp && cam.distanceTo(tp) < cam.distanceTo(h.point))) { p = h.point.clone(); node = h.node; }
      else p = tp || (h ? T.ground(e, levelNode(h.node)?.attrs.FloorY ?? h.point.y) : T.ground(e, 0));
      if (!p) return null;
      const g = e.shiftKey ? 0 : s.grid, sn = v => (g ? Math.round(v / g) * g : v); p.x = sn(p.x); p.z = sn(p.z);
      const [w, hh, d] = it.size; let yaw = T.st.yaw || 0;
      if (!e.shiftKey) { // the nearest wall within reach: turn the back to it, push the back against it
        const walls = T.view.pickable.filter(m => m.visible && T.doc.get(m.userData.id)?.attrs.HouseWall), rc = new THREE.Raycaster(); let best = null;
        for (const dir of [V(1, 0, 0), V(-1, 0, 0), V(0, 0, 1), V(0, 0, -1)]) {
          rc.set(V(p.x, p.y + Math.min(0.5, hh / 2), p.z), dir); rc.far = Math.max(w, d) / 2 + 1.2;
          const hit = rc.intersectObjects(walls, false)[0]; if (hit && (!best || hit.distance < best.distance)) best = { point: hit.point, distance: hit.distance, dir };
        }
        if (best) { if (!T.st.turned) yaw = Math.round(Math.atan2(best.dir.x, best.dir.z) * 180 / Math.PI); const th = yaw * Math.PI / 180, depth = Math.abs(Math.cos(th)) > 0.5 ? d : w, back = best.point.clone().addScaledVector(best.dir, -depth / 2 - 0.02); if (Math.abs(best.dir.x) > 0.5) p.x = back.x; else p.z = back.z; }
      }
      const j = T.app.library.withIds(Doc.reid(structuredClone(it.json))); xform(j, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).multiply(new THREE.Matrix4().makeRotationY(yaw * Math.PI / 180)));
      const b = boundsOf(j), box = new THREE.Box3(V(...b.lo), V(...b.hi)).expandByScalar(-0.06), mb = new THREE.Box3(); let ok = true;
      if (!e.shiftKey && b.size[1] > 0.35) for (const m of T.view.pickable) { // flat things (rugs) never block
        if (!m.visible || Math.abs(m.position.x - p.x) > 80 || Math.abs(m.position.z - p.z) > 80) continue;
        const n = T.doc.get(m.userData.id); if (!n || n === node || n.attrs.HouseFloor || n.attrs.HouseCeil) continue;
        mb.setFromObject(m, false); if (mb.max.y - mb.min.y > 0.35 && mb.intersectsBox(box)) { ok = false; break; }
      }
      return { j, node, it, ok, p };
    },
    hover(T, s, e) { const m = this.make(T, s, e); T.view.ghost(m ? flat(m.j).map(q => ({ Shape: q.p.Shape || 'Block', Size: q.p.Size, CFrame: q.p.CFrame, tint: m.ok ? 0x7dffa0 : 0xff5a4e })) : []); },
    click(T, s, e) {
      const m = this.make(T, s, e), mv = T.st.moving; if (!m) return;
      if (!m.ok) { sound('no'); return T.app.status('Something is in the way (red). Move it a bit, or hold Shift to place it anyway'); }
      const room = (m.node && roomOf(m.node)) || null; let added;
      T.doc.run((mv ? 'Move ' : 'Place ') + m.it.name, () => { if (mv) T.doc.remove(mv); added = T.doc.add(m.j, room || T.folder('Props')); });
      pop(T, added); sound('ok');
      if (mv) { T.st.moving = null; T.st.item = null; T.view.ghost([]); T.app.select([added]); return T.app.status(`Moved ${m.it.name}`); }
      T.app.status(`Placed ${m.it.name}${room ? ' in ' + room.name : ''}. Click for another · R = turn · right-click = stop`);
    },
    cancel(T) { if (T.st.moving) { hide(T, T.st.moving, false); T.st.moving = null; } T.view.ghost([]); T.app.setTool('phand'); return true; },
    close(T) { if (T.st.moving) hide(T, T.st.moving, false); T.view.ghost([]); },
  },
  // the hand: hover = highlight, drag furniture = move it, click = select it (TURN / COPY / SELL bubble)
  phand: {
    title: 'HAND', clicks: true, hidden: true,
    help: 'Drag furniture to move it (R turns it while you drag). Click it for TURN / COPY / SELL. Pick something in the bar below to build, decorate or paint.',
    s: {},
    ui(T) { T.note('PLAY mode: drag furniture to move it.'); },
    hover(T, s, e) { const h = T.pick(e), f = h && furnitureOf(h.node); outline(T, f ? [f] : [], 0xffe28a); T.view.el.style.cursor = f ? 'grab' : ''; },
    down(T, s, e) { const h = T.pick(e); T.st.down = { x: e.clientX, y: e.clientY, f: h && furnitureOf(h.node) }; },
    drag(T, s, e) {
      const d = T.st.down; if (!d?.f) return;
      if (!T.st.moving && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) { T.st.item = makeItem(T.doc.toJSON(d.f)); T.st.item.name = d.f.name; T.st.moving = d.f; T.st.yaw = 0; T.st.turned = true; hide(T, d.f, true); T.app.select([]); T.view.el.style.cursor = 'grabbing'; }
      if (T.st.moving) PLAY_TOOLS.pplace.hover(T, T.app.tools.s.pplace, e);
    },
    up(T, s, e) {
      const d = T.st.down; T.st.down = null; T.view.el.style.cursor = '';
      if (T.st.moving) { const mv = T.st.moving; PLAY_TOOLS.pplace.click(T, T.app.tools.s.pplace, e); if (T.st.moving === mv) { hide(T, mv, false); T.st.moving = null; T.view.ghost([]); } return; }
      if (d) { T.app.select(d.f ? [d.f] : []); if (d.f) sound('tick'); }
    },
    key(T, s, e) {
      if (T.st.moving) return PLAY_TOOLS.pplace.key(T, s, e);
      const f = T.app.sel.length === 1 && furnitureOf(T.app.selected()[0]); if (f && e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey) { T.app.playUI.turn(f); return true; } return false;
    },
    cancel(T) { if (T.st.moving) { hide(T, T.st.moving, false); T.st.moving = null; T.view.ghost([]); return true; } if (T.app.sel.length) { T.app.select([]); return true; } return false; },
    close(T) { if (T.st.moving) hide(T, T.st.moving, false); T.view.el.style.cursor = ''; T.view.ghost([]); },
  },
  // one click = one wall side (the straight run facing the same room) or a room's floor; Shift = every wall of that room / the whole piece of furniture
  ppaint: {
    title: 'PAINT', clicks: true, hidden: true,
    help: 'PAINT: click a wall side, a floor or furniture. Shift + click = every wall of that room (or the whole piece of furniture).',
    s: { look: { Color: [226, 220, 206], Material: 'Plaster' } },
    ui(T) { T.note('Pick a paint in the PAINT bar.'); },
    targets(T, e) {
      const h = T.pick(e); if (!h) return []; const n = h.node;
      if (n.attrs.HouseWall) { const r = e.shiftKey && sideRoom(n); return r ? roomWalls(r) : wallSide(n); }
      if (n.attrs.HouseFloor) { const r = roomOf(n); return r ? [...T.doc.walk(r)].filter(k => k.attrs.HouseFloor) : [n]; }
      const f = furnitureOf(n); return f && e.shiftKey ? T.doc.partsUnder([f]) : [n];
    },
    hover(T, s, e) { outline(T, this.targets(T, e), 0xffe28a); },
    click(T, s, e) {
      const ps = this.targets(T, e); if (!ps.length) return; const lk = s.look;
      T.doc.run('Paint', () => ps.forEach(n => { T.doc.set(n, 'p:Color', lk.Color.slice()); T.doc.set(n, 'p:Material', lk.Material); T.doc.set(n, 'p:MaterialVariant', lk.MaterialVariant); }));
      sound('paint'); T.app.status(`Painted ${ps.length} part${ps.length > 1 ? 's' : ''}. Shift + click = the whole room`);
    },
    close(T) { T.view.ghost([]); },
  },
};

// ---- the PLAY bar
const PAINTS = [['Cream', [236, 228, 212]], ['White', [244, 243, 240]], ['Sage', [160, 182, 150]], ['Sky', [170, 200, 225]], ['Blush', [228, 182, 178]], ['Butter', [240, 220, 150]],
  ['Terracotta', [196, 120, 90]], ['Navy', [52, 70, 108]], ['Charcoal', [70, 72, 78]], ['Mint', [176, 224, 204]], ['Lilac', [196, 178, 222]], ['Brick', [150, 84, 64], 'Brick'], ['Wood', [150, 110, 75], 'WoodPlanks'], ['Concrete', [170, 170, 165], 'Concrete'], ['Carpet', [170, 150, 140], 'Carpet'], ['Marble', [236, 234, 228], 'Marble']];
const BUILDS = [['WALL', 'wall', 'wall', 'Drag to draw a wall'], ['DOOR', 'panes', 'door', 'Click a wall side', { style: 'door', w: 4 }], ['DOUBLE DOOR', 'panes', 'door', 'Click a wall side', { style: 'double', w: 6 }], ['ARCH', 'panes', 'door', 'An open doorway', { style: 'open', w: 4 }],
  ['WINDOW', 'windows', 'hwindow', 'Click a wall side'], ['STAIRS', 'repeat', 'stairs', 'Click a floor'], ['RAILING', 'chain', 'fence', 'Drag along a porch or deck'], ['ROOF', 'roof', null, 'Auto roof on the top floor']];
export class Play {
  constructor(app) {
    this.app = app; this.on = false; this.tab = 'DECORATE'; this.cat = 'ALL';
    const el = this.el = document.createElement('div'); el.id = 'play'; el.innerHTML = '<div class="pTop"></div><div class="playBar"><div class="pTabs"></div><div class="pCats"></div><div class="pItems"></div></div>';
    app.view.el.append(el);
    const b = this.btn = document.createElement('button'); b.id = 'bPlay'; b.title = 'PLAY mode: Bloxburg / Sims style building and decorating. PRO mode: the Studio-like editor.';
    b.onclick = () => this.toggle(); document.getElementById('menubar').insertBefore(b, document.getElementById('status'));
    if (localStorage.getItem('mapPlay') === '1') this.toggle(true); else this.drawBtn();
  }
  drawBtn() { this.btn.innerHTML = this.on ? '◆ PRO MODE' : '▶ PLAY MODE'; this.btn.classList.toggle('pri', !this.on); }
  toggle(on = !this.on) {
    this.on = on; localStorage.setItem('mapPlay', on ? '1' : '0'); document.body.classList.toggle('play', on); this.drawBtn();
    this.app.select([]); this.app.setTool(on ? 'phand' : 'select');
    if (on) { this.draw(); this.app.status('PLAY mode: pick something in the bar · drag furniture to move it · right drag = look, WASD = move'); }
  }
  T() { return this.app.tools; }
  use(tool, setup) { const a = this.app; a.setTool(tool); setup?.(a.tools); a.tools.render(); this.draw(); }
  pick(it) { this.use('pplace', T => { T.st.item = it; T.st.yaw = 0; }); this.app.status(`${it.name}: click to place · near a wall it backs onto it · R = turn · right-click = stop`); }
  draw() {
    if (!this.on) return;
    const a = this.app, H = a.house, el = this.el, mk = (html, fn, cls = '', title = '') => { const b = document.createElement('button'); b.innerHTML = html; b.onclick = fn; b.className = cls; b.title = title; return b; };
    const top = el.querySelector('.pTop'); top.replaceChildren(
      mk('◆ PRO', () => this.toggle(false), '', 'Back to the Studio-like editor'), mk('UNDO', () => a.undo()), mk('REDO', () => a.redo()),
      mk(H.walls === 'down' ? 'WALLS: DOWN' : 'WALLS: UP', () => { H.walls = H.walls === 'down' ? 'up' : 'down'; a.view.resyncAll(); this.draw(); }, H.walls === 'down' ? 'on' : '', 'Cutaway: see into the rooms'),
      mk('FLOOR −', () => this.floor(-1)), Object.assign(document.createElement('b'), { textContent: 'FLOOR ' + H.level }), mk('FLOOR +', () => this.floor(1)),
      mk(SND.on ? 'SOUND ON' : 'SOUND OFF', () => { SND.on = !SND.on; localStorage.setItem('mapSound', SND.on ? '1' : '0'); this.draw(); }));
    const tabs = el.querySelector('.pTabs'); tabs.replaceChildren(...['BUILD', 'DECORATE', 'PAINT'].map(t => mk(t, () => { this.tab = t; this.cat = 'ALL'; this.draw(); }, this.tab === t ? 'on' : '')));
    const cats = el.querySelector('.pCats'), items = el.querySelector('.pItems'); cats.replaceChildren(); items.replaceChildren();
    const card = (inner, label, fn, on, title) => { const c = mk(inner + `<span>${K.esc(label)}</span>`, fn, 'card' + (on ? ' on' : ''), title || label); items.append(c); return c; };
    const tool = a.tools.name;
    if (this.tab === 'BUILD') {
      for (const [t, [fl, wl]] of Object.entries(ROOM_TYPES)) card(`<i class="sw" style="background:linear-gradient(135deg,rgb(${wl.slice(0, 3)}) 50%,rgb(${fl.slice(0, 3)}) 50%)"></i>`, t, () => this.use('room', T => { T.s.room.type = t; }), tool === 'room' && a.tools.s.room.type === t, `${t} room: drag on the ground (or click two corners)`);
      for (const [l, ic, t, tip, set] of BUILDS) card(K.icon(ic), l, () => (t ? this.use(t, T => set && Object.assign(T.s[t], set)) : this.roof()), t && tool === t && (!set || a.tools.s[t].style === set.style), tip);
    } else if (this.tab === 'DECORATE') {
      const all = [...starters(), ...a.library.items.filter(i => !['room', 'building'].includes(i.tags.kind)).map(i => ({ ...i, group: 'MY LIBRARY' }))];
      const groups = ['ALL', ...new Set(all.map(i => i.group))];
      cats.append(...groups.map(g => mk(g, () => { this.cat = g; this.draw(); }, this.cat === g ? 'on' : '')));
      for (const it of all.filter(i => this.cat === 'ALL' || i.group === this.cat)) card(it.thumb ? `<img src="${it.thumb}" alt="">` : K.icon('model'), it.name, () => this.pick(it), tool === 'pplace' && a.tools.st.item?.id === it.id);
    } else {
      const L = a.tools.s.ppaint.look, tint = L.Color;
      cats.append(Object.assign(document.createElement('span'), { className: 'cap', textContent: 'TINT' }), ...PAINTS.slice(0, 11).map(([n, c]) => { const d = mk('', () => { L.Color = c.slice(); this.draw(); }, 'dot' + (String(tint) === String(c) ? ' on' : ''), n); d.style.background = `rgb(${c})`; return d; }));
      const paint = lk => this.use('ppaint', T => { T.s.ppaint.look = lk; });
      for (const [n, c, mat] of PAINTS) card(`<i class="sw" style="background:rgb(${c})"></i>`, n, () => paint({ Color: c.slice(), Material: mat || 'Plaster' }), tool === 'ppaint' && !L.MaterialVariant && String(L.Color) === String(c) && L.Material === (mat || 'Plaster'));
      for (const v of HTEX_NAMES) card(`<img src="${htexPNG(v, 'color')}" alt="" style="filter:none">`, v, () => paint({ Color: tint.slice(), Material: htexBase(v), MaterialVariant: v }), tool === 'ppaint' && L.MaterialVariant === v, `${v}: tinted by TINT`);
    }
  }
  floor(d) { const H = this.app.house; H.level = Math.max(1, Math.min(4, H.level + d)); H.floors = H.level > 1 ? 'below' : 'all'; this.app.view.resyncAll(); this.draw(); this.app.status(`FLOOR ${H.level}: rooms you draw go on this floor`); }
  roof() { const T = this.app.tools, h = HOUSE_TOOLS.house; h.roof.call(h, T, T.s.house); sound('ok'); }
  // the selection bubble (quick bar) in PLAY mode
  bubble(nodes) {
    const f = nodes.length === 1 && furnitureOf(nodes[0]); if (!f) return null;
    return [['turn', 'turn', 'TURN', () => this.turn(f), 'Turn 90° (R)'], ['copy', 'repeat', 'COPY', () => { const it = makeItem(this.app.doc.toJSON(f)); it.name = f.name; this.pick(it); }, 'Place copies'],
      ['sell', 'cut', 'SELL', () => { this.app.del(); sound('tick'); }, 'Remove it (Del)']];
  }
  turn(f) {
    const a = this.app, parts = a.doc.partsUnder([f]), c = a.view.bounds(parts).getCenter(V()), M = new THREE.Matrix4().makeTranslation(c.x, 0, c.z).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)).multiply(new THREE.Matrix4().makeTranslation(-c.x, 0, -c.z));
    a.doc.run('Turn ' + f.name, () => parts.forEach(p => a.doc.set(p, 'p:CFrame', matrixToCF(M.clone().multiply(cfToMatrix(p.props.CFrame)))))); pop(a.tools, f); sound('tick');
  }
}

export function playSelfTest() {
  const s = starters(); console.assert(s.length === FURN.length && s.every(i => i.parts > 0 && i.size[1] > 0), 'starters');
  const sofaIt = s.find(i => i.name === 'Sofa'); console.assert(Math.abs(sofaIt.size[0] - 8) < 0.01 && sofaIt.tags.room === 'LIVING', 'sofa ' + sofaIt.size);
  const lamp = s.find(i => i.name === 'Floor Lamp'), pole = lamp.json.k.find(k => k.n === 'Pole'); console.assert(pole.p.Size[0] === 4.4 && pole.p.CFrame.r[3] === 1, 'cylinders stand up');
  return 'play selfTest ok';
}
