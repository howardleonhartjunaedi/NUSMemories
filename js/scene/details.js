// Everything around the tree: night sky, snowy ground, star, string lights and falling snow.
import * as THREE from 'three';
import { random, reach, TREE_HEIGHT, GLSL_TREE } from './tree.js';
import { lamps } from './place.js';
import { shared, quad, GLSL_SHADOW } from './particles.js';

const GOLD = [0.98, 0.76, 0.4];
const LIGHT_COLORS = [[1.0, 0.86, 0.66], [1.0, 0.86, 0.66], [0.93, 0.36, 0.3], [1.0, 0.86, 0.66], [0.6, 0.82, 1.0]];
export const STAR_Y = TREE_HEIGHT + 0.5;
export const LETTER_POINTS = 512 * 256;
const GROUND = 14; // how far the snow reaches

// Height of the snow: level in the square, with low drifts beyond it and a small mound at the trunk.
const open = (r) => { const t = Math.min(1, Math.max(0, (r - 7.2) / 3)); return t * t * (3 - 2 * t); };
export const drift = (x, z) => open(Math.hypot(x, z)) * (0.16 * Math.sin(x * 0.55 + 0.6) * Math.cos(z * 0.5) + 0.05 * Math.sin(x * 1.3 + z * 1.1)) + 0.1 * Math.exp(-(x * x + z * z) / 0.5);

