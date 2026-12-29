// Connects the hand (hands.js) to the actions in input.js, so the scenes never know which one is used.
//
//   const link = await connectHand({ input, video, onStatus, onHand })    starts the hand tracker
//   link.stop()
//
// It reads input.expect, set by the current step:
//   { name, move: 'tap' | 'circle' | 'hold' | 'down' | 'shake', seconds }, or null when no single movement is wanted.

const CIRCLES = 3;       // full turns that finish the tree
const HOLD = 0.3;        // seconds of pinch that light the star
const PINCHED = 0.35;    // thumb to index distance, in hand sizes, that counts as held
const TRAVEL = 1;         // how far the finger moves to string all the lights, in camera heights or widths. Downwards counts double
const STRIDE = 0.02;     // smaller movements are only a trembling hand
const RAISED = 0.45;     // seconds a hand must be seen before the opening scatters
const TURN = 1.7;        // tree turn for each radian of wrist tilt
// The middle of the camera picture covers the whole screen. Otherwise the hand would leave the picture before it reached an edge.
const REACH = { left: 0.18, right: 0.82, top: 0.1, bottom: 0.56 };
const across = (v, a, b) => Math.min(1, Math.max(0, (v - a) / (b - a)));

// The movement that brings the snow. 'shake' is a closed or loose hand from side to side (gestures.js). The others are read here,
// in hand sizes, so they work near and far: 'wave', 'lower', 'both' and 'throw', all with open hands.
export const SNOW = 'wave';
function snowReader() {
  let last = null, side = 0, edge = 0, turned = 0, path = [];
  const tip = (p) => [p[12][0] * 4 / 3, p[12][1]], size = (p) => Math.max(0.03, Math.hypot((p[0][0] - p[9][0]) * 4 / 3, p[0][1] - p[9][1]));
  return {
    reset() { last = null; side = 0; path = []; },
    // Returns how much of the step this reading adds. open: whether the main hand is an open palm
    read(kind, hand, open) {
      const other = hand.other, two = kind === 'both';
      if (!open || (two && other?.pose !== 'palm')) { this.reset(); return 0; }
      const S = size(hand.points), [x, y1] = tip(hand.points), y = two ? (y1 + tip(other.points)[1]) / 2 : y1, before = last;
      if (before && Math.hypot(x - before.x, y - before.y) > 1.5 * S) { this.reset(); return 0; } // a jump, not a movement
      if (kind === 'wave') { // each clear change of direction counts, three finish it
        last = { x, y };
        if (!before) { edge = x; return 0; }
        if (side === 0) { if (Math.abs(x - edge) > 0.3 * S) { side = Math.sign(x - edge); edge = x; turned = hand.time; } return 0; }
        if ((x - edge) * side > 0) { edge = x; return 0; }
        if (Math.abs(x - edge) > 0.45 * S) { const quick = hand.time - turned < 1300; side = -side; edge = x; turned = hand.time; return quick ? 0.34 : 0; }
        return 0;
      }
      if (kind === 'throw') { // up by more than a hand's length within half a second
        last = { x, y }; path.push({ y, time: hand.time }); path = path.filter((p) => hand.time - p.time < 500);
        return Math.max(...path.map((p) => p.y)) - y > 1.15 * S ? 1 : 0;
      }
      if (before && Math.abs(y - before.y) < 0.05 * S) return 0; // only a trembling hand
      last = { x, y };
      return before && y > before.y ? (y - before.y) / (1.1 * S) : 0; // moving down
    },
  };
}

// Grabbing: a closed hand, or a pinch that is held and moved. Read from the palm, which stays steady while the fingers close and open.
const GRAB_OPEN = 1.5;   // fingertips further from the wrist than this, in hand sizes: the hand has let go
const GRAB_START = 0.22; // a pinch has to move this far first, in hand sizes, so a quick pinch still chooses a picture
function gripReader(input) {
  const far = (a, b) => Math.hypot((a[0] - b[0]) * 4 / 3, a[1] - b[1]); let grip = null, ended = -Infinity;
  const self = {
    release(time) { if (grip?.on) ended = time; grip = null; input.holding = false; },
    justMoved: (time) => Boolean(grip?.on) || time - ended < 260,
    read(hand, fist) {
      const p = hand.points, size = Math.max(0.03, far(p[0], p[9]), 1.3 * far(p[5], p[17])), reach = (far(p[0], p[12]) + far(p[0], p[16]) + far(p[0], p[20])) / 3 / size;
      if (!(fist && reach < GRAB_OPEN) && !hand.closed) { if (grip) self.release(hand.time); return; }
      const x = (p[0][0] + p[9][0]) / 2; grip ??= { x, on: fist }; const way = x - grip.x, moved = Math.abs(way) * 4 / 3 / size;
      if (!grip.on) { if (moved < GRAB_START) return; grip.on = true; grip.x = x; input.holding = true; return; }
      input.holding = true; grip.x = x; if (moved < 1.5) input.send('grab', way / (REACH.right - REACH.left)); // further at once is a mistake of the tracker
    },
  };
  return self;
}

