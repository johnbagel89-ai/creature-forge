// P2 terrain. One height grid in 4-stud cells (Roblox's voxel size), kept as a Terrain node in the doc (undo + autosave + .roulti).
// Drawn as one smooth mesh or blocky columns. Tools: TERRAIN (new / generate biome / sea / style / heightmap / auto paint),
// SCULPT (raise, lower, smooth, flatten, noise, terrace, ramp, paint, water, dry), LAND (hill, mountain, valley, crater, plateau, island),
// PATH (path / road / river carved along clicked points), SCATTER (trees, pines, bushes, rocks, flowers, cacti by slope / height / ground).
// Export: SMOOTH = ModuleScript RoUltiTerrain that writes real Roblox terrain (WriteVoxels, resolution 4, 64 x 64 column chunks);
// BLOCKY = Parts, equal columns merged along X. Facts: fwjelaa "Terrain - Engine Reference Card".
import * as THREE from 'three';
import * as M from './build.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);
const R2 = v => Math.round(v * 100) / 100;

// Roblox terrain materials; colours are close to Roblox's default terrain colours (rule of thumb, check in Studio).
export const TMATS = [['Grass', [106, 127, 63]], ['LeafyGrass', [115, 132, 74]], ['Ground', [102, 92, 59]], ['Mud', [58, 46, 36]], ['Sand', [143, 126, 95]],
  ['Sandstone', [137, 90, 71]], ['Rock', [102, 108, 111]], ['Slate', [63, 127, 107]], ['Basalt', [30, 30, 37]], ['Limestone', [206, 173, 148]],
  ['Snow', [195, 199, 218]], ['Glacier', [101, 176, 234]], ['Ice', [129, 194, 224]], ['Salt', [198, 189, 181]], ['Asphalt', [115, 123, 107]],
  ['Cobblestone', [132, 123, 90]], ['Pavement', [148, 148, 140]], ['Brick', [138, 86, 62]], ['Concrete', [127, 102, 63]], ['CrackedLava', [232, 156, 74]], ['WoodPlanks', [139, 109, 79]]];
export const TMAT_NAMES = TMATS.map(m => m[0]);
const mi = name => Math.max(0, TMAT_NAMES.indexOf(name));
const WATER_RGB = [47, 127, 160];

// ---- noise (value noise, seeded)
function hash(x, z, s) { let h = (x * 374761393 + z * 668265263 + s * 982451653) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, z, s) { const xi = Math.floor(x), zi = Math.floor(z), fx = smooth(x - xi), fz = smooth(z - zi); return lerp(lerp(hash(xi, zi, s), hash(xi + 1, zi, s), fx), lerp(hash(xi, zi + 1, s), hash(xi + 1, zi + 1, s), fx), fz); }
export function fbm(x, z, s = 1, oct = 5) { let v = 0, a = 0.5, t = 0, f = 1; for (let i = 0; i < oct; i++) { v += vnoise(x * f, z * f, s + i * 17) * a; t += a; a *= 0.5; f *= 2; } return v / t; }
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---- data: H = (N+1)^2 corner heights, M = N*N cell materials (index into TMATS), W = N*N water tops (null = none), Sea = null or a height
export function newData(N = 128) {
  return { N, Ox: -2 * N, Oz: -2 * N, Base: -16, H: new Array((N + 1) * (N + 1)).fill(0), M: new Array(N * N).fill(0), W: new Array(N * N).fill(null), Sea: null, Style: 'smooth', Step: 2, Biome: 'MEADOW' };
}
export const cellH = (d, i, j) => { const n = d.N + 1, H = d.H; return (H[j * n + i] + H[j * n + i + 1] + H[(j + 1) * n + i] + H[(j + 1) * n + i + 1]) / 4; };
export const blockH = (d, h) => d.Base + Math.max(d.Step, Math.round((h - d.Base) / d.Step) * d.Step);
const topH = (d, i, j) => (d.Style === 'blocky' ? blockH(d, cellH(d, i, j)) : cellH(d, i, j));
export function waterTop(d, c) { const w = d.W[c]; return Math.max(d.Sea ?? -Infinity, w ?? -Infinity); }
export function heightAt(d, x, z) { // bilinear on the corners
  const gx = clamp((x - d.Ox) / 4, 0, d.N - 1e-6), gz = clamp((z - d.Oz) / 4, 0, d.N - 1e-6), i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, n = d.N + 1, H = d.H;
  if (d.Style === 'blocky') return topH(d, i, j);
  return lerp(lerp(H[j * n + i], H[j * n + i + 1], fx), lerp(H[(j + 1) * n + i], H[(j + 1) * n + i + 1], fx), fz);
}
export function slopeAt(d, i, j) { const n = d.N + 1, H = d.H, a = H[j * n + i], b = H[j * n + i + 1], c = H[(j + 1) * n + i], e = H[(j + 1) * n + i + 1]; return Math.atan(Math.hypot((b + e - a - c) / 8, (c + e - a - b) / 8)) * 180 / Math.PI; }
const inside = (d, x, z) => x >= d.Ox && z >= d.Oz && x <= d.Ox + d.N * 4 && z <= d.Oz + d.N * 4;
function eachCorner(d, p, r, fn) { // fn(index, t 0 = centre .. 1 = edge, x, z)
  const n = d.N + 1, i0 = Math.max(0, Math.floor((p.x - r - d.Ox) / 4)), i1 = Math.min(d.N, Math.ceil((p.x + r - d.Ox) / 4)), j0 = Math.max(0, Math.floor((p.z - r - d.Oz) / 4)), j1 = Math.min(d.N, Math.ceil((p.z + r - d.Oz) / 4));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = d.Ox + i * 4, z = d.Oz + j * 4, t = Math.hypot(x - p.x, z - p.z) / r; if (t < 1) fn(j * n + i, t, x, z, i, j); }
}
function eachCell(d, p, r, fn) {
  const i0 = Math.max(0, Math.floor((p.x - r - d.Ox) / 4)), i1 = Math.min(d.N - 1, Math.floor((p.x + r - d.Ox) / 4)), j0 = Math.max(0, Math.floor((p.z - r - d.Oz) / 4)), j1 = Math.min(d.N - 1, Math.floor((p.z + r - d.Oz) / 4));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = d.Ox + i * 4 + 2, z = d.Oz + j * 4 + 2, t = Math.hypot(x - p.x, z - p.z) / r; if (t < 1) fn(j * d.N + i, t, i, j); }
}
const MAXH = 1000; // studs above Base the export can hold (2 chars of base 64 in quarter studs)
const clampH = (d, h) => clamp(h, d.Base + 0.5, d.Base + MAXH);

