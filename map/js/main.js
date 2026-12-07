// Map Forge app: wires the document, the 3D view, the panels, menus, keys, saves and the .rbxmx export.
// The look and the panel system (docks, floats, menus, themes, Z wheel, colour popup, quick bar) come from ../shared/forge-ui.js, same as Creature Forge.
import { Doc } from './doc.js';
import { View } from './view.js';
import { Explorer, Properties } from './ui.js';
import { writeRbxmx, readRbxmx } from './rbxmx.js';
import * as store from './store.js';
import { Tools, CLICK_TOOLS, SELECTION_TOOLS, TERRAIN_TOOLS, toolTitle, toolHelp, toolFlag } from './tools.js';
import { Library, librarySelfTest } from './library.js';
import { HOUSE_DEF, cutaway, houseSelfTest } from './house.js';
import { htexBase, htexStuds } from './housetex.js';
import { MATERIAL_IDS } from './materials.js';
import { Terrain, terrainSelfTest } from './terrain.js';
import { genSelfTest } from './terragen.js';
import { decorSelfTest } from './decor.js';
import { studioSelfTest } from './studio.js';
import { selfTest } from './build.js';
import { Paint, paintSelfTest, GFOLDER } from './paint.js';
import { Play, playSelfTest } from './play.js';
import * as K from '../../shared/forge-ui.js';

const TEST = location.pathname.includes('-test');
const $ = id => document.getElementById(id);

// HOTBAR categories (game-style build bar): tool keys in each; a tool in none goes to BUILD / SHAPE / LAND by its kind
const HOT = [['BUILD', 'wall', ['wall', 'tile', 'windows', 'roof', 'cut', 'join', 'paint', 'measure']], ['SHAPE', 'bevel', ['bevel', 'repeat', 'mirror', 'sizes', 'roughen', 'optimize']], ['ADD', 'add', []],
  ['LAND', 'world', ['terrain', 'sculpt', 'land', 'path', 'cave']], ['NATURE', 'tree', ['decor', 'scatter', 'grass', 'cap']], ['ROCKS', 'cube', ['rocks', 'pillars', 'slabs', 'boulders', 'pebbles', 'cliff']], ['SKY + WATER', 'vfx', ['water', 'light']], ['HOUSE', 'wall', ['room', 'door', 'hwindow', 'stairs', 'fence', 'stamp', 'house']]];
