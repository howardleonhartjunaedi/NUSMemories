// Grows a fir tree from a fixed seed and returns one grain of light per needle.
// No drawing code here: only plain arrays, so the same grains can later flow into other shapes.

// The proportions of a tall city-square tree. Shaders, lights, ring and ribbons all follow these numbers.
export const TREE_HEIGHT = 11.2;
export const TRUNK_CLEAR = 1.0; // bare trunk below the lowest branches
const WIDTH = 4.65, TAPER = 0.92;
export const LIGHT_TURNS = 15; // times the string of lights goes round the tree
export const LIGHT_TOP = TREE_HEIGHT - 0.6, LIGHT_LOW = TRUNK_CLEAR + 0.15;
const f = (x) => x.toFixed(4);
export const GLSL_TREE = `
  const float TREE_H = ${f(TREE_HEIGHT)}, TREE_CLEAR = ${f(TRUNK_CLEAR)}, TREE_W = ${f(WIDTH)}, STAR_Y = ${f(TREE_HEIGHT + 0.5)};
  const float LIGHT_TOP = ${f(LIGHT_TOP)}, LIGHT_LOW = ${f(LIGHT_LOW)}, LIGHT_TURNS = ${f(LIGHT_TURNS)};
  float reach(float y) { return TREE_W * pow(1.0 - clamp((y - TREE_CLEAR) / (TREE_H - TREE_CLEAR), 0.0, 1.0), ${f(TAPER)}) + 0.05; }`;

export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mix = (a, b, t) => a + (b - a) * t;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const norm = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// How far branches reach at a given height.
export function reach(y) {
  const u = clamp((y - TRUNK_CLEAR) / (TREE_HEIGHT - TRUNK_CLEAR));
  return WIDTH * Math.pow(1 - u, TAPER) + 0.05;
}

const GREEN_DEEP = [0.055, 0.27, 0.1];
const GREEN = [0.19, 0.64, 0.26];
const GREEN_FROST = [0.5, 0.82, 0.48];
const SNOW = [0.92, 0.965, 1.0];
const BARK = [0.3, 0.235, 0.2];

