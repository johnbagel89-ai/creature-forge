// Terrain generator ("world machine" lite, sized for Roblox): layered gradient noise with domain warp, 8 base kinds,
// shape masks (island, archipelago, valley, ridge, bowl, mountain, volcano), map edge, curve / terraces / plateau cap,
// thermal + hydraulic (rain drop) erosion, priority-flood lakes, rivers traced downhill, wetness map, layered ground paint, presets.
// Facts: fwjelaa "Noise Functions and Terrain Generation", "Terrain - Engine Reference Card" (4-stud voxels).
import * as THREE from 'three';
import { TMAT_NAMES, newData, cellH, slopeAt, waterTop } from './terrain.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const R2 = v => Math.round(v * 100) / 100;
const mi = name => Math.max(0, TMAT_NAMES.indexOf(name));
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hsh(x, z, s) { let h = (x * 374761393 + z * 668265263 + s * 982451653) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

// ---- gradient (Perlin) noise, about -1..1
const GX = [1, -1, 1, -1, 1.41, -1.41, 0, 0], GZ = [1, 1, -1, -1, 0, 0, 1.41, -1.41];
export function makeNoise(seed) {
  const r = rng(seed), p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  const P = new Uint8Array(512); for (let i = 0; i < 512; i++) P[i] = p[i & 255];
  const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, z) => {
    const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi, X = xi & 255, Z = zi & 255;
    const g = (i, j, dx, dz) => { const h = P[P[X + i] + Z + j] & 7; return GX[h] * dx + GZ[h] * dz; };
    const u = fade(fx), v = fade(fz);
    return lerp(lerp(g(0, 0, fx, fz), g(1, 0, fx - 1, fz), u), lerp(g(0, 1, fx, fz - 1), g(1, 1, fx - 1, fz - 1), u), v);
  };
}
function cellular(seed) { // distances to the nearest and second nearest random point: [F1, F2]
  return (x, z) => {
    const xi = Math.floor(x), zi = Math.floor(z); let f1 = 9, f2 = 9;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const cx = xi + dx, cz = zi + dz, d = Math.hypot(cx + hsh(cx, cz, seed) - x, cz + hsh(cx, cz, seed + 1) - z);
      if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
    }
    return [f1, f2];
  };
}
// octaves of noise, 0..1. kind: fbm (rolling), ridge (sharp crests), billow (puffy)
function layered(nz, x, z, g, kind = 'fbm') {
  let a = 1, f = 1, sum = 0, norm = 0, w = 1;
  for (let o = 0; o < g.oct; o++) {
    let v = nz(x * f + o * 31.7, z * f - o * 17.3);
    if (kind === 'ridge') { v = 1 - Math.abs(v); v *= v; v *= w; w = clamp(v * 2, 0, 1); }
    else if (kind === 'billow') v = Math.abs(v);
    else v = v * 0.5 + 0.5;
    sum += v * a; norm += a; a *= g.rough; f *= g.lac;
  }
  return clamp(sum / norm, 0, 1);
}

// ---- generator settings (TERRAIN tool rows); sea = water line as a share of HEIGHT (null = no sea)
export const BASES = ['rolling', 'ridged', 'billow', 'mixed', 'cells', 'dunes', 'canyon', 'plains'];
export const MASKS = ['none', 'island', 'archipelago', 'valley', 'ridge', 'bowl', 'mountain', 'volcano'];
export const EDGES = ['none', 'sink', 'wall'];
export const GEN = { base: 'rolling', mask: 'none', edge: 'none', height: 40, scale: 160, oct: 5, rough: 0.5, lac: 2, warp: 0.3, curve: 1.2, terraces: 0, tsharp: 3, plateau: 1, sea: 0.2, lakes: false, rivers: 0, rdepth: 4, rwidth: 10, drops: 0, erode: 0.5, thermal: 0, talus: 40 };

function baseAt(kind, nz, nw, cel, x, z, g, ang) {
  if (kind === 'ridged') return layered(nz, x, z, g, 'ridge');
  if (kind === 'billow') return layered(nz, x, z, g, 'billow');
  if (kind === 'plains') return 0.25 + 0.35 * layered(nz, x * 0.6, z * 0.6, g);
  if (kind === 'mixed') { const m = sstep(0.36, 0.62, layered(nw, x * 0.45 + 9, z * 0.45, { ...g, oct: 3 })); return lerp(0.12 + 0.4 * layered(nz, x, z, g), layered(nz, x, z, g, 'ridge'), m); }
  if (kind === 'cells') { const [f1, f2] = cel(x * 1.4, z * 1.4); return clamp(sstep(0, 0.3, f2 - f1) * 0.72 + 0.28 * layered(nz, x * 2, z * 2, g), 0, 1); }
  if (kind === 'dunes') {
    const t = (x * Math.cos(ang) + z * Math.sin(ang)) * 3.2 + 1.6 * nw(x * 0.5, z * 0.5), w = t - Math.floor(t), crest = w < 0.72 ? w / 0.72 : (1 - w) / 0.28;
    return clamp(0.2 * layered(nz, x, z, g) + 0.8 * sstep(0, 1, crest) ** 1.4 * (0.55 + 0.45 * layered(nw, x * 0.4, z * 0.4, g)), 0, 1);
  }
  if (kind === 'canyon') { const c = Math.abs(nw(x * 0.7, z * 0.7) + 0.35 * nz(x * 2.1, z * 2.1)); return (0.55 + 0.45 * layered(nz, x, z, g)) * (0.22 + 0.78 * sstep(0.04, 0.17, c)); }
  return layered(nz, x, z, g);
}

