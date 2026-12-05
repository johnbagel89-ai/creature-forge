// Building maths for the P1 tools. Pure: no doc writes.
// Ported from UltiBuild (Tiles, WindowGrid, Cut, Join); BEVEL, ROOF and MIRROR are new here.
// A frame F = { p, X, Y, Z (THREE.Vector3, world), s: [x, y, z] size, n: node }.
// A piece = { Shape, Size, CFrame }, ready for doc.add.
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const R4 = x => Math.round(x * 1e4) / 1e4, R6 = x => Math.round(x * 1e6) / 1e6;
const EPS = 1e-3;

export function frameOf(n) {
  const { p, r } = n.props.CFrame;
  return { p: V(p[0], p[1], p[2]), X: V(r[0], r[3], r[6]), Y: V(r[1], r[4], r[7]), Z: V(r[2], r[5], r[8]), s: n.props.Size.slice(), n };
}
export const frameOfPiece = q => frameOf({ props: { CFrame: q.CFrame, Size: q.Size } });
export const cf = (p, X, Y, Z) => ({ p: [p.x, p.y, p.z].map(R4), r: [X.x, Y.x, Z.x, X.y, Y.y, Z.y, X.z, Y.z, Z.z].map(R6) });
export const piece = (Shape, Size, CFrame) => ({ Shape, Size: Size.map(R4), CFrame });
export const axesOf = F => [F.X, F.Y, F.Z];
export const toWorld = (F, q) => F.p.clone().addScaledVector(F.X, q.x).addScaledVector(F.Y, q.y).addScaledVector(F.Z, q.z);
const dirWorld = (F, a) => V().addScaledVector(F.X, a.x).addScaledVector(F.Y, a.y).addScaledVector(F.Z, a.z);

// Raw pieces are built in a frame's local space ({ Shape, size, c, X, Y, Z }); place() turns them into world pieces.
export function place(F, q) {
  return F ? piece(q.Shape, q.size, cf(toWorld(F, q.c), dirWorld(F, q.X), dirWorld(F, q.Y), dirWorld(F, q.Z))) : piece(q.Shape, q.size, cf(q.c, q.X, q.Y, q.Z));
}
export const box = (size, c, X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1)) => ({ Shape: 'Block', size, c, X, Y, Z });
// Right-triangle prism: right angle at R, legs to P1 and P2, `len` long across them (UltiBuild Join.wedge).
// Roblox wedge: the right angle sits at local (y = -h/2, z = +l/2); +Y and -Z are its legs.
export function wedge(R, P1, P2, len) {
  const v1 = P1.clone().sub(R), v2 = P2.clone().sub(R), h = v1.length(), l = v2.length();
  if (h < 0.01 || l < 0.01 || len < 0.01) return null;
  const Y = v1.clone().divideScalar(h), Z = v2.clone().divideScalar(-l);
  return { Shape: 'Wedge', size: [len, h, l], c: R.clone().addScaledVector(v1, 0.5).addScaledVector(v2, 0.5), X: Y.clone().cross(Z), Y, Z };
}
// CornerWedge filling "height <= min(depth in from face A, depth in from face B)".
// nA and nB are the outward normals of those faces. Roblox CornerWedge: apex over local (+X, -Z).
function corner(c, nA, nB, Y, a, h, b) {
  if (a < 0.01 || h < 0.01 || b < 0.01) return null;
  let X = nA.clone().negate(), Z = nB.clone();
  if (X.clone().cross(Y).dot(Z) < 0) { X = nB.clone().negate(); Z = nA.clone(); [a, b] = [b, a]; }
  return { Shape: 'CornerWedge', size: [a, h, b], c, X, Y, Z };
}

