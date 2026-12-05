// Map Forge app: wires the document, the 3D view, the panels, menus, keys, saves and the .rbxmx export.
import { Doc } from './doc.js';
import { View } from './view.js';
import { Explorer, Properties } from './ui.js';
import { writeRbxmx, readRbxmx } from './rbxmx.js';
import * as store from './store.js';
import { Tools, CLICK_TOOLS, SELECTION_TOOLS, toolTitle } from './tools.js';
import { selfTest } from './build.js';

const TEST = location.pathname.includes('-test');
const $ = id => document.getElementById(id);

const INSERTS = { // label -> [Shape, Size]
  BLOCK: ['Block', [4, 1, 2]], WEDGE: ['Wedge', [4, 1, 2]], CORNER: ['CornerWedge', [2, 2, 2]], CYLINDER: ['Cylinder', [2, 2, 2]], BALL: ['Ball', [2, 2, 2]],
};

class App {
  constructor() {
    this.doc = new Doc(); this.sel = []; this.clip = null; this.name = 'RoUltiMap'; this.showHidden = false;
    this.view = new View($('view'), this);
    this.tools = new Tools(this);
    this.explorer = new Explorer(this); this.props = new Properties(this);
    this.doc.on(info => this.changed(info));
    this.buildToolbar(); this.buildMenus(); this.bindKeys();
    if (TEST) { document.title += ' (TEST)'; $('menubar').querySelector('.brand').insertAdjacentHTML('beforeend', '<b class="test">// TEST BUILD</b>'); }
    window.__map = this; this.selfTest = selfTest; // debug + tests
  }
  async start() {
    const saved = await store.load(TEST).catch(() => null);
    if (saved?.root) { this.name = saved.name || this.name; this.doc.load(saved.root); this.status('Restored your last map'); this.view.focus([]); }
    else { this.renderPanels(); this.status('Ready. INSERT a part, or FILE > IMPORT .RBXMX'); }
  }

  // ---- selection
  selected() { return this.sel.map(id => this.doc.get(id)).filter(Boolean); }
  owner(node, alt) { // Studio rule: clicking a part inside a Model selects the Model (Alt = the part itself)
    if (alt || !node) return node;
    let top = node;
    for (let p = node.parent; p && p.cls === 'Model'; p = p.parent) top = p;
    return top;
  }
  select(nodes, add, fromTree) {
    let ids = nodes.map(n => n.id);
    if (add) { const s = new Set(this.sel); for (const id of ids) s.has(id) ? s.delete(id) : s.add(id); ids = [...s]; }
    this.sel = ids;
    if (!fromTree) for (const n of nodes) this.explorer.reveal(n);
    this.view.refreshSelection(); this.renderPanels(); this.tools.refresh();
  }
  clickSelect(node, add, alt) { const o = this.owner(node, alt); this.select(o ? [o] : [], add); }
  boxSelect(nodes, add) { const s = [...new Set(nodes.map(n => this.owner(n, false)))]; this.select(s, add); }

  // ---- doc changed
  changed(info) {
    if (info.removed.size) this.sel = this.sel.filter(id => !info.removed.has(id));
    this.view.sync(info); this.renderPanels(info.tree); this.tools.refresh();
    clearTimeout(this.saveT); this.saveT = setTimeout(() => this.autosave(), 1200);
  }
  renderPanels() { this.explorer.render(); this.props.render(); this.stats(); }
  stats() { let parts = 0; for (const n of this.doc.walk()) if (this.doc.isPart(n)) parts++; $('stats').textContent = `${parts} parts · ${this.sel.length} selected`; }
  tick() { this.tools.tick(); } // every frame (measure labels follow the camera)
  status(t) { $('status').textContent = t; }
  async autosave() { try { await store.save(TEST, { name: this.name, root: this.doc.toJSON(this.doc.root) }); } catch (e) { this.status('Autosave failed: ' + e.message); } }

