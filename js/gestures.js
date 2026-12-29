// Turns 21 hand points into gestures. No camera, model or drawing code here, so it can be tested alone.
//
//   const gestures = createHands({ aspect: 4 / 3 });                    up to two hands, what the site uses
//   const { hand, events } = gestures.update({ time, hands });          hands: [{ points, score }], in any order
//
//   const gestures = createGestures({ aspect: 4 / 3 });                 one hand
//   const { hand, events } = gestures.update({ time, points, score });
//
// time   milliseconds, always increasing (the moment the camera frame was taken)
// points 21 [x, y, score] values from 0 to 1, from the top left, ALREADY mirrored. null when no hand was found
// hand   the `onHand` value and events the `onGesture` values of the hand contract
//
// What the numbers mean:
//   circle  turns since the last event, always positive, in either direction
//   zoom    change in scale since the last event: 0.1 is 10% larger, -0.1 is 10% smaller. Use scale *= 1 + value
//   swipe   -1 for left, 1 for right, as the visitor sees it
//   burst   1 for one hand, 2 when both hands burst together
//   tilt    radians, clockwise is positive. 0 unless the palm is open, and 0 again each time it opens
//
// Distances are measured in hand sizes, so they hold near and far from the camera. A hand size S is the distance from the
// wrist to the middle knuckle, or the palm's width if that is larger. Without the width, a fist pushed towards the camera
// looks tiny and every other distance looks huge.
//
// The still-pose limits were set on 6,743 real hands from the dataset (training/check_rules.py). The movement limits are
// still guesses, tuned on made-up hands only.

export const SETTINGS = {
  lostAfter: 300,          // ms without a hand before it counts as gone
  smoothing: { minCutoff: 2.5, beta: 3, speedCutoff: 2 }, // One Euro filter, speed in hand sizes per second. Higher follows quicker, but shakes more
  steadier: { minCutoff: 1.8, beta: 0.9, speedCutoff: 2 }, // for counting circles, where a short delay does not matter

  palmWidth: 1.3,          // hand size is at least this many palm widths
  // Fingers: `reach` is distance(wrist, tip) / distance(wrist, middle joint). `length` is knuckle to tip, in hand sizes
  extendOn: 1.2, extendOff: 1.08, longOn: 0.6, longOff: 0.5,
  foldOn: 0.95, foldOff: 1.08, shortOn: 0.5, shortOff: 0.6,
  fistIndexOn: 0.44, fistIndexOff: 0.5, // in a fist the index is shorter than this. In a pinch it stays longer
  rowReach: 1.05, rowLength: 0.8, rowShortest: 0.3, rowIndex: 0.06, // a fist seen from the back: an even row of bent fingers
  spreadOn: 0.5, spreadOff: 0.4, // index tip to little finger tip, for an open palm
  poseHold: 70,            // ms a pose must last before it counts
  burstWithin: 600,        // ms from the fist starting to loosen to the open palm
  fistLoose: 0.15,         // how far the fingertips may move out, in hand sizes, while it is still a tight fist

  // Pinch and zoom: distance(thumb tip, index tip)
  pinchOn: 0.35, pinchOff: 0.5,
  // Some closed pinches read as 0.36 to 0.40. Those count too, if the same hand was wide open just before and closed to half of that
  pinchNear: 0.4, pinchNearOff: 0.53, pinchWasOpen: 0.75, pinchShare: 0.5, pinchLookBack: 500,
  pinchMin: 40,            // ms, shorter closings are camera noise
  holdFor: 400,            // ms. Closed for less is a quick pinch, closed for longer starts a zoom
  apart: 0.65,             // fingers at least this far apart can start a zoom out
  steady: 0.14,            // how much the distance may drift while the fingers count as held
  zoomStart: 0.2, zoomAfter: 150, // closing by this much, for at least this many ms, begins a zoom out
  zoomSmooth: 70,          // ms of smoothing on the distance that a zoom follows
  slowClose: 2.4,          // hand sizes per second. Closing faster than this is a pinch
  zoomGain: 1.1,           // scale change is exp(gain * distance change)
  zoomRest: 450,           // ms without movement that ends a zoom
  otherFingers: 0.22,      // if the other fingers move this much too, the whole hand is closing

  tiltSettle: 200,         // ms of open palm used to find the starting angle

  // Pointer freeze while pinching
  freezeSpeed: 2.4, freezeBelow: 0.75, freezeLookBack: 260, freezeAfter: 120, freezeEase: 160,

  // Circle
  circleStep: 0.12,        // the tip must move this far before its direction is read again
  circleStart: 0.4,        // turns in one direction before it counts as circling
  circleSharp: 1.9,        // radians. A sharper corner than this is a change of direction, not a circle
  circlePause: 450,        // ms without movement that ends a circle

  // Shake
  shakeSize: 0.35, shakeTurns: 2, shakeWithin: 1500, shakeRest: 900,
  // A loose, drooping hand counts too: fingertips this near the wrist, and an index finger that does not stick out, for this many ms
  looseReach: 1.45, looseIndex: 0.15, looseHold: 130,

  // Swipe
  swipeSize: 0.9, swipeWithin: 280, swipeStraight: 1.12, swipeFlat: 0.45,
  swipeRest: 350, swipeReturn: 800, // the hand coming back must not swipe the other way

  // Two hands
  jump: 2.2, jumpMore: 6,  // hand sizes a hand may move between readings, and how much more for each second it was missing
  turnedOver: 0.8,         // extra distance when a hand seems to show its other side, so crossing hands are not swapped
  sameHand: 0.45,          // two answers nearer than this, point by point, are the same hand
  secondSize: 0.45,        // a second hand smaller than this share of the first belongs to somebody further away
  secondAfter: 90,         // ms a second hand must be seen before it counts
  switchAfter: 150,        // ms of one open palm and one pointing hand before the pointing hand takes over
  burstTogether: 400,      // ms between two hands opening that still counts as one double burst
  heartTouch: 0.75, heartTouchOff: 0.95, // the two index tips, and the two thumb tips, at most this far apart
  heartHole: 0.35, heartWide: 0.75, heartBunch: 0.8, // the opening from fingertips to thumbs, the width between the hands, and
                           // how far from the middle the ring finger tips may be. Two open palms side by side have them far out
  sure: 0.2,               // the score a hand needs to be followed. Less certain ones only count as half of a heart
  heartHold: 300, heartGap: 170, heartRest: 700,
};

