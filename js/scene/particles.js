// Draws grains as solid specks with depth. Fast ones stretch along their path on screen (motion blur).
import * as THREE from 'three';
import { GLSL_TREE } from './tree.js';
import { GLSL_PLACE, GLSL_LOOK, GLSL_COLOUR } from '../effects.js';

// Values shared by every material. main.js updates them once per frame.
export const shared = {
  uTime: { value: 0 },
  uFrame: { value: 1 / 60 },
  uRes: { value: new THREE.Vector2(1, 1) },
  uTurn: { value: new THREE.Matrix4() },
  uTurnPrev: { value: new THREE.Matrix4() },
  uShutter: { value: 1 },           // 0 switches motion blur off
  uDrift: { value: 1 },
  uFine: { value: 1 },              // grain size: finer in close-ups, larger when fewer grains are drawn
  uLight: { value: new THREE.Vector3(-0.74, 0.5, 0.45).normalize() },
  uEye: { value: new THREE.Vector3() },
  uRay: { value: new THREE.Vector3(0, 0, -1) },   // from the eye through the hand
  uHandVel: { value: new THREE.Vector3() },
  uHand: { value: 0 },                            // how present the hand is, 0 to 1
  tPos: { value: null }, tVel: { value: null },   // from motion.js

  // The story. Each value is set by story.js, and everything on screen follows from them.
  uWords: { value: 0 }, uOpen: { value: 0 }, uTitleY: { value: 5.05 }, uTitleD: { value: 18.5 }, // height of the title, and how far the camera stands from it
  uCover: { value: 0 }, // how solid the ending's clean letters are
  uFit: { value: 1 }, // title: white letters, 1 formed to 0 scattered, size
  uSpark: { value: new THREE.Vector4(0, 6.4, 0, 0) },            // place and brightness
  uFront: { value: 0 }, uRipple: { value: 0 }, uFloor: { value: 1 }, // how far the snow has spread, its waves, its fade
  uGrow: { value: 0 }, uRing: { value: 0 }, uShade: { value: 0 },    // tree growth, ring of light, shadow
  uOrbit: { value: 0 }, uStar: { value: 0 }, uStarGlow: { value: 0 }, uShine: { value: 1 }, // waiting gold, star, its light
  uString: { value: 0 }, uLamp: { value: 1 }, uRun: { value: 0 },    // turns of lights lit, their strength, still running
  uGifts: { value: 0 }, uDeer: { value: 0 }, uSettle: { value: 0 },  // 0 to 1 through each
  // After the tree. uInside: 0 tree, 1 museum, 2 ending, 3 everything lets go. uAway hides the square, lights and snowfall.
  uInside: { value: 0 }, uAway: { value: 0 }, uGather: { value: 0 }, uSharp: { value: 0 }, tPhoto: { value: null },
  uPicAt: { value: new THREE.Vector3() }, uPicRight: { value: new THREE.Vector3(1, 0, 0) }, uPicUp: { value: new THREE.Vector3(0, 1, 0) },
  tWords: { value: null }, uTell: { value: -1 }, uWordsAt: { value: new THREE.Vector3() }, uWordFit: { value: 1 },
  uEffect: { value: 0 }, uPlay: { value: 0 }, uStride: { value: 6 }, uGrain: { value: 0.006 }, // a picture appearing in a special way (effects.js)
  uIce: { value: 0 }, uReal: { value: 1 }, tShadow: { value: null }, // traced light on or off, and the shadow on the snow (light.js)
  uFlakes: { value: 0.2 }, uFall: { value: 0 }, uFallSpeed: { value: 1 }, uWind: { value: new THREE.Vector2() },
};

