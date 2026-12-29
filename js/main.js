// Sets up the scene, then runs the story: opening and building the tree. Input arrives through input.js.
import * as THREE from 'three';
import { growTree, hangLights, reach, TREE_HEIGHT } from './scene/tree.js';
import { makeGrains, shared } from './scene/particles.js';
import { Motion } from './scene/motion.js';
import { traceTree, SnowShadow } from './scene/light.js';
import { BANDS, QUARTERS, TREE_GROUPS, assembleGrains, lendToTitle, drift, makeSky, makeGround, makeGlows, makeSnow } from './scene/details.js';
import { writeTitle } from './scene/title.js';
import { wrapGifts } from './scene/gifts.js';
import { buildPlace } from './scene/place.js';
import { sculptReindeer } from './scene/reindeer.js';
import { Story } from './scene/story.js';
import { startInput } from './input.js';
import { connectHand } from './hand-input.js';
import { cameraWindow } from './camera-window.js';
import { Museum } from './museum.js';
import { strideFor } from './effects.js';
import { Flight } from './flight.js';
import { Ending } from './ending.js';
import { Music } from './music.js';

const canvas = document.getElementById('scene');
const hint = document.getElementById('hint');
const startButton = document.getElementById('start');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const query = new URLSearchParams(location.search);
const { clamp, smoothstep, lerp } = THREE.MathUtils;
const ease = (rate, dt) => 1 - Math.exp(-rate * dt); // same feel at any frame rate

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (error) {
  const message = document.getElementById('message');
  message.textContent = 'This page needs WebGL, which this browser has switched off. Try Chrome or Edge with hardware acceleration on.';
  startButton.remove();
  throw error;
}

// All words come from content.json. The show still opens if that file is missing.
const content = { title: 'NUS Winter Camp Memories', group: 'Group 3', year: '2026', music: null, memories: [], thanks: 'Thank you, Group 3. Hope we can meet again.', names: [], madeBy: [] };
try { Object.assign(content, await (await fetch('content/content.json', { cache: 'no-cache' })).json()); } catch (error) { console.warn('content.json could not be read', error); }
document.title = `${content.title} ${content.year}`;

// Built-in graphics get a lighter version of the same scene. A dedicated chip gets all of it.
const debug = renderer.getContext().getExtension('WEBGL_debug_renderer_info');
const chip = debug ? renderer.getContext().getParameter(debug.UNMASKED_RENDERER_WEBGL) : '';
// AMD's built-in ones are called just "Radeon Graphics", or Vega with a small number, or 780M and the like. Its own cards are RX, Pro, R9 or VII.
const builtIn = /intel|swiftshader|microsoft basic|adreno/i.test(chip) || (/radeon/i.test(chip) && (/vega \d\d?\b/i.test(chip) && !/vega (56|64)/i.test(chip) || !/radeon(\(tm\))? (rx|pro|r9|vii)/i.test(chip)));
const density = !query.has('full') && builtIn ? 0.25 : 1; // ?full draws everything, for testing looks
const light = density < 1 || query.has('light'); // built-in graphics take cheaper ways to nearly the same picture. ?light: try them on any chip
const TREE_GRAINS = 800000 * density, GROUND_GRAINS = 150000 * density, PLACE_GRAINS = 80000 * density, DUST_GRAINS = 48000 * density, FLAKES = 12000;
const TITLE_GRAINS = 84000 * density, GIFT_GRAINS = 116000 * density, DEER_GRAINS = 60000 * density;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 1, 0.3, 90);
await new Promise((done) => setTimeout(done, 30)); // let the page show its first words before the heavy work
const clock = [performance.now()], tick = () => clock.push(performance.now());
const tree = growTree(20261224, TREE_GRAINS);
tick(); const lights = hangLights(tree, 820); tick();
const grains = assembleGrains(tree, lights, GROUND_GRAINS, DUST_GRAINS, [wrapGifts(GIFT_GRAINS, 21, drift), sculptReindeer(DEER_GRAINS, 5, 0.35), buildPlace(PLACE_GRAINS, 9, drift)], 7);
tick(); const title = writeTitle(content, TITLE_GRAINS, 3);
lendToTitle(grains, title);
const real = !query.has('flat'); // ?flat shows the simpler light, for comparing
shared.uReal.value = real ? 1 : 0;
tick(); grains.sky = traceTree(tree, grains); tick();
const REFLECTED = (i) => i < QUARTERS * 2 || i === TREE_GROUPS + 3 || i === TREE_GROUPS + 5; // lowest branches, gifts, lamps
shared.uStride.value = strideFor(TREE_GRAINS);
const grainMesh = makeGrains(grains, REFLECTED, light);
const snowShadow = new SnowShadow(renderer, grains, 60000 * Math.max(density, 0.5)), mirrorLights = makeGlows(lights, 1);
tick(); const motion = new Motion(renderer, grains); motion.single = light; motion.list(grainMesh.lists); tick();
const ground = makeGround(), glows = makeGlows(lights), snow = makeSnow(FLAKES, 11);
scene.add(makeSky(), ground, grainMesh, glows, mirrorLights, snow);

