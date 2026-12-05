// The map document: a Roblox-shaped instance tree (ClassName, Name, Properties, Attributes, Tags, children).
// Every edit goes through a transaction of small ops, so each user action is one undo step.

export const CONTAINERS = new Set(['Workspace', 'Model', 'Folder']);
export const PART_CLASSES = new Set(['Part', 'WedgePart', 'CornerWedgePart', 'TrussPart', 'MeshPart', 'SpawnLocation', 'Seat']);
export const SHAPES = ['Block', 'Wedge', 'CornerWedge', 'Cylinder', 'Ball', 'Capsule'];

export const IDENT = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export function partDefaults() {
  return {
    Size: [4, 1, 2], CFrame: { p: [0, 0.5, 0], r: IDENT.slice() }, Color: [163, 162, 165], Material: 'Plastic', Shape: 'Block',
    Transparency: 0, Reflectance: 0, Anchored: true, Locked: false, CastShadow: true, CanCollide: true, CanTouch: true, CanQuery: true,
  };
}

let nextId = 1;
const clone = v => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

export class Doc {
  constructor() {
    this.byId = new Map();
    this.listeners = [];
    this.undoStack = []; this.redoStack = [];
    this.tx = null;
    this.root = this._make({ c: 'Workspace', n: 'Workspace' }, null);
  }

  // ---- building nodes (no undo; used by ops and loading)
  _make(j, parent) {
    const node = { id: j.id && !this.byId.has(j.id) ? j.id : 'n' + nextId++, cls: j.c, name: j.n ?? j.c, props: clone(j.p) || {}, attrs: clone(j.a) || {},
      tags: clone(j.t) || [], raw: j.raw ? j.raw.slice() : [], ref: j.ref, kids: [], parent }; // ref = Studio referent, kept so Ref properties stay valid
    const num = +String(node.id).slice(1); if (num >= nextId) nextId = num + 1;
    if (PART_CLASSES.has(node.cls)) node.props = Object.assign(partDefaults(), node.props);
    this.byId.set(node.id, node);
    for (const k of j.k || []) node.kids.push(this._make(k, node));
    return node;
  }
  toJSON(node) {
    const j = { id: node.id, c: node.cls, n: node.name, p: clone(node.props) };
    if (Object.keys(node.attrs).length) j.a = clone(node.attrs);
    if (node.tags.length) j.t = node.tags.slice();
    if (node.raw.length) j.raw = node.raw.slice();
    if (node.ref) j.ref = node.ref;
    if (node.kids.length) j.k = node.kids.map(k => this.toJSON(k));
    return j;
  }
  // Fresh ids for pasted / duplicated / imported trees.
  static reid(j) { delete j.id; delete j.ref; (j.k || []).forEach(Doc.reid); return j; }

  // ---- queries
  get(id) { return this.byId.get(id); }
  isPart(n) { return PART_CLASSES.has(n.cls); }
  *walk(node = this.root) { yield node; for (const k of node.kids) yield* this.walk(k); }
  partsUnder(nodes) { const out = new Set(); for (const n of nodes) for (const d of this.walk(n)) if (this.isPart(d)) out.add(d); return [...out]; }
  isAncestor(a, b) { for (let p = b.parent; p; p = p.parent) if (p === a) return true; return false; }
  // Drop nodes whose ancestor is also in the list (moving a Model already moves its parts).
  topmost(nodes) { const s = new Set(nodes); return nodes.filter(n => { for (let p = n.parent; p; p = p.parent) if (s.has(p)) return false; return true; }); }

  // ---- events
  on(fn) { this.listeners.push(fn); }
  emit(info) { for (const fn of this.listeners) fn(info); }

  // ---- transactions
  begin(label) { if (!this.tx) this.tx = { label, ops: [], info: { added: new Set(), removed: new Set(), changed: new Set(), tree: false } }; this.tx.depth = (this.tx.depth || 0) + 1; }
  commit() {
    const tx = this.tx; if (!tx || --tx.depth > 0) return;
    this.tx = null;
    if (tx.ops.length) { this.undoStack.push(tx); if (this.undoStack.length > 300) this.undoStack.shift(); this.redoStack.length = 0; }
    this.emit(tx.info);
  }
  run(label, fn) { this.begin(label); try { return fn(); } finally { this.commit(); } }
  _rec(op) { if (!this.tx) throw new Error('edit outside a transaction'); this.tx.ops.push(op); this._apply(op, false, this.tx.info); }