export const GLSL_SHADOW = /* glsl */ `
  uniform float uReal, uIce; uniform sampler2D tShadow;
  // Icy patches between the snow inside the square, where things are reflected.
  float ice(vec2 p) {
    float n = sin(p.x * 1.15 + 1.7 * sin(p.y * 0.55)) * cos(p.y * 1.35 + 1.3 * sin(p.x * 0.7)) + 0.35 * sin(p.x * 3.1 + p.y * 2.3);
    return smoothstep(0.28, 0.72, n) * (1.0 - smoothstep(5.9, 6.5, length(p))) * uReal * uIce; // the ice clears as the lights come on
  }
  // Soft shadow the tree throws on the ground, away from the light.
  float treeShadow(vec2 p, vec3 light) {
    float traced = 1.0 - exp(-1.15 * textureLod(tShadow, p / 28.0 + 0.5, 0.0).r);
    vec2 away = -normalize(light.xz);
    float along = dot(p, away), across = abs(dot(p, vec2(-away.y, away.x)));
    float len = 9.5;
    float width = 3.8 * (1.0 - clamp(along / len, 0.0, 1.0));
    float body = (1.0 - smoothstep(width * 0.55, width + 0.35, across)) * smoothstep(-2.6, -0.6, along) * (1.0 - smoothstep(len * 0.6, len, along));
    return mix(clamp(max(body, 0.9 * exp(-dot(p, p) / 2.6)), 0.0, 1.0), traced, step(0.5, uReal));
  }`;