// corner heights (studs) for an N x N cell map; 0 = the sea line
export function heights(N, g, seed) {
  const n = N + 1, out = new Float32Array(n * n), half = N * 2;
  const nz = makeNoise(seed), nw = makeNoise(seed + 7), nm = makeNoise(seed + 13), cel = cellular(seed + 21), arch = cellular(seed + 33);
  const r0 = rng(seed + 3), ang = r0() * Math.PI, ca = Math.cos(ang), sa = Math.sin(ang), sea = g.sea ?? 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = (i - N / 2) * 4, z = (j - N / 2) * 4, u = x / half, v = z / half;
    let px = x / g.scale, pz = z / g.scale;
    if (g.warp) { const wx = nw(px * 0.6 + 3.1, pz * 0.6), wz = nw(px * 0.6, pz * 0.6 + 8.3); px += g.warp * wx; pz += g.warp * wz; }
    let e = baseAt(g.base, nz, nw, cel, px, pz, g, ang);
    const mr = Math.hypot(u, v) + 0.18 * nm(u * 3, v * 3), across = Math.abs(u * ca + v * sa + 0.15 * nm(u * 2.5 + 4, v * 2.5));
    if (g.mask === 'island') { const m = 1 - sstep(0.3, 0.92, mr); e = m * (sea + 0.04 + (1 - sea) * e) - (1 - m) * 0.2; }
    else if (g.mask === 'archipelago') { const [f1] = arch(u * 2.4 + 0.3 * nm(u * 5, v * 5), v * 2.4), m = (1 - sstep(0.18, 0.55, f1)) * (1 - sstep(0.82, 1, Math.max(Math.abs(u), Math.abs(v)))); e = m * (sea + 0.04 + (1 - sea) * e) - (1 - m) * 0.2; }
    else if (g.mask === 'valley') e *= 0.12 + 0.88 * sstep(0.04, 0.7, across);
    else if (g.mask === 'ridge') e *= 1 - 0.85 * sstep(0, 0.75, across);
    else if (g.mask === 'bowl') e *= 0.12 + 0.88 * sstep(0.25, 0.95, mr);
    else if (g.mask === 'mountain' || g.mask === 'volcano') {
      const m = (1 - sstep(0, 1, mr)) ** 1.25; e = clamp(e * 0.3 + m * (0.55 + 0.45 * e), 0, 1.2);
      if (g.mask === 'volcano') e -= 0.55 * (1 - sstep(0.06, 0.2, Math.hypot(u, v)));
    }
    const box = Math.max(Math.abs(u), Math.abs(v));
    if (g.edge === 'sink') e = lerp(e, -0.2, sstep(0.8, 1, box));
    else if (g.edge === 'wall') e = lerp(e, 1.2, sstep(0.84, 0.98, box + 0.04 * nm(u * 6, v * 6)));
    if (g.terraces > 0 && e > 0) { const k = e * g.terraces, f = k - Math.floor(k); e = (Math.floor(k) + f ** g.tsharp) / g.terraces; }
    if (g.plateau < 1 && e > g.plateau) e = g.plateau + (e - g.plateau) * 0.06;
    if (e > 0) e **= g.curve;
    out[j * n + i] = (e - sea) * g.height;
  }
  return out;
}