// ---- TILE layout (UltiBuild Tiles.layout). A face is U x V, centred on (0, 0); the pattern is centred too.
// Returns [cu, cv, su, sv, shade]: tile centre, tile size (gap removed), shade 0/1 (checker).
export function tileLayout(U, Vv, size, gap, pattern) {
  const out = [], rows = Math.ceil(Vv / size - 1e-6), v0 = -rows * size / 2;
  for (let r = 0; r < rows; r++) {
    const a0 = Math.max(v0 + r * size, -Vv / 2), a1 = Math.min(v0 + (r + 1) * size, Vv / 2);
    const shift = pattern === 'brick' && r % 2 === 1 ? size / 2 : 0, cols = Math.ceil(U / size - 1e-6), u0 = -cols * size / 2 + shift;
    for (let c = -1; c <= cols; c++) { // one spare column each side covers the brick shift; clipping trims them
      const b0 = Math.max(u0 + c * size, -U / 2), b1 = Math.min(u0 + (c + 1) * size, U / 2), su = b1 - b0 - gap, sv = a1 - a0 - gap;
      if (su > 0.05 && sv > 0.05) out.push([(b0 + b1) / 2, (a0 + a1) / 2, su, sv, pattern === 'checker' ? ((r + c) % 2 + 2) % 2 : 0]);
    }
  }
  return out;
}

// ---- WINDOW grid (UltiBuild WindowGrid.layout). cols / rows 0 = AUTO. fit = scale windows to fill the wall.
export function windowGrid(U, Vv, w, h, cols, rows, spacing, margin, fit) {
  const aU = U - 2 * margin, aV = Vv - 2 * margin;
  if (aU <= 0.05 || aV <= 0.05 || w <= 0 || h <= 0) return null;
  const count = (avail, size) => Math.max(0, Math.floor((avail + spacing + 1e-6) / (size + spacing)));
  const c = cols > 0 ? cols : count(aU, w), r = rows > 0 ? rows : count(aV, h);
  if (c < 1 || r < 1) return null;
  let scale = 1;
  if (fit) scale = Math.min((aU - (c - 1) * spacing) / c / w, (aV - (r - 1) * spacing) / r / h);
  else if (c * w + (c - 1) * spacing > aU + 1e-6 || r * h + (r - 1) * spacing > aV + 1e-6) return null;
  if (scale <= 0) return null;
  const sw = w * scale, sh = h * scale, tU = c * sw + (c - 1) * spacing, tV = r * sh + (r - 1) * spacing, cells = [];
  for (let i = 0; i < c; i++) for (let j = 0; j < r; j++) cells.push([-tU / 2 + sw / 2 + i * (sw + spacing), -tV / 2 + sh / 2 + j * (sh + spacing)]);
  return { cols: c, rows: r, scale, cells, w: sw, h: sh };
}