// Adds ground, star, dust, gift and reindeer grains to the tree's, and lets the lights and star tint whatever is near.
export function assembleGrains(tree, lights, groundCount, dustCount, extras, seed) {
  const rnd = random(seed);
  const starCount = 7000, base = tree.count + groundCount + starCount + dustCount, count = extras.reduce((n, e) => n + e.count, base);
  const out = {
    count, position: new Float32Array(count * 3), normal: new Float32Array(count * 3), color: new Float32Array(count * 3),
    glow: new Float32Array(count * 3), info: new Float32Array(count * 4),
    starlit: new Float32Array(count), lamplit: new Float32Array(count), wait: new Float32Array(count), other: new Float32Array(count * 4), // used by motion.js for the story
  };
  out.position.set(tree.position); out.normal.set(tree.normal); out.color.set(tree.color);
  for (let i = 0; i < tree.count; i++) out.info.set([tree.size[i], tree.shade[i], 0, rnd()], i * 4);
  // When each grain joins the tree, 0 to 1: from the bottom up, and from the trunk outwards.
  // The tree first grows plain and green, as the group asked. Its snow (marked by adding 10) waits for the last step and falls onto the
  // branches. Baubles (2 at the top to 3 at the bottom) come with the lights.
  const late = random(seed + 1);
  for (let i = 0; i < tree.count; i++) {
    const x = tree.position[i * 3], y = tree.position[i * 3 + 1], z = tree.position[i * 3 + 2];
    const far = Math.min(1, Math.hypot(x, z) / reach(y));
    const when = (Math.max(0, y) / (TREE_HEIGHT + 0.1)) * 0.86 + far * 0.09 + late() * 0.05;
    out.wait[i] = i >= tree.needles && i < tree.hung ? 3 - Math.min(1, Math.max(0, y / TREE_HEIGHT)) : when + (tree.snow[i] > 0 ? 10 : 0);
  }

  for (const l of lights) if (out.wait[l.grain] > 5) { // a bulb needs a grain that is already on the tree, and a green one
    out.wait[l.grain] -= 10; out.color.set([0.1, 0.4, 0.16], l.grain * 3);
  }

  let k = tree.count;
  for (let i = 0; i < groundCount; i++, k++) {
    const r = GROUND * Math.pow(rnd(), 0.74), a = rnd() * 6.283;
    const x = Math.cos(a) * r, z = Math.sin(a) * r, e = 0.05;
    const n = new THREE.Vector3((drift(x - e, z) - drift(x + e, z)) / (2 * e), 1, (drift(x, z - e) - drift(x, z + e)) / (2 * e)).normalize();
    const fade = Math.pow(Math.max(0, 1 - r / GROUND), 0.8), v = 0.72 + rnd() * 0.28;
    out.position.set([x, drift(x, z), z], k * 3); out.normal.set([n.x, n.y, n.z], k * 3);
    out.color.set([0.8 * v, 0.9 * v, v], k * 3);
    out.info.set([0.005 + 0.0085 * rnd() ** 2, fade, 1, rnd()], k * 4);
  }

  // Star: fine spikes of gold grains in all directions, so it is a star from every side.
  const spikes = [[0, 1, 0, 0.52], [0, -1, 0, 0.4]];
  for (let i = 0; i < 6; i++) spikes.push([Math.cos(i * 1.0472), 0, Math.sin(i * 1.0472), 0.4]);
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) spikes.push([Math.cos(i * 1.0472 + 0.52) * 0.75, s * 0.66, Math.sin(i * 1.0472 + 0.52) * 0.75, 0.25]);
  for (const end = k + starCount; k < end; k++) {
    const s = spikes[Math.floor(rnd() * spikes.length)], f = Math.pow(rnd(), 1.4), w = 0.062 * (1 - f);
    const p = [0, 1, 2].map((c) => s[c] * f * s[3] + (rnd() - 0.5) * 2 * w);
    out.position.set([p[0], p[1] + STAR_Y, p[2]], k * 3); out.normal.set([0, 1, 0], k * 3);
    const hot = 1 - f;
    out.glow.set([GOLD[0], GOLD[1] + hot * 0.16, GOLD[2] + hot * 0.4], k * 3);
    out.info.set([0.005 + rnd() * 0.0045, 1, 3, rnd()], k * 4);
  }

  for (let i = 0; k < base; k++, i++) {
    const bell = (rnd() + rnd() + rnd()) / 1.5 - 1; // most grains stay near the middle of the ribbon
    out.position.set([rnd(), (i % 2) * Math.PI, bell], k * 3); out.normal.set([(rnd() + rnd()) - 1, 0, 0], k * 3);
    out.color.set([0.7, 0.92, 0.95], k * 3);
    out.info.set([0.0054 + 0.0078 * rnd() ** 4, 1, 2, rnd()], k * 4);
  }

  for (const e of extras) {
    for (const [name, n] of [['position', 3], ['normal', 3], ['color', 3], ['info', 4], ['other', 4]]) out[name].set(e[name], k * n);
    k += e.count;
  }

  // Light that lamps, bulbs and star throw on whatever is near. Each kind is kept apart, because they switch on at
  // different times. Bulbs are sorted into cells so every grain only checks its neighbours.
  const FAR = 0.95, cells = new Map(), around = new Map(), cell = (x, y, z) => (Math.floor(x / FAR) + 32) * 4096 + (Math.floor(y / FAR) + 32) * 64 + Math.floor(z / FAR) + 32;
  for (const l of lights) { const c = cell(...l.p); if (!cells.has(c)) cells.set(c, []); cells.get(c).push(l); }
  for (let i = 0; i < count; i++) {
    const kind = out.info[i * 4 + 2];
    if (kind === 2 || kind === 3 || kind === 5) continue;
    const x = out.position[i * 3], y = out.position[i * 3 + 1], z = out.position[i * 3 + 2];
    let r = 0, g = 0, b = 0, lamp = 0;
    const here = cell(x, y, z);
    let near = around.get(here);
    if (!near) { // the first grain in a cell collects the bulbs of all its neighbours
      near = [];
      for (let a = -1; a < 2; a++) for (let e = -1; e < 2; e++) for (let c = -1; c < 2; c++) for (const l of cells.get(cell(x + a * FAR, y + e * FAR, z + c * FAR)) ?? []) near.push(l.p[0], l.p[1], l.p[2], ...LIGHT_COLORS[l.i % LIGHT_COLORS.length]);
      around.set(here, near = Float32Array.from(near));
    }
    for (let n = 0; n < near.length; n += 6) {
      const X = x - near[n], Y = y - near[n + 1], Z = z - near[n + 2], d = X * X + Y * Y + Z * Z;
      if (d > FAR * FAR) continue;
      const w = (0.0052 / (d + 0.007)) * (1 - d / (FAR * FAR));
      r += near[n + 3] * w; g += near[n + 4] * w; b += near[n + 5] * w;
    }
    if (Math.hypot(x, z) > 3) for (const p of lamps) {
      const d = (x - p[0]) ** 2 + (y - p[1]) ** 2 + (z - p[2]) ** 2;
      if (d < 16) lamp += (0.95 / (d + 0.5)) * (1 - d / 16) ** 2;
    }
    const base = 0.1, up = x * x + (y - STAR_Y) ** 2 + z * z;
    if (up < 5) out.starlit[i] = Math.min(0.9, (0.42 / (up + 0.02)) * (1 - up / 5));
    out.lamplit[i] = Math.min(1, lamp);
    out.glow[i * 3] = Math.min(r, 0.9) * (out.color[i * 3] + base);
    out.glow[i * 3 + 1] = Math.min(g, 0.9) * (out.color[i * 3 + 1] + base);
    out.glow[i * 3 + 2] = Math.min(b, 0.9) * (out.color[i * 3 + 2] + base);
  }
  return shuffle(out, lights, rnd);
}