// --- Quality ---
// The picture never becomes coarser by itself, also when the computer is slow. The group wants full quality all the time.
const SHARPEST = 1.5; // screen points per CSS pixel, at most
function applySize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, SHARPEST));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.getDrawingBufferSize(shared.uRes.value);
}
// Distance decides detail. Far away, many grains are smaller than a pixel, so fewer and slightly larger ones look the same.
// Close up, all of them are drawn, but only for the parts of the tree on screen. The far side needs fewer, as the near side covers it.
const FAR_SHARE = 0.55, parts = grainMesh.parts, spot = new THREE.Vector3(), lod = !query.has('nolod'), BIGGEST = Math.max(...parts.slice(0, TREE_GROUPS).map((part) => part.size));
let detail = 1;
// Where to look for each piece of the tree, worked out once: ten points round it, each at three distances from the trunk, and the way it faces.
const PIECES = parts.slice(0, TREE_GROUPS).map((_, i) => {
  const low = Math.floor(i / QUARTERS) * TREE_HEIGHT / BANDS, r = reach(low) + 1, a = ((i % QUARTERS) + 0.5) / QUARTERS * Math.PI * 2, points = [];
  for (let n = 0; n < 10; n++) {
    const b = a + ((n % 5) / 4 - 0.5) * Math.PI / QUARTERS * 2, y = low + (n < 5 ? -0.7 : TREE_HEIGHT / BANDS + 0.5);
    for (const f of [0.1, 0.55, 1]) points.push(Math.cos(b) * r * f, y, Math.sin(b) * r * f);
  }
  return { points, x: Math.cos(a), z: Math.sin(a) };
});
// When only a few of the tree's grains can be seen, which ones? Returns names of short lists (particles.js), or null for all.
// It has to stay like this for a moment first: grains that are let go need up to 1.34 seconds to fade.
const FADED = 1.7; let moment = '', since = 0, sinceEffect = 0;
function chooseFew(dt) {
  const v = (name) => shared[name].value, inside = v('uInside'), bare = inside === 0 && !(story.fading > 0) && v('uGrow') === 0 && v('uString') === 0 && v('uSettle') === 0 && v('uRing') < 0.009;
  const now = inside === 1 && v('uGather') === 0 ? 'gallery' : inside === 2 ? 'ending' : bare && story.now === 1 ? 'ground'
    : bare && story.now === 0 && v('uStar') === 0 && v('uOrbit') < 0.009 && v('uSpark').w < 0.009 && v('uGifts') === 0 && v('uDeer') === 0 && v('uFront') === 0 ? 'title' : '';
  since = now === moment && motion.material.uniforms.uReset.value === 0 ? since + dt : 0; moment = now;
  sinceEffect = v('uEffect') > 0 ? 0 : sinceEffect + dt;
  if (!now || since < FADED) return null;
  return now === 'gallery' ? (sinceEffect < FADED ? ['picture'] : ['dust']) : now === 'ending' ? ['letters'] : now === 'title' ? ['title'] : [];
}
function chooseDetail(dt, few) {
  const plain = mode !== 'tree' && mode !== 'entering' ? 1 : story.step.name === 'opening' || story.fading > 0 ? 1 : 0; // words and photos use every grain
  const closeness = clamp((21 - camera.position.length() / narrow) / 11, 0, 1);
  detail += ((plain || !lod ? 1 : lerp(FAR_SHARE, 1, closeness)) - detail) * ease(2.5, dt);
  const whole = lod && !plain && shared.uGrow.value >= 1 && mode === 'tree', at = story.now, tall = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  // In the title, museum and ending the square is gone, so none of its grains need any work.
  const empty = shared.uAway.value > 0.99 || (at === 0 && !(story.fading > 0) && story.age > 2.5);
  const kinds = empty ? [0, 0, 0, 0, 0, 0] : [1, 1, 1, at >= 5 ? 1 : 0, at === 6 || at === 7 ? 1 : 0, 1]; // ground, ribbons, star, gifts, reindeer, square
  // Below, only things are left out whose shaders would throw away every one of their pixels, so nothing changes on screen.
  const away = Math.fround(shared.uAway.value) > 0.99, icy = shared.uIce.value > 0.033; // without ice there is nothing to be seen in it
  const reflect = real && shared.uAway.value < 0.99 && !plain && icy; mirrorLights.visible = reflect;
  glows.visible = !away; ground.visible = Math.fround(shared.uAway.value) < 1;
  snow.visible = !away; snow.geometry.instanceCount = Math.min(FLAKES, Math.ceil(shared.uFlakes.value * FLAKES) + 1); // flakes are in order of when they join in
  const short = Boolean(few) && BIGGEST * (1 - detail) < 1; // only once every last grain is back, so that nothing appears early
  parts.forEach((part, i) => {
    let share = detail;
    if (i === TREE_GROUPS + 1) share = 1; // the ribbons are loose, so thinning them would show
    if (i >= TREE_GROUPS) { if (lod) share *= story.fading > 0 || (mode === 'between' && !empty) ? 1 : kinds[i - TREE_GROUPS]; }
    else if (whole) {
      // Is this piece of the tree on screen, and does it face the visitor?
      const { points, x, z } = PIECES[i]; let seen = false;
      for (let n = 0; n < points.length && !seen; n += 3) {
        spot.set(points[n], points[n + 1], points[n + 2]).applyMatrix4(shared.uTurn.value).applyMatrix4(camera.matrixWorldInverse);
        if (spot.z < 0.5 && Math.abs(spot.x) < (-spot.z * camera.aspect + 1.5) * tall && Math.abs(spot.y) < (-spot.z + 1.5) * tall) seen = true;
      }
      const facing = spot.set(x, 0, z).transformDirection(shared.uTurn.value).z;
      share *= seen ? lerp(0.45, 1, smoothstep(facing, -0.75, -0.05)) : 0;
    }
    part.draw(short && i < TREE_GROUPS ? 0 : share, reflect);
  });
  for (const name in grainMesh.lists) grainMesh.lists[name].mesh.visible = short && few.includes(name);
}
const TITLE_SIZE = 0.5; // the group wants a little title in the middle, half of what it was
let narrow = 1;
function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  narrow = Math.max(1, 0.86 / camera.aspect); // stand further back in a tall window
  const wide = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect * (20 * narrow - 1.5);
  const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), away = 20 * narrow - 1.5, unit = innerHeight / (2 * half * away); // pixels per unit at the title
  shared.uTitleD.value = away;
  const fit = shared.uFit.value = TITLE_SIZE * Math.min((wide * title.broad) / title.width, (2 * half * away * 0.66) / title.height);
  // Start stands in the middle, clear below the letters.
  startButton.style.top = `${innerHeight / 2 - (shared.uTitleY.value + title.bottom * fit - 4.5) * unit + innerHeight * 0.05}px`;
  applySize();
}
addEventListener('resize', resize);
resize();

