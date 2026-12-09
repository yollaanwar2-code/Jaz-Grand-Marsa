// Spatial ambient sound, synthesised in the browser with Web Audio. There are no audio files:
// no stock recordings, nothing to license, nothing to download. Each zone is a few layers of
// filtered noise, slow movement and sparse small events, mixed very low and cross-faded when the
// visitor moves from place to place. Nothing plays until the visitor switches sound on.
//
//   audio.toggle()        -> Promise<boolean>  (must be called from a click: browsers require it)
//   audio.setZone('pool') -> cross-fade to the ambience of a place
//   audio.setNight(true)  -> the same place after dark: water features are off, crickets and a low wind take over outdoors
//   audio.setFx('shower', true) -> a short-lived layer on top of the place (running shower), independent of the zone
//   audio.enabled, audio.zone
//
// Zones: sea, pool, piazza, garden, room, bathroom, restaurant, kitchen, rooftop, spa, site, staff,
// technical, none.

const FADE = 2.4;          // seconds, cross-fade between places
const MASTER = 0.34;

// layer: {noise:'white|pink|brown', filters:[[type,freq,Q]], gain, lfo:[[hz,depth]], pan}
// tone:  {tone:hz, gain, lfo}
// event: {every:[min,max] seconds, make(ctx, out, t)}
const clink = (lo, hi, level = 0.018) => (ctx, out, t) => {
  const o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  o.type = 'sine'; o.frequency.value = lo + Math.random() * (hi - lo);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level * (0.5 + Math.random() * 0.5), t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18 + Math.random() * 0.2);
  o.connect(g); if (p) { p.pan.value = Math.random() * 1.6 - 0.8; g.connect(p); p.connect(out); } else g.connect(out);
  o.start(t); o.stop(t + 0.5);
};
const drip = (ctx, out, t) => {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine'; const f = 900 + Math.random() * 900; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.9, t + 0.06);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.012, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.2);
};

// a cricket: a short run of thin high pulses, placed somewhere in the stereo field
const cricket = (ctx, out, t) => {
  const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null; if (p) { p.pan.value = Math.random() * 1.8 - 0.9; p.connect(out); }
  const f = 2900 + Math.random() * 500, n = 3 + Math.floor(Math.random() * 4), lvl = 0.006 + Math.random() * 0.006;
  for (let i = 0; i < n; i++) {
    const o = ctx.createOscillator(), g = ctx.createGain(), s = t + i * 0.062;
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(lvl, s + 0.008); g.gain.linearRampToValueAtTime(0, s + 0.034);
    o.connect(g); g.connect(p || out); o.start(s); o.stop(s + 0.05);
  }
};


// a bird: two or three quick rising and falling whistles
const bird = (ctx, out, t) => {
  const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null; if (p) { p.pan.value = Math.random() * 1.8 - 0.9; p.connect(out); }
  const base = 2200 + Math.random() * 1800, n = 2 + Math.floor(Math.random() * 3);
  for (let i = 0; i < n; i++) {
    const o = ctx.createOscillator(), g = ctx.createGain(), s = t + i * (0.11 + Math.random() * 0.05);
    o.type = 'sine'; o.frequency.setValueAtTime(base, s); o.frequency.exponentialRampToValueAtTime(base * (i % 2 ? 0.8 : 1.35), s + 0.09);
    g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.011, s + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, s + 0.11);
    o.connect(g); g.connect(p || out); o.start(s); o.stop(s + 0.14);
  }
};
// a car arriving on the drive: a low engine and tyre roll swelling and fading, panned across
const carPass = (ctx, out, t) => {
  const dur = 7 + Math.random() * 3;
  const src = ctx.createBufferSource(); src.buffer = noiseBuffer('brown'); src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 520; f.Q.value = 0.6;
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.14, t + dur * 0.45); g.gain.linearRampToValueAtTime(0, t + dur);
  const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  src.connect(f); f.connect(g);
  if (p) { p.pan.setValueAtTime(-0.8, t); p.pan.linearRampToValueAtTime(0.8, t + dur); g.connect(p); p.connect(out); } else g.connect(out);
  src.start(t, Math.random() * 4); src.stop(t + dur + 0.2);
};
// a footstep on gravel or tile: a short crunch of filtered noise
const step = (hi = 3200, level = 0.02) => (ctx, out, t) => {
  for (let i = 0; i < 2; i++) {
    const s = t + i * 0.52;
    const src = ctx.createBufferSource(); src.buffer = noiseBuffer('white');
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = hi * (0.7 + Math.random() * 0.4); f.Q.value = 0.8;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(level, s + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, s + 0.16);
    src.connect(f); f.connect(g); g.connect(out); src.start(s, Math.random() * 4); src.stop(s + 0.2);
  }
};
// a burst of laughter-like voices cannot be faked well: children are suggested by sudden splashes instead
const splashBurst = (ctx, out, t) => {
  const src = ctx.createBufferSource(); src.buffer = noiseBuffer('white');
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(2500, t); f.frequency.exponentialRampToValueAtTime(900, t + 0.5); f.Q.value = 0.7;
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
  src.connect(f); f.connect(g); g.connect(out); src.start(t, Math.random() * 4); src.stop(t + 0.8);
};

