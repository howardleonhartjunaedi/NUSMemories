// Moves every grain on the graphics card. Each one is held to its home by a soft spring, drifts in a slow current,
// and is pushed, dragged and swirled by the hand (for now, the mouse).
// The story (story.js) moves the homes: letters, a falling spark, snow, a ring of light, the tree, gifts and a reindeer.
import * as THREE from 'three';
import { shared } from './particles.js';
import { GLSL_TREE } from './tree.js';
import { GLSL_PLACE, GLSL_MOVE } from '../effects.js';

const pass = /* glsl */ `
  precision highp float; precision highp sampler2D;
  layout(location = 0) out vec4 outPos; layout(location = 1) out vec4 outVel; // place + how visible, velocity + how hot
  uniform sampler2D tHome, tTrait, tOther, tPos, tVel;
  uniform float uTime, uDt, uDrift, uReset, uScatter, uAway;
  uniform mat4 uTurn;
  uniform vec3 uEye, uRay, uHandVel; uniform float uHand;
  uniform float uCover, uTitleY, uTitleD, uOpen, uFit, uFront, uRipple, uGrow, uRing, uOrbit, uStar, uGifts, uDeer, uSettle, uString; uniform vec4 uSpark;
  uniform float uInside, uGather, uSharp, uTell, uWordFit; uniform vec3 uPicAt, uPicRight, uPicUp, uWordsAt; uniform sampler2D tWords;

  vec3 current(vec3 p, float seed) {
    vec3 q = p * 0.9 + vec3(0.0, -uTime * 0.13, uTime * 0.1);
    return vec3(sin(q.y * 1.7 + q.z) + 0.5 * sin(q.z * 3.1 + seed * 6.3),
                0.6 * sin(q.x * 1.9 + q.z * 1.3 + seed * 2.0),
                cos(q.x * 1.6 + q.y) + 0.5 * cos(q.y * 2.9 + seed * 6.3));
  }
  vec3 scatter(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); } // unrelated random numbers
  float soft(float x) { x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
  vec2 spin(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(v.x * c - v.y * s, v.x * s + v.y * c); }
  ${GLSL_TREE}
  ${GLSL_PLACE}

  void main() {
    ivec2 at = ivec2(gl_FragCoord.xy);
    vec4 homeKind = texelFetch(tHome, at, 0), trait = texelFetch(tTrait, at, 0); // trait: seed, spread, shade, when it joins
    vec4 other = texelFetch(tOther, at, 0); // title: letter place, 1. Gifts: middle of the box, delay. Reindeer: leg joints
    vec3 home = homeKind.xyz; float kind = homeKind.w, seed = trait.x;
    float ground = step(0.5, kind) * step(kind, 1.5), dust = step(1.5, kind) * step(kind, 2.5), star = step(2.5, kind) * step(kind, 3.5);
    float gift = step(3.5, kind) * step(kind, 4.5), deer = step(4.5, kind) * step(kind, 5.5);
    mat3 turn = deer > 0.5 ? mat3(1.0) : mat3(uTurn);

    // Every part of the story only decides three things for a grain: where it belongs now, how visible it is, and how hot.
    float want = 1.0, heat = 0.0, steady = 0.0; bool alive = true;
    float k = mix(8.0, 22.0, fract(seed * 7.13));       // loose grains return slowly, stiff ones quickly
    vec3 aim = home;

    if (uInside > 0.5) {
      // After the tree. other = two random numbers and a place in the list of letter points, for grains the title did not use.
      float part = fract(seed * 5.3);
      vec3 any = scatter(vec2(at));
      alive = false; int id = at.y * textureSize(tHome, 0).x + at.x;
      if (kind < 0.5 && other.w < 0.5 && uInside < 1.5 && chosen(id)) { ${GLSL_MOVE}
      } else if (kind < 0.5 && uInside < 1.5 && part > 0.955) {
        // Loose dust that fills the dark around the visitor, wherever they walk.
        vec3 box = vec3(17.0, 9.0, 24.0), q = any * box + vec3(0.22 * sin(uTime * 0.17 + seed * 60.0), -uTime * 0.05 * (0.4 + seed), 0.0);
        vec3 in_ = mod(q - uEye, box) / box; aim = uEye + (in_ - 0.5) * box - vec3(0.0, 0.0, 9.0);
        vec3 rim = smoothstep(vec3(0.0), vec3(0.12), in_) * smoothstep(vec3(0.0), vec3(0.12), 1.0 - in_);
        want = 0.75 * rim.x * rim.y * rim.z; alive = true; if (distance(texelFetch(tPos, at, 0).xyz, transpose(turn) * aim) > 4.0) steady = 2.0;
      } else if (kind < 0.5 && other.w < 0.5 && uInside < 1.5 && uGather > 0.0 && part < 0.88) {
        // Grains rush in from all around to form the chosen picture. Some stay as a thin glowing edge.
        bool edge = part > 0.862; float g = soft((uGather * 1.6 - any.x * 0.6)), side = fract(other.x * 4.0) * 2.0 - 1.0, w4 = floor(other.x * 4.0);
        vec2 uv = edge ? (w4 < 1.0 ? vec2(side, 1.0) : w4 < 2.0 ? vec2(side, -1.0) : w4 < 3.0 ? vec2(1.0, side) : vec2(-1.0, side)) : other.xy * 2.0 - 1.0;
        vec3 out_ = normalize(cross(uPicRight, uPicUp));
        aim = uPicAt + uPicRight * uv.x + uPicUp * uv.y + out_ * (edge ? 0.012 + 0.03 * any.z * any.z : 0.015);
        aim += (1.0 - g) * ((any.xy * 2.0 - 1.0).x * uPicRight * 1.9 + (any.y * 2.0 - 1.0) * uPicUp * 1.8 + out_ * (0.7 - 5.0 * any.z));
        want = (edge ? 0.6 : step(part, 0.15) * (1.0 - uSharp)) * smoothstep(0.0, 0.25, g); alive = want > 0.004 || !edge; if (uSharp > 0.98 && !edge) alive = false;
        k = mix(12.0, 34.0, fract(seed * 7.13));
      } else if (kind < 0.5 && other.w < 0.5 && uInside > 1.5 && uInside < 2.5 && other.z >= 0.0) {
        // Letters of the ending. Each line waits for its turn.
        int spot = int(other.z + 0.5); vec4 letter = texelFetch(tWords, ivec2(spot % 512, spot / 512), 0);
        // Grain by grain: each one appears close to its own place, some a little further out, and settles. No cloud or block before the words.
        float g = soft((uTell - letter.w) * (letter.w < 0.5 ? 1.4 : 0.6) - any.x * (letter.w < 0.5 ? 0.38 : 0.5)), turn_ = any.y * 6.283 + (1.0 - g) * 1.4;
        aim = uWordsAt + letter.xyz * uWordFit + (1.0 - g) * (letter.w < 0.5 ? 1.0 : 0.6) * (0.06 + 0.6 * any.z * any.z * any.z) * vec3(cos(turn_), 0.8 * sin(turn_) + 0.25, 0.4 * sin(turn_ * 2.0));
        heat = letter.w < 0.5 ? smoothstep(0.96, 0.99, uTell) * uCover : clamp((uTell - letter.w - 1.9) / 1.2, 0.0, 1.0);
        alive = uTell > letter.w; want = smoothstep(0.02, 0.75, g); k = mix(12.0, 34.0, fract(seed * 7.13)); heat *= 0.72; // the grains stay visible in the letters
        if (fract(seed * 41.3) < 0.22) { // some are loose: they sway a few pixels round their own place, and never leave the letter (the group wants no trail)
          float own_ = seed * 340.0, pace_ = 0.5 + 0.8 * fract(seed * 29.3); heat *= 0.5;
          aim.xy += (letter.w < 0.5 ? 0.034 : 0.019) * g * vec2(sin(uTime * pace_ + own_) + 0.5 * sin(uTime * pace_ * 1.7 + own_ * 2.3), cos(uTime * pace_ * 0.9 + own_ * 1.7) + 0.5 * sin(uTime * pace_ * 1.3 + own_ * 0.6));
        }
      }
      aim = transpose(turn) * aim; steady = max(steady, uEffect > 0.5 && steady < 0.5 ? 0.4 : 0.8);
    } else if (kind < 0.5) {
      if (other.w > 0.5 && uOpen > 0.001) {
        // Title: grains hold the letters, then let go and sink like snow.
        float s = soft((1.0 - uOpen - seed * 0.4) / 0.6);
        // Words at different distances are sized so they line up when seen from straight ahead.
        vec3 p = vec3((other.xy * uFit + vec2(0.0, uTitleY - 4.5)) * (uTitleD - other.z) / uTitleD + vec2(0.0, 4.5), 1.5 + other.z);
        vec3 own = vec3(fract(seed * 61.7), fract(seed * 83.1), fract(seed * 37.9)) * 2.0 - 1.0;
        p += (own * vec3(1.5, 1.1, 1.2) + current(p * 0.8 + own, seed) * 0.9 + vec3(p.x * 0.28, -0.9, 0.4)) * s;
        aim = transpose(turn) * p; steady = 1.0 - s;
        want = 1.0 - smoothstep(0.35, 1.0, s); alive = want > 0.001; steady = 0.6 * (1.0 - s);
        if (other.w > 2.5) { want *= smoothstep(0.0, 0.15, s); alive = alive && s > 0.0; }   // extra snow, seen only when the words scatter
        else if (other.w > 1.5) {                                                         // snow that keeps blowing off the letters
          float life = fract(uTime * (0.045 + 0.05 * fract(seed * 29.3)) + seed * 37.0);
          aim += transpose(turn) * (vec3(0.9 + 0.9 * fract(seed * 53.9), 0.3 * sin(life * 5.0 + seed * 40.0) + 0.1, own.z * 1.4) * life * 0.95);
          want *= smoothstep(0.0, 0.1, life) * (1.0 - smoothstep(0.3, 0.92, life));
        }
        k = mix(9.0, 26.0, fract(seed * 7.13));
      } else if (trait.w > 5.0) {
        // Snow that lands on the branches at the end.
        float q = clamp((uSettle * 1.4 - fract(seed * 17.3)) / 0.4, 0.0, 1.0), up = (1.0 - q) * (1.0 - 0.3 * q);
        aim = home + vec3(0.35 * sin(up * 5.0 + seed * 40.0), 3.4 * up, 0.35 * cos(up * 4.0 + seed * 70.0)) * min(1.0, up * 4.0);
        alive = q > 0.0; want = smoothstep(0.0, 0.3, q);
      } else if (trait.w > 1.5) {
        // Baubles: each flies in from outside and hangs itself as the lights reach it, from the top down.
        float q = clamp((uString / (LIGHT_TURNS + 1.2) * 1.12 - (trait.w - 2.0) * 0.95) / 0.14 - 0.25 * fract(seed * 17.3), 0.0, 1.0), off = 1.0 - soft(q);
        aim = vec3(spin(home.xz, off * 0.9) * (1.0 + 0.5 * off), home.y + 0.5 * off).xzy;
        alive = q > 0.0; want = smoothstep(0.0, 0.35, q); heat = 0.35 * off * smoothstep(0.0, 0.3, q);
      } else {
        // Tree: grains wait on a rising ring of light, then wind inwards to their needle. The ring turns with the growth.
        float grown = uGrow * 1.12, wait = trait.w - grown, t = clamp(-wait / 0.12, 0.0, 1.0), e = soft(t);
        float ringY = 0.16 + min(grown, 1.0) * (TREE_H - 0.2), ringR = reach(ringY) * 1.03 + 0.24;
        float a = fract(seed * 91.7) * 6.283, off = 0.045 * fract(seed * 47.3) + 0.42 * pow(fract(seed * 23.9), 7.0);
        float angle = atan(home.z, home.x) + (max(wait, -0.12) + 0.12) * 17.0 * (1.0 - e * e);
        float radius = mix(ringR + cos(a) * off, length(home.xz), e);
        aim = vec3(cos(angle) * radius, mix(ringY + sin(a) * off * 0.6, home.y, e), sin(angle) * radius);
        want = t > 0.0 ? 1.0 : uRing * step(fract(seed * 5.3), 0.4) * (1.0 - smoothstep(0.015, 0.06, wait));
        alive = t > 0.0 || want > 0.01;
        k = mix(110.0, k, soft(t * 3.0)); // the ring keeps its shape, released grains drift in softly
        heat = (1.0 - e) * (1.0 - e) * uRing * mix(1.0, 0.3, min(1.0, off * 8.0));
      }
    } else if (ground > 0.5) {
      // Snow spreads outwards from where the spark lands, in rings.
      float far = length(home.xz), r = min(far, max(0.0, uFront - fract(seed * 9.1) * fract(seed * 5.9) * 2.6));
      float behind = uFront - r, wave = exp(-behind * 0.42) * uRipple;
      aim = vec3(home.xz * (r / max(far, 0.001)), home.y).xzy;
      aim.y += cos(behind * 3.4) * wave * 0.15;
      heat = pow(max(0.0, cos(behind * 3.4)), 7.0) * wave * 0.85;
      want = max(smoothstep(0.55, 0.98, r / max(far, 0.001)), step(fract(seed * 5.3), 0.05)); // only some ride the wave, the rest appear as it passes
      alive = uFront > 0.01; k = 60.0; steady = 1.0;
    } else if (dust > 0.5) {
      // Two ribbons of loose grains climb round the tree. home = height, strand angle, distance from the ribbon.
      float h = fract(homeKind.x + uTime * (0.013 + 0.007 * seed));
      float y = 0.15 + h * (TREE_H + 0.3), a = homeKind.y + h * 9.5 + uTime * 0.07 + homeKind.z * 0.35;
      float r = TREE_W * pow(max(0.0, 1.0 - y / (TREE_H + 0.6)), 0.9) + 0.46 + homeKind.z * 0.22 + 0.12 * sin(h * 21.0 + homeKind.y);
      aim = home = vec3(cos(a) * r, y + trait.y * 0.16 + 0.1 * sin(a * 2.0 + uTime * 0.3), sin(a) * r);
      want = smoothstep(0.0, 0.14, h) * (1.0 - smoothstep(0.8, 1.0, h))
        * (0.35 + 0.65 * smoothstep(0.1, 0.9, 0.5 + 0.5 * sin(h * 17.0 - uTime * 0.25 + homeKind.y)))
        * smoothstep(0.0, 1.5, uString - (1.0 - h) * LIGHT_TURNS * 0.9); // the ribbons follow the lights down
      alive = uString > 0.01;
    } else if (star > 0.5) {
      // The same gold grains are the spark that falls first, and the star at the end.
      float a = seed * 6283.0, b = fract(seed * 77.1) * 6.283 + uTime * (0.5 + fract(seed * 31.0));
      vec3 ball = vec3(cos(a) * cos(b), sin(a), cos(a) * sin(b));
      if (uSpark.w > 0.01) {
        float stiff = fract(seed * 7.13);
        aim = uSpark.xyz + ball * (0.035 + 0.42 * stiff * pow(fract(seed * 13.3), 6.0)); // slow ones form a thin tail
        k = mix(110.0, 900.0, stiff); want = uSpark.w;
      } else {
        float r = 0.24 + 0.34 * fract(seed * 13.3);
        vec3 loose = vec3(0.0, STAR_Y, 0.0) + vec3(cos(b) * r, ball.y * 0.03 + 0.09 * cos(b + 0.8), sin(b) * r);
        aim = mix(loose, home, soft(uStar)); k = mix(k, 60.0, uStar);
        want = max(uOrbit * step(fract(seed * 5.3), 0.3) * 0.75, uStar); alive = want > 0.01;
      }
      steady = 1.0;
    } else if (gift > 0.5) {
      // Gifts burst from the trunk, tumble once and land with a small second bounce.
      float t = clamp((uGifts - other.w * 0.38) / 0.62, 0.0, 1.0), fly = min(t / 0.68, 1.0), rest = max(0.0, (t - 0.68) / 0.32);
      vec3 local = home - other.xyz;
      float size = mix(0.25, 1.0, soft(fly * 1.4));
      local.xy = spin(local.xy, (1.0 - fly) * (1.0 - fly) * 5.0); local.yz = spin(local.yz, (1.0 - fly) * 2.4);
      aim = mix(vec3(0.0, 0.7, 0.0), other.xyz, 1.0 - (1.0 - fly) * (1.0 - fly * 0.4)) + local * size;
      aim.y += 4.0 * fly * (1.0 - fly) * 1.9 + 4.0 * rest * (1.0 - rest) * 0.13;
      alive = t > 0.0; want = smoothstep(0.0, 0.12, t); heat = (1.0 - fly) * 0.45;
      k = mix(60.0, 260.0, fract(seed * 7.13)); steady = 1.0;
    } else if (kind > 5.5) {
      // Lamps, stone ring and small firs rise out of the snow as it spreads past them.
      float up = soft((uFront - length(home.xz) - 0.4) / 2.4);
      aim = vec3(home.x, home.y * up, home.z); want = smoothstep(0.0, 0.5, up); alive = up > 0.0; k = 60.0; steady = 1.0;
    } else {
      // Reindeer: gathers out of the snow, trots past the tree and comes apart again.
      float along = uDeer, step_ = along * 6.283 * 4.6 + other.z;
      vec3 q = home; float leg = other.w;
      float knee = leg * smoothstep(other.y + 0.07, other.y - 0.07, q.y), hip = leg * smoothstep(1.12, 0.8, q.y);
      q.xy = vec2(other.x, other.y) + spin(q.xy - vec2(other.x, other.y), -knee * 1.05 * pow(max(0.0, cos(step_ + 0.35)), 1.5)) ;
      q.xy = vec2(other.x, 1.0) + spin(q.xy - vec2(other.x, 1.0), hip * (0.44 * sin(step_) + 0.04));
      if (leg < 0.5) q = home;
      float beat = along * 6.283 * 9.2;
      q.y += 0.05 * sin(beat + 0.6) * smoothstep(0.1, 0.9, home.y) + 0.035 * sin(beat - 0.5) * smoothstep(0.5, 1.1, home.x);
      q.xz = vec2(q.x * 0.94 - q.z * 0.342, q.x * 0.342 + q.z * 0.94);   // turned a little towards the visitor
      q *= 0.72;
      float gather = soft((along - seed * 0.1) / 0.17);
      aim = q + vec3(mix(-3.3, 3.1, along), 0.0, 5.45 + 0.3 * along);
      aim += (1.0 - gather) * (current(q * 1.4, seed) * 0.9 + vec3(-1.6, 0.9 * fract(seed * 7.7), 0.3));
      float leave = 0.74 + 0.1 * smoothstep(-0.9, 1.3, home.x) + 0.1 * fract(seed * 11.9);
      alive = along > 0.005 && along < leave; want = gather; heat = (1.0 - gather) * 0.3;
      k = mix(120.0, 500.0, fract(seed * 7.13)); steady = 1.0;
    }

    vec4 was = texelFetch(tPos, at, 0);
    // Hidden, and not wanted now: it only has to stay hidden. When it is wanted again it starts from its new place anyway (see below).
    // Bulbs hang on tree grains even while those are hidden, so with lights on, the tree is worked out in full.
    if (!alive && was.w < 0.012 && uReset < 0.5 && (kind > 0.5 || uString <= 0.0 || uAway > 0.99)) {
      outPos = vec4(was.xyz, max(0.0, was.w - uDt * (0.75 + 0.9 * fract(seed * 3.9)))); outVel = vec4(0.0); return;
    }
    vec3 p = was.xyz, v = texelFetch(tVel, at, 0).xyz; float seen = was.w;
    if (uReset > 0.5) {
      p = aim + current(aim * 1.7, seed) * uScatter * (0.35 + seed) * (1.0 - ground) * (1.0 - star);
      v = vec3(0.0); seen = 0.0;
      if (uScatter < 0.001 && alive) seen = want;
    } else if (seen < 0.012) { p = aim; v = vec3(0.0); } // still invisible: wait exactly where it will appear
    if (uInside < 0.5 && dust > 0.5 && distance(p, aim) > 3.0 || steady > 1.5) { p = aim; v = vec3(0.0); steady = min(steady, 1.0); } // back to the bottom, while invisible

    float damp = 1.5 * sqrt(k);                          // settles with almost no bounce
    vec3 target = aim + current(aim, seed) * 0.016 * uDrift * trait.z * (1.0 - steady * (kind < 0.5 ? 0.7 : 1.0));
    vec3 force = (target - p) * k;
    if (alive) seen += (want - seen) * (1.0 - exp(-uDt * 7.0));
    else { // let go: drift off with the current and fade
      force = current(p * 0.8, seed) * 1.6 + vec3(0.0, 0.5 - seed, 0.0); damp = 1.1; heat = 0.0;
      seen = max(0.0, seen - uDt * (0.75 + 0.9 * fract(seed * 3.9)));
    }

    vec3 w = turn * p, r = w - uEye;
    r -= uRay * dot(r, uRay);
    float dist = length(r);
    float near = exp(-dist * dist / 0.62) * uHand * (uEffect > 0.5 && uInside > 0.5 ? 2.2 : 1.0) * mix(0.45, 1.0, smoothstep(-2.4, 1.6, w.z));
    if (near > 0.002) {
      vec3 push = r / max(dist, 0.12);
      float speed = length(uHandVel), loose = 0.45 + 1.1 * fract(seed * 3.77);
      vec3 hand = push * (3.6 + 1.5 * speed)
                + cross(uRay, push) * (1.6 + 1.7 * speed)
                + uHandVel * 2.6
                + current(w * 2.1, seed) * (0.9 + 0.8 * speed);
      force += (transpose(turn) * hand) * near * loose * (1.0 - 0.8 * ground) * (1.0 - 0.7 * star);
    }
    v = (v + force * uDt) * exp(-damp * uDt);
    v *= min(1.0, mix(9.0, 22.0, max(star, gift)) / max(length(v), 0.001));
    outPos = vec4(p + v * uDt, seen);
    outVel = vec4(v, heat);
  }`;