export function growTree(seed, count) {
  const rnd = random(seed);
  const range = (a, b) => mix(a, b, rnd());
  const twigs = []; // straight pieces that carry needles

  function branch(y0, angle, length, lift, droop) {
    const dir = [Math.cos(angle), 0, Math.sin(angle)];
    const side = [-dir[2], 0, dir[0]];
    const sway = range(-0.12, 0.12) * length;
    const at = (s) => {
      const h = length * (lift * s - droop * s * s + 0.2 * s * s * s * s);
      const w = sway * s * s;
      return [dir[0] * length * s + side[0] * w, y0 + h, dir[2] * length * s + side[2] * w];
    };
    const snowSeed = rnd() * 40;
    const steps = Math.max(4, Math.round(length / 0.15));
    for (let i = 0; i < steps; i++) {
      const s0 = i / steps, s1 = (i + 1) / steps;
      twigs.push({ a: at(s0), b: at(s1), out: s0, thick: 0.092, weight: s0 < 0.2 ? 0.35 : 1, snowSeed, s0, s1 });
    }
    // Side twigs form a flat, feathered spray, longest near the middle of the branch.
    const pairs = Math.max(2, Math.round(length / 0.135));
    for (let i = 0; i < pairs; i++) {
      const s = mix(0.16, 0.95, (i + rnd() * 0.6) / pairs);
      const p = at(s), q = at(Math.min(1, s + 0.05));
      const fwd = norm([q[0] - p[0], q[1] - p[1], q[2] - p[2]]);
      const len = (0.08 + length * 0.27 * Math.sin(Math.PI * Math.pow(s, 0.75)) * (1 - 0.35 * s)) * range(0.75, 1.15);
      for (const sign of [-1, 1]) {
        const spread = range(0.7, 1.0) * sign;
        const d = norm([fwd[0] + side[0] * spread, fwd[1] - range(0.05, 0.28), fwd[2] + side[2] * spread]);
        const mid = [p[0] + d[0] * len * 0.55, p[1] + d[1] * len * 0.55, p[2] + d[2] * len * 0.55];
        const end = [p[0] + d[0] * len, p[1] + d[1] * len - len * 0.1, p[2] + d[2] * len];
        twigs.push({ a: p, b: mid, out: s, thick: 0.074, weight: 1, snowSeed, s0: s, s1: s + 0.1 });
        twigs.push({ a: mid, b: end, out: Math.min(1, s + 0.2), thick: 0.06, weight: 1, snowSeed, s0: s + 0.1, s1: s + 0.2 });
      }
    }
  }

  // Uneven tiers, closer together towards the top.
  let y = TRUNK_CLEAR + 0.32, turn = rnd() * 6.28;
  while (y < TREE_HEIGHT - 0.22) {
    const u = (y - TRUNK_CLEAR) / (TREE_HEIGHT - TRUNK_CLEAR);
    const n = Math.round(mix(15, 7, u));
    const tierReach = range(0.93, 1.07);
    for (let i = 0; i < n; i++) {
      const angle = turn + (i / n) * Math.PI * 2 + range(-0.16, 0.16);
      const length = reach(y) * tierReach * range(0.76, 1.1);
      branch(y + range(-0.13, 0.13) * mix(1, 0.6, u), angle, length, mix(0.03, 0.42, u * u) + range(-0.05, 0.05), mix(0.42, 0.34, u) * range(0.85, 1.15));
    }
    // A few short branches between tiers, so the gaps are uneven too.
    for (let i = 0; i < Math.round(mix(9, 4, u)); i++) {
      const yi = y + range(0.14, 0.32) * mix(1, 0.6, u);
      if (yi < TREE_HEIGHT - 0.25) branch(yi, rnd() * 6.28, reach(yi) * range(0.5, 0.92), mix(0.05, 0.45, u), 0.45);
    }
    turn += 2.4;
    y += mix(0.52, 0.27, u) * range(0.86, 1.14);
  }
  // The leader: the thin top shoot that carries the star.
  twigs.push({ a: [0, TREE_HEIGHT - 0.75, 0], b: [0, TREE_HEIGHT + 0.06, 0], out: 0.8, thick: 0.07, weight: 1.3, snowSeed: 3, s0: 0.5, s1: 1 });

  const trunkCount = Math.round(count * 0.045);
  const position = new Float32Array(count * 3), normal = new Float32Array(count * 3), color = new Float32Array(count * 3);
  const size = new Float32Array(count), shade = new Float32Array(count), snow = new Float32Array(count);

  // Share the grains between twigs by length.
  const totals = [];
  let total = 0;
  for (const t of twigs) {
    t.d = [t.b[0] - t.a[0], t.b[1] - t.a[1], t.b[2] - t.a[2]];
    t.length = Math.hypot(...t.d);
    total += t.length * t.weight;
    totals.push(total);
  }

  let k = 0;
  const put = (p, n, c, sz, sh, sn) => {
    position.set(p, k * 3); normal.set(n, k * 3); color.set(c, k * 3);
    size[k] = sz * 1.32; shade[k] = sh; snow[k] = sn; k++;
  };

  const BAUBLES = 190, baubles = Math.round(count * 0.085), needles = count - trunkCount - baubles;
  for (let i = 0, j = 0; i < needles; i++) {
    const pick = ((i + rnd()) / needles) * total;
    while (j < totals.length - 1 && totals[j] < pick) j++;
    const t = twigs[j], f = rnd();
    const fwd = norm(t.d);
    const e1 = norm(cross(fwd, [0, 1, 0.001])), e2 = cross(e1, fwd);
    const a = rnd() * 6.283, ca = Math.cos(a), sa = Math.sin(a);
    const radial = [e1[0] * ca + e2[0] * sa, e1[1] * ca + e2[1] * sa, e1[2] * ca + e2[2] * sa];
    const l = Math.pow(rnd(), 0.7) * t.thick;
    const p = [0, 1, 2].map((c) => t.a[c] + t.d[c] * f + radial[c] * l + fwd[c] * l * 0.9);

    // Snow lies in patches on whatever faces up, and more of it towards the tips.
    const s = mix(t.s0, t.s1, f);
    const patch = 0.5 + 0.5 * Math.sin(s * 9 + t.snowSeed) * Math.cos(s * 4.3 + t.snowSeed * 1.7);
    const settled = smooth(0.05, 0.66, radial[1]) * smooth(0.24, 0.6, patch * 0.66 + t.out * 0.36);
    const isSnow = rnd() < settled * 0.95;
    const out = clamp(Math.hypot(p[0], p[2]) / reach(p[1]));
    if (isSnow) {
      p[1] += 0.014 + rnd() * 0.022;
      const v = range(0.9, 1);
      put(p, norm([radial[0] * 0.4, 1, radial[2] * 0.4]), SNOW.map((c) => c * v), mix(0.0042, 0.0125, Math.pow(rnd(), 3.6)), mix(0.55, 1, smooth(0.1, 0.7, out)), 1);
    } else {
      const g = smooth(0.25, 1, out) * 0.65 + rnd() * 0.35;
      let c = GREEN_DEEP.map((x, m) => mix(x, GREEN[m], g));
      const tip = smooth(0.75, 1, l / t.thick) * smooth(0.5, 1, out) * rnd();
      c = c.map((x, m) => mix(x, GREEN_FROST[m], tip * 0.9));
      const n = norm([radial[0] + p[0] * 0.25, radial[1] + 0.25, radial[2] + p[2] * 0.25]);
      put(p, n, c, mix(0.0044, 0.0104, Math.pow(rnd(), 2.8)), mix(0.22, 1, smooth(0.1, 0.95, out)), 0);
    }
  }

  // Baubles: small round ornaments hanging under the branch tips, in a few quiet colours.
  for (let b = 0; b < BAUBLES; b++) {
    const f = Math.pow((b + 0.5) / BAUBLES, 0.6), y = mix(TREE_HEIGHT - 0.9, TRUNK_CLEAR + 0.25, f), a = b * 2.39996 + range(-0.2, 0.2);
    const r = reach(y) * range(0.86, 0.97), big = mix(0.05, 0.098, f) * range(0.85, 1.15), c = [[0.62, 0.11, 0.12], [0.8, 0.87, 0.93], [0.72, 0.53, 0.27], [0.62, 0.11, 0.12]][b % 4];
    // Hang from the nearest needle, so none floats.
    let hang = null, near = 0.5;
    for (let i = b % 7; i < needles; i += 7) {
      if (shade[i] < 0.75) continue;
      const d = (position[i * 3] - Math.cos(a) * r) ** 2 + (position[i * 3 + 1] - y) ** 2 + (position[i * 3 + 2] - Math.sin(a) * r) ** 2;
      if (d < near) { near = d; hang = i; }
    }
    if (hang === null) continue;
    const at = [position[hang * 3], position[hang * 3 + 1] - big * 1.05, position[hang * 3 + 2]];
    const each = Math.floor(baubles / BAUBLES);
    for (let i = 0; i < each && k < count; i++) {
      const up = rnd() * 2 - 1, q = rnd() * 6.283, w = Math.sqrt(1 - up * up), n = [Math.cos(q) * w, up, Math.sin(q) * w];
      const shine = Math.pow(Math.max(0, n[0] * -0.62 + n[1] * 0.62 + n[2] * 0.48), 26); // one small highlight, towards the moon
      put([at[0] + n[0] * big, at[1] + n[1] * big, at[2] + n[2] * big], n, c.map((x) => mix(x, 1, shine * 0.85)), range(0.006, 0.0095), 0.95, 0);
    }
  }

  const hung = k; // grains from `needles` up to here are baubles

  // Trunk: tapering, ridged bark.
  while (k < count) {
    const h = Math.pow(rnd(), 1.5) * (TREE_HEIGHT - 0.8);
    const a = rnd() * 6.283;
    const ridge = 0.5 + 0.5 * Math.sin(a * 11 + Math.sin(h * 3) * 0.8);
    const flare = 1 + 0.55 * Math.exp(-h * 4);
    const r = mix(0.23, 0.03, h / TREE_HEIGHT) * flare * (0.92 + ridge * 0.1);
    const v = mix(0.45, 1.05, ridge) * range(0.8, 1.1);
    put([Math.cos(a) * r, h, Math.sin(a) * r], [Math.cos(a), 0.1, Math.sin(a)], BARK.map((c) => c * v), range(0.006, 0.0105), h < TRUNK_CLEAR ? 0.85 : 0.35, 0);
  }

  return { count, needles, hung, position, normal, color, size, shade, snow };
}

