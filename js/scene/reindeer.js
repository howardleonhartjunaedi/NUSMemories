// A reindeer sculpted from rounded shapes, with grains spread over its surface. It faces +x with its hooves at y = 0.
// motion.js makes it walk, using the joint details stored with each grain.
import { random } from './tree.js';

const BODY = [], HORN = [];
const add = (list, a, b, r1, r2, leg = -1) => list.push({ a, b, r1, r2, leg, size: (Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) + r1 + r2) * (r1 + r2) });
add(BODY, [-0.52, 1.13, 0], [0.4, 1.12, 0], 0.255, 0.285);    // barrel
add(BODY, [-0.3, 1.02, 0], [0.38, 0.98, 0], 0.2, 0.24);       // belly and chest
add(BODY, [0.48, 1.2, 0], [0.9, 1.66, 0], 0.215, 0.12);       // neck
add(BODY, [0.56, 0.98, 0], [0.84, 1.42, 0], 0.12, 0.09);      // mane under the neck
add(BODY, [0.93, 1.74, 0], [1.08, 1.68, 0], 0.118, 0.098);    // skull
add(BODY, [1.08, 1.67, 0], [1.3, 1.56, 0], 0.085, 0.066);     // muzzle
add(BODY, [-0.74, 1.24, 0], [-0.86, 1.12, 0], 0.075, 0.04);   // tail
for (const z of [-1, 1]) {
  const front = z > 0 ? 0 : 1, back = z > 0 ? 1 : 0;          // opposite legs move together, as in a trot
  add(BODY, [0.88, 1.8, 0.09 * z], [0.75, 1.85, 0.24 * z], 0.04, 0.02);
  add(BODY, [0.4, 0.98, 0.14 * z], [0.43, 0.54, 0.135 * z], 0.115, 0.054, front);
  add(BODY, [0.43, 0.54, 0.135 * z], [0.41, 0.1, 0.135 * z], 0.05, 0.036, front);
  add(BODY, [0.41, 0.08, 0.135 * z], [0.46, 0.03, 0.135 * z], 0.046, 0.044, front);
  add(BODY, [-0.52, 1.05, 0.13 * z], [-0.43, 0.76, 0.15 * z], 0.19, 0.1, 2 + back);
  add(BODY, [-0.43, 0.76, 0.15 * z], [-0.62, 0.5, 0.145 * z], 0.095, 0.052, 2 + back);
  add(BODY, [-0.62, 0.5, 0.145 * z], [-0.56, 0.1, 0.14 * z], 0.05, 0.036, 2 + back);
  add(BODY, [-0.56, 0.08, 0.14 * z], [-0.51, 0.03, 0.14 * z], 0.046, 0.044, 2 + back);
  // Antlers sweep back, then up and forward, with a few points.
  const beam = [[0.93, 1.83, 0.055], [0.74, 2.02, 0.19], [0.6, 2.25, 0.32], [0.62, 2.5, 0.4], [0.78, 2.72, 0.4]].map(([x, y, w]) => [x, y, w * z]);
  for (let i = 0; i < 4; i++) add(HORN, beam[i], beam[i + 1], 0.034 - i * 0.005, 0.029 - i * 0.005);
  for (const [from, to] of [[beam[0], [1.16, 2.0, 0.1]], [beam[1], [0.92, 2.24, 0.26]], [beam[2], [0.38, 2.42, 0.36]], [beam[3], [0.48, 2.76, 0.42]], [beam[2], [0.8, 2.42, 0.34]]]) add(HORN, from, [to[0], to[1], Math.abs(to[2]) * z], 0.024, 0.011);
}
const ALL = [...BODY, ...HORN];
BODY[0].size *= 1.9; BODY[2].size *= 1.3; // the back and neck face the light, so they get a denser coat

function away(s, x, y, z) {
  const bx = s.b[0] - s.a[0], by = s.b[1] - s.a[1], bz = s.b[2] - s.a[2], px = x - s.a[0], py = y - s.a[1], pz = z - s.a[2];
  const t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (s.r1 + (s.r2 - s.r1) * t);
}
// Distance to the whole animal, with soft joins between the body parts.
function surface(x, y, z) {
  let d = 9;
  for (const s of BODY) { const e = away(s, x, y, z), h = Math.max(0, 0.07 - Math.abs(d - e)) / 0.07; d = Math.min(d, e) - h * h * 0.0175; }
  for (const s of HORN) d = Math.min(d, away(s, x, y, z));
  return d;
}

export function sculptReindeer(count, seed, facing) {
  const rnd = random(seed), c = Math.cos(facing), s = Math.sin(facing);
  const out = { count, position: new Float32Array(count * 3), normal: new Float32Array(count * 3), color: new Float32Array(count * 3), info: new Float32Array(count * 4), other: new Float32Array(count * 4) };
  const total = ALL.reduce((sum, p) => sum + p.size, 0);
  for (let k = 0; k < count; k++) {
    let i = 0, pick = rnd() * total;
    while (i < ALL.length - 1 && pick > ALL[i].size) pick -= ALL[i++].size;
    const part = ALL[i], horn = i >= BODY.length, t = rnd(), a = rnd() * 6.283, up = rnd() * 2 - 1, flat = Math.sqrt(1 - up * up), r = part.r1 + (part.r2 - part.r1) * t;
    const p = [0, 1, 2].map((n) => part.a[n] + (part.b[n] - part.a[n]) * t + [Math.cos(a) * flat, up, Math.sin(a) * flat][n] * r);
    let n = [0, 1, 0];
    for (let step = 0; step < 3; step++) { // slide onto the joined surface
      const e = 0.004, d = surface(...p);
      n = [surface(p[0] + e, p[1], p[2]) - d, surface(p[0], p[1] + e, p[2]) - d, surface(p[0], p[1], p[2] + e) - d];
      const l = Math.hypot(...n) || 1; n = n.map((v) => v / l);
      for (let m = 0; m < 3; m++) p[m] -= n[m] * d;
    }
    const fur = (rnd() - 0.5) * 0.05 * (horn ? 0.1 : 1), v = 0.62 + rnd() * 0.43;
    n = n.map((x) => x + (rnd() - 0.5) * 0.75 * (horn ? 0.4 : 1)); // hairs point every way, so the coat glitters instead of looking smooth
    { const l = Math.hypot(...n) || 1; n = n.map((x) => x / l); }
    out.position.set([p[0] + n[0] * fur, Math.max(0.005, p[1] + n[1] * fur), p[2] + n[2] * fur], k * 3); // full size, motion.js scales it
    out.normal.set([n[0] * c - n[2] * s, n[1], n[0] * s + n[2] * c], k * 3);
    const nose = p[0] > 1.3 && !horn, hoof = p[1] < 0.075;
    const tone = nose || hoof ? [0.24, 0.27, 0.32] : horn ? [0.74, 0.68, 0.6] : [0.84, 0.92, 0.98];
    out.color.set(tone.map((x) => x * v), k * 3);
    out.info.set([(horn ? 0.0052 : 0.0046) + 0.0034 * rnd() ** 2, 1, 5, rnd()], k * 4);
    // For walking: the leg's hip and knee, and which pair it moves with.
    const back = part.leg >= 2;
    out.other.set(part.leg < 0 ? [0, 0, 0, 0] : [back ? -0.5 : 0.41, back ? 0.5 : 0.54, (part.leg % 2) * Math.PI, 1], k * 4);
  }
  return out;
}
