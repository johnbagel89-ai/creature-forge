// DECOR makers: trees, bushes, plants, rocks, logs, mushrooms built from Parts. BLOCKY by default (UltiBuild tree designer style:
// boxes along the bones, flat leaf slabs / cube clusters); ADVANCED > SMOOTH swaps in Cylinders and Balls.
// A recipe = { kind, crown / type, numbers, colours c1 c2 c3, style, vary, seed }. makeDecor(recipe, at, yaw, r) -> Model JSON.
// grow(): plant logic for SCATTER > GROW ECOSYSTEM (forests spread by seeding, undergrowth, shore reeds, lily pads, scree rocks, meadow flowers).
import * as THREE from 'three';
import * as M from './build.js';
import { geometry, cfToMatrix } from './view.js';
import { scatterSpots, waterTop, cellH, heightAt } from './terrain.js';
import { wetness, rng } from './terragen.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const R2 = v => Math.round(v * 100) / 100;
const UP = V(0, 1, 0);

// ---- starters (names are used by terrain presets' ecosystems)
const T = (o) => ({ kind: 'tree', h: 14, tw: 1.4, segs: 3, bend: 0.15, lean: 0.05, br: 3, bl: 0.35, ba: 35, crown: 'slabs', ls: 6, ld: 2, roots: 0, c1: [105, 74, 50], c2: [75, 151, 75], c3: [240, 160, 190], m1: 'Wood', m2: 'Grass', style: 'blocky', vary: 0.3, seed: 1, ...o });
export const STARTERS = {
  OAK: T({ h: 13, tw: 1.6, br: 4, bl: 0.38, ba: 30, crown: 'slabs', ls: 6.5, ld: 2, roots: 1 }),
  'BLOCK OAK': T({ h: 12, tw: 2, segs: 2, bend: 0.05, br: 2, bl: 0.3, ba: 25, crown: 'cubes', ls: 5, ld: 3, c2: [80, 170, 70] }),
  BIRCH: T({ h: 17, tw: 1, segs: 4, bend: 0.12, br: 4, bl: 0.25, ba: 45, crown: 'cubes', ls: 3.6, ld: 2, c1: [226, 222, 210], c2: [140, 180, 70] }),
  PINE: T({ h: 18, tw: 1.3, segs: 3, bend: 0.04, br: 0, crown: 'cone', ls: 5, ld: 3, c2: [44, 92, 70] }),
  'BLOCK PINE': T({ h: 16, tw: 1.6, segs: 2, bend: 0, br: 0, crown: 'cone', ls: 5.5, ld: 2, c2: [50, 120, 70], vary: 0.15 }),
  'SNOWY PINE': T({ h: 17, tw: 1.3, segs: 3, bend: 0.04, br: 0, crown: 'cone', ls: 5, ld: 3, c2: [44, 92, 70], c3: [230, 236, 242], snow: 1 }),
  PALM: T({ h: 16, tw: 1.1, segs: 5, bend: 0.25, lean: 0.25, br: 0, crown: 'palm', ls: 6, ld: 3, c1: [140, 110, 74], c2: [70, 150, 60] }),
  WILLOW: T({ h: 13, tw: 2, segs: 3, bend: 0.2, br: 5, bl: 0.4, ba: 25, crown: 'droop', ls: 5.5, ld: 2, c2: [100, 140, 70] }),
  'DEAD TREE': T({ h: 12, tw: 1.2, segs: 3, bend: 0.3, br: 5, bl: 0.35, ba: 40, crown: 'none', c1: [90, 80, 72] }),
  CHERRY: T({ h: 11, tw: 1.3, segs: 3, bend: 0.25, lean: 0.1, br: 4, bl: 0.4, ba: 25, crown: 'cubes', ls: 4.5, ld: 3, c1: [80, 56, 48], c2: [240, 170, 200] }),
  'JUNGLE TREE': T({ h: 22, tw: 1.8, segs: 4, bend: 0.12, br: 4, bl: 0.3, ba: 15, crown: 'slabs', ls: 8, ld: 2, roots: 1, c2: [50, 130, 60] }),
  BUSH: { kind: 'bush', w: 4, h: 3, n: 4, flowers: 0, c2: [70, 130, 60], c3: [230, 80, 90], m2: 'Grass', style: 'blocky', vary: 0.4, seed: 2 },
  'BERRY BUSH': { kind: 'bush', w: 4, h: 3.2, n: 4, flowers: 8, c2: [60, 110, 55], c3: [200, 40, 60], m2: 'Grass', style: 'blocky', vary: 0.4, seed: 3 },
  'DEAD BUSH': { kind: 'plant', type: 'twigs', h: 3, n: 6, c1: [130, 104, 74], c2: [150, 120, 80], style: 'blocky', vary: 0.4, seed: 4 },
  FERN: { kind: 'plant', type: 'fern', h: 2.5, n: 7, c2: [70, 140, 70], style: 'blocky', vary: 0.4, seed: 5 },
  'GRASS TUFT': { kind: 'plant', type: 'tuft', h: 2, n: 7, c2: [96, 150, 70], style: 'blocky', vary: 0.4, seed: 6 },
  REEDS: { kind: 'plant', type: 'reeds', h: 5, n: 6, c2: [110, 140, 70], c3: [110, 76, 50], style: 'blocky', vary: 0.4, seed: 7 },
  FLOWERS: { kind: 'plant', type: 'flowers', h: 1.6, n: 4, c2: [70, 130, 60], c3: [230, 80, 90], style: 'blocky', vary: 0.5, seed: 8, mix: 1 },
  'LILY PADS': { kind: 'plant', type: 'lily', h: 0.2, n: 3, c2: [70, 140, 60], c3: [240, 200, 220], style: 'blocky', vary: 0.4, seed: 9 },
  CACTUS: { kind: 'plant', type: 'cactus', h: 8, n: 2, c2: [74, 124, 57], style: 'blocky', vary: 0.4, seed: 10 },
  BOULDER: { kind: 'rock', type: 'boulder', w: 5, h: 3.5, n: 3, moss: 0, c1: [118, 120, 122], c2: [80, 120, 60], m1: 'Rock', style: 'blocky', vary: 0.4, seed: 11 },
  SPIRE: { kind: 'rock', type: 'spire', w: 4, h: 14, n: 4, moss: 0, c1: [110, 110, 112], c2: [80, 120, 60], m1: 'Slate', style: 'blocky', vary: 0.4, seed: 12 },
  'SLAB ROCKS': { kind: 'rock', type: 'slabs', w: 7, h: 4, n: 4, moss: 1, c1: [126, 124, 120], c2: [86, 130, 60], m1: 'Slate', style: 'blocky', vary: 0.4, seed: 13 },
  PEBBLES: { kind: 'rock', type: 'pebbles', w: 4, h: 1, n: 6, moss: 0, c1: [130, 130, 128], c2: [80, 120, 60], m1: 'Rock', style: 'blocky', vary: 0.5, seed: 14 },
  CRYSTALS: { kind: 'rock', type: 'crystal', w: 3, h: 6, n: 5, moss: 0, c1: [120, 200, 255], c2: [80, 120, 60], m1: 'Neon', style: 'blocky', vary: 0.4, seed: 15 },
  ARCH: { kind: 'rock', type: 'arch', w: 16, h: 14, n: 3, moss: 1, c1: [150, 120, 96], c2: [86, 130, 60], m1: 'Sandstone', style: 'blocky', vary: 0.2, seed: 16 },
  'CLIFF CHUNK': { kind: 'rock', type: 'cliff', w: 10, h: 18, n: 4, moss: 1, c1: [100, 102, 106], c2: [80, 120, 60], m1: 'Slate', style: 'blocky', vary: 0.3, seed: 17 },
  LOG: { kind: 'log', type: 'log', w: 1.8, h: 10, moss: 1, c1: [105, 74, 50], c2: [80, 120, 60], c3: [190, 150, 104], style: 'blocky', vary: 0.3, seed: 18 },
  STUMP: { kind: 'log', type: 'stump', w: 2.6, h: 2.2, moss: 0, c1: [105, 74, 50], c2: [80, 120, 60], c3: [190, 150, 104], style: 'blocky', vary: 0.3, seed: 19 },
  MUSHROOMS: { kind: 'mushroom', w: 1.4, h: 1.6, n: 4, c1: [230, 220, 200], c2: [200, 50, 40], c3: [250, 250, 250], style: 'blocky', vary: 0.4, seed: 20 },
  'GIANT MUSHROOM': { kind: 'mushroom', w: 9, h: 11, n: 1, c1: [230, 220, 200], c2: [150, 70, 200], c3: [250, 250, 250], style: 'blocky', vary: 0.2, seed: 21, glow: 1 },
};
export const KINDS = { tree: 'TREE', bush: 'BUSH', plant: 'PLANT', rock: 'ROCK', log: 'LOG', mushroom: 'MUSHROOM' };
// option rows per kind for the DECOR tool: [key, label, values, names?]
export const ROWS = {
  tree: [['crown', 'CROWN', ['slabs', 'cubes', 'ball', 'cone', 'palm', 'droop', 'none'], ['SLABS', 'CUBES', 'BALL', 'CONE', 'PALM', 'DROOP', 'NONE']], ['h', 'HEIGHT', [8, 12, 16, 22]], ['tw', 'TRUNK', [0.8, 1.2, 1.8, 2.6]], ['segs', 'SEGMENTS', [2, 3, 4, 6]],
    ['bend', 'BEND', [0, 0.15, 0.3, 0.5]], ['lean', 'LEAN', [0, 0.1, 0.25, 0.4]], ['br', 'BRANCHES', [0, 2, 4, 6]], ['bl', 'BRANCH LENGTH', [0.2, 0.3, 0.4, 0.55]], ['ba', 'BRANCH ANGLE', [10, 25, 40, 60]],
    ['ls', 'LEAF SIZE', [3, 5, 7, 9]], ['ld', 'LEAF AMOUNT', [1, 2, 3, 4]], ['roots', 'ROOTS', [0, 1], ['OFF', 'ON']]],
  bush: [['w', 'WIDTH', [2, 3, 4, 6]], ['h', 'HEIGHT', [1.5, 2.5, 3.5, 5]], ['n', 'CLUMPS', [2, 3, 4, 6]], ['flowers', 'FLOWERS / BERRIES', [0, 4, 8, 14]]],
  plant: [['type', 'TYPE', ['tuft', 'fern', 'reeds', 'flowers', 'lily', 'cactus', 'twigs'], ['TUFT', 'FERN', 'REEDS', 'FLOWERS', 'LILY PAD', 'CACTUS', 'TWIGS']], ['h', 'HEIGHT', [1, 2, 4, 6]], ['n', 'AMOUNT', [2, 4, 6, 9]]],
  rock: [['type', 'TYPE', ['boulder', 'spire', 'slabs', 'pebbles', 'crystal', 'arch', 'cliff'], ['BOULDER', 'SPIRE', 'SLABS', 'PEBBLES', 'CRYSTAL', 'ARCH', 'CLIFF']], ['w', 'WIDTH', [2, 4, 7, 12]], ['h', 'HEIGHT', [2, 4, 8, 16]], ['n', 'PIECES', [1, 3, 5, 8]], ['moss', 'MOSS', [0, 1], ['OFF', 'ON']]],
  log: [['type', 'TYPE', ['log', 'stump', 'fallen'], ['LOG', 'STUMP', 'FALLEN TREE']], ['w', 'THICK', [1, 1.8, 2.6, 4]], ['h', 'LENGTH', [2, 6, 10, 16]], ['moss', 'MOSS', [0, 1], ['OFF', 'ON']]],
  mushroom: [['w', 'CAP', [1, 2, 4, 9]], ['h', 'HEIGHT', [1, 2, 5, 11]], ['n', 'AMOUNT', [1, 3, 5, 8]], ['glow', 'GLOW', [0, 1], ['OFF', 'ON']]],
};
export const COLOR_KEYS = { tree: [['c1', 'BARK'], ['c2', 'LEAVES'], ['c3', 'BLOSSOM / SNOW']], bush: [['c2', 'LEAVES'], ['c3', 'FLOWERS']], plant: [['c2', 'GREEN'], ['c3', 'FLOWER / TIP'], ['c1', 'STEM']],
  rock: [['c1', 'STONE'], ['c2', 'MOSS']], log: [['c1', 'BARK'], ['c3', 'RINGS'], ['c2', 'MOSS']], mushroom: [['c2', 'CAP'], ['c1', 'STEM'], ['c3', 'SPOTS']] };

