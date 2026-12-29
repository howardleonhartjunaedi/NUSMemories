// The order of events, from the opening to falling snow. Each step has a progress from 0 to 1, moved by the visitor.
// This file only sets the shared story values. motion.js and particles.js turn them into movement and light.
import { shared } from './particles.js';
import { LIGHT_TURNS } from './tree.js';

// move: what the visitor does. Without one, the step plays by itself. seconds: how long it takes when it runs alone.
// view: how far away the camera stands, its height, and the height it looks at. rest: a breath before the next step.
// wait: seconds after which a step begins by itself, so a hard movement never holds up the show.
const FULL = [20.4, 1.9, 5.5]; // from the edge of the square, looking up at the whole tree
export const STEPS = [
  { name: 'opening', move: 'tap', seconds: 2.6, rest: 0, view: [20, 4.5, 4.5], hint: { mouse: 'Click to scatter the words', hand: 'Raise your hand' } },
  { name: 'ground', move: 'tap', seconds: 4.6, rest: 0.1, view: [19, 5.4, 3.3], hint: { mouse: 'Click to let the spark fall', hand: 'Close your hand, then open it' } },
  { name: 'tree', move: 'circle', seconds: 10, rest: 0.5, view: [16.4, 4.4, 2.4], to: FULL, hint: { mouse: 'Move the mouse in circles to grow the tree', hand: 'Hold one palm open and circle your other finger to grow the tree' } },
  { name: 'star', move: 'hold', seconds: 0.5, rest: 1.9, view: [17.4, 2.6, 7.1], hint: { mouse: 'Press and hold to light the star', hand: 'Pinch to light the star' } },
  { name: 'lights', move: 'down', seconds: 8, rest: 0.9, view: FULL, hint: { mouse: 'Move the mouse down to string the lights', hand: 'Point and move your finger to string the lights' } },
  { name: 'gifts', move: 'tap', seconds: 2.4, rest: 0.9, view: [16.6, 2.6, 3.3], hint: { mouse: 'Click to bring the gifts', hand: 'Close both hands, then burst them open' } },
  { name: 'reindeer', move: 'tap', wait: 9, seconds: 5, rest: 0.1, view: [14.2, 1.8, 2.5], hint: { mouse: 'Click to call the reindeer', hand: 'Make a heart with both hands' } },
  { name: 'snow', move: 'shake', seconds: 3, rest: 7, view: FULL, hint: { mouse: 'Shake the mouse from side to side for snow', hand: 'Open your hand and wave for snow' } },
  { name: 'finished', move: null, seconds: 0, rest: Infinity, view: FULL, hint: { mouse: 'Drag to turn the tree. Scroll into it to find the memories.', hand: 'Tilt your open hand to turn the tree. Spread your fingers to go inside.' } },
];
const at = (name) => STEPS.findIndex((s) => s.name === name);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const soft = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

export class Story {
  constructor({ input, onHint }) {
    this.input = input; this.onHint = onHint;
    this.begun = false; this.now = 0; this.calm = false;
    this.enter(0);
  }

  get step() { return STEPS[this.now]; }

  enter(index) {
    this.now = index;
    this.goal = 0; this.done = 0;           // where the visitor has brought it, and where the picture has got to
    this.running = !this.step.move && this.step.seconds > 0;
    this.hurry = 1; this.rest = 0; this.quiet = 0; this.touched = false; this.age = 0;
    if (this.hinted) this.onHint('');
    this.hinted = '';
    this.input.expect = this.step.move ? { name: this.step.name, move: this.step.move, seconds: this.step.seconds } : null; // only this movement counts now
  }

  begin() { this.begun = true; this.age = 0; }

  progress(amount) {
    if (!this.begun || !this.step.move || this.step.move === 'tap' || amount <= 0) return;
    this.running = false; // the visitor has taken over
    this.goal = Math.min(1, this.goal + amount);
    this.touched = true; this.quiet = 0;
  }

  next() {
    if (!this.begun) return;
    if (this.done >= 1) { this.rest = Math.max(this.rest, this.step.rest - 0.15); return; }
    if (this.running) this.hurry = 2.2; // asked twice: move faster, still without a jump
    this.running = this.step.seconds > 0; this.touched = true;
  }

  // Everything lets go and the words gather again. The Start button is not needed twice.
  restart() {
    if (!this.begun || (this.now === 0 && !this.touched)) return;
    this.enter(0);
    this.fading = 1;
  }

