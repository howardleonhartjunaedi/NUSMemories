// The type: the words of the opening and the ending, and how grains and solid letters share them.
// The opening is made of grains only. In the ending, grains gather first and clean letters then take their place.
import * as THREE from 'three';
import { random } from './tree.js';
import { shared } from './particles.js';

const PX = 190; // canvas pixels per unit, a little finer than any screen needs

// One typeface for everything: Instrument Serif, upright for small words and italic for large ones (fonts/OFL-instrumentserif.txt).
export const design = { weight: 400, names: 400, text: 400, scale: 1.2, gap: 0.34, broad: 0.44 }; // broad: share of the screen's width the title takes
const THICK = 0.2; // how deep the title's letters are, as a share of their size
const family = 'Instrument Serif';
await Promise.all([['instrument.ttf', {}], ['instrument-i.ttf', { style: 'italic' }]].map(([file, how]) => new FontFace(family, `url(fonts/${file})`, how).load().then((f) => document.fonts.add(f))));

const face = (px, { weight = design.weight, slant = 0 } = {}) => `${slant ? 'italic ' : ''}${weight} ${px}px "${family}"`;
function prepare(g, px, item = {}) {
  g.font = face(px, item); g.fontKerning = 'normal'; g.fillStyle = '#fff';
}

// Clean letters for the ending, on a transparent sheet. uSolid 0 to 1 lets them appear, and the hand crumbles them back into grains.
export function letterSheet(canvas, wide, high) {
  const texture = new THREE.CanvasTexture(canvas); texture.anisotropy = 8;
  const m = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, uniforms: { ...shared, map: { value: texture }, uSolid: { value: 0 }, uGrid: { value: new THREE.Vector2(wide, high).multiplyScalar(76) } },
    vertexShader: 'varying vec2 vUv; varying vec3 vW; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vW; uniform sampler2D map; uniform float uSolid, uHand, uTime; uniform vec2 uGrid; uniform vec3 uEye, uRay;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        float ink = texture2D(map, vUv).a; if (ink < 0.004) discard;
        vec3 r = vW - uEye; r -= uRay * dot(r, uRay);
        // Packed snow: two sizes of grain, so the letters keep the texture of what they are made of.
        float seed = hash(floor(vUv * uGrid)), fine = hash(floor(vUv * uGrid * 1.9) + 7.0);
        float left = uSolid * 1.25 - 1.5 * exp(-dot(r, r) / 0.75) * uHand, a = smoothstep(seed * 0.9, seed * 0.9 + 0.25, left);
        float glint = seed > 0.97 ? pow(0.5 + 0.5 * sin(uTime * (0.5 + seed) + seed * 900.0), 16.0) : 0.0;
        vec3 snow = mix(vec3(0.66, 0.76, 0.84), vec3(0.97, 0.985, 1.0), 0.45 * seed + 0.55 * sqrt(fine)) + 0.25 * glint;
        gl_FragColor = vec4(snow, ink * a);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide, high), m);
  mesh.renderOrder = 7; mesh.frustumCulled = false; mesh.visible = false;
  mesh.solid = (v) => { m.uniforms.uSolid.value = v; mesh.visible = v > 0.004; };
  return mesh;
}