// The mapping alone, without a camera, so it can be tested with made-up hands.
export function linkHand(input) {
  let before = null, pose = '', seen = 0, mark = null; // mark: where the last counted movement ended
  const snow = snowReader(), grip = gripReader(input);

  function onHand(hand) {
    if (!hand.present) {
      if (before) input.send('point', null);
      before = null; pose = ''; seen = 0; mark = null; snow.reset(); grip.release(hand.time);
      return;
    }
    if (hand.score === 0) return; // a short gap: the last reading is being repeated
    const expect = input.expect, dt = before ? Math.min(0.2, (hand.time - before.time) / 1000) : 0;
    input.device = 'hand';
    seen += dt;
    input.send('point', across(hand.pointer.x, REACH.left, REACH.right), across(hand.pointer.y, REACH.top, REACH.bottom));

    if (expect?.move === 'tap' && expect.name === 'opening' && seen > RAISED) { input.send('next'); seen = -Infinity; }
    if (expect?.move === 'hold' && (hand.closed ?? hand.pinch < PINCHED) && pose !== 'fist') input.send('progress', dt / HOLD);
    if (expect?.move === 'down' && pose !== 'fist') {
      const x = hand.pointer.x - (mark?.x ?? hand.pointer.x), y = hand.pointer.y - (mark?.y ?? hand.pointer.y);
      if (Math.hypot(x, y) > STRIDE) input.send('progress', Math.hypot(x, y > 0 ? y * 2 : y) / TRAVEL);
      if (!mark || Math.hypot(x, y) > STRIDE) mark = { ...hand.pointer };
    } else mark = null;
    const kind = input.snow ?? SNOW;
    if (expect?.move === 'shake' && kind !== 'shake') { const more = snow.read(kind, hand, pose === 'palm'); if (more) input.send('progress', more); } else snow.reset();
    if (expect?.move) grip.release(hand.time); else grip.read(hand, pose === 'fist');
    // Tilt starts from 0 whenever the palm opens, so only changes between two open readings turn the tree.
    if (before?.tilt && hand.tilt) {
      const change = hand.tilt - before.tilt;
      if (Math.abs(change) < 0.5) input.send('turn', change * TURN, 0);
    }
    before = hand;
  }

  function onGesture({ type, value, time }) {
    const move = input.expect?.move;
    if (type === 'fist' || type === 'palm' || type === 'point') pose = type;
    const name = input.expect?.name;
    if (type === 'burst' && move === 'tap' && name !== 'opening' && name !== 'reindeer') input.send('next');
    if (type === 'heart' && name === 'reindeer') input.send('next');
    if (type === 'circle' && move === 'circle') input.send('progress', value / CIRCLES);
    if (type === 'shake' && move === 'shake' && (input.snow ?? SNOW) === 'shake') input.send('progress', 0.7); // one event is already two changes of direction
    if (move) return; // while the tree is being built, nothing else is chosen, swiped or zoomed
    if (type === 'pinch' && !grip.justMoved(time)) input.send('choose');
    if (type === 'zoom') input.send('zoom', 1 + value);
    if (type === 'swipe') input.send('swipe', value);
  }

  return { onHand, onGesture };
}

// onStatus gets 'starting', 'ready', or 'unavailable' with the reason. onHand gets every reading, to draw the hand.
// Keyboard and mouse keep working in every case.
export async function connectHand({ input, video, onStatus = () => {}, onHand = () => {} }) {
  onStatus('starting');
  try {
    const { startHands } = await import('./hands-mediapipe.js');
    const link = linkHand(input);
    const hands = startHands({
      video,
      onHand(hand) { link.onHand(hand); onHand(hand); },
      onGesture: link.onGesture,
      onStatus({ state, message }) { // the model loads in the background, so 'ready' arrives later
        if (state === 'ready') onStatus('ready');
        if (state === 'failed') { input.send('point', null); onStatus('unavailable', new Error(message)); }
      },
    });
    return { stop() { hands.stop(); input.send('point', null); } };
  } catch (error) {
    onStatus('unavailable', error);
    return { stop() {} };
  }
}
