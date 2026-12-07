// Roblox material list + look-alike textures drawn in code (no Roblox assets copied).
// Each texture is light grey so the part's Color tints it, like in Roblox. Made on first use, 256 x 256.
// shortcut: code textures only; a texture that looks bad gets a ChatGPT-made PNG in map/tex/ (see map-forge/PLAN.md).
import * as THREE from 'three';
import { htexTextures, htexBase, htexStuds } from './housetex.js';

// ids from Studio Enum.Material (2026-12-05)
export const MATERIAL_IDS = { Plastic: 256, SmoothPlastic: 272, Neon: 288, Wood: 512, WoodPlanks: 528, Marble: 784, Basalt: 788, Slate: 800,
  CrackedLava: 804, Concrete: 816, Limestone: 820, Granite: 832, Pavement: 836, Brick: 848, Pebble: 864, Cobblestone: 880, Rock: 896,
  Sandstone: 912, CorrodedMetal: 1040, DiamondPlate: 1056, Foil: 1072, Metal: 1088, Grass: 1280, LeafyGrass: 1284, Sand: 1296,
  Fabric: 1312, Snow: 1328, Mud: 1344, Ground: 1360, Asphalt: 1376, Salt: 1392, Ice: 1536, Glacier: 1552, Glass: 1568, ForceField: 1584,
  Cardboard: 2304, Carpet: 2305, CeramicTiles: 2306, ClayRoofTiles: 2307, RoofShingles: 2308, Leather: 2309, Plaster: 2310, Rubber: 2311 };
export const MATERIAL_BY_ID = Object.fromEntries(Object.entries(MATERIAL_IDS).map(([k, v]) => [v, k]));
export const MATERIALS = Object.keys(MATERIAL_IDS);

// ---- tiny noise kit
function hash(x, y, s) { let h = (x * 374761393 + y * 668265263 + s * 982451653) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y, f, s) { // tileable value noise, f cells across
  const X = x * f, Y = y * f, xi = Math.floor(X), yi = Math.floor(Y), tx = X - xi, ty = Y - yi;
  const a = hash(xi % f, yi % f, s), b = hash((xi + 1) % f, yi % f, s), c = hash(xi % f, (yi + 1) % f, s), d = hash((xi + 1) % f, (yi + 1) % f, s);
  const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function fbm(x, y, f, s, oct = 4) { let v = 0, amp = 0.5, tot = 0; for (let i = 0; i < oct; i++) { v += vnoise(x, y, f << i, s + i) * amp; tot += amp; amp *= 0.5; } return v / tot; }
function cells(x, y, f, s) { // tileable Voronoi: [nearest dist, second dist, cell id]
  const X = x * f, Y = y * f, xi = Math.floor(X), yi = Math.floor(Y); let d1 = 9, d2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = xi + i, cy = yi + j, wx = ((cx % f) + f) % f, wy = ((cy % f) + f) % f;
    const px = cx + hash(wx, wy, s), py = cy + hash(wx, wy, s + 7), d = Math.hypot(px - X, py - Y);
    if (d < d1) { d2 = d1; d1 = d; id = hash(wx, wy, s + 3); } else if (d < d2) d2 = d;
  }
  return [d1, d2, id];
}
const clamp = v => Math.max(0, Math.min(1, v));