  // ---- actions
  insert(kind) {
    const parent = this.sel.length === 1 && ['Model', 'Folder'].includes(this.doc.get(this.sel[0])?.cls) ? this.doc.get(this.sel[0]) : this.doc.root;
    let node;
    this.doc.run('Insert ' + kind, () => {
      if (kind === 'MODEL' || kind === 'FOLDER') node = this.doc.add({ c: kind === 'MODEL' ? 'Model' : 'Folder', n: kind === 'MODEL' ? 'Model' : 'Folder' }, parent);
      else {
        const [shape, size] = INSERTS[kind], p = this.view.dropPoint();
        node = this.doc.add({ c: 'Part', n: 'Part', p: { Shape: shape, Size: size.slice(), CFrame: { p: [p[0], p[1] + size[1] / 2, p[2]], r: [1, 0, 0, 0, 1, 0, 0, 0, 1] } } }, parent);
      }
    });
    this.select([node]); if (this.view.mode === 'select') this.setTool('move');
  }
  del() { const top = this.doc.topmost(this.selected()); if (!top.length) return; this.doc.run('Delete', () => top.forEach(n => this.doc.remove(n))); this.status(`Deleted ${top.length}`); }
  copy(cut) { const top = this.doc.topmost(this.selected()); if (!top.length) return; this.clip = top.map(n => this.doc.toJSON(n)); this.status(`Copied ${top.length}`); if (cut) this.del(); }
  paste(list = this.clip, label = 'Paste') {
    if (!list?.length) return;
    const parent = this.doc.root; const added = [];
    this.doc.run(label, () => { for (const j of list) added.push(this.doc.add(Doc.reid(structuredClone(j)), parent)); });
    this.select(added);
  }
  duplicate() {
    const top = this.doc.topmost(this.selected()); if (!top.length) return;
    const added = [];
    this.doc.run('Duplicate', () => { for (const n of top) added.push(this.doc.add(Doc.reid(this.doc.toJSON(n)), n.parent, n.parent.kids.indexOf(n) + 1)); });
    this.select(added);
  }
  group() {
    const top = this.doc.topmost(this.selected()); if (!top.length) return;
    let m; this.doc.run('Group', () => { m = this.doc.add({ c: 'Model', n: 'Model' }, top[0].parent, top[0].parent.kids.indexOf(top[0])); for (const n of top) this.doc.move(n, m); });
    this.select([m]);
  }
  ungroup() {
    const boxes = this.selected().filter(n => n.cls === 'Model' || n.cls === 'Folder'); if (!boxes.length) return;
    const freed = [];
    this.doc.run('Ungroup', () => { for (const b of boxes) { let i = b.parent.kids.indexOf(b); for (const k of [...b.kids]) { this.doc.move(k, b.parent, ++i); freed.push(k); } this.doc.remove(b); } });
    this.select(freed);
  }
  reparent(nodes, target) {
    const top = this.doc.topmost(nodes).filter(n => n !== target && !this.doc.isAncestor(n, target));
    if (top.length) this.doc.run('Move to ' + target.name, () => top.forEach(n => this.doc.move(n, target)));
    this.explorer.open.add(target.id); this.explorer.render();
  }
  selectAll() { this.select([...this.doc.root.kids]); }
  undo() { const l = this.doc.undo(); this.status(l ? 'Undo: ' + l : 'Nothing to undo'); }
  redo() { const l = this.doc.redo(); this.status(l ? 'Redo: ' + l : 'Nothing to redo'); }
  setTool(t) {
    const build = CLICK_TOOLS.includes(t) || SELECTION_TOOLS.includes(t);
    if (build) { this.view.setMode('tool'); this.tools.open(t); } else { this.tools.close(); this.view.setMode(t); }
    for (const b of document.querySelectorAll('#tools button, #build button, #buildSel button')) b.classList.toggle('on', b.dataset.t === t);
  }
  setSnap(s) { this.view.grid_ = s; for (const b of $('snaps').children) b.classList.toggle('on', +b.dataset.s === s); if (this.tools.name === 'sizes') this.tools.render(); }