// ---- CUT (UltiBuild Cut.split). Boxes { lo: [3], hi: [3] } in the solid's local space.
const ORDERS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
const overlaps = (a, b) => [0, 1, 2].every(i => !(a.hi[i] <= b.lo[i] + EPS || b.hi[i] <= a.lo[i] + EPS));
// box minus hole -> boxes. Tries every slicing order, keeps the fewest pieces (ties: biggest smallest piece), so a doorway = left / right / top.
export function cutSplit(bx, hole) {
  if (!overlaps(bx, hole)) return [bx];
  let best, bestScore;
  for (const order of ORDERS) {
    const out = []; let rest = { lo: bx.lo.slice(), hi: bx.hi.slice() };
    for (const i of order) {
      const hlo = Math.max(hole.lo[i], rest.lo[i]), hhi = Math.min(hole.hi[i], rest.hi[i]);
      if (hlo - rest.lo[i] > EPS) { const hi = rest.hi.slice(); hi[i] = hlo; out.push({ lo: rest.lo.slice(), hi }); }
      if (rest.hi[i] - hhi > EPS) { const lo = rest.lo.slice(); lo[i] = hhi; out.push({ lo, hi: rest.hi.slice() }); }
      rest = { lo: rest.lo.slice(), hi: rest.hi.slice() }; rest.lo[i] = hlo; rest.hi[i] = hhi; // what is left is inside the hole
    }
    const smallest = out.length ? Math.min(...out.map(b => (b.hi[0] - b.lo[0]) * (b.hi[1] - b.lo[1]) * (b.hi[2] - b.lo[2]))) : 0;
    const score = out.length * 1e9 - smallest;
    if (bestScore === undefined || score < bestScore) { best = out; bestScore = score; }
  }
  return best;
}
// The hole part's box in the solid's local space, or null when the hole is turned against the solid.
export function holeBox(S, H) {
  const sa = axesOf(S);
  for (const a of axesOf(H)) if (!sa.some(b => Math.abs(Math.abs(a.dot(b)) - 1) < 1e-3)) return null;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    const w = toWorld(H, V(x * H.s[0] / 2, y * H.s[1] / 2, z * H.s[2] / 2)).sub(S.p), l = [w.dot(S.X), w.dot(S.Y), w.dot(S.Z)];
    for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], l[i]); hi[i] = Math.max(hi[i], l[i]); }
  }
  return { lo, hi };
}
// The solid's box with every hole removed, as world pieces (blocks with the solid's rotation).
export function cutPieces(S, holes) {
  let boxes = [{ lo: S.s.map(v => -v / 2), hi: S.s.map(v => v / 2) }];
  for (const h of holes) boxes = boxes.flatMap(b => cutSplit(b, h));
  return boxes.map(b => place(S, box(b.hi.map((v, i) => v - b.lo[i]), V(...b.lo.map((v, i) => (v + b.hi[i]) / 2)))));
}

// ---- JOIN (UltiBuild Join.plan). Parallel faces = FILL; a corner = WEDGE (both end at the inside corner,
// 2 wedges fill the outside: seamless, any angle) or OUTER (both stretch to the outside corner).
export function faceAxis(F, n) { const a = axesOf(F); for (let i = 0; i < 3; i++) if (Math.abs(a[i].dot(n)) > 0.99) return i; return -1; }
const extentAlong = (F, d) => Math.abs(d.dot(F.X)) * F.s[0] + Math.abs(d.dot(F.Y)) * F.s[1] + Math.abs(d.dot(F.Z)) * F.s[2];
const faceCenter = (F, n) => F.p.clone().addScaledVector(n, extentAlong(F, n) / 2);
function grow(F, n, g) { // grow by g along face normal n; the opposite face stays put
  const i = faceAxis(F, n); g = Math.max(g, 0.05 - F.s[i]);
  const s = F.s.slice(); s[i] += g;
  return { F, Size: s.map(R4), CFrame: cf(F.p.clone().addScaledVector(n, g / 2), F.X, F.Y, F.Z) };
}
export function joinPlan(A, nA, B, nB, mode) {
  if (A.n && A.n === B.n) return { err: 'Pick a face on a different part' };
  if (faceAxis(A, nA) < 0 || faceAxis(B, nB) < 0) return { err: 'Pick flat faces of block parts' };
  const cA = faceCenter(A, nA), cB = faceCenter(B, nB), cross = nA.clone().cross(nB);
  if (cross.length() < 0.02) return { kind: 'fill', resize: [grow(A, nA, cB.clone().sub(cA).dot(nA))], wedges: [] };
  const e = cross.normalize(), cB2 = cB.clone().addScaledVector(e, -cB.clone().sub(cA).dot(e));
  const wA = e.clone().cross(nA), wB = e.clone().cross(nB), hA = extentAlong(A, wA) / 2, hB = extentAlong(B, wB) / 2, c = nA.dot(nB);
  const hits = []; // the 4 places where a long side of A meets a long side of B
  for (const sa of [1, -1]) for (const sb of [1, -1]) {
    const D = cB2.clone().addScaledVector(wB, sb * hB).sub(cA.clone().addScaledVector(wA, sa * hA));
    const t = (D.dot(nA) - c * D.dot(nB)) / (1 - c * c), s = t * c - D.dot(nB);
    hits.push({ t, s, sa, sb, p: cA.clone().addScaledVector(wA, sa * hA).addScaledVector(nA, t) });
  }
  hits.sort((x, y) => x.t + x.s - (y.t + y.s));
  const inner = hits[0], outer = hits[3];
  if (mode === 'outer') return { kind: 'outer', resize: [grow(A, nA, outer.t), grow(B, nB, outer.s)], wedges: [] };
  const len = Math.min(extentAlong(A, e), extentAlong(B, e));
  const Ao = cA.clone().addScaledVector(wA, outer.sa * hA).addScaledVector(nA, inner.t);
  const Bo = cB2.clone().addScaledVector(wB, outer.sb * hB).addScaledVector(nB, inner.s);
  return { kind: 'wedge', resize: [grow(A, nA, inner.t), grow(B, nB, inner.s)], wedges: [Ao, Bo].map(R => wedge(R, inner.p, outer.p, len)).filter(Boolean).map(q => place(null, q)) };
}