// --- Input and story ---
const HOME_YAW = 0.35;
let yaw = HOME_YAW, yawTarget = HOME_YAW, pitch = 0, pitchTarget = 0, spin = 0, zoom = 1, zoomTarget = 1, idle = 10, turned = 0;
let wind = 0;
const music = new Music(content.music);
const pointer = { x: 0, y: 0, inside: false, rested: 0 };

// Where the visitor is: at the tree, going into it, in the museum, or at the ending. 'between' is a short fade in the dark.
let mode = 'tree', going = 0;
const restartButton = document.getElementById('restart'), leaveButton = document.getElementById('leave');
const LEAVE_AFTER = 5; // seconds in the gallery before "End the tour" appears
const canLeave = () => mode === 'museum' && museum.age > LEAVE_AFTER;

const actions = {
  progress: (amount) => { if (mode === 'tree') story.progress(amount); },
  next() {
    if (!story.begun) begin();
    else if (mode === 'tree') { if (story.step.name === 'finished') goInside(); else story.next(); }
    else if (mode === 'museum') museum.swipe(-1);
  },
  choose() {
    if (!story.begun) begin();
    else if (mode === 'tree' && story.step.name === 'finished' && !pointer.inside) goInside();
    else if (canLeave() && over(leaveButton)) actions.skipToEnding(); // pointing at it and pinching
    else if (mode === 'museum') museum.choose({ x: hand.x, y: hand.y, inside: pointer.inside });
    else if (mode === 'ending' && overRestart()) actions.restart();
  },
  turn(x, y) {
    if (mode === 'museum') { if (input.dragging) { museum.byHand = false; museum.drag(x / 0.006); } return; } // the wall follows the mouse
    if (mode !== 'tree' || !story.begun || story.step.name === 'opening') return; // the words always face the visitor
    yawTarget += x; turned += x; idle = 0;
    pitchTarget = clamp(pitchTarget + y, -0.1, 0.62);
  },
  point(x, y) {
    if (x === null) { pointer.inside = false; return; }
    pointer.x = x * 2 - 1; pointer.y = 1 - y * 2;
    if (!pointer.inside && presence < 0.02) hand.set(pointer.x, pointer.y); // arrive here, do not sweep across the tree
    pointer.inside = true; pointer.rested = 0;
  },
  scroll(x, y, pinch) { // sideways or up and down both turn the gallery. At the tree it moves closer
    if (mode === 'museum') { if (!pinch) museum.scroll(Math.abs(x) > Math.abs(y) ? x : y); } else actions.zoom(Math.exp(-y * 0.001));
  },
  zoom(amount) {
    if (mode !== 'tree' || !story.begun || story.step.name === 'opening') return;
    zoomTarget = clamp(zoomTarget * amount, 1, 3.2);
    if (amount > 1 && zoomTarget >= 3.2 && story.step.name === 'finished') goInside(); // zooming on simply carries the visitor in
  },
  swipe(direction) { if (mode === 'museum') museum.swipe(direction); },
  grab(x) { if (mode === 'museum') { museum.byHand = true; museum.drag(x * innerWidth); } }, // a closed hand moves the ring. input.holding: until it opens
  back() { if (mode === 'museum' && museum.back()) goBack(); else if (mode === 'ending') goBack(); else if (mode === 'tree') zoomTarget = 1; },
  restart() {
    if (!story.begun || mode === 'between') return;
    if (mode === 'tree') { story.restart(); homeView(); return; }
    between(() => { story.restart(); homeView(); settle(); motion.reset(1.1); });
  },
  mute() { music.muted = !music.muted; museum.mute(music.muted); }, // M: the song and the videos
  skipToEnding() {
    if (!story.begun) begin();
    if (mode === 'museum') startEnding();
    else if (mode !== 'ending' && mode !== 'between') between(() => { camera.position.set(0, 4.6, -3.5); camera.quaternion.identity(); startEnding(); });
  },
};
const input = startInput(canvas, actions);
const story = new Story({ input, onHint: say });
const museum = new Museum({ light, scene, camera, renderer, treeGrains: TREE_GRAINS, memories: content.memories, onDone: startEnding, onHint: (hints) => {
  const text = hints ? hints[input.device] ?? hints.mouse : '';
  if (text !== line) say(text);
} });
const ending = new Ending({ scene, camera, content });
const cameraView = cameraWindow();

