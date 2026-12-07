// P3 LIBRARY: saved models in IndexedDB (own database, test site separate), with a deep index of every model's whole tree,
// auto-guessed tags, fuzzy search, thumbnails, a MeshId map (source mesh -> uploaded rbxassetid) and a PLACE tool.
// Imports: Studio .rbxmx, GLB / OBJ / FBX (each mesh becomes a MeshPart box proxy: Map Forge cannot draw uploaded meshes), the selection.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { readRbxmx } from './rbxmx.js';
import { Doc } from './doc.js';
import { cfToMatrix, matrixToCF } from './view.js';
import { DecorPreview } from './decor.js';
import { icon, esc } from '../../shared/forge-ui.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const fmt = v => +(+v).toFixed(1);
export function xform(j, mat) { if (j.p?.CFrame) j.p.CFrame = matrixToCF(mat.clone().multiply(cfToMatrix(j.p.CFrame))); (j.k || []).forEach(k => xform(k, mat)); return j; }
export const flat = j => [...(j.p?.CFrame && j.p.Size ? [j] : []), ...(j.k || []).flatMap(flat)];

// ---- storage
const dbName = test => (test ? 'roulti-lib-test' : 'roulti-lib');
function openDb(test) {
  return new Promise((res, rej) => {
    const r = indexedDB.open(dbName(test), 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('items', { keyPath: 'id' }); r.result.createObjectStore('meta'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function tx(test, store, mode, fn) {
  const db = await openDb(test);
  return new Promise((res, rej) => { const t = db.transaction(store, mode), q = fn(t.objectStore(store)); t.oncomplete = () => { db.close(); res(q?.result); }; t.onerror = () => rej(t.error); });
}

// ---- tags (auto-guessed from the name, the names inside and the size; all editable)
export const TAGS = {
  kind: ['building', 'room', 'furniture', 'prop', 'sign', 'tree', 'foliage', 'rock', 'vehicle', 'light', 'street'],
  place: ['on-floor', 'on-table', 'on-wall', 'ceiling', 'on-roof', 'roadside'],
  zone: ['residential', 'commercial', 'industrial', 'park', 'street', 'water'],
  style: ['bright', 'blight'],
  size: ['tiny', 'small', 'medium', 'large', 'huge'],
  room: ['', 'LIVING', 'KITCHEN', 'BEDROOM', 'BATH', 'SHOP', 'STORAGE', 'HALL'],
};
const KIND = [['building', /house|building|shop|store|diner|cafe|tower|hut|cabin|barn|garage|church|school|hospital|apartment|office|warehouse|factory|station|mall/],
  ['room', /room|kitchen|lobby/], ['vehicle', /\bcar\b|truck|\bbus\b|\bvan\b|bike|boat|train|plane|taxi|vehicle/], ['tree', /tree|pine|oak|palm|birch|willow/],
  ['foliage', /bush|shrub|flower|grass|fern|plant|hedge|vine|leaf|leaves/], ['rock', /rock|stone|boulder|pebble|cliff/], ['light', /lamp|light|lantern|torch|candle|chandelier/],
  ['sign', /sign|poster|billboard|banner/], ['street', /bench|hydrant|trash|mailbox|bollard|cone|barrier|fence|pole|meter|street/],
  ['furniture', /chair|table|desk|sofa|couch|\bbed\b|shelf|cabinet|wardrobe|dresser|counter|stool|fridge|oven|stove|sink|toilet|bath|shower|\btv\b|armchair|bookcase|drawer|nightstand|microwave|washer|piano/]];
const ROOM = [['KITCHEN', /fridge|oven|stove|kettle|microwave|counter|dishwasher|toaster|sink/], ['BATH', /toilet|bath|shower|towel/], ['BEDROOM', /\bbed\b|wardrobe|dresser|nightstand|closet/],
  ['LIVING', /sofa|couch|\btv\b|armchair|coffee|rug|bookcase|fireplace/], ['SHOP', /register|rack|display|checkout|shelf/], ['STORAGE', /crate|\bbox|barrel|pallet/]];
export function guessTags(name, size, index = {}) {
  const n = name.toLowerCase(), all = n + ' ' + Object.keys(index).join(' '), big = Math.max(...size);
  const kind = (KIND.find(([, re]) => re.test(n)) || KIND.find(([, re]) => re.test(all)) || ['prop'])[0];
  const place = /ceiling|chandelier|pendant/.test(n) ? 'ceiling' : /wall|sconce|poster|painting|frame|clock|mirror|sign/.test(n) ? 'on-wall' : /antenna|chimney|vent|satellite|\bac\b/.test(n) ? 'on-roof'
    : kind === 'street' || kind === 'vehicle' ? 'roadside' : /cup|mug|kettle|plate|book|laptop|vase|bottle|bowl/.test(n) && big < 3 ? 'on-table' : 'on-floor';
  const zone = /boat|dock|pier|buoy/.test(n) ? 'water' : /factory|warehouse|crate|barrel|pallet|container|pipe/.test(all) ? 'industrial' : /shop|store|diner|cafe|office|bank|mall|register/.test(all) ? 'commercial'
    : ['street', 'vehicle', 'sign'].includes(kind) ? 'street' : ['tree', 'foliage', 'rock'].includes(kind) ? 'park' : 'residential';
  const style = /broken|old|rust|ruin|abandon|dirty|cracked|boarded|dead/.test(all) ? 'blight' : 'bright';
  const sz = big < 1 ? 'tiny' : big < 4 ? 'small' : big < 12 ? 'medium' : big < 40 ? 'large' : 'huge';
  const room = (ROOM.find(([, re]) => re.test(n)) || ['', 0])[0];
  return { kind, place, zone, style, size: sz, room };
}

// ---- items: the tree is moved so its bottom middle sits at 0,0,0 (place = put that point on a surface)
const GENERIC = new Set(['part', 'model', 'meshpart', 'union', 'unionoperation', 'wedge', 'wedgepart', 'folder', 'block', 'mesh']);
export function indexOf(j) { // a part named like its model (Door > Door) counts once
  const out = {}; const walk = (k, top, up) => { const n = (k.n || '').toLowerCase().trim(); if (!top && n && n !== up && !GENERIC.has(n)) out[n] = (out[n] || 0) + 1; (k.k || []).forEach(c => walk(c, false, n)); }; walk(j, true, ''); return out;
}
export function boundsOf(j) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const { p } of flat(j)) { const r = p.CFrame.r; for (let i = 0; i < 3; i++) { const e = (Math.abs(r[i * 3]) * p.Size[0] + Math.abs(r[i * 3 + 1]) * p.Size[1] + Math.abs(r[i * 3 + 2]) * p.Size[2]) / 2; lo[i] = Math.min(lo[i], p.CFrame.p[i] - e); hi[i] = Math.max(hi[i], p.CFrame.p[i] + e); } }
  return lo[0] === Infinity ? null : { lo, hi, size: hi.map((v, i) => v - lo[i]) };
}
export function makeItem(json, folder = '') {
  const j = Doc.reid(structuredClone(json)), b = boundsOf(j); if (!b) return null;
  xform(j, new THREE.Matrix4().makeTranslation(-(b.lo[0] + b.hi[0]) / 2, -b.lo[1], -(b.lo[2] + b.hi[2]) / 2));
  const parts = flat(j), index = indexOf(j);
  return { id: 'L' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), name: j.n || 'Model', folder, json: j, size: b.size.map(v => +v.toFixed(2)), index,
    parts: parts.length, tris: parts.reduce((n, q) => n + (q.a?.Tris || (q.p.Shape === 'Ball' || q.p.Shape === 'Cylinder' ? 96 : 12)), 0), tags: { ...guessTags(j.n || '', b.size, index), ...(j.a?.HouseRoom ? { kind: 'room', room: j.a.HouseRoom } : {}) }, thumb: thumb(j), added: Date.now() };
}
export const meshKey = j => (j.a?.SourceFile ? j.a.SourceFile + '/' + (j.a.SourceMesh || j.n) : null);

// thumbnails: one shared offscreen preview renderer
let PV;
export function thumb(j) {
  try {
    PV ||= new DecorPreview(); PV.keepView = false; PV.show({ k: flat(j).slice(0, 1500).map(q => ({ p: q.p })) });
    PV.r.setPixelRatio(1); PV.r.setSize(160, 120, false); PV.cam.aspect = 4 / 3; PV.cam.updateProjectionMatrix();
    const f = PV.focus || V(), d = PV.dist || 20, cp = Math.cos(0.38) * d; PV.cam.position.set(f.x + Math.sin(0.7) * cp, f.y + Math.sin(0.38) * d, f.z + Math.cos(0.7) * cp); PV.cam.lookAt(f);
    PV.r.render(PV.scene, PV.cam); return PV.cv.toDataURL('image/webp', 0.8);
  } catch { return ''; }
}

// ---- fuzzy search: every word must hit the name, a tag, the folder or a name inside (then "why" says what is inside)
const subseq = (w, s) => { let i = 0; for (const ch of s) if (ch === w[i]) i++; return i === w.length; };
export function search(items, q, folder = '', kind = '') {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), out = [];
  for (const it of items) {
    if (folder && it.folder !== folder) continue; if (kind && it.tags.kind !== kind) continue;
    let score = 0, why = [], ok = true; const name = it.name.toLowerCase(), tags = Object.values(it.tags).map(String).map(s => s.toLowerCase());
    for (const w of words) {
      let best = name === w ? 100 : name.includes(w) ? 60 : tags.includes(w) || it.folder.toLowerCase().includes(w) ? 40 : 0;
      const inside = Object.entries(it.index).filter(([n]) => n.includes(w));
      if (inside.length) { best = Math.max(best, 30); if (!name.includes(w)) why.push(inside.slice(0, 3).map(([n, c]) => `${c} ${n}`).join(', ') + ' inside'); }
      if (!best && subseq(w, name)) best = 15;
      if (!best) { ok = false; break; } score += best;
    }
    if (ok) out.push({ it, score, why: why.join(' · ') });
  }
  return out.sort((a, b) => b.score - a.score || b.it.added - a.it.added);
}

// ---- 3D files -> one Model of MeshPart proxies (box = the mesh's bounds). Units: STUDS (1 Blender unit = 1 stud, the project rule) or METERS (1 stud = 0.28 m)
export async function load3D(file, unit = 'studs') {
  const url = URL.createObjectURL(file), ext = file.name.split('.').pop().toLowerCase(), k = unit === 'meters' ? 1 / 0.28 : 1;
  try {
    const root = ext === 'obj' ? await new OBJLoader().loadAsync(url) : ext === 'fbx' ? await new FBXLoader().loadAsync(url) : (await new GLTFLoader().loadAsync(url)).scene;
    root.updateMatrixWorld(true); const kids = [];
    root.traverse(o => {
      if (!o.isMesh) return; const g = o.geometry; g.computeBoundingBox(); const b = g.boundingBox, pos = V(), q = new THREE.Quaternion(), sc = V(); o.matrixWorld.decompose(pos, q, sc);
      const c = b.getCenter(V()).applyMatrix4(o.matrixWorld).multiplyScalar(k), s = b.getSize(V()).multiply(sc.set(Math.abs(sc.x), Math.abs(sc.y), Math.abs(sc.z))).multiplyScalar(k);
      const mat = Array.isArray(o.material) ? o.material[0] : o.material, col = mat?.color ? mat.color.clone().convertLinearToSRGB() : new THREE.Color(0.7, 0.7, 0.7);
      kids.push({ c: 'MeshPart', n: o.name || 'Mesh', p: { Size: s.toArray().map(v => Math.max(0.05, +v.toFixed(3))), CFrame: matrixToCF(new THREE.Matrix4().compose(c, q, V(1, 1, 1))), Color: [col.r, col.g, col.b].map(v => Math.round(v * 255)), Material: 'SmoothPlastic' },
        a: { SourceFile: file.name, SourceMesh: o.name || 'Mesh', Tris: Math.round((g.index ? g.index.count : g.attributes.position.count) / 3) } });
    });
    if (!kids.length) throw new Error('no meshes in ' + file.name);
    return { c: 'Model', n: file.name.replace(/\.[^.]+$/, ''), k: kids };
  } finally { URL.revokeObjectURL(url); }
}

export class Library {
  constructor(app, test) { this.app = app; this.test = test; this.items = []; this.meshIds = {}; this.q = ''; this.folder = ''; this.kind = ''; this.cur = null; this.unit = 'studs'; }
  async load() {
    try { this.items = (await tx(this.test, 'items', 'readonly', s => s.getAll())) || []; this.meshIds = (await tx(this.test, 'meta', 'readonly', s => s.get('meshIds'))) || {}; }
    catch (e) { this.app.status('Library could not open: ' + e.message); }
    this.render();
  }
  get(id) { return this.items.find(i => i.id === id); }
  async put(list) {
    for (const it of list) { const i = this.items.findIndex(x => x.id === it.id); if (i >= 0) this.items[i] = it; else this.items.push(it); }
    await tx(this.test, 'items', 'readwrite', s => { for (const it of list) s.put(it); }); this.render();
  }
  async drop(it) { this.items = this.items.filter(x => x !== it); if (this.cur === it.id) this.cur = null; await tx(this.test, 'items', 'readwrite', s => s.delete(it.id)); this.render(); }
  async saveMeshIds() { await tx(this.test, 'meta', 'readwrite', s => s.put(this.meshIds, 'meshIds')); }
  folders() { return [...new Set(this.items.map(i => i.folder).filter(Boolean))].sort(); }

  // ---- adding
  async addJson(list, label) {
    const made = list.map(j => makeItem(j, this.folder)).filter(Boolean); if (!made.length) return this.app.status('Nothing with parts to add');
    await this.put(made); this.cur = made[0].id; this.render(); this.app.status(`${label}: ${made.length} model${made.length > 1 ? 's' : ''} in the LIBRARY`);
  }
  saveSelection() {
    const D = this.app.doc, top = D.topmost(this.app.selected()); if (!top.length) return this.app.status('Select what to save in the LIBRARY');
    const j = top.length === 1 ? D.toJSON(top[0]) : { c: 'Model', n: top[0].name, k: top.map(n => D.toJSON(n)) };
    this.addJson([j], 'Saved');
  }
  async importFiles(files) {
    for (const f of files) {
      try {
        if (/\.roultilib$/i.test(f.name)) { await this.restore(f); continue; }
        if (/\.rbxmx$/i.test(f.name)) { // one Folder of models = one library item per model, the folder's name as the library folder
          let items = readRbxmx(await f.text()); const keep = this.folder;
          if (items.length === 1 && items[0].c === 'Folder' && (items[0].k || []).length) { this.folder = items[0].n; items = items[0].k; }
          await this.addJson(items, 'Imported ' + f.name); this.folder = keep; continue;
        }
        await this.addJson([await load3D(f, this.unit)], 'Imported ' + f.name);
      } catch (e) { this.app.status(`${f.name}: ${e.message}`); }
    }
  }
  backup() { this.app.download('RoUltiLibrary.roultilib', JSON.stringify({ format: 'roulti-lib', v: 1, items: this.items, meshIds: this.meshIds }), 'application/json'); this.app.status(`Library backup: ${this.items.length} models`); }
  async restore(f) {
    const j = JSON.parse(await f.text()); if (j.format !== 'roulti-lib') throw new Error('not a library backup');
    Object.assign(this.meshIds, j.meshIds || {}); await this.saveMeshIds(); await this.put(j.items || []); this.app.status(`Restored ${j.items?.length || 0} library models`);
  }
  // MeshId map: every MeshPart from the same source mesh gets the uploaded id (here and on the map)
  async setMeshId(key, id) {
    id = id.trim(); if (/^\d+$/.test(id)) id = 'rbxassetid://' + id; if (id) this.meshIds[key] = id; else delete this.meshIds[key]; await this.saveMeshIds();
    const D = this.app.doc, hit = [...D.walk()].filter(n => n.cls === 'MeshPart' && meshKey({ a: n.attrs, n: n.name }) === key);
    if (hit.length) D.run('Mesh id', () => hit.forEach(n => D.set(n, 'p:MeshId', id || undefined)));
    this.app.status(id ? `MeshId set: ${key} (${hit.length} on the map)` : 'MeshId cleared');
  }
  withIds(j) { for (const q of flat(j)) { const k = q.c === 'MeshPart' && meshKey(q); if (k && this.meshIds[k]) q.p.MeshId = this.meshIds[k]; } return j; }

  // ---- panel (#libIn)
  render() {
    const host = document.getElementById('libIn'); if (!host) return;
    host.replaceChildren();
    const el = (tag, o = {}, ...kids) => { const e = Object.assign(document.createElement(tag), o); e.append(...kids); return e; };
    const b = (l, fn, cls = 'sm', title = '') => el('button', { textContent: l, onclick: fn, className: cls, title });
    const row = (cap, ...kids) => host.appendChild(el('div', { className: 'row' }, el('span', { className: 'cap', textContent: cap }), ...kids));
    const sel = (vals, cur, fn, all = 'ALL') => { const s = el('select'); s.add(new Option(all, '')); for (const v of vals) if (v) s.add(new Option(v.toUpperCase(), v, false, v === cur)); s.value = cur; s.onchange = () => fn(s.value); return s; };
    const q = el('input', { type: 'text', className: 'q', placeholder: 'SEARCH (names inside count: "kettle" finds the diner)', value: this.q });
    q.oninput = () => { this.q = q.value; this.drawCards(); }; q.onkeydown = e => e.stopPropagation(); host.append(q);
    row('SHOW', sel(this.folders(), this.folder, v => { this.folder = v; this.render(); }, 'ALL FOLDERS'), sel(TAGS.kind, this.kind, v => { this.kind = v; this.render(); }, 'ALL KINDS'));
    row('ADD', b('IMPORT', () => document.getElementById('libFile').click(), 'sm pri', '.rbxmx (Studio: Save to File), .glb / .obj / .fbx, or a .roultilib backup'), b('SAVE SELECTION', () => this.saveSelection(), 'sm', 'The selected parts / models become one library model'));
    const u = ['studs', 'meters'].map(v => { const x = b(v.toUpperCase(), () => { this.unit = v; this.render(); }, 'sm', v === 'studs' ? '3D files: 1 unit = 1 stud (the project rule)' : '3D files made in metres: 1 stud = 0.28 m'); x.classList.toggle('on', this.unit === v); return x; });
    row('3D UNIT', ...u);
    this.cards = host.appendChild(el('div', { className: 'libGrid' })); this.drawCards();
    const it = this.get(this.cur); if (it) this.details(host, it, el, b, row, sel);
    row('FILE', b('BACKUP', () => this.backup(), 'sm', 'Download the whole library + MeshId map (.roultilib)'), b('RESTORE', () => document.getElementById('libFile').click(), 'sm', 'Pick a .roultilib file'));
  }
  drawCards() {
    const box = this.cards; if (!box) return; box.replaceChildren();
    const found = search(this.items, this.q, this.folder, this.kind);
    if (!found.length) box.innerHTML = `<div class="tnote">${this.items.length ? 'Nothing matches.' : 'Empty. IMPORT a .rbxmx / .glb, or select parts and SAVE SELECTION.'}</div>`;
    for (const { it, why } of found.slice(0, 80)) {
      const c = document.createElement('button'); c.className = 'libCard' + (it.id === this.cur ? ' on' : '');
      c.title = `${it.name}\n${it.size.map(fmt).join(' x ')} studs · ${it.parts} parts · ~${it.tris} tris\n${Object.values(it.tags).filter(Boolean).join(' · ')}\nClick = place it`;
      c.innerHTML = (it.thumb ? `<img src="${it.thumb}" alt="">` : icon('model')) + `<b>${esc(it.name)}</b><i>${why ? esc(why) : it.size.map(fmt).join('x')}</i>`;
      c.onclick = () => this.pick(it); box.append(c);
    }
    if (found.length > 80) box.insertAdjacentHTML('beforeend', `<div class="tnote">+${found.length - 80} more: type to narrow</div>`);
  }
  pick(it) {
    this.cur = it.id; this.app.tools.s.libplace.id = it.id;
    if (this.app.tools.name === 'libplace') { this.app.tools.render(); this.app.tools.refresh(); } else this.app.setTool('libplace');
    this.render(); this.app.status(`PLACE ${it.name}: click in the view (R turns, [ ] height). Esc = done`);
  }
  details(host, it, el, b, row, sel) {
    const d = host.appendChild(el('div', { className: 'libInfo' }));
    const keep = (k, v) => { it[k] = v; this.put([it]); };
    const name = el('input', { type: 'text', value: it.name, onchange: e => keep('name', e.target.value.trim() || it.name), onkeydown: e => e.stopPropagation() });
    const fold = el('input', { type: 'text', value: it.folder, placeholder: 'folder', title: 'Library folder (type a new one)', onchange: e => keep('folder', e.target.value.trim()), onkeydown: e => e.stopPropagation() });
    d.append(el('div', { className: 'lbl', textContent: `${it.size.map(fmt).join(' x ')} studs · ${it.parts} parts · ~${it.tris} tris` }));
    const r = (cap, ...k) => d.appendChild(el('div', { className: 'row' }, el('span', { className: 'cap', textContent: cap }), ...k));
    r('NAME', name); r('FOLDER', fold);
    for (const k of Object.keys(TAGS)) r(k.toUpperCase(), sel(TAGS[k], it.tags[k] || '', v => { it.tags[k] = v; this.put([it]); }, k === 'room' ? 'ANY ROOM' : '-'));
    const meshes = [...new Map(flat(it.json).filter(q => q.c === 'MeshPart' && meshKey(q)).map(q => [meshKey(q), q])).keys()];
    if (meshes.length) {
      d.append(el('div', { className: 'lbl', textContent: 'MESH IDS (upload the mesh in Studio, paste its id)' }));
      for (const k of meshes.slice(0, 40)) { const i = el('input', { type: 'text', value: this.meshIds[k] || '', placeholder: 'rbxassetid://…', title: k, onchange: e => this.setMeshId(k, e.target.value), onkeydown: e => e.stopPropagation() }); r(k.split('/').pop().slice(0, 12), i); }
    }
    r('', b('PLACE', () => this.pick(it), 'sm pri'), b('RE-INDEX', () => { const m = makeItem(it.json, it.folder); Object.assign(it, { index: m.index, thumb: m.thumb, parts: m.parts, tris: m.tris }); this.put([it]); }, 'sm', 'Read the tree again + a new picture'),
      b('DELETE', () => { if (confirm(`Delete ${it.name} from the library?`)) this.drop(it); }, 'sm warn'));
  }
}

// ---- PLACE tool: floor / table / roof = on top of what you hover; on-wall = back against the wall, facing out; ceiling = hangs under it
export const LIB_TOOLS = {
  libplace: {
    title: 'PLACE', clicks: true, place: true, hidden: true,
    help: 'PLACE: click to place the LIBRARY model. It sits on what you hover (floor, table, terrain), its back on a wall (PLACE on-wall), or under a ceiling. R / [ ] turn and raise. Shift = off the grid.',
    s: { id: null, on: 'auto', snap: 1 },
    item(T, s) { return T.app.library.get(s.id); },
    ui(T, s) {
      const it = this.item(T, s); if (!it) return T.note('Pick a model in the LIBRARY box.');
      T.samplePv(flat(it.json).map(q => ({ p: q.p })), true);
      T.note(`${it.name}: ${it.size.map(fmt).join(' x ')} studs, ${it.parts} parts. Tag PLACE: ${it.tags.place}.`);
      T.chips('PUT', s, 'on', ['auto', 'on-floor', 'on-wall', 'ceiling'], ['BY TAG', 'ON TOP', 'ON WALL', 'CEILING']);
      T.chips('GRID', s, 'snap', [0, 0.5, 1, 2, 4], ['OFF', '0.5', '1', '2', '4']);
      T.placeRow();
    },
    spot(T, e) {
      const h = T.pick(e), tp = T.app.terrain.hit(e), cam = T.view.cam.position;
      if (tp && (!h || cam.distanceTo(tp) < cam.distanceTo(h.point))) return { p: tp, n: V(0, 1, 0) };
      if (h) return { p: h.point, n: h.normal, node: h.node };
      const g = T.ground(e, 0); return g && { p: g, n: V(0, 1, 0) };
    },
    make(T, s, e) {
      const it = this.item(T, s), sp = it && this.spot(T, e); if (!sp) return null;
      const on = s.on === 'auto' ? it.tags.place : s.on, sz = it.size, p = sp.p.clone(), Y = V(0, 1, 0); let R = new THREE.Matrix4();
      const g = e.shiftKey ? 0 : s.snap, sn = v => (g ? Math.round(v / g) * g : v);
      if (on === 'on-wall' && Math.abs(sp.n.y) < 0.5) { // back (+Z) against the wall, front (-Z) out along the wall normal
        const n = sp.n.clone().setY(0).normalize(), Z = n.clone().negate(), X = Y.clone().cross(Z); R.makeBasis(X, Y, Z); p.addScaledVector(n, sz[2] / 2); p.y = sn(p.y - sz[1] / 2);
      } else if (on === 'ceiling' && sp.n.y < -0.5) { p.y -= sz[1]; p.x = sn(p.x); p.z = sn(p.z); }
      else { p.x = sn(p.x); p.z = sn(p.z); }
      const j = this.withIds(T, Doc.reid(structuredClone(it.json))); xform(j, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).multiply(R));
      return { j: T.placed([j], p)[0], node: sp.node, it };
    },
    withIds(T, j) { return T.app.library.withIds(j); },
    hover(T, s, e) { const m = this.make(T, s, e); T.view.ghost(m ? flat(m.j).map(q => ({ Shape: q.p.Shape || 'Block', Size: q.p.Size, CFrame: q.p.CFrame, tint: 0x8fd0ff })) : []); },
    click(T, s, e) {
      const m = this.make(T, s, e); if (!m) return T.app.status('Pick a model in the LIBRARY first');
      let room = null; for (let p = m.node; p; p = p.parent) if (p.attrs?.HouseRoom) { room = p; break; } // furniture joins the room it stands in (cutaway views follow)
      let added; T.doc.run('Place ' + m.it.name, () => { added = T.doc.add(m.j, room || T.folder('Props')); });
      T.app.status(`Placed ${m.it.name}${room ? ' in ' + room.name : ''}. Click again for another, Esc = done`);
    },
    close(T) { T.view.ghost([]); },
  },
};