// Grains are kept in groups that can be skipped or thinned on their own: the tree in height bands and quarters, then
// the ground, ribbons, star, gifts, reindeer and square. Inside a group the order is mixed, so fewer grains thin evenly.
export const BANDS = 7, QUARTERS = 4, TREE_GROUPS = BANDS * QUARTERS;
const groupOf = (g, i) => {
  const kind = g.info[i * 4 + 2]; if (kind > 0) return TREE_GROUPS + kind - 1;
  const band = Math.min(BANDS - 1, Math.max(0, Math.floor((g.position[i * 3 + 1] / (TREE_HEIGHT + 0.1)) * BANDS)));
  return band * QUARTERS + (Math.floor((Math.atan2(g.position[i * 3 + 2], g.position[i * 3]) / (Math.PI * 2) + 1) * QUARTERS) % QUARTERS);
};

function shuffle(g, lights, rnd) {
  const order = new Uint32Array(g.count), where = new Uint32Array(g.count);
  for (let i = 0; i < g.count; i++) order[i] = i;
  for (let i = g.count - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)), t = order[i]; order[i] = order[j]; order[j] = t; }
  const sizes = new Array(TREE_GROUPS + 6).fill(0), starts = [];
  for (let i = 0; i < g.count; i++) sizes[groupOf(g, i)]++;
  sizes.reduce((sum, n, i) => { starts[i] = sum; return sum + n; }, 0);
  const next = [...starts], sorted = new Uint32Array(g.count);
  for (const from of order) sorted[next[groupOf(g, from)]++] = from;
  order.set(sorted);
  order.forEach((from, to) => { where[from] = to; });
  const mixed = { count: g.count, groups: sizes.map((count, i) => ({ start: starts[i], count })) };
  for (const [name, n] of [['position', 3], ['normal', 3], ['color', 3], ['glow', 3], ['info', 4], ['starlit', 1], ['lamplit', 1], ['wait', 1], ['other', 4]]) {
    const a = g[name], b = new Float32Array(a.length);
    for (let i = 0; i < g.count; i++) for (let c = 0; c < n; c++) b[i * n + c] = a[order[i] * n + c];
    mixed[name] = b;
  }
  for (const l of lights) l.grain = where[l.grain];
  return mixed;
}

// Gives some of the tree's grains a second place to be: the words of the opening.
export function lendToTitle(grains, title) {
  grains.member = new Float32Array(grains.count);
  const rnd = random(77); let spot = 0;
  let seen = 0, waiting = title.visible;
  for (let n = 0; n < grains.count; n++) {
    const i = (n * 7919) % grains.count; // taken from all over the tree
    if (grains.info[i * 4 + 2] !== 0) continue;
    // The rest get two random numbers, for photos, and a place in the ending's list of letter points.
    grains.other.set([rnd(), rnd(), spot < LETTER_POINTS ? spot++ : -1, 0], i * 4);
    if (grains.wait[i] > 5 || grains.info[i * 4] < 0.0046) continue;
    // Grains that hold the letters come from the front of their group, so the words stay whole when a slow computer draws fewer.
    const { start, count } = grains.groups[groupOf(grains, i)], early = i - start < count * 0.3;
    const k = early && seen < title.visible ? seen++ : waiting < title.count ? waiting++ : -1;
    if (k < 0) continue;
    if (grains.other[i * 4 + 2] >= 0) spot--;
    grains.member[i] = title.bright[k];
    grains.other.set([title.points[k * 3], title.points[k * 3 + 1], title.points[k * 3 + 2], title.role[k]], i * 4);
  }
}

