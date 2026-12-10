// 360° panorama viewer (equirectangular 2:1 images) on plain WebGL. No library.
//
// Coordinates (the same convention as tools/pano-grid.py and every scene file):
//   yaw   : degrees, 0 = centre of the image, positive to the right, range -180..180
//   pitch : degrees, 0 = horizon, positive up
//   fov   : degrees along the LONGER side of the viewport
//
// const v = createPano(container, { src, lo, initial:{yaw,pitch,fov}, water:[{yawFrom,yawTo,pitchFrom,pitchTo}], limits })
//   limits: { fovMin, fovMax, pitchMin, pitchMax, yawExtent }. yawExtent (degrees) is for an image that is not a full
//   wrap-around capture: no part of the frame may show the image beyond +/-yawExtent, so its left/right edge is never seen.
// Implements the common Viewer interface (see world/README.md): el, kind, ready, full, project(),
// getView(), lookAt(), onChange(), setInteractive(), setIdleMotion(), resize(), destroy().
import { h, clamp, lerp, ease, loadImage, reducedMotion } from '../core/dom.js';

const D2R = Math.PI / 180;
const VS = `
attribute vec3 p; attribute vec2 uv; uniform mat4 m; varying vec2 v;
void main(){ v = uv; gl_Position = m * vec4(p, 1.0); }`;
const FS = `
precision highp float;
varying vec2 v; uniform sampler2D t; uniform float time; uniform float fade;
uniform vec4 w0; uniform vec4 w1; uniform vec4 w2; uniform float nw;
uniform float night; uniform float dim; uniform float dimOn; uniform vec4 r0; uniform vec4 r1; uniform float nr; uniform float rain;
uniform vec4 j0; uniform vec4 j1; uniform vec4 j2; uniform vec4 j3; uniform float nj; uniform float jets; uniform float lamps;
float inBox(vec4 b, vec2 q){ return step(b.x, q.x) * step(q.x, b.z) * step(b.y, q.y) * step(q.y, b.w); }
float edge(vec4 b, vec2 q){ return smoothstep(b.x, b.x + 0.006, q.x) * smoothstep(b.z, b.z - 0.006, q.x) * smoothstep(b.y, b.y + 0.02, q.y) * smoothstep(b.w, b.w - 0.01, q.y); }
// one ground jet: j = (x, base y, height, phase). A thin column that rises, breathes and breaks into spray at the top.
float jet(vec4 j, vec2 q, float time){
  float hgt = j.z * (0.72 + 0.28 * sin(time * 1.9 + j.w * 6.0));
  float tt = (j.y - q.y) / hgt;
  if (tt < -0.3 || tt > 1.25) return 0.0;
  float dx = abs(q.x - j.x - sin(tt * 5.0 + time * 3.0 + j.w) * 0.0004 * tt);
  float wd = mix(0.0013, 0.0046, tt * tt);
  float core = smoothstep(wd, wd * 0.15, dx) * smoothstep(1.12, 0.8, tt) * step(0.0, tt);
  float grain = 0.86 + 0.14 * sin(q.y * 420.0 + time * 13.0 + j.w * 9.0);
  float crown = smoothstep(0.011, 0.0, length(vec2((q.x - j.x) * 2.0, q.y - (j.y - hgt)))) * 0.7;
  float pool = smoothstep(0.009, 0.0, length(vec2((q.x - j.x) * 0.9, (q.y - j.y) * 3.2))) * 0.45;
  return clamp(core * grain * (1.0 - 0.3 * tt) + crown + pool, 0.0, 1.0);
}
void main(){
  vec2 q = v;
  float k = 0.0;
  if (nw > 0.5) k = max(k, inBox(w0, q));
  if (nw > 1.5) k = max(k, inBox(w1, q));
  if (nw > 2.5) k = max(k, inBox(w2, q));
  vec4 c = texture2D(t, q);
  if (k > 0.0) {
    // only pixels that read as water (blue dominant) move: travelling ripples (a few broad waves, no fine grain, so no white dots),
    // a gentle refraction and a soft, slow sheen on the crests
    float blue = smoothstep(0.02, 0.16, c.b - max(c.r, c.g) * 0.92);
    float w1 = sin(q.x * 150.0 + q.y * 90.0 + time * 1.15);
    float w2 = sin(q.x * 95.0 - q.y * 210.0 - time * 0.85);
    float w3 = sin(q.x * 260.0 + q.y * 140.0 + time * 1.6);
    vec2 d = vec2(w1 + 0.6 * w3, w2 + 0.5 * w3) * 0.0016 * blue;
    vec4 c2 = texture2D(t, q + d);
    float sheen = smoothstep(0.55, 1.0, (w1 + w2 + 0.5 * w3) * 0.4) * 0.055 * blue;
    c = mix(c, c2, blue) + vec4(sheen * vec3(0.8, 0.92, 1.0), 0.0);
  }
  if (rain > 0.004) {
    // running water inside one or two regions. A narrow region is a tap: a glossy stream with moving highlights that breaks
    // into rings and spray in the basin. A wide region is a shower: dense falling drops, a soft mist and splashes at the floor.
    for (int i = 0; i < 2; i++) {
      if (i == 1 && nr < 1.5) break;
      vec4 b = i == 0 ? r0 : r1;
      float e = edge(b, q); if (e <= 0.0) continue;
      float bw = b.z - b.x, bh = b.w - b.y;
      if (bw < 0.02) {
        float cx = (b.x + b.z) * 0.5, dx = abs(q.x - cx), hw = bw * 0.2;
        float along = (q.y - b.y) / bh;                      // 0 at the spout, 1 at the basin
        float core = smoothstep(hw * (1.0 + along * -0.35), hw * 0.25, dx) * smoothstep(0.0, 0.06, along) * smoothstep(1.04, 0.86, along);
        float band = 0.62 + 0.38 * sin(along * 38.0 - time * 17.0 + sin(time * 5.0) * 1.5);
        c.rgb = mix(c.rgb, vec3(0.93, 0.97, 1.0) * (0.72 + 0.28 * band), clamp(core * 0.9, 0.0, 1.0) * rain);
        vec2 sp = vec2((q.x - cx) * 2.4, (q.y - (b.y + bh * 0.94)) * 7.0);
        float rr = length(sp);
        float rings = smoothstep(0.012, 0.0, abs(sin(rr * 520.0 - time * 7.0)) * 0.04 + rr - 0.026 - 0.01 * sin(time * 3.0)) * smoothstep(0.034, 0.012, rr);
        c.rgb += vec3(0.85, 0.94, 1.0) * (rings * 0.55 + smoothstep(0.02, 0.0, rr) * 0.35) * rain;
        float hsh = fract(sin(floor(q.x * 3000.0) * 12.9 + floor(time * 14.0) * 7.7) * 43758.5);
        c.rgb += vec3(0.95, 0.98, 1.0) * step(0.985, hsh) * smoothstep(0.045, 0.0, rr) * smoothstep(b.w - bh * 0.5, b.w, q.y) * 0.6 * rain;
      } else {
        float col = floor(q.x * 3200.0);
        float h1 = fract(sin(col * 91.7) * 43758.5453), h2 = fract(sin(col * 17.3 + 3.1) * 24634.6345);
        float y1 = fract(q.y * (14.0 + h1 * 12.0) - time * (1.9 + h1 * 1.5) + h1 * 7.0);
        float y2 = fract(q.y * (22.0 + h2 * 16.0) - time * (2.6 + h2 * 1.8) + h2 * 5.0);
        float drops = smoothstep(0.0, 0.08, y1) * smoothstep(0.5, 0.08, y1) * step(0.45, h1) + 0.8 * smoothstep(0.0, 0.06, y2) * smoothstep(0.4, 0.06, y2) * step(0.55, h2);
        float along = (q.y - b.y) / bh;
        float mist = smoothstep(0.35, 1.0, along) * 0.16 * (0.7 + 0.3 * sin(q.x * 90.0 + time * 1.3));
        float floorSplash = smoothstep(b.w - bh * 0.1, b.w, q.y) * (0.5 + 0.5 * sin(q.x * 1400.0 + time * 18.0)) * 0.28;
        c.rgb += vec3(0.9, 0.96, 1.0) * (drops * 0.5 + mist + floorSplash) * rain * e;
      }
    }
  }
  if (jets > 0.004) {
    // water play (a splash pad by day): ground jets, switched off at night like every water feature
    float a = 0.0;
    if (nj > 0.5) a = max(a, jet(j0, q, time));
    if (nj > 1.5) a = max(a, jet(j1, q, time));
    if (nj > 2.5) a = max(a, jet(j2, q, time));
    if (nj > 3.5) a = max(a, jet(j3, q, time));
    c.rgb = mix(c.rgb, vec3(0.95, 0.98, 1.0), smoothstep(0.05, 0.9, a) * 0.86 * jets);
  }
  if (dimOn > 0.5) c.rgb *= mix(vec3(0.965, 0.99, 1.04), vec3(1.0), dim);   // lights on: natural warm white, a touch less orange
  if (dim > 0.004) {
    // lights switched off in an interior: the lamps' warmth goes, daylight stays, a cooler and darker room
    float lm = dot(c.rgb, vec3(0.299, 0.587, 0.114));
    vec3 off = vec3(lm) * 0.36 + c.rgb * 0.14;                 // neutral, no colour cast
    c.rgb = mix(c.rgb, off, dim);
  }
  if (night > 0.004) {
    // night mood, simulated from the day image: a moonlit grade, but the place is LIT: pool lights under the water, warm
    // light on the walls and paving, lamps and windows glowing, a starry sky above
    float lum = dot(c.rgb, vec3(0.299, 0.587, 0.114));
    if (lamps > 0.5) {
      // an interior at night: the room is lit and warm, only a little darker and a touch cooler in the shadows, no sky or water logic
      vec3 ni = c.rgb * vec3(0.80, 0.76, 0.74);
      ni = mix(ni, ni * vec3(1.0, 0.94, 0.88), smoothstep(0.5, 0.0, lum) * 0.5);
      c.rgb = mix(c.rgb, ni, night);
      gl_FragColor = vec4(c.rgb * fade, 1.0);
      return;
    }
    vec3 n = pow(c.rgb, vec3(1.08)) * vec3(0.42, 0.40, 0.42) + vec3(0.02, 0.016, 0.014);   // neutral dark, no blue wash: the light comes from the fittings
    float blu = smoothstep(0.02, 0.2, c.b - max(c.r, c.g) * 0.9);
    float sky = blu * smoothstep(0.52, 0.42, q.y) * smoothstep(0.35, 0.6, c.b);
    float h = fract(sin(dot(floor(q * vec2(1900.0, 950.0)), vec2(12.9898, 78.233))) * 43758.5453);
    float star = step(0.9972, h) * (0.55 + 0.45 * sin(time * 2.0 + h * 90.0));
    n *= mix(1.0, 0.30, sky);
    n += vec3(0.75, 0.82, 1.0) * star * sky * 0.8;
    n += vec3(0.05, 0.08, 0.16) * sky * smoothstep(0.3, 0.5, q.y);          // a faint glow at the horizon
    // pool and water lit from below: a turquoise glow that follows the surface
    float wat = blu * smoothstep(0.48, 0.56, q.y) * (1.0 - sky);
    vec3 pool = vec3(0.05, 0.62, 0.78) * (0.62 + 0.9 * lum);
    n = mix(n, pool, wat * 0.82);
    // walls, paving and planting catch warm light from low fittings
    float sat = (c.r - c.b) / (c.r + c.g + c.b + 0.05);
    float warm = smoothstep(0.05, 0.16, sat) * smoothstep(0.16, 0.42, lum) * (1.0 - wat) * (1.0 - sky);
    n = mix(n, c.rgb * vec3(1.0, 0.72, 0.46) * 0.95, warm * 0.85);
    // the place is lit after dark: warm fittings wash the surfaces that are not sky or water
    n += c.rgb * vec3(1.0, 0.8, 0.55) * 0.38 * (1.0 - sky) * (1.0 - wat);
    // bright points (lamps, windows, lit glass) keep their light and bloom a little
    float lamp = smoothstep(0.78, 0.96, lum) * (1.0 - wat) * (1.0 - sky);
    n = mix(n, c.rgb * vec3(1.0, 0.9, 0.7) * 1.08, lamp);
    if (lamps > 0.5) {
      // indoors the lamps stay lit: bright warm pixels keep their light
      float lp = smoothstep(0.74, 0.95, lum) * step(c.b, c.r);
      n = mix(n, c.rgb * vec3(1.0, 0.93, 0.8), lp);
    }
    c.rgb = mix(c.rgb, n, night);
  }
  gl_FragColor = vec4(c.rgb * fade, 1.0);
}`;