// STAMP (Bloxburg's clone button): click any object in the view to copy it, then click to place copies like PLACE
const LP = LIB_TOOLS.libplace;
LIB_TOOLS.stamp = { ...LP, title: 'STAMP', hidden: false,
  help: 'STAMP: click any object in the view to copy it, then click to place copies (on floors, walls, tables like PLACE). Alt + click = copy another. R / [ ] turn and raise.',
  s: { on: 'auto', snap: 1 },
  item(T) { return T.st.item; },
  ui(T, s) {
    const it = T.st.item; if (!it) return T.note('Click an object in the view to copy it (a part in a model copies the whole model; Shift + click = just that part).');
    T.samplePv(flat(it.json).map(q => ({ p: q.p })), true); T.note(`Copying ${it.name}: ${it.size.map(fmt).join(' x ')} studs, ${it.parts} parts.`);
    T.chips('PUT', s, 'on', ['auto', 'on-floor', 'on-wall', 'ceiling'], ['BY NAME', 'ON TOP', 'ON WALL', 'CEILING']); T.chips('GRID', s, 'snap', [0, 0.5, 1, 2, 4], ['OFF', '0.5', '1', '2', '4']); T.placeRow();
    T.buttons(['COPY ANOTHER', () => { T.st.item = null; T.render(); }], ['SAVE TO LIBRARY', () => T.app.library.addJson([it.json], 'Saved')]);
  },
  hover(T, s, e) { if (T.st.item) return LP.hover.call(this, T, s, e); const h = T.pick(e), n = h && (e.shiftKey ? h.node : T.app.owner(h.node)); T.view.ghost(n ? T.doc.partsUnder([n]).slice(0, 900).map(p => ({ Shape: p.props.Shape, Size: p.props.Size, CFrame: p.props.CFrame, tint: 0xffe28a })) : []); },
  click(T, s, e) {
    if (T.st.item && !e.altKey) return LP.click.call(this, T, s, e);
    const h = T.pick(e); if (!h) return T.app.status('STAMP: click an object to copy');
    const n = e.shiftKey ? h.node : T.app.owner(h.node), it = makeItem(T.doc.toJSON(n)); if (!it) return; it.json.n = it.name = n.name; T.st.item = it; T.render(); T.app.status(`STAMP: ${n.name} copied. Click to place copies, Alt + click = another`);
  },
};

