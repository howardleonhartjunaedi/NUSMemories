// Runs Google's MediaPipe hand tracker away from the page, so the scene never waits for it.
// In: { type: 'load' }  then  { type: 'frame', frame, time }, one at a time. Out: ready, failed, or hands.
// Frames are used once and dropped. Nothing is stored or sent anywhere: usage statistics to Google are blocked here.
const local = self.fetch.bind(self);
self.fetch = (address, options) => (new URL(address?.url ?? address, self.location.href).origin === self.location.origin || String(address?.url ?? address).startsWith('blob:') ? local(address, options) : Promise.reject(new Error('Outside connections are blocked.')));
delete self.XMLHttpRequest;

const HOME = new URL('../vendor/mediapipe/', import.meta.url).href;
// A little below the usual 0.5, to find a second hand sooner. Lower still (0.15, 0.2, 0.2) saw a hand in an empty room.
const EASY = { minHandDetectionConfidence: 0.3, minHandPresenceConfidence: 0.4, minTrackingConfidence: 0.4 };
let finder = null, chip = 'graphics';

self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'load') {
      const { FilesetResolver, HandLandmarker } = await import('../vendor/mediapipe/vision_bundle.mjs');
      const files = await FilesetResolver.forVisionTasks(`${HOME}wasm`, true);
      const make = (delegate) => HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: `${HOME}hand_landmarker.task`, delegate }, runningMode: 'VIDEO', numHands: 2, ...EASY });
      try { finder = await make('GPU'); } catch { chip = 'processor'; finder = await make('CPU'); }
      // The first picture prepares the graphics card and can take seconds, so use an empty one before saying 'ready'.
      const empty = new OffscreenCanvas(640, 480); empty.getContext('2d').fillRect(0, 0, 640, 480);
      finder.detectForVideo(empty, 0);
      self.postMessage({ type: 'ready', chip });
    } else if (data.type === 'frame') {
      const start = performance.now(), found = finder.detectForVideo(data.frame, data.time);
      data.frame.close();
      const hands = found.landmarks.map((points, i) => ({ points: points.map((p) => [1 - p.x, p.y, 1]), score: found.handedness[i]?.[0]?.score ?? 1 })); // mirrored
      self.postMessage({ type: 'hands', time: data.time, hands, ms: performance.now() - start });
    }
  } catch (error) {
    data.frame?.close();
    self.postMessage({ type: 'failed', message: String(error?.message ?? error) });
  }
};