const vertex = /* glsl */ `
  precision highp sampler2D;
  attribute vec4 aNormal, aColor, aGlow; // fourth values: lit by the lamps, used by the title, lit by the star
  attribute vec4 aSky; // traced moonlight: average, east-west, north-south, openness
  attribute vec4 aInfo; // size, shade, kind (0 tree, 1 ground, 2 loose dust, 3 star, 4 gift, 5 reindeer, 6 the square), seed
  uniform sampler2D tPos, tVel; uniform int uFirst; uniform float uSize, uShare, uMirror; uniform vec3 uEye, uRay; uniform float uHand;
  uniform float uTime, uFrame, uShutter, uFine; uniform vec2 uRes; uniform vec3 uLight;
  uniform mat4 uTurn, uTurnPrev;
  uniform float uWords, uShade, uString, uLamp, uRun, uStarGlow, uShine;
  uniform float uFront, uFloor, uInside, uGather, uSharp; uniform vec3 uPicAt, uPicRight, uPicUp; uniform sampler2D tPhoto;
  #ifdef ONCE
    flat varying vec3 vColor; flat varying vec4 vPlace; flat varying vec2 vShape; flat varying float vAlpha;
  #else
    varying vec3 vColor; varying vec2 vUv; varying vec2 vShape; varying float vAlpha;
  #endif
  ${GLSL_TREE}
  ${GLSL_SHADOW}
  ${GLSL_PLACE}
  uniform float uGrain;
  #ifdef LISTED
    attribute float aId; // one of the short lists below: every grain brings its own number
  #endif

  #ifdef ONCE // built-in graphics: one point per grain, worked out once and not for each of the four corners
    #define NUMBER gl_VertexID
  #else
    #define NUMBER gl_InstanceID
  #endif

  void main() {
    int wide = textureSize(tPos, 0).x;
    #ifdef LISTED
      int id = int(aId + 0.5);
    #else
      int id = uFirst + NUMBER;
    #endif
    ivec2 at = ivec2(id % wide, id / wide);
    float kept = uShare > 0.995 ? 1.0 : smoothstep(uShare, uShare * 0.8, float(NUMBER) / uSize);
    vec4 now = texelFetch(tPos, at, 0);
    if (now.w < 0.02 || kept < 0.03) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } // waiting for its moment
    vec4 velHeat = texelFetch(tVel, at, 0);
    vec3 vel = velHeat.xyz;
    float seed = aInfo.w, ground = step(0.5, aInfo.z) * step(aInfo.z, 1.5), dust = step(1.5, aInfo.z) * step(aInfo.z, 2.5);

    float plant = step(aInfo.z, 0.5), deer = step(4.5, aInfo.z) * step(aInfo.z, 5.5), word = uWords * step(0.1, aColor.w);
    mat4 turn = deer > 0.5 ? mat4(1.0) : uTurn, turnPrev = deer > 0.5 ? mat4(1.0) : uTurnPrev; // the reindeer walks past, it does not turn
    vec4 world = turn * vec4(now.xyz, 1.0);
    float mirrored = 1.0;
    if (uMirror > 0.5) { // seen in the ice: upside down, and only where the line of sight meets an icy patch
      vec2 touch = mix(uEye.xz, world.xz, uEye.y / max(uEye.y + world.y, 0.01));
      mirrored = ice(touch); world.x += 0.03 * sin(world.y * 30.0 + touch.y * 9.0); world.y = -world.y - 0.02;
      if (mirrored < 0.05) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    }
    vec4 clip = projectionMatrix * viewMatrix * world;
    vec4 clipB = projectionMatrix * viewMatrix * turnPrev * vec4(now.xyz - vel * uFrame, 1.0);
    if (uMirror > 0.5) clipB = clip;
    vec2 move = (clip.xy / clip.w - clipB.xy / clipB.w) * uRes * 0.5 * uShutter * mix(1.0, 0.45, ground) * mix(1.0, 0.3, deer) * (uInside > 0.5 && uInside < 1.5 ? (uEffect > 1.5 ? 0.8 : 0.3) : 1.0);
    float travel = length(move);
    float len = min(max(travel - 0.8, 0.0) * 0.5, uRes.y * 0.016);
    vec2 dir = travel > 0.001 ? move / travel : vec2(1.0, 0.0);

    float radius = aInfo.x * uFine * (uInside < 0.5 || plant < 0.5 ? 1.0 : uInside < 1.5 ? 0.34 : 0.85) * projectionMatrix[1][1] * uRes.y * 0.5 / clip.w;
    // In the title every grain is a small flake of its own size, always large enough to be seen by itself.
    if (uInside < 0.5 && word > 0.0) radius = mix(radius, (0.0064 + 0.0085 * pow(fract(seed * 9.7), 5.0)) * (0.55 + 0.45 * aColor.w) * projectionMatrix[1][1] * uRes.y * 0.5 / clip.w, word);
    ${GLSL_LOOK}
    if (part_) { float mine = uGrain * (0.75 + 0.5 * fract(seed * 17.9)) * projectionMatrix[1][1] * uRes.y * 0.5 / clip.w; radius = mix(mine, radius * (uEffect < 1.5 ? 2.2 : 2.6), clamp(velHeat.w, 0.0, 1.0)); radius = min(radius, uRes.y * (0.0016 + 0.0022 * pow(fract(seed * 23.3), 3.0))); }
    float drawn = max(radius, 0.72);
    vAlpha = min(1.0, radius * radius / (drawn * drawn) * 1.15) * mix(1.0, drawn / (drawn + len), 0.55) * now.w * kept;

    vec2 size = vec2(drawn + len + 0.7, drawn + 0.7);
    // Too faint already (everything below only makes it fainter), behind the visitor, or outside the picture: no need to work out its light.
    if (vAlpha < 0.03 || clip.w <= 0.0 || any(greaterThan(abs(clip.xy), clip.w * (1.001 + 2.0 * (size.x + size.y) / uRes)))) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vShape = vec2(drawn, len);
    #ifdef ONCE
      // A square just large enough for the speck. The fragment shader finds the shape in it from the speck's place on screen.
      vec2 middle = clip.xy / clip.w, wide_ = abs(dir) * size.x + abs(dir.yx) * size.y;
      vPlace = vec4((middle * 0.5 + 0.5) * uRes, dir);
      vec2 inside_ = clamp(middle, -0.9999, 0.9999), out_ = abs(middle - inside_) * uRes; // a point has to start inside the picture, also when only its edge can be seen
      gl_PointSize = 2.0 * max(wide_.x, wide_.y) + max(out_.x, out_.y) + 1.0;
      clip.xy = inside_ * clip.w;
    #else
      vUv = position.xy * 2.0 * size;
      clip.xy += (dir * vUv.x + vec2(-dir.y, dir.x) * vUv.y) * 2.0 / uRes * clip.w;
    #endif

    // Cool light from the left, a weak blue sky fill, and darkness inside the tree.
    vec3 n = dust > 0.5 ? uLight : mat3(turn) * aNormal.xyz;
    float key = max(dot(n, uLight), 0.0), open = 1.0; vec3 rim = vec3(0.0);
    float around = 0.5 + 0.5 * dot(normalize(vec3(world.x, 0.35, world.z)), normalize(vec3(uLight.x, 0.2, uLight.z)));
    float lit = mix(key * (0.25 + 0.95 * around * around), 0.75 * key, ground);
    if (plant > 0.5 && uReal > 0.5) {
      // Moonlight that really gets through the branches, and a fainter light from behind that glows through the tips.
      vec2 side = mat2(turn[0].x, turn[0].z, turn[2].x, turn[2].z) * (aSky.yz * 2.0 - 1.0);
      vec3 behind = normalize(vec3(0.72, 0.34, -0.62));
      float through = clamp(aSky.x + dot(side, normalize(uLight.xz)), 0.0, 1.0), back = clamp(aSky.x + dot(side, normalize(behind.xz)), 0.0, 1.0);
      lit = key * 1.42 * through + 0.05 * through; open = 0.3 + 0.85 * aSky.w;
      rim = vec3(0.42, 0.62, 0.86) * back * back * (0.35 + 0.65 * max(dot(n, behind), 0.0)) * 0.85;
    }
    float shade = aInfo.y;
    if (ground > 0.5) { vAlpha *= shade * (1.0 - 0.9 * ice(world.xz) * step(0.12, fract(seed * 19.3))); shade = 1.0 - 0.82 * treeShadow(world.xz, uLight) * uShade; }
    if (ground > 0.5) lit = mix(lit, 0.42, 0.75 * (1.0 - uShade)); // open snow is lit evenly until the tree stands on it
    if (deer > 0.5) { lit = 0.62 * key * key + 0.16 * key; shade *= 1.2; open = 0.75; } // a white coat in moonlight, not a lamp
    vec3 light = vec3(0.93, 0.98, 1.05) * lit * mix(1.95, 1.2, ground) + vec3(0.19, 0.27, 0.4) * (0.55 + 0.45 * n.y) * open + rim;
    if (aInfo.z > 5.5) vAlpha *= 1.0 - smoothstep(7.4, 8.5, world.z); // nothing stands between the visitor and the tree
    float depth = aInfo.z > 5.5 || uInside > 0.5 ? 0.0 : smoothstep(2.8, -2.8, world.z); // far side sinks into the night
    // The far side is mostly hidden, so half of its grains fade out to save work.
    if (ground < 0.5 && aInfo.z < 3.5 && dust < 0.5 && word < 0.01) vAlpha *= 1.0 - smoothstep(0.35, 0.75, depth) * step(fract(seed * 13.7), 0.5);
    vec3 c = aColor.rgb * light * shade * mix(1.0, 0.55, depth * (1.0 - ground));
    float spark = fract(seed * 31.7) > 0.95 ? pow(0.5 + 0.5 * sin(uTime * (0.6 + seed) + seed * 90.0), 24.0) : 0.0;
    c += aColor.rgb * spark * 0.55 * shade * lit;

    // Lights: which turn of the string passes closest to this grain, and has it been lit yet?
    float angle = fract((atan(now.z, now.x) - 0.6) / 6.28318), row = (LIGHT_TOP - now.y) / (LIGHT_TOP - LIGHT_LOW) * LIGHT_TURNS;
    float since = uString - max(floor(row - angle + 0.5) + angle, 0.0);
    float on = abs(aInfo.z - 3.0) < 0.5 ? 0.0 : smoothstep(0.0, 0.5, since) * uLamp; // the star has its own light
    vec3 gold = vec3(0.98, 0.76, 0.4);
    c += (aGlow.rgb * on * (1.0 + 1.3 * uRun * exp(-max(since, 0.0) * 2.0)) + gold * (aColor.rgb + 0.1) * aGlow.a * uStarGlow) * (0.85 + 0.15 * sin(uTime * 0.7 + seed * 3.0));
    if (abs(aInfo.z - 3.0) < 0.5) c += aGlow.rgb * (0.85 + 0.15 * sin(uTime * 0.7 + seed * 3.0));
    c += vec3(1.0, 0.8, 0.52) * (aColor.rgb + 0.06) * aNormal.w * smoothstep(8.0, 11.0, uFront) * uFloor * 1.3; // lamp light
    // The new star's light travels once down the tree.
    float wave = distance(now.xyz, vec3(0.0, STAR_Y, 0.0)) - uShine * (TREE_H + 2.0);
    c += (aColor.rgb * 0.3 + 0.13) * gold * plant * exp(-wave * wave * 1.6) * 1.5 * (1.0 - uShine) * shade;
    c += vec3(0.62, 0.86, 0.95) * velHeat.w;
    vec3 flake = mix(vec3(0.24, 0.4, 0.54), vec3(0.96, 0.99, 1.0), clamp(aColor.w * 2.0 - 1.0, 0.0, 1.0)); // rows further back are bluer
    vColor = mix(c, flake * (1.0 + 0.22 * sin(uTime * (0.5 + 1.4 * fract(seed * 5.7)) + seed * 400.0) + 0.5 * spark), word);

    if (uInside > 0.5 && plant > 0.5) {
      // In the museum and the ending the tree's grains become loose dust, a photo, or words.
      vec3 ice = vec3(0.86, 0.94, 1.0) * (0.72 + 0.4 * fract(seed * 5.7) + 0.5 * spark), from = world.xyz - uPicAt;
      vec2 uv = vec2(dot(from, uPicRight) / dot(uPicRight, uPicRight), dot(from, uPicUp) / dot(uPicUp, uPicUp));
      float over = uInside < 1.5 && uGather > 0.0 && fract(seed * 5.3) < 0.88 ? 1.0 - 0.5 * smoothstep(1.0, 2.2, max(abs(uv.x), abs(uv.y))) : 0.0; // each grain already carries the photo's colour as it comes in
      if (fract(seed * 5.3) > 0.862) over = 0.0;
      vColor = mix(ice * (uInside < 1.5 ? 0.8 : 1.25), textureLod(tPhoto, clamp(uv * 0.5 + 0.5, 0.0, 1.0), 1.0).rgb * 1.05, over);
    }

    ${GLSL_COLOUR}
    vAlpha *= smoothstep(0.8, 2.8, length(world.xyz - uEye)); // nothing blots out the view when passing through
    vColor *= mix(1.0, 0.6 * mirrored, uMirror);
    // Behind clean letters the grains stay hidden, except where the hand has crumbled the letters.
    float behind = plant < 0.5 ? 0.0 : uInside > 1.5 ? step(uInside, 2.5) * velHeat.w : 0.0;
    if (behind > 0.0) { vec3 off = world.xyz - uEye; off -= uRay * dot(off, uRay); vAlpha *= 1.0 - behind * (1.0 - min(1.0, 1.5 * exp(-dot(off, off) / 0.75) * uHand)); }

    if (vAlpha < 0.03) clip = vec4(2.0, 2.0, 2.0, 1.0); // nothing to draw
    gl_Position = clip;
  }`;

