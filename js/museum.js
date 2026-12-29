// The gallery: the visitor stands inside a ring of pictures, which only turns left and right. The middle one faces the visitor and the
// others curve round. The idea comes from a reference the group sent. No zoom, no frames. Every picture is shown whole.
// One swipe is always exactly one picture. Works with any number of memories, and goes round without an end.
import * as THREE from 'three';
import { shared } from './scene/particles.js';
import { typeFont } from './scene/title.js';
import { LOOK } from './look.js'; // distance, distortion, blur and light. Try them on the debug page, ?tune
import { Effects, chooseEffects, GLSL_SHEET } from './effects.js';

const TALL = 3.1, WIDE = 4.3;             // all pictures are equally high, unless one is very wide
const FRONT = -13, HIGH = 4.86;          // where the middle picture stands, and its height
const SLOTS = 11;                        // pictures kept ready at once
const RIM = 0.07, FIRST_WAIT = 0.95, NEXT_WAIT = 1.35; // resting the pointer at the side of the screen also moves on
const LIGHT = '2.60';                    // how far the light behind the picture reaches
const ARC = 2.2;                         // radius of the circle the row bends along, in halves of the screen's height
const TAPS = 24;                         // samples for motion blur and soft focus
const LEAN_X = 1.7, LEAN_Y = 0.85, HOLD = 0.7; // parallax: how far the visitor leans, and how much the middle picture stays in place
const FRICTION = 2.4;                    // a thrown ring loses its speed at this rate per second
const PAUSE = 160;                       // milliseconds without scrolling before the ring comes to rest
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const soft = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

// A quiet numbered card, used until the group's picture arrives or when a file is missing.
function placeholder(memory, index) {
  const video = memory.type === 'video', c = document.createElement('canvas');
  c.width = 1200; c.height = video ? 675 : [800, 800, 1350][index % 3];
  if (!video && index % 3 === 2) c.width = 1080;
  const g = c.getContext('2d'), w = c.width, h = c.height, rnd = (n) => { const x = Math.sin(n * 127.1 + index * 311.7) * 43758.5; return x - Math.floor(x); };
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, ['#16283c', '#173538', '#22304a'][index % 3]); sky.addColorStop(1, ['#5d7d95', '#6d9793', '#7b8fae'][index % 3]);
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  for (let layer = 0; layer < 3; layer++) { // snowy hills, different for every number
    g.fillStyle = ['#48667c', '#7e9bae', '#d3e0e8'][layer]; g.beginPath(); g.moveTo(0, h);
    for (let x = 0; x <= w; x += 12) g.lineTo(x, h * (0.6 + layer * 0.12) + Math.sin(x / w * (5 + layer * 2) + rnd(layer) * 6) * h * 0.05 + Math.sin(x / w * 13 + rnd(layer + 5) * 6) * h * 0.012);
    g.lineTo(w, h); g.fill();
  }
  g.fillStyle = 'rgba(234,244,250,.8)';
  for (let i = 0; i < 90; i++) { g.beginPath(); g.arc(rnd(i) * w, rnd(i + 200) * h, 1 + rnd(i + 400) * 2.4, 0, 7); g.fill(); }
  g.textAlign = 'center'; g.fillStyle = '#f4f9fc';
  typeFont(g, h * 0.27, "number"); g.fillText(memory.id, w / 2, h * 0.42);
  typeFont(g, h * 0.042, "text"); g.fillText(video ? 'Video to come' : 'Photo to come', w / 2, h * 0.5);
  return c;
}

// Two kinds of distortion, which can be mixed. Both leave the picture in the middle straight and sharp.
//   glass: pictures away from the middle look as if seen through thick curved glass with slow waves. The outline bends too, so they stay whole
//   lens:  one camera lens for the whole view. Towards the edges of the screen it bends inwards, or outwards when the value is negative, and loses focus
const lens = 'uniform vec2 uAxis; uniform float uClear, uLens, uWide, uBend, uCircle, uUnit; float past(float r) { return max(r - uClear, 0.0); }';
// The sheet is a little larger than the picture, so blur has room to spill over its sides.
const plain = `${lens} uniform vec2 uSize; uniform float uSmear; varying vec2 vUv, vEye;
  void main() {
    vec2 room = 1.0 + vec2(uSmear + 0.1, 0.1); vUv = (uv - 0.5) * room + 0.5;
    vec4 clip = projectionMatrix * modelViewMatrix * vec4(position.xy * room, 0.0, 1.0);
    vec2 p = (clip.xy / clip.w - uAxis) * vec2(uWide, 1.0); float r = length(p), t = past(r);
    p *= 1.0 - uLens * uBend * t * t / (1.0 + 0.55 * t)  / max(r, 0.001);
    // The circle: how high the row is at this place on the screen. Flat over the middle picture, then along the arc.
    float side = clamp(abs(p.x) - ${(WIDE / 2).toFixed(2)} * uUnit, 0.0, ${(ARC * 0.95).toFixed(3)}), arc = ${ARC.toFixed(2)} - sqrt(${(ARC * ARC).toFixed(3)} - side * side);
    float high = position.y * room.y * uSize.y * uUnit * max(0.2, 1.0 + uCircle * arc / (${(TALL / 2).toFixed(2)} * uUnit));
    p.y = mix(p.y, high, uLens * min(1.0, abs(uCircle) * 2.0)); vEye = p;
    clip.xy = (p / vec2(uWide, 1.0) + uAxis) * clip.w; gl_Position = clip;
  }`;