// ---- BEVEL one block part. edges 'vertical' = the 4 edges along local Y; 'top' = the 4 edges round the +Y face.
// segs 1 = chamfer, more = rounded (quarter circle). Pieces fill the bevelled shape exactly (no overlaps).
// shortcut: one block part at a time, no 3-edge corners (ALL edges), no outline across several parts like UltiBuild's BEVEL; add if the owner needs it.
export function bevelPieces(F, w, segs, edges) {
  const [sx, sy, sz] = F.s, hx = sx / 2, hy = sy / 2, hz = sz / 2, out = [], up = V(0, 1, 0);
  w = Math.min(w, hx, hz, edges === 'top' ? sy : Infinity);
  const push = q => q && out.push(place(F, q));
  const B = (size, c) => { if (Math.min(...size) > 0.01) push(box(size, c)); };
  if (edges === 'vertical') {
    B([sx - 2 * w, sy, sz], V());
    for (const s of [-1, 1]) B([w, sy, sz - 2 * w], V(s * (hx - w / 2), 0, 0));
    for (const a of [-1, 1]) for (const b of [-1, 1]) { // corner fan round C; each arc chord is split at its middle into 2 right-angle wedges
      const C = V(a * (hx - w), 0, b * (hz - w)), P = k => { const t = k / segs * Math.PI / 2; return C.clone().add(V(a * w * Math.cos(t), 0, b * w * Math.sin(t))); };
      if (segs === 1) push(wedge(C, P(0), P(1), sy));
      else for (let k = 0; k < segs; k++) { const P0 = P(k), P1 = P(k + 1), M = P0.clone().add(P1).multiplyScalar(0.5); push(wedge(M, C, P0, sy)); push(wedge(M, C, P1, sy)); }
    }
    return out;
  }
  // top: a body below, then one band per segment: a slab + 4 edge wedges + 4 corner wedges
  B([sx, sy - w, sz], V(0, -hy + (sy - w) / 2, 0));
  const pts = []; for (let k = 0; k <= segs; k++) { const t = k / segs * Math.PI / 2; pts.push([w - w * Math.cos(t), w * Math.sin(t)]); } // [depth in, height]
  const sides = [[V(1, 0, 0), hx, sz], [V(-1, 0, 0), hx, sz], [V(0, 0, 1), hz, sx], [V(0, 0, -1), hz, sx]]; // outward normal, half depth, edge length
  for (let i = 0; i < segs; i++) {
    const [u0, ya] = pts[i], [u1, yb] = pts[i + 1], bh = yb - ya, du = u1 - u0, y = hy - w + ya;
    if (bh < 1e-4) continue;
    B([sx - 2 * u1, bh, sz - 2 * u1], V(0, y + bh / 2, 0));
    for (const [n, half, L] of sides) { const at = (d, yy) => n.clone().multiplyScalar(half - d).setY(yy); push(wedge(at(u1, y), at(u1, y + bh), at(u0, y), L - 2 * u1)); }
    for (const nA of [V(1, 0, 0), V(-1, 0, 0)]) for (const nB of [V(0, 0, 1), V(0, 0, -1)]) {
      const c = nA.clone().multiplyScalar(hx - (u0 + u1) / 2).add(nB.clone().multiplyScalar(hz - (u0 + u1) / 2)).setY(y + bh / 2);
      push(corner(c, nA, nB, up, du, bh, du));
    }
  }
  return out;
}

