// Studio-style terrain built from Parts (the Deepwoken / "part terrain" way), after Vortex's terrain tutorial:
// rock blocks with grass caps on top (flush, inset or overhang), turned off the grid, layered slabs, mixed rock shades,
// cliffs of big rotated blocks that get smaller as they rise, messy grass bits on edges, stacked water planes,
// tiny height nudges so overlapping tops never Z-fight. Pure: returns part JSON, no doc writes.
import * as THREE from 'three';
import * as M from './build.js';
import { rawHeight, waterTop, TMAT_NAMES, matRGB } from './terrain.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const DEG = Math.PI / 180;

// rock shades (light slate .. dark basalt .. brown), grass shades, cap material
export const PALETTES = {
  MOSSY: { rock: [[146, 145, 140], [122, 121, 116], [99, 96, 90], [120, 104, 86]], rockMat: ['Slate', 'Slate', 'Basalt', 'Rock'], grass: [[96, 122, 64], [110, 134, 72], [84, 106, 56]], grassMat: 'Grass', water: [[22, 52, 70], [44, 96, 118], [96, 160, 180]] },
  AUTUMN: { rock: [[170, 164, 152], [132, 124, 112], [104, 96, 86], [138, 112, 84]], rockMat: ['Slate', 'Limestone', 'Basalt', 'Rock'], grass: [[150, 140, 70], [126, 128, 62], [168, 124, 64]], grassMat: 'Grass', water: [[30, 50, 60], [58, 92, 104], [110, 150, 160]] },
  SNOWY: { rock: [[150, 156, 164], [116, 122, 132], [88, 92, 100], [170, 176, 184]], rockMat: ['Slate', 'Slate', 'Basalt', 'Rock'], grass: [[236, 240, 246], [220, 228, 238], [206, 216, 230]], grassMat: 'Snow', water: [[30, 60, 90], [70, 120, 160], [150, 200, 230]] },
  DESERT: { rock: [[196, 160, 118], [170, 132, 96], [140, 106, 78], [210, 186, 150]], rockMat: ['Sandstone', 'Sandstone', 'Rock', 'Limestone'], grass: [[214, 190, 140], [200, 176, 126], [150, 150, 84]], grassMat: 'Sand', water: [[24, 70, 80], [50, 120, 130], [110, 180, 180]] },
  DARK: { rock: [[92, 92, 96], [70, 70, 74], [52, 52, 56], [104, 96, 90]], rockMat: ['Basalt', 'Slate', 'Basalt', 'Rock'], grass: [[66, 86, 56], [58, 78, 50], [80, 96, 60]], grassMat: 'LeafyGrass', water: [[12, 24, 34], [26, 52, 66], [60, 100, 120]] },
};
export const CAPS = ['flush', 'inset', 'over', 'none'];

const pick = (a, r) => a[Math.floor(r() * a.length) % a.length];
const shade = (c, r, k = 0.08) => { const f = 1 + (r() - 0.5) * k * 2; return c.map(v => clamp(Math.round(v * f), 0, 255)); };
// a frame turned by yaw (around Y) then tilted by tx, tz (radians)
function frame(yaw, tx = 0, tz = 0) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tx, yaw, tz, 'YXZ'));
  return { X: V(1, 0, 0).applyQuaternion(q), Y: V(0, 1, 0).applyQuaternion(q), Z: V(0, 0, 1).applyQuaternion(q) };
}
export const part = (n, size, c, F, Color, Material, extra = {}) => ({ c: 'Part', n, p: { Shape: 'Block', Size: size.map(v => Math.round(v * 1e3) / 1e3), CFrame: M.cf(c, F.X, F.Y, F.Z), Color, Material, Anchored: true, ...extra } });