// The opening. Two large italic lines step across the screen, and the small upright words fill the space they leave.
export function writeTitle({ title, group, year }, count, seed) {
  const rnd = random(seed), words = title.trim().split(/\s+/), tall = innerWidth < innerHeight;
  const first = words.length > 2 ? words[0] : '', last = words.length > 1 ? words[words.length - 1] : '', middle = words.slice(first ? 1 : 0, last ? -1 : undefined).join(' ');
  const W = tall ? 6.4 : 12, pad = 0.45, bottomPad = 0.5;
  const rows = tall ? [[{ t: first, size: 0.72, z: -1.5 }, { t: year, size: 0.72, right: 1, z: -1.5 }], ...middle.split(' ').map((t) => [{ t, fit: 0.86, slant: 1, z: 0 }]), [{ t: last, fit: 1, slant: 1, z: 1 }], [{ t: group, size: 0.72, z: 2 }]]
    : [[{ t: first, size: 0.86, z: -2.4 }, { t: middle, fit: 0.8, slant: 1, right: 1, z: 0 }], [{ t: last, fit: 0.7, slant: 1, z: 1.5 }, { t: year, size: 0.86, right: 1, over: group, z: 2.6 }]];

  const canvas = document.createElement('canvas'), g = canvas.getContext('2d', { willReadFrequently: true });
  let y = pad; const placed = [];
  rows.forEach((row, n) => { // measured on the ink itself, so left and right edges line up exactly
    let up = 0, down = 0;
    const items = row.filter((i) => i.t).map((item) => {
      const t = item.t; prepare(g, 200, item); let m = g.measureText(t);
      const px = item.fit ? (item.fit * W * PX * 200) / (m.actualBoundingBoxLeft + m.actualBoundingBoxRight) : item.size * PX;
      prepare(g, px, item); m = g.measureText(t); up = Math.max(up, m.actualBoundingBoxAscent);
      if (item.fit) down = Math.max(down, m.actualBoundingBoxDescent * 0.42); // lines may tuck in beside a tail
      return { item, t, px, m };
    });
    y += (n ? design.gap * (tall ? 0.8 : 1) : 0) + up / PX; const base = y; y += down / PX;
    for (const i of items) {
      let x = i.item.right ? (pad + W) * PX - i.m.actualBoundingBoxRight : pad * PX + i.m.actualBoundingBoxLeft;
      if (i.item.over) { // two small lines share one left edge, and the wider one reaches the right edge
        prepare(g, i.px, i.item); const m = g.measureText(i.item.over), wide = Math.max(i.m.actualBoundingBoxRight, m.actualBoundingBoxRight);
        x = (pad + W) * PX - wide; placed.push({ ...i, t: i.item.over, x, y: base * PX - i.px * 0.97 });
      }
      placed.push({ ...i, x, y: base * PX });
    }
  });
  const high = y + bottomPad; canvas.width = (W + pad * 2) * PX; canvas.height = Math.ceil(high * PX);
  // The words are nothing but separate grains of light: an even, slightly shaken field inside each letter and a finer row
  // along its edge, so they stay easy to read. Dimmer rows further back give the letters depth when the view leans.
  const w = canvas.width, h = canvas.height, spots = []; // x, y, distance, brightness
  const FIELD = 0.043 * PX, ROW = 0.03 * PX;
  [...new Set(placed.map((i) => i.item.z))].forEach((z) => {
    const mine = placed.filter((i) => i.item.z === z), thick = THICK * Math.max(...mine.map((i) => i.px / PX));
    g.clearRect(0, 0, w, h); for (const i of mine) { prepare(g, i.px, i.item); g.fillText(i.t, i.x, i.y); }
    const { data } = g.getImageData(0, 0, w, h), on = (x, yy) => x >= 0 && yy >= 0 && x < w && yy < h && data[((yy | 0) * w + (x | 0)) * 4 + 3] > 127;
    for (let yy = 0; yy < h; yy += FIELD) for (let x = 0; x < w; x += FIELD) {
      const a = x + (rnd() - 0.5) * FIELD * 0.85, b = yy + (rnd() - 0.5) * FIELD * 0.85, inset = 4;
      if (on(a, b) && on(a - inset, b) && on(a + inset, b) && on(a, b - inset) && on(a, b + inset)) spots.push(a, b, z, 1);
    }
    // Along the edge, pick points that keep their distance from each other.
    const taken = new Map(), key = (x, yy) => ((yy / ROW) | 0) * 4096 + ((x / ROW) | 0);
    for (let yy = 1; yy < h - 1; yy++) for (let x = 1; x < w - 1; x++) {
      if (!on(x, yy) || (on(x - 1, yy) && on(x + 1, yy) && on(x, yy - 1) && on(x, yy + 1))) continue;
      let free = true; const k = key(x, yy);
      for (const d of [0, 1, -1, 4096, -4096, 4097, 4095, -4095, -4097]) for (const [a, b] of taken.get(k + d) ?? []) if ((a - x) ** 2 + (b - yy) ** 2 < ROW * ROW) free = false;
      if (!free) continue;
      if (!taken.has(k)) taken.set(k, []); taken.get(k).push([x, yy]);
      const a = x + (rnd() - 0.5) * 2, b = yy + (rnd() - 0.5) * 2;
      spots.push(a, b, z, 1); if (rnd() < 0.3) spots.push(a, b, z - thick * 0.5, 0.68); if (rnd() < 0.3) spots.push(a, b, z - thick, 0.5);
    }
  });
  // role: 1 holds a letter, 2 blows away from it and starts again, 3 waits unseen until the words scatter.
  const held = Math.min(spots.length / 4, Math.floor(count * 0.8)), blown = Math.min(Math.round(held * 0.13), count - held), points = new Float32Array(count * 3), role = new Uint8Array(count), bright = new Float32Array(count), order = Uint32Array.from({ length: spots.length / 4 }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) { const n = Math.floor(rnd() * (i + 1)), o = order[i]; order[i] = order[n]; order[n] = o; }
  for (let i = 0; i < count; i++) {
    const s = order[i < held ? i : Math.floor(rnd() * order.length)] * 4;
    points.set([(spots[s] - w / 2) / PX, (h / 2 - spots[s + 1]) / PX, spots[s + 2]], i * 3);
    role[i] = i < held ? 1 : i < held + blown ? 2 : 3; bright[i] = role[i] === 1 ? spots[s + 3] : 0.9;
  }
  return { points, role, bright, visible: held + blown, count, width: W, height: high, tall, broad: tall ? 0.84 : design.broad, left: -W / 2, bottom: -h / PX / 2 + bottomPad };
}