export function librarySelfTest() {
  const j = { c: 'Model', n: 'Diner', k: [{ c: 'Part', n: 'Floor', p: { Size: [10, 1, 8], CFrame: { p: [5, 3, 0], r: [1, 0, 0, 0, 1, 0, 0, 0, 1] } } },
    { c: 'Model', n: 'Kettle', k: [{ c: 'Part', n: 'Kettle', p: { Size: [1, 1, 1], CFrame: { p: [5, 4, 0], r: [1, 0, 0, 0, 1, 0, 0, 0, 1] } } }] },
    { c: 'Model', n: 'kettle', k: [{ c: 'Part', n: 'Body', p: { Size: [1, 1, 1], CFrame: { p: [6, 4, 0], r: [1, 0, 0, 0, 1, 0, 0, 0, 1] } } }] }] };
  const b = boundsOf(j); console.assert(b.size[0] === 10 && b.lo[1] === 2.5, 'bounds');
  const ix = indexOf(j); console.assert(ix.kettle === 2 && !ix.part, 'index');
  const t = guessTags('Diner', b.size, ix); console.assert(t.kind === 'building' && t.zone === 'commercial', 'tags ' + JSON.stringify(t));
  console.assert(guessTags('Old Fridge', [3, 6, 3]).room === 'KITCHEN' && guessTags('Old Fridge', [3, 6, 3]).style === 'blight', 'room tag');
  const items = [{ name: 'Diner', folder: '', tags: t, index: ix, added: 1 }, { name: 'Kettle', folder: '', tags: guessTags('Kettle', [1, 1, 1]), index: {}, added: 2 }];
  const r = search(items, 'kettle'); console.assert(r.length === 2 && r[0].it.name === 'Kettle' && r[1].why === '2 kettle inside', 'search ' + JSON.stringify(r.map(x => x.why)));
  console.assert(search(items, 'dnr').length === 1, 'fuzzy');
  return 'library selfTest ok';
}