// value 0..1 per pixel (u, v in 0..1). Base brightness ~0.75-1 so tinting keeps the part colour readable.
const GEN = {
  flat: () => 1,
  plastic: (u, v) => 0.94 + 0.06 * fbm(u, v, 16, 1),
  wood: (u, v) => { const g = Math.sin((v * 9 + fbm(u, v, 4, 2) * 3) * Math.PI * 2); return 0.72 + 0.16 * g + 0.1 * fbm(u, v, 32, 3); },
  planks: (u, v) => { const r = Math.floor(v * 4), off = hash(r, 0, 5) * 0.7, x = (u + off) % 1, seam = (v * 4) % 1 < 0.03 || (x * 2) % 1 < 0.012;
    const g = Math.sin((u * 3 + fbm(u, v, 4, r) * 1.5 + r) * Math.PI * 6); return seam ? 0.45 : 0.74 + 0.1 * g + 0.12 * hash(Math.floor(x * 2), r, 9) + 0.06 * fbm(u, v, 32, 4); },
  brick: (u, v) => { const rows = 8, r = Math.floor(v * rows), x = (u * 4 + (r % 2) * 0.5) % 1, y = (v * rows) % 1;
    if (y < 0.12 || x < 0.04) return 0.92 - 0.05 * fbm(u, v, 32, 6); return 0.62 + 0.18 * hash(Math.floor(u * 4 + (r % 2) * 0.5), r, 7) + 0.12 * fbm(u, v, 32, 8); },
  cobble: (u, v) => { const [a, b, id] = cells(u, v, 6, 11); const edge = clamp((b - a) * 6); return edge < 0.25 ? 0.4 : 0.6 + 0.25 * id + 0.12 * fbm(u, v, 32, 12) * edge; },
  pebble: (u, v) => { const [a, b, id] = cells(u, v, 14, 13); const edge = clamp((b - a) * 5); return 0.5 + 0.35 * edge + 0.15 * id; },
  concrete: (u, v) => 0.78 + 0.16 * fbm(u, v, 8, 14) + 0.06 * hash(Math.floor(u * 256), Math.floor(v * 256), 15),
  slate: (u, v) => { const l = fbm(u, v * 0.3, 6, 16); return 0.62 + 0.3 * l + 0.08 * fbm(u, v, 32, 17); },
  marble: (u, v) => { const t = Math.abs(Math.sin((u + v + fbm(u, v, 4, 18) * 2.5) * Math.PI * 3)); return 0.8 + 0.2 * Math.pow(t, 0.3) - 0.2 * Math.pow(1 - t, 8); },
  granite: (u, v) => { const h = hash(Math.floor(u * 128), Math.floor(v * 128), 19); return 0.7 + 0.2 * fbm(u, v, 16, 20) + (h > 0.92 ? -0.35 : h < 0.06 ? 0.2 : 0); },
  grass: (u, v) => 0.66 + 0.3 * fbm(u, v, 32, 21) + 0.1 * (hash(Math.floor(u * 256), Math.floor(v * 256), 22) - 0.5),
  sand: (u, v) => 0.82 + 0.1 * fbm(u, v, 8, 23) + 0.12 * (hash(Math.floor(u * 256), Math.floor(v * 256), 24) - 0.5),
  fabric: (u, v) => { const a = Math.sin(u * 256 * Math.PI) * Math.sin(v * 256 * Math.PI); return 0.82 + 0.1 * a + 0.06 * fbm(u, v, 16, 25); },
  metal: (u, v) => 0.8 + 0.12 * fbm(u * 0.05, v, 64, 26) + 0.05 * fbm(u, v, 8, 27),
  diamond: (u, v) => { const x = (u * 8) % 1, y = (v * 8) % 1, d = Math.abs(x - 0.5) + Math.abs(y - 0.5) * 2.2; return d < 0.32 && Math.abs(x - y) < 0.5 ? 0.98 : 0.74 + 0.06 * fbm(u, v, 16, 28); },
  corroded: (u, v) => { const r = fbm(u, v, 6, 29); return r > 0.55 ? 0.5 + 0.2 * fbm(u, v, 32, 30) : 0.78 + 0.1 * fbm(u, v, 32, 31); },
  foil: (u, v) => { const [a, b] = cells(u, v, 10, 32); return 0.7 + 0.3 * clamp((b - a) * 3); },
  ice: (u, v) => 0.85 + 0.15 * fbm(u * 0.4, v, 8, 33),
  rock: (u, v) => { const [a, b] = cells(u, v, 4, 34); return 0.55 + 0.25 * fbm(u, v, 8, 35) + 0.2 * clamp((b - a) * 4); },
  lava: (u, v) => { const [a, b] = cells(u, v, 6, 36); return (b - a) < 0.08 ? 1 : 0.35 + 0.15 * fbm(u, v, 16, 37); },
  ground: (u, v) => 0.6 + 0.3 * fbm(u, v, 8, 38),
  asphalt: (u, v) => 0.7 + 0.1 * fbm(u, v, 16, 39) + 0.2 * (hash(Math.floor(u * 256), Math.floor(v * 256), 40) - 0.5),
  pavement: (u, v) => { const x = (u * 4) % 1, y = (v * 4) % 1; return x < 0.02 || y < 0.02 ? 0.5 : 0.8 + 0.12 * fbm(u, v, 16, 41); },
  tiles: (u, v) => { const x = (u * 4) % 1, y = (v * 4) % 1; return x < 0.03 || y < 0.03 ? 0.6 : 0.95 + 0.05 * fbm(u, v, 8, 42); },
  roof: (u, v) => { const r = Math.floor(v * 8), x = (u * 6 + (r % 2) * 0.5) % 1, y = (v * 8) % 1; return 0.55 + 0.35 * y + (x < 0.04 ? -0.2 : 0) + 0.08 * hash(Math.floor(u * 6 + (r % 2) * 0.5), r, 43); },
  carpet: (u, v) => 0.8 + 0.15 * (hash(Math.floor(u * 256), Math.floor(v * 256), 44) - 0.5) + 0.05 * fbm(u, v, 8, 45),
  cardboard: (u, v) => 0.82 + 0.06 * Math.sin(u * 64 * Math.PI) + 0.06 * fbm(u, v, 8, 46),
  leather: (u, v) => { const [a, b] = cells(u, v, 24, 47); return 0.78 + 0.15 * clamp((b - a) * 4); },
  plaster: (u, v) => 0.86 + 0.12 * fbm(u, v, 8, 48),
  rubber: (u, v) => 0.86 + 0.06 * fbm(u, v, 32, 49),
};

