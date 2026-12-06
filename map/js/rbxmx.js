// .rbxmx (Roblox XML model) read + write. Known part properties are parsed; everything else is kept as raw XML,
// so scripts, decals, SurfaceGuis and unknown properties survive a round trip through Map Forge.
import { MATERIAL_IDS, MATERIAL_BY_ID } from './materials.js';
import { PART_CLASSES, SHAPES, partDefaults } from './doc.js';

const SHAPE_ID = { Ball: 0, Block: 1, Cylinder: 2, Wedge: 3, CornerWedge: 4, Capsule: 5 };
const SHAPE_BY_ID = Object.fromEntries(Object.entries(SHAPE_ID).map(([k, v]) => [v, k]));
const BOOLS = ['Anchored', 'CanCollide', 'CanTouch', 'CanQuery', 'CastShadow', 'Locked'];
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const num = v => (Number.isFinite(v) ? +v.toFixed(6) : 0);

// ---- binary helpers (Tags, AttributesSerialize)
function b64(bytes) { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); }
function unb64(str) { const s = atob(str.replace(/\s+/g, '')); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
const enc = new TextEncoder(), dec = new TextDecoder();

export function writeTags(tags) { return tags.length ? b64(enc.encode(tags.join('\0'))) : ''; }
export function readTags(str) { return str.trim() ? dec.decode(unb64(str)).split('\0').filter(Boolean) : []; }

// Attribute values: string, boolean, number (double), {Color3:[r,g,b] 0-1}, {Vector3:[x,y,z]}.
export function writeAttrs(attrs) {
  const keys = Object.keys(attrs); if (!keys.length) return '';
  const out = []; const u32 = n => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n, true); out.push(b); };
  const str = s => { const b = enc.encode(s); u32(b.length); out.push(b); };
  const f32s = a => { const b = new Uint8Array(4 * a.length), dv = new DataView(b.buffer); a.forEach((v, i) => dv.setFloat32(i * 4, v, true)); out.push(b); };
  u32(keys.length);
  for (const k of keys) {
    const v = attrs[k]; str(k);
    if (typeof v === 'string') { out.push(Uint8Array.of(0x02)); str(v); }
    else if (typeof v === 'boolean') { out.push(Uint8Array.of(0x03, v ? 1 : 0)); }
    else if (typeof v === 'number') { const b = new Uint8Array(9); b[0] = 0x06; new DataView(b.buffer).setFloat64(1, v, true); out.push(b); }
    else if (v && v.Color3) { out.push(Uint8Array.of(0x0F)); f32s(v.Color3); }
    else if (v && v.Vector3) { out.push(Uint8Array.of(0x11)); f32s(v.Vector3); }
    else { out.push(Uint8Array.of(0x02)); str(String(v)); }
  }
  const all = new Uint8Array(out.reduce((n, b) => n + b.length, 0)); let o = 0; for (const b of out) { all.set(b, o); o += b.length; }
  return b64(all);
}
// Returns null when a type is not understood (the caller then keeps the raw blob).
export function readAttrs(str) {
  if (!str.trim()) return {};
  const u = unb64(str), dv = new DataView(u.buffer); let o = 0;
  const u32 = () => { const v = dv.getUint32(o, true); o += 4; return v; };
  const s = () => { const n = u32(); const v = dec.decode(u.subarray(o, o + n)); o += n; return v; };
  const f32 = () => { const v = dv.getFloat32(o, true); o += 4; return v; };
  const res = {}; const n = u32();
  for (let i = 0; i < n; i++) {
    const k = s(), t = u[o++];
    if (t === 0x02) res[k] = s(); else if (t === 0x03) res[k] = !!u[o++];
    else if (t === 0x06) { res[k] = dv.getFloat64(o, true); o += 8; } else if (t === 0x05) res[k] = f32();
    else if (t === 0x0F) res[k] = { Color3: [f32(), f32(), f32()] }; else if (t === 0x11) res[k] = { Vector3: [f32(), f32(), f32()] };
    else return null;
  }
  return res;
}

