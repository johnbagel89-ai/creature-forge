// Explorer tree + Properties panel (Studio names and layout, Creature Forge look: icons, folding section boxes).
import * as THREE from 'three';
import { MATERIALS } from './materials.js';
import { SHAPES } from './doc.js';
import { icon, section } from '../../shared/forge-ui.js';

const SHAPE_IC = { Block: 'cube', Wedge: 'wedge', CornerWedge: 'corner', Cylinder: 'cylinder', Ball: 'ball', Capsule: 'cylinder' };
const hexOf = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
export function nodeIcon(node, doc) { // parts show their shape in their own colour
  if (doc.isPart(node)) return icon(SHAPE_IC[node.props.Shape] || 'cube', hexOf(node.props.Color), 'tic');
  return icon(node === doc.root ? 'world' : node.cls === 'Model' ? 'model' : node.cls === 'Folder' ? 'folder' : 'attr', null, 'tic');
}

const h = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'cls') e.className = v; else if (v !== undefined && v !== false) e.setAttribute(k, v === true ? '' : v); } e.append(...kids.flat().filter(k => k != null)); return e; };
const r3 = v => Math.round(v * 1000) / 1000;

// ---------------- Explorer
export class Explorer {
  static ROW = 24; // px per row (style.css .node height, no gap)
  constructor(app) {
    this.app = app; this.doc = app.doc; this.el = document.getElementById('tree'); this.search = document.getElementById('search');
    this.open = new Set([this.doc.root.id]); this.dragIds = null;
    this.search.addEventListener('input', () => this.render());
    this.el.addEventListener('scroll', () => this.paint());
  }
  reveal(node) { for (let p = node.parent; p; p = p.parent) this.open.add(p.id); }
  // Only the rows in sight are drawn (thousands of loose parts made every click rebuild every row)
  render() {
    const q = this.search.value.trim().toLowerCase(), list = this.list = [];
    if (q) { for (const d of this.doc.walk()) if (d !== this.doc.root && d.name.toLowerCase().includes(q)) list.push([d, 0, true]); }
    else { const walk = (n, depth) => { list.push([n, depth, false]); if (this.open.has(n.id)) for (const k of n.kids) walk(k, depth + 1); }; walk(this.doc.root, 0); }
    const sel = new Set(this.app.sel), at = list.findIndex(([n]) => sel.has(n.id)), H = Explorer.ROW, top = this.el.scrollTop, view = this.el.clientHeight || 300;
    if (at >= 0 && (at * H < top || (at + 1) * H > top + view)) this.el.scrollTop = Math.max(0, at * H - view / 2); // keep the selection in sight
    this.paint();
  }
  paint() {
    const list = this.list || [], H = Explorer.ROW, sel = new Set(this.app.sel), view = this.el.clientHeight || 300;
    const a = Math.max(0, Math.floor(this.el.scrollTop / H) - 10), b = Math.min(list.length, a + Math.ceil(view / H) + 20);
    const frag = document.createDocumentFragment(), pad = px => h('div', { style: `height:${px}px;flex:none` });
    frag.append(pad(a * H));
    for (let i = a; i < b; i++) frag.append(this.row(list[i][0], list[i][1], sel, list[i][2]));
    frag.append(pad((list.length - b) * H));
    if (!list.length) frag.append(h('div', { cls: 'empty' }, 'No match'));
    this.el.replaceChildren(frag);
  }
  row(node, depth, sel, flat) {
    const tw = h('span', { cls: 'tw' }, node.kids.length && !flat ? (this.open.has(node.id) ? '▾' : '▸') : '');
    tw.addEventListener('click', e => { e.stopPropagation(); this.open.has(node.id) ? this.open.delete(node.id) : this.open.add(node.id); this.render(); });
    const nm = h('span', { cls: 'nm' }, node.name);
    const ic = h('span', { style: 'display:contents' }); ic.innerHTML = nodeIcon(node, this.doc);
    const el = h('div', { cls: 'node' + (sel.has(node.id) ? ' on' : ''), draggable: node !== this.doc.root ? 'true' : false, style: `padding-left:${4 + depth * 14}px` },
      tw, ic, nm, flat || node.cls !== node.name ? h('span', { cls: 'kind' }, flat ? this.path(node) : node.cls) : null);
    el.addEventListener('click', e => { if (node === this.doc.root) return this.app.select([], false); this.app.select([node], e.shiftKey || e.ctrlKey, true); });
    el.addEventListener('dblclick', e => { if (node === this.doc.root) return; e.stopPropagation(); this.rename(node, nm); });
    el.addEventListener('dragstart', e => { const ids = sel.has(node.id) ? [...sel] : [node.id]; this.dragIds = ids; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ids.join(',')); });
    el.addEventListener('dragover', e => { if (!this.dragIds) return; e.preventDefault(); el.classList.add('drop'); });
    el.addEventListener('dragleave', () => el.classList.remove('drop'));
    el.addEventListener('drop', e => { e.preventDefault(); el.classList.remove('drop'); const ids = this.dragIds; this.dragIds = null; if (ids) this.app.reparent(ids.map(i => this.doc.get(i)).filter(Boolean), node); });
    return el;
  }
  path(node) { const a = []; for (let p = node.parent; p && p !== this.doc.root; p = p.parent) a.unshift(p.name); return a.join(' / '); }
  rename(node, span) {
    const inp = h('input', { type: 'text', value: node.name });
    const done = ok => { if (ok && inp.value.trim() && inp.value !== node.name) this.doc.run('Rename', () => this.doc.set(node, 'name', inp.value.trim())); else this.render(); };
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); e.stopPropagation(); });
    inp.addEventListener('blur', () => done(true));
    span.replaceWith(inp); inp.select();
  }
}