// material -> [generator, studs per texture tile, roughness, metalness]
const LOOK = {
  Plastic: ['plastic', 8, 0.7, 0], SmoothPlastic: ['flat', 8, 0.5, 0], Neon: ['flat', 8, 1, 0], Glass: ['flat', 8, 0.05, 0], ForceField: ['flat', 8, 1, 0],
  Wood: ['wood', 4, 0.8, 0], WoodPlanks: ['planks', 8, 0.8, 0], Marble: ['marble', 8, 0.3, 0], Basalt: ['rock', 8, 0.9, 0], Slate: ['slate', 8, 0.9, 0],
  CrackedLava: ['lava', 8, 0.9, 0], Concrete: ['concrete', 8, 0.95, 0], Limestone: ['concrete', 12, 0.9, 0], Granite: ['granite', 6, 0.7, 0],
  Pavement: ['pavement', 8, 0.95, 0], Brick: ['brick', 8, 0.95, 0], Pebble: ['pebble', 4, 0.9, 0], Cobblestone: ['cobble', 8, 0.9, 0],
  Rock: ['rock', 12, 0.95, 0], Sandstone: ['slate', 12, 0.9, 0], CorrodedMetal: ['corroded', 8, 0.8, 0.5], DiamondPlate: ['diamond', 4, 0.4, 0.8],
  Foil: ['foil', 4, 0.2, 0.9], Metal: ['metal', 8, 0.4, 0.8], Grass: ['grass', 8, 1, 0], LeafyGrass: ['grass', 6, 1, 0], Sand: ['sand', 8, 1, 0],
  Fabric: ['fabric', 4, 1, 0], Snow: ['sand', 12, 0.9, 0], Mud: ['ground', 8, 0.7, 0], Ground: ['ground', 12, 1, 0], Asphalt: ['asphalt', 12, 0.95, 0],
  Salt: ['sand', 6, 0.8, 0], Ice: ['ice', 12, 0.1, 0], Glacier: ['ice', 16, 0.2, 0], Cardboard: ['cardboard', 6, 0.9, 0], Carpet: ['carpet', 4, 1, 0],
  CeramicTiles: ['tiles', 8, 0.3, 0], ClayRoofTiles: ['roof', 8, 0.8, 0], RoofShingles: ['roof', 6, 0.9, 0], Leather: ['leather', 4, 0.7, 0],
  Plaster: ['plaster', 8, 0.95, 0], Rubber: ['rubber', 8, 0.9, 0],
};
export function texStuds(mat, variant) { return (variant && htexStuds(variant)) || (LOOK[mat] || LOOK.Plastic)[1]; }

