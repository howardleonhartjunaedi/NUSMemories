// Light that behaves as if it were traced, at a small part of the cost.
//  1. Inside the tree: rays are followed once, at the start, through the tree's real shape. Every grain remembers how much
//     moonlight reaches it from each side, so branches shade each other correctly while the tree turns, without flicker.
//  2. On the snow: the grains themselves are projected along the moonlight every frame, so the shadow has the tree's true
//     outline, grows with it and moves when the hand stirs it.
//  3. On the ice: the lowest branches, gifts and lights are drawn again upside down. See uMirror in the shaders.
import * as THREE from 'three';
import { shared } from './particles.js';
import { TREE_HEIGHT } from './tree.js';

const CELL = 0.2, HALF = 5.6, NX = Math.round((HALF * 2) / CELL), NY = Math.ceil((TREE_HEIGHT + 0.6) / CELL), SIDES = 8, RISE = 0.5;

// For each grain: average light, how it changes east-west and north-south, and how open its surroundings are.
export function traceTree(tree, grains) {
  const at = (x, y, z) => (y * NX + z) * NX + x, thick = new Float32Array(NX * NX * NY), cells = NX * NX * NY;
  for (let i = 0; i < tree.count; i++) {
    const x = Math.floor((tree.position[i * 3] + HALF) / CELL), y = Math.floor(tree.position[i * 3 + 1] / CELL), z = Math.floor((tree.position[i * 3 + 2] + HALF) / CELL);
    if (x >= 0 && y >= 0 && z >= 0 && x < NX && y < NY && z < NX) thick[at(x, y, z)] += tree.size[i] ** 2;
  }
  const perCell = (620000 / tree.count) * 3.14 / (CELL * CELL); // how much of a cell's face its grains cover
  for (let i = 0; i < cells; i++) thick[i] = Math.min(1.2, thick[i] * perCell * (tree.count / 620000) * 1.15);
  const flat = Math.cos(Math.asin(RISE)), out = new Float32Array(cells * 4), rays = Array.from({ length: SIDES }, (_, s) => { const a = (s / SIDES) * Math.PI * 2; return [Math.cos(a), Math.sin(a)]; });
  for (let y = 0; y < NY; y++) for (let z = 0; z < NX; z++) for (let x = 0; x < NX; x++) {
    if (Math.hypot(x - NX / 2, z - NX / 2) * CELL > HALF) continue;
    let mean = 0, east = 0, north = 0, open = 0;
    for (const [c, s] of rays) {
      let depth = 0, close = 0;
      for (let step = 1.4; step < 26; step += 1.15) {
        const X = Math.round(x + c * flat * step), Y = Math.round(y + RISE * step), Z = Math.round(z + s * flat * step);
        if (X < 0 || Z < 0 || X >= NX || Z >= NX || Y >= NY) break;
        depth += thick[at(X, Y, Z)]; if (step < 6) close = depth;
        if (depth > 6) break;
      }
      const light = Math.exp(-depth * 0.85); mean += light; east += light * c; north += light * s; open += Math.exp(-close * 0.6);
    }
    out.set([mean / SIDES, (2 * east) / SIDES, (2 * north) / SIDES, open / SIDES], at(x, y, z) * 4);
  }
  // Read it back smoothly at every grain.
  const sky = new Uint8Array(grains.count * 4);
  for (let i = 0; i < grains.count; i++) {
    const kind = grains.info[i * 4 + 2];
    if (kind !== 0) { sky.set([255, 128, 128, 255], i * 4); continue; }
    const fx = (grains.position[i * 3] + HALF) / CELL - 0.5, fy = grains.position[i * 3 + 1] / CELL - 0.5, fz = (grains.position[i * 3 + 2] + HALF) / CELL - 0.5;
    const x = Math.min(NX - 2, Math.max(0, Math.floor(fx))), y = Math.min(NY - 2, Math.max(0, Math.floor(fy))), z = Math.min(NX - 2, Math.max(0, Math.floor(fz)));
    const tx = Math.min(1, Math.max(0, fx - x)), ty = Math.min(1, Math.max(0, fy - y)), tz = Math.min(1, Math.max(0, fz - z));
    for (let c = 0; c < 4; c++) {
      let v = 0;
      for (let k = 0; k < 8; k++) v += out[at(x + (k & 1), y + ((k >> 1) & 1), z + (k >> 2)) * 4 + c] * (k & 1 ? tx : 1 - tx) * (k & 2 ? ty : 1 - ty) * (k & 4 ? tz : 1 - tz);
      sky[i * 4 + c] = Math.round(255 * Math.min(1, Math.max(0, c === 1 || c === 2 ? v * 0.5 + 0.5 : v)));
    }
  }
  return sky;
}

// The shadow on the snow: a top view of the square, 28 units wide, holding how much moonlight is stopped at each place.
export class SnowShadow {
  constructor(renderer, grains, amount) {
    this.renderer = renderer;
    this.target = new THREE.WebGLRenderTarget(320, 320, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false });
    const ids = []; // a fair sample of the solid things: tree, gifts, reindeer, square
    const solid = []; for (let i = 0; i < grains.count; i++) { const k = grains.info[i * 4 + 2]; if (k === 0 || k > 3) solid.push(i); }
    const stride = Math.max(1, Math.floor(solid.length / amount)); for (let i = 0; i < solid.length; i += stride) ids.push(solid[i]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('aId', new THREE.BufferAttribute(new Float32Array(ids), 1)); g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(ids.map((i) => grains.info[i * 4 + 2])), 1));
    g.setDrawRange(0, ids.length); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ids.length * 3), 3));
    const points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { ...shared, uWeight: { value: 60000 / ids.length } }, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: /* glsl */ `
        precision highp sampler2D; attribute float aId, aKind; uniform sampler2D tPos; uniform mat4 uTurn; uniform vec3 uLight; uniform float uWeight, uInside, uOpen; varying float vStop;
        void main() {
          int wide = textureSize(tPos, 0).x, i = int(aId + 0.5); vec4 p = texelFetch(tPos, ivec2(i % wide, i / wide), 0);
          vec3 w = abs(aKind - 5.0) < 0.5 ? p.xyz : mat3(uTurn) * p.xyz;
          vec2 fall = w.xz - uLight.xz / uLight.y * w.y;                 // where this grain's shadow lands
          float size = 3.2 + 0.75 * max(w.y, 0.0);                        // shadows soften with height
          vStop = p.w * uWeight * 2.1 / (size * size) * (1.0 - uOpen);
          gl_PointSize = size * 1.6; gl_Position = vec4(fall / 14.0, 0.0, 1.0);
          if (p.w < 0.02 || uInside > 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: 'varying float vStop; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vStop * max(0.0, 1.0 - r * r)); }',
    }));
    points.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(points); this.camera = new THREE.Camera();
    shared.tShadow.value = this.target.texture;
  }
  draw() {
    const r = this.renderer; r.setRenderTarget(this.target); r.setClearColor(0x000000, 0); r.clear(); r.render(this.scene, this.camera); r.setRenderTarget(null);
  }
}