// ---- write
let refN = 0;
function itemXml(j, out, ind) {
  const ref = j.ref || 'RBXMF' + (refN++).toString(16).toUpperCase();
  const isPart = PART_CLASSES.has(j.c), p = isPart ? { ...partDefaults(), ...j.p } : j.p || {};
  out.push(`${ind}<Item class="${esc(j.c)}" referent="${esc(ref)}">`, `${ind}\t<Properties>`);
  const P = s => out.push(`${ind}\t\t${s}`);
  P(`<string name="Name">${esc(j.n)}</string>`);
  if (isPart) {
    for (const b of BOOLS) if (p[b] !== undefined) P(`<bool name="${b}">${p[b] ? 'true' : 'false'}</bool>`);
    const [r, g, bl] = p.Color; P(`<Color3uint8 name="Color3uint8">${(0xFF000000 | (r << 16) | (g << 8) | bl) >>> 0}</Color3uint8>`);
    P(`<token name="Material">${MATERIAL_IDS[p.Material] ?? 256}</token>`);
    P(`<float name="Transparency">${num(p.Transparency)}</float>`, );
    P(`<float name="Reflectance">${num(p.Reflectance)}</float>`);
    if (j.c === 'Part') P(`<token name="shape">${SHAPE_ID[p.Shape] ?? 1}</token>`);
    P(`<Vector3 name="size"><X>${num(p.Size[0])}</X><Y>${num(p.Size[1])}</Y><Z>${num(p.Size[2])}</Z></Vector3>`);
    const c = p.CFrame, R = c.r;
    P(`<CoordinateFrame name="CFrame"><X>${num(c.p[0])}</X><Y>${num(c.p[1])}</Y><Z>${num(c.p[2])}</Z>` +
      ['R00', 'R01', 'R02', 'R10', 'R11', 'R12', 'R20', 'R21', 'R22'].map((k, i) => `<${k}>${num(R[i])}</${k}>`).join('') + '</CoordinateFrame>');
    if (p.MaterialVariant) P(`<string name="MaterialVariantSerialized">${esc(p.MaterialVariant)}</string>`); // HOUSE textures (shortcut: XML name not checked in Studio yet)
    if (j.c === 'MeshPart' && p.MeshId && !(j.raw || []).some(x => x.includes('name="MeshId"'))) P(`<Content name="MeshId"><url>${esc(p.MeshId)}</url></Content>`); // LIBRARY MeshId map (shortcut: not checked in Studio yet)
  }
  const hasRawAttrs = (j.raw || []).some(x => x.includes('name="AttributesSerialize"'));
  if (!hasRawAttrs) P(`<BinaryString name="AttributesSerialize">${writeAttrs(j.a || {})}</BinaryString>`);
  P(`<BinaryString name="Tags">${writeTags(j.t || [])}</BinaryString>`);
  for (const x of j.raw || []) P(x);
  out.push(`${ind}\t</Properties>`);
  for (const k of j.k || []) itemXml(k, out, ind + '\t');
  out.push(`${ind}</Item>`);
}
export function writeRbxmx(items) {
  refN = 0;
  const out = ['<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">',
    '\t<External>null</External>', '\t<External>nil</External>'];
  for (const j of items) itemXml(j, out, '\t');
  out.push('</roblox>');
  return out.join('\n');
}

// ---- read
const ser = () => new XMLSerializer();
const kidEls = (el, tag) => [...el.children].filter(c => c.tagName === tag);
const v3 = el => ['X', 'Y', 'Z'].map(k => +(el.getElementsByTagName(k)[0]?.textContent || 0));
function readItem(el) {
  const j = { c: el.getAttribute('class'), n: '', p: {}, raw: [], ref: el.getAttribute('referent') || undefined };
  const isPart = PART_CLASSES.has(j.c);
  const props = kidEls(el, 'Properties')[0];
  for (const pr of props ? [...props.children] : []) {
    const name = pr.getAttribute('name'), type = pr.tagName, txt = pr.textContent;
    if (name === 'Name' && type === 'string') { j.n = txt; continue; }
    if (name === 'Tags') { j.t = readTags(txt); continue; }
    if (name === 'AttributesSerialize') { const a = readAttrs(txt); if (a) { j.a = a; continue; } }
    if (isPart) {
      if (type === 'bool' && BOOLS.includes(name)) { j.p[name] = txt.trim() === 'true'; continue; }
      if (name === 'Color3uint8') { const v = +txt; j.p.Color = [(v >> 16) & 255, (v >> 8) & 255, v & 255]; continue; }
      if (name === 'Color' && type === 'Color3') { j.p.Color = ['R', 'G', 'B'].map(k => Math.round(+(pr.getElementsByTagName(k)[0]?.textContent || 0) * 255)); continue; }
      if (name === 'Material') { j.p.Material = MATERIAL_BY_ID[+txt] || 'Plastic'; continue; }
      if (name === 'MaterialVariantSerialized' || name === 'MaterialVariant') { if (txt) j.p.MaterialVariant = txt; continue; }
      if (name === 'shape' || name === 'Shape') { j.p.Shape = SHAPE_BY_ID[+txt] || 'Block'; continue; }
      if (name === 'Transparency' || name === 'Reflectance') { j.p[name] = +txt; continue; }
      if (name === 'size' || name === 'Size') { j.p.Size = v3(pr); continue; }
      if (name === 'CFrame' && type === 'CoordinateFrame') {
        j.p.CFrame = { p: v3(pr), r: ['R00', 'R01', 'R02', 'R10', 'R11', 'R12', 'R20', 'R21', 'R22'].map(k => +(pr.getElementsByTagName(k)[0]?.textContent || 0)) }; continue;
      }
    }
    j.raw.push(ser().serializeToString(pr).replace(/ xmlns="[^"]*"/g, ''));
  }
  if (j.c === 'WedgePart') j.p.Shape = 'Wedge';
  if (j.c === 'CornerWedgePart') j.p.Shape = 'CornerWedge';
  if (!j.n) j.n = j.c;
  const kids = kidEls(el, 'Item').map(readItem); if (kids.length) j.k = kids;
  if (!j.raw.length) delete j.raw;
  return j;
}
export function readRbxmx(text) {
  if (text.startsWith('<roblox!')) throw new Error('Binary .rbxm is not supported yet: in Studio use Save to File as .rbxmx');
  const xml = new DOMParser().parseFromString(text, 'application/xml');
  const err = xml.getElementsByTagName('parsererror')[0]; if (err) throw new Error('Not a valid .rbxmx file');
  return kidEls(xml.documentElement, 'Item').map(readItem);
}

export { SHAPES };