const TIPS = [8, 12, 16, 20], MIDDLES = [6, 10, 14, 18], KNUCKLES = [5, 9, 13, 17];
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** One Euro filter for one 2D point: steady when slow, quick to follow when fast. */
export function pointFilter({ minCutoff, beta, speedCutoff }) {
  let x = 0, y = 0, vx = 0, vy = 0, last = null;
  const alpha = (cutoff, dt) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
  return (nx, ny, time, size) => {
    if (last === null) { x = nx; y = ny; last = time; return [x, y]; }
    const dt = Math.max(0.001, (time - last) / 1000); last = time;
    const av = alpha(speedCutoff, dt);
    vx += ((nx - x) / dt - vx) * av; vy += ((ny - y) / dt - vy) * av;
    const a = alpha(minCutoff + beta * Math.hypot(vx, vy) / size, dt);
    x += (nx - x) * a; y += (ny - y) * a;
    return [x, y];
  };
}

/**
 * Not used by the site any more (createHands follows hands now), kept for tests written for one hand.
 * Follows one hand: the one nearest to `previous`, or the largest when there is none.
 * Hands are { box: [x, y, width, height], score, points }. Returns null when the followed hand is not among them.
 */
export function chooseHand(hands, previous) {
  const area = (h) => h.box[2] * h.box[3];
  const middle = (h) => [h.box[0] + h.box[2] / 2, h.box[1] + h.box[3] / 2];
  if (!hands.length) return null;
  if (!previous) return hands.reduce((a, b) => (area(b) > area(a) ? b : a));
  const [px, py] = middle(previous), reach = Math.max(previous.box[2], previous.box[3]);
  let best = null, bestDistance = Infinity;
  for (const h of hands) {
    const [x, y] = middle(h), d = Math.hypot(x - px, y - py);
    if (d < bestDistance) { best = h; bestDistance = d; }
  }
  return bestDistance <= reach * 1.2 ? best : null;
}