// ---- erosion
export function thermal(H, n, iters, talusDeg) { // loose ground slides down slopes steeper than the talus angle
  const T = Math.tan(talusDeg * Math.PI / 180) * 4;
  for (let it = 0; it < iters; it++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const c = j * n + i;
    for (const q of [i < n - 1 && c + 1, j < n - 1 && c + n]) {
      if (q === false) continue; const d = H[c] - H[q];
      if (Math.abs(d) > T) { const m = (Math.abs(d) - T) * 0.25 * Math.sign(d); H[c] -= m; H[q] += m; }
    }
  }
}
export function hydraulic(H, n, drops, k = 0.5, seed = 1) { // rain drops run downhill, wear the ground and drop it where they slow
  const r = rng(seed), S = 0.25; for (let c = 0; c < H.length; c++) H[c] *= S; // heights in cell units while eroding
  const RB = 2, offs = []; let tot = 0;
  for (let dz = -RB; dz <= RB; dz++) for (let dx = -RB; dx <= RB; dx++) { const w = RB - Math.hypot(dx, dz); if (w > 0) { offs.push([dx, dz, w]); tot += w; } }
  for (const o of offs) o[2] /= tot;
  const inertia = 0.05, cap = 4, minCap = 0.01, dep = 0.3, ero = 0.3 * k * 2, evap = 0.02, grav = 4, life = 40;
  const sample = (x, z) => { const i = x | 0, j = z | 0, u = x - i, v = z - j, c = j * n + i, a = H[c], b = H[c + 1], cc = H[c + n], e = H[c + n + 1];
    return [(b - a) * (1 - v) + (e - cc) * v, (cc - a) * (1 - u) + (e - b) * u, a * (1 - u) * (1 - v) + b * u * (1 - v) + cc * (1 - u) * v + e * u * v]; };
  for (let dI = 0; dI < drops; dI++) {
    let x = r() * (n - 1.001), z = r() * (n - 1.001), dx = 0, dz = 0, sp = 1, w = 1, sed = 0;
    for (let l = 0; l < life; l++) {
      const i = x | 0, j = z | 0, u = x - i, v = z - j, [gx, gz, h] = sample(x, z);
      dx = dx * inertia - gx * (1 - inertia); dz = dz * inertia - gz * (1 - inertia);
      const len = Math.hypot(dx, dz); if (len < 1e-9) break;
      dx /= len; dz /= len; x += dx; z += dz;
      if (x < 0 || z < 0 || x >= n - 1.001 || z >= n - 1.001) break;
      const dh = sample(x, z)[2] - h, capacity = Math.max(-dh * sp * w * cap, minCap), c = j * n + i;
      if (sed > capacity || dh > 0) {
        const amt = dh > 0 ? Math.min(dh, sed) : (sed - capacity) * dep; sed -= amt;
        H[c] += amt * (1 - u) * (1 - v); H[c + 1] += amt * u * (1 - v); H[c + n] += amt * (1 - u) * v; H[c + n + 1] += amt * u * v;
      } else {
        const amt = Math.min((capacity - sed) * ero, -dh);
        for (const [ox, oz, ow] of offs) { const a = i + ox, b = j + oz; if (a >= 0 && b >= 0 && a < n && b < n) H[b * n + a] -= amt * ow; }
        sed += amt;
      }
      sp = Math.sqrt(Math.max(0, sp * sp + dh * grav)); w *= 1 - evap;
    }
  }
  for (let c = 0; c < H.length; c++) H[c] /= S;
}