const fragment = /* glsl */ `
  #ifdef ONCE
    flat varying vec3 vColor; flat varying vec4 vPlace; flat varying vec2 vShape; flat varying float vAlpha;
  #else
    varying vec3 vColor; varying vec2 vUv; varying vec2 vShape; varying float vAlpha;
  #endif
  void main() {
    #ifdef ONCE
      vec2 off = gl_FragCoord.xy - vPlace.xy, vUv = vec2(dot(off, vPlace.zw), dot(off, vec2(-vPlace.w, vPlace.z)));
    #endif
    vec2 q = vec2(max(abs(vUv.x) - vShape.y, 0.0), vUv.y);
    float a = clamp(vShape.x - length(q) + 0.5, 0.0, 1.0) * vAlpha;
    if (a < 0.06) discard;
    gl_FragColor = vec4(vColor, a);
  }`;

export function quad() {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0].map((v) => v * 0.5)), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

// Points without a shape of their own, for built-in graphics: everything about them is in the shader above.
function specks() {
  const g = new THREE.BufferGeometry(); g.boundingSphere = new THREE.Sphere(); // nothing to measure: they are never left out
  Object.defineProperty(g, 'instanceCount', { get: () => g.drawRange.count, set: (n) => g.setDrawRange(0, n) });
  return g;
}

