// First-person walking on a plain test ground (tracker item EX-01). Plain WebGL, no library, like pano.js.
//
// What it does: the visitor walks forward and back, strafes, turns, looks up and down, and changes eye height.
// What it does not do: there is no project geometry here. The ground is a metre grid with a 10 m line; nothing
// in it is a building, wall, route or level. Walls and collision are EX-02. Touch walking is EX-03.
//
// Controls. The keys work only while the canvas has focus, so click the view first. Ctrl, Cmd and Alt
// combinations belong to the browser and are left alone.
//   W / S         walk forward / back            (Shift to run)
//   A / D         strafe left / right
//   ← / →         turn left / right
//   ↑ / ↓         look up / down
//   Q / E         eye height down / up           (a reference height, not a project value)
//   drag          turn (left and right) and look (up and down), with the mouse or one finger
//
// Coordinates: metres on the ground. x runs east-west (+x east), z runs north-south (-z north).
// Heading 0 faces -z (north) and grows to the right. Pitch is radians, positive up.
// The HUD element gets data-x, data-z, data-heading, data-look and data-eye, which the browser tests read.

const WALK = 1.4;            // m/s, a normal walking pace
const RUN = 3.2;             // m/s with Shift
const TURN = Math.PI / 2;    // rad/s with ← or →
const LOOK = Math.PI / 3;    // rad/s with ↑ or ↓
const DRAG = 0.25 * Math.PI / 180;  // rad per pixel of mouse or finger drag
const PITCH_MAX = 85 * Math.PI / 180;
const EYE_DEFAULT = 1.6;     // m, a reference standing eye height
const EYE_MIN = 0.6;
const EYE_MAX = 1.8;
const EYE_RATE = 0.5;        // m/s with Q or E
const FOV = 65 * Math.PI / 180;
const BOUND = 150;           // the walk stops 150 m from the centre of the ground
const GROUND = 400;          // the ground is drawn to 400 m from the centre, so its edge is at least 250 m from any walk position
const KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ShiftLeft', 'ShiftRight',
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

const VS = `
attribute vec3 aPos;
uniform mat4 uVP;
varying vec3 vPos;
void main() { vPos = aPos; gl_Position = uVP * vec4(aPos, 1.0); }`;