// ---- ROOF on the top face of footprint frame F. kind gable / hip / shed / flat, angle in degrees, overhang in studs.
// Solid roofs made of wedges; the ridge runs along the longer side.
export function roofPieces(F, kind, angle, over, thick = 1) {
  let X = F.X, Z = F.Z, W = F.s[0] + 2 * over, D = F.s[2] + 2 * over;
  if (D > W && kind !== 'shed') { [X, Z] = [F.Z, F.X.clone().negate()]; [W, D] = [D, W]; }
  const G = { p: F.p.clone().addScaledVector(F.Y, F.s[1] / 2), X, Y: F.Y, Z }, out = [], push = q => q && out.push(place(G, q));
  const tan = Math.tan(angle * Math.PI / 180), x = V(1, 0, 0), z = V(0, 0, 1), up = V(0, 1, 0);
  if (kind === 'flat') { push(box([W, thick, D], V(0, thick / 2, 0))); return out; }
  if (kind === 'shed') { const h = D * tan; push({ Shape: 'Wedge', size: [W, h, D], c: V(0, h / 2, 0), X: x, Y: up, Z: z }); return out; }
  const d = D / 2, h = d * tan, L = kind === 'hip' ? W - D : W;
  if (L > 0.01) {
    push({ Shape: 'Wedge', size: [L, h, d], c: V(0, h / 2, -d / 2), X: x, Y: up, Z: z });
    push({ Shape: 'Wedge', size: [L, h, d], c: V(0, h / 2, d / 2), X: x.clone().negate(), Y: up, Z: z.clone().negate() });
  }
  if (kind === 'hip') for (const a of [-1, 1]) for (const b of [-1, 1]) push(corner(V(a * (W / 2 - d / 2), h / 2, b * d / 2), V(a, 0, 0), V(0, 0, b), up, d, h, d));
  return out;
}

// ---- MIRROR a part through the plane (point o, unit normal m). Reflect, then flip the part's own X so it stays a
// proper rotation: exact for shapes symmetric across their X (block, wedge, cylinder, ball). A CornerWedge is turned and resized so it truly mirrors.
export function mirrorPart(props, o, m) {
  const F = frameOf({ props }), ref = v => v.clone().addScaledVector(m, -2 * v.dot(m));
  let X = ref(F.X).negate(), Y = ref(F.Y), Z = ref(F.Z), s = F.s.slice();
  if (props.Shape === 'CornerWedge') { [X, Z] = [Z.clone().negate(), X]; s = [s[2], s[1], s[0]]; }
  return { CFrame: cf(ref(F.p.clone().sub(o)).add(o), X, Y, Z), Size: s };
}

