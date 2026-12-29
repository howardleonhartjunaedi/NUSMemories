// The ending: thank-you words, then everyone's names one by one, all written by the same grains. Then who made it, and Restart.
import * as THREE from 'three';
import { shared } from './scene/particles.js';
import { writeLines, breakLines, textWidth } from './scene/title.js';

const SIZE = 0.65; // the group wants small words, like the opening title. 1.12 was the size before
const CLEAN = 0.72; // how much of the clean letters lies over the grains. 1 looked printed, 0 is grains only
const AWAY = 15; // how far in front of the visitor the words stand
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

export class Ending {
  constructor({ scene, camera, content }) {
    this.camera = camera; this.active = false;
    const narrow = innerWidth < innerHeight, names = content.names ?? [], thanks = breakLines(content.thanks, narrow ? 15 : 26);
    const lead = 1.12, start = narrow ? 4.2 : 2.5, top = start - thanks.length * lead - 0.45, deep = top + (narrow ? 5.2 : 3.2), broad = narrow ? 7.4 : 16.5;
    // Try every number of columns and keep the one that allows the largest letters, measured on the longest name.
    const longest = Math.max(1, ...names.map((n) => textWidth(n)));
    let best = { size: 0, columns: 1 };
    for (let columns = 1; columns <= 6; columns++) {
      const rows = Math.ceil(names.length / columns), size = Math.min(names.length <= 8 ? 0.78 : 0.58, deep / (rows * 1.7), broad / columns / (longest + 1));
      if (size > best.size + 0.001 || (size >= best.size - 0.001 && columns <= 4 && names.length % columns === 0)) best = { size, columns };
    }
    const { size, columns } = best, step = Math.min(broad / columns, (longest + 1.9) * size);
    const lines = thanks.map((text, i) => ({ text, size: 1.12, slant: 1, x: 0, y: start - i * lead, order: 0 }));
    names.forEach((text, i) => {
      const row = Math.floor(i / columns), inRow = Math.min(columns, names.length - row * columns);
      lines.push({ text, size, x: ((i % columns) - (inRow - 1) / 2) * step, y: top - row * size * 1.7, order: 1 + i });
    });
    this.names = names.length;
    const { data, side, width, sheets } = writeLines(lines, 512 * 256, 17); this.width = width; this.sheets = sheets; this.shine = 0; scene.add(...sheets);
    const texture = new THREE.DataTexture(data, side, data.length / 4 / side, THREE.RGBAFormat, THREE.FloatType);
    texture.needsUpdate = true; shared.tWords.value = texture;
    this.element = document.getElementById('ending');
    this.element.querySelector('.made').textContent = content.madeBy?.length ? `Made by ${content.madeBy.join(', ').replace(/, ([^,]*)$/, ' and $1')}` : '';
    this.element.querySelector('.read').textContent = `${content.thanks} ${names.join(', ')}`;
  }

  enter() {
    this.active = true; this.time = 0; shared.uTell.value = -1;
    this.stand = this.camera.position.clone(); this.stand.x = 0; this.stand.y = 4.6;
    shared.uWordsAt.value.set(0, 4.6, this.stand.z - AWAY);
  }
  leave() { this.active = false; this.element.classList.remove('on'); this.element.inert = true; }

  update(dt, calm, lean) {
    this.shine = this.active ? 1 : Math.max(0, this.shine - dt / 0.4);
    for (const s of this.sheets) if (!this.active) s.solid(this.shine * (s.last ?? 0) * CLEAN);
    if (!this.active) return;
    this.time += dt;
    const camera = this.camera, wide = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect * AWAY;
    shared.uWordFit.value = Math.min(SIZE, (wide * 0.9) / this.width);
    this.stand.x = lean.x * 1.3; this.stand.y = 4.6 + lean.y * 0.6; // the visitor leans with the hand or mouse, and keeps looking at the words
    camera.position.lerp(this.stand, ease(2, dt)); camera.quaternion.slerp(new THREE.Quaternion().setFromEuler(new THREE.Euler(-lean.y * 0.6 / AWAY, lean.x * 1.3 / AWAY, 0)), ease(2, dt)); camera.updateMatrixWorld();
    // The thank-you has the stage alone for a while, then a name every so often, quicker when there are many.
    const each = Math.min(0.55, 11 / Math.max(1, this.names)), begin = 4.2;
    shared.uTell.value = this.time < begin ? Math.min(0.99, (this.time - 0.9) / 1.6) : 1 + (this.time - begin) / each;
    const tell = shared.uTell.value, fit = shared.uWordFit.value;
    for (const s of this.sheets) { // each line turns solid once its grains have arrived
      if (s.order === 0) shared.uCover.value = s.last ?? 0;
      s.last = Math.min(1, Math.max(0, s.order === 0 ? (this.time - 2.9) / 1 : (tell - s.order - 1.9) / 1.2));
      s.position.set(s.at[0] * fit, 4.6 + s.at[1] * fit, shared.uWordsAt.value.z); s.scale.setScalar(fit); s.solid(s.last * CLEAN);
    }
    const done = begin + each * this.names + 1.6;
    if (this.time > done && !this.element.classList.contains('on')) { this.element.inert = false; this.element.classList.add('on'); }
  }
  get ready() { return this.element.classList.contains('on'); }
}
