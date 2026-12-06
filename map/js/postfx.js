// SHADERS (ReShade-style post effects for the 3D view): ambient occlusion, bloom, depth of field, then one colour-grade pass
// (exposure, contrast, saturation, vibrance, temperature / tint, split toning, vignette, sharpen, grain, chromatic aberration).
// Roblox has Bloom, ColorCorrection, DepthOfField and SunRays: those numbers go into COPY LIGHTING LINE; the rest is editor-only.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export const FX_DEF = { on: false, ao: 0, bloom: 0, bloomSize: 0.4, bloomThresh: 0.85, dof: 0, focus: 60, bright: 0, contrast: 0, sat: 0, vibrance: 0, temp: 0, tint: 0,
  shadow: [128, 128, 128], high: [128, 128, 128], split: 0, vignette: 0, sharpen: 0, grain: 0, ca: 0, rays: 0 };
export const FX_PRESETS = {
  OFF: { on: false },
  CLEAN: { on: true, ao: 0.6, bloom: 0.15, sharpen: 0.2 },
  'COZY HOME': { on: true, ao: 0.8, bloom: 0.35, bloomThresh: 0.75, contrast: 0.08, sat: 0.05, vibrance: 0.25, temp: 0.25, vignette: 0.35, sharpen: 0.25, split: 0.2, shadow: [96, 110, 150], high: [255, 214, 170], rays: 0.15 },
  PASTEL: { on: true, ao: 0.4, bloom: 0.3, bright: 0.05, contrast: -0.12, sat: -0.1, vibrance: 0.2, temp: 0.05, tint: 0.05, split: 0.25, shadow: [190, 170, 220], high: [255, 225, 235] },
  CINEMATIC: { on: true, ao: 0.9, bloom: 0.25, contrast: 0.18, sat: -0.05, vibrance: 0.1, split: 0.4, shadow: [40, 110, 130], high: [255, 170, 110], vignette: 0.5, grain: 0.15, dof: 0.35, sharpen: 0.3 },
  'GOLDEN HOUR': { on: true, ao: 0.7, bloom: 0.5, bloomThresh: 0.7, contrast: 0.1, vibrance: 0.3, temp: 0.45, vignette: 0.3, rays: 0.3, split: 0.2, shadow: [110, 90, 140], high: [255, 200, 130] },
  'NIGHT GLOW': { on: true, ao: 0.8, bloom: 0.9, bloomSize: 0.6, bloomThresh: 0.55, contrast: 0.12, temp: -0.25, vignette: 0.45, grain: 0.1 },
};

