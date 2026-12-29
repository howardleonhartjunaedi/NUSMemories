// Special ways for some pictures to appear, one at a time and only for the picture in the middle:
//   tree      the tree's own grains fly into the first picture     stardust  gathers from drifting grains in its own colours
// The grains are the tree's, moved by motion.js on the graphics card. When an effect has finished, nothing of it is left running.
import * as THREE from 'three';
import { shared } from './scene/particles.js';

const EFFECTS = { stardust: { number: 1, seconds: 4.5 }, tree: { number: 2, seconds: 5.6 } };
const GRAINS = 130000, EVERY = Infinity; // grains in a picture, and how often stardust comes. Infinity: never, the group wants grains only from the tree to the first picture. 4: about one in four

// The first picture comes from the tree. All others simply appear, unless EVERY is a number: then that is how often one is stardust, never a video.
export function chooseEffects(items) {
  let since = 0;
  items.forEach((item, i) => {
    item.effect = null; since++;
    if (i === 0) { item.effect = 'tree'; since = 0; } else if (since >= EVERY && item.memory.type !== 'video') { item.effect = 'stardust'; since = 0; }
  });
}

// Which grain goes where in the picture. Every grain finds its own place from its number, spread evenly. Used by both shaders.
export const GLSL_PLACE = /* glsl */ `
  uniform float uEffect, uPlay, uStride;
  bool chosen(int id) { return uEffect > 0.5 && id % int(uStride) == 0; }
  vec2 place(int id) { uint n = uint(id / int(uStride)); return vec2(uvec2(n * 3242174889u, n * 2447445414u) >> 8) / 16777216.0; }
`;
// In motion.js: where a grain belongs now. any = three random numbers of its own.
export const GLSL_MOVE = /* glsl */ `
  vec2 uv = place(id), s = uv * 2.0 - 1.0; vec3 out_ = normalize(cross(uPicRight, uPicUp)), rest = uPicAt + uPicRight * s.x + uPicUp * s.y + out_ * (0.004 + 0.02 * any.z);
  alive = true; steady = 0.0;
  if (uEffect < 1.5) {
    float wave = 0.5 + 0.25 * sin(s.x * 2.6 + s.y * 1.3) + 0.25 * sin(s.y * 3.1 - s.x * 1.1), g = soft((uPlay - 0.1 - 0.95 * wave - 0.45 * any.z) / 1.7), off = 1.0 - g;
    vec3 far = vec3((any.x - 0.5) * 8.5, (any.y - 0.5) * 5.4, 0.3 + 3.2 * any.z * any.z);
    aim = rest + far * off; aim.xy = uPicAt.xy + spin(aim.xy - uPicAt.xy, off * off * 1.5); aim += current(aim * 0.7, seed) * 0.35 * off;
    want = smoothstep(0.0, 0.9, uPlay - 0.5 * any.x) * mix(0.75, 1.0, g) * (1.0 - smoothstep(3.5, 4.3, uPlay + 0.25 * any.y)); heat = off; k = mix(16.0, 40.0, any.y);
  } else {
    vec3 from = turn * home; vec2 c = uPicAt.xy; float ahead = clamp((from.z + 3.6) / 7.2, 0.0, 1.0);
    float g = soft((uPlay + 0.25 - 0.45 * ahead - 0.75 * any.z) / 2.1), mid = g * (1.0 - g) * 4.0;
    aim = mix(from, rest, g); vec2 r = aim.xy - c; aim.xy = c + spin(r, (1.0 - g) * g * 5.5) * (1.0 + 0.25 * mid) + normalize(r + 0.001) * mid * 0.75;
    want = 1.0 - smoothstep(4.5, 5.3, uPlay + 0.25 * any.y); heat = 1.0 - g; k = mix(40.0, 110.0, any.y);
  }
  vec2 half_ = vec2(length(uPicRight), length(uPicUp)), corner = abs(s) * half_ - half_ + 0.15; if (length(max(corner, 0.0)) > 0.15) { want = 0.0; alive = false; } // rounded, like the picture
`;
// In particles.js: its size and colour.
export const GLSL_LOOK = /* glsl */ `
  bool part_ = plant > 0.5 && aColor.w < 0.1 && uInside > 0.5 && uInside < 1.5 && chosen(id);
`;
export const GLSL_COLOUR = /* glsl */ `
  if (part_) {
    vec3 own = textureLod(tPhoto, place(id), 1.0).rgb * (1.0 + 0.16 * sin(uTime * (1.5 + 2.0 * fract(seed * 5.7)) + seed * 300.0) + 0.5 * spark), snow = vec3(0.86, 0.93, 1.0) * (0.75 + 0.35 * fract(seed * 5.7) + 0.5 * spark);
    float loose = clamp(velHeat.w, 0.0, 1.0);
    vColor = uEffect < 1.5 ? mix(own, own * 0.55 + snow * 0.42, loose * 0.8) : mix(own, c * 1.25 + 0.03, smoothstep(0.1, 0.85, loose));
  }
`;