function sphere(seg = 72, rings = 36) {
  const pos = [], uv = [], idx = [];
  for (let r = 0; r <= rings; r++) {
    const vv = r / rings, pitch = (0.5 - vv) * Math.PI;
    for (let s = 0; s <= seg; s++) {
      const u = s / seg, yaw = (u - 0.5) * 2 * Math.PI;
      pos.push(Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), -Math.cos(pitch) * Math.cos(yaw));
      uv.push(u, vv);
    }
  }
  for (let r = 0; r < rings; r++) for (let s = 0; s < seg; s++) {
    const a = r * (seg + 1) + s, b = a + seg + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  return { pos: new Float32Array(pos), uv: new Float32Array(uv), idx: new Uint16Array(idx) };
}

export function supportsWebGL() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl') || c.getContext('experimental-webgl')); } catch (e) { return false; }
}

export function createPano(container, opts = {}) {
  const { src, lo = null, initial = {}, water = [], limits = {} } = opts;
  const FOV_MIN = limits.fovMin ?? 38, FOV_MAX = limits.fovMax ?? 108;
  const PITCH_MAX = limits.pitchMax ?? 85, PITCH_MIN = limits.pitchMin ?? -85;
  const YAW_EXT = limits.yawExtent > 0 && limits.yawExtent < 180 ? limits.yawExtent : 0;   // 0 = full turn allowed
  const el = h('div.viewer.viewer--pano', { tabindex: '0', role: 'application', 'aria-label': opts.label || '360° view. Drag to look around, scroll or pinch to zoom, arrow keys to turn.' });
  const canvas = h('canvas');
  el.append(canvas);
  container.append(el);

  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.preserve })
    || canvas.getContext('experimental-webgl');
  const view = { yaw: initial.yaw ?? 0, pitch: initial.pitch ?? 0, fov: clamp(initial.fov ?? 92, FOV_MIN, FOV_MAX) };
  const listeners = new Set();
  let W = 1, H = 1, dpr = 1, raf = 0, dirty = true, destroyed = false, interactive = true;
  let fade = 0, fadeTarget = 1;
  let tex = null, hasTex = false, isFull = false;
  let vel = { yaw: 0, pitch: 0 }, dragging = false, lastMove = performance.now(), idle = false, idleOn = !!opts.idleMotion;
  let anim = null, lastDraw = 0, idleDir = 1;
  let waterOn = true, night = 0, nightTarget = opts.night ? 1 : 0, rain = 0, rainTarget = 0, dim = 0, dimTarget = 0, dimUsed = false, rainBox = [0, 0, 0, 0], rainBox2 = [0, 0, 0, 0], nRain = 1;
  let jets = 0, jetsTarget = 0, jetList = [], lampsOn = !!opts.lamps;
  night = nightTarget;
  let resolveReady, resolveFull;
  const ready = new Promise(r => (resolveReady = r));
  const full = new Promise(r => (resolveFull = r));

  if (!gl) {
    // No WebGL: say so honestly and show the panorama flat instead of a broken frame.
    el.classList.add('viewer--nogl');
    el.append(h('img', { src: src, alt: opts.label || 'Panorama', style: { width: '100%', height: '100%', objectFit: 'cover' } }),
      h('p.viewer-note', '360° viewing needs WebGL, which this browser does not provide. The panorama is shown flat.'));
    resolveReady(false); resolveFull(false);
    const noop = () => {};
    return { el, kind: 'pano', ready, full, project: () => ({ x: 0, y: 0, visible: false }), getView: () => ({ ...view }), lookAt: async () => {}, onChange: () => noop, setInteractive: noop, setIdleMotion: noop, resize: noop, fadeTo: async () => {}, destroy() { el.remove(); } };
  }

  // --- program
  const sh = (type, s) => { const o = gl.createShader(type); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error('[pano] shader', gl.getShaderInfoLog(o)); return o; };
  let prog, loc = {}, buffers = null, mesh = sphere(), nBoxes = 0;
  function setup() {
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog); gl.useProgram(prog);
    for (const n of ['m', 't', 'time', 'fade', 'w0', 'w1', 'w2', 'nw', 'night', 'dim', 'dimOn', 'r0', 'r1', 'nr', 'rain', 'j0', 'j1', 'j2', 'j3', 'nj', 'jets', 'lamps']) loc[n] = gl.getUniformLocation(prog, n);
    const bp = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bp); gl.bufferData(gl.ARRAY_BUFFER, mesh.pos, gl.STATIC_DRAW);
    const ap = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(ap); gl.vertexAttribPointer(ap, 3, gl.FLOAT, false, 0, 0);
    const bu = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bu); gl.bufferData(gl.ARRAY_BUFFER, mesh.uv, gl.STATIC_DRAW);
    const au = gl.getAttribLocation(prog, 'uv'); gl.enableVertexAttribArray(au); gl.vertexAttribPointer(au, 2, gl.FLOAT, false, 0, 0);
    const bi = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bi); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.idx, gl.STATIC_DRAW);
    buffers = [bp, bu, bi];
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    // water regions in texture space: (u0, v0, u1, v1)
    const boxes = (water || []).slice(0, 3).map(b => [(b.yawFrom + 180) / 360, (90 - (b.pitchTo ?? 0)) / 180, (b.yawTo + 180) / 360, (90 - (b.pitchFrom ?? -60)) / 180]);
    nBoxes = boxes.length;
    gl.uniform1f(loc.nw, reducedMotion() || !waterOn ? 0 : nBoxes);
    ['w0', 'w1', 'w2'].forEach((n, i) => gl.uniform4fv(loc[n], boxes[i] || [0, 0, 0, 0]));
  }
  const pot = n => (n & (n - 1)) === 0;
  function upload(image) {
    if (destroyed || !image) return;
    const max = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), (navigator.deviceMemory && navigator.deviceMemory <= 2) ? 2048 : 4096);
    let source = image, w = image.naturalWidth || image.width, hh = image.naturalHeight || image.height;
    if (w > max || !pot(w) || !pot(hh)) {
      const tw = Math.min(max, 2 ** Math.round(Math.log2(Math.min(w, max)))), th = tw / 2;
      const c = document.createElement('canvas'); c.width = tw; c.height = th;
      c.getContext('2d').drawImage(image, 0, 0, tw, th); source = c; w = tw; hh = th;
    }
    if (!tex) tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source); } catch (e) { console.error('[pano] texture', e); return; }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const an = gl.getExtension('EXT_texture_filter_anisotropic');
    if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    hasTex = true; dirty = true;
  }

  // --- matrices
  function vfov() { const a = W / H; return a >= 1 ? 2 * Math.atan(Math.tan(view.fov * D2R / 2) / a) : view.fov * D2R; }
  /** Limited panoramas: keep the whole frame (its corners too) inside +/-YAW_EXT. Returns true when the yaw was held back. */
  function constrain() {
    if (!YAW_EXT) return false;
    const tv = Math.tan(vfov() / 2), th = tv * (W / H), cp = Math.cos(view.pitch * D2R), sp = Math.sin(view.pitch * D2R);
    let off = 0;                                   // widest yaw reached by a frame edge, from the view centre
    for (const ny of [-tv, 0, tv]) { const d = cp - sp * ny; off = Math.max(off, d > 1e-3 ? Math.atan2(th, d) / D2R : 90); }
    const lim = Math.max(0, YAW_EXT - off), y = clamp(view.yaw, -lim, lim);
    if (y === view.yaw) return false;
    view.yaw = y; return true;
  }
  function matrix() {
    const f = 1 / Math.tan(vfov() / 2), a = W / H, n = 0.1, fa = 10;
    const cy = Math.cos(view.yaw * D2R), sy = Math.sin(view.yaw * D2R), cp = Math.cos(view.pitch * D2R), sp = Math.sin(view.pitch * D2R);
    // view = Rx(-pitch) * Ry(yaw)   (world -> camera), column-major
    const r = [cy, -sp * sy, -cp * sy, 0, 0, cp, -sp, 0, sy, sp * cy, cp * cy, 0, 0, 0, 0, 1];
    const p = [f / a, 0, 0, 0, 0, f, 0, 0, 0, 0, (fa + n) / (n - fa), -1, 0, 0, 2 * fa * n / (n - fa), 0];
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let rr = 0; rr < 4; rr++) { let s = 0; for (let k = 0; k < 4; k++) s += p[k * 4 + rr] * r[c * 4 + k]; o[c * 4 + rr] = s; }
    return o;
  }
  /** World direction -> camera space. */
  function toCam(yaw, pitch) {
    const x = Math.cos(pitch * D2R) * Math.sin(yaw * D2R), y = Math.sin(pitch * D2R), z = -Math.cos(pitch * D2R) * Math.cos(yaw * D2R);
    const cy = Math.cos(view.yaw * D2R), sy = Math.sin(view.yaw * D2R), cp = Math.cos(view.pitch * D2R), sp = Math.sin(view.pitch * D2R);
    const x1 = cy * x + sy * z, z1 = -sy * x + cy * z;         // Ry(yaw)
    return [x1, cp * y + sp * z1, -sp * y + cp * z1];           // Rx(-pitch)
  }
  function project(p) {
    const [cx, cyy, cz] = toCam(p.yaw, p.pitch ?? 0);
    if (cz >= -1e-4) return { x: 0, y: 0, visible: false, behind: true };
    const t = Math.tan(vfov() / 2), nx = (cx / -cz) / (t * (W / H)), ny = (cyy / -cz) / t;
    return { x: (nx * 0.5 + 0.5) * W, y: (0.5 - ny * 0.5) * H, visible: Math.abs(nx) <= 1.06 && Math.abs(ny) <= 1.06, behind: false, nx, ny };
  }
  /** Screen point (container px) -> {yaw,pitch}. Used when authoring hotspots (dev aid) and for double-click zoom. */
  function unproject(sx, sy) {
    const t = Math.tan(vfov() / 2), nx = (sx / W * 2 - 1) * t * (W / H), ny = (1 - sy / H * 2) * t;
    const cp = Math.cos(view.pitch * D2R), sp = Math.sin(view.pitch * D2R), cy = Math.cos(view.yaw * D2R), sy2 = Math.sin(view.yaw * D2R);
    // camera ray (nx, ny, -1) back to world: inverse of Rx(-pitch) then inverse of Ry(yaw)
    const y1 = cp * ny + sp * 1, z1 = sp * ny - cp * 1;   // note: z = -1
    const x = cy * nx - sy2 * z1, z = sy2 * nx + cy * z1;
    const len = Math.hypot(x, y1, z);
    return { yaw: Math.atan2(x, -z) / D2R, pitch: Math.asin(y1 / len) / D2R };
  }

  // --- loop
  function emit() { for (const fn of listeners) fn(view); }
  function frame(now) {
    raf = 0;
    if (destroyed) return;
    let moving = false;
    if (anim) { moving = true; anim(now); }
    if (!dragging && (Math.abs(vel.yaw) > 0.002 || Math.abs(vel.pitch) > 0.002)) {
      view.yaw = wrap(view.yaw + vel.yaw); view.pitch = clamp(view.pitch + vel.pitch, PITCH_MIN, PITCH_MAX);
      vel.yaw *= 0.93; vel.pitch *= 0.9; moving = true;
    }
    idle = idleOn && interactive && !dragging && !anim && now - lastMove > 5200 && !reducedMotion();
    if (idle) { view.yaw = YAW_EXT ? view.yaw + 0.022 * idleDir : wrap(view.yaw + 0.022); moving = true; }
    if (constrain()) { vel.yaw = 0; if (idle) idleDir = -idleDir; }   // at the edge of a limited panorama: stop, and let the idle drift turn back
    if (fade !== fadeTarget) { fade = Math.abs(fadeTarget - fade) < 0.02 ? fadeTarget : lerp(fade, fadeTarget, 0.09); moving = true; }
    if (night !== nightTarget) { night = Math.abs(nightTarget - night) < 0.01 ? nightTarget : lerp(night, nightTarget, 0.06); moving = true; }
    if (dim !== dimTarget) { dim = Math.abs(dimTarget - dim) < 0.01 ? dimTarget : lerp(dim, dimTarget, 0.1); moving = true; }
    if (rain !== rainTarget) { rain = Math.abs(rainTarget - rain) < 0.01 ? rainTarget : lerp(rain, rainTarget, 0.08); moving = true; }
    if (jets !== jetsTarget) { jets = Math.abs(jetsTarget - jets) < 0.01 ? jetsTarget : lerp(jets, jetsTarget, 0.05); moving = true; }
    const animated = ((water && water.length && waterOn) || rain > 0.004 || jets > 0.004) && !reducedMotion();
    // water alone (nothing else moving) is drawn at ~30 fps to spare phones and laptops
    const waterOnly = animated && !dirty && !moving;
    if ((dirty || moving || (animated && (!waterOnly || now - lastDraw > 33))) && hasTex) {
      lastDraw = now;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(prog);
      gl.uniformMatrix4fv(loc.m, false, matrix());
      gl.uniform1f(loc.time, now / 1000); gl.uniform1f(loc.fade, fade);
      gl.uniform1f(loc.night, night); gl.uniform1f(loc.dim, dim); gl.uniform1f(loc.dimOn, dimUsed ? 1 : 0); gl.uniform1f(loc.rain, reducedMotion() ? 0 : rain); gl.uniform4fv(loc.r0, rainBox); gl.uniform4fv(loc.r1, rainBox2); gl.uniform1f(loc.nr, nRain);
      gl.uniform1f(loc.lamps, lampsOn ? 1 : 0); gl.uniform1f(loc.jets, reducedMotion() ? 0 : jets); gl.uniform1f(loc.nj, jetList.length); jetList.forEach((j, i) => gl.uniform4fv(loc['j' + i], j));
      gl.uniform1f(loc.nw, reducedMotion() || !waterOn ? 0 : nBoxes);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(loc.t, 0);
      gl.drawElements(gl.TRIANGLES, mesh.idx.length, gl.UNSIGNED_SHORT, 0);
      if (dirty || moving) emit();
      dirty = false;
    }
    if (moving || animated || idleOn) schedule();
  }
  const schedule = () => { if (!raf && !destroyed) raf = requestAnimationFrame(frame); };
  const touch = () => { lastMove = performance.now(); dirty = true; schedule(); };
  const wrap = y => ((y + 180) % 360 + 360) % 360 - 180;

  function resize() {
    const r = el.getBoundingClientRect();
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    dpr = Math.min(window.devicePixelRatio || 1, W * H > 1.6e6 ? 1.5 : 2);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    touch();
  }
  const ro = new ResizeObserver(resize); ro.observe(el);

  // --- input
  const ptrs = new Map(); let pinch0 = 0, fov0 = 0, lastXY = null, lastT = 0;
  const degPerPx = () => view.fov / Math.max(W, H);
  function down(e) {
    if (!interactive) return;
    el.setPointerCapture?.(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    cancelAnim();
    if (ptrs.size === 1) { dragging = true; lastXY = [e.clientX, e.clientY]; lastT = performance.now(); vel = { yaw: 0, pitch: 0 }; el.classList.add('is-dragging'); }
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a[0] - b[0], a[1] - b[1]); fov0 = view.fov; }
    touch();
  }
  function move(e) {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch0 > 0) view.fov = clamp(fov0 * pinch0 / d, FOV_MIN, FOV_MAX);
      touch(); return;
    }
    if (!dragging) return;
    const k = degPerPx(), dx = e.clientX - lastXY[0], dy = e.clientY - lastXY[1];
    const now = performance.now(), dt = Math.max(8, now - lastT);
    view.yaw = wrap(view.yaw - dx * k); view.pitch = clamp(view.pitch + dy * k, PITCH_MIN, PITCH_MAX);
    vel = { yaw: lerp(vel.yaw, -dx * k * (16 / dt), 0.5), pitch: lerp(vel.pitch, dy * k * (16 / dt), 0.5) };
    lastXY = [e.clientX, e.clientY]; lastT = now; touch();
  }
  function up(e) {
    ptrs.delete(e.pointerId);
    if (ptrs.size < 2) pinch0 = 0;
    if (ptrs.size === 0) { dragging = false; el.classList.remove('is-dragging'); if (performance.now() - lastT > 90) vel = { yaw: 0, pitch: 0 }; touch(); }
    else if (ptrs.size === 1) { lastXY = [...ptrs.values()][0]; lastT = performance.now(); }
  }
  function wheel(e) {
    if (!interactive) return;
    e.preventDefault(); cancelAnim();
    view.fov = clamp(view.fov * (1 + clamp(e.deltaY, -120, 120) * 0.0011), FOV_MIN, FOV_MAX); touch();
  }
  function key(e) {
    if (!interactive) return;
    const step = e.shiftKey ? 12 : 5;
    const map = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (map[e.key]) { e.preventDefault(); cancelAnim(); vel = { yaw: map[e.key][0] * 0.28, pitch: map[e.key][1] * 0.28 }; touch(); }
    else if (e.key === '+' || e.key === '=') { view.fov = clamp(view.fov - 6, FOV_MIN, FOV_MAX); touch(); }
    else if (e.key === '-' || e.key === '_') { view.fov = clamp(view.fov + 6, FOV_MIN, FOV_MAX); touch(); }
  }
  el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
  el.addEventListener('wheel', wheel, { passive: false }); el.addEventListener('keydown', key);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); hasTex = false; tex = null; });
  canvas.addEventListener('webglcontextrestored', () => { setup(); load(); });

  function cancelAnim() { if (anim) { anim = null; animDone?.(false); animDone = null; } }
  let animDone = null;
  /** Turn the camera. Takes the short way round. Resolves true when it arrived, false if interrupted. */
  function lookAt(target = {}, ms = 900) {
    cancelAnim(); vel = { yaw: 0, pitch: 0 };
    const from = { ...view };
    const to = { yaw: target.yaw ?? view.yaw, pitch: clamp(target.pitch ?? view.pitch, PITCH_MIN, PITCH_MAX), fov: clamp(target.fov ?? view.fov, FOV_MIN, FOV_MAX) };
    const dy = YAW_EXT ? to.yaw - from.yaw : wrap(to.yaw - from.yaw);   // a limited panorama never turns through its hidden edge
    if (ms <= 0 || reducedMotion()) { Object.assign(view, { yaw: wrap(from.yaw + dy), pitch: to.pitch, fov: to.fov }); touch(); return Promise.resolve(true); }
    return new Promise(res => {
      const t0 = performance.now(); animDone = res;
      anim = now => {
        const k = clamp((now - t0) / ms, 0, 1), e = ease(k);
        view.yaw = wrap(from.yaw + dy * e); view.pitch = lerp(from.pitch, to.pitch, e); view.fov = lerp(from.fov, to.fov, e);
        lastMove = now;
        if (k >= 1) { anim = null; animDone = null; res(true); }
      };
      schedule();
    });
  }

  async function load() {
    // low-resolution preview first (a few tens of KB), then the full image
    if (lo) loadImage(lo).then(im => { if (im && !isFull) { upload(im); schedule(); resolveReady(true); } });
    const im = await loadImage(src);
    if (destroyed) return;
    if (im) { isFull = true; upload(im); schedule(); el.classList.add('is-full'); resolveReady(true); resolveFull(true); }
    else { el.classList.add('viewer--failed'); el.append(h('p.viewer-note', 'This 360° image could not be loaded.')); resolveReady(false); resolveFull(false); }
  }

  setup(); resize(); load();

  return {
    el, kind: 'pano', ready, full, project, unproject,
    getView: () => ({ ...view }),
    setView(v) { cancelAnim(); Object.assign(view, { yaw: wrap(v.yaw ?? view.yaw), pitch: clamp(v.pitch ?? view.pitch, PITCH_MIN, PITCH_MAX), fov: clamp(v.fov ?? view.fov, FOV_MIN, FOV_MAX) }); touch(); },
    lookAt,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    setInteractive(v) { interactive = !!v; el.classList.toggle('is-locked', !interactive); },
    setIdleMotion(v) { idleOn = !!v; lastMove = performance.now(); schedule(); },
    /** The visitor is active (e.g. the pointer moves over a hotspot): hold the idle drift. */
    poke() { lastMove = performance.now(); },
    /** Night mood (a simulated grade of the day image). setNight(true|false, immediate) */
    /** Interior lights switched off (true) or on (false): the room goes cooler and darker. */
    setDim(v) { dimUsed = true; dimTarget = v ? 1 : 0; touch(); },
    setNight(v, immediate = false) { nightTarget = v ? 1 : 0; if (immediate) night = nightTarget; touch(); },
    /** Water shimmer on or off (water features are switched off at night). */
    setWater(v) { waterOn = !!v; touch(); },
    /** An interior whose lamps stay lit in the night mood. */
    setLamps(v) { lampsOn = !!v; touch(); },
    /** Falling water inside one region, or two (an array), each {yawFrom,yawTo,pitchFrom,pitchTo}; amount 0..1. */
    setRain(box, amount) {
      const uv = b => [(b.yawFrom + 180) / 360, (90 - b.pitchTo) / 180, (b.yawTo + 180) / 360, (90 - b.pitchFrom) / 180];
      const list = Array.isArray(box) ? box : box ? [box] : [];
      if (list[0]) { rainBox = uv(list[0]); rainBox2 = list[1] ? uv(list[1]) : rainBox; nRain = list[1] ? 2 : 1; }
      rainTarget = clamp(amount || 0, 0, 1); touch();
    },
    /** Ground jets of a water-play area: up to four of {yaw, pitch (the foot), height (degrees), phase}; amount 0..1. */
    setJets(list, amount) {
      if (list && list.length) jetList = list.slice(0, 4).map((j, i) => [(j.yaw + 180) / 360, (90 - j.pitch) / 180, (j.height || 5) / 180, j.phase ?? i * 0.37]);
      jetsTarget = jetList.length ? clamp(amount || 0, 0, 1) : 0; touch();
    },
    /** Brightness fade of the image itself (0..1), for scene transitions. */
    fadeTo(v, immediate = false) { fadeTarget = clamp(v, 0, 1); if (immediate) fade = fadeTarget; touch(); return new Promise(r => setTimeout(r, immediate ? 0 : 520)); },
    resize,
    destroy() {
      destroyed = true; cancelAnimationFrame(raf); ro.disconnect(); listeners.clear();
      try { if (tex) gl.deleteTexture(tex); buffers?.forEach(b => gl.deleteBuffer(b)); gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch (e) { /* ignore */ }
      el.remove();
    },
  };
}
