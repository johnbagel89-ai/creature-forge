// HOUSE TEXTURES: Bloxburg-style surfaces (siding, shiplap, wainscot, herringbone, tiles ...) drawn in code.
// In Roblox each one is a MaterialVariant (name + BaseMaterial + StudsPerTile) in MaterialService; parts point at it by name.
// The PNGs (colour + normal) download from the HOUSE box; upload them in Studio's Material Manager (see README).
import * as THREE from 'three';

const N = 512;
// name -> [BaseMaterial, studs per tile, draw(h, c, rnd)]: h / c = canvas contexts for height (white = high) and colour shade (white = full part colour)
const R = (seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647);
function boards(h, c, rnd, n, vertical, gap, bevel) { // n boards across the tile; each a slightly different shade
  const w = N / n;
  for (let i = 0; i < n; i++) {
    const g = 200 + rnd() * 40 | 0; c.fillStyle = `rgb(${g},${g},${g})`; vertical ? c.fillRect(i * w, 0, w, N) : c.fillRect(0, i * w, N, w);
    const grd = vertical ? h.createLinearGradient(i * w, 0, i * w + w, 0) : h.createLinearGradient(0, i * w, 0, i * w + w);
    grd.addColorStop(0, '#202020'); grd.addColorStop(gap, '#202020'); grd.addColorStop(gap + 0.01, bevel ? '#606060' : '#d0d0d0'); grd.addColorStop(bevel ? 0.95 : 0.98, '#e8e8e8'); grd.addColorStop(1, '#f0f0f0');
    h.fillStyle = grd; vertical ? h.fillRect(i * w, 0, w, N) : h.fillRect(0, i * w, N, w);
    for (let k = 0; k < 6; k++) { c.strokeStyle = `rgba(0,0,0,${0.03 + rnd() * 0.04})`; c.lineWidth = 1 + rnd() * 2; c.beginPath(); const o = i * w + rnd() * w; vertical ? (c.moveTo(o, 0), c.lineTo(o + rnd() * 6 - 3, N)) : (c.moveTo(0, o), c.lineTo(N, o + rnd() * 6 - 3)); c.stroke(); } // grain
  }
}
function tiles(h, c, rnd, cols, rows, offset, grout = 6) {
  const w = N / cols, t = N / rows; h.fillStyle = '#303030'; h.fillRect(0, 0, N, N); c.fillStyle = '#b8b8b8'; c.fillRect(0, 0, N, N);
  for (let y = 0; y < rows; y++) for (let x = -1; x <= cols; x++) {
    const ox = x * w + (y % 2 ? offset * w : 0), g = 225 + rnd() * 30 | 0;
    c.fillStyle = `rgb(${g},${g},${g})`; c.fillRect(ox + grout / 2, y * t + grout / 2, w - grout, t - grout);
    h.fillStyle = '#e0e0e0'; h.fillRect(ox + grout / 2, y * t + grout / 2, w - grout, t - grout);
  }
}
export const HTEX = {
  Siding: ['WoodPlanks', 4, (h, c, r) => { // lap siding: each board's top tucks under the one above (a dark shadow line, then a slope)
    const n = 8, w = N / n;
    for (let i = 0; i < n; i++) { const grd = h.createLinearGradient(0, i * w, 0, i * w + w); grd.addColorStop(0, '#101010'); grd.addColorStop(0.08, '#404040'); grd.addColorStop(1, '#f4f4f4'); h.fillStyle = grd; h.fillRect(0, i * w, N, w);
      const g = 214 + r() * 30 | 0; c.fillStyle = `rgb(${g},${g},${g})`; c.fillRect(0, i * w, N, w); c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(0, i * w, N, w * 0.07); }
  }],
  Shiplap: ['WoodPlanks', 4, (h, c, r) => boards(h, c, r, 6, false, 0.03, false)],
  BoardBatten: ['WoodPlanks', 4, (h, c, r) => { boards(h, c, r, 4, true, 0.0, false); for (let i = 0; i < 4; i++) { h.fillStyle = '#ffffff'; h.fillRect(i * N / 4 - 10, 0, 20, N); c.fillStyle = 'rgba(255,255,255,.15)'; c.fillRect(i * N / 4 - 10, 0, 20, N); h.fillStyle = '#505050'; h.fillRect(i * N / 4 + 10, 0, 3, N); } }],
  Beadboard: ['WoodPlanks', 2, (h, c, r) => boards(h, c, r, 8, true, 0.06, true)],
  Wainscot: ['WoodPlanks', 4, (h, c, r) => { // raised panels: frame, bevel, flat field
    c.fillStyle = '#e8e8e8'; c.fillRect(0, 0, N, N); h.fillStyle = '#c0c0c0'; h.fillRect(0, 0, N, N);
    for (const [x, y, w, t] of [[40, 40, 192, 432], [280, 40, 192, 432]]) { for (let k = 0; k < 18; k++) { const v = 90 + k * 8; h.fillStyle = `rgb(${v},${v},${v})`; h.fillRect(x + k, y + k, w - 2 * k, t - 2 * k); } h.fillStyle = '#f0f0f0'; h.fillRect(x + 18, y + 18, w - 36, t - 36); }
  }],
  Herringbone: ['WoodPlanks', 4, (h, c, r) => { // planks W x L: a staircase of (horizontal, vertical) pairs every (W, W), rows shifted (-L, L); seamless at 512
    h.fillStyle = '#202020'; h.fillRect(0, 0, N, N); const W = 32, L = 128;
    for (let row = -6; row <= 6; row++) for (let st = -24; st <= 24; st++) {
      const ox = row * -L + st * W, oy = row * L + st * W; if (ox < -L || ox > N || oy < -L - W || oy > N) continue;
      for (const [x, y, w, t] of [[ox, oy, L, W], [ox, oy + W, W, L]]) { const g = 190 + r() * 55 | 0; c.fillStyle = `rgb(${g},${g},${g})`; c.fillRect(x + 1, y + 1, w - 2, t - 2); h.fillStyle = '#e0e0e0'; h.fillRect(x + 1.5, y + 1.5, w - 3, t - 3); }
    }
  }],
  Parquet: ['WoodPlanks', 4, (h, c, r) => { // basket weave: 4 x 4 squares of 3 strips, turning each square
    h.fillStyle = '#202020'; h.fillRect(0, 0, N, N); const S = N / 4;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) for (let k = 0; k < 3; k++) { const g = 190 + r() * 55 | 0, v = (x + y) % 2, s = S / 3;
      c.fillStyle = `rgb(${g},${g},${g})`; h.fillStyle = '#e0e0e0';
      for (const [ctx] of [[c], [h]]) v ? ctx.fillRect(x * S + k * s + 1, y * S + 1, s - 2, S - 2) : ctx.fillRect(x * S + 1, y * S + k * s + 1, S - 2, s - 2); }
  }],
  WidePlank: ['WoodPlanks', 8, (h, c, r) => { boards(h, c, r, 4, false, 0.02, false); for (let i = 0; i < 4; i++) { const x = r() * N; h.fillStyle = '#202020'; h.fillRect(x, i * N / 4, 3, N / 4); } }],
  SubwayTile: ['CeramicTiles', 2, (h, c, r) => tiles(h, c, r, 2, 4, 0.5, 6)],
  SquareTile: ['CeramicTiles', 2, (h, c, r) => tiles(h, c, r, 2, 2, 0, 6)],
  Checker: ['CeramicTiles', 4, (h, c, r) => { tiles(h, c, r, 2, 2, 0, 3); c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(0, 0, N / 2, N / 2); c.fillRect(N / 2, N / 2, N / 2, N / 2); }],
  HexTile: ['CeramicTiles', 2, (h, c, r) => {
    h.fillStyle = '#303030'; h.fillRect(0, 0, N, N); c.fillStyle = '#b0b0b0'; c.fillRect(0, 0, N, N); const s = N / 6 / Math.sqrt(3) * 2, dx = s * Math.sqrt(3), dy = s * 1.5;
    for (let y = -1; y < N / dy + 1; y++) for (let x = -1; x < N / dx + 1; x++) { const cx = x * dx + (y % 2 ? dx / 2 : 0), cy = y * dy, g = 220 + r() * 35 | 0;
      for (const [k, f] of [[c, `rgb(${g},${g},${g})`], [h, '#e0e0e0']]) { k.fillStyle = f; k.beginPath(); for (let a = 0; a < 6; a++) { const t = Math.PI / 6 + a * Math.PI / 3; k.lineTo(cx + Math.cos(t) * (s - 3), cy + Math.sin(t) * (s - 3)); } k.fill(); } }
  }],
  Stucco: ['Plaster', 4, (h, c, r) => { c.fillStyle = '#ececec'; c.fillRect(0, 0, N, N); h.fillStyle = '#808080'; h.fillRect(0, 0, N, N);
    for (let i = 0; i < 2600; i++) { const x = r() * N, y = r() * N, s = 2 + r() * 7, v = 80 + r() * 170 | 0; h.fillStyle = `rgba(${v},${v},${v},.5)`; h.beginPath(); h.arc(x, y, s, 0, 7); h.fill(); c.fillStyle = `rgba(0,0,0,${r() * 0.04})`; c.fillRect(x, y, s, s); } }],
  FishScale: ['RoofShingles', 4, (h, c, r) => { h.fillStyle = '#202020'; h.fillRect(0, 0, N, N); const w = N / 6;
    for (let y = -1; y < 9; y++) for (let x = -1; x < 7; x++) { const cx = x * w + (y % 2 ? w / 2 : 0) + w / 2, cy = y * w * 0.6, g = 190 + r() * 60 | 0;
      for (const [k, f] of [[c, `rgb(${g},${g},${g})`], [h, null]]) { if (!f) { const gr = k.createLinearGradient(0, cy, 0, cy + w * 0.9); gr.addColorStop(0, '#404040'); gr.addColorStop(1, '#f0f0f0'); k.fillStyle = gr; } else k.fillStyle = f;
        k.beginPath(); k.moveTo(cx - w / 2 + 2, cy); k.lineTo(cx - w / 2 + 2, cy + w * 0.5); k.arc(cx, cy + w * 0.5, w / 2 - 2, Math.PI, 0, true); k.lineTo(cx + w / 2 - 2, cy); k.fill(); } } }],
};
export const HTEX_NAMES = Object.keys(HTEX);
export const htexBase = name => HTEX[name]?.[0];
export const htexStuds = name => HTEX[name]?.[1];

