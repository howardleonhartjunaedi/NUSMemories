// Wrapped presents made of grains, placed in small groups around the foot of the tree.
import { random } from './tree.js';

const IVORY = [0.95, 0.91, 0.82], RED = [0.56, 0.12, 0.13], GREEN = [0.1, 0.34, 0.28], ICE = [0.6, 0.72, 0.8], BLUE = [0.14, 0.24, 0.38];
// angle round the tree, distance, width, height, depth, own turn, paper, ribbon
const GIFTS = [
  [2.62, 3.75, 0.62, 0.48, 0.58, 0.35, RED, IVORY], [2.36, 4.1, 0.4, 0.32, 0.4, -0.5, ICE, RED], [2.88, 4.15, 0.34, 0.56, 0.34, 0.8, GREEN, IVORY],
  [0.72, 3.75, 0.55, 0.64, 0.55, -0.25, BLUE, IVORY], [0.45, 4.1, 0.5, 0.3, 0.4, 0.5, RED, ICE], [0.98, 4.12, 0.34, 0.34, 0.34, 0.9, IVORY, GREEN],
  [1.55, 4.0, 0.52, 0.4, 0.46, 0.15, GREEN, IVORY], [1.78, 4.3, 0.32, 0.26, 0.32, -0.6, RED, IVORY],
  [4.35, 3.75, 0.6, 0.45, 0.52, 0.3, GREEN, IVORY], [4.66, 4.1, 0.4, 0.36, 0.4, -0.4, RED, IVORY],
  [5.65, 3.8, 0.46, 0.55, 0.46, 0.6, ICE, BLUE], [3.5, 4.0, 0.44, 0.36, 0.44, -0.2, BLUE, ICE],
];

export function wrapGifts(count, seed, groundAt) {
  const rnd = random(seed), range = (a, b) => a + (b - a) * rnd();
  const out = { count, position: new Float32Array(count * 3), normal: new Float32Array(count * 3), color: new Float32Array(count * 3), info: new Float32Array(count * 4), other: new Float32Array(count * 4) };
  const area = GIFTS.map(([, , w, h, d]) => 2 * (w * h + d * h) + w * d + 0.2), all = area.reduce((a, b) => a + b);
  let k = 0;
  GIFTS.forEach(([angle, far, w, h, d, turn, paper, ribbon], n) => {
    const end = n === GIFTS.length - 1 ? count : k + Math.round((count * area[n]) / all);
    const out_ = far + 1.1, cx = Math.cos(angle) * out_, cz = Math.sin(angle) * out_, cy = groundAt(cx, cz) - 0.03, c = Math.cos(turn), s = Math.sin(turn);
    const faces = [w * d, w * h, w * h, d * h, d * h], sum = faces.reduce((a, b) => a + b);
    const put = (p, m, colour, size, shade) => {
      out.position.set([cx + p[0] * c - p[2] * s, cy + p[1], cz + p[0] * s + p[2] * c], k * 3);
      out.normal.set([m[0] * c - m[2] * s, m[1], m[0] * s + m[2] * c], k * 3);
      const v = range(0.8, 1.08);
      out.color.set(colour.map((x) => x * v), k * 3);
      out.info.set([size, shade, 4, rnd()], k * 4);
      out.other.set([cx, cy, cz, n / GIFTS.length], k * 4);
      k++;
    };
    while (k < end) {
      if (rnd() < 0.09) { // bow: two loops and a knot
        const side = rnd() < 0.5 ? -1 : 1, a = rnd() * 6.283, wide = Math.min(w, d) * 0.3;
        const lx = side * wide * (0.5 - 0.5 * Math.cos(a)), ly = wide * 0.62 * Math.sin(a) * (0.35 + 0.65 * Math.abs(lx) / wide);
        const across = range(-1, 1) * 0.05 * (0.5 + Math.abs(lx) / wide);
        put([lx * 0.8 - across * 0.6, h + 0.05 + Math.max(-0.03, ly * 0.75 + 0.045), lx * 0.6 + across * 0.8], [Math.cos(a) * side * -0.5, 0.75, 0.45], ribbon, range(0.0062, 0.0088), 1);
        continue;
      }
      let f = 0, pick = rnd() * sum; while (f < 4 && pick > faces[f]) pick -= faces[f++];
      let u = range(-0.5, 0.5), v = range(-0.5, 0.5);
      const edge = rnd() < 0.1; // folded edges catch a little more light
      if (edge) { if (rnd() < 0.5) u = Math.sign(u) * 0.5; else v = Math.sign(v) * 0.5; }
      const lid = f === 0, long = lid ? d : h, across = f < 3 ? w : d, band = 0.044;
      const tied = Math.abs(u * across) < band || (lid && Math.abs(v * long) < band), lift = tied ? 0.01 : 0;
      const p = lid ? [u * w, h + lift, v * d] : f < 3 ? [u * w, (v + 0.5) * h, (f === 1 ? 1 : -1) * (d / 2 + lift)] : [(f === 3 ? 1 : -1) * (w / 2 + lift), (v + 0.5) * h, u * d];
      const m = lid ? [0, 1, 0] : f < 3 ? [0, 0.12, f === 1 ? 1 : -1] : [f === 3 ? 1 : -1, 0.12, 0];
      const base = lid ? 1 : 0.55 + 0.45 * Math.min(1, (v + 0.5) * 2.2); // darker where it meets the snow
      put(p, m, tied ? ribbon : edge ? paper.map((x) => x * 0.75 + 0.2) : paper, range(0.0078, 0.0112), base);
    }
  });
  return out;
}