function homeView() {
  yawTarget = HOME_YAW + Math.round((yaw - HOME_YAW) / (Math.PI * 2)) * Math.PI * 2; // the short way round
  pitchTarget = 0; zoomTarget = 1; spin = 0;
}
function goInside() { if (!waiting) museum.prepare(); mode = 'entering'; going = 0; story.elsewhere = true; say(''); flight = new Flight(camera, moving, museum.eye(), calm.matches); }
function startEnding() { mode = 'ending'; flight = null; story.elsewhere = true; museum.leave(); shared.uInside.value = 2; shared.uGather.value = 0; ending.enter(); say(''); }
// Everything drifts apart, then the next place gathers out of the dark.
function between(then) {
  mode = 'between'; flight = null; story.elsewhere = true; shared.uInside.value = 3; museum.leave(); ending.leave(); say('');
  setTimeout(() => { mode = 'tree'; shared.uInside.value = 0; story.elsewhere = false; story.hinted = ''; then(); }, 950);
}
function goBack() { between(() => { zoom = zoomTarget = 1; story.age = 0; settle(); motion.reset(0.7); }); }
function settle() { // unseen, let every slow value arrive before the next place appears
  for (let i = 0; i < 90; i++) story.update(0.05);
  story.age = 0; zoom = zoomTarget; yaw = yawTarget; pitch = pitchTarget;
  story.step.view.forEach((v, i) => { view[i] = v; }); for (const name in pace) pace[name] = 0;
}
function overRestart() { return ending.ready && over(restartButton); }
function over(button) { // is the hand or mouse on it?
  if (!pointer.inside) return false;
  const r = button.getBoundingClientRect(), x = (hand.x + 1) / 2 * innerWidth, y = (1 - hand.y) / 2 * innerHeight;
  return x > r.left - 12 && x < r.right + 12 && y > r.top - 12 && y < r.bottom + 12;
}
leaveButton.addEventListener('click', () => { leaveButton.blur(); canvas.focus({ preventScroll: true }); if (canLeave()) actions.skipToEnding(); });
restartButton.addEventListener('click', () => { restartButton.blur(); canvas.focus({ preventScroll: true }); actions.restart(); });