const made = new Map();
// { color, normal } canvases, made once per name
export function htexCanvases(name) {
  if (made.has(name)) return made.get(name);
  const mk = () => Object.assign(document.createElement('canvas'), { width: N, height: N }), hc = mk(), cc = mk(), h = hc.getContext('2d'), c = cc.getContext('2d');
  HTEX[name][2](h, c, R(1 + [...name].reduce((a, ch) => a + ch.charCodeAt(0), 0)));
  const hd = h.getImageData(0, 0, N, N).data, nc = mk(), nx = nc.getContext('2d'), nd = nx.createImageData(N, N), at = (x, y) => hd[(((y + N) % N) * N + ((x + N) % N)) * 4] / 255;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { // height -> normal (OpenGL: green up), wraps so the tile stays seamless
    const dx = (at(x + 1, y) - at(x - 1, y)) * 3, dy = (at(x, y - 1) - at(x, y + 1)) * 3, l = Math.hypot(dx, dy, 1), i = (y * N + x) * 4;
    nd.data[i] = (-dx / l * 0.5 + 0.5) * 255; nd.data[i + 1] = (dy / l * 0.5 + 0.5) * 255; nd.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; nd.data[i + 3] = 255;
  }
  nx.putImageData(nd, 0, 0);
  const out = { color: cc, normal: nc }; made.set(name, out); return out;
}
const texs = new Map();
export function htexTextures(name) {
  if (texs.has(name)) return texs.get(name);
  const cv = htexCanvases(name), t = k => { const x = new THREE.CanvasTexture(cv[k]); x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = 8; if (k === 'color') x.colorSpace = THREE.SRGBColorSpace; return x; };
  const out = { color: t('color'), normal: t('normal') }; texs.set(name, out); return out;
}
export const htexPNG = (name, k) => htexCanvases(name)[k].toDataURL('image/png');