// ---------------- Properties
const BOOL = 'bool', NUM = 'num', V3 = 'v3', COL = 'color', MAT = 'mat', SHAPE = 'shape';
const PART_LAYOUT = [
  ['Appearance', [['Color', COL], ['Material', MAT], ['Transparency', NUM], ['Reflectance', NUM], ['CastShadow', BOOL]]],
  ['Transform', [['Size', V3], ['Position', V3], ['Orientation', V3]]],
  ['Part', [['Shape', SHAPE], ['Anchored', BOOL], ['Locked', BOOL]]],
  ['Collision', [['CanCollide', BOOL], ['CanTouch', BOOL], ['CanQuery', BOOL]]],
];

const JUMP = { Color: 'color', Material: 'mat', Size: 'size', Position: 'pos', Orientation: 'rot', Shape: 'shape' }; // quick bar targets (data-q)

export function orientationOf(cf) {
  const m = new THREE.Matrix4().set(cf.r[0], cf.r[1], cf.r[2], 0, cf.r[3], cf.r[4], cf.r[5], 0, cf.r[6], cf.r[7], cf.r[8], 0, 0, 0, 0, 1);
  const e = new THREE.Euler().setFromRotationMatrix(m, 'YXZ'); // Roblox Orientation = Y, then X, then Z
  return [e.x, e.y, e.z].map(v => r3(THREE.MathUtils.radToDeg(v)) + 0);
}
export function rotationFrom(deg) {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...deg.map(THREE.MathUtils.degToRad), 'YXZ')), e = m.elements;
  return [e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]].map(v => Math.round(v * 1e6) / 1e6 + 0);
}