function begin() {
  if (story.begun) return;
  story.begin();
  startButton.classList.add('gone'); startButton.disabled = true;
  canvas.focus({ preventScroll: true });
  music.start();
  startCamera(); // keyboard and mouse work either way
}
function startCamera() {
  cameraView.show();
  cameraView.start().then((on) => { if (on) connectHand({ input, video: cameraView.video, onStatus: (state, reason) => { handOn = state === 'ready'; cameraView.status(state, reason); }, onHand: cameraView.hand }); });
}
startButton.addEventListener('click', begin);

// The old line fades out before the new one fades in.
let line = '', changing = 0;
function say(text) {
  line = text; hint.classList.remove('on');
  clearTimeout(changing);
  if (text) changing = setTimeout(() => { hint.textContent = line; hint.classList.add('on'); }, 450);
}

// --- Turning and zooming: input sets a target, the view glides after it ---
// Starts and stops softly: the speed itself also changes gradually. pace keeps the speed of each value.
const pace = {};
function glide(name, now, goal, rate, dt) {
  const x = now - goal, v = pace[name] ?? 0, t = (v + rate * x) * dt, e = Math.exp(-rate * dt);
  pace[name] = (v - rate * t) * e; return goal + (x + t) * e;
}
const lean = { x: 0, y: 0, much: 1 }; // in the opening the camera leans with the hand, so near words slide past far ones
const sway = { x: 0, y: 0 }; // parallax everywhere else: the hand or the mouse, softened. It returns to the middle when they are gone
function updateSway(dt, still) {
  const on = pointer.inside && !still;
  sway.x = glide('swayX', sway.x, on ? clamp(pointer.x, -1, 1) : 0, on ? 5 : 3, dt); sway.y = glide('swayY', sway.y, on ? clamp(pointer.y, -1, 1) : 0, on ? 5 : 3, dt);
}
const view = [20, 4.5, 4.5]; // distance, camera height, height it looks at. Each step has its own.
let flight = null; // the way into the gallery, while it lasts
const moving = new THREE.Vector3(), wasAt = new THREE.Vector3(); // how the camera moves, per second
const INSIDE = 0.5; // this close to the trunk, the tree lets go and the gallery takes over
function updateView(dt, still) {
  if (mode === 'entering' && flight) {
    flight.place(camera); going = clamp((flight.from.z - camera.position.z) / (flight.from.z - INSIDE), 0, 1);
    if (going >= 1) { mode = 'museum'; shared.uInside.value = 1; museum.enter(flight); zoom = zoomTarget = 1; pace.zoom = 0; }
    return;
  }
  idle += dt;
  const free = !story.begun || story.step.name === 'opening';
  if (input.busy || turned) {
    spin += (clamp((turned / dt) * 0.45, -2.6, 2.6) - spin) * ease(10, dt);
  } else {
    const cruise = still || free ? 0 : 0.09 * smoothstep(idle, 0.6, 4);
    spin += (cruise - spin) * ease(1.8, dt);
    yawTarget += spin * dt;
  }
  turned = 0;
  yaw += (yawTarget - yaw) * ease(free ? 3 : 9, dt);
  pitch = glide('pitch', pitch, pitchTarget, 13, dt);
  zoom = glide('zoom', zoom, zoomTarget, 8, dt);
  going = 0;
  const { view: from, to, name } = story.step, along = to ? smoothstep(story.done, 0, 1) : 0;
  for (let i = 0; i < 3; i++) view[i] = glide(`view${i}`, view[i], to ? lerp(from[i], to[i], along) : from[i], still ? 1 : name === 'tree' && along > 0 ? 2.8 : 1.7, dt);

  // Dragging up and down raises the camera round the tree. Closer views look at the middle of the tree.
  const close = clamp((zoom - 1) / 1.6, 0, 1);
  const look = lerp(view[2], 4.6, close), away = (view[0] * narrow) / zoom;
  const rise = Math.atan2(lerp(view[1], 4.0, close) - view[2], view[0]) + pitch;
  camera.position.set(0, Math.max(0.5, look + Math.sin(rise) * away), Math.cos(rise) * away);
  // The lean is slow and ignores small trembling. With nothing moving it drifts by itself.
  lean.much += ((story.step.name === 'opening' && !story.touched ? 1 : 0) - lean.much) * ease(1.4, dt);
  const led = pointer.inside && pointer.rested < 5, t = shared.uTime.value;
  const toX = led ? pointer.x : 0.45 * Math.sin(t * 0.32), toY = led ? pointer.y : 0.35 * Math.sin(t * 0.23 + 1);
  if (Math.abs(toX - lean.x) > 0.015) lean.x += (toX - lean.x) * ease(led ? 1.9 : 0.7, dt);
  if (Math.abs(toY - lean.y) > 0.015) lean.y += (toY - lean.y) * ease(led ? 1.9 : 0.7, dt);
  const much = lean.much * (still ? 0.08 : 1), round = (1 - lean.much) * away / 20;
  camera.position.x += lean.x * 4.2 * much * narrow + sway.x * 2.2 * round; camera.position.y = Math.max(0.5, camera.position.y + lean.y * 1.9 * much * narrow + sway.y * 0.9 * round);
  camera.lookAt(0, look, 1.5 * lean.much);
  camera.updateMatrixWorld();
  moving.lerp(spot.copy(camera.position).sub(wasAt).divideScalar(dt), ease(18, dt)); wasAt.copy(camera.position);
}