// ---- brushes (one dab; d is the working copy)
export function brush(d, mode, p, s, ref) {
  const r = s.size, k = s.strength * 0.25;
  const fall = t => (1 - t * t) ** 2;
  if (mode === 'paint') return eachCell(d, p, r, (c, t) => { if (t < 0.85) d.M[c] = mi(s.mat); });
  if (mode === 'water') return eachCell(d, p, r, (c, t, i, j) => { if (t < 0.9 && ref.level > cellH(d, i, j)) d.W[c] = ref.level; });
  if (mode === 'dry') return eachCell(d, p, r, c => { d.W[c] = null; });
  const H = d.H, n = d.N + 1, src = mode === 'smooth' ? H.slice() : null;
  eachCorner(d, p, r, (c, t, x, z) => {
    const f = fall(t);
    if (mode === 'raise') H[c] += k * f;
    else if (mode === 'lower') H[c] -= k * f;
    else if (mode === 'flatten') H[c] = lerp(H[c], ref.level, Math.min(1, f * k * 0.4));
    else if (mode === 'terrace') H[c] = lerp(H[c], d.Base + Math.round((H[c] - d.Base) / s.terrace) * s.terrace, Math.min(1, f * k * 0.4));
    else if (mode === 'noise') H[c] += (fbm(x / 24, z / 24, 7) - 0.5) * k * 2 * f;
    else if (mode === 'smooth') { const i = c % n, j = (c - i) / n, nb = [i > 0 && c - 1, i < d.N && c + 1, j > 0 && c - n, j < d.N && c + n].filter(v => v !== false); H[c] = lerp(src[c], nb.reduce((a, v) => a + src[v], 0) / nb.length, Math.min(1, f * k * 0.5)); }
    H[c] = clampH(d, H[c]);
  });
}
export function ramp(d, a, b, width) { // straight slope from a to b (heights from the points)
  const ab = b.clone().sub(a); ab.y = 0; const L = ab.length(); if (L < 1) return 0;
  const dir = ab.clone().divideScalar(L), mid = a.clone().add(b).multiplyScalar(0.5); let n = 0;
  eachCorner(d, mid, L / 2 + width, (c, t, x, z) => {
    const v = V(x - a.x, 0, z - a.z), u = v.dot(dir), side = Math.abs(v.x * dir.z - v.z * dir.x); if (u < 0 || u > L) return;
    const w = side < width / 2 ? 1 : side < width / 2 + 6 ? 1 - smooth((side - width / 2) / 6) : 0; if (!w) return;
    d.H[c] = clampH(d, lerp(d.H[c], lerp(a.y, b.y, u / L), w)); n++;
  });
  return n;
}