const ZONES = {
  sea: { level: 0.8, layers: [
    { noise: 'brown', filters: [['lowpass', 400, 0.4]], gain: 0.36, lfo: [[0.06, 0.36], [0.023, 0.2]] },          // first wave: the swell
    { noise: 'pink', filters: [['bandpass', 1100, 0.6]], gain: 0.12, lfo: [[0.06, 0.6]] },                         // second wave: the wash on the shore, rising and falling with the swell
    { noise: 'pink', filters: [['bandpass', 380, 0.5]], gain: 0.05, lfo: [[0.04, 0.5]], pan: -0.3 } ] },          // light wind
  pool: { level: 0.9, layers: [
    { noise: 'pink', filters: [['bandpass', 950, 0.9]], gain: 0.085, lfo: [[0.31, 0.55], [0.173, 0.35]] },        // water lapping
    { noise: 'white', filters: [['highpass', 4200, 0.5]], gain: 0.0054, lfo: [[0.23, 0.7]] },                        // small splashes of light
    { noise: 'brown', filters: [['lowpass', 260, 0.5]], gain: 0.2, lfo: [[0.04, 0.3]] },                            // open air
    { noise: 'pink', filters: [['bandpass', 2400, 0.7]], gain: 0.035, lfo: [[0.06, 0.85]], pan: 0.4 } ],        // palms
    events: [{ every: [6, 14], make: bird }, { every: [9, 22], make: splashBurst }, { every: [5, 11], make: clink(2000, 3200, 0.012) }] },
  piazza: { level: 0.9, layers: [
    { noise: 'white', filters: [['highpass', 1700, 0.5], ['lowpass', 7200, 0.5]], gain: 0.0225, lfo: [[0.37, 0.12]] }, // fountain
    { noise: 'pink', filters: [['bandpass', 620, 1.1]], gain: 0.07, lfo: [[0.53, 0.4], [0.21, 0.3]] },             // burble
    { noise: 'brown', filters: [['lowpass', 240, 0.5]], gain: 0.16 } ] },
  garden: { level: 0.85, layers: [
    { noise: 'pink', filters: [['bandpass', 2600, 0.8]], gain: 0.06, lfo: [[0.07, 0.9], [0.19, 0.3]], pan: -0.35 }, // palm fronds
    { noise: 'pink', filters: [['bandpass', 1500, 0.6]], gain: 0.03, lfo: [[0.05, 0.9]], pan: 0.45 },
    { noise: 'brown', filters: [['lowpass', 300, 0.5]], gain: 0.2, lfo: [[0.035, 0.35]] } ] },
  room: { level: 0.55, layers: [
    { noise: 'brown', filters: [['lowpass', 190, 0.5]], gain: 0.22 },                                                // air conditioning, far off
    { noise: 'white', filters: [['highpass', 5200, 0.5]], gain: 0.0016 } ] },
  bathroom: { level: 0.5, layers: [
    { noise: 'brown', filters: [['lowpass', 320, 0.7]], gain: 0.16 },
    { tone: 100, gain: 0.004 } ],
    events: [{ every: [7, 16], make: drip }] },
  restaurant: { level: 0.8, layers: [
    { noise: 'pink', filters: [['bandpass', 430, 0.9]], gain: 0.085, lfo: [[3.1, 0.1], [0.27, 0.35], [0.11, 0.3]] }, // room murmur
    { noise: 'pink', filters: [['bandpass', 1100, 1.2]], gain: 0.03, lfo: [[4.3, 0.12], [0.19, 0.5]], pan: 0.3 },
    { noise: 'brown', filters: [['lowpass', 200, 0.5]], gain: 0.12 } ],
    events: [{ every: [2.5, 7], make: clink(2100, 3600) }] },
  kitchen: { level: 0.8, layers: [
    { noise: 'brown', filters: [['lowpass', 230, 0.6]], gain: 0.3 },                                                // extraction
    { tone: 120, gain: 0.008 },
    { noise: 'white', filters: [['bandpass', 5200, 1.4]], gain: 0.0054, lfo: [[0.33, 0.9], [0.9, 0.3]] } ],          // pans
    events: [{ every: [3, 9], make: clink(1500, 2600, 0.014) }] },
  rooftop: { level: 0.85, layers: [
    { noise: 'pink', filters: [['bandpass', 560, 0.6]], gain: 0.13, lfo: [[0.06, 0.7], [0.021, 0.3]] },             // wind at height
    { noise: 'pink', filters: [['bandpass', 2100, 0.8]], gain: 0.02, lfo: [[0.09, 0.9]], pan: 0.4 },
    { noise: 'brown', filters: [['lowpass', 420, 0.4]], gain: 0.16, lfo: [[0.085, 0.4]] } ],                        // the sea, far
    events: [{ every: [6, 14], make: clink(2400, 3400, 0.008) }] },
  spa: { level: 0.7, layers: [
    { tone: 196, gain: 0.011, lfo: [[0.05, 0.5]] }, { tone: 293.66, gain: 0.008, lfo: [[0.037, 0.6]] }, { tone: 392.4, gain: 0.004, lfo: [[0.061, 0.7]] },
    { noise: 'white', filters: [['bandpass', 3400, 1.3]], gain: 0.0054, lfo: [[0.6, 0.5], [0.23, 0.4]] },             // a trickle of water
    { noise: 'brown', filters: [['lowpass', 220, 0.5]], gain: 0.1 } ],
    events: [{ every: [5, 12], make: drip }] },
  site: { level: 0.85, layers: [
    { noise: 'pink', filters: [['bandpass', 360, 0.5]], gain: 0.16, lfo: [[0.045, 0.75], [0.013, 0.3]] },           // open desert wind
    { noise: 'pink', filters: [['bandpass', 1300, 0.7]], gain: 0.025, lfo: [[0.07, 0.95]], pan: -0.4 },
    { noise: 'brown', filters: [['lowpass', 180, 0.5]], gain: 0.2 } ] },
  staff: { level: 0.8, layers: [
    { noise: 'pink', filters: [['bandpass', 330, 0.5]], gain: 0.15, lfo: [[0.04, 0.8]] },
    { noise: 'pink', filters: [['bandpass', 900, 1.5]], gain: 0.02, lfo: [[0.055, 0.95]], pan: 0.5 },               // wind through an open frame
    { noise: 'brown', filters: [['lowpass', 170, 0.5]], gain: 0.2 } ] },
  technical: { level: 0.6, layers: [
    { tone: 50, gain: 0.02 }, { tone: 100, gain: 0.008 }, { tone: 150, gain: 0.003 },
    { noise: 'brown', filters: [['lowpass', 160, 0.6]], gain: 0.22 },
    { noise: 'white', filters: [['bandpass', 2800, 2]], gain: 0.0027, lfo: [[0.11, 0.4]] } ] },
  // the splash pad running: fine spray, a light patter on the deck, open air
  splash: { level: 0.9, layers: [
    { noise: 'white', filters: [['highpass', 1500, 0.5], ['lowpass', 6500, 0.5]], gain: 0.028, lfo: [[0.9, 0.35], [0.23, 0.3]] },
    { noise: 'pink', filters: [['bandpass', 780, 1.0]], gain: 0.075, lfo: [[1.7, 0.3], [0.41, 0.35]], pan: 0.25 },
    { noise: 'brown', filters: [['lowpass', 260, 0.5]], gain: 0.18, lfo: [[0.04, 0.3]] } ] },
  // the hotel entrance: the drive, a fountain at the door, a car arriving, steps on gravel, birds in the palms
  entrance: { level: 0.95, layers: [
    { noise: 'pink', filters: [['bandpass', 330, 0.5]], gain: 0.1, lfo: [[0.05, 0.7]] },
    { noise: 'white', filters: [['highpass', 1800, 0.5], ['lowpass', 7000, 0.5]], gain: 0.016, lfo: [[0.4, 0.15]], pan: -0.4 },   // water at the door
    { noise: 'brown', filters: [['lowpass', 220, 0.5]], gain: 0.15 } ],
    events: [{ every: [14, 30], make: carPass }, { every: [9, 20], make: step(3400, 0.022) }, { every: [5, 12], make: bird }] },
  // the pool restroom pavilion: a shower hiss and tiled echo, drips, a fan
  showers: { level: 0.85, layers: [
    { noise: 'white', filters: [['highpass', 1500, 0.5], ['lowpass', 6200, 0.6]], gain: 0.012, lfo: [[0.5, 0.2]] },
    { noise: 'pink', filters: [['bandpass', 520, 1.1]], gain: 0.04, lfo: [[0.8, 0.2]] },
    { noise: 'brown', filters: [['lowpass', 260, 0.7]], gain: 0.13 } ],
    events: [{ every: [2.5, 6], make: drip }, { every: [14, 30], make: step(1800, 0.018) }] },
  // the towel kiosk and pool bar: glasses, ice, a low murmur, water beside it
  kiosk: { level: 0.9, layers: [
    { noise: 'pink', filters: [['bandpass', 520, 0.9]], gain: 0.06, lfo: [[2.7, 0.12], [0.31, 0.4]] },
    { noise: 'pink', filters: [['bandpass', 950, 0.9]], gain: 0.05, lfo: [[0.33, 0.55]] },
    { noise: 'brown', filters: [['lowpass', 250, 0.5]], gain: 0.16, lfo: [[0.04, 0.3]] } ],
    events: [{ every: [2, 6], make: clink(2200, 4200, 0.02) }, { every: [8, 18], make: bird }, { every: [12, 24], make: splashBurst }] },
  // the restaurant terrace: cutlery, plates, a low crowd, wind and the sea behind it
  terrace: { level: 0.9, layers: [
    { noise: 'pink', filters: [['bandpass', 450, 0.9]], gain: 0.07, lfo: [[3.0, 0.1], [0.27, 0.35]] },
    { noise: 'pink', filters: [['bandpass', 1300, 1.1]], gain: 0.026, lfo: [[4.1, 0.12], [0.19, 0.5]], pan: 0.35 },
    { noise: 'brown', filters: [['lowpass', 400, 0.4]], gain: 0.16, lfo: [[0.06, 0.4]] } ],
    events: [{ every: [1.6, 4.5], make: clink(2400, 4400, 0.02) }, { every: [10, 22], make: bird }] },
  // after dark, outdoors: water features are off; a low wind and crickets
  night: { level: 0.7, layers: [
    { noise: 'brown', filters: [['lowpass', 210, 0.5]], gain: 0.2, lfo: [[0.03, 0.4]] },
    { noise: 'pink', filters: [['bandpass', 1900, 0.7]], gain: 0.012, lfo: [[0.05, 0.9]], pan: -0.4 } ],
    events: [{ every: [0.5, 1.6], make: cricket }, { every: [1.1, 3.4], make: cricket }] },
  // the pool after dark: soft lapping of a lit pool, crickets in the planting
  'pool-night': { level: 0.75, layers: [
    { noise: 'pink', filters: [['bandpass', 900, 0.9]], gain: 0.055, lfo: [[0.27, 0.55]] },
    { noise: 'brown', filters: [['lowpass', 230, 0.5]], gain: 0.16, lfo: [[0.03, 0.4]] } ],
    events: [{ every: [0.6, 1.8], make: cricket }, { every: [8, 18], make: drip }] },
  'sea-night': { level: 0.75, layers: [
    { noise: 'brown', filters: [['lowpass', 360, 0.4]], gain: 0.34, lfo: [[0.05, 0.4], [0.021, 0.2]] },
    { noise: 'pink', filters: [['bandpass', 900, 0.6]], gain: 0.06, lfo: [[0.05, 0.6]] } ],
    events: [{ every: [1.4, 4.2], make: cricket }] },
  'rooftop-night': { level: 0.75, layers: [
    { noise: 'pink', filters: [['bandpass', 520, 0.6]], gain: 0.1, lfo: [[0.05, 0.7]] },
    { noise: 'brown', filters: [['lowpass', 380, 0.4]], gain: 0.15, lfo: [[0.07, 0.4]] } ],
    events: [{ every: [5, 12], make: clink(2400, 3400, 0.008) }, { every: [2, 5], make: cricket }] },
  none: { level: 0, layers: [] },
};
// what each outdoor place becomes after dark (indoor places keep their own ambience)
const NIGHT = { sea: 'sea-night', pool: 'pool-night', splash: 'pool-night', piazza: 'night', garden: 'night', site: 'night', staff: 'night', rooftop: 'rooftop-night', entrance: 'night', kiosk: 'pool-night', terrace: 'rooftop-night' };
const FX = {
  faucet: { level: 0.8, layers: [
    { noise: 'white', filters: [['highpass', 2200, 0.5], ['lowpass', 7200, 0.6]], gain: 0.05, lfo: [[0.6, 0.1]] },
    { noise: 'pink', filters: [['bandpass', 1100, 1.0]], gain: 0.045, lfo: [[2.4, 0.25]] } ] },
  shower: { level: 0.9, layers: [
    { noise: 'white', filters: [['highpass', 1100, 0.5], ['lowpass', 6800, 0.6]], gain: 0.085, lfo: [[0.7, 0.12]] },
    { noise: 'pink', filters: [['bandpass', 700, 0.9]], gain: 0.09, lfo: [[1.3, 0.2]] },
    { noise: 'white', filters: [['highpass', 3800, 0.5]], gain: 0.012, lfo: [[2.1, 0.4]] } ] },
  tv: { level: 0.7, layers: [
    { noise: 'pink', filters: [['bandpass', 900, 0.6], ['lowpass', 3200, 0.5]], gain: 0.03, lfo: [[3.1, 0.5]] },
    { tone: 60, gain: 0.012 } ] },
};
// one-shot sounds for touched objects: a door, a sliding door, a call button, a switch
const SHOTS = {
  door: (c, o, t) => {   // latch click, then a soft swing
    const src = c.createBufferSource(); src.buffer = noiseBuffer('brown'); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380;
    const g = c.createGain(); g.gain.setValueAtTime(0, t + 0.12); g.gain.linearRampToValueAtTime(0.12, t + 0.4); g.gain.linearRampToValueAtTime(0, t + 0.9);
    src.connect(f); f.connect(g); g.connect(o); src.start(t); src.stop(t + 1);
    for (const [dt, fr] of [[0, 260], [0.07, 180]]) { const x = c.createOscillator(), y = c.createGain(); x.type = 'square'; x.frequency.value = fr; y.gain.setValueAtTime(0.05, t + dt); y.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.06); x.connect(y); y.connect(o); x.start(t + dt); x.stop(t + dt + 0.08); }
  },
  slide: (c, o, t) => {  // a glass door rolling in its track
    const src = c.createBufferSource(); src.buffer = noiseBuffer('white'); const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(1400, t + 0.9); f.Q.value = 1.2;
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.1, t + 0.15); g.gain.linearRampToValueAtTime(0, t + 1.0);
    src.connect(f); f.connect(g); g.connect(o); src.start(t); src.stop(t + 1.1);
  },
  chime: (c, o, t) => {  // intercom / call button: two soft notes
    for (const [dt, fr] of [[0, 880], [0.22, 660]]) { const x = c.createOscillator(), y = c.createGain(); x.type = 'sine'; x.frequency.value = fr; y.gain.setValueAtTime(0, t + dt); y.gain.linearRampToValueAtTime(0.14, t + dt + 0.02); y.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.7); x.connect(y); y.connect(o); x.start(t + dt); x.stop(t + dt + 0.8); }
  },
  click: (c, o, t) => { const x = c.createOscillator(), y = c.createGain(); x.type = 'square'; x.frequency.value = 1400; y.gain.setValueAtTime(0.05, t); y.gain.exponentialRampToValueAtTime(0.0001, t + 0.04); x.connect(y); y.connect(o); x.start(t); x.stop(t + 0.05); },
};