export class Properties {
  constructor(app) { this.app = app; this.doc = app.doc; this.el = document.getElementById('props'); }
  render() {
    const nodes = this.app.selected(), el = this.el, keep = el.closest('.side')?.scrollTop;
    el.replaceChildren();
    if (!nodes.length) { section(el, 'DATA').append(h('div', { cls: 'note' }, 'Click a part in the view or the EXPLORER. Round icons pop up over it: click one to jump to that setting here. Shift + click picks more; changes here then hit all of them.')); return; }
    const first = nodes[0], parts = nodes.filter(n => this.doc.isPart(n));
    let box;
    const cat = t => { box = section(el, t); };
    const row = (label, q, ...input) => { const r = h('div', { cls: 'prow' }, h('label', { title: label }, label), ...input); if (q) r.dataset.q = q; box.append(r); };
    cat(nodes.length > 1 ? `DATA · ${nodes.length} selected` : 'DATA');
    row('Name', null, this.text(first.name, v => this.each(nodes, n => this.doc.set(n, 'name', v), 'Rename')));
    row('ClassName', null, h('span', { cls: 'lbl' }, first.cls));
    if (parts.length) {
      const p = parts[0].props;
      for (const [title, list] of PART_LAYOUT) {
        cat(title.toUpperCase());
        for (const [key, type] of list) {
          if (key === 'Shape' && !parts.every(n => n.cls === 'Part')) continue;
          row(key, JUMP[key], this.input(type, key, p, parts));
        }
      }
    }
    cat('ATTRIBUTES');
    for (const [k, v] of Object.entries(first.attrs)) row(k, null, this.attrInput(k, v, nodes));
    box.append(this.attrAdder(nodes));
    cat('TAGS');
    box.append(h('div', { cls: 'tagz' }, ...first.tags.map(t => h('span', { cls: 'tagchip', title: 'Click to remove', onclick: () => this.each(nodes, n => this.doc.set(n, 'tags', n.tags.filter(x => x !== t)), 'Remove tag') }, t))));
    const tin = h('input', { type: 'text', placeholder: '+ TAG (Enter)' });
    tin.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && tin.value.trim()) { const t = tin.value.trim(); this.each(nodes, n => n.tags.includes(t) || this.doc.set(n, 'tags', [...n.tags, t]), 'Add tag'); } });
    box.append(tin);
    if (first.raw.length) box.append(h('div', { cls: 'note' }, `+ ${first.raw.length} other Studio properties kept as they are`));
    if (keep != null) el.closest('.side').scrollTop = keep;
  }
  each(nodes, fn, label) { this.doc.run(label, () => nodes.forEach(fn)); }
  text(v, set) {
    const i = h('input', { type: 'text', value: v });
    i.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') i.blur(); });
    i.addEventListener('change', () => set(i.value)); return i;
  }
  number(v, set) {
    const i = h('input', { type: 'number', step: 'any', value: r3(v) });
    i.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') i.blur(); });
    i.addEventListener('change', () => { const n = parseFloat(i.value); if (Number.isFinite(n)) set(n); }); return i;
  }
  input(type, key, p, parts) {
    const setAll = (k, fn, label = 'Set ' + key) => this.each(parts, n => this.doc.set(n, 'p:' + k, fn(n)), label);
    if (type === BOOL) { const c = h('input', { type: 'checkbox' }); c.checked = !!p[key]; c.addEventListener('change', () => setAll(key, () => c.checked)); return c; }
    if (type === NUM) return this.number(p[key], v => setAll(key, () => Math.max(0, Math.min(1, v))));
    if (type === MAT || type === SHAPE) {
      const s = h('select', {}, ...(type === MAT ? MATERIALS : SHAPES).map(m => h('option', { value: m }, m))); s.value = p[key];
      s.addEventListener('change', () => setAll(key, () => s.value)); s.addEventListener('keydown', e => e.stopPropagation()); return s;
    }
    if (type === COL) {
      const hex = '#' + p.Color.map(v => v.toString(16).padStart(2, '0')).join('');
      const c = h('input', { type: 'color', value: hex }), t = h('input', { type: 'text', value: p.Color.join(', ') });
      const apply = rgb => setAll('Color', () => rgb, 'Colour');
      c.addEventListener('change', () => apply([1, 3, 5].map(i => parseInt(c.value.slice(i, i + 2), 16))));
      t.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') t.blur(); });
      t.addEventListener('change', () => { const a = t.value.split(/[ ,]+/).map(Number); if (a.length === 3 && a.every(v => v >= 0 && v <= 255)) apply(a.map(Math.round)); });
      return h('div', { style: 'display:flex;gap:4px' }, c, t);
    }
    // Vector3 rows
    const cur = key === 'Size' ? p.Size : key === 'Position' ? p.CFrame.p : orientationOf(p.CFrame);
    const box = h('div', { cls: 'v3' });
    cur.forEach((v, i) => box.append(this.number(v, nv => {
      if (key === 'Size') setAll('Size', n => { const s = n.props.Size.slice(); s[i] = Math.max(0.05, nv); return s; });
      else if (key === 'Position') setAll('CFrame', n => { const c = structuredClone(n.props.CFrame); c.p[i] = nv; return c; }, 'Move');
      else setAll('CFrame', n => { const o = orientationOf(n.props.CFrame); o[i] = nv; return { p: n.props.CFrame.p.slice(), r: rotationFrom(o) }; }, 'Rotate');
    })));
    return box;
  }
  attrInput(k, v, nodes) {
    const set = nv => this.each(nodes, n => this.doc.set(n, 'a:' + k, nv), 'Set attribute');
    const del = h('button', { cls: 'sm', title: 'Remove attribute', onclick: () => this.each(nodes, n => this.doc.set(n, 'a:' + k, undefined), 'Remove attribute') }, '×');
    let inp;
    if (typeof v === 'boolean') { inp = h('input', { type: 'checkbox' }); inp.checked = v; inp.addEventListener('change', () => set(inp.checked)); }
    else if (typeof v === 'number') inp = this.number(v, set);
    else if (typeof v === 'string') inp = this.text(v, set);
    else inp = h('span', { cls: 'lbl' }, JSON.stringify(v));
    return h('div', { style: 'display:flex;gap:4px;align-items:center' }, inp, del);
  }
  attrAdder(nodes) {
    const name = h('input', { type: 'text', placeholder: '+ ATTRIBUTE NAME' }), type = h('select', {}, h('option', { value: 'string' }, 'TEXT'), h('option', { value: 'number' }, 'NUMBER'), h('option', { value: 'bool' }, 'TRUE/FALSE'));
    const add = () => { const k = name.value.trim(); if (!/^[A-Za-z0-9_]{1,100}$/.test(k)) return this.app.status('Attribute names: letters, digits and _ only'); const v = type.value === 'number' ? 0 : type.value === 'bool' ? false : ''; this.each(nodes, n => n.attrs[k] === undefined && this.doc.set(n, 'a:' + k, v), 'Add attribute'); };
    name.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') add(); });
    return h('div', { style: 'display:grid;grid-template-columns:1fr 90px auto;gap:4px' }, name, type, h('button', { cls: 'sm', onclick: add }, 'ADD'));
  }
}