const pictureShader = `${lens}
  varying vec2 vUv, vEye; uniform sampler2D map; uniform vec2 uSize, uRes; uniform float uFormed, uGlow, uShow, uNear, uSmear, uWarp, uTime, uGlass, uRipple, uDefocus, uFringe, uWave, uFlow, uEdges, uSide, uRound;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  ${GLSL_SHEET}
  float edge(vec2 uv) { vec2 q = abs((uv - 0.5) * uSize) - uSize * 0.5 + uRound; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRound; }
  vec2 glass(vec2 uv, float much) {
    vec2 c = uv - 0.5;
    c += much * uRipple * 0.011 * vec2(sin(c.y * 9.0 + uTime * 0.7), sin(c.x * 8.0 - uTime * 0.6));
    return 0.5 + c * (1.0 + much * uGlass * 0.62 * (dot(c, c) - 0.25));
  }
  // Waves that travel over the whole view, from picture to picture: three crossing swells, never quite repeating.
  float swell(vec2 p) {
    return 0.5 * sin(dot(p, vec2(4.2, 1.3)) - uFlow * 1.15) + 0.3 * sin(dot(p, vec2(-2.1, 5.3)) - uFlow * 0.83 + 0.7 * sin(p.x * 1.7 + uFlow * 0.31)) + 0.2 * sin(dot(p, vec2(7.3, -4.9)) - uFlow * 1.6);
  }
  void main() {
    // The slope of a wave bends the light, like water. Red, green and blue bend by different amounts, most on the crests.
    float much = uWave * uWarp, high = swell(vEye); vec2 slope = (vec2(swell(vEye + vec2(0.01, 0.0)), swell(vEye + vec2(0.0, 0.01))) - high) * 100.0;
    vec2 bend = slope * much * 3.2 * uRes.y / 1080.0, wave = dFdx(vUv) * bend.x + dFdy(vUv) * bend.y; float split = uFringe * mix(1.0, 0.25 + 1.7 * smoothstep(-0.55, 0.75, high), min(1.0, much));
    vec2 seen = glass(vUv, uWarp) + wave, dx = dFdx(seen), dy = dFdy(seen);
    float fine = max(fwidth(edge(seen)), 1e-4), r = length(vEye), t = uLens * min(past(r), 1.4), unit = uRes.y / 1080.0;
    float smear = uSmear * mix(1.0, smoothstep(uClear * 0.55, uClear + 0.45, r), uEdges); // motion blur grows towards the edges of the screen
    float defocus = uDefocus * smoothstep(0.0, 1.1, t) * unit; // radius of the blur disc in pixels
    vec2 out_ = vEye / max(r, 0.001) * split * t * t * unit * min(1.0, abs(uBend) * 4.0 + uDefocus * 0.2), part = dx * out_.x + dy * out_.y + glass(vUv, uWarp * (1.0 - 0.08 * split)) + wave - seen + wave * 0.11 * split;
    float apart = length(part / max(vec2(length(vec2(dx.x, dy.x)), length(vec2(dx.y, dy.y))), 1e-6)); // in pixels
    bool blurred = smear > 0.003 || defocus > 0.4 || apart > 0.35; float steps = blurred ? ${TAPS}.0 : 1.0, inside = 0.0;
    float shift = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); // a different start for every pixel, so no separate copies show
    vec3 sum = vec3(0.0); vec2 gx = dx * (blurred ? 1.7 : 1.0), gy = dy * (blurred ? 1.7 : 1.0);
    for (int i = 0; i < ${TAPS}; i++) { // each sample is one moment of the movement and one spot of the lens opening
      if (float(i) >= steps) break;
      vec2 at = seen; float hue = 0.0;
      if (blurred) {
        float n = mod(float(i) * 7.0, steps), turn = n * 2.399963; vec2 spot = sqrt((n + 0.5) / steps) * defocus * vec2(cos(turn), sin(turn));
        at = glass(vUv + vec2(smear * ((float(i) + shift) / steps - 0.5), 0.0), uWarp) + wave + dx * spot.x + dy * spot.y;
        hue = (mod(float(i) * 11.0, steps) + shift) / steps - 0.5; // each colour is spread a little too, so they run into each other like a rainbow
      }
      float here = clamp(0.5 - edge(at) / fine, 0.0, 1.0);
      if (here <= 0.0) continue; // beside the picture: it would count for nothing
      sum += here * vec3(textureGrad(map, at + part * (hue - 1.0), gx, gy).r, textureGrad(map, at + part * hue, gx, gy).g, textureGrad(map, at + part * (hue + 1.0), gx, gy).b); inside += here;
    }
    // The first time a picture comes into view, its grains settle into place.
    float seed = hash(floor(vUv * uSize * 60.0)), there = smoothstep(seed * 0.7, seed * 0.7 + 0.3, uFormed);
    vec3 photo = mix(vec3(0.05, 0.075, 0.11), sum / max(inside, 1e-4), there) * (mix(uSide, 1.0, uNear) + 0.12 * uGlow) * (1.0 + 0.07 * min(much, 1.5) * high) * (1.0 - 0.22 * t * t * clamp(uBend * 4.0, 0.0, 1.0));
    vec4 shown = appear(vUv, photo); // some pictures come in their own way (effects.js)
    gl_FragColor = vec4(shown.rgb, inside / steps * uShow * shown.w);
  }`;
// The picture in the middle throws a little of its own colours into the dark behind it.
const lightShader = `varying vec2 vUv; uniform sampler2D map; uniform vec2 uSize, uSheet; uniform float uMuch;
  void main() {
    vec2 p = (vUv - 0.5) * uSheet, q = abs(p) - uSize * 0.5; float d = length(max(q, 0.0)), fade = smoothstep(${LIGHT}, 0.0, d);
    vec2 at = clamp(p / uSize + 0.5, 0.08, 0.92); vec3 c = vec3(0.0);
    for (int i = 0; i < 9; i++) c += textureLod(map, clamp(at + vec2(float(i % 3) - 1.0, float(i / 3) - 1.0) * 0.12, 0.04, 0.96), 6.0).rgb / 9.0;
    float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5; // hides steps in the soft gradient
    gl_FragColor = vec4(max(c * fade * fade * fade * uMuch + grain / 255.0, 0.0), 1.0);
  }`;