// a grass cap on top of a block (centre c, size s, frame F). style: flush = same top, inset = scaled in on all four sides, over = a little wider
export function cap(c, s, F, o, r, pal) {
  if (o.cap === 'none') return null;
  const t = o.thick * (0.85 + r() * 0.3), k = o.cap === 'inset' ? -2 * o.inset : o.cap === 'over' ? 0.4 : 0.06; // flush: a hair wider so the sides do not Z-fight
  const w = Math.max(0.4, s[0] + k), d = Math.max(0.4, s[2] + k);
  const at = c.clone().addScaledVector(F.Y, s[1] / 2 + t / 2 - t * 0.35 + r() * 0.03); // sunk a third in, plus a hair so tops never Z-fight
  return part('Grass', [w, t, d], at, F, shade(pick(pal.grass, r), r, 0.05), pal.grassMat);
}
// messy grass: small thin slabs scattered over a top's edges, not lined up
function messy(c, s, F, o, r, pal, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const side = Math.floor(r() * 4), u = (r() - 0.5), e = 0.5 - r() * 0.15, x = side < 2 ? (side ? e : -e) * s[0] : u * s[0], z = side < 2 ? u * s[2] : (side === 2 ? e : -e) * s[2];
    const w = 1.2 + r() * Math.min(5, s[0] * 0.3), d = 1 + r() * Math.min(4, s[2] * 0.3), t = o.thick * (0.5 + r() * 0.6);
    const G = frame(Math.atan2(F.X.z, F.X.x) * -1 + (r() - 0.5) * 1.2, (r() - 0.5) * 0.12, (r() - 0.5) * 0.12);
    const at = c.clone().addScaledVector(F.X, x).addScaledVector(F.Z, z).addScaledVector(F.Y, s[1] / 2 + t * 0.3 + r() * 0.05);
    out.push(part('Grass', [w, t, d], at, G, shade(pick(pal.grass, r), r, 0.1), pal.grassMat));
  }
  return out;
}

// ROCKS brush: a cluster of big turned blocks, stacked smaller as they rise (a rock mass "bigger than you"), grass on the top ones
// o: { size, count, levels, taper, rot, tilt, cap, thick, inset, palette, messy }
export function rockCluster(p, o, r) {
  const pal = PALETTES[o.palette] || PALETTES.MOSSY, out = [];
  for (let i = 0; i < o.count; i++) {
    const a = r() * Math.PI * 2, d = i ? o.size * (0.3 + r() * 0.5) : 0, base = p.clone().add(V(Math.cos(a) * d, 0, Math.sin(a) * d));
    let w = o.size * (0.6 + r() * 0.6), dp = o.size * (0.5 + r() * 0.6), y = base.y - o.size * 0.15;
    const levels = Math.max(1, Math.round(o.levels * (0.6 + r() * 0.6)));
    for (let L = 0; L < levels; L++) {
      const h = Math.min(o.size * (0.35 + r() * 0.45), (o.maxH ?? Infinity) - y + base.y); if (h < 0.5) break; // maxH: never above the top it leans on
      const F = frame(r() * Math.PI * 2 * (o.rot / 90) + a, (r() - 0.5) * o.tilt * DEG * 2, (r() - 0.5) * o.tilt * DEG * 2);
      const c = base.clone().add(V((r() - 0.5) * w * 0.25, y + h / 2, (r() - 0.5) * dp * 0.25)), k = Math.floor(r() * pal.rock.length);
      const s = [w, h, dp]; out.push(part('Rock', s, c, F, shade(pal.rock[k], r), pal.rockMat[k % pal.rockMat.length]));
      if (L === levels - 1) { const g = cap(c, s, F, o, r, pal); if (g) out.push(g, ...messy(c, s, F, o, r, pal, Math.round(o.messy * 3 * r()))); }
      y += h * 0.8; w *= o.taper * (0.85 + r() * 0.3); dp *= o.taper * (0.85 + r() * 0.3);
      if (w < 1 || dp < 1) break;
    }
  }
  return out;
}

// stacked water planes (dark bottom, see-through top): the part way to do water
export function waterLayers(c, w, d, o, pal) {
  const [deep, mid, top] = pal.water, y = c.y, F = frame(0), L = [];
  L.push(part('WaterBottom', [w, 1, d], V(c.x, y - o.depth, c.z), F, deep, 'Plastic', { CanCollide: false }));
  if (o.depth > 2) L.push(part('WaterMid', [w, 0.4, d], V(c.x, y - o.depth * 0.45, c.z), F, mid, 'Plastic', { Transparency: 0.55, CanCollide: false }));
  L.push(part('WaterTop', [w, 0.3, d], V(c.x, y - 0.15, c.z), F, top, 'Glass', { Transparency: 0.45, Reflectance: 0.15, CanCollide: false }));
  return L;
}