export function makeSky() {
  const m = new THREE.ShaderMaterial({
    depthWrite: false, depthTest: false, uniforms: shared,
    vertexShader: 'varying vec2 vP; void main() { vP = position.xy * 2.0; gl_Position = vec4(vP, 1.0, 1.0); }',
    fragmentShader: /* glsl */ `
      varying vec2 vP; uniform vec2 uRes;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec2 p = vP * vec2(uRes.x / uRes.y, 1.0);
        vec3 c = mix(vec3(0.045, 0.078, 0.13), vec3(0.020, 0.036, 0.068), smoothstep(-0.75, 0.75, p.y));
        c += vec3(0.03, 0.05, 0.075) * exp(-dot(p - vec2(-0.75, 0.0), p - vec2(-0.75, 0.0)) * 0.9);
        c += (hash(gl_FragCoord.xy) - 0.5) / 255.0; // hides banding
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
  mesh.frustumCulled = false; mesh.renderOrder = -10;
  return mesh;
}

export function makeGround() {
  const g = new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: shared,
    vertexShader: 'varying vec3 vW; void main() { vW = position - vec3(0.0, 0.06, 0.0); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }',
    fragmentShader: /* glsl */ `
      varying vec3 vW; uniform vec3 uLight; uniform float uFront, uFloor, uShade, uAway;
      ${GLSL_SHADOW}
      void main() {
        float r = length(vW.xz);
        float a = exp(-r * r / 74.0) * uFloor * (1.0 - uAway) * (1.0 - smoothstep(uFront - 2.2, uFront, r));
        float icy = ice(vW.xz);
        vec3 c = mix(mix(vec3(0.17, 0.25, 0.37), vec3(0.1, 0.15, 0.23), icy), vec3(0.03, 0.055, 0.1), treeShadow(vW.xz, uLight) * uShade);
        gl_FragColor = vec4(c, a * 0.8);
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.renderOrder = -5;
  return mesh;
}

// Small glowing bulbs plus the star's halo and thin rays. Nothing else in the scene glows.
export function makeGlows(lights, mirror = 0) {
  const g = quad(), s = lights.length, n = s + 2 + lamps.length;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), info = new Float32Array(n * 3), order = new Float32Array(n);
  lights.forEach((l, i) => {
    pos.set(l.p, i * 3); col.set(LIGHT_COLORS[l.i % LIGHT_COLORS.length], i * 3); info.set([0.215, (l.i * 0.618) % 1, l.grain], i * 3);
    order[i] = l.turn;
  });
  pos.set([0, STAR_Y, 0], s * 3); col.set(GOLD, s * 3); info.set([2.3, -1, 0], s * 3);
  col.set(GOLD, (s + 1) * 3); info.set([1.15, -2, 0], (s + 1) * 3); // the spark that falls at the start
  lamps.forEach((p, i) => { const j = s + 2 + i; pos.set(p, j * 3); col.set([1.0, 0.8, 0.52], j * 3); info.set([0.62, -3, 0], j * 3); order[j] = Math.hypot(p[0], p[2]) + 1.6; });
  g.setAttribute('aOrder', new THREE.InstancedBufferAttribute(order, 1));
  g.setAttribute('aPos', new THREE.InstancedBufferAttribute(pos, 3));
  g.setAttribute('aColor', new THREE.InstancedBufferAttribute(col, 3));
  g.setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 3));
  g.instanceCount = n;
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...shared, uMirror: { value: mirror } },
    vertexShader: /* glsl */ `
      precision highp sampler2D; uniform float uMirror; uniform vec3 uEye; varying float vMirror;
      ${GLSL_SHADOW}
      attribute vec3 aPos, aColor, aInfo; attribute float aOrder; uniform mat4 uTurn; uniform vec4 uSpark; uniform float uString, uLamp, uRun, uStarGlow, uFront, uFloor; uniform float uTime; uniform sampler2D tPos;
      varying vec2 vP; varying vec3 vColor; varying float vStar;
      void main() {
        vP = position.xy * 2.0; float park = step(aInfo.y, -2.5), spark = step(aInfo.y, -1.5) - park; vStar = step(aInfo.y, -0.5) - park;
        int wide = textureSize(tPos, 0).x, i = int(aInfo.z + 0.5);
        vec3 held = texelFetch(tPos, ivec2(i % wide, i / wide), 0).xyz; // each bulb hangs on one grain
        vec4 at = uTurn * vec4(mix(mix(held, aPos * vec3(1.0, mix(1.0, smoothstep(0.0, 1.0, (uFront - length(aPos.xz) - 0.4) / 2.4), park), 1.0), vStar + park), uSpark.xyz, spark), 1.0);
        vMirror = 1.0;
        if (uMirror > 0.5) { vMirror = 0.6 * ice(mix(uEye.xz, at.xz, uEye.y / max(uEye.y + at.y, 0.01))); at.y = -at.y; }
        vec4 v = viewMatrix * at;
        v.xyz *= 1.0 - mix(0.42 * (1.0 - park), 0.4, vStar) / length(v.xyz); // sit just in front of its own needles
        // Bulbs open one after another as the string reaches them, a little brighter while it passes.
        float since = uString - aOrder, on = smoothstep(0.0, 0.35, since), fresh = on * exp(-max(since, 0.0) * 2.2) * uRun;
        float size = mix(on * (1.0 + 0.9 * fresh), uStarGlow, vStar);
        size *= mix(clamp(length(uEye - at.xyz) / 17.0, 0.55, 1.0), 1.0, vStar + spark + park); // bulbs stay small when seen close up
        size = mix(size, uSpark.w * (1.0 + 0.06 * sin(uTime * 5.0)), spark);
        float lampOn = smoothstep(0.0, 1.5, uFront - aOrder) * uFloor * (1.0 - smoothstep(7.4, 8.5, at.z));
        size = mix(size, lampOn, park);
        v.xy += vP * aInfo.x * size * mix(vec2(1.0), vec2(0.8, 3.0), uMirror); // smeared downwards on the ice
        vColor = aColor * mix((0.82 + 0.18 * sin(uTime * 0.9 + aInfo.y * 40.0) + 0.8 * fresh) * uLamp, mix(min(uStarGlow, 1.3), min(uSpark.w, 1.0) * 0.8, spark), vStar);
        if (park > 0.5) vColor = aColor * lampOn * 0.8;
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vP; varying vec3 vColor; varying float vStar, vMirror; uniform float uTime, uAway;
      float ray(vec2 p, float len) { float x = abs(p.x) / len; return x > 1.0 ? 0.0 : pow(1.0 - x, 2.4) * exp(-abs(p.y) * 150.0 / (1.05 - x)); }
      void main() {
        float r = length(vP); if (r > 1.0) discard;
        float cut = 1.0 - r; if (uAway > 0.99 || vMirror < 0.02) discard;
        if (vStar < 0.5) {
          float core = exp(-r * r * 62.0) * 1.35, halo = exp(-r * 5.0) * 0.46 * cut;
          gl_FragColor = vec4((mix(vColor, vec3(1.0, 0.97, 0.92), 0.38) * core + vColor * halo) * (1.0 - uAway) * vMirror, 1.0);
        } else {
          vec2 d = vec2(vP.x + vP.y, vP.x - vP.y) * 0.7071;
          float breathe = 0.93 + 0.07 * sin(uTime * 0.8);
          float rays = ray(vP.yx, 0.95 * breathe) + 0.8 * ray(vP, 0.68 * breathe) + 0.45 * (ray(d, 0.3) + ray(d.yx, 0.3));
          float halo = exp(-r * r * 26.0) * 0.36 + exp(-r * 6.5) * 0.13;
          gl_FragColor = vec4((vColor * halo + mix(vColor, vec3(1.0, 0.95, 0.85), 0.5) * rays) * smoothstep(0.0, 0.25, cut) * (1.0 - uAway) * vMirror, 1.0);
        }
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false; mesh.renderOrder = mirror ? -3 : 5;
  return mesh;
}

export function makeSnow(count, seed) {
  const rnd = random(seed), g = quad(), data = new Float32Array(count * 4), rank = new Float32Array(count);
  for (let i = 0; i < count; i++) data.set([rnd(), rnd(), rnd(), rnd()], i * 4), rank[i] = (i + 0.5) / count;
  g.setAttribute('aFlake', new THREE.InstancedBufferAttribute(data, 4));
  g.setAttribute('aRank', new THREE.InstancedBufferAttribute(rank, 1));
  g.instanceCount = count;
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: shared,
    vertexShader: /* glsl */ `
      attribute vec4 aFlake; attribute float aRank; uniform float uTime, uShutter, uHand, uAway, uFlakes, uFall, uFallSpeed; uniform vec2 uWind; uniform vec2 uRes; uniform vec3 uEye, uRay, uHandVel;
      varying vec2 vUv; varying vec2 vShape; varying float vAlpha;
      vec3 place(float t) {
        float fall = 0.32 + 0.4 * aFlake.w;
        vec3 p = vec3(0.0, 0.0, aFlake.z * 24.0 - 11.0);
        p.y = 15.0 - mod(aFlake.y * 15.4 + t * fall, 15.4);
        p.x = mod(aFlake.x * 28.0 + (uWind.x - uWind.y * (uFall - t)) * (0.6 + 0.8 * aFlake.w), 28.0) - 14.0;
        p.x += sin(t * 0.4 + aFlake.w * 40.0) * 0.35 + sin(t * 0.13 + p.y * 0.5) * 0.3;
        p.z += cos(t * 0.33 + aFlake.x * 40.0) * 0.3;
        return p;
      }
      void main() {
        vec3 a = place(uFall), b = place(uFall - 0.007 * uFallSpeed);
        if (b.y < a.y || abs(b.x - a.x) > 5.0) b = a;
        vec3 r = a - uEye; r -= uRay * dot(r, uRay);
        float dist = length(r), near = uHand * exp(-dist * dist / 0.9);
        vec3 away = r / max(dist, 0.15);
        vec3 pushed = a + near * (away * 0.35 + (cross(uRay, away) * length(uHandVel) + uHandVel) * 0.09);
        vec4 v = viewMatrix * vec4(pushed, 1.0);
        vec4 clip = projectionMatrix * v, clipB = projectionMatrix * viewMatrix * vec4(b, 1.0), clipA = projectionMatrix * viewMatrix * vec4(a, 1.0);
        vec2 move = (clipA.xy / clipA.w - clipB.xy / clipB.w) * uRes * 0.5 * uShutter;
        float travel = length(move); vec2 dir = travel > 0.001 ? move / travel : vec2(0.0, 1.0);
        float radius = (0.0075 + 0.012 * aFlake.w * aFlake.w * aFlake.w) * projectionMatrix[1][1] * uRes.y * 0.5 / clip.w;
        float blur = smoothstep(13.0, 7.0, -v.z);      // very near flakes are out of focus
        radius = max(radius, 0.8) * (1.0 + 2.2 * blur);
        float len = min(travel, radius * 1.6);
        vec2 c = position.xy * 2.0, size = vec2(radius + len + 1.0, radius + 1.0);
        clip.xy += (dir * c.x * size.x + vec2(-dir.y, dir.x) * c.y * size.y) * 2.0 / uRes * clip.w;
        gl_Position = clip;
        vUv = c * size; vShape = vec2(radius, len);
        vAlpha = mix(0.75, 0.07, blur) * smoothstep(32.0, 22.0, -v.z) * smoothstep(-0.4, 0.5, a.y) * smoothstep(15.0, 13.8, a.y) * smoothstep(0.0, 0.04, uFlakes - aRank) * (1.0 - uAway);
        if (vAlpha < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; varying vec2 vShape; varying float vAlpha;
      void main() {
        float d = length(vec2(max(abs(vUv.x) - vShape.y, 0.0), vUv.y));
        gl_FragColor = vec4(0.82, 0.9, 0.97, clamp((vShape.x - d) / max(1.0, vShape.x * 0.95) + 0.2, 0.0, 1.0) * step(d, vShape.x + 0.6) * vAlpha);
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false; mesh.renderOrder = 8;
  return mesh;
}