// ---- water: priority flood (fills every pit so water can always run to the map edge)
function fillPits(H, n) {
  const F = Float32Array.from(H), done = new Uint8Array(n * n), heap = [], key = c => F[c];
  const push = c => { heap.push(c); let k = heap.length - 1; while (k) { const p = (k - 1) >> 1; if (key(heap[p]) <= key(heap[k])) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const a = 2 * k + 1, b = a + 1; let m = k; if (a < heap.length && key(heap[a]) < key(heap[m])) m = a; if (b < heap.length && key(heap[b]) < key(heap[m])) m = b; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
  for (let i = 0; i < n; i++) for (const c of [i, (n - 1) * n + i, i * n, i * n + n - 1]) if (!done[c]) { done[c] = 1; push(c); }
  while (heap.length) {
    const c = pop(), i = c % n, j = (c - i) / n;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const a = i + dx, b = j + dz; if (a < 0 || b < 0 || a >= n || b >= n) continue; const q = b * n + a; if (done[q]) continue;
      done[q] = 1; F[q] = Math.max(F[q], F[c] + 1e-3); push(q);
    }
  }
  return F;
}
export function lakes(d, minDepth = 1) { // pits deeper than minDepth fill with still water
  const N = d.N, n = N + 1, F = fillPits(Float32Array.from(d.H), n); let k = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const c = j * N + i, lvl = Math.min(F[j * n + i], F[j * n + i + 1], F[(j + 1) * n + i], F[(j + 1) * n + i + 1]);
    if (lvl - cellH(d, i, j) > minDepth && lvl > (d.Sea ?? -Infinity)) { d.W[c] = R2(lvl - 0.3); k++; }
  }
  return k;
}
// a river along world points: bed sinks, banks ease, water fills; samples only run downhill
export function riverAlong(d, pts, width, depth, mat) {
  const n = d.N + 1, sm = [];
  for (let a = 0; a < pts.length - 1; a++) { const A = pts[a], B = pts[a + 1], L = Math.max(1, Math.round(Math.hypot(B.x - A.x, B.z - A.z) / 2)); for (let k = 0; k < L; k++) sm.push([lerp(A.x, B.x, k / L), lerp(A.z, B.z, k / L)]); }
  if (sm.length < 3) return 0;
  const hAt = (x, z) => { const gi = clamp(Math.round((x - d.Ox) / 4), 0, d.N), gj = clamp(Math.round((z - d.Oz) / 4), 0, d.N); return d.H[gj * n + gi]; };
  const ys = sm.map(([x, z]) => hAt(x, z));
  for (let k = 1; k < ys.length; k++) ys[k] = Math.min(ys[k], ys[k - 1]);
  const half = width / 2, bank = 8, R = half + bank, best = new Float32Array(n * n).fill(1e9), at = new Int32Array(n * n);
  sm.forEach(([x, z], k) => {
    const i0 = Math.max(0, Math.floor((x - R - d.Ox) / 4)), i1 = Math.min(d.N, Math.ceil((x + R - d.Ox) / 4)), j0 = Math.max(0, Math.floor((z - R - d.Oz) / 4)), j1 = Math.min(d.N, Math.ceil((z + R - d.Oz) / 4));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const q = j * n + i, dd = Math.hypot(d.Ox + i * 4 - x, d.Oz + j * 4 - z); if (dd < best[q]) { best[q] = dd; at[q] = k; } }
  });
  const wide = 1 + Math.min(1, sm.length / 400); // rivers grow a little wider downstream
  for (let q = 0; q < n * n; q++) {
    const dist = best[q]; if (dist > R * wide) continue; const hw = half * (1 + (wide - 1) * at[q] / sm.length);
    const tgt = ys[at[q]] - depth * (dist < hw ? 1 - (dist / hw) ** 2 * 0.6 : 0.4 * Math.max(0, 1 - (dist - hw) / bank)), w = dist <= hw ? 1 : 1 - sstep(0, 1, (dist - hw) / bank);
    d.H[q] = R2(Math.min(d.H[q], lerp(d.H[q], tgt, w)));
  }
  for (let j = 0; j < d.N; j++) for (let i = 0; i < d.N; i++) {
    const q = j * n + i, dist = Math.min(best[q], best[q + 1], best[q + n], best[q + n + 1]); if (dist > half + 2) continue;
    const c = j * d.N + i, k = at[q]; d.M[c] = mi(mat); if (dist <= half + 1) d.W[c] = R2(Math.max(d.W[c] ?? -Infinity, ys[k] - depth * 0.25));
  }
  return sm.length;
}
export function rivers(d, count, width, depth, mat, seed) {
  if (!count) return 0;
  const n = d.N + 1, F = fillPits(Float32Array.from(d.H), n), r = rng(seed + 99), owner = new Int16Array(n * n), sea = d.Sea ?? -Infinity;
  let lo = Infinity, hi = -Infinity; for (const h of d.H) { lo = Math.min(lo, h); hi = Math.max(hi, h); }
  let made = 0; const starts = [];
  for (let t = 0; t < 600 && made < count; t++) {
    const i = 6 + Math.floor(r() * (n - 12)), j = 6 + Math.floor(r() * (n - 12)), c = j * n + i;
    if (d.H[c] < lerp(Math.max(lo, sea), hi, 0.45) || owner[c] || starts.some(([a, b]) => Math.hypot(a - i, b - j) < n / 5)) continue;
    const path = [c]; let p = c;
    for (let s = 0; s < n * 4; s++) {
      const pi = p % n, pj = (p - pi) / n; let q = -1, qh = F[p];
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const a = pi + dx, b = pj + dz; if ((dx || dz) && a >= 0 && b >= 0 && a < n && b < n && F[b * n + a] < qh) { qh = F[b * n + a]; q = b * n + a; } }
      if (q < 0) break; p = q; path.push(p);
      if (owner[p] || d.H[p] < sea - 0.5 || p % n === 0 || p % n === n - 1 || p < n || p >= n * (n - 1)) break;
    }
    if (path.length < 14) continue;
    made++; starts.push([i, j]); for (const q of path) owner[q] = made;
    const pts = path.map(q => ({ x: d.Ox + (q % n) * 4, z: d.Oz + Math.floor(q / n) * 4 }));
    for (let k = 2; k < pts.length - 2; k++) { pts[k].x = (pts[k - 1].x + pts[k].x * 2 + pts[k + 1].x) / 4; pts[k].z = (pts[k - 1].z + pts[k].z * 2 + pts[k + 1].z) / 4; } // ease the grid zig-zag
    riverAlong(d, pts, width, depth, mat);
  }
  return made;
}