// soft ground gets a cap in its own colour; hard ground (rock, ice, brick...) is the block itself
const SOFT = ['Grass', 'LeafyGrass', 'Ground', 'Mud', 'Sand', 'Snow', 'Salt'];
const seeded = a => () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// the whole terrain as parts, from the height map. o: { cell, step, rot, tilt, cap, thick, inset, messy, layers, cliff, merge, palette, water, core, paint }
// each block draws its own random numbers (seed + its cell), so a sculpt only reshuffles the blocks it touches. paint: tops follow d.M
export function studioTerrain(d, o, r0) {
  const base = Math.floor(r0() * 4294967296), rr = (i, j) => seeded((base ^ Math.imul(i + 1, 73856093) ^ Math.imul(j + 1, 19349663)) >>> 0);
  const pal = PALETTES[o.palette] || PALETTES.MOSSY, C = o.cell, n = Math.floor(d.N * 4 / C), x0 = d.Ox, z0 = d.Oz;
  const q = h => d.Base + Math.max(o.step, Math.round((h - d.Base) / o.step) * o.step);
  const H = [], wet = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = x0 + (i + 0.5) * C, z = z0 + (j + 0.5) * C;
    H.push(q(rawHeight(d, x, z)));
    const ci = Math.min(d.N - 1, Math.floor((x - d.Ox) / 4)), cj = Math.min(d.N - 1, Math.floor((z - d.Oz) / 4)), wt = waterTop(d, cj * d.N + ci);
    wet.push(Number.isFinite(wt) && wt > H.at(-1) ? wt : null);
  }
  const at = (i, j) => H[clamp(j, 0, n - 1) * n + clamp(i, 0, n - 1)];
  // merge flat neighbours into bigger blocks (bigger = less man-made); background cells (outside `core`) merge more
  const used = new Uint8Array(n * n), rects = [], mid = (n - 1) / 2;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    if (used[j * n + i]) continue;
    const far = Math.hypot(i - mid, j - mid) / (n / 2) > o.core, max = far ? o.merge * 2 : o.merge, h = at(i, j);
    let w = 1, dd = 1;
    while (w < max && i + w < n && !used[j * n + i + w] && at(i + w, j) === h) w++;
    grow: while (dd < max && j + dd < n) { for (let k = 0; k < w; k++) if (used[(j + dd) * n + i + k] || at(i + k, j + dd) !== h) break grow; dd++; }
    for (let b = 0; b < dd; b++) for (let a = 0; a < w; a++) used[(j + b) * n + i + a] = 1;
    rects.push({ i, j, w, d: dd, h, far });
  }
  const rock = [], grass = [], water = [];
  for (const R of rects) {
    const r = rr(R.i, R.j);
    // the lowest neighbour decides how deep the block goes (only what shows is built)
    let lo = R.h, la = 0, lb = 0; // lowest neighbour + which side it is on
    for (let b = -1; b <= R.d; b++) for (let a = -1; a <= R.w; a++) if ((a < 0 || b < 0 || a >= R.w || b >= R.d) && at(R.i + a, R.j + b) < lo) { lo = at(R.i + a, R.j + b); la = a < 0 ? -1 : a >= R.w ? 1 : 0; lb = b < 0 ? -1 : b >= R.d ? 1 : 0; }
    const drop = R.h - lo, bottom = lo - o.step, h = R.h - bottom, over = 1 + 0.06 + r() * 0.12;
    const sx = R.w * C * over, sz = R.d * C * over, cx = x0 + (R.i + R.w / 2) * C, cz = z0 + (R.j + R.d / 2) * C;
    const F = frame((r() - 0.5) * 2 * o.rot * DEG, (r() - 0.5) * o.tilt * DEG, (r() - 0.5) * o.tilt * DEG), k = Math.floor(r() * pal.rock.length);
    const c = V(cx, bottom + h / 2 + r() * 0.02, cz), s = [sx, h, sz];
    let tp = pal, hard = null; // painted ground: soft = a cap of that material, hard = the block is that material
    if (o.paint && d.M) { const m = d.M[clamp(Math.floor((cz - d.Oz) / 4), 0, d.N - 1) * d.N + clamp(Math.floor((cx - d.Ox) / 4), 0, d.N - 1)], nm = TMAT_NAMES[m]; if (SOFT.includes(nm)) tp = { ...pal, grass: [matRGB(d, m)], grassMat: nm }; else hard = [nm, matRGB(d, m)]; }
    rock.push(part('Rock', s, c, F, shade(hard ? hard[1] : pal.rock[k], r), hard ? hard[0] : pal.rockMat[k % pal.rockMat.length]));
    const steep = drop > o.step * 2.5, wetHere = wet[R.j * n + R.i] != null;
    if (!hard && !wetHere && !(steep && r() < 0.5)) { const g = cap(c, s, F, o, r, tp); if (g) grass.push(g); if (!R.far && o.messy) grass.push(...messy(c, s, F, o, r, tp, Math.round(o.messy * (1 + r() * 3)))); }
    if (R.far) continue;
    // layers: a slab of another shade a little lower and wider, so the side reads in bands
    for (let L = 1; L <= o.layers && drop > o.step * L * 0.8; L++) {
      const k2 = (k + L) % pal.rock.length, t = o.step * (0.6 + r() * 0.5), G = frame((r() - 0.5) * 2 * o.rot * DEG + 0.04 * L);
      rock.push(part('Layer', [sx * (1 + 0.08 * L) + r() * 2, t, sz * (1 + 0.08 * L) + r() * 2], V(cx + (r() - 0.5) * 2, R.h - o.step * L - t * 0.2 + r() * 0.03, cz + (r() - 0.5) * 2), G, shade(pal.rock[k2], r), pal.rockMat[k2 % pal.rockMat.length]));
    }
    // cliffs: big turned chunks on tall sides, smaller as they rise
    if (steep && o.cliff) rock.push(...rockCluster(V(cx + (la ? la * sx * 0.5 : (r() - 0.5) * sx * 0.6), lo, cz + (lb ? lb * sz * 0.5 : (r() - 0.5) * sz * 0.6)), { maxH: drop - 0.5, size: Math.min(drop * 0.6, C * 1.2), count: Math.round(o.cliff * (1 + r())), levels: Math.max(1, Math.round(drop / (C * 0.5))), taper: 0.75, rot: 90, tilt: o.tilt * 1.5, cap: 'none', palette: o.palette, messy: 0 }, r));
  }
  // water: one set of stacked planes per wet stretch of rows (merged in X)
  if (o.water) for (let j = 0; j < n; j++) for (let i = 0; i < n;) {
    const wt = wet[j * n + i]; if (wt == null) { i++; continue; }
    let w = 1; while (i + w < n && wet[j * n + i + w] != null && Math.abs(wet[j * n + i + w] - wt) < 0.5) w++;
    water.push(...waterLayers(V(x0 + (i + w / 2) * C, wt, z0 + (j + 0.5) * C), w * C + 0.02, C + 0.02, { depth: Math.max(1.5, o.step * 1.2) }, pal)); i += w;
  }
  return { c: 'Model', n: 'BloxyTerrain', k: [{ c: 'Model', n: 'Rock', k: rock }, { c: 'Model', n: 'Grass', k: grass }, ...(water.length ? [{ c: 'Model', n: 'Water', k: water }] : [])] };
}