  // ---- files
  download(name, text, type = 'application/xml') {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type })), download: name });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  exportRbxmx(selectionOnly) {
    let items;
    if (selectionOnly) { items = this.doc.topmost(this.selected()).map(n => this.doc.toJSON(n)); if (!items.length) return this.status('Select something to export'); }
    else items = [{ c: 'Folder', n: this.name, k: this.doc.root.kids.map(n => this.doc.toJSON(n)) }];
    const xml = writeRbxmx(items); this.download(`${this.name}${selectionOnly ? '_selection' : ''}.rbxmx`, xml);
    this.status('Exported. In Studio: drag the .rbxmx file into the 3D view (or right-click Workspace > Insert from File)');
    return xml;
  }
  // Studio Sync (owner's local server on 127.0.0.1:8777): POST the map, then the MAP LINE in Studio loads it.
  async sendToStudio() {
    const xml = writeRbxmx([{ c: 'Folder', n: this.name, k: this.doc.root.kids.map(n => this.doc.toJSON(n)) }]);
    const line = 'loadstring(game:GetService("HttpService"):GetAsync("http://127.0.0.1:8777/map.luau", true))()()';
    try {
      const r = await fetch('http://127.0.0.1:8777/map', { method: 'POST', headers: { 'Content-Type': 'application/xml' }, body: xml });
      if (!r.ok) throw new Error(await r.text());
      await navigator.clipboard.writeText(line).catch(() => {});
      this.status('Sent. MAP LINE copied: paste it in the Studio command bar (View > Command Bar), press Enter');
    } catch (e) { this.status('Studio Sync not reachable: start studio-sync/sync.py, or use EXPORT .RBXMX (' + e.message + ')'); }
  }
  importRbxmx(text, fileName = 'import') {
    let items; try { items = readRbxmx(text); } catch (e) { return this.status(e.message); }
    const added = [];
    this.doc.run('Import ' + fileName, () => { for (const j of items) added.push(this.doc.add(Doc.reid(j))); });
    this.select(added); this.view.focus(added); this.status(`Imported ${fileName}`);
  }
  saveProject() { this.download(`${this.name}.roulti`, JSON.stringify({ format: 'roulti-map', v: 1, name: this.name, root: this.doc.toJSON(this.doc.root) }), 'application/json'); this.status('Saved project file'); }
  openFile(file) {
    file.text().then(text => {
      if (/\.rbxmx$/i.test(file.name)) return this.importRbxmx(text, file.name);
      try { const j = JSON.parse(text); if (j.format !== 'roulti-map') throw 0; this.name = j.name || this.name; this.doc.load(j.root); this.sel = []; this.renderPanels(); this.view.focus([]); this.status('Opened ' + file.name); }
      catch { this.status('Not a Map Forge project file'); }
    });
  }
  newMap() { if (this.doc.root.kids.length && !confirm('Start a new empty map? Save the project first if you want to keep this one.')) return; this.name = 'RoUltiMap'; this.doc.load({ k: [] }); this.sel = []; this.renderPanels(); this.status('New map'); }
  rename() { const n = prompt('Map name (the exported Folder gets this name)', this.name); if (n?.trim()) { this.name = n.trim().replace(/[^\w -]/g, ''); this.autosave(); this.status('Map name: ' + this.name); } }

  // ---- UI
  buildToolbar() {
    const tools = [['select', 'SELECT', 'Ctrl+1 / Esc'], ['move', 'MOVE', 'G / Ctrl+2'], ['scale', 'SCALE', 'T / Ctrl+3'], ['rotate', 'ROTATE', 'R / Ctrl+4']];
    for (const [t, l, k] of tools) { const b = Object.assign(document.createElement('button'), { textContent: l, title: k, onclick: () => this.setTool(t) }); b.dataset.t = t; $('tools').append(b); }
    for (const [grp, list] of [['build', CLICK_TOOLS], ['buildSel', SELECTION_TOOLS]]) for (const t of list) { const b = Object.assign(document.createElement('button'), { textContent: toolTitle(t), onclick: () => (this.tools.name === t ? this.setTool('select') : this.setTool(t)) }); b.dataset.t = t; $(grp).append(b); }
    for (const s of [0, 0.5, 1, 2, 4]) { const b = Object.assign(document.createElement('button'), { textContent: s ? s + '' : 'OFF', title: s ? `Move / size in ${s}-stud steps` : 'No snap', onclick: () => this.setSnap(s) }); b.dataset.s = s; $('snaps').append(b); }
    for (const k of [...Object.keys(INSERTS), 'MODEL', 'FOLDER']) $('inserts').append(Object.assign(document.createElement('button'), { textContent: k, onclick: () => this.insert(k) }));
    $('bExport').onclick = () => this.exportRbxmx(false);
    $('bSend').onclick = () => this.sendToStudio();
    $('fileIn').onchange = e => { const f = e.target.files[0]; if (f) this.openFile(f); e.target.value = ''; };
    this.setTool('select'); this.setSnap(1);
  }
  buildMenus() {
    const M = {
      FILE: [['New map', () => this.newMap()], ['Open project / import .rbxmx…', () => $('fileIn').click(), 'Ctrl+O'], ['Save project (.roulti)', () => this.saveProject(), 'Ctrl+S'], '-',
        ['Export map .rbxmx', () => this.exportRbxmx(false), 'Ctrl+E'], ['Export selection .rbxmx', () => this.exportRbxmx(true)], ['Send to Studio (Studio Sync)', () => this.sendToStudio()], '-', ['Map name…', () => this.rename()]],
      EDIT: [['Undo', () => this.undo(), 'Ctrl+Z'], ['Redo', () => this.redo(), 'Ctrl+Y'], '-', ['Copy', () => this.copy(), 'Ctrl+C'], ['Cut', () => this.copy(true), 'Ctrl+X'], ['Paste', () => this.paste(), 'Ctrl+V'],
        ['Duplicate', () => this.duplicate(), 'Ctrl+D'], ['Delete', () => this.del(), 'Del'], '-', ['Group as Model', () => this.group(), 'Ctrl+G'], ['Ungroup', () => this.ungroup(), 'Ctrl+U'], ['Select all', () => this.selectAll(), 'Ctrl+A']],
      VIEW: [['Focus selection', () => this.view.focus(this.selected()), 'F'], ['Grid on / off', () => { this.view.grid.visible = !this.view.grid.visible; }], ['Show see-through parts', () => { this.showHidden = !this.showHidden; this.view.sync({ added: new Set(), removed: new Set(), changed: new Set(this.doc.byId.keys()) }); }]],
      HELP: [['Keys', () => alert('Right drag: look  ·  Middle drag: pan  ·  Wheel: zoom  ·  WASD Q E: fly (Shift = fast)\nClick: select (a part in a Model selects the Model; Alt = the part)  ·  Drag on empty space: box select  ·  Shift: add\nG move  ·  T scale  ·  R rotate  ·  Esc select tool  ·  F focus  ·  Double-click: focus\nCtrl+Z / Y  ·  Ctrl+C / X / V / D  ·  Del  ·  Ctrl+G group  ·  Ctrl+U ungroup  ·  Ctrl+E export  ·  Ctrl+S save project\n\nBUILD tools take your clicks in the view (right-click or Esc steps back). ON SELECTION tools preview in blue: Enter = APPLY.')],
        ['Getting it into Studio', () => alert('FILE > Export map .rbxmx downloads one file.\nIn Roblox Studio drag that file into the 3D view, or right-click Workspace > Insert from File.\nThe map arrives as one Folder named after the map. Tags and attributes come with it.')]],
    };
    let open = null;
    const close = () => { open?.menu.remove(); open?.btn.classList.remove('open'); open = null; };
    for (const [name, items] of Object.entries(M)) {
      const btn = Object.assign(document.createElement('button'), { className: 'top', textContent: name });
      btn.onclick = e => {
        e.stopPropagation(); const was = open?.btn === btn; close(); if (was) return;
        const menu = document.createElement('div'); menu.className = 'menu';
        for (const it of items) {
          if (it === '-') { menu.append(Object.assign(document.createElement('div'), { className: 'msep' })); continue; }
          const mi = document.createElement('div'); mi.className = 'mi'; mi.innerHTML = `<span></span><span class="k">${it[2] || ''}</span>`; mi.firstChild.textContent = it[0];
          mi.onclick = () => { close(); it[1](); }; menu.append(mi);
        }
        const r = btn.getBoundingClientRect(); Object.assign(menu.style, { left: r.left + 'px', top: r.bottom + 'px' }); document.body.append(menu);
        open = { btn, menu }; btn.classList.add('open');
      };
      $('menus').append(btn);
    }
    addEventListener('click', close);
  }
  bindKeys() {
    addEventListener('keydown', e => {
      if (e.target.matches('input,select,textarea')) return;
      const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey;
      const act = c ? { z: () => (e.shiftKey ? this.redo() : this.undo()), y: () => this.redo(), c: () => this.copy(), x: () => this.copy(true), v: () => this.paste(), d: () => this.duplicate(),
        g: () => this.group(), u: () => this.ungroup(), a: () => this.selectAll(), e: () => this.exportRbxmx(false), s: () => this.saveProject(), o: () => $('fileIn').click(),
        1: () => this.setTool('select'), 2: () => this.setTool('move'), 3: () => this.setTool('scale'), 4: () => this.setTool('rotate') }[k]
        : { delete: () => this.del(), backspace: () => this.del(), f: () => this.view.focus(this.selected()), g: () => this.setTool('move'), t: () => this.setTool('scale'), r: () => this.setTool('rotate'),
          enter: () => this.tools.apply(),
          escape: () => (this.tools.cancel() ? 0 : this.view.mode === 'select' ? this.select([]) : this.setTool('select')) }[k];
      if (act) { e.preventDefault(); act(); }
    });
  }
}

const app = new App();
app.start();
