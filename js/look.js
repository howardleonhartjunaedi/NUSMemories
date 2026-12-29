// Every setting of how the gallery looks and moves, in one place. The debug page (?tune) changes them live.
// Values saved there are kept in this browser only and are used by the website too.
export const MINE = { glass: 0.2, ripple: 1.3, lens: -1.5, defocus: 8, fringe: 4, wave: 0.6, circle: 0.36 };   // the group's own mix, 27 December
export const FIRST = { glass: 1, ripple: 1, lens: 0, defocus: 0, fringe: 1.2, wave: 0, circle: 0 };  // the first kind of distortion: pictures at the side seem to stand behind thick curved glass
export const CAMERA = { glass: 0, ripple: 0, lens: 0.3, defocus: 5, fringe: 1.3, wave: 0, circle: 0 }; // a camera lens: bends and loses focus towards the edges of the screen
export const NONE = { glass: 0, ripple: 0, lens: 0, defocus: 0, fringe: 0, wave: 0, circle: 0 };

export const DEFAULTS = {
  stand: 10.4, gap: 0.24, ring: 6.6,       // how far the visitor stands, the space between pictures, and the size of the ring
  // circle: the upper and lower edges of the whole row follow one circle, opening towards the sides. 1 is what the group drew, 0.36 is what they chose after trying it, below 0 it closes
  ...MINE, waves: 0.5,                       // wave: how strongly the moving wave bends and splits the colours. waves: its speed
  blur: 0.011, edges: 1,                   // motion blur: seconds of movement it covers, and whether it stays at the edges of the screen (1) or is everywhere (0)
  parallax: 1, speed: 10,                  // how far the view follows the hand or mouse, and how quickly a swipe arrives
  magnet: 1,                               // how strongly each picture holds the ring and pulls it in. 0: glides evenly
  rest: 2,                                 // the gallery moves on by itself: seconds a photo stays, and the wait after a video has ended. 0: it waits for the visitor
  inertia: 1, swing: 1,                    // how far the ring runs on after a throw, and how much the pictures swing when it speeds up or stops
  side: 0.67, backlight: 0.1, corner: 0.16, // brightness of the pictures at the side, light the middle picture throws behind itself, and round corners
};

const SAVED = 'nus-memories-look-4', DRAFT = 'nus-memories-look-draft-4'; // a new number whenever the normal values change, so older ones kept in a browser do not hide them
export const tuning = new URLSearchParams(location.search).has('tune');
function read(key) {
  try { // values saved with number 3 still count, except the pull, which the group has set to 1 since
    const older = localStorage.getItem(key) === null ? { ...JSON.parse(localStorage.getItem(key.replace('4', '3')) ?? '{}'), magnet: DEFAULTS.magnet } : null, kept = older ?? JSON.parse(localStorage.getItem(key)) ?? {}; return Object.fromEntries(Object.entries(kept).filter(([k, v]) => k in DEFAULTS && Number.isFinite(v))); } catch { return {}; }
}
export const LOOK = { ...DEFAULTS, ...read(SAVED), ...(tuning ? read(DRAFT) : {}) };
export const keepDraft = () => { try { localStorage.setItem(DRAFT, JSON.stringify(LOOK)); } catch { /* private window */ } };
export const saveLook = () => { keepDraft(); localStorage.setItem(SAVED, JSON.stringify(LOOK)); };
export const resetLook = () => { Object.assign(LOOK, DEFAULTS); try { localStorage.removeItem(DRAFT); localStorage.removeItem(SAVED); } catch { /* private window */ } };