// ---- UltiBuild's CAP, CLIFF and GRASS (Terrain.luau, Moss.luau), ported
export const LOOKS = { // rock shades + top shades + top material (stone = no top)
  grass: { rock: [[118, 122, 128], [104, 108, 115], [132, 135, 140]], top: [[96, 128, 74], [108, 140, 80], [86, 116, 68], [118, 146, 86]], topMat: 'Grass' },
  snow: { rock: [[132, 138, 148], [118, 124, 134], [146, 151, 160]], top: [[236, 240, 245], [226, 232, 240], [244, 246, 250]], topMat: 'Snow' },
  sand: { rock: [[176, 150, 112], [160, 136, 100], [190, 164, 124]], top: [[214, 192, 148], [204, 182, 138], [222, 202, 160]], topMat: 'Sand' },
  stone: { rock: [[92, 96, 104], [80, 84, 92], [104, 108, 116]], top: null, topMat: null },
};
// CAP: a plate on the face of a part that points most upward (works on turned and tilted parts), overhanging each side (negative = inset).
// F = build.js frameOf(node): { p, X, Y, Z, s }. Returns part JSON + which local axis is the top (1 = Y).
export function capPlate(F, thick, over, look, r) {
  if (!look.top) return null;
  const ax = [F.X, F.Y, F.Z]; let best = -2, a = 1, sg = 1;
  for (let i = 0; i < 3; i++) for (const g of [1, -1]) if (ax[i].y * g > best) { best = ax[i].y * g; a = i; sg = g; }
  const size = F.s.map((v, i) => (i === a ? thick : Math.max(0.2, v + 2 * over))), at = F.p.clone().addScaledVector(ax[a], sg * (F.s[a] / 2 + thick / 2));
  return { part: part('Cap', size, at, { X: F.X, Y: F.Y, Z: F.Z }, shade(pick(look.top, r), r, 0.04), look.topMat), axis: a };
}
// CLIFF over the rectangle a..b (floor points): stacked rock slabs, each smaller (inset) and turned (jitter degrees), + a cap. o: { height, layers, inset, jitter, cap, look }
export function cliffStack(a, b, o, r) {
  const look = LOOKS[o.look] || LOOKS.grass, x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), z0 = Math.min(a.z, b.z), z1 = Math.max(a.z, b.z), sx = x1 - x0, sz = z1 - z0, out = [];
  if (sx < 0.5 || sz < 0.5) return out;
  const w8 = Array.from({ length: o.layers }, () => 0.8 + r() * 0.4), tot = w8.reduce((p, q) => p + q, 0), y0 = Math.min(a.y, b.y); let y = y0, top = null;
  w8.forEach((wt, i) => {
    const h = o.height * wt / tot, sh = i * o.inset, w = Math.max(0.5, sx - 2 * sh - r() * o.inset), d = Math.max(0.5, sz - 2 * sh - r() * o.inset);
    const F = frame((r() * 2 - 1) * o.jitter * DEG), c = V((x0 + x1) / 2 + (r() * 2 - 1) * o.inset * 0.5, y + h / 2, (z0 + z1) / 2 + (r() * 2 - 1) * o.inset * 0.5);
    top = part('Cliff', [w, h, d], c, F, shade(pick(look.rock, r), r, 0.04), 'Slate'); out.push(top); y += h;
    top.F = { p: c, ...F, s: [w, h, d] };
  });
  if (o.cap && top) { const cp = capPlate(top.F, 0.4, 0.3, look, r); if (cp) out.push(cp.part); }
  for (const q of out) delete q.F;
  return out;
}
// GRASS: moss cushions (flat discs hugging the surface) + tufts of thin tilted blades along a stroke of surface points, denser in the middle.
// pts / norms: the stroke (1 point = a round patch). o: { kind: 'moss' | 'grass' | 'both', width, density, blade, moss: [rgb], grass: [rgb] }.
// cast(origin, dir) -> { p, n } or null: drops a spot onto the real surface. Parts: no collide, no query, no shadow.
export const MOSS_MAX = 1500;
export function mossStroke(pts, norms, o, r, cast) {
  const lens = pts.slice(1).map((q, i) => q.distanceTo(pts[i])), total = lens.reduce((a, b) => a + b, 0), half = o.width / 2, out = [];
  const doMoss = o.kind !== 'grass', doGrass = o.kind !== 'moss', dMax = Math.max(0.6, Math.min(2.4, o.width * 0.35));
  const area = total * o.width + Math.PI * half * half, avg = Math.PI * (0.72 * dMax / 2) ** 2 * 0.8;
  const nMoss = doMoss ? area * 1.6 * o.density / avg : 0, nTuft = doGrass ? area * (doMoss ? 1 : 2) * o.density : 0, fit = Math.min(1, MOSS_MAX / Math.max(1, nMoss + nTuft * 5));
  const basis = n => { const t1 = n.clone().cross(Math.abs(n.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0)).normalize(); return [t1, n.clone().cross(t1).normalize()]; };
  const along = d => { for (let i = 0; i < lens.length; i++) { if (d <= lens[i] || i === lens.length - 1) { const k = lens[i] > 1e-6 ? clamp(d / lens[i], 0, 1) : 0, n = norms[i].clone().lerp(norms[i + 1], k).normalize(), dir = pts[i + 1].clone().sub(pts[i]); dir.addScaledVector(n, -dir.dot(n)); return [pts[i].clone().lerp(pts[i + 1], k), n, dir.lengthSq() > 1e-6 ? n.clone().cross(dir.normalize()).normalize() : null]; } d -= lens[i]; } return [pts[0].clone(), norms[0].clone(), null]; };
  const spot = () => {
    let [c, n, side] = along(r() * total); const q = r() + r() - 1; let off;
    if (side && r() < total / (total + half)) off = side.multiplyScalar(q * half);
    else { const [t1, t2] = basis(n), a = r() * 6.283; off = t1.multiplyScalar(Math.cos(a)).addScaledVector(t2, Math.sin(a)).multiplyScalar(Math.abs(q) * half); if (total > 1e-3) { const e = r() < 0.5 ? pts.length - 1 : 0; c = pts[e].clone(); n = norms[e].clone(); } }
    const h = cast(c.add(off).addScaledVector(n, 1.5), n.clone().multiplyScalar(-3)); return h && { ...h, edge: 1 - Math.abs(q) * 0.6 };
  };
  const tint = (c, k) => shade(c, r, k), noHit = { CanCollide: false, CanQuery: false, CanTouch: false, CastShadow: false };
  for (let i = Math.round(nMoss * fit); i > 0; i--) {
    const h = spot(); if (!h) continue;
    const d = Math.max(0.3, dMax * (0.45 + r() * 0.55) * h.edge), t = (0.05 + r() * 0.11) * Math.min(1, d), [t1] = basis(h.n), sp = r() * 6.283;
    const Y = t1.clone().multiplyScalar(Math.cos(sp)).addScaledVector(h.n.clone().cross(t1), Math.sin(sp));
    out.push({ c: 'Part', n: 'Moss', p: { ...part('Moss', [t, d, d], h.p.clone().addScaledVector(h.n, t / 2 - 0.04), { X: h.n, Y, Z: h.n.clone().cross(Y) }, tint(o.moss, 0.1), 'Grass').p, Shape: 'Cylinder', ...noHit } });
  }
  for (let i = Math.round(nTuft * fit); i > 0; i--) {
    const h = spot(); if (!h) continue;
    const [t1, t2] = basis(h.n), spin = r() * 6.283;
    for (let b = 3 + Math.floor(r() * 3); b > 0; b--) {
      const ht = o.blade * (0.55 + r() * 0.7) * (0.5 + h.edge * 0.5), a = spin + b * 2.1 + (r() - 0.5) * 0.8, outv = t1.clone().multiplyScalar(Math.cos(a)).addScaledVector(t2, Math.sin(a)), lean = (8 + r() * 22) * DEG;
      const up = h.n.clone().multiplyScalar(Math.cos(lean)).addScaledVector(outv, Math.sin(lean)).normalize(), base = h.p.clone().addScaledVector(outv, r() * 0.12); let right = up.clone().cross(outv); right = right.lengthSq() > 1e-6 ? right.normalize() : t1;
      out.push({ c: 'Part', n: 'Blade', p: { ...part('Blade', [0.06 + r() * 0.06, ht, 0.04], base.addScaledVector(up, ht / 2 - 0.03), { X: right, Y: up, Z: right.clone().cross(up) }, tint(o.grass, 0.12), 'Grass').p, ...noHit } });
    }
  }
  return out;
}