const HOT_IC = { rocks: 'cube', pillars: 'block', slabs: 'tile', boulders: 'ball', pebbles: 'scatter', cliff: 'roof', grass: 'feather', cap: 'shape', light: 'vfx', water: 'fin', optimize: 'shield', roughen: 'mutate', decor: 'tree', terrain: 'world', sculpt: 'pencil', land: 'shape', path: 'chain', cave: 'eye', scatter: 'scatter', sizes: 'size', room: 'tile', door: 'panes', hwindow: 'windows', stairs: 'repeat', house: 'roof', fence: 'chain', stamp: 'model' }; // hotbar icons where the title has none
const INSERTS = { // label -> [Shape, Size, icon]
  BLOCK: ['Block', [4, 1, 2], 'cube'], WEDGE: ['Wedge', [4, 1, 2], 'wedge'], CORNER: ['CornerWedge', [2, 2, 2], 'corner'], CYLINDER: ['Cylinder', [2, 2, 2], 'cylinder'], BALL: ['Ball', [2, 2, 2], 'ball'],
};
const MODES = [['select', 'SELECT', 'Esc / Ctrl+1: click parts, drag empty space = box select'], ['move', 'MOVE', 'G / Ctrl+2'], ['rotate', 'TURN', 'R / Ctrl+4: drag a ring, Shift = no snap'], ['scale', 'SIZE', 'T / Ctrl+3: the grabbed end moves (Ctrl = both ends), Shift = no snap']];
const SHADES = [['render', 'RENDERED'], ['wire', 'WIREFRAME'], ['solid', 'SOLID'], ['sil', 'SILHOUETTE']]; // pie order: top, left, right, bottom
const KEYS = [['1 - 9', 'HOTBAR: pick a slot of the open category'], ['` (back-tick)', 'HOTBAR: next category'], ['R / [ / ] (placing)', 'turn 15° / lower / raise what you place'], ['Tab', 'ADVANCED EDIT on / off (points on the selected parts)'], ['Z (hold)', 'shading wheel: RENDERED / WIREFRAME / SOLID / SILHOUETTE'], ['G / R / T', 'gizmo MOVE / TURN / SIZE'], ['Esc', 'step back: tool, points, selection'],
  ['Shift (while dragging)', 'no snap'], ['Ctrl (SIZE drag)', 'both ends move'], ['Right drag', 'look around'], ['Middle drag', 'pan'], ['Wheel', 'zoom to the pointer'], ['W A S D Q E', 'fly (Shift = fast)'], ['F / double-click', 'focus'],
  ['Click', 'select (a part in a Model selects the Model; Alt = the part)'], ['Shift / Ctrl + click', 'add to the selection'], ['Ctrl+Z / Ctrl+Y', 'undo / redo'], ['Ctrl+C / X / V / D', 'copy / cut / paste / duplicate'], ['Del', 'delete'],
  ['Ctrl+G / Ctrl+U', 'group as Model / ungroup'], ['Ctrl+A', 'select all'], ['Ctrl+E', 'export .rbxmx'], ['Ctrl+S', 'save project'], ['Ctrl+O', 'open'], ['Enter', 'APPLY the tool on the selection'], ['?', 'this sheet']];