// One mesh per group, all sharing the same program. Each knows where its grains start in motion.js's textures.
export function makeGrains({ count, groups, normal, color, glow, info, member, starlit, lamplit, sky, other }, mirrorGroups, once = false) {
  const shape = once ? specks : quad, Values = once ? THREE.BufferAttribute : THREE.InstancedBufferAttribute, Many = once ? THREE.Points : THREE.Mesh, how = once ? { ONCE: 1 } : {};
  // Colours and directions fit in one byte per value, which keeps this many grains light on memory.
  const pack = (array, Type, max, fourth) => {
    const out = new Type(count * 4);
    for (let i = 0; i < count; i++) for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.round(Math.min(1, Math.max(-1, array[i * 3 + c])) * max);
    if (fourth) for (let i = 0; i < count; i++) out[i * 4 + 3] = Math.round(fourth[i] * max);
    return out;
  };
  const arrays = { aNormal: pack(normal, Int8Array, 127, lamplit), aColor: pack(color, Uint8Array, 255, member), aGlow: pack(glow, Uint8Array, 255, starlit), aInfo: info, aSky: sky };
  const all = new THREE.Group();
  // In the title, the gallery and the ending only a small part of the tree's grains can be seen. These lists hold exactly those,
  // by the same rules as in motion.js, so the others need no work while they are hidden (main.js knows when that is).
  const rest = (i) => { const x = Math.fround(info[i * 4 + 3]) * 5.3; return x - Math.floor(x); }, lists = { title: [], dust: [], picture: [], letters: [] };
  for (let i = 0; i < count; i++) {
    if (info[i * 4 + 2] !== 0) continue;
    if (other[i * 4 + 3] > 0.5) lists.title.push(i); else if (other[i * 4 + 2] >= 0) lists.letters.push(i);
    const loose = rest(i) > 0.9549; // a little less than the 0.955 there, to be safe with rounding
    if (loose) lists.dust.push(i);
    if (loose || (other[i * 4 + 3] < 0.5 && i % shared.uStride.value === 0)) lists.picture.push(i); // the first picture's grains and the dust, together in their old order: where two touch, the same one stays in front
  }
  all.lists = Object.fromEntries(Object.entries(lists).map(([name, ids]) => {
    const g = shape(), own = { uFirst: { value: 0 }, uSize: { value: 1 }, uShare: { value: 1 }, uMirror: { value: 0 } };
    for (const [key, array] of Object.entries(arrays)) {
      const out = new array.constructor(ids.length * 4); ids.forEach((i, n) => { for (let c = 0; c < 4; c++) out[n * 4 + c] = array[i * 4 + c]; });
      g.setAttribute(key, new Values(out, 4, key !== 'aInfo').onUpload(function () { this.array = null; }));
    }
    g.setAttribute('aId', new Values(Float32Array.from(ids), 1)); g.instanceCount = ids.length;
    const mesh = new Many(g, new THREE.ShaderMaterial({ defines: { LISTED: 1, ...how }, vertexShader: vertex, fragmentShader: fragment, uniforms: { ...shared, ...own }, alphaToCoverage: true }));
    mesh.frustumCulled = false; mesh.visible = false; all.add(mesh); return [name, { mesh, ids }];
  }));
  all.parts = groups.map(({ start, count: size }, index) => {
    const g = shape();
    for (const [name, array] of Object.entries(arrays)) g.setAttribute(name, new Values(array.slice(start * 4, (start + size) * 4), 4, name !== 'aInfo').onUpload(function () { this.array = null; }));
    g.instanceCount = size;
    const own = { uFirst: { value: start }, uSize: { value: size }, uShare: { value: 1 } };
    const draw = (mirror) => {
      const m = new Many(g, new THREE.ShaderMaterial({ defines: { ...how }, vertexShader: vertex, fragmentShader: fragment, uniforms: { ...shared, ...own, uMirror: { value: mirror } }, alphaToCoverage: true, transparent: mirror > 0 })); // reflections go on top of the ice
      if (mirror) m.renderOrder = -4;
      m.frustumCulled = false; m.visible = size > 0; all.add(m); return m;
    };
    const mesh = draw(0), mirror = mirrorGroups(index) ? draw(1) : null;
    return { mesh, size, share: 1,
      draw(share, reflect) { // the last grains of a share are half faded, so changing it never shows
        this.share = share; own.uShare.value = share;
        mesh.visible = size > 0 && share > 0.004; if (mirror) mirror.visible = reflect && mesh.visible; g.instanceCount = Math.min(size, Math.ceil(size * share));
      } };
  });
  return all;
}