// --- The hand: a smoothed point that follows the mouse ---
const hand = new THREE.Vector2(), handBefore = new THREE.Vector2(), ray = new THREE.Vector3(), velocity = new THREE.Vector3(), aim = new THREE.Vector3();
let presence = 0;
const pointerDot = document.getElementById('pointer');
function updateHand(dt) {
  handBefore.copy(hand);
  hand.x += (pointer.x - hand.x) * ease(16, dt);
  hand.y += (pointer.y - hand.y) * ease(16, dt);
  const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), far = mode === 'tree' || mode === 'entering' ? camera.position.length() : 9;
  aim.set((hand.x - handBefore.x) * half * camera.aspect, (hand.y - handBefore.y) * half, 0).multiplyScalar(far / dt);
  aim.applyQuaternion(camera.quaternion).clampLength(0, 9);
  velocity.lerp(aim, ease(12, dt));
  pointer.rested += dt; // a hand left lying on the words lets them close again
  const here = pointer.inside && !canvas.classList.contains('turning') && !((mode === 'tree' ? story.step.name === 'opening' : mode !== 'entering') && pointer.rested > 0.8);
  presence += ((here ? 1 : 0) - presence) * ease(here ? 5 : 2.5, dt);
  ray.set(hand.x * half * camera.aspect, hand.y * half, -1).applyQuaternion(camera.quaternion).normalize();
  shared.uRay.value.copy(ray);
  shared.uHandVel.value.copy(velocity);
  shared.uHand.value = presence * (mode === 'museum' ? 0.35 : 1);
  if (mode === 'entering') { // the branches part for the visitor
    camera.getWorldDirection(shared.uRay.value); shared.uHandVel.value.copy(shared.uRay.value).multiplyScalar(-2);
    shared.uHand.value = lerp(presence, 2.6, smoothstep(going, 0.3, 0.7));
  }
  const inside = mode === 'museum' || mode === 'ending';
  document.body.classList.toggle('inside', inside && pointer.inside); document.body.classList.toggle('holding', mode === 'museum' && Boolean(input.holding));
  if (inside) pointerDot.style.transform = `translate(${(hand.x + 1) / 2 * innerWidth}px, ${(1 - hand.y) / 2 * innerHeight}px)`;
  restartButton.classList.toggle('over', mode === 'ending' && overRestart());
  leaveButton.classList.toggle('on', canLeave()); leaveButton.classList.toggle('over', canLeave() && over(leaveButton));
}