// ---- wetness: 1 at the water, fading over ~30 studs (plant logic + wet ground)
let wetCache = null;
export function wetness(d) {
  if (wetCache && wetCache.H === d.H && wetCache.W === d.W && wetCache.Sea === d.Sea && wetCache.N === d.N) return wetCache.v;
  const N = d.N, D = new Float32Array(N * N).fill(1e9), nz = makeNoise(5);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const c = j * N + i; if (waterTop(d, c) > cellH(d, i, j) - 1) D[c] = 0; }
  const pass = (i, j, di, dj, w) => { const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < N && b < N) D[j * N + i] = Math.min(D[j * N + i], D[b * N + a] + w); };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { pass(i, j, -1, 0, 1); pass(i, j, 0, -1, 1); pass(i, j, -1, -1, 1.41); pass(i, j, 1, -1, 1.41); }
  for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) { pass(i, j, 1, 0, 1); pass(i, j, 0, 1, 1); pass(i, j, 1, 1, 1.41); pass(i, j, -1, 1, 1.41); }
  const v = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const c = j * N + i; v[c] = clamp(Math.exp(-D[c] / 7) + 0.12 * nz(i / 10, j / 10), 0, 1); }
  wetCache = { H: d.H, W: d.W, Sea: d.Sea, N, v }; return v;
}

// ---- ground paint in layers: steep (strata bands), shore, high (snow / lava), wet, patches
export const PAINT = { top: 'Grass', alt: 'LeafyGrass', steep: 'Rock', steep2: null, strata: 6, steepAt: 38, shore: 'Sand', high: null, highAt: 0.7, wetMat: null, patch: 0.55 };
export function paintLayers(d, P, region) {
  P = { ...PAINT, ...P }; const N = d.N, wet = wetness(d), nz = makeNoise(77);
  let lo = Infinity, hi = -Infinity; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const h = cellH(d, i, j); lo = Math.min(lo, h); hi = Math.max(hi, h); }
  const base = Math.max(lo, d.Sea ?? lo), highAt = lerp(base, hi, P.highAt);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    if (region && !region(i, j)) continue;
    const c = j * N + i, h = cellH(d, i, j), s = slopeAt(d, i, j), w = waterTop(d, c), q = nz(i / 7, j / 7), q2 = nz(i / 3 + 40, j / 3);
    let m;
    if (s > P.steepAt + q * 6) m = P.steep2 && Math.floor((h + q2 * 1.5) / P.strata) % 2 ? P.steep2 : P.steep;
    else if (h < w + 1.6 + q) m = P.shore;
    else if (P.high && h > highAt + q * 8) m = s > P.steepAt * 0.75 ? P.steep : P.high;
    else if (P.wetMat && wet[c] > 0.72 && s < 20) m = P.wetMat;
    else m = q2 * 0.5 + q * 0.5 + 0.5 > P.patch ? P.alt : P.top;
    d.M[c] = mi(m);
  }
}