// For built-in graphics (light = true). The pictures at the sides are out of focus on purpose, and that blur is by far the most work in the gallery.
// So they are worked out at SMALL size and then enlarged with a sharp filter. Everything else, with the middle picture, keeps the full resolution.
// Neighbours go to different sheets, so their soft edges never count twice.
const SMALL = 0.5, ASIDE = 0.6; // size, and how many places from the middle a picture has to be
const enlarge = `uniform sampler2D tSmall; uniform vec2 uRes;
  void main() { // Catmull-Rom: sharper than plain enlarging. Five looks instead of sixteen
    vec2 size = vec2(textureSize(tSmall, 0)), at = gl_FragCoord.xy / uRes * size, mid = floor(at - 0.5) + 0.5, f = at - mid;
    vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w12 = w1 + w2;
    vec2 a = (mid - 1.0) / size, b = (mid + w2 / w12) / size, c = (mid + 2.0) / size;
    vec4 low = texture2D(tSmall, b), sum = low * w12.x * w12.y + texture2D(tSmall, vec2(a.x, b.y)) * w0.x * w12.y + texture2D(tSmall, vec2(c.x, b.y)) * w3.x * w12.y + texture2D(tSmall, vec2(b.x, a.y)) * w12.x * w0.y + texture2D(tSmall, vec2(b.x, c.y)) * w12.x * w3.y;
    sum /= w12.x * w12.y + (w0.x + w3.x) * w12.y + (w0.y + w3.y) * w12.x;
    sum.a = clamp(sum.a, 0.0, 1.0); gl_FragColor = vec4(clamp(sum.rgb, 0.0, sum.a), sum.a);
  }`;