  update(dt) {
    const s = shared, step = this.step;
    this.age += dt; this.quiet += dt;
    if (this.begun && step.wait && !this.touched && this.age > step.wait) this.next();

    // Progress: the goal jumps with the hand, the picture glides after it and stops when the hand stops.
    if (this.begun && this.done < 1) {
      if (this.running) this.goal = Math.min(1, this.goal + (dt / step.seconds) * this.hurry);
      const byHand = step.move && step.move !== 'tap';
      this.done = byHand ? Math.min(this.goal, this.done + (this.goal - this.done) * ease(5, dt) + (this.goal >= 1 ? dt * 0.12 : 0)) : this.goal;
    } else if (this.begun && step.rest !== Infinity) {
      this.rest += dt;
      if (this.rest >= step.rest) this.enter(this.now + 1);
    }

    const part = (name) => { const i = at(name); return this.now > i ? 1 : this.now < i ? 0 : this.done; };
    const is = (name) => (this.step.name === name ? 1 : 0);
    const glide = (u, to, rate) => { u.value += (to - u.value) * ease(rate, dt); };

    // Lights, star and floor fade out first on a restart, then their steps return to the beginning.
    if (this.fading > 0) this.fading = Math.max(0, this.fading - dt / 1.1);
    const leaving = this.fading > 0;

    // Opening
    const open = part('opening');
    s.uOpen.value = 1 - open;
    glide(s.uWords, open < 0.02 ? 1 : 0, open < 0.02 ? 3 : 0.5);

    // Ground: the spark waits, falls, lands, and the snow runs outwards
    const ground = part('ground'), FALL = 0.24, fall = clamp(ground / FALL), run = clamp((ground - FALL) / (1 - FALL));
    s.uSpark.value.y = 6.6 + 0.1 * Math.sin(this.age * 1.3) * (1 - fall) - 6.45 * fall * fall;
    const spark = (this.now === at('ground') && run === 0) ? 1 : 0;
    s.uSpark.value.w += (spark - s.uSpark.value.w) * ease(spark ? 2.2 : 9, dt);
    if (!spark && s.uSpark.value.w < 0.01) s.uSpark.value.w = 0;
    if (!leaving) s.uFront.value = run > 0 ? 18 * (1 - Math.pow(1 - run, 1.9)) : 0;
    else if (this.fading < 0.1) s.uFront.value = 0;
    s.uRipple.value = (1 - soft(run * 1.02)) * (this.calm ? 0.4 : 1);
    glide(s.uFloor, leaving ? 0 : 1, 3.5);

    // Tree
    const grow = part('tree');
    s.uGrow.value = grow;
    glide(s.uRing, this.now === at('tree') ? 1 : 0, this.now === at('tree') ? 1.6 : 2.4);
    glide(s.uShade, soft(grow * 1.15 - 0.1), 3);

    // Star
    const star = part('star');
    s.uStar.value = star;
    glide(s.uOrbit, is('star') && star < 0.5 ? 1 : 0, 2);
    const lit = star >= 1 ? 1 : star * 0.35, bloom = star >= 1 && !this.calm ? 0.75 * Math.exp(-(this.sinceStar ?? 0) * 2.4) : 0;
    this.sinceStar = star >= 1 ? (this.sinceStar ?? 0) + dt : 0;
    glide(s.uStarGlow, lit + bloom, leaving ? 3 : 7);
    s.uShine.value = star >= 1 ? clamp(this.sinceStar / 2.1) : 1;
    if (this.calm) s.uShine.value = 1;

    // Lights
    const lights = part('lights');
    if (!leaving) s.uString.value = lights * (LIGHT_TURNS + 1.2);
    else if (this.fading < 0.1) s.uString.value = 0;
    glide(s.uLamp, leaving ? 0 : 1, 4);
    glide(s.uIce, leaving ? 0 : soft(lights * 1.2), 1.5);
    glide(s.uRun, is('lights') && lights > 0 && lights < 1 ? 1 : 0, 2.5);

    s.uGifts.value = part('gifts');
    s.uDeer.value = this.now === at('reindeer') ? this.done : 0;

    // Snow: a few flakes at first, a heavy fall when shaken, then the steady snowfall of the finished tree
    const snow = part('snow');
    if (snow > 0) this.settle = Math.min(1, (this.settle ?? 0) + dt / 7.5); else this.settle = 0;
    s.uSettle.value = this.settle;
    const storm = is('snow') && snow > 0 ? soft(0.25 + snow) * (1 - soft((this.rest - 3.5) / 4)) : 0;
    const strength = this.calm ? 0.45 : 1;
    glide(s.uFlakes, Math.max(this.now > at('snow') || snow > 0 ? 0.18 : 0.07, storm * strength), storm ? 1.6 : 0.5);
    glide(s.uFallSpeed, 1 + 1.5 * storm * strength, 1.2);

    if (!this.elsewhere) this.showHint();
  }

  // One short line at a time. It leaves when the movement starts, and comes back if the visitor seems stuck.
  showHint() {
    const { hint, name } = this.step;
    const ready = this.begun && hint && this.age > (name === 'opening' ? 0.6 : 0.9);
    let show = ready && this.done < 1 && !this.running && (!this.touched || this.quiet > 4);
    if (name === 'finished') show = this.age > 1.5 && this.age % 45 < 14;
    if (this.closeUp) show = false; // keep the tree clear while looking closely
    const text = show ? hint[this.input.device] ?? hint.mouse : '';
    if (text !== this.hinted) { this.hinted = text; this.onHint(text); }
  }
}
