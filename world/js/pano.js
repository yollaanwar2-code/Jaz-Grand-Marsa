// 360° equirectangular viewer (WebGL) and Still viewer (photo / drawing with zoom and pan).
// Both place hotspots: pano by yaw/pitch degrees, still by x/y percent of the image.
import { h, clamp } from './ui.js';

const D2R = Math.PI / 180;

function hotspotEl(hs, onClick, cls) {
  const el = h('button', { class: `hs ${hs.type || 'move'} ${cls || ''}`, 'aria-label': hs.label || 'Hotspot', title: hs.label || '' },
    h('span', { class: 'ring' }), hs.label ? h('span', { class: 'lab' }, hs.label) : null);
  el.addEventListener('click', e => { e.stopPropagation(); onClick && onClick(hs, el); });
  return el;
}

export class Pano {
  constructor(box, opts = {}) {
    this.box = box; this.opts = opts;
    this.yaw = 0; this.pitch = 0; this.fov = 80 * D2R; this.vy = 0; this.vp = 0;
    this.hs = []; this.hsEls = []; this.dirty = true; this.dead = false; this.tex = null; this.ready = false;
    this.canvas = h('canvas', { 'aria-label': '360° view. Drag to look around.', tabindex: 0 });
    this.layer = h('div', { class: 'hs-layer' });
    box.append(this.canvas, this.layer);
    const gl = this.gl = this.canvas.getContext('webgl', { antialias: false, alpha: false }) || this.canvas.getContext('experimental-webgl');
    if (!gl) { this.noGL = true; return; }
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
    const p = this.prog = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, 'attribute vec2 a;varying vec2 v;void main(){v=a;gl_Position=vec4(a,0.,1.);}'));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER,
      'precision highp float;varying vec2 v;uniform sampler2D t;uniform vec3 u;uniform float asp;' +
      'void main(){float f=tan(u.z*.5);vec3 d=normalize(vec3(v.x*f*asp,v.y*f,1.));' +
      'float cp=cos(u.y),sp=sin(u.y);d=vec3(d.x,d.y*cp+d.z*sp,-d.y*sp+d.z*cp);' +
      'float cl=cos(u.x),sl=sin(u.x);d=vec3(d.x*cl+d.z*sl,d.y,-d.x*sl+d.z*cl);' +
      'vec2 uv=vec2(.5+atan(d.x,d.z)/6.2831853,.5-asin(clamp(d.y,-1.,1.))/3.14159265);gl_FragColor=texture2D(t,uv);}'));
    gl.linkProgram(p); gl.useProgram(p);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.uU = gl.getUniformLocation(p, 'u'); this.uA = gl.getUniformLocation(p, 'asp');
    this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    this._bind(); this._ro = new ResizeObserver(() => { this.dirty = true; }); this._ro.observe(box);
    const loop = () => { if (this.dead) return; this._frame(); this.raf = requestAnimationFrame(loop); };
    this.raf = requestAnimationFrame(loop);
  }

  _bind() {
    const c = this.canvas, P = new Map(); let pd = 0, last = null, moved = 0;
    c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); P.set(e.pointerId, e); last = e; moved = 0; this.vy = this.vp = 0; this.opts.onInteract && this.opts.onInteract(); });
    c.addEventListener('pointermove', e => {
      if (!P.has(e.pointerId)) return; P.set(e.pointerId, e);
      if (P.size === 2) { const [a, b] = [...P.values()]; const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); if (pd) this._zoom(pd / d); pd = d; return; }
      const H = c.clientHeight || 1, k = this.fov / H;
      const dx = e.clientX - last.clientX, dy = e.clientY - last.clientY; last = e; moved += Math.abs(dx) + Math.abs(dy);
      this.yaw -= dx * k; this.pitch = clamp(this.pitch + dy * k, -85 * D2R, 85 * D2R); this.vy = -dx * k; this.vp = dy * k; this.dirty = true;
    });
    const up = e => { P.delete(e.pointerId); pd = 0; };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', e => { e.preventDefault(); this._zoom(e.deltaY > 0 ? 1.08 : .92); }, { passive: false });
    this._key = e => {
      if (e.target.closest && e.target.closest('input,textarea')) return;
      const s = this.fov * .06;
      if (e.key === 'ArrowLeft') { this.yaw -= s; this.dirty = true; } else if (e.key === 'ArrowRight') { this.yaw += s; this.dirty = true; }
      else if (e.key === 'ArrowUp') { this.pitch = clamp(this.pitch + s, -85 * D2R, 85 * D2R); this.dirty = true; }
      else if (e.key === 'ArrowDown') { this.pitch = clamp(this.pitch - s, -85 * D2R, 85 * D2R); this.dirty = true; }
      else if (e.key === '+' || e.key === '=') this._zoom(.92); else if (e.key === '-') this._zoom(1.08);
    };
    addEventListener('keydown', this._key);
  }
  _zoom(f) { this.fov = clamp(this.fov * f, 38 * D2R, 100 * D2R); this.dirty = true; }

  load(url, look = {}) {
    return new Promise((res, rej) => {
      this.ready = false;
      const im = new Image(); im.decoding = 'async';
      im.onload = () => {
        if (this.dead) return res(false);
        if (this.noGL) { this._fallback(url); this._look(look); this.ready = true; return res(true); }
        const gl = this.gl; let src = im;
        if (im.width > this.maxTex) { const cv = document.createElement('canvas'); cv.width = this.maxTex; cv.height = this.maxTex / 2; cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); src = cv; }
        if (this.tex) gl.deleteTexture(this.tex);
        const t = this.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src);
        const pot = n => (n & (n - 1)) === 0;
        if (pot(src.width) && pot(src.height)) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); }
        else { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); }
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        this._look(look); this.ready = true; this.dirty = true; res(true);
      };
      im.onerror = () => rej(new Error('Image failed: ' + url));
      im.src = url;
    });
  }
  _look(l) { this.yaw = (l.yaw || 0) * D2R; this.pitch = (l.pitch || 0) * D2R; this.fov = (l.fov || 80) * D2R; this.vy = this.vp = 0; this.dirty = true; }
  lookAt(yaw, pitch) { this.yaw = yaw * D2R; this.pitch = pitch * D2R; this.dirty = true; }
  _fallback(url) {
    this.canvas.style.display = 'none';
    this.box.prepend(h('div', { class: 'still' }, h('img', { src: url, style: { width: '100%', height: '100%', objectFit: 'cover', position: 'static' }, alt: '' })));
  }

  setHotspots(list, onClick) {
    this.hsEls.forEach(e => e.el.remove()); this.hsEls = [];
    this.hs = list || [];
    for (const hs of this.hs) {
      if (hs.yaw == null) continue;
      const el = hotspotEl(hs, onClick); this.layer.append(el);
      const y = hs.yaw * D2R, p = (hs.pitch || 0) * D2R;
      this.hsEls.push({ hs, el, d: [Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)] });
    }
    this.dirty = true;
  }

  _frame() {
    if (Math.abs(this.vy) > 1e-5 || Math.abs(this.vp) > 1e-5) {
      this.yaw += this.vy; this.pitch = clamp(this.pitch + this.vp, -85 * D2R, 85 * D2R);
      this.vy *= .93; this.vp *= .93; this.dirty = true;
    }
    if (!this.dirty) return; this.dirty = false;
    const c = this.canvas, dpr = Math.min(devicePixelRatio || 1, 2), W = c.clientWidth, H = c.clientHeight;
    if (!W || !H) return;
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    if (this.gl && this.tex) {
      const gl = this.gl; gl.viewport(0, 0, c.width, c.height);
      gl.uniform3f(this.uU, this.yaw, this.pitch, this.fov); gl.uniform1f(this.uA, W / H);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    // hotspots
    const f = Math.tan(this.fov / 2), asp = W / H, cl = Math.cos(this.yaw), sl = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    for (const o of this.hsEls) {
      const [dx, dy, dz] = o.d;
      const c1x = dx * cl - dz * sl, c1z = dx * sl + dz * cl, c1y = dy;
      const cx = c1x, cy = c1y * cp - c1z * sp, cz = c1y * sp + c1z * cp;
      if (cz <= .05) { o.el.style.display = 'none'; continue; }
      const nx = cx / (cz * f * asp), ny = cy / (cz * f);
      if (Math.abs(nx) > 1.1 || Math.abs(ny) > 1.1) { o.el.style.display = 'none'; continue; }
      o.el.style.display = ''; o.el.style.left = ((nx * .5 + .5) * W) + 'px'; o.el.style.top = ((.5 - ny * .5) * H) + 'px';
    }
    this.opts.onLook && this.opts.onLook(this.yaw / D2R, this.pitch / D2R);
  }

  destroy() {
    this.dead = true; cancelAnimationFrame(this.raf); removeEventListener('keydown', this._key); this._ro && this._ro.disconnect();
    if (this.gl && this.tex) this.gl.deleteTexture(this.tex);
    this.canvas.remove(); this.layer.remove();
  }
}

