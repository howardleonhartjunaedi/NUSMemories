// A very small camera view in a top corner. It can be dragged anywhere with the mouse, and shows the hand's points.
// Pictures from the camera are only drawn here. They are never saved or sent.
const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];
const WORDS = { off: 'Camera off', starting: 'Starting the camera', ready: '', unavailable: 'No camera. Mouse and keys work.', refused: 'That camera did not open' };
const SAVED = 'nus-memories-camera';                       // the camera chosen last time, remembered on this computer only
const SECOND = /imaging edge|virtual|obs|droidcam|snap camera|airserver|ndi|manycam/i; // camera programs. A real webcam is tried before these

export function cameraWindow() {
  const box = document.getElementById('camera'), video = box.querySelector('video'), canvas = box.querySelector('canvas'), note = box.querySelector('p'), list = box.querySelector('select'), g = canvas.getContext('2d');
  let grip = null, place = null;

  const put = (x, y) => {
    place = { x: Math.min(innerWidth - box.offsetWidth - 8, Math.max(8, x)), y: Math.min(innerHeight - box.offsetHeight - (list.hidden ? 8 : 44), Math.max(8, y)) };
    Object.assign(box.style, { left: `${place.x}px`, top: `${place.y}px`, right: 'auto' });
  };
  box.addEventListener('pointerdown', (e) => { const r = box.getBoundingClientRect(); grip = { x: e.clientX - r.left, y: e.clientY - r.top }; box.setPointerCapture(e.pointerId); box.classList.add('held'); e.preventDefault(); });
  box.addEventListener('pointermove', (e) => { if (grip) put(e.clientX - grip.x, e.clientY - grip.y); });
  const drop = () => { grip = null; box.classList.remove('held'); };
  box.addEventListener('pointerup', drop); box.addEventListener('pointercancel', drop);
  addEventListener('resize', () => { if (place) put(place.x, place.y); });

  const status = (state) => { box.dataset.state = state; note.textContent = WORDS[state] ?? ''; if (state !== 'ready') g.clearRect(0, 0, canvas.width, canvas.height); };
  status('off');

  // --- Which camera ---
  let current = null, tracking = null, opened = null, turn = 0; // camera in use, what the hand model last reported, told once when a camera first works
  list.addEventListener('pointerdown', (e) => e.stopPropagation()); // choosing is not dragging
  list.addEventListener('change', () => { choose(list.value); list.blur(); });
  navigator.mediaDevices?.addEventListener?.('devicechange', () => { if (opened) fill(); });

  const stop = () => { video.srcObject?.getTracks().forEach((t) => t.stop()); };
  const cameras = async () => (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput' && d.deviceId);
  async function open(id) { // no id: whichever the browser offers
    stop();
    const size = { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } };
    const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: id ? { ...size, deviceId: { exact: id } } : { ...size, facingMode: 'user' } });
    video.srcObject = stream; await video.play();
    const [track] = stream.getVideoTracks();
    current = track.getSettings().deviceId ?? id;
    track.addEventListener('ended', () => { if (video.srcObject === stream) status('unavailable'); }); // unplugged
  }
  async function fill() {
    const all = await cameras();
    list.replaceChildren(...all.map((d, i) => new Option(d.label.replace(/ \([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '') || `Camera ${i + 1}`, d.deviceId, false, d.deviceId === current)));
    list.hidden = all.length < 2;
    return all;
  }
  function working() { status(tracking ?? 'starting'); opened?.(true); }
  async function choose(id) {
    const mine = ++turn, before = current;
    status('starting');
    try { await open(id); if (mine !== turn) return; try { localStorage.setItem(SAVED, id); } catch { /* private window */ } working(); }
    catch (error) {
      if (mine !== turn) return;
      console.info('Camera not used:', error.message);
      let back = false;
      if (before && before !== id) try { await open(before); back = true; } catch { /* neither works */ }
      if (mine !== turn) return;
      status('refused');
      if (back) setTimeout(() => { if (mine === turn) working(); }, 2200);
    }
    if (mine === turn) fill();
  }

  return {
    video,
    status(state) { tracking = state; status(state); }, // from the hand model
    show() { box.hidden = false; },
    // Opens the camera, but only when there is a hand model to use it. Resolves once a camera works, which can also be
    // after the visitor picks another one from the list.
    start() {
      return new Promise((done) => {
        (async () => {
          status('starting');
          const model = await fetch(new URL('../vendor/mediapipe/hand_landmarker.task', import.meta.url), { method: 'HEAD' });
          if (!model.ok) { status('unavailable'); return; }
          opened = done;
          let saved = null; try { saved = localStorage.getItem(SAVED); } catch { /* private window */ }
          let failed = null;
          try { await open(saved); } catch (error) { failed = error; }
          if (failed?.name === 'NotAllowedError') throw failed; // the visitor said no, so do not ask again
          const all = await fill(), label = all.find((d) => d.deviceId === current)?.label ?? '';
          // Nothing chosen before: a real webcam comes before a camera program. A camera that will not open: try the others.
          if (failed || (current !== saved && SECOND.test(label))) {
            const first = current, others = all.filter((d) => d.deviceId !== current && d.deviceId !== saved).sort((a, b) => SECOND.test(a.label) - SECOND.test(b.label));
            for (const d of failed ? others : others.filter((o) => !SECOND.test(o.label))) {
              try { await open(d.deviceId); failed = null; break; } catch (error) { failed = error; }
            }
            if (failed && first) { await open(first); failed = null; }
            await fill();
          }
          if (failed) throw failed;
          working();
        })().catch((error) => { console.info('Camera not used:', error.message); status('unavailable'); });
      });
    },
    hand({ present, points, other }) { // points arrive already mirrored, 0 to 1 from the top left
      const w = canvas.width, h = canvas.height;
      g.clearRect(0, 0, w, h);
      if (!present || !points) return;
      if (other?.points) bones(other.points, '#7fb4e6', -1); // the second hand, in blue
      bones(points, '#8fc7b0', 8);
    },
  };
  function bones(points, colour, pointer) {
      const w = canvas.width, h = canvas.height;
      g.strokeStyle = 'rgba(234,244,250,.75)'; g.lineWidth = 2; g.beginPath();
      for (const [a, b] of BONES) { g.moveTo(points[a][0] * w, points[a][1] * h); g.lineTo(points[b][0] * w, points[b][1] * h); }
      g.stroke();
      for (let i = 0; i < 21; i++) { g.fillStyle = i === pointer ? '#f2c46d' : colour; g.beginPath(); g.arc(points[i][0] * w, points[i][1] * h, i === pointer ? 5 : 3, 0, 7); g.fill(); }
  }
}