// --- Frame loop ---
const euler = new THREE.Euler();
const turnMatrix = (out) => out.makeRotationFromEuler(euler.set(0, yaw, 0, 'XYZ'));
turnMatrix(shared.uTurn.value);
shared.uOpen.value = shared.uWords.value = 1; shared.uFlakes.value = 0.09;
motion.reset(calm.matches ? 0 : 1.1);
for (const { mesh } of Object.values(grainMesh.lists)) mesh.visible = true; // so they are ready too
museum.warm(scene);
let waiting = false; // the first pictures are being fetched while the visitor looks at the finished tree

let tempo = 1; // slow motion, for the debug page
let last = performance.now(), beat = 1 / 60, shown = false;
function frame(now, draw = true) {
  const raw = now - last; last = now;
  // Follow the screen's own rhythm and ignore small timing errors, so movement stays even.
  const dt = clamp(raw / 1000, 0.002, 1 / 20);
  beat = Math.abs(dt - beat) < beat * 0.35 ? beat + (dt - beat) * 0.12 : dt;
  const still = calm.matches;

  shared.uTurnPrev.value.copy(shared.uTurn.value);
  input.update(beat);
  story.calm = still; story.closeUp = zoomTarget > 1.25;
  story.update(beat);
  if (!input.dragging && !input.holding) museum.drop();
  const finished = mode === 'tree' && story.step.name === 'finished'; if (finished && !waiting && story.age > 0.5) { waiting = true; museum.prepare(); } else if (mode === 'museum' || story.now < 7) waiting = false;
  updateSway(beat, still); if (flight) { flight.time += beat; if (flight.time > flight.seconds + 0.5) flight = null; }
  ending.update(beat, still, sway);
  music.update(museum.loud, mode === 'ending' && ending.ready);
  if (mode !== 'museum' && mode !== 'ending') updateView(beat, still);
  museum.update(beat * tempo, mode === 'museum' ? { x: hand.x, y: hand.y, inside: pointer.inside } : { x: 0, y: 0, inside: false }, still, sway);
  shared.uEye.value.copy(camera.position);
  shared.uAway.value += ((shared.uInside.value > 0.5 ? 1 : 0) - shared.uAway.value) * ease(4, beat);
  turnMatrix(shared.uTurn.value);
  updateHand(beat);
  shared.uTime.value += beat * (still ? 0.35 : 1);
  shared.uFall.value += beat * (still ? 0.35 : 1) * shared.uFallSpeed.value;
  // Shaking the hand sideways pushes the falling snow along with it.
  const gust = story.step.name === 'snow' && !still ? clamp(velocity.x * 0.35, -2.4, 2.4) : 0;
  wind += (gust - wind) * ease(gust ? 3 : 0.7, beat);
  shared.uWind.value.x += wind * beat; shared.uWind.value.y = wind / shared.uFallSpeed.value;
  shared.uFrame.value = beat;
  shared.uShutter.value = still ? 0 : Math.min(2, (1 / 60) / beat) * 0.8; // same blur at any frame rate
  shared.uDrift.value = still ? 0.3 : 1;
  shared.uFine.value = Math.pow(zoom, -0.22) * 0.86 * Math.pow(density, -0.38) * Math.pow(detail, -0.42);
  const few = chooseFew(beat);
  chooseDetail(beat, few);
  motion.step(beat, moment === 'ground' ? null : few);
  if (!draw) return;
  if (real && shared.uAway.value < 0.99 && shared.uShade.value > 0) snowShadow.draw(); // uShade 0: the shadow is not used yet
  museum.drawSides();
  renderer.render(scene, camera);
  if (!shown) { shown = true; document.body.classList.add('ready'); }
}
// While the hand model shares the graphics chip, a very fast screen is drawn every second time, so the hand gets quicker answers.
let handOn = false, rested = false;
renderer.setAnimationLoop((now) => {
  if (handOn && now - last < 9 && !rested) { rested = true; return; }
  rested = false; frame(now);
});