const texCache = new Map();
function texture(mat) {
  const gen = (LOOK[mat] || LOOK.Plastic)[0];
  if (texCache.has(gen)) return texCache.get(gen);
  const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const ctx = cv.getContext('2d'), img = ctx.createImageData(N, N), f = GEN[gen];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const g = Math.round(clamp(f(x / N, y / N)) * 255), i = (y * N + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = g; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  texCache.set(gen, t); return t;
}

// ---- Roblox's own PBR texture packs (MaximumADHD/Roblox-Materials, 2023 snapshot), shrunk to 512 px webp in map/textures/<Material>/:
// c.webp = colour RGB + tintmask A, n.webp = normal (OpenGL), m.webp = R height, G roughness, B metalness.
// Loaded the first time a material shows; until then the code-drawn texture stands in.
const PBR = new Set(['Asphalt', 'Basalt', 'Brick', 'CeramicTiles', 'ClayRoofTiles', 'Cobblestone', 'Concrete', 'CorrodedMetal', 'CrackedLava', 'DiamondPlate', 'Fabric', 'Foil',
  'Glacier', 'Glass', 'Granite', 'Grass', 'Ground', 'Ice', 'LeafyGrass', 'Limestone', 'Marble', 'Metal', 'Mud', 'Pavement', 'Pebble', 'Plastic', 'Rock', 'RoofShingles',
  'Rubber', 'Salt', 'Sand', 'Sandstone', 'Slate', 'Snow', 'Wood', 'WoodPlanks']);
const METAL = new Set(['CorrodedMetal', 'DiamondPlate', 'Foil', 'Rubber']);
const NO_COLOR = new Set(['Plastic', 'WoodPlanks']); // Plastic has only a normal map; the repo's WoodPlanks colour PNG is cut short
const BASE = new URL('../textures/', import.meta.url).href, loader = new THREE.TextureLoader(), pbrCache = new Map();
export const LIGHT = { env: 0.45 }; // reflection strength of the sky on every material (the LIGHT panel sets it)
const live = new Set(); // every textured material, so LIGHT can reach them
function pbr(mat) {
  if (!PBR.has(mat)) return null;
  if (!pbrCache.has(mat)) pbrCache.set(mat, Promise.all(['c', 'n', 'm'].map(k => k === 'c' && NO_COLOR.has(mat) ? null
    : loader.loadAsync(`${BASE}${mat}/${k}.webp`).then(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (k === 'c') t.colorSpace = THREE.SRGBColorSpace; return t; })))
    .then(([c, n, m]) => ({ c, n, m })).catch(() => null));
  return pbrCache.get(mat);
}
// Roblox tint: tintmask says how much of each pixel takes the part colour (mortar, highlights stay their own colour)
const TINT = `#ifdef USE_MAP
  vec4 texC = texture2D( map, vMapUv );
  vec3 tintC = diffuseColor.rgb;
  #ifdef USE_COLOR
    tintC *= vColor;
  #endif
  diffuseColor.rgb = mix( texC.rgb, texC.rgb * tintC, texC.a );
#elif defined( USE_COLOR )
  diffuseColor.rgb *= vColor;
#endif`;
// world-space UVs (box / triplanar pick by the face normal): terrain and instanced blocks have no stud-scaled UVs of their own
const WORLD_V = `#include <project_vertex>
  #ifdef USE_INSTANCING
    vWPos = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz; vWNor = mat3( modelMatrix ) * mat3( instanceMatrix ) * objectNormal;
  #else
    vWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz; vWNor = mat3( modelMatrix ) * objectNormal;
  #endif`;
const WORLD_F = `varying vec3 vWPos; varying vec3 vWNor; uniform float uStuds; vec2 tuv;
#define vMapUv tuv
#define vNormalMapUv tuv
#define vRoughnessMapUv tuv
#define vMetalnessMapUv tuv
#define vAoMapUv tuv
void main() {
  vec3 an = abs( vWNor ); tuv = ( an.y >= an.x && an.y >= an.z ? vWPos.xz : an.x >= an.z ? vWPos.zy : vWPos.xy ) / uStuds;`;
