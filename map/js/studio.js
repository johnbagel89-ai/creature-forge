// Studio-style terrain built from Parts (the Deepwoken / "part terrain" way), after Vortex's terrain tutorial:
// rock blocks with grass caps on top (flush, inset or overhang), turned off the grid, layered slabs, mixed rock shades,
// cliffs of big rotated blocks that get smaller as they rise, messy grass bits on edges, stacked water planes,
// tiny height nudges so overlapping tops never Z-fight. Pure: returns part JSON, no doc writes.
import * as THREE from 'three';
import * as M from './build.js';
import { heightAt, waterTop } from './terrain.js';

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

// the whole terrain as parts, from the height map. o: { cell, step, rot, tilt, cap, thick, inset, messy, layers, cliff, merge, palette, water, core }
export function studioTerrain(d, o, r) {
  const pal = PALETTES[o.palette] || PALETTES.MOSSY, C = o.cell, n = Math.floor(d.N * 4 / C), x0 = d.Ox, z0 = d.Oz;
  const q = h => d.Base + Math.max(o.step, Math.round((h - d.Base) / o.step) * o.step);
  const H = [], wet = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = x0 + (i + 0.5) * C, z = z0 + (j + 0.5) * C;
    H.push(q(heightAt(d, x, z)));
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
    // the lowest neighbour decides how deep the block goes (only what shows is built)
    let lo = R.h, la = 0, lb = 0; // lowest neighbour + which side it is on
    for (let b = -1; b <= R.d; b++) for (let a = -1; a <= R.w; a++) if ((a < 0 || b < 0 || a >= R.w || b >= R.d) && at(R.i + a, R.j + b) < lo) { lo = at(R.i + a, R.j + b); la = a < 0 ? -1 : a >= R.w ? 1 : 0; lb = b < 0 ? -1 : b >= R.d ? 1 : 0; }
    const drop = R.h - lo, bottom = lo - o.step, h = R.h - bottom, over = 1 + 0.06 + r() * 0.12;
    const sx = R.w * C * over, sz = R.d * C * over, cx = x0 + (R.i + R.w / 2) * C, cz = z0 + (R.j + R.d / 2) * C;
    const F = frame((r() - 0.5) * 2 * o.rot * DEG, (r() - 0.5) * o.tilt * DEG, (r() - 0.5) * o.tilt * DEG), k = Math.floor(r() * pal.rock.length);
    const c = V(cx, bottom + h / 2 + r() * 0.02, cz), s = [sx, h, sz];
    rock.push(part('Rock', s, c, F, shade(pal.rock[k], r), pal.rockMat[k % pal.rockMat.length]));
    const steep = drop > o.step * 2.5, wetHere = wet[R.j * n + R.i] != null;
    if (!wetHere && !(steep && r() < 0.5)) { const g = cap(c, s, F, o, r, pal); if (g) grass.push(g); if (!R.far && o.messy) grass.push(...messy(c, s, F, o, r, pal, Math.round(o.messy * (1 + r() * 3)))); }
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
  return { c: 'Model', n: 'StudioTerrain', a: { RoUltiStudio: 1 }, k: [{ c: 'Model', n: 'Rock', k: rock }, { c: 'Model', n: 'Grass', k: grass }, ...(water.length ? [{ c: 'Model', n: 'Water', k: water }] : [])] };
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
  return 'studio selfTest ok';
}