// ---- presets: generator + paint + water look + Roblox material colours + ecosystem (decor.js makers by role)
// eco roles: tree (forest that spreads), under (round trees), shade (wet, under trees), shore (at the water), water (on it), scree (steep), open (meadows)
const W = (Color, Transparency = 0.3, WaveSize = 0.15, WaveSpeed = 10, Reflectance = 1) => ({ Color, Transparency, Reflectance, WaveSize, WaveSpeed });
export const PRESETS = {
  MEADOW: { gen: { base: 'rolling', height: 34, scale: 170, warp: 0.35, curve: 1.4, sea: 0.2, lakes: true, rivers: 2, drops: 25000 }, paint: { wetMat: 'LeafyGrass' }, water: W([40, 110, 130]),
    colors: {}, leaves: [[75, 151, 75], [92, 140, 60], [60, 120, 55]], eco: [['OAK', 'tree', 1], ['BIRCH', 'tree', 0.4], ['BUSH', 'under', 1], ['FLOWERS', 'open', 2.5], ['GRASS TUFT', 'open', 2], ['REEDS', 'shore', 1.5], ['LILY PADS', 'water', 0.6], ['BOULDER', 'scree', 0.5]] },
  HIGHLANDS: { gen: { base: 'mixed', height: 110, scale: 170, warp: 0.65, curve: 1.4, terraces: 6, tsharp: 2.2, sea: 0.12, rivers: 3, rdepth: 5, drops: 60000, erode: 0.6, thermal: 2, talus: 45 },
    paint: { top: 'Grass', alt: 'LeafyGrass', steep: 'Slate', steep2: 'Rock', strata: 7, steepAt: 34, shore: 'Ground', wetMat: 'Mud' }, water: W([18, 52, 62], 0.2, 0.1, 6),
    colors: { Grass: [74, 104, 60], LeafyGrass: [82, 112, 62], Slate: [72, 78, 84], Rock: [96, 98, 100], Ground: [86, 74, 56] }, leaves: [[52, 84, 56], [64, 96, 58], [44, 72, 52]],
    eco: [['PINE', 'tree', 1], ['DEAD TREE', 'tree', 0.15], ['BUSH', 'under', 0.6], ['FERN', 'shade', 1.2], ['SPIRE', 'scree', 0.4], ['BOULDER', 'scree', 0.8], ['GRASS TUFT', 'open', 2], ['REEDS', 'shore', 1]] },
  ALPINE: { gen: { base: 'ridged', height: 150, scale: 270, warp: 0.4, curve: 1.9, sea: null, lakes: true, rivers: 2, drops: 80000, thermal: 3, talus: 42 }, paint: { steep: 'Rock', steep2: 'Slate', high: 'Snow', highAt: 0.6, shore: 'Ground' }, water: W([60, 130, 160], 0.4),
    colors: {}, leaves: [[44, 92, 70], [52, 100, 78]], eco: [['PINE', 'tree', 1.2], ['BOULDER', 'scree', 1], ['PEBBLES', 'scree', 1], ['FLOWERS', 'open', 1], ['GRASS TUFT', 'open', 2]] },
  SNOW: { gen: { base: 'ridged', height: 70, scale: 200, warp: 0.3, curve: 1.3, sea: null, lakes: true, drops: 20000, thermal: 2 }, paint: { top: 'Snow', alt: 'Snow', steep: 'Rock', shore: 'Glacier', high: 'Snow' }, water: W([120, 170, 200], 0.5, 0.05, 4),
    colors: {}, leaves: [[214, 228, 236], [44, 92, 70]], eco: [['SNOWY PINE', 'tree', 1.1], ['BOULDER', 'scree', 0.6], ['CRYSTALS', 'scree', 0.1]] },
  DUNES: { gen: { base: 'dunes', height: 30, scale: 120, warp: 0.2, curve: 1.1, sea: null, oct: 4 }, paint: { top: 'Sand', alt: 'Sand', steep: 'Sandstone', steepAt: 42, shore: 'Sand' }, water: W([50, 150, 150]),
    colors: { Sand: [208, 176, 120], Sandstone: [184, 120, 80] }, leaves: [[88, 130, 60]], eco: [['CACTUS', 'open', 0.5], ['DEAD BUSH', 'open', 0.6], ['BOULDER', 'scree', 0.4], ['PALM', 'shore', 0.8]] },
  CANYON: { gen: { base: 'canyon', height: 80, scale: 210, warp: 0.4, curve: 1, terraces: 7, tsharp: 4, sea: null, rivers: 1, rdepth: 3 }, paint: { top: 'Ground', alt: 'Sand', steep: 'Sandstone', steep2: 'Limestone', strata: 5, steepAt: 30, shore: 'Sand', patch: 0.75 }, water: W([60, 120, 110]),
    colors: { Ground: [168, 104, 64], Sandstone: [176, 92, 58], Limestone: [214, 160, 116], Sand: [200, 150, 100] }, leaves: [[96, 120, 60]], eco: [['CACTUS', 'open', 0.4], ['DEAD TREE', 'open', 0.15], ['DEAD BUSH', 'open', 0.6], ['BOULDER', 'scree', 0.6], ['SPIRE', 'open', 0.08]] },
  MESA: { gen: { base: 'billow', height: 60, scale: 180, warp: 0.5, curve: 1, terraces: 4, tsharp: 6, plateau: 0.75, sea: null }, paint: { top: 'Ground', alt: 'Grass', steep: 'Sandstone', steep2: 'Rock', strata: 4, steepAt: 32, shore: 'Sand', patch: 0.62 }, water: W([60, 120, 110]),
    colors: { Ground: [150, 110, 70], Grass: [128, 136, 70], Sandstone: [168, 98, 64] }, leaves: [[110, 130, 60]], eco: [['DEAD BUSH', 'open', 1], ['BOULDER', 'scree', 0.6], ['CACTUS', 'open', 0.3], ['OAK', 'tree', 0.1]] },
  VOLCANIC: { gen: { base: 'ridged', mask: 'volcano', height: 120, scale: 160, warp: 0.3, curve: 1.2, sea: 0.08, drops: 40000, thermal: 2 }, paint: { top: 'Basalt', alt: 'Rock', steep: 'Basalt', steep2: 'Slate', shore: 'Basalt', high: 'CrackedLava', highAt: 0.78 }, water: W([40, 60, 70], 0.2),
    colors: { Rock: [60, 58, 60], CrackedLava: [255, 110, 40] }, leaves: [[60, 70, 50]], eco: [['DEAD TREE', 'open', 0.2], ['SPIRE', 'scree', 0.5], ['CRYSTALS', 'scree', 0.15], ['BOULDER', 'open', 0.5]] },
  ISLANDS: { gen: { base: 'rolling', mask: 'island', height: 55, scale: 140, warp: 0.4, curve: 1.3, sea: 0.3, drops: 25000, rivers: 1 }, paint: { shore: 'Sand', steep: 'Rock', wetMat: 'LeafyGrass' }, water: W([30, 170, 180], 0.6, 0.25, 14),
    colors: { Sand: [226, 206, 150], Grass: [86, 160, 70] }, leaves: [[60, 160, 70], [80, 170, 60]], eco: [['PALM', 'shore', 1.4], ['JUNGLE TREE', 'tree', 0.8], ['FERN', 'shade', 1.2], ['BUSH', 'under', 0.8], ['FLOWERS', 'open', 1], ['BOULDER', 'scree', 0.4]] },
  ARCHIPELAGO: { gen: { base: 'rolling', mask: 'archipelago', height: 40, scale: 120, warp: 0.5, curve: 1.2, sea: 0.3, drops: 20000 }, paint: { shore: 'Sand', steep: 'Rock' }, water: W([30, 160, 190], 0.6, 0.25, 14),
    colors: { Sand: [226, 206, 150] }, leaves: [[60, 160, 70], [80, 170, 60]], eco: [['PALM', 'shore', 1.5], ['BUSH', 'under', 1], ['FERN', 'shade', 1], ['FLOWERS', 'open', 1], ['BOULDER', 'scree', 0.4]] },
  SWAMP: { gen: { base: 'rolling', height: 10, scale: 90, warp: 0.6, curve: 1, sea: 0.45, lakes: true, oct: 4 }, paint: { top: 'LeafyGrass', alt: 'Mud', shore: 'Mud', wetMat: 'Mud', steep: 'Ground', patch: 0.6 }, water: W([60, 76, 44], 0.12, 0.04, 3, 0.4),
    colors: { LeafyGrass: [80, 100, 56], Mud: [60, 52, 38] }, leaves: [[70, 92, 50], [86, 98, 52], [60, 80, 44]], eco: [['WILLOW', 'tree', 0.8], ['DEAD TREE', 'tree', 0.2], ['REEDS', 'shore', 3], ['LILY PADS', 'water', 1.5], ['MUSHROOMS', 'shade', 1.5], ['FERN', 'shade', 1], ['LOG', 'open', 0.3]] },
  AUTUMN: { gen: { base: 'rolling', height: 32, scale: 160, warp: 0.4, curve: 1.3, sea: 0.18, rivers: 2, lakes: true, drops: 25000 }, paint: { wetMat: 'Ground' }, water: W([40, 100, 110]),
    colors: { Grass: [130, 132, 70], LeafyGrass: [146, 120, 64] }, leaves: [[214, 120, 40], [196, 72, 38], [228, 178, 60], [160, 96, 40]],
    eco: [['OAK', 'tree', 1.1], ['BIRCH', 'tree', 0.5], ['BUSH', 'under', 0.8], ['MUSHROOMS', 'shade', 0.6], ['STUMP', 'open', 0.2], ['LOG', 'open', 0.2], ['REEDS', 'shore', 1]] },
  'BLOCKY HILLS': { style: { Style: 'blocky', Step: 4, Cap: { t: 1, side: 'Ground' } }, gen: { base: 'rolling', height: 44, scale: 150, warp: 0.4, curve: 1.4, terraces: 5, tsharp: 3, sea: 0.08, rivers: 1, rdepth: 4 }, paint: { steep: 'Rock' }, water: W([40, 120, 150]),
    colors: { Grass: [96, 168, 72], Ground: [120, 88, 60] }, leaves: [[80, 170, 70], [100, 180, 60]], eco: [['BLOCK OAK', 'tree', 1], ['BLOCK PINE', 'tree', 0.4], ['BUSH', 'under', 0.8], ['FLOWERS', 'open', 1.5], ['BOULDER', 'scree', 0.6]] },
  'BLOCKY ISLE': { style: { Style: 'blocky', Step: 2, Cap: { t: 1, side: 'Sand' } }, gen: { base: 'rolling', mask: 'island', height: 40, scale: 120, warp: 0.3, curve: 1.3, sea: 0.3, terraces: 4, tsharp: 4 }, paint: { shore: 'Sand' }, water: W([40, 170, 190], 0.5),
    colors: { Grass: [96, 176, 72], Sand: [232, 208, 150] }, leaves: [[80, 180, 70]], eco: [['PALM', 'shore', 1.2], ['BLOCK OAK', 'tree', 0.6], ['BUSH', 'under', 0.8], ['FLOWERS', 'open', 1]] },
};
// more VOXEL presets: a smooth preset's world built as stepped columns with a top layer
for (const [name, from, Step, side] of [['VOXEL PEAKS', 'HIGHLANDS', 4, 'Rock'], ['VOXEL CANYON', 'CANYON', 4, 'Sandstone'], ['VOXEL SNOW', 'SNOW', 2, 'Rock'], ['VOXEL SWAMP', 'SWAMP', 1, 'Mud'], ['VOXEL VOLCANO', 'VOLCANIC', 4, 'Basalt']])
  PRESETS[name] = { ...PRESETS[from], style: { Style: 'blocky', Step, Cap: { t: 1, side } } };