// ---- land shapes (stamp at p)
export const SHAPES = ['hill', 'mountain', 'valley', 'crater', 'plateau', 'island'];
export function stamp(d, shape, p, size, height, seed = 1) {
  const r = size, top = heightAt(d, p.x, p.z) + height;
  if (shape === 'island' && d.Sea == null) d.Sea = R2(heightAt(d, p.x, p.z) + Math.max(1.5, height * 0.15));
  eachCorner(d, p, r * (shape === 'island' ? 1.25 : 1), (c, t, x, z) => {
    const bell = (Math.cos(Math.PI * Math.min(1, t)) + 1) / 2, H = d.H;
    if (shape === 'hill') H[c] += height * bell;
    else if (shape === 'valley') H[c] -= height * bell;
    else if (shape === 'mountain') { const ridge = 1 - Math.abs(2 * fbm(x / 40, z / 40, seed) - 1); H[c] += height * bell ** 1.4 * (0.55 + 0.45 * ridge); }
    else if (shape === 'crater') H[c] += height * (0.45 * Math.exp(-(((t - 0.78) / 0.14) ** 2)) - (t < 0.7 ? 0.6 * (1 - (t / 0.7) ** 2) : 0));
    else if (shape === 'plateau') { const w = t < 0.72 ? 1 : 1 - smooth((t - 0.72) / 0.28); H[c] = Math.max(H[c], lerp(H[c], top, w)); }
    else if (shape === 'island') { const tt = t / 1.25 + (fbm(x / 30, z / 30, seed) - 0.5) * 0.35; H[c] += height * Math.max(0, (Math.cos(Math.PI * clamp(tt, 0, 1)) + 1) / 2); }
    H[c] = clampH(d, H[c]);
  });
}

// ---- auto paint: ground by slope / height / water
export const BIOMES = {
  MEADOW: { amp: 22, freq: 150, sea: -3, top: 'Grass', alt: 'LeafyGrass', steep: 'Rock', shore: 'Sand', high: null, scatter: [['tree', 1.1], ['bush', 1.4], ['flower', 3], ['rock', 0.3]], leaves: [[75, 151, 75], [92, 140, 60], [60, 120, 55]] },
  SNOW: { amp: 70, freq: 200, ridged: true, sea: null, top: 'Snow', alt: 'Snow', steep: 'Rock', shore: 'Glacier', high: 'Snow', scatter: [['pine', 1.2], ['rock', 0.6]], leaves: [[44, 92, 70], [52, 100, 78]] },
  DESERT: { amp: 16, freq: 110, sea: null, top: 'Sand', alt: 'Sand', steep: 'Sandstone', shore: 'Sand', high: null, scatter: [['cactus', 0.5], ['rock', 0.5]], leaves: [[88, 130, 60]] },
  SWAMP: { amp: 6, freq: 90, sea: 0.6, top: 'LeafyGrass', alt: 'Mud', steep: 'Ground', shore: 'Mud', high: null, scatter: [['tree', 0.8], ['bush', 1.6], ['rock', 0.2]], leaves: [[70, 92, 50], [86, 98, 52], [60, 80, 44]] },
  AUTUMN: { amp: 24, freq: 150, sea: -3, top: 'Grass', alt: 'LeafyGrass', steep: 'Rock', shore: 'Sand', high: null, scatter: [['tree', 1.3], ['bush', 1], ['rock', 0.3]], leaves: [[214, 120, 40], [196, 72, 38], [228, 178, 60], [160, 96, 40]] },
};
export function autoPaint(d, b, region) {
  const highAt = d.Base + 16 + 0.65 * (BIOMES[d.Biome]?.amp || 40) * 1.4;
  for (let j = 0; j < d.N; j++) for (let i = 0; i < d.N; i++) {
    const c = j * d.N + i; if (region && !region(i, j)) continue;
    const h = cellH(d, i, j), s = slopeAt(d, i, j), w = waterTop(d, c), alt = fbm(i / 9, j / 9, 3) > 0.55;
    d.M[c] = mi(s > 38 ? b.steep : h < w + 1.6 ? b.shore : b.high && h > highAt ? b.high : alt ? b.alt : b.top);
  }
}
export function generate(d, name, seed) {
  const b = BIOMES[name]; d.Biome = name;
  const n = d.N + 1;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = d.Ox + i * 4, z = d.Oz + j * 4; let v = fbm(x / b.freq, z / b.freq, seed);
    if (b.ridged) v = 1 - Math.abs(2 * v - 1);
    const edge = Math.min(i, j, n - 1 - i, n - 1 - j) / 6; // edges ease to ground level
    d.H[j * n + i] = clampH(d, (v - 0.45) * b.amp * 2 * Math.min(1, edge));
  }
  d.W.fill(null); d.Sea = b.sea; autoPaint(d, b);
}
export function heightmap(d, img, maxH) { // a PNG / JPG: brightness = height
  const n = d.N + 1, cv = Object.assign(document.createElement('canvas'), { width: n, height: n }), g = cv.getContext('2d');
  g.drawImage(img, 0, 0, n, n); const px = g.getImageData(0, 0, n, n).data;
  for (let c = 0; c < n * n; c++) d.H[c] = clampH(d, d.Base + 16 + (px[c * 4] * 0.3 + px[c * 4 + 1] * 0.59 + px[c * 4 + 2] * 0.11) / 255 * maxH);
}