  _apply(op, inverse, info) {
    const t = op.t;
    if ((t === 'add') !== inverse && (t === 'add' || t === 'remove')) { // insert
      const parent = this.get(op.parent);
      const node = this._make(op.json, parent);
      parent.kids.splice(Math.min(op.index, parent.kids.length), 0, node);
      for (const d of this.walk(node)) { info.added.add(d.id); info.removed.delete(d.id); }
      info.tree = true;
    } else if (t === 'add' || t === 'remove') { // delete
      const node = this.get(op.json.id);
      const parent = node.parent; parent.kids.splice(parent.kids.indexOf(node), 1);
      for (const d of [...this.walk(node)]) { this.byId.delete(d.id); info.removed.add(d.id); info.added.delete(d.id); info.changed.delete(d.id); }
      info.tree = true;
    } else if (t === 'set') {
      const node = this.get(op.id); const v = clone(inverse ? op.before : op.after);
      if (op.key === 'name') node.name = v; else if (op.key === 'tags') node.tags = v;
      else { const bag = op.key.startsWith('a:') ? node.attrs : node.props; const k = op.key.slice(2);
        if (v === undefined) delete bag[k]; else bag[k] = v; }
      info.changed.add(node.id); if (op.key === 'name') info.tree = true;
    } else if (t === 'move') {
      const node = this.get(op.id); const [pid, idx] = inverse ? [op.from, op.fromIndex] : [op.to, op.toIndex];
      node.parent.kids.splice(node.parent.kids.indexOf(node), 1);
      const np = this.get(pid); np.kids.splice(Math.min(idx, np.kids.length), 0, node); node.parent = np;
      info.tree = true; for (const d of this.walk(node)) info.changed.add(d.id);
    }
  }

  undo() { return this._step(this.undoStack, this.redoStack, true); }
  redo() { return this._step(this.redoStack, this.undoStack, false); }
  _step(from, to, inverse) {
    const tx = from.pop(); if (!tx) return null;
    const info = { added: new Set(), removed: new Set(), changed: new Set(), tree: false };
    const ops = inverse ? [...tx.ops].reverse() : tx.ops;
    for (const op of ops) this._apply(op, inverse, info);
    to.push(tx); this.emit(info); return tx.label;
  }

  // ---- edit helpers (call inside run())
  add(json, parent = this.root, index = parent.kids.length) {
    this._rec({ t: 'add', json: clone(json), parent: parent.id, index });
    const node = parent.kids[Math.min(index, parent.kids.length - 1)];
    // record the ids the add got, so redo rebuilds the same ids
    this.tx.ops[this.tx.ops.length - 1].json = this.toJSON(node);
    return node;
  }
  remove(node) {
    if (node === this.root) return;
    this._rec({ t: 'remove', json: this.toJSON(node), parent: node.parent.id, index: node.parent.kids.indexOf(node) });
  }
  set(node, key, value) { // key: 'name', 'tags', 'p:Size', 'a:MyAttr'
    const cur = key === 'name' ? node.name : key === 'tags' ? node.tags : (key.startsWith('a:') ? node.attrs : node.props)[key.slice(2)];
    if (JSON.stringify(cur) === JSON.stringify(value)) return;
    this._rec({ t: 'set', id: node.id, key, before: clone(cur), after: clone(value) });
  }
  move(node, parent, index = parent.kids.length) {
    if (node === parent || this.isAncestor(node, parent)) return;
    const fromIndex = node.parent.kids.indexOf(node);
    if (node.parent === parent && index > fromIndex) index--;
    this._rec({ t: 'move', id: node.id, from: node.parent.id, fromIndex, to: parent.id, toIndex: index });
  }

  // Replace everything (new map / open file). Clears undo.
  load(rootJson) {
    for (const k of [...this.root.kids]) for (const d of this.walk(k)) this.byId.delete(d.id);
    this.root.kids = [];
    for (const k of rootJson.k || []) this.root.kids.push(this._make(k, this.root));
    this.undoStack.length = this.redoStack.length = 0;
    this.emit({ added: new Set([...this.byId.keys()]), removed: new Set(), changed: new Set(), tree: true, reset: true });
  }
}