// ---- part builder in a local frame (origin at the base, Y up), turned by yaw and moved to the spot on output
function builder(o, r, at, yaw, leaves) {
  const parts = [], smooth = o.style === 'smooth', k = 1 + (r() - 0.5) * (o.vary || 0) * 0.6, cy = Math.cos(yaw), sy = Math.sin(yaw);
  const jit = c => c.map(v => clamp(Math.round(v * (1 + (r() - 0.5) * (o.vary || 0) * 0.3)), 0, 255));
  const W = v => V(at.x + v.x * cy + v.z * sy, at.y + v.y, at.z - v.x * sy + v.z * cy), Wd = v => V(v.x * cy + v.z * sy, v.y, -v.x * sy + v.z * cy);
  const put = (Shape, size, c, X, Y, Z, col, mat, n = 'Part', extra) => { parts.push({ c: 'Part', n, p: { Shape, Size: size.map(s => R2(Math.max(0.05, s * k))), CFrame: M.cf(W(c.clone().multiplyScalar(k)), Wd(X), Wd(Y), Wd(Z)), Color: col.map(Math.round), Material: mat, Anchored: true, ...extra } }); };
  const basis = (Y, spin = 0) => { // Y given; X across (flat when Y is level), turned by spin about Y
    Y = Y.clone().normalize(); let X = Y.clone().cross(UP); if (X.lengthSq() < 1e-4) X = V(1, 0, 0); X.normalize();
    if (spin) X.applyAxisAngle(Y, spin); return [X, Y, X.clone().cross(Y)];
  };
  const leaf = () => jit(leaves ? leaves[Math.floor(r() * leaves.length)] : o.c2);
  return {
    parts, r, smooth, leaf, jit,
    // a bar from A to B (a trunk / branch / stem): Block along Y (blocky) or Cylinder along X (smooth)
    bar(A, B, w, col, mat, t = w, n = 'Part', spin = r() * 6.28) {
      const d = B.clone().sub(A), L = d.length(); if (L < 0.05) return;
      const [X, Y, Z] = basis(d, spin), c = A.clone().add(B).multiplyScalar(0.5);
      if (smooth && t === w) put('Cylinder', [L + w * 0.2, w, w], c, Y, X, Y.clone().cross(X), col, mat, n);
      else put('Block', [w, L + w * 0.3, t], c, X, Y, Z, col, mat, n);
    },
    // a box at c, w x h x d, turned by spin about Y and tipped by tilt (smooth: a Ball as wide as the smallest side... or the mean)
    box(c, w, h, d, col, mat, n = 'Part', spin = r() * 6.28, tilt = 0, extra) {
      if (smooth && !o.keepBox) { const s = (w + h + d) / 3; return put('Ball', [s, s, s], c, V(1, 0, 0), V(0, 1, 0), V(0, 0, 1), col, mat, n, extra); }
      const X = V(Math.cos(spin), 0, -Math.sin(spin)), Z = V(Math.sin(spin), 0, Math.cos(spin)), Y = UP.clone();
      if (tilt) { const q = new THREE.Quaternion().setFromAxisAngle(X, tilt); Y.applyQuaternion(q); Z.applyQuaternion(q); }
      put('Block', [w, h, d], c, X, Y, Z, col, mat, n, extra);
    },
    disc(c, w, h, col, mat, n = 'Part') { // a flat round (Cylinder up) when smooth, else a slab
      if (smooth) put('Cylinder', [h, w, w], c, UP, V(-1, 0, 0), V(0, 0, 1), col, mat, n); else this.box(c, w, h, w, col, mat, n);
    },
  };
}
const ang3 = (r, a) => V((r() - 0.5) * a, (r() - 0.5) * a * 0.4, (r() - 0.5) * a);

