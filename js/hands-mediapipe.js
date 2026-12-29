// Follows up to two hands with Google's MediaPipe (Apache 2.0) and reports them as the hand contract describes.
// Used the same way as hands.js, our own YOLO version, which is kept. The group chose MediaPipe on 2026-12-24.
import { createHands } from './gestures.js';

const PATIENCE = 45;  // camera frames in a row that cannot be handed over before the tracker says it does not work: about 1.5 seconds
const SILENCE = 300; // camera frames that pass without any answer from the tracker: about 10 seconds

export function startHands({ video, onHand, onGesture, onStatus, onStats }) {
  const lacking = ['Worker', 'VideoFrame', 'OffscreenCanvas'].filter((name) => typeof globalThis[name] !== 'function');
  if (typeof video.requestVideoFrameCallback !== 'function') lacking.push('requestVideoFrameCallback');
  if (lacking.length) { onStatus?.({ state: 'failed', message: `This browser cannot follow hands: ${lacking.join(', ')} is missing.` }); return { stop() {} }; }
  const worker = new Worker(new URL('./mediapipe.worker.js', import.meta.url), { type: 'module' });
  let stopped = false, ready = false, busy = false, waiting = null, callback = 0, gestures = null, aspect = 0, last = 0, sent = 0, failures = 0, silent = 0;

  function stop() { if (stopped) return; stopped = true; worker.terminate(); waiting = null; video.cancelVideoFrameCallback?.(callback); }
  function fail(message) { stop(); onStatus?.({ state: 'failed', message }); }

  // Every camera frame replaces the one before it, so none ever queue.
  function newFrame(now, frame) {
    if (stopped) return;
    callback = video.requestVideoFrameCallback(newFrame);
    waiting = frame.captureTime ?? now;
    if (busy && ++silent > SILENCE) { fail('The hand tracker stopped answering.'); return; }
    send();
  }
  function send() {
    if (!ready || busy || waiting === null || stopped || !video.videoWidth) return;
    busy = true;
    const time = sent = Math.max(waiting, sent + 1); waiting = null;
    let frame = null;
    try { frame = new VideoFrame(video, { timestamp: 0 }); worker.postMessage({ type: 'frame', frame, time }, [frame]); silent = 0; }
    catch (error) { // one bad frame does not matter, the next one is tried. Only when none gets through is it reported
      frame?.close(); busy = false;
      if (++failures >= PATIENCE) fail(`Camera pictures do not reach the hand tracker. ${error?.message ?? error}`);
    }
  }
  function read({ time, hands, ms }) {
    const shape = video.videoWidth / video.videoHeight;
    if (!gestures || Math.abs(shape - aspect) > 0.01) { aspect = shape; gestures = createHands({ aspect }); }
    time = last = Math.max(time, last + 0.1);
    const { hand, events } = gestures.update({ time, hands });
    onStats?.({ ms: { prepare: 0, model: ms, find: 0, total: ms }, delay: performance.now() - time, direct: true });
    onHand?.(hand);
    for (const event of events) { if (stopped) return; onGesture?.(event); }
  }
  worker.onmessage = ({ data }) => {
    if (stopped) return;
    if (data.type === 'failed') fail(data.message);
    else if (data.type === 'ready') { ready = true; onStatus?.({ state: 'ready', provider: data.chip === 'graphics' ? 'webgpu' : 'wasm', details: {}, message: '' }); send(); }
    else { busy = false; failures = 0; send(); if (!stopped) read(data); }
  };
  worker.onerror = (event) => fail(event.message || 'The hand tracker could not start.');
  onStatus?.({ state: 'loading' });
  worker.postMessage({ type: 'load' });
  callback = video.requestVideoFrameCallback(newFrame);
  return { stop };
}