export class Motion {
  constructor(renderer, grains) {
    this.renderer = renderer;
    const width = Math.ceil(Math.sqrt(grains.count)), height = Math.ceil(grains.count / width);
    this.width = width;
    const texture = (fill) => {
      const data = new Float32Array(width * height * 4);
      for (let i = 0; i < grains.count; i++) fill(data, i * 4, i);
      const t = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
      t.needsUpdate = true;
      t.onUpdate = () => { t.image.data = null; t.onUpdate = null; }; // the graphics card has its copy now
      return t;
    };
    const { position, normal, info, wait, other } = grains;
    const home = texture((d, o, i) => { d[o] = position[i * 3]; d[o + 1] = position[i * 3 + 1]; d[o + 2] = position[i * 3 + 2]; d[o + 3] = info[i * 4 + 2]; });
    const trait = texture((d, o, i) => { d[o] = info[i * 4 + 3]; d[o + 1] = normal[i * 3]; d[o + 2] = info[i * 4 + 1]; d[o + 3] = wait[i]; });
    const second = texture((d, o, i) => { for (let c = 0; c < 4; c++) d[o + c] = other[i * 4 + c]; });
    const target = () => new THREE.WebGLRenderTarget(width, height, {
      count: 2, type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false,
    });
    this.now = target(); this.next = target();
    this.material = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false,
      vertexShader: 'in vec3 position; void main() { gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }',
      fragmentShader: pass,
      uniforms: {
        tHome: { value: home }, tTrait: { value: trait }, tOther: { value: second }, tPos: { value: null }, tVel: { value: null },
        uAway: shared.uAway, uTime: shared.uTime, uTurn: shared.uTurn, uDrift: shared.uDrift, uEye: shared.uEye, uRay: shared.uRay, uHandVel: shared.uHandVel, uHand: shared.uHand,
        uCover: shared.uCover, uTitleY: shared.uTitleY, uTitleD: shared.uTitleD, uOpen: shared.uOpen, uFit: shared.uFit, uSpark: shared.uSpark, uFront: shared.uFront, uRipple: shared.uRipple, uGrow: shared.uGrow, uRing: shared.uRing,
        uOrbit: shared.uOrbit, uStar: shared.uStar, uGifts: shared.uGifts, uDeer: shared.uDeer, uSettle: shared.uSettle, uString: shared.uString,
        uInside: shared.uInside, uGather: shared.uGather, uSharp: shared.uSharp, uTell: shared.uTell, uWordFit: shared.uWordFit,
        uPicAt: shared.uPicAt, uPicRight: shared.uPicRight, uPicUp: shared.uPicUp, uWordsAt: shared.uWordsAt, tWords: shared.tWords,
        uEffect: shared.uEffect, uPlay: shared.uPlay, uStride: shared.uStride, uDt: { value: 0 }, uReset: { value: 1 }, uScatter: { value: 0 },
      },
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.material);
    quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(quad);
    this.camera = new THREE.Camera(); this.count = grains.count;
  }

  // Short lists of grains (particles.js), for moments when all others are hidden: only their places in the textures are worked out,
  // with the very same shader. A hidden grain starts from its new place when it is needed again, so nothing is lost by leaving it.
  list(lists) {
    const material = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, fragmentShader: pass, uniforms: this.material.uniforms,
      vertexShader: 'in vec3 position; void main() { gl_Position = vec4(position.xy, 0.0, 1.0); gl_PointSize = 1.0; }' });
    this.few = new THREE.Scene(); this.lists = {};
    for (const [name, { ids }] of Object.entries(lists)) {
      const at = new Float32Array(ids.length * 3); ids.forEach((id, n) => { at[n * 3] = ((id % this.width) + 0.5) / this.width * 2 - 1; at[n * 3 + 1] = (Math.floor(id / this.width) + 0.5) / this.now.height * 2 - 1; });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(at, 3).onUpload(function () { this.array = null; })); g.setDrawRange(0, ids.length);
      g.boundingSphere = new THREE.Sphere(); // or Three.js would work it out from the list that is freed above
      const points = new THREE.Points(g, material); points.frustumCulled = false; this.few.add(points); this.lists[name] = points;
    }
    // Drawn once now, so the graphics card has it ready. The first real step replaces everything.
    this.renderer.setRenderTarget(this.next); this.renderer.render(this.few, this.camera); this.renderer.setRenderTarget(null);
  }

  // Start from loose dust that gathers into the tree (0 = already in place).
  reset(scatter) {
    this.material.uniforms.uReset.value = 1;
    this.material.uniforms.uScatter.value = scatter;
  }

  step(dt, only = null) { // only: names of short lists, or null for every grain
    if (only) for (const name in this.lists) this.lists[name].visible = only.includes(name);
    const clears = this.renderer.autoClear; this.renderer.autoClear = !only; // the places of hidden grains stay as they are
    const u = this.material.uniforms, parts = dt > 1 / 45 && !this.single ? 2 : 1; // two smaller steps when a frame was slow. Built-in graphics take one (the springs stay calm with it), or slow frames would get slower still
    for (let i = 0; i < parts; i++) {
      u.uDt.value = dt / parts;
      u.tPos.value = this.now.textures[0]; u.tVel.value = this.now.textures[1];
      this.renderer.setRenderTarget(this.next);
      this.renderer.render(only ? this.few : this.scene, this.camera);
      [this.now, this.next] = [this.next, this.now];
      u.uReset.value = 0;
    }
    this.renderer.setRenderTarget(null); this.renderer.autoClear = clears;
    shared.tPos.value = this.now.textures[0];
    shared.tVel.value = this.now.textures[1];
  }
}