function tree(o, B) {
  const { r } = B, segs = Math.max(1, Math.round(o.segs)), sl = o.h / segs, pts = [V()];
  let p = V(), dir = V((r() - 0.5) * 2 * o.lean, 1, (r() - 0.5) * 2 * o.lean).normalize();
  for (let s = 0; s < segs; s++) {
    const q = p.clone().addScaledVector(dir, sl), w = o.tw * (1 - 0.45 * s / segs);
    B.bar(p, q, w, o.c1, o.m1, w, 'Trunk'); p = q; pts.push(p.clone());
    dir.add(ang3(r, o.bend * 1.6)); dir.y = Math.max(dir.y, 0.45); dir.normalize();
  }
  const ends = [[p.clone(), 1]];
  if (o.roots) for (let i = 0; i < 4; i++) { const a = i * 1.571 + r() * 0.6, out = V(Math.cos(a), 0, Math.sin(a)); B.bar(out.clone().multiplyScalar(o.tw * 0.35).setY(o.tw * 0.9), out.clone().multiplyScalar(o.tw * 1.5).setY(-0.2), o.tw * 0.45, o.c1, o.m1, o.tw * 0.45, 'Root'); }
  if (o.crown !== 'cone' && o.crown !== 'palm') for (let b = 0; b < o.br; b++) {
    const t = 0.45 + 0.45 * (b + r() * 0.8) / Math.max(1, o.br), f = t * segs, s = Math.min(segs - 1, Math.floor(f)), A = pts[s].clone().lerp(pts[s + 1], f - s);
    const a = b * 2.4 + r() * 0.8, el = (o.ba + (r() - 0.5) * 14) * Math.PI / 180, L = o.bl * o.h * (1.1 - 0.5 * t);
    const d1 = V(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)), mid = A.clone().addScaledVector(d1, L * 0.55);
    const d2 = d1.clone().add(V(0, 0.35, 0)).add(ang3(r, o.bend)).normalize(), end = mid.clone().addScaledVector(d2, L * 0.45), w = o.tw * 0.5 * (1 - 0.3 * t);
    B.bar(A, mid, w, o.c1, o.m1, w, 'Branch'); B.bar(mid, end, w * 0.7, o.c1, o.m1, w * 0.7, 'Branch'); ends.push([end, 0.8]);
  }
  const ls = o.ls, ld = Math.max(1, Math.round(o.ld)), sn = () => (o.snow && r() < 0.5 ? B.jit(o.c3) : B.leaf());
  if (o.crown === 'slabs') for (const [e, f] of ends) { let y = e.y - ls * 0.15 * f; for (let l = 0; l < ld + 1; l++) { const w = ls * f * (1 - l * 0.22), t = ls * 0.32 * f; B.box(V(e.x + (r() - 0.5) * 0.8, y + t / 2, e.z + (r() - 0.5) * 0.8), w, t, w, B.leaf(), o.m2, 'Leaves'); y += t * 0.85; } }
  else if (o.crown === 'cubes' || o.crown === 'ball') for (const [e, f] of ends) for (let l = 0; l < ld + 2; l++) {
    const s = ls * f * (o.crown === 'ball' ? 0.85 : 0.5 + r() * 0.35), off = l ? V((r() - 0.5) * ls * 0.8, (r() - 0.3) * ls * 0.5, (r() - 0.5) * ls * 0.8).multiplyScalar(f) : V(0, ls * 0.2, 0);
    if (o.crown === 'ball' && !B.smooth) B.box(e.clone().add(off), s, s * 0.85, s, B.leaf(), o.m2, 'Leaves', r() * 6.28, (r() - 0.5) * 0.3); else B.box(e.clone().add(off), s, s, s, B.leaf(), o.m2, 'Leaves', r() * 6.28, (r() - 0.5) * 0.25);
  }
  else if (o.crown === 'cone') { const n = ld * 2 + 2, y0 = o.h * 0.28, top = p.y + ls * 0.3; for (let l = 0; l < n; l++) { const t = l / (n - 1), w = ls * 1.7 * (1 - t * 0.85), th = ls * 0.36, at = pts[0].clone().lerp(p, (y0 + (top - y0) * t) / Math.max(1e-3, p.y)); B.box(at.setY(y0 + (top - y0) * t), w, th, w, sn(), o.m2, 'Leaves', l % 2 ? Math.PI / 4 : r() * 0.3); } }
  else if (o.crown === 'palm') { const n = 4 + ld * 2; B.box(p.clone().add(V(0, 0.4, 0)), o.tw * 1.4, o.tw, o.tw * 1.4, B.leaf(), o.m2, 'Leaves'); for (let i = 0; i < n; i++) { const a = i / n * 6.283 + r() * 0.3, out = V(Math.cos(a), 0, Math.sin(a)), A = p.clone().add(V(0, 0.4, 0)), m1 = A.clone().addScaledVector(out, ls * 0.55).add(V(0, ls * 0.12, 0)), e = m1.clone().addScaledVector(out, ls * 0.6).add(V(0, -ls * 0.35, 0)), col = B.leaf(); B.bar(A, m1, ls * 0.32, col, o.m2, 0.25, 'Frond', 0); B.bar(m1, e, ls * 0.26, col, o.m2, 0.25, 'Frond', 0); } }
  else if (o.crown === 'droop') for (const [e, f] of ends) { const s = ls * f; B.box(e.clone().add(V(0, s * 0.15, 0)), s * 1.1, s * 0.5, s * 1.1, B.leaf(), o.m2, 'Leaves'); for (let i = 0; i < 3 + ld * 2; i++) { const a = r() * 6.28, q = e.clone().add(V(Math.cos(a) * s * 0.5, -s * 0.35, Math.sin(a) * s * 0.5)); B.bar(q.clone().add(V(0, s * 0.35, 0)), q.clone().add(V(0, -s * (0.5 + r() * 0.6), 0)), 0.45, B.leaf(), o.m2, 0.45, 'Vine'); } }
  if (o.crown !== 'none' && o.c3 && o.crown !== 'cone' && (o.blossom || 0) > 0) for (let i = 0; i < o.blossom; i++) { const [e] = ends[Math.floor(r() * ends.length)]; B.box(e.clone().add(V((r() - 0.5) * ls, (r() - 0.2) * ls * 0.6, (r() - 0.5) * ls)), 0.8, 0.8, 0.8, B.jit(o.c3), 'SmoothPlastic', 'Blossom'); }
}
function bush(o, B) {
  const { r } = B, n = Math.max(1, Math.round(o.n)), tops = [];
  for (let i = 0; i < n; i++) { const a = r() * 6.28, q = i ? o.w * 0.35 * (0.5 + r() * 0.5) : 0, s = o.w * (i ? 0.55 + r() * 0.3 : 0.75), h = o.h * (i ? 0.6 + r() * 0.3 : 0.85), c = V(Math.cos(a) * q, h / 2, Math.sin(a) * q); B.box(c, s, h, s, B.leaf(), o.m2 || 'Grass', 'Leaves'); tops.push([c, s, h]); }
  for (let i = 0; i < (o.flowers || 0); i++) { const [c, s, h] = tops[Math.floor(r() * tops.length)], a = r() * 6.28; B.box(c.clone().add(V(Math.cos(a) * s * 0.45, h * (r() * 0.5), Math.sin(a) * s * 0.45)), 0.6, 0.6, 0.6, B.jit(o.c3), 'SmoothPlastic', 'Berry'); }
}
function plant(o, B) {
  const { r } = B, n = Math.max(1, Math.round(o.n)), h = o.h, stem = o.c1 || [80, 120, 60];
  if (o.type === 'tuft') for (let i = 0; i < n; i++) { const a = r() * 6.28, out = V(Math.cos(a), 0, Math.sin(a)), A = out.clone().multiplyScalar(0.3), E = out.clone().multiplyScalar(0.4 + h * 0.35 * r()).setY(h * (0.6 + r() * 0.5)); B.bar(A, E, 0.28, B.leaf(), 'Grass', 0.12, 'Blade', 0); }
  else if (o.type === 'fern') for (let i = 0; i < n; i++) { const a = i / n * 6.28 + r() * 0.4, out = V(Math.cos(a), 0, Math.sin(a)), m = out.clone().multiplyScalar(h * 0.5).setY(h * 0.7), e = out.clone().multiplyScalar(h * 1.1).setY(h * 0.35), col = B.leaf(); B.bar(V(0, 0.1, 0), m, h * 0.3, col, 'Grass', 0.15, 'Frond', 0); B.bar(m, e, h * 0.24, col, 'Grass', 0.15, 'Frond', 0); }
  else if (o.type === 'reeds') for (let i = 0; i < n; i++) { const q = V((r() - 0.5) * 2, 0, (r() - 0.5) * 2), t = h * (0.7 + r() * 0.5), lean = V((r() - 0.5) * 0.6, 0, (r() - 0.5) * 0.6), E = q.clone().add(lean).setY(t); B.bar(q, E, 0.25, B.leaf(), 'Grass', 0.25, 'Reed'); if (r() < 0.6) B.bar(E.clone().addScaledVector(lean.clone().setY(t).normalize(), -1.2), E, 0.55, B.jit(o.c3), 'Fabric', 0.55, 'Tip'); }
  else if (o.type === 'flowers') { const PAL = [[230, 80, 90], [240, 200, 60], [245, 245, 245], [160, 100, 210], [250, 150, 190], [90, 150, 240]]; for (let i = 0; i < n; i++) { const q = V((r() - 0.5) * 2.4, 0, (r() - 0.5) * 2.4), t = h * (0.7 + r() * 0.5), col = o.mix ? B.jit(PAL[Math.floor(r() * PAL.length)]) : B.jit(o.c3); B.bar(q, q.clone().setY(t), 0.18, B.leaf(), 'Grass', 0.18, 'Stem'); B.box(q.clone().setY(t + 0.25), 0.7, 0.45, 0.7, col, 'SmoothPlastic', 'Petals'); B.box(q.clone().setY(t + 0.4), 0.3, 0.25, 0.3, [250, 220, 80], 'SmoothPlastic', 'Middle'); if (r() < 0.5) B.box(q.clone().add(V(0.35, t * 0.3, 0)), 0.6, 0.12, 0.3, B.leaf(), 'Grass', 'Leaf'); } }
  else if (o.type === 'lily') for (let i = 0; i < n; i++) { const q = V((r() - 0.5) * 5, 0.1, (r() - 0.5) * 5), s = 1.6 + r() * 1.6; B.disc(q, s, 0.15, B.leaf(), 'Grass', 'Pad'); if (r() < 0.35) B.box(q.clone().add(V(0, 0.35, 0)), 0.7, 0.5, 0.7, B.jit(o.c3), 'SmoothPlastic', 'Flower'); }
  else if (o.type === 'cactus') { const g = o.c2, t = h * (0.8 + r() * 0.3); B.bar(V(), V(0, t, 0), 1.6, B.jit(g), 'Grass', 1.6, 'Cactus', 0); for (let i = 0; i < Math.round(o.n); i++) { const sd = i % 2 ? 1 : -1, y = t * (0.35 + r() * 0.25), L = 1.4 + r(); B.bar(V(0, y, 0), V(sd * L, y, 0), 1, B.jit(g), 'Grass', 1, 'Arm', 0); B.bar(V(sd * L, y - 0.4, 0), V(sd * L, y + t * 0.3, 0), 1, B.jit(g), 'Grass', 1, 'Arm', 0); } }
  else if (o.type === 'twigs') for (let i = 0; i < n; i++) { const a = r() * 6.28, d1 = V(Math.cos(a) * 0.6, 1, Math.sin(a) * 0.6).normalize(), m = d1.clone().multiplyScalar(h * 0.6), e = m.clone().add(V(Math.cos(a + 0.8) * h * 0.3, h * 0.3, Math.sin(a + 0.8) * h * 0.3)); B.bar(V(), m, 0.22, B.jit(o.c1 || stem), 'Wood', 0.22, 'Twig'); B.bar(m, e, 0.16, B.jit(o.c1 || stem), 'Wood', 0.16, 'Twig'); }
}
function rock(o, B) {
  const { r } = B, n = Math.max(1, Math.round(o.n)), stone = () => B.jit(o.c1), mat = o.m1 || 'Rock', mossOn = (c, w, h, d) => { if (o.moss) B.box(c.clone().add(V(0, h / 2 + 0.2, 0)), w * 0.9, 0.4, d * 0.9, B.jit(o.c2), 'Grass', 'Moss', 0); };
  if (o.type === 'boulder') for (let i = 0; i < n; i++) { const s = i ? 0.45 + r() * 0.35 : 1, a = r() * 6.28, q = i ? o.w * 0.5 : 0, w = o.w * s, h = o.h * s, d = o.w * s * (0.7 + r() * 0.3), c = V(Math.cos(a) * q, h * 0.38, Math.sin(a) * q); B.box(c, w, h, d, stone(), mat, 'Rock', r() * 6.28, (r() - 0.5) * 0.35); if (!i) mossOn(c, w, h, d); }
  else if (o.type === 'spire') { let y = 0, x = 0, z = 0; const lx = (r() - 0.5) * 0.25, lz = (r() - 0.5) * 0.25; for (let i = 0; i < n; i++) { const t = i / n, w = o.w * (1 - t * 0.6), h = o.h / n * 1.1; B.box(V(x, y + h / 2, z), w, h, w * (0.8 + r() * 0.3), stone(), mat, 'Rock', r() * 6.28, (r() - 0.5) * 0.12); y += h * 0.9; x += lx * h; z += lz * h; } }
  else if (o.type === 'slabs') { let y = 0; for (let i = 0; i < n; i++) { const w = o.w * (1 - i * 0.18), h = o.h / n, c = V((r() - 0.5) * o.w * 0.3, y + h / 2, (r() - 0.5) * o.w * 0.3); B.box(c, w, h, w * (0.6 + r() * 0.3), stone(), mat, 'Slab', r() * 6.28, (r() - 0.5) * 0.15); y += h * 0.92; if (i === n - 1) mossOn(c, w, h, w * 0.6); } }
  else if (o.type === 'pebbles') for (let i = 0; i < n * 2; i++) { const a = r() * 6.28, q = r() * o.w, s = 0.4 + r() * o.h; B.box(V(Math.cos(a) * q, s * 0.3, Math.sin(a) * q), s * 1.3, s, s, stone(), mat, 'Pebble', r() * 6.28, (r() - 0.5) * 0.5); }
  else if (o.type === 'crystal') for (let i = 0; i < n; i++) { const a = i / n * 6.28 + r(), t = i ? (0.4 + r() * 0.5) * 0.7 : 0, h = o.h * (i ? 0.45 + r() * 0.4 : 1), out = V(Math.cos(a) * t, 1, Math.sin(a) * t).normalize(), A = out.clone().multiplyScalar(-0.5); B.bar(A, A.clone().addScaledVector(out, h), o.w * (i ? 0.3 : 0.45), stone(), mat, o.w * (i ? 0.3 : 0.45), 'Crystal'); }
  else if (o.type === 'arch') { const gap = o.w * 0.5, pw = o.w * 0.25; for (const sd of [-1, 1]) { let y = 0; for (let i = 0; i < n; i++) { const h = o.h / n; B.box(V(sd * (gap / 2 + pw / 2) + (r() - 0.5) * 0.6, y + h / 2, (r() - 0.5) * 0.6), pw * (1 - i * 0.08), h * 1.05, pw * 1.1, stone(), mat, 'Pillar', (r() - 0.5) * 0.3); y += h; } } const c = V(0, o.h + o.w * 0.08, 0); B.box(c, o.w, o.w * 0.18, pw * 1.2, stone(), mat, 'Top', 0); mossOn(c, o.w, o.w * 0.18, pw * 1.2); }
  else if (o.type === 'cliff') { const c = V(0, o.h / 2, 0); B.box(c, o.w, o.h, o.w * 0.6, stone(), mat, 'Cliff', r() * 0.3); for (let i = 0; i < n; i++) { const y = o.h * (0.2 + 0.7 * r()), sd = r() < 0.5 ? -1 : 1, w = o.w * (0.4 + r() * 0.4); B.box(V((r() - 0.5) * o.w * 0.5, y, sd * o.w * 0.32), w, o.h * 0.12, o.w * 0.35, stone(), mat, 'Ledge', (r() - 0.5) * 0.3); } mossOn(c, o.w, o.h, o.w * 0.6); }
}
function log(o, B) {
  const { r } = B, w = o.w, bark = () => B.jit(o.c1);
  if (o.type === 'stump') { B.bar(V(), V(0, o.h, 0), w, bark(), 'Wood', w, 'Stump', 0); B.box(V(0, o.h + 0.06, 0), w * 0.82, 0.14, w * 0.82, B.jit(o.c3), 'Wood', 'Rings', 0); for (let i = 0; i < 4; i++) { const a = i * 1.571 + r() * 0.5, out = V(Math.cos(a), 0, Math.sin(a)); B.bar(out.clone().multiplyScalar(w * 0.3).setY(w * 0.6), out.clone().multiplyScalar(w * 1.1).setY(-0.1), w * 0.35, bark(), 'Wood', w * 0.35, 'Root'); } if (o.moss) B.box(V(w * 0.2, o.h * 0.5, w * 0.45), w * 0.5, o.h * 0.6, 0.3, B.jit(o.c2), 'Grass', 'Moss', 0); return; }
  const A = V(-o.h / 2, w / 2, 0), E = V(o.h / 2, w / 2 + (r() - 0.5) * 0.4, 0);
  B.bar(A, E, w, bark(), 'Wood', w, 'Log', 0);
  for (const [p, s] of [[A, -1], [E, 1]]) B.box(p.clone().add(V(s * 0.08, 0, 0)), 0.16, w * 0.82, w * 0.82, B.jit(o.c3), 'Wood', 'Rings', 0);
  if (o.moss) B.box(V((r() - 0.5) * o.h * 0.3, w + 0.15, 0), o.h * 0.5, 0.3, w * 0.7, B.jit(o.c2), 'Grass', 'Moss', 0);
  if (o.type === 'fallen') for (let i = 0; i < 3; i++) { const x = (r() - 0.3) * o.h * 0.6, s = i % 2 ? 1 : -1, P = V(x, w / 2, s * w * 0.3); B.bar(P, P.clone().add(V(o.h * 0.15, w * 0.6, s * o.h * 0.2)), w * 0.35, bark(), 'Wood', w * 0.35, 'Branch'); }
}
function mushroom(o, B) {
  const { r } = B, n = Math.max(1, Math.round(o.n)), extra = o.glow ? { Material: 'Neon' } : undefined;
  for (let i = 0; i < n; i++) {
    const q = i ? V((r() - 0.5) * o.w * 2.2, 0, (r() - 0.5) * o.w * 2.2) : V(), s = i ? 0.5 + r() * 0.4 : 1, h = o.h * s, w = o.w * s;
    B.bar(q, q.clone().add(V((r() - 0.5) * 0.3 * h, h, (r() - 0.5) * 0.3 * h)), w * 0.32, B.jit(o.c1), 'SmoothPlastic', w * 0.32, 'Stem');
    const top = q.clone().setY(h + w * 0.1); B.disc(top, w, w * 0.3, B.jit(o.c2), o.glow ? 'Neon' : 'SmoothPlastic', 'Cap'); B.box(top.clone().add(V(0, w * 0.2, 0)), w * 0.6, w * 0.2, w * 0.6, B.jit(o.c2), o.glow ? 'Neon' : 'SmoothPlastic', 'Cap', r() * 6.28, 0, extra);
    for (let k = 0; k < Math.round(w * 1.5); k++) { const a = r() * 6.28; B.box(top.clone().add(V(Math.cos(a) * w * 0.33, w * 0.16, Math.sin(a) * w * 0.33)), w * 0.12, w * 0.06, w * 0.12, o.c3, 'SmoothPlastic', 'Spot', a); }
  }
}
const MAKERS = { tree, bush, plant, rock, log, mushroom };