// ---- paths, roads, rivers: samples along the points, heights eased + grade-limited, then carved
export function carve(d, pts, s) {
  const sm = []; // samples every 1 stud
  for (let a = 0; a < pts.length - 1; a++) { const A = pts[a], B = pts[a + 1], L = Math.max(1, Math.round(A.distanceTo(B))); for (let k = 0; k < L; k++) { const p = A.clone().lerp(B, k / L); sm.push(V(p.x, heightAt(d, p.x, p.z), p.z)); } }
  const last = pts.at(-1); sm.push(V(last.x, heightAt(d, last.x, last.z), last.z));
  if (sm.length < 2) return 0;
  const ys = sm.map((_, i) => { let t = 0, c = 0; for (let k = Math.max(0, i - 6); k <= Math.min(sm.length - 1, i + 6); k++) { t += sm[k].y; c++; } return t / c; });
  const g = s.kind === 'river' ? 0 : s.grade / 100;
  if (s.kind === 'river') { for (let i = 1; i < ys.length; i++) ys[i] = Math.min(ys[i], ys[i - 1]); } // water runs downhill only
  else { for (let i = 1; i < ys.length; i++) ys[i] = clamp(ys[i], ys[i - 1] - g, ys[i - 1] + g); for (let i = ys.length - 2; i >= 0; i--) ys[i] = clamp(ys[i], ys[i + 1] - g, ys[i + 1] + g); }
  const half = s.width / 2, bank = s.kind === 'river' ? 8 : 6, lo = V(Infinity, 0, Infinity), hi = V(-Infinity, 0, -Infinity);
  for (const p of sm) { lo.min(p); hi.max(p); }
  const mid = lo.clone().add(hi).multiplyScalar(0.5), R = lo.distanceTo(hi) / 2 + half + bank + 4;
  const near = (x, z) => { let best = Infinity, bi = 0; for (let i = 0; i < sm.length; i++) { const q = (sm[i].x - x) ** 2 + (sm[i].z - z) ** 2; if (q < best) { best = q; bi = i; } } return [Math.sqrt(best), bi]; };
  let n = 0;
  eachCorner(d, V(mid.x, 0, mid.z), R, (c, t, x, z) => {
    const [dist, i] = near(x, z); if (dist > half + bank) return;
    let tgt = ys[i];
    if (s.kind === 'river') tgt -= s.depth * (dist < half ? 1 - (dist / half) ** 2 * 0.6 : 0.4 * (1 - (dist - half) / bank));
    const w = dist <= half ? 1 : 1 - smooth((dist - half) / bank);
    d.H[c] = clampH(d, lerp(d.H[c], tgt, w)); n++;
  });
  eachCell(d, V(mid.x, 0, mid.z), R, (c, t, ci, cj) => {
    const [dist, i] = near(d.Ox + ci * 4 + 2, d.Oz + cj * 4 + 2);
    if (dist <= half) d.M[c] = mi(s.mat);
    if (s.kind === 'river' && dist <= half + 2) d.W[c] = R2(ys[i] - 0.8);
  });
  return n;
}

