// Walk test (EX-01): headless browser checks for world/js/engine/walk.js and the #/walk page.
// Needs the site served at http://localhost:8765 (node tools/serve.js). Usage: node tools/qa-walk.cjs <output dir>
const { chromium } = require('playwright');
const OUT = process.argv[2];
const PAGE = 'http://localhost:8765/#/walk';
const num = v => parseFloat(v);
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok, detail }); }

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('request', r => { const h = (new globalThis.URL(r.url())).host; if (!/^localhost|fonts\.(googleapis|gstatic)\.com$/.test(h)) errors.push('external host: ' + h); });

  await page.goto(PAGE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.wk-canvas', { timeout: 15000 });
  await page.waitForTimeout(400);

  const hud = () => page.evaluate(() => ({ ...document.querySelector('.wk-hud').dataset }));
  const hold = async (keys, ms) => {
    const list = [].concat(keys);
    for (const k of list) await page.keyboard.down(k);
    await page.waitForTimeout(ms);
    for (const k of list.reverse()) await page.keyboard.up(k);
    await page.waitForTimeout(200);
  };

  const box = await (await page.$('.wk-canvas')).boundingBox();
  check('canvas has size', box && box.width > 300 && box.height > 200, JSON.stringify(box));
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await page.mouse.click(cx, cy);
  await page.waitForTimeout(200);

  let h = await hud();
  check('starts at the centre, facing north, standing', num(h.x) === 0 && num(h.z) === 0 && num(h.heading) === 0 && num(h.eye) === 1.6 && num(h.look) === 0, JSON.stringify(h));

  // forward at heading 0 is -z
  await hold('KeyW', 1000); h = await hud();
  check('W walks forward (north, -z) at about 1.4 m/s', num(h.z) < -1.1 && num(h.z) > -1.7 && Math.abs(num(h.x)) < 0.05, `x=${h.x} z=${h.z}`);
  await hold('KeyS', 1000); h = await hud();
  check('S walks back to the start', Math.abs(num(h.z)) < 0.2, `z=${h.z}`);

  // strafe right is +x at heading 0
  await hold('KeyD', 1000); h = await hud();
  check('D strafes right (+x) at about 1.4 m/s', num(h.x) > 1.1 && num(h.x) < 1.7 && Math.abs(num(h.z)) < 0.2, `x=${h.x} z=${h.z}`);
  await hold('KeyA', 1000); h = await hud();
  check('A strafes back to the start', Math.abs(num(h.x)) < 0.2, `x=${h.x}`);

  // turn right 90 degrees in 1 s
  await hold('ArrowRight', 1000); h = await hud();
  check('Right arrow turns right, about 90 degrees per second', num(h.heading) > 80 && num(h.heading) < 100, `heading=${h.heading}`);
  // now facing east: forward is +x
  await hold('KeyW', 1000); h = await hud();
  check('after turning, W walks east (+x)', num(h.x) > 1.1 && Math.abs(num(h.z)) < 0.2, `x=${h.x} z=${h.z}`);
  await hold('ArrowLeft', 1000); h = await hud();
  check('Left arrow turns back to north', Math.abs(num(h.heading)) < 10 || num(h.heading) > 350, `heading=${h.heading}`);

  // look up and down, clamped at 85 degrees
  await hold('ArrowUp', 500); h = await hud();
  check('Up arrow looks up at about 60 degrees per second', num(h.look) > 25 && num(h.look) < 35, `look=${h.look}`);
  await hold('ArrowUp', 5000); h = await hud();
  check('looking up stops at 85 degrees', num(h.look) >= 84.5 && num(h.look) <= 85.5, `look=${h.look}`);
  await hold('ArrowDown', 6000); h = await hud();
  check('looking down stops at -85 degrees', num(h.look) <= -84.5 && num(h.look) >= -85.5, `look=${h.look}`);
  await hold('ArrowUp', 1420); h = await hud();
  check('look returns to level', Math.abs(num(h.look)) < 3, `look=${h.look}`);

  // eye height, clamped 0.6 to 1.8
  await hold('KeyQ', 3000); h = await hud();
  check('Q lowers the eye to 0.6 m and stops there', num(h.eye) >= 0.6 && num(h.eye) <= 0.62, `eye=${h.eye}`);
  await hold('KeyE', 3000); h = await hud();
  check('E raises the eye to 1.8 m and stops there', num(h.eye) >= 1.79 && num(h.eye) <= 1.81, `eye=${h.eye}`);
  await hold('KeyQ', 500); h = await hud();
  check('Q lowers the eye at about 0.5 m/s', num(h.eye) > 1.5 && num(h.eye) < 1.6, `eye=${h.eye}`);
  await hold('KeyE', 500); h = await hud();

  // run with Shift
  const before = await hud();
  await hold(['ShiftLeft', 'KeyW'], 1000); h = await hud();
  const runDist = Math.hypot(num(h.x) - num(before.x), num(h.z) - num(before.z));
  check('Shift + W runs at about 3.2 m/s', runDist > 2.7 && runDist < 3.7, `distance=${runDist.toFixed(2)}`);

  // diagonal is not faster: W + D together at about 1.4 m/s
  const b2 = await hud();
  await hold(['KeyW', 'KeyD'], 1000); h = await hud();
  const diag = Math.hypot(num(h.x) - num(b2.x), num(h.z) - num(b2.z));
  check('a diagonal walk is not faster than a straight one', diag > 1.1 && diag < 1.7, `distance=${diag.toFixed(2)}`);

  // mouse drag: 100 px to the right = 25 degrees of turn
  const hb = await hud();
  await page.mouse.move(cx, cy); await page.mouse.down();
  for (let i = 1; i <= 10; i++) { await page.mouse.move(cx + i * 10, cy); await page.waitForTimeout(16); }
  await page.mouse.up(); await page.waitForTimeout(200);
  h = await hud();
  const turned = ((num(h.heading) - num(hb.heading)) + 360) % 360;
  check('dragging 100 px to the right turns about 25 degrees', turned > 22 && turned < 28, `turned=${turned.toFixed(1)}`);
  const lb = await hud();
  await page.mouse.move(cx, cy); await page.mouse.down();
  for (let i = 1; i <= 10; i++) { await page.mouse.move(cx, cy - i * 10); await page.waitForTimeout(16); }
  await page.mouse.up(); await page.waitForTimeout(200);
  h = await hud();
  check('dragging up looks up', num(h.look) > num(lb.look) + 20, `look ${lb.look} -> ${h.look}`);

  // HUD labels are present
  const labels = await page.evaluate(() => [...document.querySelectorAll('.wk-hud dd')].map(d => d.textContent));
  check('HUD shows position, heading, look and eye height', labels.length === 4 && labels.every(Boolean), JSON.stringify(labels));
  const dts = await page.evaluate(() => [...document.querySelectorAll('.wk-hud dt')].map(d => d.textContent));
  check('eye height is labelled as a reference', dts.includes('Eye height (reference)'), JSON.stringify(dts));

  // HUD formatting: whole degrees, and no "-0.0" anywhere
  h = await hud();
  check('HUD heading is whole degrees below 360, and no value reads -0.0', /^\d+$/.test(h.heading) && num(h.heading) < 360 && h.x !== '-0.0' && h.z !== '-0.0', JSON.stringify({ heading: h.heading, x: h.x, z: h.z }));

  // Ctrl+D, a browser shortcut, must not walk the view
  const bm = await hud();
  await page.keyboard.down('Control'); await page.keyboard.down('KeyD'); await page.waitForTimeout(500);
  await page.keyboard.up('KeyD'); await page.keyboard.up('Control'); await page.waitForTimeout(200);
  h = await hud();
  check('Ctrl+D, a browser shortcut, does not move the view', Math.abs(num(h.x) - num(bm.x)) < 0.05 && Math.abs(num(h.z) - num(bm.z)) < 0.05, `x ${bm.x} -> ${h.x}, z ${bm.z} -> ${h.z}`);

  // keys do nothing while the canvas has no focus, so the rest of the page keeps them
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  const bf = await hud();
  await hold('ArrowRight', 500); h = await hud();
  check('arrow keys do nothing while the canvas has no focus', h.heading === bf.heading, `heading ${bf.heading} -> ${h.heading}`);
  await page.mouse.click(cx, cy); await page.waitForTimeout(150);

  // keyboard focus shows a ring on the test ground
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.querySelector('.wk-canvas').focus());
  const ring = await page.evaluate(() => {
    const c = document.querySelector('.wk-canvas');
    return { visible: c.matches(':focus-visible'), outline: getComputedStyle(c).outlineStyle };
  });
  check('keyboard focus shows a ring on the test ground', ring.visible && ring.outline === 'solid', JSON.stringify(ring));
  await page.mouse.click(cx, cy); await page.waitForTimeout(150);

  // a second finger must not take the look away from the first
  const twoFingers = await page.evaluate(async ({ cx, cy }) => {
    const c = document.querySelector('.wk-canvas');
    const ev = (type, id, x, y) => c.dispatchEvent(new PointerEvent(type, {
      pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: x, clientY: y, button: 0, buttons: 1, bubbles: true,
    }));
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const head = () => parseInt(document.querySelector('.wk-hud').dataset.heading, 10);
    ev('pointerdown', 1, cx, cy);
    ev('pointermove', 1, cx + 40, cy);       // about 10 degrees
    await wait(200);
    const h1 = head();
    ev('pointerdown', 2, cx + 100, cy);
    ev('pointermove', 2, cx + 140, cy);      // the second finger does not turn the view
    ev('pointermove', 1, cx + 80, cy);       // the first finger turns it about 10 degrees more
    await wait(200);
    const h2 = head();
    ev('pointerup', 2, cx + 140, cy);
    ev('pointermove', 1, cx + 120, cy);      // the first finger still turns it
    await wait(200);
    const h3 = head();
    ev('pointerup', 1, cx + 120, cy);
    return { h1, h2, h3 };
  }, { cx, cy });
  const d1 = (twoFingers.h2 - twoFingers.h1 + 360) % 360, d2 = (twoFingers.h3 - twoFingers.h2 + 360) % 360;
  check('a second finger does not stop the first finger from turning the view', d1 > 8 && d1 < 12 && d2 > 8 && d2 < 12, JSON.stringify(twoFingers));

  // the browser drops the GPU context and gives it back: the view must come back and keep moving
  await page.evaluate(() => {
    const gl = document.querySelector('.wk-canvas').getContext('webgl');
    window.__lose = gl.getExtension('WEBGL_lose_context');
    window.__lose.loseContext();
  });
  await page.waitForTimeout(300);
  const lost = await page.evaluate(() => document.querySelector('.wk-canvas').getContext('webgl').isContextLost());
  await page.evaluate(() => window.__lose.restoreContext());
  await page.waitForTimeout(400);
  const lostHud = await hud();
  await hold('KeyW', 600); h = await hud();
  const restored = await page.evaluate(() => !document.querySelector('.wk-canvas').getContext('webgl').isContextLost());
  const moved = Math.hypot(num(h.x) - num(lostHud.x), num(h.z) - num(lostHud.z));
  check('after the GPU context is lost and restored, the view draws and moves again', lost && restored && moved > 0.5,
    `lost=${lost} restored=${restored} moved=${moved.toFixed(2)}`);

  await page.screenshot({ path: `${OUT}/desk-walk.png` });
  check('no horizontal page scroll at 1440 px', await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));

  const reach = await page.evaluate(() => {
    const b = document.querySelector('.wk-actions .btn');
    b.scrollIntoView({ block: 'end' });
    const r = b.getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), vh: window.innerHeight };
  });
  check('the Master Plan button can be reached at 1440 x 900', reach.top >= 0 && reach.bottom <= reach.vh, JSON.stringify(reach));

  // a change of screen density resizes the drawing buffer
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false });
  await page.waitForTimeout(600);
  const dens = await page.evaluate(() => {
    const c = document.querySelector('.wk-canvas');
    return { dpr: window.devicePixelRatio, bufW: c.width, cssW: c.getBoundingClientRect().width };
  });
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  check('a change of screen density resizes the drawing buffer', dens.dpr === 2 && Math.abs(dens.bufW - Math.round(dens.cssW * 2)) <= 1, JSON.stringify(dens));

  // leaving the page: keys must no longer move anything and nothing must throw
  await page.goto('http://localhost:8765/#/map', { waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  await page.keyboard.down('KeyW'); await page.waitForTimeout(300); await page.keyboard.up('KeyW');
  check('leaving the page: no errors from the test ground after it unmounts', true, '');

  // phone
  const pctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true });
  const pp = await pctx.newPage();
  pp.on('pageerror', e => errors.push('phone pageerror: ' + e.message));
  await pp.goto(PAGE, { waitUntil: 'networkidle' });
  await pp.waitForSelector('.wk-canvas', { timeout: 15000 });
  await pp.waitForTimeout(300);
  const pinfo = await pp.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth,
    canvasH: document.querySelector('.wk-canvas').getBoundingClientRect().height,
    phoneNote: !!document.querySelector('.wk-phone'),
  }));
  check('phone: no horizontal page scroll', pinfo.scrollW <= pinfo.clientW, JSON.stringify(pinfo));
  check('phone: stage is tall enough to look around', pinfo.canvasH >= 300, `canvasH=${pinfo.canvasH}`);
  const preach = await pp.evaluate(() => {
    const b = document.querySelector('.wk-actions .btn');
    b.scrollIntoView({ block: 'end' });
    const r = b.getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), vh: window.innerHeight };
  });
  // the fixed "return" control sits in the bottom-left corner, so the button must end above it
  check('phone: the Master Plan button can be reached clear of the fixed return control', preach.top >= 0 && preach.bottom <= preach.vh - 90, JSON.stringify(preach));
  await pp.screenshot({ path: `${OUT}/phone-walk.png` });
  await pctx.close();

  check('no console errors, page errors or external requests', errors.length === 0, errors.join(' | '));
  await browser.close();
  const failed = results.filter(r => !r.ok);
  for (const r of results) console.log((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.detail ? '  [' + r.detail + ']' : ''));
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.error('TEST CRASH', e); process.exit(2); });