function shader(m, world, studs) {
  m.onBeforeCompile = s => {
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', TINT).replace('#include <color_fragment>', '');
    if (!world) return;
    s.uniforms.uStuds = { value: studs };
    s.vertexShader = 'varying vec3 vWPos; varying vec3 vWNor;\n' + s.vertexShader.replace('#include <project_vertex>', WORLD_V);
    s.fragmentShader = s.fragmentShader.replace('void main() {', WORLD_F);
  };
  m.customProgramCacheKey = () => world ? 'tintW' + studs : 'tint';
}
// add the Roblox textures to a material (once loaded) + the tint shader. world: UVs from world position, every `studs`
export function usePBR(m, mat, world = false, refl = 0) {
  shader(m, world, texStuds(mat)); m.envMapIntensity = LIGHT.env; live.add(m);
  pbr(mat)?.then(t => {
    if (!t) return;
    if (t.c) m.map = t.c;
    m.normalMap = t.n; m.roughnessMap = m.aoMap = t.m; m.aoMapIntensity = 0.8; // height as cavity shade: low spots catch less sky
    if (METAL.has(mat)) { m.metalnessMap = t.m; m.metalness = 1; } // only these packs have a metalness map; Metal keeps its number
    m.roughness = Math.max(0.05, 1 - refl * 0.6); m.needsUpdate = true;
  });
  return m;
}
export function setEnv(k) { LIGHT.env = k; for (const m of live) m.envMapIntensity = k; }
// terrain / blocky ground: vertex (or instance) colours tint the Roblox texture, UVs from the world
const terrCache = new Map();
export function terrainMaterial(mat, instanced = false) { // instanced: colours come per instance (InstancedMesh.setColorAt), not per vertex
  const key = mat + instanced; let m = terrCache.get(key); if (m) return m;
  m = new THREE.MeshStandardMaterial({ vertexColors: !instanced, roughness: 0.95, metalness: 0, map: texture(mat), polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  usePBR(m, mat, true); terrCache.set(key, m); return m;
}

const matCache = new Map();
// One shared three.js material per (material, colour, transparency, reflectance).
export function threeMaterial(p) {
  const key = `${p.Material}|${p.Color.join(',')}|${p.Transparency}|${p.Reflectance}|${p.MaterialVariant || ''}`;
  let m = matCache.get(key); if (m) return m;
  const [, , rough, metal] = LOOK[p.Material] || LOOK.Plastic;
  const col = new THREE.Color().setRGB(p.Color[0] / 255, p.Color[1] / 255, p.Color[2] / 255, THREE.SRGBColorSpace);
  const opts = { color: col, roughness: Math.max(0.05, rough - p.Reflectance * 0.6), metalness: metal, map: ['ForceField', 'SmoothPlastic', 'Neon'].includes(p.Material) ? null : texture(p.Material) };
  if (p.Material === 'Neon') { opts.emissive = col.clone(); opts.emissiveIntensity = 1.4; }
  let alpha = 1 - p.Transparency;
  if (p.Material === 'Glass') alpha = Math.min(alpha, 0.55);
  if (p.Material === 'ForceField') { alpha = Math.min(alpha, 0.35); opts.emissive = col.clone(); opts.emissiveIntensity = 0.8; }
  if (alpha < 1) { opts.transparent = true; opts.opacity = alpha; opts.depthWrite = alpha > 0.5; }
  m = new THREE.MeshStandardMaterial(opts);
  if (p.MaterialVariant && htexBase(p.MaterialVariant)) { const t = htexTextures(p.MaterialVariant); m.map = t.color; m.normalMap = t.normal; m.roughness = Math.max(0.05, rough - p.Reflectance * 0.6); shader(m, true, htexStuds(p.MaterialVariant)); /* world UVs: wall pieces, skins and floors line up (no seams) */ m.envMapIntensity = LIGHT.env; live.add(m); } // HOUSE textures (MaterialVariant)
  else if (PBR.has(p.Material)) usePBR(m, p.Material, false, p.Reflectance); else { m.envMapIntensity = LIGHT.env; live.add(m); }
  matCache.set(key, m); return m;
}