export class Museum {
  constructor({ scene, camera, renderer, treeGrains, memories, onHint, onDone, light = false }) {
    Object.assign(this, { camera, renderer, effects: new Effects(treeGrains), onHint, onDone, memories });
    this.count = memories.length; this.group = new THREE.Group(); this.group.visible = false; scene.add(this.group);
    this.at = 0; this.glide = 0; this.speed = 0; this.dragged = 0; // picture in the middle, where the wall really is, its speed, and the hand's pull
    this.quiet = false; // videos start by themselves with their sound. Once it is switched off, the next ones stay silent too
    this.seen = new Set(); this.show = 0; this.hover = null;
    this.age = this.still = this.linger = this.lead = 0; // lead: the goal, softened, so every move starts gently
    this.position = new THREE.Vector3(); this.facing = new THREE.Quaternion();
    this.rim = { side: 0, time: 0, runs: 0, calm: 0, ready: false };

    this.items = this.hang(memories);
    this.lens = { uAxis: { value: new THREE.Vector2() }, uClear: { value: 1 }, uLens: { value: 0 }, uWide: { value: 1 },
      uBend: { value: 0 }, uCircle: { value: 0 }, uUnit: { value: 0.2 }, uDefocus: { value: 0 }, uFringe: { value: 0 }, uWave: { value: 0 }, uFlow: { value: 0 }, uGlass: { value: 0 }, uRipple: { value: 0 }, uEdges: { value: 1 }, uSide: { value: 1 }, uRound: { value: 0 } }; // shared by all pictures
    const page = document.getElementById('labels');
    this.slots = Array.from({ length: SLOTS }, () => {
      const material = new THREE.ShaderMaterial({ vertexShader: plain, fragmentShader: pictureShader, transparent: true, depthWrite: false,
        uniforms: { map: { value: null }, uSize: { value: new THREE.Vector2(3, 2) }, uFormed: { value: 0 }, uGlow: { value: 0 }, uShow: { value: 0 }, uNear: { value: 0 }, uSmear: { value: 0 }, uWarp: { value: 0 }, uTime: shared.uTime, uRes: shared.uRes, ...this.lens, ...this.effects.own() } });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 32, 20), material); mesh.renderOrder = 3; this.group.add(mesh);
      const label = document.createElement('section'); label.className = 'label'; label.innerHTML = '<p class="number"></p>'; page.append(label);
      return { mesh, label, place: null, item: null, glow: 0 };
    });
    this.lights = [0, 1].map(() => {
      const material = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: lightShader,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { map: { value: null }, uSize: { value: new THREE.Vector2(3, 2) }, uSheet: { value: new THREE.Vector2(3, 2) }, uMuch: { value: 0 } } });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material); mesh.renderOrder = 2; this.group.add(mesh); return mesh;
    });
    if (light) {
      this.small = [0, 1].map(() => new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false })); this.aside = new THREE.Scene(); this.aside.matrixWorldAutoUpdate = false;
      for (const s of this.slots) {
        s.full = s.mesh.material; s.copy = new THREE.Mesh(s.mesh.geometry, s.full); s.copy.matrixAutoUpdate = false; s.copy.frustumCulled = false; this.aside.add(s.copy);
        s.cheap = new THREE.ShaderMaterial({ vertexShader: plain, fragmentShader: enlarge, transparent: true, depthWrite: false, premultipliedAlpha: true, uniforms: { ...s.full.uniforms, tSmall: { value: null } } });
      }
    }
    this.element = document.getElementById('picture'); this.sound = document.getElementById('sound'); this.spoken = document.getElementById('spoken');
    this.sound.addEventListener('click', () => { const v = this.video; if (v) { v.muted = !v.muted; this.quiet = v.muted; this.tellSound(); } });
    this.arrows = [-1, 1].map((side) => {
      const b = document.getElementById(side < 0 ? 'earlier' : 'later'); b.addEventListener('click', () => { this.swipe(-side); b.blur(); }); return b;
    });
  }
  hang(memories) { const items = memories.map((memory, index) => ({ memory, index, state: 'far', w: 4.1, h: TALL, formed: 0 })); chooseEffects(items); return items; }
  // Other pictures in the same gallery.
  fill(memories) {
    this.hideFlat(); this.effects.clear(); for (const item of this.items) { if (item.state === 'ready') this.unload(item); item.state = 'gone'; }
    this.memories = memories; this.count = memories.length; this.items = this.hang(memories); this.at = this.glide = this.lead = this.speed = this.dragged = 0; this.seen.clear();
    for (const s of this.slots) { s.place = null; s.mesh.visible = false; } for (const l of this.lights) l.visible = false;
  }
  get video() { return this.element.querySelector('video'); }
  get loud() { const v = this.flat && this.video; return Boolean(v && !v.paused && !v.muted && this.flat.memory.sound !== false); } // a video is speaking
  tellSound() { this.sound.textContent = this.video?.muted ? 'Sound on' : 'Sound off'; }
  mute(on) { this.silent = on; if (this.video) { this.video.muted = on || this.quiet; this.tellSound(); } }
  wrap(i) { return ((i % this.count) + this.count) % this.count; }
  get now() { return this.items[this.wrap(this.at)]; }

  // --- Loading: only pictures close to the visitor are kept in memory ---
  load(item) {
    item.state = 'loading';
    const { memory } = item, still = memory.type === 'video' ? memory.poster : memory.src;
    const use = (source, w, h) => {
      if (item.state !== 'loading') return;
      const texture = new THREE.Texture(source);
      texture.generateMipmaps = true; texture.minFilter = THREE.LinearMipmapLinearFilter; texture.anisotropy = 8; texture.needsUpdate = true;
      const aspect = w / h, wide = Math.min(WIDE, TALL * aspect);
      Object.assign(item, { texture, source, w: wide, h: wide / aspect, state: 'ready' });
      this.renderer.initTexture(texture); // on the graphics card before its moment, so nothing stutters
    };
    const fallback = () => { const c = placeholder(memory, item.index); use(c, c.width, c.height); };
    if (!still) { fallback(); return; }
    const image = new Image(); image.decoding = 'async';
    image.onload = () => image.decode().catch(() => {}).then(() => use(image, image.naturalWidth, image.naturalHeight));
    image.onerror = fallback; image.src = still;
  }
  unload(item) { item.texture?.dispose(); item.texture = item.source = null; item.state = 'far'; }

  prepare() { // as soon as the tree is finished: the first pictures, one after another
    for (let i = 0; i < SLOTS; i++) { const item = this.items[this.wrap(i % 2 ? (i + 1) / 2 : -i / 2)]; setTimeout(() => { if (item.state === 'far') this.load(item); }, i * 260); }
  }

  // --- What the visitor does ---
  // Draws everything of the gallery once behind the loading screen, so the graphics card has it ready and the way in never stutters.
  warm(scene) {
    const c = document.createElement('canvas'); c.width = c.height = 4; const map = new THREE.CanvasTexture(c), was = [this.camera.position.clone(), this.camera.quaternion.clone()];
    this.camera.position.set(0, HIGH, 0); this.camera.quaternion.identity(); this.camera.updateMatrixWorld(); this.group.visible = true;
    for (const mesh of [...this.slots.map((s) => s.mesh), ...this.lights]) { mesh.visible = true; mesh.position.set(0, HIGH, FRONT); mesh.scale.set(3, 2, 1); mesh.material.uniforms.map.value = map; }
    this.renderer.render(scene, this.camera); if (this.small) { this.drawSides(true); this.renderer.render(scene, this.camera); }
    for (const mesh of [...this.slots.map((s) => s.mesh), ...this.lights]) { mesh.visible = false; mesh.material.uniforms.map.value = null; }
    for (const s of this.slots) if (s.full) s.mesh.material = s.full;
    this.group.visible = false; map.dispose(); this.camera.position.copy(was[0]); this.camera.quaternion.copy(was[1]); this.camera.updateMatrixWorld();
  }
  // Just before the scene is drawn: the pictures at the sides, small. everything: also those that cannot be seen yet, to have them ready.
  drawSides(everything = false) {
    if (!this.small || !this.group.visible) return;
    const r = this.renderer, res = shared.uRes.value, w = res.x, h = res.y, aside = (s) => everything || (s.mesh.visible && Math.abs(s.place - this.glide) > ASIDE), odd = (s) => (everything ? this.slots.indexOf(s) : Math.abs(s.place)) % 2;
    r.setClearColor(0x000000, 0); res.set(Math.ceil(w * SMALL), Math.ceil(h * SMALL));
    this.small.forEach((sheet, i) => {
      let any = false;
      for (const s of this.slots) { s.copy.visible = aside(s) && odd(s) === i; if (s.copy.visible) { any = true; s.mesh.updateWorldMatrix(true, false); s.copy.matrixWorld.copy(s.mesh.matrixWorld); s.cheap.uniforms.tSmall.value = sheet.texture; } }
      if (!any) return;
      if (sheet.width !== res.x || sheet.height !== res.y) sheet.setSize(res.x, res.y);
      r.setRenderTarget(sheet); r.render(this.aside, this.camera);
    });
    r.setRenderTarget(null); res.set(w, h);
    for (const s of this.slots) s.mesh.material = aside(s) ? s.cheap : s.full;
  }
  // Where the visitor stands: far enough to see one whole picture, also in a narrow window.
  eye() { const tall = 2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)); return new THREE.Vector3(0, HIGH, FRONT + Math.max(LOOK.stand, (WIDE + 0.5) / (tall * this.camera.aspect * 0.86))); }
  // flight: the movement that brings the visitor here from the tree. Without one, the camera glides over by itself.
  enter(flight = null) {
    this.flight = flight; this.flightFrom = flight?.share;
    this.active = true; this.group.visible = true; this.at = this.glide = this.lead = this.speed = this.dragged = 0; this.pulling = this.scrolling = false; this.seen.clear();
    for (const i of this.items) i.formed = 0;
    this.effects.clear();
    this.age = this.linger = this.still = this.waited = 0; this.finished = this.touched = false; this.rim.ready = false; this.rim.calm = 0;
  }
  leave() { this.active = false; this.flight = null; this.effects.stop(); this.hideFlat(); this.arrows.forEach((b) => b.classList.remove('on')); }

  // One picture to the left (direction 1) or right (direction -1), never more.
  swipe(direction) {
    if (!this.active || !direction || this.age < 1.2) return;
    this.rest();
    if (!this.stay && direction < 0 && this.seen.size === this.count && this.still > 0.4) { this.finish(); return; }
    // Quick key presses may add up, but the wall never runs more than two pictures behind.
    if (Math.abs(this.at - Math.sign(direction) - this.glide) > 2.4) return;
    this.at -= Math.sign(direction); this.moved();
  }
  moved() { this.coast = 0; this.touched = true; this.still = this.linger = 0; this.rim.ready = false; this.rim.calm = 0; this.hideFlat(); this.effects.stop(); }
  // Dragging and scrolling move the ring freely, past as many pictures as wanted. Afterwards it glides on to rest on a picture.
  pull(amount) {
    if (!amount) return;
    this.dragged += amount; this.pulled = (this.pulled ?? 0) + amount; this.going = Math.sign(amount);
    const whole = Math.round(this.dragged); this.at += whole; this.dragged -= whole;
    this.moved();
  }
  rest() { // a small push is enough to reach the next picture in that direction
    if (!this.pulling && !this.scrolling) return;
    const goal = this.at + this.dragged, thrown = this.pulling && !this.calm && LOOK.inertia > 0 ? clamp(this.flick, -9, 9) : 0; this.at = this.going > 0 ? Math.floor(goal + 0.86) : Math.ceil(goal - 0.86);
    if (Math.abs(thrown) > 0.5) { // let go while moving: the ring keeps its speed and friction slows it down. It is aimed at the picture where it would stop
      const stop = Math.round(goal + thrown * LOOK.inertia / FRICTION), way = Math.sign(thrown), next = way > 0 ? Math.floor(goal + 0.86) : Math.ceil(goal - 0.86);
      this.at = clamp(way > 0 ? Math.max(stop, next) : Math.min(stop, next), Math.round(this.glide) - 5, Math.round(this.glide) + 5);
      const far = Math.abs(this.at - this.glide); this.speed = thrown; this.lead = this.at;
      this.coast = clamp(Math.abs(thrown) / Math.max(0.2, far), 2.6, LOOK.speed); // with just this strength the end comes by friction alone, without a push
    }
    this.flick = 0; this.dragged = 0; this.pulling = this.scrolling = false; this.still = 0;
  }
  drag(pixels) { if (!this.active) return; this.scrolling = false; this.pulling = true; this.pull(-pixels / this.perPicture); }
  drop() { if (this.pulling) this.rest(); }
  // One click of a mouse wheel is one picture. A touchpad or a fast wheel moves the ring along with the fingers.
  scroll(pixels) {
    if (!this.active || !pixels || this.age < 1.2 || this.pulling) return;
    const now = performance.now(), gap = now - (this.scrolledAt ?? 0); this.scrolledAt = now;
    if (!this.scrolling && (Math.abs(pixels) > 90 && gap > 60 || (!this.stay && pixels > 0 && this.seen.size === this.count && this.still > 0.4))) { this.swipe(-Math.sign(pixels)); return; }
    this.scrolling = true; this.pull(clamp(pixels / this.perPicture, -0.35, 0.35));
  }
  // A click or pinch brings a picture at the side to the middle, or stops and starts a video there.
  choose(pointer) {
    if (this.age < 1.2) return;
    const side = this.sideOf(pointer); if (side) { this.swipe(-side); return; }
    if (this.hover !== null && this.hover !== this.at) { this.swipe(-Math.sign(this.hover - this.at)); return; }
    const v = this.flat && this.video; if (v) v.paused ? v.play().catch(() => {}) : v.pause();
  }
  back() { return true; }
  finish() { if (this.finished || this.stay) return; // stay: the debug page never moves on by itself
    this.finished = true; this.hideFlat(); this.onDone(); }
  sideOf(pointer) { return !pointer?.inside ? 0 : pointer.x < -1 + RIM * 2 ? -1 : pointer.x > 1 - RIM * 2 ? 1 : 0; }

  // --- A video plays in the page itself, laid exactly over the middle picture ---
  showFlat(item) {
    this.flat = item; const { memory } = item, node = document.createElement('video');
    node.muted = this.quiet || Boolean(this.silent); node.loop = !(LOOK.rest > 0); node.playsInline = true;
    node.setAttribute('aria-label', memory.alt || memory.title || `Video ${item.index + 1}`); this.play(node, item);
    this.element.replaceChildren(node); // its still picture in the ring shows until the film is ready, then the film fades in over it
    node.addEventListener('playing', () => { if (this.video === node && this.flat) this.element.classList.add('on'); }, { once: true });
    this.sound.hidden = memory.sound === false; this.tellSound();
  }
  // The whole video is fetched first, so it can go round without a stop. Its still picture shows until then.
  async play(node, item) {
    try { const answer = await fetch(item.memory.src); if (!answer.ok) throw new Error(answer.status); const film = URL.createObjectURL(await answer.blob()); if (this.flat !== item || this.video !== node) { URL.revokeObjectURL(film); return; } this.film = film; node.src = film; }
    catch { node.remove(); this.sound.hidden = true; return; }
    node.addEventListener('error', () => { node.remove(); this.sound.hidden = true; });
    node.play().catch(() => { node.muted = true; this.tellSound(); node.play().catch(() => {}); }); // some browsers only allow silent videos
  }
  // The ring takes over the very frame the video stopped at, so nothing jumps when it moves on.
  keepFrame(item, video) {
    if (!video || video.readyState < 2 || item.state !== 'ready' || !this.element.classList.contains('on')) return;
    const c = document.createElement('canvas'), w = c.width = Math.min(1280, video.videoWidth), h = c.height = Math.round(w * item.h / item.w);
    const k = Math.max(w / video.videoWidth, h / video.videoHeight), vw = video.videoWidth * k, vh = video.videoHeight * k;
    c.getContext('2d').drawImage(video, (w - vw) / 2, (h - vh) / 2, vw, vh);
    const texture = new THREE.Texture(c); texture.generateMipmaps = true; texture.minFilter = THREE.LinearMipmapLinearFilter; texture.anisotropy = 8; texture.needsUpdate = true;
    item.texture.dispose(); item.texture = texture; item.source = c;
  }
  hideFlat() { if (!this.flat) return; this.video?.pause(); this.keepFrame(this.flat, this.video); this.flat = null; if (this.film) { const film = this.film; this.film = null; setTimeout(() => URL.revokeObjectURL(film), 1000); } this.element.classList.remove('on'); this.sound.hidden = true; }

  // The angle between two neighbours depends on how wide they are, so the space between them is always the same.
  turn(place) { return ((this.items[this.wrap(place)].w + this.items[this.wrap(place + 1)].w) / 2 + LOOK.gap) / LOOK.ring; }

  // Where the edge of a picture is on the screen, bent in the same way as in the shader. Used to know what the pointer is on.
  outline(slot) {
    const { uAxis, uClear, uLens, uWide, uUnit } = this.lens, at = new THREE.Vector3(), points = [], N = 6; slot.mesh.updateMatrixWorld();
    const add = (x, y) => {
      at.set(x, y, 0).applyMatrix4(slot.mesh.matrixWorld).project(this.camera); let px = (at.x - uAxis.value.x) * uWide.value, py = at.y - uAxis.value.y;
      const r = Math.hypot(px, py), t = Math.max(0, r - uClear.value), k = 1 - uLens.value * LOOK.lens * t * t / (1 + 0.55 * t) / Math.max(r, 0.001); px *= k; py *= k;
      const side = clamp(Math.abs(px) - WIDE / 2 * uUnit.value, 0, ARC * 0.95), arc = ARC - Math.sqrt(ARC * ARC - side * side);
      const high = y * slot.item.h * uUnit.value * Math.max(0.2, 1 + LOOK.circle * arc / (TALL / 2 * uUnit.value)); py += (high - py) * uLens.value * Math.min(1, Math.abs(LOOK.circle) * 2);
      points.push([px / uWide.value + uAxis.value.x, py + uAxis.value.y]);
    };
    for (let i = 0; i < N; i++) add(i / N - 0.5, 0.5); for (let i = 0; i < N; i++) add(0.5, 0.5 - i / N); for (let i = 0; i < N; i++) add(0.5 - i / N, -0.5); for (let i = 0; i < N; i++) add(-0.5, i / N - 0.5);
    return { holds: (x, y) => { let inside = false; for (let i = 0, j = points.length - 1; i < points.length; j = i++) { const [ax, ay] = points[i], [bx, by] = points[j]; if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside; } return inside; } };
  }

  // --- Every frame ---
  // lean: where the hand or mouse is, softened, -1 to 1. The visitor's head follows it, so near things slide past far ones.
  update(dt, pointer, calm, lean) {
    this.show += ((this.active ? 1 : 0) - this.show) * ease(this.active ? 1.7 : 6, dt);
    if (!this.active && this.show < 0.01) { if (this.group.visible) { this.group.visible = false; this.camera.updateProjectionMatrix(); for (const s of this.slots) s.label.style.visibility = 'hidden'; for (const item of this.items) if (item.state === 'ready') this.unload(item); } return; }
    shared.uGather.value = 0;
    this.age += dt;

    // The ring turns like something heavy on good rails: it starts softly, never overshoots, and stops exactly.
    if (this.scrolling && performance.now() - this.scrolledAt > PAUSE) this.rest();
    const goal = this.at + this.dragged, stiff = this.pulling ? 24 : this.coast ? this.coast : calm ? 8 : this.scrolling ? LOOK.speed * 1.3 : LOOK.speed, soften = this.pulling ? (this.byHand ? 26 : 60) : 17, speedBefore = this.speed; this.calm = calm;
    this.flick = this.pulling ? (this.flick ?? 0) + ((this.pulled ?? 0) / dt - (this.flick ?? 0)) * ease(13, dt) : 0; this.pulled = 0; // the speed of the hand or mouse, in pictures per second
    if (this.coast) this.coast += (LOOK.speed - this.coast) * ease(1.3, dt);
    // Every picture is a magnet: it holds the ring a little, and past the middle between two pictures the next one pulls it in.
    // The brake grows with the pull, so the ring clicks into place and gives only a hair, like something with weight. Above about 4 a swipe could no longer get away.
    const magnet = calm ? 0 : clamp(LOOK.magnet, 0, 3.5), round = Math.PI * 2;
    for (let left = dt; left > 1e-5; left -= 0.008) {
      const h = Math.min(left, 0.008), at = this.glide * round; this.lead += (goal - this.lead) * ease(soften, h);
      this.speed += ((this.lead - this.glide - magnet * Math.sin(at) / round) * stiff * stiff - (calm ? 2 : 1.72) * stiff * Math.sqrt(1 + magnet * Math.max(0, Math.cos(at))) * this.speed) * h; this.glide += this.speed * h;
    }
    const settled = !this.pulling && !this.scrolling && Math.abs(this.at - this.glide) < 0.006; if (settled && Math.abs(this.speed) < 0.02) { this.glide = this.lead = this.at; this.speed = this.coast = 0; }
    const push = clamp((this.speed - speedBefore) / dt, -60, 60) * (calm ? 0 : LOOK.swing);
    this.still = settled ? this.still + dt : 0;

    // Resting the pointer at the side of the screen moves on by itself, but only if it came from a calm moment in the middle.
    // A swipe often ends at the side, and that must not undo it.
    const side = this.active && this.age > 2.5 && !this.pulling ? this.sideOf(pointer) : 0, rim = this.rim;
    if (!side) { rim.calm += dt; rim.ready = rim.calm > 0.7; rim.side = rim.time = rim.runs = 0; } else if (rim.ready || rim.runs) {
      if (side !== rim.side) { rim.side = side; rim.time = 0; rim.runs = 0; }
      rim.time += dt; const wait = rim.runs ? NEXT_WAIT : FIRST_WAIT;
      if (rim.time > wait && settled) { const runs = rim.runs + 1; this.swipe(-side); rim.side = side; rim.runs = runs; rim.time = 0; }
    }
    this.arrows.forEach((b, i) => {
      const mine = side === (i ? 1 : -1) && (rim.ready || rim.runs > 0); b.classList.toggle('on', this.active && this.age > 1.6); b.classList.toggle('near', mine);
      b.style.setProperty('--full', mine ? clamp(rim.time / (rim.runs ? NEXT_WAIT : FIRST_WAIT), 0, 1).toFixed(3) : 0);
    });

    // The middle picture and its neighbours on both sides.
    const camera = this.camera, half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), middle = Math.round(this.glide), reach = (SLOTS - 1) / 2, wanted = new Set();
    for (let place = middle - reach; place <= middle + reach; place++) {
      const slot = this.slots[((place % SLOTS) + SLOTS) % SLOTS], item = this.items[this.wrap(place)]; wanted.add(item);
      if (slot.place !== place || slot.item !== item) { slot.place = place; slot.item = item; slot.glow = 0; slot.label.firstElementChild.textContent = `${item.index + 1} of ${this.count}`; }
      if (item.state === 'far') this.load(item);
    }
    for (const item of this.items) if (item.state === 'ready' && !wanted.has(item)) this.unload(item);

    const item = this.now, ready = item.state === 'ready';
    // The visitor stands still and looks straight ahead.
    const tall = 2 * half, eye = this.eye();
    if (this.age < dt * 1.5) { this.position.copy(camera.position); this.facing.copy(camera.quaternion); this.arrive = 0; } // carry on from inside the tree
    this.arrive = Math.min(1, (this.arrive ?? 0) + dt / 2.4);
    if (this.flight) { // still flying in: the same curve goes on to its end
      this.flight.place(camera); this.position.copy(camera.position); this.facing.copy(camera.quaternion);
      this.arrive = clamp((this.flight.share - this.flightFrom) / (1 - this.flightFrom), 0, 1); if (this.arrive >= 1) this.flight = null;
    } else if (this.arrive < 1) { this.position.lerp(eye, ease(1 + 9 * this.arrive ** 2, dt)); this.facing.slerp(new THREE.Quaternion(), ease(3, dt)); } else { this.position.copy(eye); this.facing.identity(); }
    const far = this.position.z - FRONT, come = soft(this.arrive) * this.show, leanX = lean.x * LEAN_X * come * LOOK.parallax, leanY = lean.y * LEAN_Y * come * LOOK.parallax;
    camera.position.copy(this.position); camera.position.x += leanX; camera.position.y += leanY; camera.quaternion.copy(this.facing); camera.updateMatrixWorld();
    // The view is shifted, not turned. So the middle picture keeps its exact shape and a video still fits over it.
    camera.updateProjectionMatrix(); const e = camera.projectionMatrix.elements; e[8] = -HOLD * e[0] * leanX / far; e[9] = -HOLD * e[5] * leanY / far;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    const pixel = innerHeight / (tall * far), slideX = -(1 - HOLD) * leanX * pixel, slideY = (1 - HOLD) * leanY * pixel, sweep = calm ? 0 : Math.abs(this.speed) * LOOK.blur, base = Math.floor(this.glide), start = -(this.glide - base) * this.turn(base);
    this.perPicture = this.turn(base) * LOOK.ring * pixel; // pixels from one picture to the next

    const { uAxis, uClear, uLens, uWide } = this.lens; // the lens is centred on the middle picture, and clear up to its corners
    uAxis.value.set(2 * slideX / innerWidth, -2 * slideY / innerHeight); uClear.value = Math.hypot(WIDE, TALL) * pixel / innerHeight; uWide.value = camera.aspect; uLens.value = come;
    const set = this.lens; set.uBend.value = LOOK.lens; set.uCircle.value = LOOK.circle; set.uUnit.value = 2 * pixel / innerHeight; set.uDefocus.value = LOOK.defocus; set.uFringe.value = LOOK.fringe; set.uWave.value = calm ? 0 : LOOK.wave; set.uFlow.value += dt * LOOK.waves; set.uGlass.value = LOOK.glass; set.uRipple.value = calm ? 0 : LOOK.ripple;
    set.uEdges.value = LOOK.edges; set.uSide.value = LOOK.side; set.uRound.value = LOOK.corner;

    for (const s of this.slots) {
      const it = s.item, u = (s.full ?? s.mesh.material).uniforms, off = s.place - this.glide, central = s.place === this.at;
      let angle = start; for (let p = base; p < s.place; p++) angle += this.turn(p); for (let p = base; p > s.place; p--) angle -= this.turn(p - 1);
      s.mesh.visible = it.state === 'ready' && Math.abs(angle) < 1.6;
      // Each picture hangs loosely: it lags behind when the ring speeds up, and swings out when it stops. Those further away are a little slower.
      const loose = 11 - Math.min(4, Math.abs(off)) * 0.9; s.swing ??= 0; s.swinging ??= 0;
      for (let left = dt; left > 1e-5; left -= 0.008) { const h = Math.min(left, 0.008); s.swinging += (-loose * loose * s.swing - 0.62 * loose * s.swinging + push * 0.55) * h; s.swing = clamp(s.swing + s.swinging * h, -0.3, 0.3); }
      if (Math.abs(s.swing) < 0.0006 && Math.abs(s.swinging) < 0.006) s.swing = s.swinging = 0;
      if (it.state === 'ready' && this.age > 0.9 && Math.abs(off) < 3.8) it.formed = this.age > 3.5 ? 1 : Math.min(1, it.formed + dt / (calm ? 0.3 : 1.1)); // only on arrival from the tree. Later, also in a throw, a picture is simply there
      s.glow += ((s.place === this.hover && !central ? 0.8 : 0) - s.glow) * ease(8, dt);
      s.mesh.position.set(LOOK.ring * Math.sin(angle), HIGH, FRONT + LOOK.ring * (1 - Math.cos(angle))); s.mesh.rotation.y = -angle + s.swing; s.mesh.scale.set(it.w, it.h, 1);
      u.map.value = it.texture; u.uSize.value.set(it.w, it.h); u.uFormed.value = it.formed; u.uGlow.value = s.glow; u.uShow.value = this.show;
      u.uSmear.value = Math.min(0.2, sweep * this.turn(base) * LOOK.ring / it.w); u.uWarp.value = soft((Math.abs(off) - 0.12) / 1.3) * come; u.uNear.value = soft(1.3 - Math.abs(off));
      this.effects.dress(u, it); if (it.effect) u.uFormed.value = 1;
      if (central && it.texture) { // the grains need to know where the middle picture is, and its colours
        shared.uPicAt.value.copy(s.mesh.position); shared.uPicAt.value.z += 0.03; shared.uPicRight.value.set(Math.cos(angle) * it.w / 2, 0, Math.sin(angle) * it.w / 2);
        shared.uPicUp.value.set(0, it.h / 2, 0); shared.tPhoto.value = it.texture;
      }
      const seen = soft(1 - Math.abs(off) * 2) * soft((this.age - 1.6) / 0.8) * Math.min(1, this.show * 1.05); // the small count under the middle picture
      s.label.style.opacity = seen.toFixed(3); s.label.style.visibility = seen > 0.01 ? 'visible' : 'hidden';
      if (seen > 0.01) s.label.style.transform = `translate(calc(${(innerWidth / 2 + slideX + LOOK.ring * Math.sin(angle) * pixel).toFixed(1)}px - 50%), ${(innerHeight / 2 + slideY + (TALL / 2) * pixel + 22).toFixed(1)}px)`;
    }

    // Its light moves on with the ring: the nearest two pictures share it.
    this.lights.forEach((light, i) => {
      const it = this.items[this.wrap(base + i)], u = light.material.uniforms, hidden = this.effects.waiting(it) || (this.effects.now === it && this.effects.play < 3);
      it.lit = (it.lit ?? 0) + ((hidden ? 0 : it.formed) - (it.lit ?? 0)) * ease(1.6, dt); // no light from a picture that has not appeared yet
      const much = LOOK.backlight * this.show * soft(1 - Math.abs(base + i - this.glide)) * it.lit;
      light.visible = it.state === 'ready' && much > 0.004; if (!light.visible) return;
      const spot = this.slots.find((s) => s.place === base + i).mesh, reach = 2 * Number(LIGHT);
      light.position.copy(spot.position); light.rotation.y = spot.rotation.y; light.position.z -= 0.25; light.scale.set(it.w + reach, it.h + reach, 1);
      u.map.value = it.texture; u.uSize.value.set(it.w, it.h); u.uSheet.value.set(it.w + reach, it.h + reach); u.uMuch.value = much;
    });

    // What is the pointer on?
    this.hover = null;
    if (pointer.inside && !side && !this.pulling && this.active) {
      const near = (s) => Math.abs(s.place - this.glide); // the nearest one first, and no more than needed
      this.hover = this.slots.filter((s) => s.mesh.visible).sort((a, b) => near(a) - near(b)).find((s) => this.outline(s).holds(pointer.x, pointer.y))?.place ?? null;
    }

    const arrived = ready && !this.pulling && !this.scrolling && Math.abs(this.at - this.glide) < 0.1 && (item.effect === 'tree' || this.age > 1.6);
    if (this.active) this.effects.update(dt, item, arrived, calm);
    if (ready && settled && !this.effects.now && !this.effects.waiting(item) && this.still > 0.15 && this.arrive >= 1 && item.memory.type === 'video' && item.memory.src && !this.flat && !this.slots.some((s) => s.place === this.at && Math.abs(s.swing) > 0.004)) this.showFlat(item);
    if (this.flat) {
      const w = item.w * pixel, h = item.h * pixel;
      Object.assign(this.element.style, { left: `${(innerWidth - w) / 2 + slideX}px`, top: `${(innerHeight - h) / 2 + slideY}px`, width: `${w}px`, height: `${h}px`, borderRadius: `${LOOK.corner * pixel}px` });
    }

    // The tour goes on by itself. Holding, throwing or pointing at an arrow comes first, and starts the wait again. A video plays to its end
    // before its wait begins. One that the visitor has stopped stays.
    const film = item.memory.type === 'video' && item.memory.src, shown = this.flat === item, over = !film || (shown && (!this.video || this.video.ended)); // no video although it is shown: it could not be played
    this.waited = this.active && LOOK.rest > 0 && !calm && ready && settled && !side && !this.finished && !this.effects.now && !this.effects.waiting(item) && this.arrive >= 1 && over ? (this.waited ?? 0) + dt : 0;
    if (this.waited >= LOOK.rest && this.waited > 0) { const touched = this.touched; this.waited = 0; this.swipe(-1); this.touched = touched; } // after the last unseen picture this begins the ending

    // A picture has been seen once it has rested in the middle for a moment.
    if (this.active && this.age > 2 && this.still > 0.7 && ready && !this.seen.has(item.index)) { this.seen.add(item.index); this.spoken.textContent = `${[`${item.index + 1} of ${this.count}`, item.memory.title, item.memory.description].filter(Boolean).join('. ')}`; }
    // After the last unseen picture, the ending begins by itself.
    if (this.active && this.seen.size === this.count && this.still > 0) {
      this.linger += dt; const video = this.video;
      if (this.linger > (video && !video.paused ? Math.max(9, Math.min(60, (video.duration || 9) + 1)) : 9)) this.finish();
    }

    this.onHint(this.active && this.age > 2.4 && !this.touched ? { mouse: 'Drag, scroll or use the arrow keys to see more', hand: 'Swipe, or close your hand to grab the pictures and throw them' } : null);
  }
}
