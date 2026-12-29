// Turns keyboard and mouse (and later the hand) into the same few actions, so scenes never know which one is used.
//
//   const input = startInput(element, actions)
//
// Actions, all optional. Extra devices, such as hand-input.js, call the same ones through input.send(name, ...values):
//   progress(amount)   moves the current step on. 1 is the whole step, so three finger circles are 1/3 each
//   next()             does the current step's moment (scatter, drop, burst), or finishes the step by itself
//   turn(x, y)         turns the tree, in radians
//   point(x, y)        where the pointer is, 0 to 1 from the top left. point(null) when it has gone
//   zoom(amount)       scale change: 1.1 is a tenth closer
//   scroll(x, y, pinch) mouse wheel or touchpad, in pixels. pinch: two fingers spreading on a touchpad
//   grab(x)            a closed hand moves sideways, 1 is the width of the screen. input.holding stays true until it opens
//   choose(), swipe(direction), back(), restart(), skipToEnding(), mute()
//
// The scene sets input.expect to the one movement that counts now, or null:
//   { name, move: 'tap' | 'circle' | 'hold' | 'down' | 'shake', seconds }
// `seconds` is how long the step takes while Space is held.

const CIRCLES = 3, SHAKES = 3, HOLD = 0.4;

export function startInput(element, actions) {
  const input = { expect: null, device: 'mouse', busy: false, dragging: false, holding: false, send, update };
  function send(name, ...values) { actions[name]?.(...values); }

  // --- Mouse ---
  let drag = null, held = 0, path = null;
  const share = (e) => [e.clientX / innerWidth, e.clientY / innerHeight];

  element.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY, far: 0 }; held = 0;
    element.setPointerCapture(e.pointerId); element.classList.add('turning');
  });
  const release = (e) => {
    if (drag && drag.far < 8 && e.type === 'pointerup') { send('choose'); if (input.expect?.move === 'tap') send('next'); }
    drag = null; element.classList.remove('turning');
  };
  element.addEventListener('pointerup', release);
  element.addEventListener('pointercancel', release);
  element.addEventListener('pointermove', (e) => {
    input.device = 'mouse';
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.far += Math.hypot(dx, dy); drag.x = e.clientX; drag.y = e.clientY;
      if (drag.far >= 8) send('turn', dx * 0.006, dy * 0.002);
    } else follow(e.clientX, e.clientY, e.timeStamp);
    send('point', ...share(e));
  });
  element.addEventListener('pointerleave', () => { path = null; send('point', null); });
  element.addEventListener('wheel', (e) => { input.device = 'mouse'; const line = e.deltaMode ? 33 : 1; send('scroll', e.deltaX * line, e.deltaY * line, e.ctrlKey); e.preventDefault(); }, { passive: false });

  // Reads circles, downward strokes and shakes from the pointer's path. Tiny movements are ignored.
  function follow(x, y, time) {
    const stride = innerHeight * 0.022;
    if (!path || time - path.time > 700) path = { x, y, time, heading: null, flow: 0, side: 0, run: 0, turned: 0, sinceTurn: 0 };
    const dx = x - path.x, dy = y - path.y, length = Math.hypot(dx, dy);
    if (length < stride) return;
    const move = input.expect?.move, heading = Math.atan2(dy, dx);
    if (path.heading !== null) {
      let bend = heading - path.heading;
      bend -= Math.round(bend / (Math.PI * 2)) * Math.PI * 2;
      if (Math.abs(bend) > 1.7) path.flow = 0; // a sharp corner, not a circle
      else {
        path.flow += (bend - path.flow) * 0.25;
        if (move === 'circle' && Math.abs(path.flow) > 0.035 && bend * path.flow > 0) send('progress', Math.abs(bend) / (Math.PI * 2) / CIRCLES);
      }
    }
    if (move === 'down' && dy > 0) send('progress', dy / (innerHeight * 0.7));
    const side = Math.sign(dx);
    if (Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (side !== path.side) {
        if (path.run > innerWidth * 0.045 && time - path.turned < 1100 && move === 'shake') send('progress', 1 / SHAKES);
        path.side = side; path.run = 0; path.turned = time;
      }
      path.run += Math.abs(dx);
    }
    path.x = x; path.y = y; path.time = time; path.heading = heading;
  }

  // --- Keyboard: a tap on Space is "next". Holding it moves the step on for as long as it is held. ---
  const keys = new Set();
  let space = 0;
  const typing = (e) => e.target instanceof HTMLElement && e.target.closest('button, a, input, textarea, select');
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key.startsWith('Arrow')) {
      if (!e.repeat && e.key === 'ArrowLeft') send('swipe', 1);
      if (!e.repeat && e.key === 'ArrowRight') send('swipe', -1);
      keys.add(e.key); e.preventDefault(); return;
    }
    if (typing(e)) return;
    if (e.key === ' ') { e.preventDefault(); if (!e.repeat) space = 1e-6; return; }
    if (e.repeat) return;
    const name = { Enter: 'choose', Escape: 'back', r: 'restart', e: 'skipToEnding', m: 'mute' }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (name) send(name);
  });
  addEventListener('keyup', (e) => {
    keys.delete(e.key);
    if (e.key === ' ' && space) { if (space < 0.28 || input.expect?.move === 'tap') send('next'); space = 0; }
  });
  addEventListener('blur', () => { keys.clear(); space = 0; drag = null; path = null; element.classList.remove('turning'); });

  // --- Once per frame: everything that depends on how long something is held ---
  let glideX = 0, glideY = 0;
  function update(dt) {
    const expect = input.expect, x = keys.has('ArrowRight') - keys.has('ArrowLeft'), y = keys.has('ArrowDown') - keys.has('ArrowUp');
    glideX += (x * 1.6 - glideX) * (1 - Math.exp(-(x ? 5 : 9) * dt));
    glideY += (y * 0.5 - glideY) * (1 - Math.exp(-7 * dt));
    if (Math.abs(glideX) + Math.abs(glideY) > 0.004) send('turn', glideX * dt, glideY * dt);
    input.dragging = Boolean(drag && drag.far >= 8);
    input.busy = Boolean(drag && drag.far >= 8) || x !== 0 || y !== 0;
    if (space) {
      space += dt;
      if (space > 0.28 && expect && expect.move !== 'tap') send('progress', dt / expect.seconds);
    }
    if (drag && drag.far < 8 && expect?.move === 'hold') { held += dt; send('progress', dt / HOLD); }
  }
  return input;
}
