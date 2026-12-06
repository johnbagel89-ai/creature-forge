// The 3D view: draws every part, Studio-style camera, picking, box select and the move / rotate / scale gizmo.
// shortcut: one mesh per part (shared geometry + material); fine to ~20k parts. Upgrade to chunked instancing + BVH for big maps (P2/P7).
import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { threeMaterial, texStuds, setEnv } from './materials.js';
import { PostFX } from './postfx.js';

// LIGHT panel settings (saved in this browser): time of day moves the sun, so normal + roughness maps show their detail
export const LIGHT_DEF = { time: 14, turn: 40, sun: 1, amb: 1, env: 0.45, exp: 1.05, fog: 0, sky: false, cycle: false, haze: [196, 210, 226] };
const SKY = { day: new THREE.Color(0x8fb8e8), dusk: new THREE.Color(0xe8946a), night: new THREE.Color(0x0b1230) };
const clamp01 = v => Math.max(0, Math.min(1, v));

const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);

// ---- geometry per (shape, size, texture scale), with box-projected UVs in studs
const geoCache = new Map(), edgeCache = new Map();
function planarUV(g, T) {
  const pos = g.attributes.position, uv = new Float32Array(pos.count * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
    n.subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)); const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    for (let k = 0; k < 3; k++) {
      const p = k === 0 ? a : k === 1 ? b : c;
      const [u, v] = ax >= ay && ax >= az ? [p.z, p.y] : ay >= az ? [p.x, p.z] : [p.x, p.y];
      uv[(i + k) * 2] = u / T; uv[(i + k) * 2 + 1] = v / T;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
function convex(verts, faces) { // faces: lists of vertex indices (tri or quad); winding fixed to face outward
  const cen = verts.reduce((s, v) => s.add(v), new THREE.Vector3()).multiplyScalar(1 / verts.length);
  const out = [];
  for (const f of faces) {
    const tris = f.length === 4 ? [[f[0], f[1], f[2]], [f[0], f[2], f[3]]] : [f];
    for (let [i, j, k] of tris) {
      const A = verts[i], B = verts[j], C = verts[k];
      const n = new THREE.Vector3().subVectors(B, A).cross(new THREE.Vector3().subVectors(C, A));
      const mid = A.clone().add(B).add(C).multiplyScalar(1 / 3).sub(cen);
      if (n.dot(mid) < 0) [j, k] = [k, j];
      for (const q of [i, j, k]) out.push(verts[q].x, verts[q].y, verts[q].z);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); return g;
}
export function geometry(shape, size, T) {
  const key = `${shape}|${size.join(',')}|${T}`;
  let g = geoCache.get(key); if (g) return g;
  const [x, y, z] = size, hx = x / 2, hy = y / 2, hz = z / 2;
  const A = new THREE.Vector3(-hx, -hy, -hz), B = new THREE.Vector3(hx, -hy, -hz), C = new THREE.Vector3(hx, -hy, hz), D = new THREE.Vector3(-hx, -hy, hz);
  if (shape === 'Ball') g = new THREE.SphereGeometry(Math.min(x, y, z) / 2, 24, 16);
  else if (shape === 'Cylinder') { const r = Math.min(y, z) / 2; g = new THREE.CylinderGeometry(r, r, x, 24); g.rotateZ(-Math.PI / 2); }
  else if (shape === 'Capsule') { const r = Math.min(y, z) / 2; g = new THREE.CapsuleGeometry(r, Math.max(0, x - 2 * r), 6, 16); g.rotateZ(-Math.PI / 2); }
  else if (shape === 'Wedge') { // Roblox wedge: high edge at the back (+Z), slope falls to the front (-Z) (probed in Studio)
    const E = new THREE.Vector3(-hx, hy, hz), F = new THREE.Vector3(hx, hy, hz);
    g = convex([A, B, C, D, E, F], [[0, 1, 2, 3], [3, 2, 5, 4], [0, 1, 5, 4], [0, 3, 4], [1, 2, 5]]);
  } else if (shape === 'CornerWedge') { // apex over the (+X, -Z) corner (probed in Studio)
    const P = new THREE.Vector3(hx, hy, -hz);
    g = convex([A, B, C, D, P], [[0, 1, 2, 3], [1, 2, 4], [0, 1, 4], [0, 3, 4], [3, 2, 4]]);
  } else g = new THREE.BoxGeometry(x, y, z);
  if (g.index) g = g.toNonIndexed();
  planarUV(g, T); g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere();
  geoCache.set(key, g); return g;
}
function edges(g) { let e = edgeCache.get(g.uuid); if (!e) { e = new THREE.EdgesGeometry(g, 25); edgeCache.set(g.uuid, e); } return e; }

export function cfToMatrix(cf, m = new THREE.Matrix4()) {
  const r = cf.r, p = cf.p;
  return m.set(r[0], r[1], r[2], p[0], r[3], r[4], r[5], p[1], r[6], r[7], r[8], p[2], 0, 0, 0, 1);
}
export function matrixToCF(m) {
  const e = m.elements; // column-major; strip any scale
  const sx = Math.hypot(e[0], e[1], e[2]) || 1, sy = Math.hypot(e[4], e[5], e[6]) || 1, sz = Math.hypot(e[8], e[9], e[10]) || 1;
  const r = [e[0] / sx, e[4] / sy, e[8] / sz, e[1] / sx, e[5] / sy, e[9] / sz, e[2] / sx, e[6] / sy, e[10] / sz].map(v => Math.round(v * 1e6) / 1e6);
  return { p: [e[12], e[13], e[14]].map(v => Math.round(v * 1e4) / 1e4), r };
}

const EDGE_MAT = new THREE.LineBasicMaterial({ color: 0xc9d4df, depthTest: false, transparent: true, opacity: 0.95 });
const GIZMO_COL = { translate: 0x8aa9c6, rotate: 0x93b89c, scale: 0xb7a0c9 }; // Creature Forge's muted gizmo colours
const SHADE_MAT = { // Z wheel: SOLID / WIREFRAME / SILHOUETTE (RENDERED = the parts' own materials)
  solid: new THREE.MeshStandardMaterial({ color: 0xb4bcc6, roughness: 0.85 }),
  wire: new THREE.MeshBasicMaterial({ color: 0x9fb4c8, wireframe: true }),
  sil: new THREE.MeshBasicMaterial({ color: 0x10161e }),
};
const SEE = new THREE.MeshBasicMaterial({ color: 0x8ea3b8, transparent: true, opacity: 0.12, depthWrite: false }); // parts not being point-edited
const ORANGE = new THREE.Color(0xffb347), PT_COL = new THREE.Color(0xdfe8f2);
const SIGNS = []; for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) SIGNS.push([x, y, z]); // 26 points: corners, edge middles, face middles

export class View {
  constructor(el, app) {
    this.el = el; this.app = app; this.doc = app.doc;
    this.meshes = new Map(); this.pickable = [];
    const R = this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    R.setPixelRatio(Math.min(devicePixelRatio, 2)); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
    R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05;
    el.prepend(R.domElement); R.domElement.tabIndex = 0;
    const S = this.scene = new THREE.Scene();
    S.background = new THREE.Color(0x0a1030);
    S.add(this.hemi = new THREE.HemisphereLight(0xdfe8f2, 0x30363f, 1.1));
    const pm = new THREE.PMREMGenerator(R); S.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); // soft sky reflections: roughness maps read
    this.sunDir = new THREE.Vector3(0.45, 0.82, 0.3);
    try { this.light = { ...LIGHT_DEF, ...JSON.parse(localStorage.getItem('mapLight')) }; } catch { this.light = { ...LIGHT_DEF }; }
    const sun = this.sun = new THREE.DirectionalLight(0xffffff, 1.9);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
    Object.assign(sun.shadow.camera, { left: -160, right: 160, top: 160, bottom: -160, near: 1, far: 800 });
    S.add(sun, sun.target);
    this.grid = new THREE.Group();
    const g1 = new THREE.GridHelper(1024, 512, 0x1f2a44, 0x162038); g1.material.transparent = true; g1.material.opacity = 0.7;
    const g2 = new THREE.GridHelper(1024, 64, 0x3a4a6a, 0x2a3656); g2.position.y = 0.01;
    this.grid.add(g1, g2); S.add(this.grid);
    this.world = new THREE.Group(); S.add(this.world);

    // camera: Studio style (right drag looks around, middle drag pans, wheel zooms, WASD Q E fly)
    this.cam = new THREE.PerspectiveCamera(70, 1, 0.1, 5000);
    this.fx = new PostFX(R, S, this.cam);
    this.cam.position.set(30, 26, 40); this.yaw = Math.atan2(30, 40); this.pitch = -0.45; this.applyLook();
    this.keys = new Set();

    // gizmo
    this.pivot = new THREE.Object3D(); S.add(this.pivot);
    const tc = this.tc = new TransformControls(this.cam, R.domElement);
    tc.setSize(0.9); tc.setRotationSnap(THREE.MathUtils.degToRad(15)); S.add(tc);
    const gz = tc._gizmo;
    if (gz?.gizmo) {
      for (const mode in GIZMO_COL) gz.gizmo[mode].traverse(o => { // one muted colour per tool; hover = a lighter shade of it
        if (!o.material?.color) return;
        o.material = o.material.clone();
        const base = new THREE.Color(GIZMO_COL[mode]), hov = base.clone().lerp(new THREE.Color(0xffffff), 0.55), col = o.material.color;
        col.copy(base); o.material._color = base.clone();
        col.setHex = function (h) { return this.copy(h === 0xffff00 ? hov : new THREE.Color(h)); };
        o.material.opacity = Math.min(o.material.opacity, 0.85); o.material._opacity = o.material.opacity;
      });
      for (const set of [gz.gizmo.rotate, gz.picker.rotate]) for (const o of [...set.children]) if (o.name === 'XYZE' || o.name === 'E') set.remove(o); // only the X / Y / Z rings
    }
    tc.addEventListener('dragging-changed', e => (e.value ? this.dragStart() : this.dragEnd()));
    tc.addEventListener('objectChange', () => this.dragMove());
    this.mode = 'select'; this.grid_ = 1; this.rotSnap = 15; this.space = 'local'; this.shade = 'render'; this.edit = null; this.viewHex = 0x0a1030;
    this.applyLight();

    this.selBox = document.createElement('div'); this.selBox.id = 'selBox'; el.append(this.selBox);
    this.bindInput();
    new ResizeObserver(() => this.resize()).observe(el); this.resize();
    this.clock = new THREE.Clock();
    R.setAnimationLoop(() => this.frame());
  }

  // ---- doc -> meshes
  sync(info) {
    if (info.reset) { for (const m of this.meshes.values()) this.world.remove(m); this.meshes.clear(); }
    for (const id of info.removed) { const m = this.meshes.get(id); if (m) { this.world.remove(m); this.meshes.delete(id); } }
    for (const id of new Set([...info.added, ...info.changed])) { const n = this.doc.get(id); if (n) this.updateNode(n); }
    this.pickable = [...this.meshes.values()];
    this.refreshSelection();
  }
  resyncAll() { for (const n of this.doc.walk()) this.updateNode(n); }
  matFor(n) { return this.edit && !this.edit.ids.has(n.id) ? SEE : this.shade === 'render' ? threeMaterial(n.props) : SHADE_MAT[this.shade]; }
  updateNode(n) {
    if (!this.doc.isPart(n)) return;
    const p = n.props;
    let m = this.meshes.get(n.id);
    const g = geometry(p.Shape, p.Size, texStuds(p.Material, p.MaterialVariant)), mat = this.matFor(n);
    if (!m) { m = new THREE.Mesh(g, mat); m.userData.id = n.id; m.receiveShadow = true; this.meshes.set(n.id, m); this.world.add(m); }
    m.geometry = g; m.material = mat; m.castShadow = p.CastShadow && p.Transparency < 1;
    m.visible = p.Transparency < 1 || this.app.showHidden;
    cfToMatrix(p.CFrame, m.matrix); m.matrix.decompose(m.position, m.quaternion, m.scale); m.updateMatrixWorld(); // pickable before the next frame
    this.app.cutaway?.(n, m);
    if (m.userData.edge) { m.userData.edge.geometry = edges(g); }
  }

  // ---- selection display + gizmo placement
  refreshSelection() {
    const want = new Set(this.doc.partsUnder(this.app.selected()).map(n => n.id));
    for (const [id, m] of this.meshes) {
      const on = want.has(id);
      if (on && !m.userData.edge) { const e = new THREE.LineSegments(edges(m.geometry), EDGE_MAT); e.renderOrder = 10; e.raycast = () => {}; m.add(e); m.userData.edge = e; }
      else if (!on && m.userData.edge) { m.remove(m.userData.edge); m.userData.edge = null; }
    }
    if (this.edit) this.editSync();
    this.placeGizmo();
  }
  placeGizmo() {
    if (this.tc.dragging) return;
    if (this.edit) { // ADVANCED EDIT: the gizmo moves the picked points
      const pts = this.pickedPts();
      if (!pts.length) { this.tc.detach(); return; }
      this.pivot.scale.set(1, 1, 1); this.pivot.quaternion.identity();
      this.pivot.position.set(0, 0, 0); for (const q of pts) this.pivot.position.add(q.w); this.pivot.position.divideScalar(pts.length);
      this.tc.setSpace('world'); this.tc.setMode('translate'); this.tc.attach(this.pivot); return;
    }
    const parts = this.doc.partsUnder(this.app.selected()).filter(n => !n.props.Locked);
    if (!['move', 'scale', 'rotate'].includes(this.mode) || !parts.length) { this.tc.detach(); return; }
    this.pivot.scale.set(1, 1, 1);
    if (parts.length === 1) { cfToMatrix(parts[0].props.CFrame, this.pivot.matrix); this.pivot.matrix.decompose(this.pivot.position, this.pivot.quaternion, new THREE.Vector3()); }
    else { const box = this.bounds(parts); box.getCenter(this.pivot.position); this.pivot.quaternion.identity(); }
    this.tc.setSpace(this.mode === 'scale' ? 'local' : parts.length === 1 ? this.space : 'world'); // SIZE is always local
    this.tc.setMode(this.mode === 'move' ? 'translate' : this.mode === 'rotate' ? 'rotate' : 'scale');
    this.tc.attach(this.pivot);
  }
  setMode(mode) { this.mode = mode; this.placeGizmo(); }
  setSpace(s) { this.space = s; this.placeGizmo(); }

  // ---- Z wheel shading + page theme
  setShade(v) {
    this.shade = v; this.el.classList.toggle('sil', v === 'sil');
    this.bg(); this.grid.visible = v !== 'sil' && this.gridOn !== false;
    this.resyncAll();
  }
  bg() { const b = this.scene.background; if (this.shade === 'sil') b.setHex(0xdfe6ee); else if (this.light.sky) b.copy(this.skyCol); else b.setHex(this.viewHex); }
  // sun from the time of day (moon at night), sky + haze colour, fog, exposure
  applyLight(save = true) {
    const L = this.light, el = Math.PI * (L.time - 6) / 12, moon = Math.sin(el) < 0, e = moon ? el - Math.PI : el, turn = L.turn * Math.PI / 180;
    const up = Math.sin(e), day = moon ? 0 : clamp01(up * 4 + 0.1), low = 1 - clamp01(up * 2.5);
    this.sunDir.set(Math.cos(e) * Math.cos(turn), Math.max(up, 0.06), Math.cos(e) * Math.sin(turn)).normalize();
    this.sun.color.set(moon ? 0x9fb4ff : 0xffffff).lerp(new THREE.Color(0xffa060), moon ? 0 : low * 0.8);
    this.sun.intensity = L.sun * (moon ? 0.3 : 2.4 * clamp01(up * 3 + 0.15));
    this.skyCol = SKY.night.clone().lerp(SKY.dusk, clamp01(day * 2)).lerp(SKY.day, clamp01(day * 2 - 1) * (1 - low * 0.6));
    this.hemi.color.copy(this.skyCol).lerp(new THREE.Color(0xffffff), 0.45); this.hemi.intensity = L.amb * (0.2 + 0.9 * day);
    const haze = new THREE.Color().setRGB(L.haze[0] / 255, L.haze[1] / 255, L.haze[2] / 255, THREE.SRGBColorSpace).lerp(this.skyCol, 0.35).multiplyScalar(0.25 + 0.75 * day);
    this.scene.fog = L.fog > 0 ? new THREE.FogExp2(haze, L.fog * 0.008) : null;
    if (L.fog > 0 && L.sky) this.skyCol.lerp(haze, clamp01(L.fog * 1.5));
    this.renderer.toneMappingExposure = L.exp; setEnv(L.env * (0.25 + 0.75 * day)); this.bg();
    if (save) localStorage.setItem('mapLight', JSON.stringify(L));
  }
  setTheme(c) { // { view, mid, line }: background + grid lines in the theme
    this.viewHex = new THREE.Color(c.view).getHex(); this.bg();
    const [g1, g2] = this.grid.children;
    for (const [g, hex] of [[g1, c.line], [g2, c.mid]]) { const ca = g.geometry.attributes.color, col = new THREE.Color(hex); for (let i = 0; i < ca.count; i++) col.toArray(ca.array, i * 3); ca.needsUpdate = true; }
  }

  // ---- ADVANCED EDIT (Tab): 26 points on every selected part; picked points (orange) move with the gizmo.
  // A point with a +/- side on an axis drags that face (the part stretches); a middle (0) on an axis slides the part along it.
  enterEdit() {
    if (!this.doc.partsUnder(this.app.selected()).some(n => !n.props.Locked)) return false;
    this.edit = { ids: new Set(), picked: new Set(), focus: new Set() }; this.editSync(true); this.placeGizmo(); return true;
  }
  exitEdit() { if (!this.edit) return; this.edit = null; if (this.ptsObj) { this.scene.remove(this.ptsObj); this.ptsObj = null; } this.resyncAll(); this.placeGizmo(); }
  editSync(force) { // the edited parts follow the selection
    const ids = new Set(this.doc.partsUnder(this.app.selected()).filter(n => !n.props.Locked).map(n => n.id));
    if (!ids.size) { this.app.editOff?.(); return; }
    const same = !force && ids.size === this.edit.ids.size && [...ids].every(i => this.edit.ids.has(i));
    if (!same) {
      this.edit.ids = ids; this.edit.picked = new Set([...this.edit.picked].filter(k => ids.has(k.split(':')[0])));
      // up to 4 parts: all their points; more (a tree, a model): click a part to show its points, or a crowd of points hides the one you want
      this.edit.focus = ids.size <= 4 ? new Set(ids) : new Set([...this.edit.focus].filter(i => ids.has(i)));
      if (ids.size > 4 && !this.edit.focus.size) this.app.status?.(`ADVANCED EDIT: ${ids.size} parts. Click a part to show its points (Shift = more parts)`);
      this.resyncAll();
    }
    this.drawPoints();
  }
  editPts(live) { // [{ id, i, s, w }] in world space; live: { id: { size, m } } while dragging
    const out = [], v = new THREE.Vector3(), M = new THREE.Matrix4();
    for (const id of this.edit.focus) {
      const n = this.doc.get(id); if (!n) continue;
      const L = live?.[id], size = L?.size || n.props.Size, m = L?.m || cfToMatrix(n.props.CFrame, M);
      SIGNS.forEach((s, i) => out.push({ id, i, s, w: v.set(s[0] * size[0] / 2, s[1] * size[1] / 2, s[2] * size[2] / 2).clone().applyMatrix4(m) }));
    }
    return out;
  }
  pickedPts() { return this.editPts().filter(q => this.edit.picked.has(q.id + ':' + q.i)); }
  drawPoints(live) {
    if (!this.edit) return;
    const pts = this.editPts(live), pos = new Float32Array(pts.length * 3), col = new Float32Array(pts.length * 3);
    pts.forEach((q, k) => { q.w.toArray(pos, k * 3); (this.edit.picked.has(q.id + ':' + q.i) ? ORANGE : PT_COL).toArray(col, k * 3); });
    if (!this.ptsObj) {
      this.ptsObj = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ size: 9, sizeAttenuation: false, vertexColors: true, depthTest: false, transparent: true }));
      this.ptsObj.renderOrder = 30; this.ptsObj.raycast = () => {}; this.scene.add(this.ptsObj);
    }
    const g = this.ptsObj.geometry; g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeBoundingSphere();
  }
  toScreen(w) { const r = this.el.getBoundingClientRect(), v = w.clone().project(this.cam); return v.z > 1 ? null : [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }
  pickPoint(cx, cy, add) {
    let best = null, bd = 12;
    for (const q of this.editPts()) { const s = this.toScreen(q.w); if (!s) continue; const d = Math.hypot(s[0] - cx, s[1] - cy); if (d < bd) { bd = d; best = q.id + ':' + q.i; } }
    const P = this.edit.picked;
    if (!best && this.edit.ids.size > 4) { // no point there: a click on a part shows that part's points
      const h = this.pick(cx, cy), id = h?.node?.id;
      if (id && this.edit.ids.has(id)) { const F = this.edit.focus; if (add) F.has(id) ? F.delete(id) : F.add(id); else { F.clear(); F.add(id); } for (const k of [...P]) if (!F.has(k.split(':')[0])) P.delete(k); this.drawPoints(); this.placeGizmo(); return; }
    }
    if (best) { if (add) P.has(best) ? P.delete(best) : P.add(best); else { P.clear(); P.add(best); } } else if (!add) P.clear();
    this.drawPoints(); this.placeGizmo();
  }
  boxPickPoints(x0, y0, x1, y1, add) {
    const [l, r, t, b] = [Math.min(x0, x1), Math.max(x0, x1), Math.min(y0, y1), Math.max(y0, y1)];
    if (!add) this.edit.picked.clear();
    for (const q of this.editPts()) { const s = this.toScreen(q.w); if (s && s[0] >= l && s[0] <= r && s[1] >= t && s[1] <= b) this.edit.picked.add(q.id + ':' + q.i); }
    this.drawPoints(); this.placeGizmo();
  }
  editPick(all) { if (!this.edit) return; this.edit.picked = new Set(all ? this.editPts().map(q => q.id + ':' + q.i) : []); this.drawPoints(); this.placeGizmo(); }

  // ---- for the quick bar: the top middle of the selection and the gizmo, in view pixels
  selTop() {
    const parts = this.doc.partsUnder(this.app.selected()); if (!parts.length || parts.length > 400) return null;
    const box = this.bounds(parts); if (box.isEmpty()) return null;
    const c = box.getCenter(new THREE.Vector3()); c.y = box.max.y + 0.15;
    const s = this.toScreen(c), r = this.el.getBoundingClientRect(); return s && [s[0] - r.left, s[1] - r.top - 8];
  }
  gizmoAt() { if (!this.tc.object) return null; const s = this.toScreen(this.pivot.position), r = this.el.getBoundingClientRect(); return s && [s[0] - r.left, s[1] - r.top]; }
  // Tool previews: see-through pieces ({ Shape, Size, CFrame, tint? }). Unit geometry scaled, so changing sizes add nothing to the cache.
  ghost(list) {
    if (!this.ghosts) { this.ghosts = new THREE.Group(); this.scene.add(this.ghosts); this.ghostMats = {}; this.ghostEdge = new THREE.LineBasicMaterial({ color: 0xcfe0ff, transparent: true, opacity: 0.7 }); }
    this.ghosts.clear();
    const S = new THREE.Matrix4();
    for (const q of list.slice(0, 900)) {
      const t = q.tint ?? 0x6fa8ff, mat = this.ghostMats[t] ||= new THREE.MeshBasicMaterial({ color: t, transparent: true, opacity: 0.3, depthWrite: false });
      const g = geometry(q.Shape, [1, 1, 1], 8), m = new THREE.Mesh(g, mat);
      m.matrixAutoUpdate = false; cfToMatrix(q.CFrame, m.matrix).multiply(S.makeScale(...q.Size)); m.raycast = () => {};
      if (list.length < 300) { const e = new THREE.LineSegments(edges(g), this.ghostEdge); e.raycast = () => {}; m.add(e); }
      this.ghosts.add(m);
    }
  }
  bounds(parts) {
    const box = new THREE.Box3();
    for (const n of parts) { const m = this.meshes.get(n.id); if (m) box.expandByObject(m); }
    return box;
  }

  // ---- gizmo drag: parts follow live, one undo step on release
  dragStart() {
    if (this.edit) { // points: per part, which sides of each axis are picked
      const pts = this.pickedPts(), by = new Map();
      for (const q of pts) { let sg = by.get(q.id); if (!sg) by.set(q.id, sg = [new Set(), new Set(), new Set()]); q.s.forEach((v, a) => sg[a].add(v)); }
      this.drag = { edit: true, p0: this.pivot.position.clone(), start: [...by].map(([id, sg]) => { const n = this.doc.get(id), m = cfToMatrix(n.props.CFrame); return { n, m, sg, size: n.props.Size.slice(), q: new THREE.Quaternion().setFromRotationMatrix(m), c: new THREE.Vector3().setFromMatrixPosition(m) }; }) };
      return;
    }
    const parts = this.doc.partsUnder(this.app.selected()).filter(n => !n.props.Locked);
    this.drag = { parts, inv: this.pivot.matrixWorld.clone().invert(), p0: this.pivot.position.clone(), q0: this.pivot.quaternion.clone(),
      start: parts.map(n => ({ n, m: cfToMatrix(n.props.CFrame), size: n.props.Size.slice() })) };
    const ax = this.tc.axis; // SIZE: the grabbed end moves, the other stays (Ctrl = both ends)
    if (this.tc.mode === 'scale' && parts.length === 1 && ax?.length === 1) { const loc = this.tc.pointStart.clone().applyQuaternion(this.drag.q0.clone().invert()); this.drag.side = { a: 'XYZ'.indexOf(ax), s: Math.sign(loc[ax.toLowerCase()]) || 1 }; }
  }
  free() { return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'); } // Shift = no snap
  dragEditMove(d) {
    const step = this.free() ? 0 : this.grid_, delta = this.pivot.position.clone().sub(d.p0);
    if (step > 0) { delta.set(Math.round(delta.x / step) * step, Math.round(delta.y / step) * step, Math.round(delta.z / step) * step); this.pivot.position.copy(d.p0).add(delta); }
    const live = {};
    for (const st of d.start) {
      const dl = delta.clone().applyQuaternion(st.q.clone().invert()).toArray(), size = st.size.slice(), shift = [0, 0, 0];
      for (let a = 0; a < 3; a++) {
        const sg = st.sg[a];
        if (sg.size === 1 && !sg.has(0)) { const s = [...sg][0]; size[a] = Math.max(0.05, st.size[a] + s * dl[a]); shift[a] = s * (size[a] - st.size[a]) / 2; }
        else shift[a] = dl[a];
      }
      st.newSize = size; st.pos = st.c.clone().add(new THREE.Vector3(...shift).applyQuaternion(st.q));
      const m = this.meshes.get(st.n.id); if (m) { m.geometry = geometry(st.n.props.Shape, size, texStuds(st.n.props.Material, st.n.props.MaterialVariant)); m.position.copy(st.pos); if (m.userData.edge) m.userData.edge.geometry = edges(m.geometry); }
      live[st.n.id] = { size, m: st.m.clone().setPosition(st.pos) };
    }
    this.drawPoints(live);
  }
  dragMove() {
    const d = this.drag; if (!d) return;
    if (d.edit) return this.dragEditMove(d);
    const step = this.free() ? 0 : this.grid_;
    if (this.tc.mode === 'translate' && step > 0) { // snap the move by grid steps from where it started (Studio style)
      const delta = this.pivot.position.clone().sub(d.p0).applyQuaternion(d.q0.clone().invert());
      delta.set(Math.round(delta.x / step) * step, Math.round(delta.y / step) * step, Math.round(delta.z / step) * step);
      this.pivot.position.copy(d.p0).add(delta.applyQuaternion(d.q0));
    }
    this.pivot.updateMatrixWorld(true);
    const s = this.pivot.scale;
    if (this.tc.mode === 'scale') {
      for (const st of d.start) {
        const m = this.meshes.get(st.n.id); if (!m) continue;
        const size = st.size.map((v, i) => { const k = [s.x, s.y, s.z][i]; let nv = v * k; if (step > 0) nv = Math.max(step, Math.round(nv / step) * step); return Math.max(0.05, nv); });
        st.newSize = size;
        if (d.parts.length > 1) { const rel = new THREE.Vector3().setFromMatrixPosition(st.m).sub(d.p0).multiply(s); st.pos = d.p0.clone().add(rel); m.position.copy(st.pos); }
        else if (d.side && !this.keys.has('ControlLeft') && !this.keys.has('ControlRight')) { // the grabbed end moves, the far end stays put
          const a = d.side.a, off = new THREE.Vector3(); off.setComponent(a, d.side.s * (size[a] - st.size[a]) / 2);
          st.pos = d.p0.clone().add(off.applyQuaternion(d.q0)); m.position.copy(st.pos);
        } else if (st.pos) { st.pos = null; m.position.copy(d.p0); }
        m.geometry = geometry(st.n.props.Shape, size, texStuds(st.n.props.Material, st.n.props.MaterialVariant));
        if (m.userData.edge) m.userData.edge.geometry = edges(m.geometry);
      }
      return;
    }
    const delta = this.pivot.matrixWorld.clone().multiply(d.inv);
    for (const st of d.start) { const m = this.meshes.get(st.n.id); if (!m) continue; st.mat = delta.clone().multiply(st.m); st.mat.decompose(m.position, m.quaternion, m.scale); m.scale.set(1, 1, 1); }
  }
  dragEnd() {
    const d = this.drag; this.drag = null; if (!d) return;
    if (d.edit) {
      this.doc.run('Points edited', () => { for (const st of d.start) if (st.newSize) { this.doc.set(st.n, 'p:Size', st.newSize); this.doc.set(st.n, 'p:CFrame', { p: st.pos.toArray().map(v => Math.round(v * 1e4) / 1e4), r: st.n.props.CFrame.r.slice() }); } });
      this.placeGizmo(); return;
    }
    const label = this.tc.mode === 'translate' ? 'Move' : this.tc.mode === 'rotate' ? 'Rotate' : 'Scale';
    this.doc.run(label, () => {
      for (const st of d.start) {
        if (this.tc.mode === 'scale') {
          if (st.newSize) this.doc.set(st.n, 'p:Size', st.newSize);
          if (st.pos) { const cf = { p: st.pos.toArray().map(v => Math.round(v * 1e4) / 1e4), r: st.n.props.CFrame.r.slice() }; this.doc.set(st.n, 'p:CFrame', cf); }
        } else if (st.mat) this.doc.set(st.n, 'p:CFrame', matrixToCF(st.mat));
      }
    });
    this.placeGizmo();
  }

  // ---- picking
  ray(cx, cy) {
    const r = this.el.getBoundingClientRect(), rc = new THREE.Raycaster();
    rc.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), this.cam);
    return rc;
  }
  pick(cx, cy) {
    const hits = this.ray(cx, cy).intersectObjects(this.pickable.filter(m => m.visible), false);
    for (const h of hits) { const n = this.doc.get(h.object.userData.id); if (n && !n.props.Locked) return { node: n, point: h.point, normal: h.face?.normal }; }
    return null;
  }
  // Where a new part goes: the surface under the middle of the view, else the ground plane, snapped to the grid.
  dropPoint() {
    const r = this.el.getBoundingClientRect(), h = this.pick(r.left + r.width / 2, r.top + r.height / 2);
    let p = h?.point;
    if (!p) { p = new THREE.Vector3(); if (!this.ray(r.left + r.width / 2, r.top + r.height / 2).ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p)) p.copy(this.cam.position).add(this.forward().multiplyScalar(30)).setY(0); }
    const s = this.grid_ || 1; return [Math.round(p.x / s) * s, Math.max(0, p.y), Math.round(p.z / s) * s];
  }

  // ---- camera
  forward() { return new THREE.Vector3(0, 0, -1).applyQuaternion(this.cam.quaternion); }
  applyLook() { this.cam.quaternion.setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ')); }
  focus(nodes) {
    const parts = this.doc.partsUnder(nodes.length ? nodes : [this.doc.root]); if (!parts.length) return;
    const box = this.bounds(parts), c = box.getCenter(new THREE.Vector3()), r = Math.max(4, box.getSize(new THREE.Vector3()).length() / 2);
    const half = Math.min(this.cam.fov / 2, THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)) * this.cam.aspect)));
    this.cam.position.copy(c).sub(this.forward().multiplyScalar(r / Math.sin(THREE.MathUtils.degToRad(half)) * 1.05));
  }
  resize() { const w = this.el.clientWidth, h = this.el.clientHeight; this.renderer.setSize(w, h, false); this.cam.aspect = w / Math.max(1, h); this.cam.updateProjectionMatrix(); this.fx?.size(); }

  bindInput() {
    const cv = this.renderer.domElement;
    let mode = null, sx = 0, sy = 0, lx = 0, ly = 0;
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('pointerdown', e => {
      cv.focus();
      if (e.button === 0 && this.tc.axis) return; // the gizmo has it
      mode = e.button === 2 ? 'look' : e.button === 1 ? 'pan' : this.app.tools.clicks ? 'tool' : 'left';
      sx = lx = e.clientX; sy = ly = e.clientY; cv.setPointerCapture(e.pointerId); e.preventDefault();
      if (mode === 'tool' && this.app.tools.drags && !this.app.paint?.picking) { mode = 'brush'; this.app.tools.down(e); }
    });
    cv.addEventListener('pointermove', e => {
      this.lastMove = e; if (!mode) { this.app.tools.hover(e); return; }
      const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY;
      if (mode === 'brush') this.app.tools.drag(e);
      else if (mode === 'look') { this.yaw -= dx * 0.005; this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch - dy * 0.005)); this.applyLook(); }
      else if (mode === 'pan') { const k = 0.08; this.cam.position.add(new THREE.Vector3(-dx * k, dy * k, 0).applyQuaternion(this.cam.quaternion)); }
      else if (mode === 'left' || mode === 'box') {
        if (mode === 'left' && Math.hypot(e.clientX - sx, e.clientY - sy) > 5) mode = 'box';
        if (mode === 'box') { const r = this.el.getBoundingClientRect(); Object.assign(this.selBox.style, { display: 'block', left: Math.min(sx, e.clientX) - r.left + 'px', top: Math.min(sy, e.clientY) - r.top + 'px', width: Math.abs(e.clientX - sx) + 'px', height: Math.abs(e.clientY - sy) + 'px' }); }
      }
    });
    cv.addEventListener('pointercancel', e => { if (mode === 'brush') this.app.tools.up(e); mode = null; });
    cv.addEventListener('pointerup', e => {
      if (mode === 'brush') { mode = null; return this.app.tools.up(e); }
      const still = Math.hypot(e.clientX - sx, e.clientY - sy) < 5;
      if (still && this.app.paint?.picking && (mode === 'left' || mode === 'tool')) { const h = this.pick(e.clientX, e.clientY); this.app.paint.pickFrom(h?.node); }
      else if (mode === 'tool' && still) this.app.tools.click(e);
      else if (mode === 'look' && still) this.app.tools.cancel();
      else if (mode === 'left' && this.edit) this.pickPoint(e.clientX, e.clientY, e.shiftKey || e.ctrlKey);
      else if (mode === 'left') { const h = this.pick(e.clientX, e.clientY); this.app.clickSelect(h ? h.node : null, e.shiftKey || e.ctrlKey, e.altKey); }
      else if (mode === 'box') { this.selBox.style.display = 'none'; (this.edit ? this.boxPickPoints : this.boxSelect).call(this, sx, sy, e.clientX, e.clientY, e.shiftKey || e.ctrlKey); }
      mode = null;
    });
    cv.addEventListener('wheel', e => {
      e.preventDefault();
      const h = this.pick(e.clientX, e.clientY), dist = h ? h.point.distanceTo(this.cam.position) : 40;
      const dir = this.ray(e.clientX, e.clientY).ray.direction;
      this.cam.position.add(dir.multiplyScalar(-Math.sign(e.deltaY) * Math.max(1, dist * 0.15)));
    }, { passive: false });
    cv.addEventListener('dblclick', e => { const h = this.pick(e.clientX, e.clientY); if (h) this.focus([h.node]); });
    addEventListener('keydown', e => { if (!e.target.matches?.('input,select,textarea')) this.keys.add(e.code); });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }
  boxSelect(x0, y0, x1, y1, add) {
    const r = this.el.getBoundingClientRect(), [l, rr, t, b] = [Math.min(x0, x1), Math.max(x0, x1), Math.min(y0, y1), Math.max(y0, y1)];
    const v = new THREE.Vector3(), out = [];
    for (const m of this.pickable) {
      if (!m.visible) continue;
      v.setFromMatrixPosition(m.matrixWorld).project(this.cam); if (v.z > 1) continue;
      const px = r.left + (v.x + 1) / 2 * r.width, py = r.top + (1 - v.y) / 2 * r.height;
      if (px >= l && px <= rr && py >= t && py <= b) { const n = this.doc.get(m.userData.id); if (n && !n.props.Locked) out.push(n); }
    }
    this.app.boxSelect(out, add);
  }

  frame() {
    const dt = Math.min(0.05, this.clock.getDelta());
    const rs = this.free() || !this.rotSnap ? null : THREE.MathUtils.degToRad(this.rotSnap); if (this.tc.rotationSnap !== rs) this.tc.setRotationSnap(rs);
    if (!document.activeElement?.matches('input,select,textarea') && !this.keys.has('ControlLeft') && !this.keys.has('ControlRight')) {
      const k = this.keys, v = new THREE.Vector3();
      if (k.has('KeyW')) v.z -= 1; if (k.has('KeyS')) v.z += 1; if (k.has('KeyA')) v.x -= 1; if (k.has('KeyD')) v.x += 1;
      if (k.has('KeyE')) v.y += 1; if (k.has('KeyQ')) v.y -= 1;
      if (v.lengthSq()) { const sp = (k.has('ShiftLeft') || k.has('ShiftRight') ? 120 : 36) * dt; v.normalize().multiplyScalar(sp); const up = v.y; v.y = 0; v.applyQuaternion(this.cam.quaternion); v.y += up; this.cam.position.add(v); }
    }
    const tgt = this.cam.position.clone().add(this.forward().multiplyScalar(60)); tgt.y = Math.max(0, tgt.y * 0.3);
    if (this.light.cycle) { this.light.time = (this.light.time + dt * 0.4) % 24; this.applyLight(false); } // DAY CYCLE: one day in a minute
    this.sun.target.position.copy(tgt); this.sun.position.copy(tgt).addScaledVector(this.sunDir, 300);
    if (!this.fx.render(this.clock.elapsedTime)) this.renderer.render(this.scene, this.cam); // SHADERS on: the post-effect chain draws
    this.app.tick?.();
  }
}