// Places small lights along a string that winds down the tree in even garlands, resting on real branches.
export function hangLights(tree, amount) {
  const { position, shade } = tree, lights = [], bands = Array.from({ length: Math.ceil(TREE_HEIGHT / 0.25) + 2 }, () => []);
  for (let k = 0; k < tree.needles; k += 2) if (shade[k] >= 0.7) bands[Math.max(0, Math.floor(position[k * 3 + 1] / 0.25))]?.push(k);
  for (let i = 0; i < amount; i++) {
    const f = Math.pow((i + 0.5) / amount, 0.54), turn = f * LIGHT_TURNS;
    const y = mix(LIGHT_TOP, LIGHT_LOW, f), a = turn * Math.PI * 2 + 0.6, r = reach(y) * 0.94;
    const x = Math.cos(a) * r, z = Math.sin(a) * r, band = Math.floor(y / 0.25);
    let best = -1, near = 0.16;
    for (let b = band - 1; b <= band + 1; b++) for (const k of bands[b] ?? []) {
      const d = (position[k * 3] - x) ** 2 + ((position[k * 3 + 1] - y) * 1.3) ** 2 + (position[k * 3 + 2] - z) ** 2;
      if (d < near) { near = d; best = k; }
    }
    if (best < 0) continue;
    const p = [position[best * 3], position[best * 3 + 1] + 0.015, position[best * 3 + 2]];
    if (lights.some((l) => Math.hypot(l.p[0] - p[0], l.p[1] - p[1], l.p[2] - p[2]) < 0.08)) continue;
    lights.push({ p, i, grain: best, turn });
  }
  return lights;
}