// a Model at `at` (a Vector3 on the ground); r = random source (same seed = same shape)
export function makeDecor(o, at, yaw = 0, r = rng(o.seed || 1), leaves, name) {
  const B = builder(o, r, at, yaw, leaves); MAKERS[o.kind](o, B);
  return { c: 'Model', n: (name || o.kind).toLowerCase().replace(/(^|[^a-z0-9])([a-z0-9])/g, (_, x, c) => c.toUpperCase()).replace(/[^A-Za-z0-9]/g, '') || 'Decor', a: { RoUltiDecor: name || o.kind }, k: B.parts };
}

// ---- saved makers (this browser): { name: recipe }
const LIB = 'roultiDecor';
export const library = () => { try { return JSON.parse(localStorage.getItem(LIB)) || {}; } catch { return {}; } };
export function saveRecipe(name, o) { const L = library(); L[name] = structuredClone(o); localStorage.setItem(LIB, JSON.stringify(L)); }
export function dropRecipe(name) { const L = library(); delete L[name]; localStorage.setItem(LIB, JSON.stringify(L)); }
export const recipe = name => STARTERS[name] || library()[name];
export const decorNames = () => [...Object.keys(STARTERS), ...Object.keys(library())];

// ---- plant logic: an ecosystem from a list [[name, role, amount]]; returns [{ name, p }]
export function grow(d, eco, { r = Math.random, max = 900, gens = 4 } = {}) {
  const wet = wetness(d), out = [], trees = [], base = { slope: 32, minH: -1e4, maxH: 1e4, on: 'ANY', wetMap: wet };
  const SHARE = { tree: 0.36, under: 0.18, shade: 0.12, shore: 0.12, water: 0.05, scree: 0.07, open: 0.14 }, used = {}; // each role gets its share of max, so trees cannot starve the shore
  const add = (name, list) => { const role = eco.find(e => e[0] === name)?.[1], cap = Math.ceil(max * (SHARE[role] || 0.1)); for (const p of list) { if (out.length >= max || (used[role] || 0) >= cap) return; used[role] = (used[role] || 0) + 1; out.push({ name, p }); } };
  const byRole = role => eco.filter(e => e[1] === role);
  // forests: a few pioneer trees, then each generation drops seeds nearby; wet ground takes more of them (clumps + clearings)
  for (const [name, , amt] of byRole('tree')) {
    let gen = scatterSpots(d, null, 0.05 * amt, { ...base, space: 9, taken: trees, clump: 0.3, clumpSeed: 3 + trees.length }, r, Math.ceil(max * 0.06));
    const mine = [...gen]; trees.push(...gen);
    for (let g = 0; g < gens && mine.length < max * SHARE.tree; g++) {
      const next = [];
      for (const p of gen) { const kids = scatterSpots(d, { p, r: 18 }, 4 * amt, { ...base, space: 7, taken: trees }, r, 3); for (const q of kids) { const c = Math.floor((q.z - d.Oz) / 4) * d.N + Math.floor((q.x - d.Ox) / 4); if (r() < 0.35 + 0.65 * (wet[c] || 0)) { next.push(q); trees.push(q); } } }
      mine.push(...next); gen = next; if (!next.length) break;
    }
    add(name, mine);
  }
  const nearTrees = (rad, per, amt) => { const L = []; for (const t of trees) for (const q of scatterSpots(d, { p: t, r: rad }, amt * 8, { ...base, space: 3, taken: L }, r, per)) if (q.distanceTo(t) > 2.5) L.push(q); return L; };
  for (const [name, , amt] of byRole('under')) add(name, nearTrees(9, 2, amt));
  for (const [name, , amt] of byRole('shade')) add(name, nearTrees(7, 2, amt).filter(q => wet[Math.floor((q.z - d.Oz) / 4) * d.N + Math.floor((q.x - d.Ox) / 4)] > 0.25 || r() < 0.3));
  for (const [name, , amt] of byRole('shore')) add(name, scatterSpots(d, null, amt * 4, { ...base, slope: 26, wet: 'SHORE', space: 4, clump: 0.2 }, r, Math.ceil(max * 0.15)));
  for (const [name, , amt] of byRole('scree')) add(name, scatterSpots(d, null, amt * 0.6, { ...base, slope: 70, minSlope: 26, space: 5 }, r, Math.ceil(max * 0.1)));
  for (const [name, , amt] of byRole('open')) { const far = scatterSpots(d, null, amt * 0.8, { ...base, slope: 25, space: 3, clump: 0.45, clumpSeed: 9 }, r, Math.ceil(max * 0.2)); add(name, far.filter(q => !trees.some(t => (t.x - q.x) ** 2 + (t.z - q.z) ** 2 < 64))); }
  for (const [name, , amt] of byRole('water')) { // shallow still water near the shore
    const L = []; for (let t = 0; t < amt * 400 && L.length < max * 0.08; t++) {
      const i = Math.floor(r() * d.N), j = Math.floor(r() * d.N), c = j * d.N + i, top = waterTop(d, c), h = cellH(d, i, j);
      if (top > h + 0.4 && top - h < 5 && d.W[c] != null && L.every(q => (q.x - (d.Ox + i * 4 + 2)) ** 2 + (q.z - (d.Oz + j * 4 + 2)) ** 2 > 36)) L.push(V(d.Ox + i * 4 + 2, top, d.Oz + j * 4 + 2));
    }
    add(name, L);
  }
  return out;
}