let ctx = null, master = null, buffers = {}, active = null, enabled = false, zone = 'none', timers = new Set();
let night = false, playing = 'none';
const fxOn = {}, fxNodes = {};
const resolve = () => (night && NIGHT[zone]) || zone;

function noiseBuffer(kind) {
  if (buffers[kind]) return buffers[kind];
  const len = ctx.sampleRate * 6, buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'white') d[i] = w * 0.5;
      else if (kind === 'pink') { b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898; d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926; }
      else { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    }
    // make the loop seamless: cross-fade the last 0.25 s into the start
    const n = Math.floor(ctx.sampleRate * 0.25);
    for (let i = 0; i < n; i++) { const k = i / n; d[len - n + i] = d[len - n + i] * (1 - k) + d[i] * k; }
  }
  return (buffers[kind] = buf);
}

function build(name, table = ZONES, fade = FADE) {
  const spec = table[name] || ZONES.none;
  const out = ctx.createGain(); out.gain.value = 0; out.connect(master);
  const nodes = [], t = ctx.currentTime;
  for (const L of spec.layers) {
    let src;
    if (L.tone) { src = ctx.createOscillator(); src.type = 'sine'; src.frequency.value = L.tone; }
    else { src = ctx.createBufferSource(); src.buffer = noiseBuffer(L.noise); src.loop = true; src.playbackRate.value = 0.9 + Math.random() * 0.2; }
    let node = src;
    for (const [type, freq, q] of L.filters || []) { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q ?? 0.7; node.connect(f); node = f; }
    const g = ctx.createGain(); g.gain.value = L.gain; node.connect(g); node = g;
    for (const [hz, depth] of L.lfo || []) {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.frequency.value = hz * (0.9 + Math.random() * 0.2); og.gain.value = L.gain * depth * 0.5;
      o.connect(og); og.connect(g.gain); o.start(t, 0); nodes.push(o);
    }
    if (L.pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = L.pan; node.connect(p); node = p; }
    node.connect(out);
    if (L.tone) src.start(t); else src.start(t, Math.random() * 5);
    nodes.push(src);
  }
  const mine = new Set();
  for (const ev of spec.events || []) {
    const next = () => {
      const id = setTimeout(() => { mine.delete(id); timers.delete(id); if (!enabled || active?.out !== out) return; try { ev.make(ctx, out, ctx.currentTime + 0.02); } catch (e) { /* ignore */ } next(); }, (ev.every[0] + Math.random() * (ev.every[1] - ev.every[0])) * 1000);
      mine.add(id); timers.add(id);
    };
    next();
  }
  out.gain.linearRampToValueAtTime(spec.level, t + fade);
  return { out, nodes, timers: mine, name };
}
function release(z, fast) {
  if (!z) return;
  const t = ctx.currentTime, f = fast ? 0.4 : FADE;
  try { z.out.gain.cancelScheduledValues(t); z.out.gain.setValueAtTime(z.out.gain.value, t); z.out.gain.linearRampToValueAtTime(0, t + f); } catch (e) { /* ignore */ }
  z.timers.forEach(id => { clearTimeout(id); timers.delete(id); });
  setTimeout(() => { z.nodes.forEach(n => { try { n.stop(); } catch (e) { /* already stopped */ } }); try { z.out.disconnect(); } catch (e) { /* ignore */ } }, (f + 0.2) * 1000);
}