const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec3 vPos;
uniform vec3 uEye;
// Distance in metres from a grid line of the given spacing, with a line width that grows with distance
// so far lines do not shimmer.
float grid(vec2 p, float spacing, float width) {
  vec2 c = abs(fract(p / spacing - 0.5) - 0.5) * spacing;
  return 1.0 - smoothstep(0.0, width, min(c.x, c.y));
}
void main() {
  vec2 p = vPos.xz;
  float d = length(p - uEye.xz);
  float minor = grid(p, 1.0, 0.012 + d * 0.0012);
  float major = grid(p, 10.0, 0.05 + d * 0.004);
  vec3 col = vec3(0.105, 0.105, 0.098);
  col = mix(col, vec3(0.27, 0.27, 0.26), minor * 0.9);
  col = mix(col, vec3(0.52, 0.52, 0.50), major);
  // Fog fades to the background colour from 40 m and is complete from 160 m, which is inside the 250 m
  // minimum distance to the ground edge, so the edge is never seen.
  col = mix(col, vec3(0.06, 0.06, 0.055), smoothstep(40.0, 160.0, d));
  gl_FragColor = vec4(col, 1.0);
}`;

// ---- small matrix helpers, column-major as WebGL expects ----
function perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
}

function lookAt(e, c, up) {
  let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2];
  let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return new Float32Array([
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1,
  ]);
}

function mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
  return sh;
}

// Returns null when the browser has no WebGL, so the page can say so instead of failing.
// Otherwise returns { destroy(), state() }.
export function createWalk(canvas, hud = {}) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: false })
    || canvas.getContext('experimental-webgl');
  if (!gl) return null;

  // The GPU program and buffers. They are built again if the browser drops the context and restores it.
  let uVP = null, uEye = null;
  function setupGL() {
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -GROUND, 0, -GROUND, GROUND, 0, -GROUND, -GROUND, 0, GROUND,
      -GROUND, 0, GROUND, GROUND, 0, -GROUND, GROUND, 0, GROUND,
    ]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);
    uVP = gl.getUniformLocation(prog, 'uVP');
    uEye = gl.getUniformLocation(prog, 'uEye');
    gl.clearColor(0.06, 0.06, 0.055, 1);
    gl.enable(gl.DEPTH_TEST);
  }
  setupGL();

  // Position: x, z on the ground, heading (yaw) in radians, pitch in radians, eye height in metres.
  const s = { x: 0, z: 0, yaw: 0, pitch: 0, eye: EYE_DEFAULT };
  const keys = new Set();
  let drag = null, raf = 0, last = 0, hudAt = 0, lastDpr = 0, lost = false, destroyed = false;

  function resize() {
    const r = canvas.getBoundingClientRect();
    const dpi = window.devicePixelRatio || 1;
    lastDpr = dpi;
    const dpr = Math.min(dpi, 2);
    const w = Math.max(1, Math.round(r.width * dpr)), hgt = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== w || canvas.height !== hgt) { canvas.width = w; canvas.height = hgt; }
    gl.viewport(0, 0, w, hgt);
  }
  const ro = new ResizeObserver(() => resize());
  ro.observe(canvas);
  resize();

  function step(dt) {
    const k = c => (keys.has(c) ? 1 : 0);
    const turn = k('ArrowRight') - k('ArrowLeft');
    const look = k('ArrowUp') - k('ArrowDown');
    const fwd = k('KeyW') - k('KeyS');
    const side = k('KeyD') - k('KeyA');
    const eyeIn = k('KeyE') - k('KeyQ');
    const run = keys.has('ShiftLeft') || keys.has('ShiftRight');

    s.yaw += turn * TURN * dt;
    s.pitch = clamp(s.pitch + look * LOOK * dt, -PITCH_MAX, PITCH_MAX);
    s.eye = clamp(s.eye + eyeIn * EYE_RATE * dt, EYE_MIN, EYE_MAX);

    if (fwd || side) {
      // Forward on the ground is (sin yaw, -cos yaw); right is (cos yaw, sin yaw). A diagonal is not faster.
      const len = Math.hypot(fwd, side);
      const f = fwd / len, r = side / len;
      const speed = (run ? RUN : WALK) * dt;
      const sn = Math.sin(s.yaw), cs = Math.cos(s.yaw);
      s.x = clamp(s.x + (sn * f + cs * r) * speed, -BOUND, BOUND);
      s.z = clamp(s.z + (-cs * f + sn * r) * speed, -BOUND, BOUND);
    }
  }

  function draw() {
    const P = perspective(FOV, canvas.width / canvas.height, 0.05, 600);
    const cp = Math.cos(s.pitch);
    const eye = [s.x, s.eye, s.z];
    const centre = [s.x + Math.sin(s.yaw) * cp, s.eye + Math.sin(s.pitch), s.z - Math.cos(s.yaw) * cp];
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(uVP, false, mul(P, lookAt(eye, centre, [0, 1, 0])));
    gl.uniform3f(uEye, s.x, s.eye, s.z);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  const fmt1 = v => (Math.abs(v) < 0.05 ? 0 : v).toFixed(1);   // never "-0.0"
  function showHud() {
    const heading = Math.round(((s.yaw * 180 / Math.PI) % 360 + 360) % 360) % 360;   // whole degrees, never 360
    const pitchDeg = s.pitch * 180 / Math.PI;
    const look = Math.round(pitchDeg) || 0;
    const values = {
      x: fmt1(s.x), z: fmt1(s.z), heading: String(heading), look: String(look), eye: s.eye.toFixed(2),
    };
    if (hud.root) for (const [k, v] of Object.entries(values)) hud.root.dataset[k] = v;
    if (hud.pos) hud.pos.textContent = `x ${values.x} m, z ${values.z} m`;
    if (hud.heading) hud.heading.textContent = `${heading}° ${COMPASS[Math.round(heading / 45) % 8]}`;
    if (hud.look) hud.look.textContent = Math.abs(pitchDeg) < 0.5 ? 'level' : `${Math.abs(look)}° ${pitchDeg > 0 ? 'up' : 'down'}`;
    if (hud.eye) hud.eye.textContent = `${values.eye} m`;
  }

  function frame(t) {
    raf = 0;
    if (destroyed || lost) return;
    // A move to a screen with another pixel density changes the drawing buffer size.
    if ((window.devicePixelRatio || 1) !== lastDpr) resize();
    const dt = last ? Math.min(0.05, (t - last) / 1000) : 0;
    last = t;
    step(dt);
    draw();
    if (t - hudAt > 100) { hudAt = t; showHud(); }
    raf = requestAnimationFrame(frame);
  }

  // If the browser drops the GPU context, stop drawing. When it is restored, rebuild the GPU objects and carry on.
  const onLost = e => {
    e.preventDefault();
    lost = true;
    cancelAnimationFrame(raf);
    raf = 0;
  };
  const onRestored = () => {
    lost = false;
    setupGL();
    resize();
    last = 0;
    if (!destroyed) raf = requestAnimationFrame(frame);
  };

  // ---- input ----
  // Keys count only while the canvas has focus, so the rest of the page keeps its own keys.
  // A Ctrl, Cmd or Alt combination belongs to the browser: it clears the held keys and is otherwise left alone.
  const onKeyDown = e => {
    if (document.activeElement !== canvas) return;
    if (e.ctrlKey || e.metaKey || e.altKey) { keys.clear(); return; }
    if (!KEYS.has(e.code)) return;
    keys.add(e.code);
    e.preventDefault();   // the arrows must not scroll the page while the view is being walked
  };
  const onKeyUp = e => keys.delete(e.code);
  const clearKeys = () => keys.clear();

  const onDown = e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (drag) return;     // a second finger does not take the look from the first
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* not every browser allows it */ }
    canvas.focus({ preventScroll: true });
  };
  const onMove = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY;
    s.yaw += dx * DRAG;
    s.pitch = clamp(s.pitch - dy * DRAG, -PITCH_MAX, PITCH_MAX);
  };
  const onUp = e => { if (drag && e.pointerId === drag.id) drag = null; };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', clearKeys);
  canvas.addEventListener('blur', clearKeys);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  raf = requestAnimationFrame(frame);

  return {
    state: () => ({ ...s }),
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearKeys);
      canvas.removeEventListener('blur', clearKeys);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