// ---- the DECOR tool's turntable preview (its own little renderer)
export class DecorPreview {
  constructor() {
    this.cv = Object.assign(document.createElement('canvas'), { className: 'decorView', title: 'Drag to turn' });
    this.r = new THREE.WebGLRenderer({ canvas: this.cv, antialias: true, alpha: true });
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(35, 1.6, 0.1, 500);
    this.scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x4a4030, 1.6)); const sun = new THREE.DirectionalLight(0xffffff, 1.8); sun.position.set(5, 9, 4); this.scene.add(sun);
    this.root = new THREE.Group(); this.scene.add(this.root); this.yaw = 0.6; this.spin = true;
    this.cv.onpointerdown = e => { this.spin = false; const x0 = e.clientX, y0 = this.yaw; this.cv.setPointerCapture(e.pointerId); this.cv.onpointermove = m => { this.yaw = y0 + (m.clientX - x0) * 0.01; }; };
    this.cv.onpointerup = () => { this.cv.onpointermove = null; };
    this.cv.ondblclick = () => { this.spin = true; };
  }
  show(model) {
    for (const m of [...this.root.children]) { m.material.dispose(); this.root.remove(m); }
    const box = new THREE.Box3();
    for (const p of model.k) {
      const P = p.p, mat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(P.Color[0] / 255, P.Color[1] / 255, P.Color[2] / 255, THREE.SRGBColorSpace), roughness: 0.85, flatShading: P.Shape === 'Block' });
      if (P.Material === 'Neon') mat.emissive = mat.color.clone().multiplyScalar(0.8); if (P.Material === 'Glass') { mat.transparent = true; mat.opacity = 0.6; }
      const m = new THREE.Mesh(geometry(P.Shape, P.Size, 8), mat); m.matrixAutoUpdate = false; cfToMatrix(P.CFrame, m.matrix); this.root.add(m); m.updateMatrixWorld(); box.expandByObject(m);
    }
    const c = box.getCenter(V()), s = Math.max(4, box.getSize(V()).length()); this.focus = c; this.dist = s * 1.25;
  }
  frame() {
    if (!this.cv.isConnected) return false;
    const w = this.cv.clientWidth, h = this.cv.clientHeight; if (w && (this.cv.width !== w * devicePixelRatio || this.cv.height !== h * devicePixelRatio)) { this.r.setPixelRatio(devicePixelRatio); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
    if (this.spin) this.yaw += 0.008;
    const f = this.focus || V(); this.cam.position.set(f.x + Math.sin(this.yaw) * this.dist, f.y + this.dist * 0.35, f.z + Math.cos(this.yaw) * this.dist); this.cam.lookAt(f);
    this.r.render(this.scene, this.cam); return true;
  }
}