// The graphics card has its own copies by now, so the big lists used to build the scene can go.
for (const thing of [grains, tree, title]) for (const name in thing) if (ArrayBuffer.isView(thing[name])) thing[name] = null;

// --- Debug page: ?tune ---
if (query.has('tune')) {
  const { startTuning } = await import('./tune.js');
  addEventListener('pointerdown', () => music.start(), { once: true }); // there is no Start here, and browsers want a click before any sound
  startTuning({ museum, camera: startCamera, slow: (share) => { tempo = share; }, go(place) { // 0 to 8: a step of the tree. 9: gallery. 10: ending
    if (mode === 'between') return;
    if (!story.begun) { story.begin(); startButton.classList.add('gone'); startButton.disabled = true; }
    if (place === 10) { actions.skipToEnding(); return; }
    if (place < 9) { between(() => { story.enter(place); homeView(); settle(); motion.reset(0.7); }); return; }
    ending.leave(); story.enter(8); settle(); story.elsewhere = true; say(''); mode = 'museum'; shared.uInside.value = shared.uAway.value = 1; museum.enter();
  } });
}

// --- Testing only: ?stats ---
if (query.has('stats')) {
  const box = document.getElementById('stats');
  box.hidden = false;
  const times = []; let before = performance.now();
  const tick = (now) => {
    times.push(now - before); before = now;
    if (times.length === 120) {
      const sorted = [...times].sort((a, b) => a - b), mean = times.reduce((a, b) => a + b) / times.length;
      box.textContent = `${(1000 / mean).toFixed(0)} fps (slowest 5%: ${(1000 / sorted[113]).toFixed(0)})\n${[...parts, ...Object.values(grainMesh.lists)].reduce((n, p) => n + (p.mesh.visible ? p.mesh.geometry.instanceCount : 0), 0).toLocaleString()} of ${grains.count.toLocaleString()} grains\n${chip.match(/(NVIDIA|Intel|AMD)[^(,]*/)?.[0] ?? chip}\n${shared.uRes.value.x} x ${shared.uRes.value.y}`;
      times.length = 0;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  window.lookTest = {
    renderer, scene, camera, shared, frame, motion, grains, lights, story, actions, input, museum, ending, music, mode: () => mode, clock: clock.slice(1).map((t, i) => Math.round(t - clock[i])),
    skip(seconds) { for (let i = 0; i < seconds * 40; i++) frame(last + 25, false); last = performance.now(); }, // jump ahead without drawing
    pose: (y, p = 0, z = 1) => { yaw = yawTarget = y; pitch = pitchTarget = p; zoom = zoomTarget = z; story.step.view.forEach((v, i) => { view[i] = v; }); spin = 0; idle = 0; for (const name in pace) pace[name] = 0; },
  };
}