export const presetKind = name => (PRESETS[name]?.style?.Style === 'blocky' ? 'voxel' : 'smooth');
export const leavesOf = name => PRESETS[name]?.leaves;

// the whole pipeline: a fresh terrain data object. keep = old data (Style / Step / Cap / Grass / Caves carry over unless the preset sets them)
export function runGen(N, name, g, seed, keep) {
  const P = PRESETS[name] || PRESETS.MEADOW; g = { ...GEN, ...g };
  const d = newData(N), n = N + 1;
  if (keep) for (const k of ['Style', 'Step', 'Cap', 'Grass', 'Bloxy']) if (keep[k] != null) d[k] = structuredClone(keep[k]);
  if (P.style && !keep?.styleSet) Object.assign(d, structuredClone(P.style));
  const H = heights(N, g, seed);
  if (g.thermal) thermal(H, n, g.thermal * 8, g.talus);
  if (g.drops) hydraulic(H, n, Math.round(g.drops * (N / 128) ** 2), g.erode, seed);
  let lo = Infinity; for (const h of H) lo = Math.min(lo, h);
  d.Base = Math.min(-16, Math.floor((lo - 8) / 4) * 4);
  d.H = Array.from(H, h => R2(clamp(h, d.Base + 0.5, d.Base + 1000)));
  d.Sea = g.sea == null ? null : 0;
  if (g.lakes) lakes(d);
  rivers(d, g.rivers, g.rwidth, g.rdepth, P.paint.shore === 'Sand' ? 'Sand' : 'Ground', seed);
  paintLayers(d, P.paint);
  d.Gen = { ...g, seed }; d.Biome = name; d.Water = structuredClone(P.water); d.MatColors = structuredClone(P.colors);
  return d;
}
export function surprise(r = Math.random) { // a random preset with its knobs nudged
  const names = Object.keys(PRESETS), name = names[Math.floor(r() * names.length)], g = { ...GEN, ...PRESETS[name].gen };
  if (r() < 0.4) g.mask = MASKS[Math.floor(r() * MASKS.length)];
  g.height = Math.round(g.height * (0.7 + r() * 0.7)); g.scale = Math.round(g.scale * (0.7 + r() * 0.6)); g.warp = R2(clamp(g.warp + (r() - 0.5) * 0.6, 0, 1.2));
  if (r() < 0.3) g.terraces = 3 + Math.floor(r() * 6);
  if (r() < 0.3) g.rivers = 1 + Math.floor(r() * 3);
  return { name, g, seed: 1 + Math.floor(r() * 1e6) };
}