// FIX Z-FIGHT: parts whose top faces sit at the same height and overlap get nudged apart by a hair (the "remove Z-fighting" plugin)
export function zNudge(list) { // list: [{ id, top, box: [minx, minz, maxx, maxz] }] -> Map id -> dy
  const out = new Map(), byTop = [...list].sort((a, b) => a.top - b.top);
  for (let a = 0; a < byTop.length; a++) {
    let k = 0;
    for (let b = 0; b < a; b++) {
      const A = byTop[a], B = byTop[b];
      if (Math.abs(A.top + (out.get(A.id) || 0) - B.top - (out.get(B.id) || 0)) > 0.008) continue;
      if (A.box[0] < B.box[2] && B.box[0] < A.box[2] && A.box[1] < B.box[3] && B.box[1] < A.box[3]) k++;
    }
    if (k) out.set(byTop[a].id, 0.012 * k + 0.005 * (a % 3));
  }
  return out;
}

export function studioSelfTest() {
  let s = 1; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647), ok = (c, m) => { if (!c) throw new Error('studio selfTest: ' + m); };
  const rc = rockCluster(V(0, 0, 0), { size: 12, count: 3, levels: 3, taper: 0.7, rot: 90, tilt: 8, cap: 'flush', thick: 1, inset: 1, palette: 'MOSSY', messy: 1 }, r);
  ok(rc.length >= 4 && rc.some(p => p.n === 'Grass'), 'rock cluster has blocks and a cap');
  const g = cap(V(0, 0, 0), [10, 4, 10], frame(0), { cap: 'inset', thick: 1, inset: 1 }, () => 0.5, PALETTES.MOSSY);
  ok(Math.abs(g.p.Size[0] - 8) < 1e-6 && g.p.CFrame.p[1] > 2, 'inset cap is 2 studs smaller and on top');
  const z = zNudge([{ id: 1, top: 5, box: [0, 0, 4, 4] }, { id: 2, top: 5, box: [2, 2, 6, 6] }, { id: 3, top: 5, box: [10, 10, 12, 12] }]);
  ok(z.has(2) && !z.has(3) && !z.has(1), 'only the overlapping same-height top moves');
  const d = { N: 16, Ox: -32, Oz: -32, Base: 0, Step: 2, H: Array.from({ length: 17 * 17 }, (_, k) => (k % 17 > 8 ? 12 : 4)), W: [], Sea: 2, M: new Array(256).fill(0) };
  const t = studioTerrain(d, { cell: 8, step: 4, rot: 6, tilt: 2, cap: 'flush', thick: 1, inset: 1, messy: 0.5, layers: 1, cliff: 1, merge: 3, palette: 'MOSSY', water: true, core: 2 }, r);
  ok(t.k[0].k.length > 4 && t.k[1].k.length > 2, 'studio terrain has rock and grass');
  const o = { cell: 8, step: 4, rot: 6, tilt: 2, cap: 'flush', thick: 1, inset: 1, messy: 0, layers: 0, cliff: 0, merge: 1, palette: 'MOSSY', water: false, core: 2, paint: true }, far = m => m.k[0].k.find(p => p.p.CFrame.p[0] > 20 && p.p.CFrame.p[2] > 20).p;
  const A = far(studioTerrain(d, o, () => 0.3)); d.H[0] += 9; d.M[255] = 6; const B2 = studioTerrain(d, o, () => 0.3), B = far(B2);
  ok(JSON.stringify(A.CFrame) === JSON.stringify(B.CFrame), 'a sculpt in one corner leaves far blocks alone');
  ok(B2.k[0].k.some(p => p.p.Material === 'Rock' && p.p.CFrame.p[0] > 24 && p.p.CFrame.p[2] > 24), 'rock paint makes a rock block');
  const cp = capPlate({ p: V(0, 0, 0), X: V(0, 0, -1), Y: V(1, 0, 0), Z: V(0, 1, 0), s: [4, 6, 2] }, 0.5, 0.25, LOOKS.grass, r); // a part on its side: its Z points up
  ok(cp.axis === 2 && Math.abs(cp.part.p.CFrame.p[1] - 1.25) < 1e-6 && cp.part.p.Size[0] === 4.5, 'cap finds the upward face');
  const cl = cliffStack(V(0, 0, 0), V(10, 0, 8), { height: 12, layers: 3, inset: 1, jitter: 6, cap: true, look: 'grass' }, r);
  ok(cl.length === 4 && cl[3].n === 'Cap' && cl[0].p.Size[0] > cl[2].p.Size[0] - 1.01, 'cliff = 3 slabs, smaller up, + cap');
  const flat = (p0, d) => ({ p: V(p0.x, 0, p0.z), n: V(0, 1, 0) }), ms = mossStroke([V(0, 0, 0), V(10, 0, 0)], [V(0, 1, 0), V(0, 1, 0)], { kind: 'both', width: 3, density: 1, blade: 0.8, moss: [70, 96, 50], grass: [106, 140, 66] }, r, flat);
  ok(ms.length > 20 && ms.every(q => Math.abs(q.p.CFrame.p[2]) <= 2.3 && q.p.CFrame.p[1] > -0.3 && q.p.CFrame.p[1] < 1.3 && q.p.CanQuery === false), 'grass strip on the floor, inside the width');
  ok(mossStroke([V(0, 0, 0)], [V(0, 1, 0)], { kind: 'moss', width: 2, density: 1, blade: 1, moss: [1, 2, 3], grass: [1, 2, 3] }, r, () => null).length === 0, 'nothing under = nothing made');
  return 'studio selfTest ok';
}