// The part of the picture's own shader that hides it until its moment. kind: which effect. play: seconds, or -1 before it begins.
export const GLSL_SHEET = /* glsl */ `
  uniform float uKind, uPlay, uDone, uBeat;
  // Returns the colour, and in w how much of the picture covers the wall.
  vec4 appear(vec2 uv, vec3 photo) {
    if (uKind < 0.5 || uDone > 0.995) return vec4(photo, 1.0);
    // a few waiting grains, then the sharp picture under its own grains
    float at = uKind < 1.5 ? 3.3 : 4.3; vec2 cell = floor(uv * uSize * 46.0), spot = fract(uv * uSize * 46.0) - 0.5; float s = hash(cell);
    float speck = step(0.93, s) * smoothstep(0.34, 0.12, length(spot)) * (0.55 + 0.45 * sin(uBeat * 0.9 + s * 400.0)) * (1.0 - smoothstep(0.0, 0.8, uPlay)) * (uKind < 1.5 ? 1.0 : 0.0);
    vec4 c = vec4(mix(photo + 0.12, photo, smoothstep(0.0, 0.6, uPlay)), max(speck * 0.75, smoothstep(at, at + 0.9, uPlay)));
    return mix(c, vec4(photo, 1.0), uDone);
  }
`;

// Every how many grains one is used, so that a picture always gets about the same number. main.js sets it before the grains are made: their short lists need it.
export const strideFor = (treeGrains) => Math.max(1, Math.round(treeGrains * 0.95 / GRAINS));

export class Effects {
  constructor(treeGrains) {
    shared.uStride.value = strideFor(treeGrains); this.used = treeGrains * 0.93 / shared.uStride.value;
    this.now = null; this.play = 0; this.done = new Map(); // the item being shown, and how far each picture has got (1: simply a picture)
  }
  own() { return { uKind: { value: 0 }, uPlay: { value: -1 }, uDone: { value: 1 }, uBeat: shared.uTime }; }
  kind(item) { return EFFECTS[item.effect]?.number ?? 0; }
  clear() { this.stop(); this.done.clear(); }
  waiting(item) { return this.kind(item) > 0 && !this.done.has(item); }
  begin(item) {
    this.now = item; this.play = 0; const n = this.kind(item);
    shared.uEffect.value = n; shared.uPlay.value = 0; shared.uGrain.value = Math.sqrt(item.w * item.h * (n === 1 ? 1.35 : 1.5) / (this.used * Math.PI));
  }
  stop() { if (this.now) { this.now.held = this.play; this.end(0.001); } } // moving on: the picture itself fades in within a moment
  end(done) { this.done.set(this.now, done); this.now = null; shared.uEffect.value = 0; }

  // Once per frame. central: the picture has arrived in the middle.
  update(dt, item, central, calm) {
    for (const [i, d] of this.done) if (d < 1) this.done.set(i, Math.min(1, d + dt / (calm ? 0.8 : 0.28)));
    if (this.now && this.now !== item) this.stop();
    if (!this.now && central && this.waiting(item)) { if (calm) { item.held = -1; this.done.set(item, 0.001); } else this.begin(item); }
    if (!this.now) return;
    this.play += dt; shared.uPlay.value = this.play; if (this.play > EFFECTS[item.effect].seconds) this.end(1);
  }
  // Values for one picture in the ring.
  dress(uniforms, item) {
    const n = this.kind(item), done = this.done.get(item); uniforms.uKind.value = n; uniforms.uDone.value = n ? done ?? 0 : 1;
    uniforms.uPlay.value = this.now === item ? this.play : done < 1 ? item.held : done ? 99 : -1;
  }
}