// ---- scatter: simple stylised props built from parts, put in Models
const P = (Shape, Size, cf, Color, Material) => ({ c: 'Part', n: Shape === 'Ball' ? 'Leaves' : 'Part', p: { Shape, Size: Size.map(R2), CFrame: cf, Color: Color.map(Math.round), Material, Anchored: true } });
function frame(p, yaw, tilt = 0) { const c = Math.cos(yaw), s = Math.sin(yaw); const X = V(c, 0, -s), Z = V(s, 0, c), Y = V(0, 1, 0); if (tilt) { const q = new THREE.Quaternion().setFromAxisAngle(X, tilt); Y.applyQuaternion(q); Z.applyQuaternion(q); } return { X, Y, Z, at: o => p.clone().addScaledVector(X, o[0]).addScaledVector(Y, o[1]).addScaledVector(Z, o[2]) }; }
const up = (F, o) => M.cf(F.at(o), F.Y, F.X.clone().negate(), F.Z); // a Cylinder standing up (its long axis is X)
const flat = (F, o) => M.cf(F.at(o), F.X, F.Y, F.Z);
const turned = (F, o, a) => { const c = Math.cos(a), s = Math.sin(a); return M.cf(F.at(o), F.X.clone().multiplyScalar(c).addScaledVector(F.Z, -s), F.Y, F.X.clone().multiplyScalar(s).addScaledVector(F.Z, c)); };
const vary = (c, r, k = 0.12) => c.map(v => clamp(v * (1 + (r() - 0.5) * k * 2), 0, 255));
export const SCATTER_KINDS = ['tree', 'pine', 'bush', 'rock', 'flower', 'cactus'];
export function prop(kind, p, r, leaves = BIOMES.MEADOW.leaves) {
  const k = 0.8 + r() * 0.5, F = frame(p, r() * Math.PI * 2), leaf = () => vary(leaves[Math.floor(r() * leaves.length)], r), bark = vary([105, 72, 48], r);
  const parts = [];
  if (kind === 'tree') {
    const h = 9 * k; parts.push(P('Cylinder', [h, 1.4 * k, 1.4 * k], up(F, [0, h / 2 - 0.5, 0]), bark, 'Wood'));
    parts.push(P('Ball', [7 * k, 7 * k, 7 * k], flat(F, [0, h + 1.5 * k, 0]), leaf(), 'Grass'));
    for (let i = 0; i < 2; i++) { const a = r() * 6.28, s = 4.5 * k; parts.push(P('Ball', [s, s, s], flat(F, [Math.cos(a) * 2.6 * k, h + (r() - 0.2) * 2 * k, Math.sin(a) * 2.6 * k]), leaf(), 'Grass')); }
  } else if (kind === 'pine') {
    const h = 12 * k; parts.push(P('Cylinder', [h, 1.2 * k, 1.2 * k], up(F, [0, h / 2 - 0.5, 0]), bark, 'Wood'));
    for (let i = 0; i < 4; i++) { const w = (7 - i * 1.5) * k; parts.push(P('Block', [w, 2.2 * k, w], turned(F, [0, 3.5 * k + i * 2.6 * k, 0], i % 2 ? Math.PI / 4 : 0), leaf(), 'Grass')); }
  } else if (kind === 'bush') {
    const n = 1 + Math.floor(r() * 2); for (let i = 0; i < n; i++) { const s = (3 + r() * 1.5) * k; parts.push(P('Ball', [s, s, s], flat(F, [(r() - 0.5) * 2.5, s * 0.35, (r() - 0.5) * 2.5]), leaf(), 'LeafyGrass')); }
  } else if (kind === 'rock') {
    const g = vary([118, 120, 122], r, 0.15), F2 = frame(p, r() * 6.28, (r() - 0.5) * 0.6), s = [(3 + r() * 3) * k, (2 + r() * 2) * k, (2.5 + r() * 2.5) * k];
    parts.push(P('Block', s, flat(F2, [0, s[1] * 0.25, 0]), g, r() < 0.5 ? 'Rock' : 'Slate'));
  } else if (kind === 'flower') {
    const col = [[220, 60, 60], [240, 200, 60], [240, 240, 240], [160, 90, 200], [240, 140, 180]][Math.floor(r() * 5)];
    parts.push(P('Cylinder', [1.2, 0.2, 0.2], up(F, [0, 0.6, 0]), [70, 130, 60], 'Grass'), P('Ball', [0.7, 0.7, 0.7], flat(F, [0, 1.3, 0]), col, 'SmoothPlastic'));
  } else if (kind === 'cactus') {
    const h = (6 + r() * 4) * k, g = vary([74, 124, 57], r); parts.push(P('Cylinder', [h, 1.6 * k, 1.6 * k], up(F, [0, h / 2 - 0.3, 0]), g, 'Grass'));
    for (const side of r() < 0.5 ? [1] : [1, -1]) { const y = h * (0.4 + r() * 0.2); parts.push(P('Block', [1.8 * k, 1 * k, 1 * k], flat(F, [side * 1.4 * k, y, 0]), g, 'Grass'), P('Cylinder', [2.6 * k, 1 * k, 1 * k], up(F, [side * 2.1 * k, y + 1.2 * k, 0]), g, 'Grass')); }
  }
  return { c: 'Model', n: kind[0].toUpperCase() + kind.slice(1), a: { RoUltiScatter: kind }, k: parts };
}
// places to put props: random points in the area that pass the rules
export function scatterSpots(d, area, density, rules, r, max = 1500) {
  const A = area ? Math.PI * area.r * area.r : d.N * d.N * 16, want = Math.min(max, Math.floor(A / 1000 * density + r()));
  const out = [];
  for (let tries = 0; out.length < want && tries < want * 8; tries++) {
    let x, z;
    if (area) { const a = r() * 6.28, q = Math.sqrt(r()) * area.r; x = area.p.x + Math.cos(a) * q; z = area.p.z + Math.sin(a) * q; } else { x = d.Ox + r() * d.N * 4; z = d.Oz + r() * d.N * 4; }
    if (!inside(d, x, z)) continue;
    const i = clamp(Math.floor((x - d.Ox) / 4), 0, d.N - 1), j = clamp(Math.floor((z - d.Oz) / 4), 0, d.N - 1), c = j * d.N + i, h = heightAt(d, x, z);
    if (h < waterTop(d, c) + 0.3 || slopeAt(d, i, j) > rules.slope || h < rules.minH || h > rules.maxH) continue;
    if (rules.on !== 'ANY' && TMAT_NAMES[d.M[c]] !== rules.on) continue;
    if (['Asphalt', 'Cobblestone', 'Pavement', 'Brick', 'Concrete', 'WoodPlanks'].includes(TMAT_NAMES[d.M[c]])) continue; // keep roads clear
    out.push(V(x, h, z));
  }
  return out;
}