// ---- self-test (window.__map.selfTest()); throws on the first failure
export function selfTest() {
  const ok = (c, m) => { if (!c) throw new Error('build selfTest: ' + m); }, near = (a, b) => Math.abs(a - b) < 1e-3;
  const vol = ps => ps.reduce((s, q) => s + q.Size[0] * q.Size[1] * q.Size[2] * (q.Shape === 'Wedge' ? 0.5 : q.Shape === 'CornerWedge' ? 1 / 3 : 1), 0);
  const inside = (ps, F) => ps.every(q => { const G = frameOfPiece(q); for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) { const w = toWorld(G, V(x * G.s[0] / 2, y * G.s[1] / 2, z * G.s[2] / 2)).sub(F.p); if (Math.abs(w.dot(F.X)) > F.s[0] / 2 + 1e-3 || Math.abs(w.dot(F.Y)) > F.s[1] / 2 + 1e-3 || Math.abs(w.dot(F.Z)) > F.s[2] / 2 + 1e-3) return false; } return true; });
  const det = r => r[0] * (r[4] * r[8] - r[5] * r[7]) - r[1] * (r[3] * r[8] - r[5] * r[6]) + r[2] * (r[3] * r[7] - r[4] * r[6]);
  const proper = ps => ps.every(q => near(det(q.CFrame.r), 1));
  ok(tileLayout(4, 4, 2, 0, 'grid').length === 4, 'tiles 4x4');
  ok(near(tileLayout(7, 3, 2, 0, 'brick').reduce((s, t) => s + t[2] * t[3], 0), 21), 'brick covers the face');
  const g = windowGrid(20, 8, 3, 4, 0, 0, 2, 1, false); ok(g && g.cols === 4 && g.rows === 1, 'window auto count');
  ok(near(windowGrid(20, 8, 3, 4, 2, 1, 2, 1, true).scale, 1.5), 'window fit scale');
  const wall = { lo: [-4, 0, -0.5], hi: [4, 8, 0.5] };
  ok(cutSplit(wall, { lo: [-1, -1, -2], hi: [1, 5, 2] }).length === 3, 'doorway = 3');
  ok(cutSplit(wall, { lo: [-1, 3, -2], hi: [1, 5, 2] }).length === 4, 'window = 4');
  ok(cutSplit(wall, { lo: [-1, 3, -0.2], hi: [1, 5, 0.2] }).length === 6, 'pocket = 6');
  const F = frameOf({ props: { CFrame: { p: [3, 2, -1], r: [0, 0, 1, 0, 1, 0, -1, 0, 0] }, Size: [8, 4, 6] } }); // turned 90 degrees
  for (const segs of [1, 3]) for (const e of ['vertical', 'top']) { const ps = bevelPieces(F, 1, segs, e); ok(inside(ps, F) && proper(ps), `bevel ${e} ${segs} inside the part`); }
  ok(near(vol(bevelPieces(F, 1, 1, 'vertical')), 192 - 4 * 0.5 * 4), 'chamfer vertical volume');
  ok(Math.abs(vol(bevelPieces(F, 2, 4, 'vertical')) - (192 - 4 * (4 - 8 * Math.sin(Math.PI / 8)) * 4)) < 0.01, 'round vertical volume'); // each corner loses w^2 minus the fan of 4 chord triangles
  ok(near(vol(bevelPieces(F, 1, 1, 'top')), 8 * 6 * 3 + (8 * 6 * 1 - 14 * 1 + 4 / 3)), 'chamfer top volume');
  const R = frameOf({ props: { CFrame: { p: [0, 0, 0], r: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, Size: [8, 2, 6] } });
  ok(near(vol(roofPieces(R, 'gable', 45, 0)), 8 * 6 * 3 / 2), 'gable volume');
  ok(near(vol(roofPieces(R, 'hip', 45, 0)), 2 * 6 * 3 / 2 + 6 * 6 * 3 / 3), 'hip volume');
  ok(proper(roofPieces(R, 'hip', 30, 1)), 'roof frames proper');
  const A = frameOf({ props: { CFrame: { p: [0, 0, 0], r: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, Size: [2, 2, 2] } }), Bb = frameOf({ props: { CFrame: { p: [10, 0, 0], r: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, Size: [2, 2, 2] } });
  ok(near(joinPlan(A, V(1, 0, 0), Bb, V(-1, 0, 0), 'wedge').resize[0].Size[0], 10), 'join fill');
  const m = mirrorPart({ CFrame: { p: [3, 1, 0], r: [0, 0, 1, 0, 1, 0, -1, 0, 0] }, Size: [1, 2, 3], Shape: 'CornerWedge' }, V(), V(1, 0, 0));
  ok(near(m.CFrame.p[0], -3) && near(det(m.CFrame.r), 1), 'mirror');
  return 'build selfTest ok';
}