export function genSelfTest() {
  const ok = (c, m) => { if (!c) throw new Error('terragen selfTest: ' + m); };
  const nz = makeNoise(3); let mn = 9, mx = -9; for (let i = 0; i < 2000; i++) { const v = nz(i * 0.37, i * 0.11); mn = Math.min(mn, v); mx = Math.max(mx, v); }
  ok(mn > -1.6 && mx < 1.6 && mx - mn > 0.8, 'noise range');
  ok(makeNoise(3)(1.3, 2.7) === nz(1.3, 2.7), 'noise is seeded');
  for (const b of BASES) for (const m of MASKS) { const H = heights(16, { ...GEN, base: b, mask: m }, 4); ok(H.every(Number.isFinite), `finite ${b}/${m}`); }
  const H = heights(32, { ...GEN, height: 60 }, 9), before = H.slice(); hydraulic(H, 33, 3000, 0.5, 1);
  ok(H.every(Number.isFinite) && H.some((v, i) => Math.abs(v - before[i]) > 0.01), 'erosion changes the ground');
  const d = newData(16); for (let j = 0; j <= 16; j++) for (let i = 0; i <= 16; i++) d.H[j * 17 + i] = Math.hypot(i - 8, j - 8) * 1.5; // a bowl
  ok(lakes(d) > 0 && d.W[8 * 16 + 8] > cellH(d, 8, 8), 'a pit fills with a lake');
  const w = wetness(d); ok(w[8 * 16 + 8] > 0.8 && w[0] < w[8 * 16 + 8], 'wet near water');
  const e = newData(32); for (let j = 0; j <= 32; j++) for (let i = 0; i <= 32; i++) e.H[j * 33 + i] = 40 - i; // a slope down to +X
  ok(rivers(e, 1, 8, 3, 'Sand', 2) === 1 && e.W.some(v => v != null), 'a river runs downhill');
  for (const k of Object.keys(PRESETS)) { const t = runGen(16, k, PRESETS[k].gen, 5); ok(t.H.length === 289 && t.H.every(Number.isFinite) && t.M.every(m => m >= 0), 'preset ' + k); }
  return 'terragen selfTest ok';
}