// ---- export
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const enc2 = v => B64[(v >> 6) & 63] + B64[v & 63];
export function encodeHeights(d, vals) { return vals.map(h => (h == null || h === -Infinity ? 'AA' : enc2(clamp(Math.round((h - d.Base) * 4), 1, 4095)))).join(''); }
export function decodeHeights(d, s) { const out = []; for (let i = 0; i < s.length; i += 2) { const v = B64.indexOf(s[i]) * 64 + B64.indexOf(s[i + 1]); out.push(v ? d.Base + v / 4 : null); } return out; }
export function cellHeights(d) { const out = []; for (let j = 0; j < d.N; j++) for (let i = 0; i < d.N; i++) out.push(cellH(d, i, j)); return out; }
export function terrainLua(d) {
  const W = d.W.map((w, c) => { const t = waterTop(d, c); return t === -Infinity ? null : t; });
  const chunk = (s, n = 4000) => { const out = []; for (let i = 0; i < s.length; i += n) out.push(s.slice(i, i + n)); return out.map(x => `"${x}"`).join(',\n'); };
  return `-- RoUlti Map Forge terrain: writes the map's smooth terrain into workspace.Terrain.
-- Command bar: require(this ModuleScript)()  (SEND TO STUDIO runs it for you). Studio undo (Ctrl+Z) takes it back.
-- Cells are 4 studs (Roblox voxels); written with WriteVoxels in 64 x 64 column chunks (limit 4,194,304 voxels a call).
local N, OX, OZ, BASE = ${d.N}, ${d.Ox}, ${d.Oz}, ${d.Base}
local MATS = {${TMAT_NAMES.map(m => `"${m}"`).join(', ')}}
local H = table.concat({
${chunk(encodeHeights(d, cellHeights(d)))}
})
local W = table.concat({
${chunk(encodeHeights(d, W))}
})
local M = table.concat({
${chunk(d.M.map(v => B64[v]).join(''))}
})
local A = "${B64}"
return function()
	local T = workspace.Terrain
	local dec = {}
	for i = 1, 64 do dec[A:byte(i)] = i - 1 end
	local function val(s, i) local a, b = s:byte(i * 2 - 1, i * 2) return dec[a] * 64 + dec[b] end
	local mats = {}
	for i, m in MATS do mats[i] = Enum.Material[m] end
	local h, w, m, top = {}, {}, {}, BASE
	for i = 1, N * N do
		h[i] = BASE + val(H, i) / 4
		local wv = val(W, i)
		w[i] = if wv > 0 then BASE + wv / 4 else -math.huge
		m[i] = mats[dec[M:byte(i)] + 1]
		top = math.max(top, h[i], w[i])
	end
	local y0 = math.floor(BASE / 4) * 4 - 4
	local ny = math.ceil((top - y0) / 4) + 2
	local AIR, WATER = Enum.Material.Air, Enum.Material.Water
	for cx = 0, N - 1, 64 do
		for cz = 0, N - 1, 64 do
			local nx, nz = math.min(64, N - cx), math.min(64, N - cz)
			local mt, oc = {}, {}
			for x = 1, nx do
				local mx, ox = {}, {}
				mt[x], oc[x] = mx, ox
				for y = 1, ny do
					local my, oy = {}, {}
					mx[y], oy[y] = my, oy
					local yb = y0 + (y - 1) * 4
					for z = 1, nz do
						local i = (cz + z - 1) * N + cx + x
						local o = math.clamp((h[i] - yb) / 4, 0, 1)
						if o > 0 then
							my[z], oy[z] = m[i], o
						elseif w[i] > yb then
							my[z], oy[z] = WATER, math.clamp((w[i] - yb) / 4, 0, 1)
						else
							my[z], oy[z] = AIR, 0
						end
					end
				end
			end
			local lo = Vector3.new(OX + cx * 4, y0, OZ + cz * 4)
			T:WriteVoxels(Region3.new(lo, lo + Vector3.new(nx * 4, ny * 4, nz * 4)), 4, mt, oc)
		end
	end
	print(("[MapForge] Terrain written: %d x %d cells (%d x %d studs)"):format(N, N, N * 4, N * 4))
end
`;
}
// BLOCKY export: one Part per run of equal columns along X (same height + material), water as see-through parts
export function blockyParts(d) {
  const out = [], col = n => TMATS[n][1];
  for (let j = 0; j < d.N; j++) {
    let i = 0;
    while (i < d.N) {
      const c = j * d.N + i, h = topH(d, i, j), m = d.M[c]; let e = i + 1;
      while (e < d.N && d.M[j * d.N + e] === m && topH(d, e, j) === h) e++;
      const x0 = d.Ox + i * 4, x1 = d.Ox + e * 4, z = d.Oz + j * 4 + 2, y0 = d.Base - 4;
      out.push({ c: 'Part', n: 'Ground', p: { Shape: 'Block', Size: [x1 - x0, h - y0, 4], CFrame: { p: [(x0 + x1) / 2, (h + y0) / 2, z], r: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, Color: col(m), Material: TMAT_NAMES[m], Anchored: true } });
      i = e;
    }
    i = 0;
    while (i < d.N) {
      const c = j * d.N + i, wt = waterTop(d, c), h = topH(d, i, j);
      if (!(wt > h)) { i++; continue; }
      const top = blockH(d, wt); let e = i + 1;
      while (e < d.N && waterTop(d, j * d.N + e) > topH(d, e, j) && blockH(d, waterTop(d, j * d.N + e)) === top) e++;
      const x0 = d.Ox + i * 4, x1 = d.Ox + e * 4, bottom = Math.min(...Array.from({ length: e - i }, (_, k) => topH(d, i + k, j)));
      if (top > bottom) out.push({ c: 'Part', n: 'Water', p: { Shape: 'Block', Size: [x1 - x0, top - bottom, 4], CFrame: { p: [(x0 + x1) / 2, (top + bottom) / 2, d.Oz + j * 4 + 2], r: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, Color: WATER_RGB, Material: 'Glass', Transparency: 0.5, CanCollide: false, Anchored: true } });
      i = e;
    }
  }
  return out;
}

export function terrainSelfTest() {
  const ok = (c, m) => { if (!c) throw new Error('terrain selfTest: ' + m); };
  const d = newData(16);
  brush(d, 'raise', V(0, 0, 0), { size: 12, strength: 4 }, {});
  ok(d.H[8 * 17 + 8] > d.H[8 * 17 + 10] && d.H[8 * 17 + 10] > 0 && d.H[0] === 0, 'raise falls off');
  const hs = cellHeights(d), back = decodeHeights(d, encodeHeights(d, hs));
  ok(back.every((v, i) => Math.abs(v - hs[i]) <= 0.125), 'height code round trip');
  ok(decodeHeights(d, encodeHeights(d, [null]))[0] === null, 'no water = null');
  const before = heightAt(d, 10, 10); stamp(d, 'plateau', V(10, 0, 10), 10, 6); ok(Math.abs(heightAt(d, 10, 10) - (before + 6)) < 0.6, 'plateau top');
  const e = newData(16); e.H.fill(0); stamp(e, 'hill', V(-16, 0, 0), 14, 10);
  carve(e, [V(-28, 0, 0), V(28, 0, 0)], { kind: 'road', width: 6, grade: 10, mat: 'Asphalt', depth: 3 });
  ok(e.M[8 * 16 + 4] === mi('Asphalt'), 'road paints its cells');
  const f = newData(16); carve(f, [V(-28, 0, -2), V(28, 0, -2)], { kind: 'river', width: 6, grade: 0, mat: 'Sand', depth: 3 });
  ok(heightAt(f, 0, -2) < -2 && f.W.some(w => w != null), 'river carves and fills');
  const g = newData(16); g.Style = 'blocky'; g.H.fill(3.1); g.Step = 2;
  const parts = blockyParts(g); ok(parts.length === 16 && parts[0].p.Size[0] === 64 && Math.abs(parts[0].p.CFrame.p[1] + parts[0].p.Size[1] / 2 - 4) < 1e-9, 'blocky rows merge + snap');
  ok(terrainLua(d).includes('WriteVoxels'), 'lua');
  return 'terrain selfTest ok';
}

// ---- the 3D side: mesh, water, brush ring, live strokes
export class Terrain {
  constructor(app) {
    this.app = app; this.doc = app.doc; this.view = app.view; this.work = null; this.sig = [];
    this.group = new THREE.Group(); this.view.scene.add(this.group);
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    this.waterMat = new THREE.MeshStandardMaterial({ color: 0x2f7fa0, transparent: true, opacity: 0.55, roughness: 0.15, depthWrite: false });
    this.ring = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffe28a, depthTest: false })); this.ring.renderOrder = 30; this.ring.visible = false; this.ring.raycast = () => {};
    this.view.scene.add(this.ring);
  }
  node() { return this.doc.root.kids.find(k => k.cls === 'Terrain'); }
  get d() { return this.work || this.node()?.props; }
  sync() { const n = this.node(), p = n?.props, s = [n, p?.H, p?.M, p?.W, p?.Sea, p?.Style, p?.Step]; if (s.some((v, i) => v !== this.sig[i])) { this.sig = s; this.build(); } }
  clear() { for (const o of [...this.group.children]) { o.geometry?.dispose(); this.group.remove(o); } this.mesh = null; }
  build() {
    this.clear(); const d = this.d; this.view.grid.position.y = d ? d.Base - 4.05 : 0; if (!d) return; // the grid goes under the ground
    const N = d.N, n = N + 1, col = new Float32Array(n * n * 3);
    if (d.Style === 'blocky') {
      const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.95 }), N * N), M4 = new THREE.Matrix4(), C = new THREE.Color();
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const c = j * N + i, h = topH(d, i, j), y0 = d.Base - 4, rgb = TMATS[d.M[c]][1], k = 0.92 + 0.08 * hash(i, j, 5);
        m.setMatrixAt(c, M4.makeScale(4, h - y0, 4).setPosition(d.Ox + i * 4 + 2, (h + y0) / 2, d.Oz + j * 4 + 2));
        m.setColorAt(c, C.setRGB(rgb[0] / 255 * k, rgb[1] / 255 * k, rgb[2] / 255 * k, THREE.SRGBColorSpace));
      }
      m.instanceMatrix.needsUpdate = true; this.mesh = m;
    } else {
      const pos = new Float32Array(n * n * 3), idx = [];
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const v = j * n + i; pos.set([d.Ox + i * 4, d.H[v], d.Oz + j * 4], v * 3);
        let r = 0, g = 0, b = 0, k = 0;
        for (const [ci, cj] of [[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]]) if (ci >= 0 && cj >= 0 && ci < N && cj < N) { const t = TMATS[d.M[cj * N + ci]][1]; r += t[0]; g += t[1]; b += t[2]; k++; }
        const C = new THREE.Color().setRGB(r / k / 255, g / k / 255, b / k / 255, THREE.SRGBColorSpace), jit = 0.93 + 0.07 * hash(i, j, 9);
        col.set([C.r * jit, C.g * jit, C.b * jit], v * 3);
        if (i < N && j < N) idx.push(v, v + n, v + 1, v + 1, v + n, v + n + 1);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
      this.mesh = new THREE.Mesh(g, this.mat);
    }
    this.mesh.userData.terrain = true; this.group.add(this.mesh);
    const wp = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const t = waterTop(d, j * N + i); if (!(t > topH(d, i, j) - (d.Style === 'blocky' ? 0 : 1.5))) continue; // smooth: a little under the edge so shores meet
      const x = d.Ox + i * 4, z = d.Oz + j * 4, y = d.Style === 'blocky' ? blockH(d, t) : t;
      wp.push(x, y, z, x, y, z + 4, x + 4, y, z, x + 4, y, z, x, y, z + 4, x + 4, y, z + 4);
    }
    if (wp.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(wp), 3)); g.computeVertexNormals(); const w = new THREE.Mesh(g, this.waterMat); w.renderOrder = 5; w.raycast = () => {}; this.group.add(w); }
  }
  // the point on the terrain under the mouse (null = off the terrain)
  hit(e) { if (!this.mesh) return null; const h = this.view.ray(e.clientX, e.clientY).intersectObject(this.mesh, false)[0]; return h ? h.point.clone() : null; }
  showRing(p, r) {
    if (!p || !this.d) { this.ring.visible = false; return; }
    const pts = []; for (let a = 0; a < 48; a++) { const x = p.x + Math.cos(a / 48 * 6.283) * r, z = p.z + Math.sin(a / 48 * 6.283) * r; pts.push(V(x, heightAt(this.d, x, z) + 0.4, z)); }
    this.ring.geometry.dispose(); this.ring.geometry = new THREE.BufferGeometry().setFromPoints(pts); this.ring.visible = true;
  }
  // a stroke edits a working copy (drawn live); the end writes it to the doc as one undo step
  begin() { const p = this.node()?.props; if (!p) return false; this.work = { ...p, H: p.H.slice(), M: p.M.slice(), W: p.W.slice() }; return true; }
  live() { if (this.work) this.build(); }
  end(label) {
    const w = this.work, n = this.node(); this.work = null; if (!w || !n) return;
    this.doc.run(label, () => { for (const k of ['H', 'M', 'W', 'Sea', 'Biome']) this.doc.set(n, 'p:' + k, w[k]); });
    this.sig = []; this.sync();
  }
  cancelStroke() { if (this.work) { this.work = null; this.sig = []; this.sync(); } }
  // a whole-terrain change in one step
  edit(label, fn) { if (!this.begin()) return this.app.status('Make a terrain first (TERRAIN > NEW)'); fn(this.work); this.end(label); }
  create(N, biome, seed) {
    const d = newData(N); if (biome) generate(d, biome, seed);
    const old = this.node();
    this.doc.run(biome ? 'Generate ' + biome : 'New terrain', () => { if (old) this.doc.remove(old); this.doc.add({ c: 'Terrain', n: 'Terrain', p: d }, this.doc.root, 0); });
  }
  // export: what goes into the .rbxmx for the terrain node
  exportJSON() {
    const d = this.node()?.props; if (!d) return null;
    if (d.Style === 'blocky') return { c: 'Model', n: 'BlockyTerrain', a: { RoUltiTerrain: true }, k: blockyParts(d) };
    return { c: 'ModuleScript', n: 'RoUltiTerrain', raw: [`<ProtectedString name="Source"><![CDATA[${terrainLua(d)}]]></ProtectedString>`] };
  }
}