export function createGestures({ aspect = 4 / 3, settings = {} } = {}) {
  const C = { ...SETTINGS, ...settings };
  let state;

  function reset() {
    state = {
      seen: null, hand: null, filters: null, steadyTip: null,
      extended: [false, false, false, false], folded: [false, false, false, false], spread: false,
      pose: null, poseNext: null, poseSince: 0, fistAt: -Infinity, tight: Infinity,
      tiltStart: null,
      pinch: { closed: false, ready: false, blocked: false, held: false, fromZoom: false, since: 0, last: null, rest: null, zoom: null, recent: [], off: 0 },
      pointer: { history: [], frozen: null, releaseAt: null, from: null },
      circle: null, shake: null, looseSince: null, smooth: null, smoothSize: 0, swipe: { history: [], at: -Infinity, direction: 0 },
    };
  }
  reset();

  /** Points in square units, so distances are right on a wide camera picture. */
  const square = (p) => [p[0] * aspect, p[1]];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const handSize = (q) => Math.max(dist(q[0], q[9]), C.palmWidth * dist(q[5], q[17]));

  // ---- open palm, fist, point ---------------------------------------------------------------------------------------

  function readPose(q, size, others, time, emit) {
    const s = state;
    const reach = TIPS.map((tip, i) => dist(q[0], q[tip]) / Math.max(1e-6, dist(q[0], q[MIDDLES[i]])));
    const length = TIPS.map((tip, i) => dist(q[KNUCKLES[i]], q[tip]) / size);
    for (let i = 0; i < 4; i++) {
      s.extended[i] = s.extended[i] ? reach[i] > C.extendOff && length[i] > C.longOff : reach[i] > C.extendOn && length[i] > C.longOn;
      s.folded[i] = s.folded[i] ? reach[i] < C.foldOff || length[i] < C.shortOff : reach[i] < C.foldOn || length[i] < C.shortOn;
    }
    const row = reach.every((v) => v < C.rowReach) && length.every((v) => v < C.rowLength && v > C.rowShortest)
      && length[0] - length[1] < C.rowIndex;
    s.spread = dist(q[8], q[20]) / size > (s.spread ? C.spreadOff : C.spreadOn);
    const [index, ...rest] = s.extended, othersFolded = s.folded.slice(1);
    const indexShort = length[0] < (s.pose === 'fist' ? C.fistIndexOff : C.fistIndexOn);
    let pose = null;
    if (index && rest.every(Boolean) && s.spread) pose = 'palm';
    else if (row || (indexShort && othersFolded.every(Boolean))) pose = 'fist';
    else if (index && othersFolded.every(Boolean)) pose = 'point';

    if (pose !== s.poseNext) { s.poseNext = pose; s.poseSince = time; }
    if (pose !== s.pose && (time - s.poseSince >= C.poseHold)) {
      s.pose = pose;
      if (pose === 'palm' && s.poseSince - s.fistAt <= C.burstWithin) { emit('burst', 1); s.fistAt = -Infinity; }
      if (pose) emit(pose);
    }
    // The burst is timed from when a fist starts to loosen, so a slowly opening hand is not a burst
    if (pose !== 'fist') s.tight = Infinity;
    else {
      s.tight = Math.min(s.tight, others);
      if (s.pose === 'fist' && others < s.tight + C.fistLoose) s.fistAt = time;
    }
    return pose; // this frame's shape, before the hold time
  }

  function readTilt(q, time) {
    if (state.pose !== 'palm') { state.tiltStart = null; return 0; }
    const angle = Math.atan2(q[9][0] - q[0][0], q[0][1] - q[9][1]);
    // The start is the average of the first moments, so one shaky reading does not shift everything after it
    const start = state.tiltStart ??= { angle, readings: 0, time };
    if (time - start.time < C.tiltSettle) { start.readings++; start.angle += wrap(angle - start.angle) / start.readings; return 0; }
    return wrap(angle - start.angle);
  }

  // ---- quick pinch and zoom -----------------------------------------------------------------------------------------
  // Quick pinch: closed for under 0.4 s. Zoom in: closed for longer, then spread. Zoom out: held apart, then closed
  // slowly. A zoom follows the fingers both ways until they rest. Uses unsmoothed distances, because smoothing hides the
  // short closing of a quick pinch.

  function readPinch(d, reach, shape, time, emit) {
    const p = state.pinch, last = p.last;
    if (!last) {
      p.last = { time, d, calm: d, others: reach }; p.closed = d < C.pinchOn; p.off = C.pinchOff; p.ready = !p.closed; p.since = time;
      return;
    }
    const passed = Math.max(1, time - last.time);
    const follow = 1 - Math.exp(-passed / C.zoomSmooth); // steadier values, for zooming only
    const calm = last.calm + (d - last.calm) * follow, others = last.others + (reach - last.others) * follow;
    p.last = { time, d, calm, others };

    // The exact moment a limit was crossed, between two camera frames
    const crossed = (limit) => last.time + passed * Math.min(1, Math.max(0, (limit - last.d) / (d - last.d || 1e-6)));

    if (shape === 'fist') { p.zoom = null; p.blocked = true; }
    while (p.recent.length && time - p.recent[0].time > C.pinchLookBack) p.recent.shift();
    const open = Math.max(0, ...p.recent.map((r) => r.d)), near = d < C.pinchNear && shape !== 'fist' && open > C.pinchWasOpen && d < open * C.pinchShare;
    p.recent.push({ time, d });
    if (!p.closed && (d < C.pinchOn || near)) { p.closed = true; p.off = d < C.pinchOn ? C.pinchOff : C.pinchNearOff; p.since = crossed(d < C.pinchOn ? C.pinchOn : C.pinchNear); }
    if (p.closed && d < C.pinchOn) p.off = C.pinchOff;

    if (p.zoom) {
      const z = p.zoom;
      if (Math.abs(others - z.others) > C.otherFingers) { p.zoom = null; p.blocked = true; }
      else {
        if (Math.abs(calm - z.d) > 0.01) { emit('zoom', Math.exp(C.zoomGain * (calm - z.d)) - 1); z.d = calm; }
        if (Math.abs(calm - z.rest) > C.steady / 2) { z.rest = calm; z.restAt = time; }
        if (time - z.restAt > C.zoomRest) p.zoom = null;
      }
    } else if (p.closed) {
      // Held long enough: the next clear opening starts a zoom in
      if (p.ready && !p.blocked && d < p.off && time - p.since >= C.holdFor) p.held = true;
      if (p.held && !p.blocked && d >= p.off) startZoom(last.calm, calm, others, time, emit);
    } else if (!p.blocked) readApart(p, d, calm, others, time, emit);
    if (p.closed || p.zoom || p.blocked) p.rest = null;

    if (p.closed && d > p.off) {
      const length = crossed(p.off) - p.since;
      if (p.ready && !p.blocked && !p.zoom && !p.held && !p.fromZoom && length >= C.pinchMin && length < C.holdFor) emit('pinch');
      p.closed = false; p.ready = true; p.held = false; p.fromZoom = false; p.blocked = false;
    } else if (!p.closed && d > C.pinchOff && shape !== 'fist') {
      p.ready = true;
      if (!p.zoom) p.blocked = false;
    }
    if (p.zoom && p.closed) p.fromZoom = true; // opening again after a zoom out is not a pinch
  }

  /** Watches for fingers that rest apart and then close slowly, which is a zoom out. A fast closing is left for the pinch. */
  function readApart(p, d, calm, others, time, emit) {
    const rest = p.rest;
    const begin = () => (calm > C.apart ? { d: calm, last: calm, others, from: time, until: time } : null);
    if (!rest) { p.rest = begin(); return; }
    if (Math.abs(calm - rest.d) <= C.steady) {
      rest.until = time; rest.last = calm; rest.d += (calm - rest.d) * 0.1; rest.others += (others - rest.others) * 0.1;
      return;
    }
    const held = rest.until - rest.from >= C.holdFor;
    if (calm > rest.d || !held || Math.abs(others - rest.others) > C.otherFingers / 2) { p.rest = begin(); return; }
    const took = time - rest.until, drop = rest.d - Math.max(d, calm);
    if (took >= C.zoomAfter && drop > C.zoomStart) {
      if ((rest.last - d) / (took / 1000) < C.slowClose) startZoom(rest.d, calm, others, time, emit);
      p.rest = null;
    }
  }

  function startZoom(from, to, others, time, emit) {
    state.pinch.zoom = { d: to, rest: to, restAt: time, others };
    emit('zoom', Math.exp(C.zoomGain * (to - from)) - 1);
  }

  // ---- pointer ------------------------------------------------------------------------------------------------------
  // Closing the fingers moves the index tip. The pointer goes back to where it was just before, and waits there.

  function readPointer(tip, d, time, resting) {
    const p = state.pointer, h = p.history, before = h[h.length - 1];
    h.push({ time, d, tip });
    while (h.length > 2 && time - h[1].time >= C.freezeLookBack) h.shift();
    const closing = before && !resting && d < C.freezeBelow
      && (before.d - d) / Math.max(0.001, (time - before.time) / 1000) > C.freezeSpeed;
    const pinched = state.pinch.closed || state.pinch.zoom;
    if (!resting && (closing || pinched)) {
      if (!p.frozen) {
        const open = Math.max(...h.map((e) => e.d));
        p.frozen = (h.findLast((e) => e.d > open - 0.08) ?? h[0]).tip;
      }
      p.releaseAt = time + C.freezeAfter; p.from = null;
    }
    if (p.frozen && time < p.releaseAt) return p.frozen;
    if (p.frozen) { p.from = p.frozen; p.fromAt = time; p.frozen = null; }
    if (!p.from) return tip;
    const t = Math.min(1, (time - p.fromAt) / C.freezeEase), k = t * t * (3 - 2 * t);
    const eased = [p.from[0] + (tip[0] - p.from[0]) * k, p.from[1] + (tip[1] - p.from[1]) * k];
    if (t >= 1) p.from = null;
    return eased;
  }

  // ---- circle -------------------------------------------------------------------------------------------------------
  // Adds up how far the fingertip's direction of travel has turned. One full circle is one full turn, wherever its
  // centre is and even if it drifts.

  function readCircle(tip, size, shape, time, emit) {
    const usable = state.extended[0] && shape !== 'palm' && shape !== 'fist' && !state.pinch.closed && !state.pinch.zoom;
    if (!usable) { state.circle = null; return; }
    const c = state.circle;
    if (!c) { state.circle = { at: tip, time, heading: null, turned: 0, going: false }; return; }
    const step = dist(tip, c.at) / size;
    if (time - c.time > C.circlePause) { c.at = tip; c.time = time; c.heading = null; c.turned = 0; c.going = false; return; }
    if (step < C.circleStep) return;
    const heading = Math.atan2(tip[1] - c.at[1], tip[0] - c.at[0]);
    c.at = tip; c.time = time;
    if (c.heading !== null) {
      const turn = wrap(heading - c.heading);
      const other = c.turned !== 0 && Math.sign(turn) !== Math.sign(c.turned) && Math.abs(turn) > 0.6;
      if (Math.abs(turn) > C.circleSharp || other) { c.turned = 0; c.going = false; }
      else {
        c.turned += turn;
        const turns = Math.abs(c.turned) / (2 * Math.PI);
        if (!c.going && turns >= C.circleStart) c.going = true;
        if (c.going && turns > 0.01) { emit('circle', turns); c.turned = Math.sign(c.turned) * 1e-9; }
      }
    }
    c.heading = heading;
  }

  // ---- shake --------------------------------------------------------------------------------------------------------

  // A tight fist, or a loose hand with no finger stretched out. An open palm or a pointing finger never counts.

  function readShake(q, size, others, shape, time, emit) {
    const loose = shape === 'fist' || (!state.extended.some(Boolean) && others < C.looseReach && dist(q[5], q[8]) - dist(q[9], q[12]) < C.looseIndex * size);
    if (!loose || shape === 'palm' || shape === 'point') { state.looseSince = null; state.shake = null; return; }
    state.looseSince ??= time;
    if (state.pose !== 'fist' && time - state.looseSince < C.looseHold) { state.shake = null; return; }
    // Adds up movement instead of dividing the position by the hand's size, which changes as a drooping hand swings
    const at = (q[0][0] + q[9][0]) / 2, s = state.shake ??= { at, x: 0, extreme: 0, direction: 0, turns: [], quietUntil: 0 };
    const x = s.x += (at - s.at) / size; s.at = at;
    if (s.direction === 0) { if (Math.abs(x - s.extreme) > C.shakeSize) { s.direction = Math.sign(x - s.extreme); s.extreme = x; } return; }
    if ((x - s.extreme) * s.direction > 0) { s.extreme = x; return; }
    if (Math.abs(x - s.extreme) < C.shakeSize) return;
    s.direction = -s.direction; s.extreme = x;
    s.turns = s.turns.filter((t) => time - t < C.shakeWithin); s.turns.push(time);
    if (s.turns.length >= C.shakeTurns && time >= s.quietUntil) { emit('shake'); s.turns = []; s.quietUntil = time + C.shakeRest; }
  }

  // ---- swipe --------------------------------------------------------------------------------------------------------

  function readSwipe(tip, size, shape, time, emit) {
    const s = state.swipe, h = s.history;
    if (!state.extended[0] || shape === 'palm' || shape === 'fist' || state.pinch.closed || state.pinch.zoom) { h.length = 0; return; }
    h.push({ time, tip });
    while (time - h[0].time > C.swipeWithin) h.shift();
    let path = 0;
    for (let i = h.length - 1; i > 0; i--) {
      path += dist(h[i].tip, h[i - 1].tip);
      const dx = tip[0] - h[i - 1].tip[0], dy = tip[1] - h[i - 1].tip[1], length = Math.hypot(dx, dy);
      if (Math.abs(dx) / size < C.swipeSize || Math.abs(dy) > C.swipeFlat * Math.abs(dx) || path > length * C.swipeStraight) continue;
      const direction = Math.sign(dx), since = time - s.at;
      if (since < C.swipeRest || (direction !== s.direction && since < C.swipeReturn)) return;
      s.at = time; s.direction = direction; h.length = 0;
      emit('swipe', direction);
      return;
    }
  }

  // -------------------------------------------------------------------------------------------------------------------

  function update({ time, points, score = 0 }) {
    const events = [];
    const emit = (type, value = null) => events.push({ type, value, time });
    const gone = { time, present: false, points: null, pointer: null, tilt: 0, pinch: null, closed: false, score: 0 };

    const raw = points?.map(square);
    const size = raw ? handSize(raw) : 0;
    if (!raw || size < 1e-4) {
      if (state.seen === null) return { hand: gone, events };
      // Briefly missing: keep the last reading, so one bad frame changes nothing
      if (time - state.seen < C.lostAfter) return { hand: { ...state.hand, time, score: 0 }, events };
      reset(); emit('lost');
      return { hand: gone, events };
    }
    // The hand came back after the camera or model stalled: old movement says nothing about the new one
    if (state.seen !== null && time - state.seen >= C.lostAfter) { reset(); emit('lost'); }
    state.seen = time;

    state.filters ??= raw.map(() => pointFilter(C.smoothing));
    const q = raw.map((p, i) => state.filters[i](p[0], p[1], time, size));
    const smoothSize = handSize(q) || size;
    state.steadyTip ??= pointFilter(C.steadier);
    Object.assign(state, { smooth: q, smoothSize });
    const d = dist(raw[4], raw[8]) / smoothSize; // unsmoothed fingertips, steady hand size
    const others = [12, 16, 20].reduce((sum, i) => sum + dist(raw[0], raw[i]), 0) / 3 / smoothSize;

    const shape = readPose(q, smoothSize, others, time, emit);
    const tilt = readTilt(q, time);
    readPinch(d, others, shape, time, emit);
    readCircle(state.steadyTip(raw[8][0], raw[8][1], time, size), smoothSize, shape, time, emit);
    readShake(q, smoothSize, others, shape, time, emit);
    readSwipe(raw[8], size, shape, time, emit);
    const pointer = readPointer(q[8], d, time, shape === 'fist');

    state.hand = {
      time, present: true, score, tilt, pinch: d, closed: state.pinch.closed && shape !== 'fist',
      points: q.map((p, i) => [p[0] / aspect, p[1], points[i][2] ?? 1]),
      pointer: { x: pointer[0] / aspect, y: pointer[1] },
    };
    return { hand: state.hand, events };
  }

  /** What createHands needs to know about this hand. Points are smoothed, in square units. */
  function look() {
    const [index, ...rest] = state.extended, up = rest.filter(Boolean).length;
    return {
      pose: state.pose, size: state.smoothSize, points: state.smooth,
      pointing: state.pose === 'point' || (index && up <= 1 && state.poseNext !== 'palm' && state.poseNext !== 'fist'),
      open: state.pose === 'palm' || (index && up >= 2 && !state.pinch.closed && !state.pinch.zoom),
      mayBurst: (time) => state.pose === 'fist' || time - state.fistAt <= C.burstWithin,
    };
  }

  return { update, reset, look };
}