export class Still {
  constructor(box, opts = {}) {
    this.box = box; this.opts = opts; this.fit = opts.fit || 'cover'; this.z = 1; this.tx = 0; this.ty = 0; this.iw = 0; this.ih = 0; this.dead = false; this.hsEls = [];
    this.wrap = h('div', { class: 'still' + (this.fit === 'contain' ? ' paper' : '') });
    this.img = h('img', { alt: opts.alt || '', draggable: 'false' });
    this.layer = h('div', { class: 'hs-layer' });
    this.wrap.append(this.img); box.append(this.wrap, this.layer);
    this._ro = new ResizeObserver(() => this.layout()); this._ro.observe(box);
    const P = new Map(); let last = null, pd = 0;
    const w = this.wrap;
    w.style.touchAction = 'none'; w.style.cursor = 'grab';
    w.addEventListener('pointerdown', e => { w.setPointerCapture(e.pointerId); P.set(e.pointerId, e); last = e; });
    w.addEventListener('pointermove', e => {
      if (!P.has(e.pointerId)) return; P.set(e.pointerId, e);
      if (P.size === 2) { const [a, b] = [...P.values()]; const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); if (pd) this.zoom(d / pd, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2); pd = d; return; }
      this.tx += e.clientX - last.clientX; this.ty += e.clientY - last.clientY; last = e; this.layout();
    });
    const up = e => { P.delete(e.pointerId); pd = 0; };
    w.addEventListener('pointerup', up); w.addEventListener('pointercancel', up);
    w.addEventListener('wheel', e => { e.preventDefault(); this.zoom(e.deltaY < 0 ? 1.12 : .89, e.clientX, e.clientY); }, { passive: false });
  }
  load(url) {
    return new Promise((res, rej) => {
      this.img.onload = () => { this.iw = this.img.naturalWidth; this.ih = this.img.naturalHeight; this.z = 1; this.tx = this.ty = 0; this.layout(true); res(true); };
      this.img.onerror = () => rej(new Error('Image failed: ' + url));
      this.img.src = url;
    });
  }
  base() { const W = this.box.clientWidth, H = this.box.clientHeight; return this.fit === 'contain' ? Math.min(W / this.iw, H / this.ih) : Math.max(W / this.iw, H / this.ih); }
  zoom(f, cx, cy) {
    const r = this.box.getBoundingClientRect(), s0 = this.base(), z0 = this.z, z1 = clamp(z0 * f, 1, 5);
    if (z1 === z0) return; const px = cx - r.left, py = cy - r.top;
    this.tx = px - (px - this.tx) * (z1 / z0); this.ty = py - (py - this.ty) * (z1 / z0); this.z = z1; this.layout();
  }
  layout(center) {
    if (!this.iw) return; const W = this.box.clientWidth, H = this.box.clientHeight, s = this.base() * this.z, w = s * this.iw, hh = s * this.ih;
    const lim = (v, view, size) => size <= view ? (view - size) / 2 : clamp(v, view - size, 0);
    if (center && this.z === 1) { this.tx = (W - w) / 2; this.ty = (H - hh) / 2; }
    this.tx = lim(this.tx, W, w); this.ty = lim(this.ty, H, hh);
    this.img.style.transform = `translate(${this.tx}px,${this.ty}px) scale(${s})`;
    this.s = s; this.place();
  }
  setHotspots(list, onClick) {
    this.hsEls.forEach(e => e.el.remove()); this.hsEls = [];
    for (const hs of list || []) {
      if (hs.x == null) continue;
      const el = hotspotEl(hs, onClick, 'show'); this.layer.append(el); this.hsEls.push({ hs, el });
    }
    this.place();
  }
  place() {
    if (!this.iw) return;
    for (const o of this.hsEls) {
      o.el.style.left = (this.tx + this.s * this.iw * o.hs.x / 100) + 'px';
      o.el.style.top = (this.ty + this.s * this.ih * o.hs.y / 100) + 'px';
    }
  }
  destroy() { this.dead = true; this._ro && this._ro.disconnect(); this.wrap.remove(); this.layer.remove(); }
}