export function decorSelfTest() {
  const ok = (c, m) => { if (!c) throw new Error('decor selfTest: ' + m); };
  for (const [name, o] of Object.entries(STARTERS)) for (const style of ['blocky', 'smooth']) {
    const m = makeDecor({ ...o, style }, V(10, 5, -3), 0.7, rng(4), null, name);
    ok(m.k.length > 0 && m.k.length < 120 && m.k.every(p => p.p.Size.every(v => v > 0 && Number.isFinite(v)) && p.p.CFrame.p.every(Number.isFinite) && p.p.CFrame.r.every(Number.isFinite)), `${name} ${style}`);
    if (style === 'blocky') ok(m.k.every(p => p.p.Shape === 'Block'), `${name} blocky = blocks only`);
  }
  const a = makeDecor(STARTERS.OAK, V(), 0, rng(9)), b = makeDecor(STARTERS.OAK, V(), 0, rng(9)); ok(JSON.stringify(a) === JSON.stringify(b), 'same seed, same tree');
  const t = makeDecor(STARTERS.PINE, V(0, 0, 0), 0, rng(2)), ys = t.k.map(p => p.p.CFrame.p[1]); ok(Math.min(...ys) > -1 && Math.max(...ys) > 12, 'pine stands on its spot');
  return 'decor selfTest ok';
}