class App {
  constructor() {
    this.doc = new Doc(); this.sel = []; this.clip = null; this.name = 'RoUltiMap'; this.showHidden = false;
    this.house = { ...HOUSE_DEF }; this.cutaway = (n, m) => cutaway(this.house, n, m); // HOUSE cutaway views (view only)
    this.view = new View($('view'), this);
    this.terrain = new Terrain(this);
    this.tools = new Tools(this);
    this.library = new Library(this, TEST);
    this.explorer = new Explorer(this); this.props = new Properties(this);
    this.doc.on(info => this.changed(info));
    this.buildPanels();
    K.setup({ key: TEST ? 'roultiMapTest' : 'roultiMap', say: t => this.status(t), context: ['// TOOL OPTIONS', '// ADVANCED EDIT'], shut: ['// MORE'], onTheme: c => this.view.setTheme(c) });
    this.paint = new Paint(this); // after setup: its sections need the saved layout
    K.menuBar(this.menus());
    K.pie({ caption: 'SHADING', items: SHADES, cur: () => this.view.shade, pick: v => this.setShade(v) });
    this.qbar = K.quickBar($('qbar'));
    if (K.UI.noVbar) $('vbar').style.display = 'none';
    this.renderVbar(); this.bindKeys();
    this.playUI = new Play(this); // PLAY mode (Bloxburg / Sims style bar) or PRO mode (this editor)
    if (TEST) { document.title += ' (TEST)'; $('menubar').querySelector('.brand').insertAdjacentHTML('beforeend', '<b class="test">// TEST BUILD</b>'); }
    window.__map = this; this.selfTest = () => [selfTest(), paintSelfTest(), terrainSelfTest(), genSelfTest(), decorSelfTest(), studioSelfTest(), librarySelfTest(), houseSelfTest(), playSelfTest()].join(' / '); // debug + tests
  }
  async start() {
    this.library.load();
    const saved = await store.load(TEST).catch(() => null);
    if (saved?.root) { this.name = saved.name || this.name; this.doc.load(saved.root); this.status('Restored your last map'); this.view.focus([]); }
    else { this.renderPanels(); this.status('Ready. INSERT a part, or FILE > OPEN a .rbxmx'); }
    $('mapName').value = this.name;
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
  clickSelect(node, add, alt) {
    const o = this.owner(node, alt); this.select(o ? [o] : [], add);
    // a click on a part brings the MOVE gizmo (no scrolling up to TOOLS); tools that work on the selection stay open
    const t = this.tools.name;
    if (o && !this.view.edit && (this.view.mode === 'select' || (t && !SELECTION_TOOLS.includes(t)))) this.setTool('move');
  }
  boxSelect(nodes, add) { const s = [...new Set(nodes.map(n => this.owner(n, false)))]; this.select(s, add); }

  // ---- doc changed
  changed(info) {
    if (info.removed.size) this.sel = this.sel.filter(id => !info.removed.has(id));
    this.view.sync(info); this.terrain.sync(); this.renderPanels(info.tree); this.tools.refresh();
    clearTimeout(this.saveT); this.saveT = setTimeout(() => this.autosave(), 1200);
  }
  renderPanels() { this.explorer.render(); this.props.render(); this.stats(); this.renderQbar(); this.paint.refresh(true); }
  stats() { let parts = 0; for (const n of this.doc.walk()) if (this.doc.isPart(n)) parts++; $('stats').textContent = `${parts} parts · ${this.sel.length} selected`; }
  tick() { // every frame: measure labels and the quick bar follow the camera
    this.tools.tick();
    const v = this.view, at = v.drag || v.edit || (this.tools.clicks && this.tools.name !== 'phand') || !$('qbar').classList.contains('on') ? null : v.selTop();
    this.qbar.place(at?.[0], at?.[1], v.el.clientWidth, v.el.clientHeight, v.gizmoAt());
  }
  status(t) { $('status').textContent = t; }
  async autosave() { try { await store.save(TEST, { name: this.name, root: this.doc.toJSON(this.doc.root) }); } catch (e) { this.status('Autosave failed: ' + e.message); } }

  // ---- quick bar: round icons over the selection; colour / material / size / turn jump to PROPERTIES, the rest open a tool
  renderQbar() {
    const nodes = this.selected(), parts = this.doc.partsUnder(nodes);
    if (this.playUI?.on) { const b = this.playUI.bubble(nodes); return this.qbar.set(b ? nodes[0].name : null, b || []); } // PLAY: TURN / COPY / SELL
    if (K.UI.noQbar || !parts.length) return this.qbar.set(null, []);
    const jump = q => () => { const el = $('props').querySelector(`[data-q="${q}"]`); if (el) K.flash(el); };
    this.qbar.set(nodes[0].name + (nodes.length > 1 ? ` + ${nodes.length - 1} more` : ''), [
      ['color', 'paint', 'COLOUR', () => this.paint.show('color')], ['mat', 'mat', 'MATERIAL', () => this.paint.show('mat')], ['size', 'size', 'SIZE', jump('size')], ['rot', 'turn', 'TURN', jump('rot')],
      ['bevel', 'bevel', 'BEVEL', () => this.setTool('bevel')], ['repeat', 'repeat', 'REPEAT', () => this.setTool('repeat')], ['mirror', 'sym', 'MIRROR', () => this.setTool('mirror')],
      ['edit', 'pencil', 'POINTS', () => this.toggleEdit(), 'ADVANCED EDIT (Tab): move corners, edges and faces']]);
  }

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
    this.select([node]); if (this.view.mode === 'select' && !this.view.edit) this.setTool('move');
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
    if (this.playUI?.on && ['select', 'move', 'rotate', 'scale'].includes(t)) t = 'phand'; // PLAY mode: the hand instead of the gizmo
    const build = CLICK_TOOLS.includes(t) || SELECTION_TOOLS.includes(t) || TERRAIN_TOOLS.includes(t);
    if (build) { this.editOff(); this.view.setMode('tool'); this.tools.open(t); } else { this.tools.close(); this.view.setMode(t); }
    this.hotbar?.show(t);
    for (const b of document.querySelectorAll('#modes button[data-t], #sbar button[data-t], #build button, #buildSel button, #terrainTools button, #houseTools button')) b.classList.toggle('on', b.dataset.t === t);
    this.playUI?.draw();
  }
  // ADVANCED EDIT (Tab): points on the selected parts
  toggleEdit() {
    if (this.view.edit) return this.editOff();
    if (this.tools.name) this.setTool('move');
    if (!this.view.enterEdit()) return this.status('ADVANCED EDIT: select parts first');
    K.showPane($('editBox')); $('bEdit').classList.add('on'); $('sbar').querySelector('.ed').classList.add('on');
    const n = this.view.edit.ids.size;
    this.status(n > 4 ? `ADVANCED EDIT: ${n} parts. Click a part to show its points (Shift = more parts), then click points and move them with the gizmo. Tab = done`
      : 'ADVANCED EDIT: click points (Shift = more, drag = box), move them with the gizmo. Tab = done');
  }
  editOff() { if (!this.view.edit) return; this.view.exitEdit(); $('editBox').classList.add('hide'); $('bEdit').classList.remove('on'); $('sbar').querySelector('.ed').classList.remove('on'); this.status('ADVANCED EDIT off'); }
  setShade(v) { this.view.setShade(v); this.renderVbar(); this.status({ render: 'Rendered: real colours + materials', solid: 'Solid: shape only', wire: 'Wireframe: see the build lines', sil: 'Silhouette: only the outline counts' }[v]); }
  toggleGrid() { this.view.gridOn = this.view.gridOn === false; this.view.grid.visible = this.view.gridOn && this.view.shade !== 'sil'; this.renderVbar(); }