const GRADE = {
  uniforms: { tDiffuse: { value: null }, res: { value: new THREE.Vector2(1, 1) }, time: { value: 0 },
    bright: { value: 0 }, contrast: { value: 0 }, sat: { value: 0 }, vibrance: { value: 0 }, temp: { value: 0 }, tint: { value: 0 },
    shadow: { value: new THREE.Color() }, high: { value: new THREE.Color() }, split: { value: 0 }, vignette: { value: 0 }, sharpen: { value: 0 }, grain: { value: 0 }, ca: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 res; uniform float time, bright, contrast, sat, vibrance, temp, tint, split, vignette, sharpen, grain, ca; uniform vec3 shadow, high; varying vec2 vUv;
  float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
  void main(){
    vec2 d = (vUv - 0.5) * ca * 0.012;
    vec3 c = vec3(texture2D(tDiffuse, vUv + d).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - d).b);
    if (sharpen > 0.0) { vec2 px = 1.0 / res; vec3 b = (texture2D(tDiffuse, vUv + vec2(px.x, 0)).rgb + texture2D(tDiffuse, vUv - vec2(px.x, 0)).rgb + texture2D(tDiffuse, vUv + vec2(0, px.y)).rgb + texture2D(tDiffuse, vUv - vec2(0, px.y)).rgb) * 0.25;
      c += clamp(luma(c - b), -0.08, 0.08) * sharpen * 2.5; }
    c += bright;
    c = (c - 0.5) * (1.0 + contrast) + 0.5;
    c *= vec3(1.0 + temp * 0.12 + tint * 0.04, 1.0 - tint * 0.08, 1.0 - temp * 0.12 + tint * 0.04);
    float l = luma(c); c = mix(vec3(l), c, 1.0 + sat);
    float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)); c = mix(vec3(l), c, 1.0 + vibrance * (1.0 - (mx - mn)));
    l = clamp(luma(c), 0.0, 1.0); c = mix(c, c * mix(shadow * 2.0, high * 2.0, smoothstep(0.15, 0.85, l)), split);
    float v = length(vUv - 0.5) * 1.414; c *= 1.0 - vignette * smoothstep(0.45, 1.1, v);
    c += (fract(sin(dot(vUv * res + time, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * grain * 0.12;
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
  }`,
};

export class PostFX {
  constructor(renderer, scene, cam) {
    this.r = renderer; this.scene = scene; this.cam = cam;
    try { this.s = { ...FX_DEF, ...JSON.parse(localStorage.getItem('mapFx')) }; } catch { this.s = { ...FX_DEF }; }
  }
  build() { // made the first time an effect is on
    const C = this.c = new EffectComposer(this.r);
    C.addPass(new RenderPass(this.scene, this.cam));
    C.addPass(this.ao = new GTAOPass(this.scene, this.cam, 1, 1));
    C.addPass(this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0, 0.4, 0.85));
    C.addPass(this.dof = new BokehPass(this.scene, this.cam, { focus: 60, aperture: 0.0001, maxblur: 0.008 }));
    C.addPass(new OutputPass());
    C.addPass(this.grade = new ShaderPass(GRADE));
    this.size();
  }
  size() { if (!this.c) return; const v = this.r.getSize(new THREE.Vector2()), pr = this.r.getPixelRatio(); this.c.setPixelRatio(pr); this.c.setSize(v.x, v.y); this.grade.uniforms.res.value.set(v.x * pr, v.y * pr); }
  apply(save = true) {
    const s = this.s; if (save) localStorage.setItem('mapFx', JSON.stringify(s));
    if (!s.on) return; if (!this.c) this.build();
    this.ao.enabled = s.ao > 0; this.ao.blendIntensity = s.ao;
    this.bloom.enabled = s.bloom > 0; Object.assign(this.bloom, { strength: s.bloom, radius: s.bloomSize, threshold: s.bloomThresh });
    this.dof.enabled = s.dof > 0; this.dof.uniforms.focus.value = s.focus; this.dof.uniforms.aperture.value = s.dof * 0.00025; this.dof.uniforms.maxblur.value = 0.004 + s.dof * 0.01;
    const u = this.grade.uniforms, col = (c, a) => c.setRGB(a[0] / 255, a[1] / 255, a[2] / 255);
    for (const k of ['bright', 'contrast', 'sat', 'vibrance', 'temp', 'tint', 'split', 'vignette', 'sharpen', 'grain', 'ca']) u[k].value = s[k];
    col(u.shadow.value, s.shadow); col(u.high.value, s.high);
  }
  // true = drawn here (the view skips its own render)
  render(t) { if (!this.s.on) return false; if (!this.c) this.apply(false); this.grade.uniforms.time.value = t % 100; this.c.render(); return true; }
  // Roblox post effects that match (Lighting children); returns Luau for the command bar
  lua(c3) {
    const s = this.s; if (!s.on) return 'for _, k in ipairs({"BloomEffect","ColorCorrectionEffect","DepthOfFieldEffect","SunRaysEffect"}) do local e = L:FindFirstChildOfClass(k) if e then e.Enabled = false end end';
    const fx = (cls, props) => `do local e = L:FindFirstChildOfClass("${cls}") or Instance.new("${cls}", L) e.Enabled = true ${props} end`;
    const n = v => +(+v).toFixed(3), tintC = [1 + s.temp * 0.12 + s.tint * 0.04, 1 - s.tint * 0.08, 1 - s.temp * 0.12 + s.tint * 0.04].map(v => Math.round(Math.min(1, v / Math.max(1, 1 + Math.abs(s.temp) * 0.12)) * 255));
    return [fx('BloomEffect', `e.Intensity = ${n(s.bloom * 1.5)} e.Size = ${Math.round(s.bloomSize * 56)} e.Threshold = ${n(0.6 + s.bloomThresh * 0.5)}`),
      fx('ColorCorrectionEffect', `e.Brightness = ${n(s.bright)} e.Contrast = ${n(s.contrast)} e.Saturation = ${n(s.sat + s.vibrance * 0.5)} e.TintColor = ${c3(tintC)}`),
      s.dof > 0 ? fx('DepthOfFieldEffect', `e.FocusDistance = ${n(s.focus)} e.InFocusRadius = ${n(Math.max(10, s.focus * 0.5))} e.FarIntensity = ${n(Math.min(1, s.dof))} e.NearIntensity = ${n(Math.min(1, s.dof * 0.5))}`) : 'do local e = L:FindFirstChildOfClass("DepthOfFieldEffect") if e then e.Enabled = false end end',
      s.rays > 0 ? fx('SunRaysEffect', `e.Intensity = ${n(s.rays * 0.25)} e.Spread = 0.6`) : 'do local e = L:FindFirstChildOfClass("SunRaysEffect") if e then e.Enabled = false end end'].join(' ');
  }
}