// Splits a sentence at full stops first, then wherever a line gets too long.
export function breakLines(text, most) {
  const lines = [];
  for (const sentence of text.match(/[^.!?]+[.!?]*/g) ?? [text]) {
    let line = '';
    for (const word of sentence.trim().split(/\s+/)) {
      if (line && (line + ' ' + word).length > most) { lines.push(line); line = word; } else line = line ? `${line} ${word}` : word;
    }
    if (line) lines.push(line);
  }
  return lines;
}

// Many separate lines of text: points for the grains, and a clean sheet for each line. Every line keeps its own order.
export function writeLines(lines, count, seed) {
  const rnd = random(seed), side = 512, data = new Float32Array(count * 4), inks = []; let total = 0, width = 1;
  for (const line of lines) {
    const px = Math.max(110, 62 / line.size), size = line.size * px, canvas = document.createElement('canvas'), g = canvas.getContext('2d', { willReadFrequently: true }), t = line.text, item = { weight: line.weight, slant: line.slant };
    prepare(g, size, item); const w = g.measureText(t).width; canvas.width = Math.ceil(w + size * 0.3); canvas.height = Math.ceil(size * 1.5);
    prepare(g, size, item); g.fillText(t, size * 0.15, size * 1.08);
    const pixels = g.getImageData(0, 0, canvas.width, canvas.height).data, ink = [];
    for (let i = 0; i < canvas.width * canvas.height; i++) if (pixels[i * 4 + 3] > 150) ink.push(i);
    const area = (ink.length / (px * px)) / Math.pow(line.size, 0.55); // small letters need relatively more grains
    total += area; width = Math.max(width, Math.abs(line.x) * 2 + w / px);
    const sheet = letterSheet(canvas, canvas.width / px, canvas.height / px); sheet.at = [line.x, line.y + line.size - canvas.height / px / 2]; sheet.order = line.order;
    inks.push({ line, ink, px, w: canvas.width, area, sheet });
  }
  let k = 0;
  inks.forEach(({ line, ink, px, w, area }, n) => {
    const end = n === inks.length - 1 ? count : k + Math.floor((count * area) / total);
    for (; k < end; k++) {
      const at = ink[Math.floor(rnd() * ink.length)] ?? 0;
      data.set([line.x + ((at % w) + rnd() - w / 2) / px, line.y - (Math.floor(at / w) + rnd()) / px + line.size, (rnd() - 0.5) * 0.02, line.order], k * 4);
    }
  });
  for (let i = count - 1; i > 0; i--) { // shuffle, so fewer grains thin every line evenly
    const j = Math.floor(rnd() * (i + 1));
    for (let c = 0; c < 4; c++) { const t = data[i * 4 + c]; data[i * 4 + c] = data[j * 4 + c]; data[j * 4 + c] = t; }
  }
  return { data, side, width, sheets: inks.map((i) => i.sheet) };
}

// How wide a text is, for letters one unit high.
export function textWidth(text, item) {
  const g = document.createElement('canvas').getContext('2d'); prepare(g, 100, item);
  return g.measureText(text).width / 100;
}

// Sets the design's font on a small drawing, such as a placeholder card.
export function typeFont(g, px) { prepare(g, px * design.scale); g.fillStyle = '#f4f9fc'; }