export const audio = {
  get enabled() { return enabled; },
  get zone() { return zone; },
  get zones() { return Object.keys(ZONES); },
  /** Switch sound on or off. Call from a user gesture. */
  async toggle(force) {
    const on = force ?? !enabled;
    if (on) {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) throw new Error('Web Audio is not available');
        ctx = new AC(); master = ctx.createGain(); master.gain.value = 0;
        // a gentle top cut and a little warmth: no hiss, nothing harsh
        const soft = ctx.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 7800; soft.Q.value = 0.5;
        const warm = ctx.createBiquadFilter(); warm.type = 'lowshelf'; warm.frequency.value = 220; warm.gain.value = 3;
        master.connect(soft); soft.connect(warm); warm.connect(ctx.destination);
      }
      if (ctx.state === 'suspended') await ctx.resume();
      enabled = true;
      master.gain.cancelScheduledValues(ctx.currentTime); master.gain.linearRampToValueAtTime(MASTER, ctx.currentTime + 0.8);
      playing = resolve(); active = build(playing);
      for (const k of Object.keys(fxOn)) if (fxOn[k] && !fxNodes[k]) fxNodes[k] = build(k, FX, 0.5);
    } else {
      enabled = false;
      if (ctx) { master.gain.cancelScheduledValues(ctx.currentTime); master.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.5); release(active, true); active = null; for (const k of Object.keys(fxNodes)) { release(fxNodes[k], true); delete fxNodes[k]; } setTimeout(() => { if (!enabled) ctx.suspend?.(); }, 900); }
    }
    return enabled;
  },
  /** Cross-fade to the ambience of a place. Safe to call at any time; silent until sound is on. */
  setZone(name) {
    name = ZONES[name] ? name : 'none';
    if (name === zone) return;
    zone = name;
    retune();
  },
  /** Day or night. Outdoors the ambience changes after dark; indoors it stays. */
  setNight(v) { v = !!v; if (v === night) return; night = v; retune(); },
  get night() { return night; },
  /** A short sound for a touched object, e.g. audio.shot('door'). Silent until sound is on. */
  shot(name) { if (!enabled || !ctx || !SHOTS[name]) return; try { SHOTS[name](ctx, master, ctx.currentTime + 0.01); } catch (e) { /* ignore */ } },
  /** A layer on top of the place, e.g. audio.setFx('shower', true). Silent until sound is on. */
  setFx(name, on) {
    if (!FX[name]) return; on = !!on;
    if (!!fxOn[name] === on) return; fxOn[name] = on;
    if (!enabled || !ctx) return;
    if (on) fxNodes[name] = build(name, FX, 0.5);
    else if (fxNodes[name]) { release(fxNodes[name], true); delete fxNodes[name]; }
  },
};
function retune() {
  const want = resolve();
  if (!enabled || !ctx || want === playing) { if (!enabled) playing = want; return; }
  playing = want; release(active); active = build(want);
}

// keep quiet when the page is in the background
document.addEventListener('visibilitychange', () => {
  if (!ctx || !enabled) return;
  const t = ctx.currentTime; master.gain.cancelScheduledValues(t);
  master.gain.linearRampToValueAtTime(document.hidden ? 0 : MASTER, t + 0.6);
});
