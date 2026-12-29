// The square around the tree: a low stone ring, park lamps and small snowy firs. They are here to show how tall it is.
import { random } from './tree.js';

export const LAMP_HEIGHT = 1.42;
const LAMPS = 7, LAMP_RING = 8.6, KERB = 6.9;
export const lamps = Array.from({ length: LAMPS }, (_, i) => {
  const a = 0.62 + (i / LAMPS) * Math.PI * 2;
  return [Math.cos(a) * LAMP_RING, LAMP_HEIGHT, Math.sin(a) * LAMP_RING];
});
// angle, distance, height
const FIRS = [[3.55, 11, 2.3], [3.82, 12.1, 1.7], [5.55, 11.2, 2.5], [5.9, 12.3, 1.8], [4.6, 12.7, 2.1], [2.95, 12.5, 1.6], [0.12, 12, 1.9], [1.95, 12.8, 1.5], [1.2, 13, 1.6]];

export function buildPlace(count, seed, groundAt) {
  const rnd = random(seed), range = (a, b) => a + (b - a) * rnd();
  const out = { count, position: new Float32Array(count * 3), normal: new Float32Array(count * 3), color: new Float32Array(count * 3), info: new Float32Array(count * 4), other: new Float32Array(count * 4) };
  let k = 0;
  const put = (p, n, colour, size, shade) => {
    const l = Math.hypot(...n) || 1, v = range(0.82, 1.05);
    out.position.set(p, k * 3); out.normal.set(n.map((x) => x / l), k * 3); out.color.set(colour.map((x) => x * v), k * 3);
    out.info.set([size, shade, 6, rnd()], k * 4); k++;
  };
  const kerb = Math.round(count * 0.22), posts = Math.round(count * 0.16);
  while (k < kerb) { // a ring of stones with snow on top and a narrow gap between them
    const a = rnd() * 6.283, stone = (a / 6.283) * 68, gap = Math.abs((stone % 1) - 0.5) > 0.475;
    if (gap) continue;
    const top = rnd() < 0.62, side = rnd() < 0.5 ? -1 : 1, r = KERB + (top ? range(-0.16, 0.16) : side * 0.16), y = top ? 0.2 : range(0, 0.2);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    put([x, groundAt(x, z) + y, z], top ? [0, 1, 0] : [Math.cos(a) * side, 0.1, Math.sin(a) * side], top ? [0.8, 0.88, 0.95] : [0.3, 0.33, 0.38], range(0.006, 0.0115), 0.9);
  }
  while (k < kerb + posts) { // slim posts with a small lantern
    const [cx, , cz] = lamps[Math.floor(rnd() * LAMPS)], a = rnd() * 6.283, base = groundAt(cx, cz), part = rnd();
    const y = part < 0.62 ? range(0, LAMP_HEIGHT - 0.1) : part < 0.8 ? range(0, 0.16) : LAMP_HEIGHT + range(0.075, 0.115);
    const r = part < 0.62 ? 0.018 : part < 0.8 ? 0.05 - y * 0.12 : 0.062 * Math.sqrt(rnd());
    const roof = part >= 0.8;
    put([cx + Math.cos(a) * r, base + y, cz + Math.sin(a) * r], roof ? [0, 1, 0] : [Math.cos(a), 0, Math.sin(a)], roof ? [0.82, 0.9, 0.96] : [0.17, 0.2, 0.24], range(0.005, 0.0085), 1);
  }
  const total = FIRS.reduce((s, f) => s + f[2] ** 2, 0);
  while (k < count) {
    let i = 0, pick = rnd() * total; while (i < FIRS.length - 1 && pick > FIRS[i][2] ** 2) pick -= FIRS[i++][2] ** 2;
    const [angle, far, h] = FIRS[i], a = rnd() * 6.283, u = 1 - Math.sqrt(rnd()) * 0.98;
    // Saw-toothed tiers, with every bough a slightly different length.
    const tiers = Math.round(h * 4.2), tier = u * tiers, inTier = tier - Math.floor(tier), bough = 0.78 + 0.22 * Math.sin(a * (7 + (Math.floor(tier) % 3)) + Math.floor(tier) * 2.1 + i);
    const r = (0.33 * h * (1 - (Math.floor(tier) + inTier * 0.55) / tiers) * bough + 0.02) * Math.pow(rnd(), 0.35);
    const x = Math.cos(angle) * far + Math.cos(a) * r, z = Math.sin(angle) * far + Math.sin(a) * r;
    const snowy = rnd() < 0.5 - inTier * 0.35;
    put([x, 0.12 + u * h + (snowy ? 0.015 : 0), z], [Math.cos(a), snowy ? 1.6 : 0.4, Math.sin(a)], snowy ? [0.85, 0.92, 0.98] : [0.08, 0.27, 0.23], range(0.006, 0.0125), 0.5 + 0.4 * Math.min(1, r / (0.2 * h)));
  }
  return out;
}