// ---- two hands --------------------------------------------------------------------------------------------------------
// Each hand has its own createGestures, so nothing one hand does disturbs the other. One of them is the main hand: it has the
// pointer and sends the events. The other one only adds `hand.other`, a burst, a shake and its half of a heart.

export function createHands({ aspect = 4 / 3, settings = {} } = {}) {
  const C = { ...SETTINGS, ...settings };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const square = (points) => points.map((p) => [p[0] * aspect, p[1]]);
  const handSize = (q) => Math.max(dist(q[0], q[9]), C.palmWidth * dist(q[5], q[17]));
  // Which side of the hand is seen, from -1 to 1. Two hands held up the same way have opposite signs
  const side = (q, size) => ((q[5][0] - q[0][0]) * (q[17][1] - q[0][1]) - (q[5][1] - q[0][1]) * (q[17][0] - q[0][0])) / (size * size);
  let tracks = [], main = null, tookOver = false, swapSince = null, waiting = null, burstAt = -Infinity, shakeAt = -Infinity, heart = null, before = [];

  /** Average distance between the same points of two hands, in hand sizes. */
  const apart = (a, b, size, dx = 0, dy = 0) => a.reduce((sum, p, i) => sum + Math.hypot(p[0] + dx - b[i][0], p[1] + dy - b[i][1]), 0) / 21 / size;

  function cost(track, found, time) {
    const dt = (time - track.seen) / 1000, ahead = Math.min(dt, 0.12), size = Math.max(track.size, found.size);
    const d = apart(track.q, found.q, size, track.vx * ahead, track.vy * ahead);
    if (d > C.jump + C.jumpMore * dt) return Infinity;
    return d + (track.side * found.side < -0.02 ? C.turnedOver : 0);
  }

  /** Gives every known hand its new reading. Both hands are matched together, so one cannot take the other's. */
  function match(found, time) {
    const [a, b] = tracks, MISSING = 20; // worse than any real match
    let best = { cost: Infinity, a: null, b: null };
    for (const x of [null, ...found]) for (const y of b ? [null, ...found] : [null]) {
      if (x && x === y) continue;
      const total = (x ? cost(a, x, time) : MISSING) + (b ? (y ? cost(b, y, time) : MISSING) : 0);
      if (total < best.cost) best = { cost: total, a: x, b: y };
    }
    return new Map([[a, best.a], [b, best.b]]);
  }

  function update({ time, hands = [] }) {
    const found = [], unsure = [];
    for (const { points, score } of hands) {
      const q = square(points), size = handSize(q);
      if (size > 1e-4) unsure.push({ points: q, size });
      if (score < C.sure) continue;
      if (size < 1e-4 || found.some((f) => apart(f.q, q, Math.max(f.size, size)) < C.sameHand)) continue;
      found.push({ points, score, q, size, side: side(q, size) });
    }

    const given = tracks.length ? match(found, time) : new Map(), used = new Set(given.values());
    const spare = found.filter((f) => !used.has(f));
    // A second hand that has gone makes room at once for one that is really there
    if (tracks.length === 2 && spare.length) tracks = tracks.filter((t) => t === main || given.get(t) || time - t.seen < 100);
    spare.sort((a, b) => b.size - a.size);
    for (const f of spare) {
      if (tracks.length === 2 || (main && f.size < (given.get(main) ?? main).size * C.secondSize)) break;
      const track = { gestures: createGestures({ aspect, settings }), since: time, seen: time, vx: 0, vy: 0 };
      given.set(track, f); tracks.push(track); main ??= track;
    }

    const events = [], add = (type, value = null) => events.push({ type, value, time });
    let ended = false;
    for (const track of [...tracks]) {
      const f = given.get(track);
      if (f) {
        const middle = (q) => [0, 5, 9, 13, 17].reduce(([x, y], i) => [x + q[i][0] / 5, y + q[i][1] / 5], [0, 0]);
        const at = middle(f.q), dt = (time - track.seen) / 1000;
        if (track.at && dt > 0) { const k = Math.min(1, dt / 0.06); track.vx += ((at[0] - track.at[0]) / dt - track.vx) * k; track.vy += ((at[1] - track.at[1]) / dt - track.vy) * k; }
        Object.assign(track, { at, q: f.q, size: f.size, side: f.side, seen: time });
      }
      track.result = track.gestures.update({ time, points: f?.points ?? null, score: f?.score ?? 0 });
      const gone = !track.result.hand.present;
      for (const { type, value } of track.result.events) {
        if (type === 'burst') burst(track, time, add);
        else if (type === 'shake') { if (time - shakeAt >= C.shakeRest) { shakeAt = time; add('shake'); } }
        else if (track === main) add(type, value);
      }
      if (gone) { tracks = tracks.filter((t) => t !== track); if (track === main) { main = null; ended = true; } }
    }
    if (waiting !== null && time - waiting >= C.burstTogether) { waiting = null; add('burst', 1); }

    const empty = { time, present: false, points: null, pointer: null, tilt: 0, pinch: null, closed: false, score: 0, other: null };
    if (!main) {
      readHeart(unsure, time, add); // a heart can be seen even when neither of its hands is certain
      // The other hand takes over after one reading without a hand, so the pointer never slides from one to the other
      main = tracks[0] ?? null; tookOver = ended && main !== null; swapSince = null;
      return { hand: empty, events };
    }
    const other = tracks.find((t) => t !== main && time - t.since >= C.secondAfter) ?? null;

    if (other && !heart && other.gestures.look().pointing && main.gestures.look().open) {
      swapSince ??= time;
      if (time - swapSince >= C.switchAfter) { main = other; tookOver = true; swapSince = null; return { hand: empty, events }; }
    } else swapSince = null;

    // A hand that has just taken over says what it is doing, because its own message went by unheard
    if (tookOver) { const { pose } = main.gestures.look(); if (pose && !events.some((e) => e.type === pose)) add(pose); }
    tookOver = false;

    const making = readHeart(unsure, time, add);
    return {
      hand: { ...main.result.hand, other: other && lookOf(other) },
      events: making ? events.filter((e) => !['pinch', 'zoom', 'swipe', 'circle', 'burst', 'shake'].includes(e.type)) : events,
    };
  }

  const lookOf = ({ result, gestures }) => ({ present: true, pose: gestures.look().pose, pointer: result.hand.pointer, points: result.hand.points, score: result.hand.score });

  /** One event for one burst or two. It only waits when the second hand could still open. */
  function burst(track, time, add) {
    if (waiting !== null) { waiting = null; burstAt = time; add('burst', 2); return; }
    if (time - burstAt < C.burstTogether) return; // the second half of a burst that was already sent
    burstAt = time;
    if (tracks.some((t) => t !== track && t.gestures.look().mayBurst(time))) waiting = time; else add('burst', 1);
  }

  /** Index tips together on top, thumb tips together below, an opening between them, and a wrist on each side. */
  function heartShape(a, b, touch) {
    const p = a.points, q = b.points, size = (a.size + b.size) / 2;
    if (Math.max(a.size, b.size) > 2 * Math.min(a.size, b.size)) return false;
    const mid = (i) => [(p[i][0] + q[i][0]) / 2, (p[i][1] + q[i][1]) / 2];
    // Some hearts tuck the index tips in, so the last finger joints or the middle fingers are what meets
    const [top, gap] = [8, 7, 12].map((i) => [i, dist(p[i], q[i])]).reduce((x, y) => (y[1] < x[1] ? y : x));
    if (gap > touch * size || dist(p[4], q[4]) > touch * size) return false;
    const up = mid(top), down = mid(4), tall = dist(up, down);
    if (tall < C.heartHole * size || down[1] - up[1] < 0.6 * tall) return false; // upright, or leaning up to about 50 degrees
    // Across the heart, each hand must stay on its own side, with its knuckles and wrist well out
    const nx = (down[1] - up[1]) / tall, ny = -(down[0] - up[0]) / tall;
    const across = (h, i) => (h[i][0] - up[0]) * nx + (h[i][1] - up[1]) * ny;
    const way = Math.sign(across(p, 0) - across(q, 0));
    if (way * across(p, 16) > C.heartBunch * size || -way * across(q, 16) > C.heartBunch * size) return false;
    return [5, 0].every((i) => way * (across(p, i) - across(q, i)) > C.heartWide * size)
      && way * (across(p, 2) - across(q, 2)) > C.heartWide * 0.5 * size;
  }

  /** Sends one heart when the shape has lasted. Returns true while the hands are making one. */
  function readHeart(all, time, add) {
    const now = all.map((h) => ({ ...h, time })), touch = heart ? C.heartTouchOff : C.heartTouch;
    // A hand that drops out for a moment is still where it was
    const near = [...now, ...before.filter((b) => time - b.time < C.heartGap && !now.some((h) => apart(h.points, b.points, Math.max(h.size, b.size)) < 0.8))];
    before = near;
    const seen = near.some((a, i) => near.some((b, j) => j > i && (a.time === time || b.time === time) && heartShape(a, b, touch)));
    if (seen) {
      heart ??= { since: time, sent: false };
      heart.until = time;
      if (!heart.sent && time - heart.since >= C.heartHold) { heart.sent = true; add('heart'); }
    } else if (heart && time - heart.until > (heart.sent ? C.heartRest : C.heartGap)) heart = null;
    return Boolean(heart);
  }

  return { update };
}
