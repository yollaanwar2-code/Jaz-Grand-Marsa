// Live lagoon pool: real-time water in WebGL (refraction, caustics, ripples), day/night, optional sound.
(function () {
  const sec = document.getElementById('pool-live');
  if (!sec) return;
  const cv = sec.querySelector('canvas');
  const gl = cv.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) { sec.classList.add('no-gl'); return; }

  const VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  const FS = `precision highp float;
uniform vec2 R;uniform float T,N;uniform vec4 RP[10];
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y);}
float smin(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}
float pool(vec2 q){ // organic lagoon outline in stretched [-1,1] space
 vec2 d=abs(q-vec2(-.12,.05))-vec2(.62,.42);float a=length(max(d,0.))+min(max(d.x,d.y),0.)-.28;
 float b=length((q-vec2(.55,-.28))*vec2(1.,1.25))-.42;
 float c=length((q-vec2(-.62,-.38))*vec2(1.2,1.))-.3;
 return smin(smin(a,b,.25),c,.2);}
float H(vec2 p){ // water surface height
 float t=T, h=0.;
 h+=.012*sin(dot(p,vec2(5.1,2.3))+t*1.3)+.008*sin(dot(p,vec2(-3.7,6.2))+t*1.7)+.005*sin(dot(p,vec2(9.,-7.))+t*2.3);
 h+=.006*(ns(p*6.+vec2(t*.6,t*.4))-.5)+.003*(ns(p*14.-vec2(t*.9,-t*.5))-.5);
 for(int i=0;i<10;i++){vec4 r=RP[i];float age=t-r.z;if(r.w>0.&&age>0.&&age<6.){
  float d=length(p-r.xy),fr=age*.45;
  h+=r.w*.05*exp(-age*.9)*exp(-abs(d-fr)*9.)*sin(d*48.-age*22.)*smoothstep(fr+.08,fr-.02,d);}}
 return h;}
void main(){
 vec2 uv=gl_FragCoord.xy/R, p=(gl_FragCoord.xy-.5*R)/min(R.x,R.y)*1.6, q=uv*2.-1.;
 q.x*=mix(1.,.9,step(R.x,R.y));
 float sd=pool(q);
 vec3 sky=mix(vec3(.80,.88,.95),vec3(.05,.07,.12),N);
 vec3 col;
 // stone deck
 vec2 sl=p*vec2(3.2,4.4);vec2 sf=fract(sl+vec2(.5*step(1.,mod(floor(sl.y),2.)),0.));
 float jt=smoothstep(0.,.025,min(min(sf.x,1.-sf.x),min(sf.y,1.-sf.y)));
 vec3 deck=vec3(.86,.80,.70)*(.9+.12*ns(p*9.)+.06*h21(floor(sl)))*mix(.82,1.,jt);
 float sh=smoothstep(.55,.0,ns(p*1.3+vec2(T*.02,0.)))*.18; // soft palm/cloud shade
 deck*=1.-sh;
 vec3 deckN=deck*.24*vec3(.9,.8,.7);
 // warm uplights on the deck at night
 float up=0.;for(int i=0;i<6;i++){vec2 c=vec2(-1.5+float(i)*.6,.95*sign(float(i-3)+.5));up+=.05/(.03+dot(p-c,p-c));}
 deckN+=vec3(1.,.72,.42)*up*.45;
 deck=mix(deck,deckN,N);
 if(sd>0.){
  float cop=smoothstep(.052,.046,sd);
  vec3 coping=mix(vec3(.95,.92,.86),vec3(.30,.27,.24)+vec3(.1,.35,.4)*.6,N);
  col=mix(deck,coping,cop);
  col*=mix(1.,.8,smoothstep(.046,.052,sd)*smoothstep(.08,.052,sd)); // shadow line
 } else {
  float dep=smoothstep(0.,.55,-sd);
  float e=.004;float h0=H(p);
  vec3 n=normalize(vec3(-(H(p+vec2(e,0))-h0)/e,-(H(p+vec2(0,e))-h0)/e,1.));
  vec2 fp=p+n.xy*(.04+.1*dep);
  // mosaic floor
  vec2 m=fp*62.;vec2 mf=fract(m);float tg=smoothstep(0.,.1,min(min(mf.x,1.-mf.x),min(mf.y,1.-mf.y)));
  vec3 tile=mix(vec3(.62,.93,.90),vec3(.10,.55,.72),dep)*(.94+.1*h21(floor(m)));
  tile=mix(tile*.93,tile,tg);
  // caustics from surface curvature + layered pattern
  float lap=(H(p+vec2(e,0))+H(p-vec2(e,0))+H(p+vec2(0,e))+H(p-vec2(0,e))-4.*h0)/(e*e);
  vec2 cp=fp*7.;float ca=0.;
  for(int i=0;i<3;i++){float fi=float(i);vec2 w=cp*(1.+fi*.6)+vec2(sin(T*.5+fi),cos(T*.4-fi));
   ca+=pow(abs(sin(w.x+sin(w.y+T*.8))*sin(w.y+sin(w.x*1.3-T*.7))),.25);}
  ca=pow(max(1.-ca/3.+.18,0.),7.)*2.6+clamp(-lap*.004,0.,1.2);
  vec3 floorDay=tile*(.75+ca*.9*(1.-dep*.5));
  // night: underwater lights along the edge
  float lt=0.;for(int i=0;i<7;i++){float a=float(i)*.9+.4;vec2 c=vec2(cos(a)*1.05,sin(a)*.62);lt+=.035/(.012+dot(fp-c,fp-c));}
  vec3 floorNight=tile*vec3(.35,.9,1.)*(.2+lt*.4)+vec3(.2,.7,.8)*ca*.08*lt;
  vec3 fl=mix(floorDay,floorNight,N);
  vec3 absorb=mix(vec3(1.),vec3(.35,.75,.85),dep);
  fl*=mix(absorb,vec3(1.),N*.4);
  // edge shadow near the wall
  fl*=mix(.7,1.,smoothstep(0.,.07,-sd));
  vec3 v=vec3(0,0,1),l=normalize(vec3(.4,.6,.7));
  float fres=.04+.4*pow(1.-max(n.z,0.),2.);
  float spec=pow(max(dot(reflect(-l,n),v),0.),180.)*(1.-N);
  float sparkle=step(.985,h21(floor(p*300.)+floor(T*8.)))*spec*4.;
  col=mix(fl,sky,fres)+vec3(1.,.97,.9)*(spec*1.4+sparkle);
  col+=vec3(.6,.9,1.)*N*pow(max(dot(reflect(-normalize(vec3(-.3,.2,1.)),n),v),0.),60.)*.25; // moon glint
  col=mix(col,deck*.9,smoothstep(-.012,0.,sd));
 }
 col=pow(col,vec3(.95));
 float vg=1.-.35*dot(uv-.5,uv-.5);
 gl_FragColor=vec4(col*vg,1.);}`;

  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw gl.getShaderInfoLog(o); return o; };
  let pr;
  try {
    pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw gl.getProgramInfoLog(pr);
  } catch (e) { console.warn(e); sec.classList.add('no-gl'); return; }
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const la = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(la); gl.vertexAttribPointer(la, 2, gl.FLOAT, false, 0, 0);
  const U = n => gl.getUniformLocation(pr, n);
  const uR = U('R'), uT = U('T'), uN = U('N'), uRP = U('RP');

  const rp = new Float32Array(40); let ri = 0;
  let night = location.hash === '#pool-night' ? 1 : 0, nightTarget = night, t0 = performance.now(), visible = false, raf = 0;
  const now = () => (performance.now() - t0) / 1000;

  function size() {
    const dpr = Math.min(devicePixelRatio || 1, 1.5), w = cv.clientWidth, h = cv.clientHeight;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); gl.viewport(0, 0, cv.width, cv.height);
  }
  function drop(x, y, s) {
    const r = cv.getBoundingClientRect(), m = Math.min(r.width, r.height);
    rp.set([(x - r.left - r.width / 2) / m * 1.6, -(y - r.top - r.height / 2) / m * 1.6, now(), s], ri * 4);
    ri = (ri + 1) % 10; plink(s);
  }
  let last = 0, down = false;
  cv.addEventListener('pointerdown', e => { down = true; drop(e.clientX, e.clientY, 1); });
  cv.addEventListener('pointermove', e => { if (!down && e.pointerType !== 'mouse') return; const t = performance.now(); if (t - last > (down ? 70 : 220)) { last = t; drop(e.clientX, e.clientY, down ? .7 : .25); } });
  addEventListener('pointerup', () => down = false);

  function frame() {
    raf = 0; if (!visible) return;
    night += (nightTarget - night) * .04;
    gl.uniform2f(uR, cv.width, cv.height); gl.uniform1f(uT, now()); gl.uniform1f(uN, night); gl.uniform4fv(uRP, rp);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    raf = requestAnimationFrame(frame);
  }
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible && !raf) raf = requestAnimationFrame(frame); if (!visible) setAmb(false); else setAmb(soundOn); }, { rootMargin: '100px' }).observe(sec);
  new ResizeObserver(size).observe(cv); size();
  // a few ripples to start, so the water is alive on arrival
  setTimeout(() => { const r = cv.getBoundingClientRect(); [[.35, .45], [.62, .58]].forEach(([a, b], i) => setTimeout(() => drop(r.left + r.width * a, r.top + r.height * b, .8), i * 700)); }, 600);

  // day / night
  const bD = sec.querySelector('[data-mode=day]'), bN = sec.querySelector('[data-mode=night]'), bS = sec.querySelector('[data-sound]');
  const setMode = n => { nightTarget = n; bD.setAttribute('aria-pressed', !n); bN.setAttribute('aria-pressed', !!n); sec.classList.toggle('is-night', !!n); };
  if (night) setMode(1);
  bD.addEventListener('click', () => setMode(0)); bN.addEventListener('click', () => setMode(1));

  // sound: soft water ambience made in the browser (no file to download)
  let ac, amb, soundOn = false;
  function initAudio() {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    const len = ac.sampleRate * 4, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    let b = 0; for (let i = 0; i < len; i++) { b = (b + .02 * (Math.random() * 2 - 1)) / 1.02; d[i] = b * 3.5; }
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = .12; lg.gain.value = 300; lfo.connect(lg).connect(lp.frequency); lfo.start();
    amb = ac.createGain(); amb.gain.value = 0; src.connect(lp).connect(amb).connect(ac.destination); src.start();
  }
  function setAmb(on) { if (!amb) return; amb.gain.setTargetAtTime(on ? .5 : 0, ac.currentTime, .6); }
  function plink(s) {
    if (!soundOn || !ac) return;
    const o = ac.createOscillator(), g = ac.createGain(), f = 500 + Math.random() * 500;
    o.type = 'sine'; o.frequency.setValueAtTime(f, ac.currentTime); o.frequency.exponentialRampToValueAtTime(f * 2.2, ac.currentTime + .12);
    g.gain.setValueAtTime(.0001, ac.currentTime); g.gain.exponentialRampToValueAtTime(.08 * s, ac.currentTime + .01); g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + .25);
    o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + .3);
  }
  bS.addEventListener('click', () => { if (!ac) initAudio(); ac.resume(); soundOn = !soundOn; bS.setAttribute('aria-pressed', soundOn); setAmb(soundOn && visible); });
})();