  // ---- files
  download(name, text, type = 'application/xml') {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type })), download: name });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  exportRbxmx(selectionOnly) {
    let items;
    if (selectionOnly) { items = this.doc.topmost(this.selected()).map(n => this.exportNode(n)); if (!items.length) return this.status('Select something to export'); }
    else items = this.mapItems();
    const xml = writeRbxmx(items); this.download(`${this.name}${selectionOnly ? '_selection' : ''}.rbxmx`, xml);
    this.status('Exported. In Studio: drag the .rbxmx file into the 3D view (or right-click Workspace > Insert from File)');
    return xml;
  }
  // Studio Sync (owner's local server on 127.0.0.1:8777): POST the map, then the MAP LINE in Studio loads it.
  async sendToStudio() {
    const xml = writeRbxmx(this.mapItems());
    const line = 'loadstring(game:GetService("HttpService"):GetAsync("http://127.0.0.1:8777/map.luau", true))()()';
    try {
      const r = await fetch('http://127.0.0.1:8777/map', { method: 'POST', headers: { 'Content-Type': 'application/xml' }, body: xml });
      if (!r.ok) throw new Error(await r.text());
      await navigator.clipboard.writeText(line).catch(() => {});
      this.status('Sent. MAP LINE copied: paste it in the Studio command bar (View > Command Bar), press Enter');
    } catch (e) { this.status('Studio Sync not reachable: start studio-sync/sync.py, or use EXPORT .RBXMX (' + e.message + ')'); }
  }
  // the map Folder + UltiBuild's global materials folder beside it (Studio keeps it in Workspace, where UltiBuild looks)
  mapItems() {
    const kids = this.doc.root.kids, g = kids.find(n => n.name === GFOLDER);
    return [{ c: 'Folder', n: this.name, k: kids.filter(n => n !== g).map(n => this.exportNode(n)) }, ...(g ? [this.doc.toJSON(g)] : []), ...this.variantItems()];
  }
  // HOUSE textures used on the map: MaterialVariant instances (Studio Sync moves them into MaterialService; maps uploaded in Studio)
  variantItems() {
    const used = new Set(); for (const n of this.doc.walk()) if (n.props.MaterialVariant && htexBase(n.props.MaterialVariant)) used.add(n.props.MaterialVariant);
    return used.size ? [{ c: 'Folder', n: 'RoUltiMaterials', k: [...used].map(v => ({ c: 'MaterialVariant', n: v, raw: [`<token name="BaseMaterial">${MATERIAL_IDS[htexBase(v)]}</token>`, `<float name="StudsPerTile">${htexStuds(v)}</float>`] })) }] : [];
  }
  // the Terrain node is not a Roblox instance here: SMOOTH = ModuleScript RoUltiTerrain (writes voxels), BLOCKY = Parts
  exportNode(n) { return n.cls === 'Terrain' ? this.terrain.exportJSON() : this.doc.toJSON(n); }
  importRbxmx(text, fileName = 'import') {
    let items; try { items = readRbxmx(text); } catch (e) { return this.status(e.message); }
    const added = [];
    this.doc.run('Import ' + fileName, () => {
      for (const j of items) {
        if (j.n !== GFOLDER) { added.push(this.doc.add(Doc.reid(j))); continue; }
        const f = this.paint.gfolder(true), have = new Set(this.paint.globals().map(g => g.attrs.Id)); // merge globals, skip known Ids
        for (const k of j.k || []) if (!have.has(k.a?.Id)) this.doc.add(Doc.reid(k), f);
      }
    });
    this.select(added); this.view.focus(added); this.status(`Imported ${fileName}`);
  }
  saveProject() { this.download(`${this.name}.roulti`, JSON.stringify({ format: 'roulti-map', v: 1, name: this.name, root: this.doc.toJSON(this.doc.root) }), 'application/json'); this.status('Saved project file'); }
  openFile(file) {
    file.text().then(text => {
      if (/\.rbxmx$/i.test(file.name)) return this.importRbxmx(text, file.name);
      try { const j = JSON.parse(text); if (j.format !== 'roulti-map') throw 0; this.name = j.name || this.name; $('mapName').value = this.name; this.doc.load(j.root); this.sel = []; this.renderPanels(); this.view.focus([]); this.status('Opened ' + file.name); }
      catch { this.status('Not a Map Forge project file'); }
    });
  }
  newMap() { if (this.doc.root.kids.length && !confirm('Start a new empty map? Save the project first if you want to keep this one.')) return; this.editOff(); this.name = 'RoUltiMap'; $('mapName').value = this.name; this.doc.load({ k: [] }); this.sel = []; this.renderPanels(); this.status('New map'); }
  setName(n) { n = (n || '').trim().replace(/[^\w -]/g, ''); if (!n) { $('mapName').value = this.name; return; } this.name = n; $('mapName').value = n; this.autosave(); this.status('Map name: ' + n); }

  // ---- panels (Creature Forge layout: FILE / TOOLS / INSERT / BUILD on the left, EXPLORER / PROPERTIES on the right)
  buildPanels() {
    const mk = (label, fn, o = {}) => { const b = document.createElement('button'); b.innerHTML = (o.ic ? K.icon(o.ic) : '') + K.esc(label); b.onclick = fn; if (o.t) b.dataset.t = o.t; if (o.title) b.title = o.title; if (o.cls) b.className = o.cls; return b; };
    for (const [t, l, k] of MODES) $('modes').append(mk(l, () => this.setTool(t), { t, title: k }));
    const ed = mk('ADVANCED EDIT', () => this.toggleEdit(), { title: 'Tab: points on the selected parts (corners, edges, faces)', cls: 'advEdit' }); ed.id = 'bEdit'; $('modes').append(ed);
    // the same modes as round icons down the left of the view (no scrolling up to the TOOLS box)
    for (const [t, l, k] of MODES) $('sbar').append(mk('', () => this.setTool(t), { t, title: l + ': ' + k, ic: { select: 'point', rotate: 'turn', scale: 'size' }[t] || t }));
    $('sbar').append(mk('', () => this.toggleEdit(), { title: 'ADVANCED EDIT (Tab): corners, edges and faces', ic: 'pencil', cls: 'ed' }));
    const v = this.view;
    this.rows = {
      space: K.choiceRow('SPACE', [['local', 'LOCAL'], ['world', 'GLOBAL']], () => v.space, s => v.setSpace(s), { title: "LOCAL: the gizmo follows the part's own turn. GLOBAL: it lines up with the world. SIZE is always local." }),
      snap: K.choiceRow('SNAP', [0, 0.5, 1, 2, 4].map(s => [s, s ? String(s) : 'OFF', s ? `Move / size in ${s}-stud steps` : 'No snap']), () => v.grid_, s => this.setSnap(s), { custom: true, step: 0.05, unit: 'stud step' }),
      rsnap: K.choiceRow('ROT SNAP', [0, 5, 15, 45, 90].map(s => [s, s ? s + '°' : 'OFF']), () => v.rotSnap, s => { v.rotSnap = s; }, { custom: true, step: 1, unit: 'angle (degrees)' }),
    };
    $('toolRows').append(this.rows.space, this.rows.snap, this.rows.rsnap);
    for (const k of [...Object.keys(INSERTS), 'MODEL', 'FOLDER']) $('inserts').append(mk(k, () => this.insert(k), { ic: INSERTS[k]?.[2] || k.toLowerCase() }));
    // game-style organizing: workspace tabs on the left dock + the hotbar at the bottom of the view (the boxes below stay too)
    K.dockTabs($('left'), [['BUILD', 'wall', ['insertBox', 'buildBox'], 'Parts, build tools'], ['WORLD', 'world', ['terrainBox'], 'Terrain, nature, rocks, water'], ['PAINT', 'paint', ['paintBox'], 'Colour, materials, swatches, palettes'], ['HOUSE', 'wall', ['houseBox'], 'Rooms, doors, windows, stairs, roof, cutaways'], ['LIBRARY', 'model', ['libBox'], 'Saved models: import, search, place'], ['FILE', 'file', ['fileBox'], 'Open, save, export, Studio']]);
    const seen = new Set(HOT.flatMap(c => c[2])), cats = HOT.map(([n, ic, list]) => [n, ic, list.slice()]);
    for (const t of [...CLICK_TOOLS, ...SELECTION_TOOLS, ...TERRAIN_TOOLS]) if (!seen.has(t) && !toolFlag(t, 'hidden')) cats[TERRAIN_TOOLS.includes(t) ? 3 : SELECTION_TOOLS.includes(t) ? 1 : 0][2].push(t);
    const slots = cats.map(([n, ic, list]) => [n, ic, n === 'ADD' ? [...Object.keys(INSERTS), 'MODEL', 'FOLDER'].map(k => ['ins:' + k, k, INSERTS[k]?.[2] || k.toLowerCase(), 'Insert a ' + k.toLowerCase() + ' where the view looks']) : list.filter(t => toolTitle && [...CLICK_TOOLS, ...SELECTION_TOOLS, ...TERRAIN_TOOLS].includes(t)).map(t => [t, toolTitle(t), HOT_IC[t] || K.iconKey(toolTitle(t)) || 'tools', toolHelp(t)])]);
    this.hotbar = K.hotbar($('view'), slots, { pick: k => (k.startsWith('ins:') ? this.insert(k.slice(4)) : this.tools.name === k ? this.setTool('select') : this.setTool(k)), on: k => this.tools?.name === k }); if (K.UI.noHot) $('hotbar').style.display = 'none';
    for (const [grp, list] of [['build', CLICK_TOOLS], ['buildSel', SELECTION_TOOLS], ['terrainTools', TERRAIN_TOOLS]]) for (const t of list) if (!toolFlag(t, 'hidden')) $(toolFlag(t, 'house') ? 'houseTools' : grp).append(mk(toolTitle(t), () => (this.tools.name === t ? this.setTool('select') : this.setTool(t)), { t, ic: HOT_IC[t] || K.iconKey(toolTitle(t)) }));
    const on = (id, fn) => { $(id).onclick = fn; };
    on('bNew', () => this.newMap()); on('bOpen', () => $('fileIn').click()); on('bImport', () => $('fileIn').click()); on('bSave', () => this.saveProject());
    on('bExport', () => this.exportRbxmx(false)); on('bExportSel', () => this.exportRbxmx(true)); on('bSend', () => this.sendToStudio());
    on('bGroup', () => this.group()); on('bUngroup', () => this.ungroup()); on('bDup', () => this.duplicate()); on('bDel', () => this.del());
    on('bEAll', () => this.view.editPick(true)); on('bENone', () => this.view.editPick(false)); on('bEExit', () => this.editOff());
    $('mapName').onchange = e => this.setName(e.target.value); $('mapName').onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') e.target.blur(); };
    $('fileIn').onchange = e => { const f = e.target.files[0]; if (f) this.openFile(f); e.target.value = ''; };
    $('libFile').onchange = e => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) this.library.importFiles(fs); };
    this.setTool('select'); this.setSnap(1);
  }
  setSnap(s) { this.view.grid_ = s; this.rows?.snap.refresh(); if (this.tools.name === 'sizes') this.tools.render(); }
  renderVbar() { // view buttons (top left), Creature Forge style
    const bar = $('vbar'); bar.innerHTML = '';
    const add = (l, fn, on, title) => { const b = document.createElement('button'); b.textContent = l; b.onclick = fn; if (on) b.className = 'on'; if (title) b.title = title; bar.append(b); };
    add('FRAME', () => this.view.focus(this.selected()), false, 'F: the selection, or the whole map');
    add('UNDO', () => this.undo()); add('REDO', () => this.redo());
    add('THEME', () => K.toggleTheme());
    add('GRID', () => this.toggleGrid(), this.view.gridOn !== false);
    add('SILHOUETTE', () => this.setShade(this.view.shade === 'sil' ? 'render' : 'sil'), this.view.shade === 'sil', 'Only the outline: judge the shapes (Z = all shading)');
    add('KEYS', () => K.showKeys(KEYS));
  }
  menus() {
    const SEP = K.SEP, it = (l, f, k, on) => ({ l, f, k, on });
    return {
      FILE: () => [it('New map', () => this.newMap()), it('Open project / import .rbxmx…', () => $('fileIn').click(), 'Ctrl+O'), it('Save project (.roulti)', () => this.saveProject(), 'Ctrl+S'), SEP,
        it('Export map .rbxmx', () => this.exportRbxmx(false), 'Ctrl+E'), it('Export selection .rbxmx', () => this.exportRbxmx(true)), it('Send to Studio (Studio Sync)', () => this.sendToStudio()), SEP,
        it('Import into the library (.rbxmx, .glb, .obj, .fbx)…', () => $('libFile').click()), it('Save selection to the library', () => this.library.saveSelection()), it('Back up the library', () => this.library.backup()), SEP,
        it('Map name…', () => this.setName(prompt('Map name (the exported Folder gets this name)', this.name)))],
      EDIT: () => [it('Undo', () => this.undo(), 'Ctrl+Z'), it('Redo', () => this.redo(), 'Ctrl+Y'), SEP, it('Copy', () => this.copy(), 'Ctrl+C'), it('Cut', () => this.copy(true), 'Ctrl+X'), it('Paste', () => this.paste(), 'Ctrl+V'),
        it('Duplicate', () => this.duplicate(), 'Ctrl+D'), it('Delete', () => this.del(), 'Del'), SEP, it('Group as Model', () => this.group(), 'Ctrl+G'), it('Ungroup', () => this.ungroup(), 'Ctrl+U'), it('Select all', () => this.selectAll(), 'Ctrl+A'), SEP,
        { l: 'Advanced edit (points)', k: 'Tab', ic: 'pencil', f: () => this.toggleEdit(), on: () => !!this.view.edit }],
      VIEW: () => [{ l: 'Shading', k: 'Z', sub: () => SHADES.map(([v, l]) => it(l[0] + l.slice(1).toLowerCase(), () => this.setShade(v), '', () => this.view.shade === v)) }, it('Focus selection', () => this.view.focus(this.selected()), 'F'), SEP,
        it('Grid', () => this.toggleGrid(), '', () => this.view.gridOn !== false),
        it('Show see-through parts', () => { this.showHidden = !this.showHidden; this.view.resyncAll(); }, '', () => this.showHidden), SEP,
        it('View buttons (top left)', () => { K.UI.noVbar = !K.UI.noVbar; $('vbar').style.display = K.UI.noVbar ? 'none' : ''; K.saveUI(); }, '', () => !K.UI.noVbar),
        it('Hotbar (bottom)', () => { K.UI.noHot = !K.UI.noHot; $('hotbar').style.display = K.UI.noHot ? 'none' : ''; K.saveUI(); }, '`', () => !K.UI.noHot),
        it('Quick bar (icons over the selection)', () => { K.UI.noQbar = !K.UI.noQbar; K.saveUI(); this.renderQbar(); }, '', () => !K.UI.noQbar)],
      WINDOW: () => K.windowItems(),
      PREFERENCES: () => [it('Theme…', () => K.toggleTheme()), SEP, { l: 'Snap', sub: () => K.rowItems(this.rows.snap) }, { l: 'Rotate snap', sub: () => K.rowItems(this.rows.rsnap) }, { l: 'Gizmo space', sub: () => K.rowItems(this.rows.space) }],
      HELP: () => [{ l: 'Keys', k: '?', ic: 'keys', f: () => K.showKeys(KEYS) },
        it('Getting it into Studio', () => K.openOv('INTO STUDIO', b => { b.innerHTML = '<div class="note">FILE > Export map .rbxmx downloads one file. In Roblox Studio drag that file into the 3D view, or right-click Workspace > Insert from File. The map arrives as one Folder named after the map; tags and attributes come with it.<br><br>SEND TO STUDIO needs Studio Sync (Tools\\studio-sync\\sync.py) running; it copies a MAP LINE: paste it in Studio\'s command bar.</div>'; }))],
    };
  }
  bindKeys() {
    addEventListener('keydown', e => {
      if (e.target.matches?.('input,select,textarea')) return;
      const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey;
      if (this.tools.key(e)) { e.preventDefault(); return; }
      if (!c && !e.altKey && !this.playUI?.on && /^[1-9]$/.test(e.key) && this.hotbar.key(+e.key)) { e.preventDefault(); return; } // hotbar slots (PRO mode)
      if (!c && !this.playUI?.on && e.key === '`') { e.preventDefault(); this.hotbar.next(); return; }
      const act = c ? { z: () => (e.shiftKey ? this.redo() : this.undo()), y: () => this.redo(), c: () => this.copy(), x: () => this.copy(true), v: () => this.paste(), d: () => this.duplicate(),
        g: () => this.group(), u: () => this.ungroup(), a: () => this.selectAll(), e: () => this.exportRbxmx(false), s: () => this.saveProject(), o: () => $('fileIn').click(),
        1: () => this.setTool('select'), 2: () => this.setTool('move'), 3: () => this.setTool('scale'), 4: () => this.setTool('rotate') }[k]
        : { delete: () => this.del(), backspace: () => this.del(), f: () => this.view.focus(this.selected()), g: () => this.setTool('move'), t: () => this.setTool('scale'), r: () => this.setTool('rotate'),
          tab: () => this.toggleEdit(), '?': () => K.showKeys(KEYS), enter: () => this.tools.apply(),
          escape: () => (this.paint.picking ? this.paint.togglePick(false) : this.tools.cancel() ? 0 : this.view.edit ? this.editOff() : this.view.mode === 'select' ? this.select([]) : this.setTool('select')) }[k];
      if (act) { e.preventDefault(); act(); }
    });
  }
}

const app = new App();
app.start();
