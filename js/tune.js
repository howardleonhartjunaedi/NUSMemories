// The debug page, opened with ?tune: starts in the gallery and changes its look live. The website itself never loads this file.
import { LOOK, MINE, FIRST, CAMERA, NONE, keepDraft, saveLook, resetLook } from './look.js';

const GROUPS = [
  ['Distance', [['stand', 'Distance from the pictures', 7, 16, 0.1], ['gap', 'Space between pictures', 0, 1.5, 0.02], ['ring', 'Size of the ring', 4.5, 14, 0.1]]],
  ['Distortion', [['circle', 'Circle bend', -0.8, 2, 0.02], ['glass', 'Glass: bend', 0, 2.5, 0.05], ['ripple', 'Glass: waves', 0, 3, 0.05], ['lens', 'Lens: bend (− out, + in)', -1.5, 0.6, 0.01], ['defocus', 'Lens: out of focus', 0, 14, 0.5], ['fringe', 'Colour split', 0, 8, 0.1], ['wave', 'Moving wave: strength', 0, 3, 0.05], ['waves', 'Moving wave: speed', 0, 4, 0.05]]],
  ['Motion blur', [['blur', 'Amount', 0, 0.05, 0.001], ['edges', 'Only at the screen edges', 0, 1, 0.05]]],
  ['Movement', [['parallax', 'Parallax', 0, 2.5, 0.05], ['speed', 'Swipe speed', 4, 18, 0.5], ['magnet', 'Magnetic pull', 0, 3.5, 0.1], ['inertia', 'Inertia: how far a throw runs', 0, 2.5, 0.05], ['swing', 'Swing of the pictures', 0, 2.5, 0.05], ['rest', 'Moves on by itself after (seconds, 0: never)', 0, 10, 0.5]]],
  ['Light', [['side', 'Brightness at the sides', 0.3, 1, 0.01], ['backlight', 'Light behind the picture', 0, 1, 0.02], ['corner', 'Round corners', 0, 0.6, 0.01]]],
];
const PLACES = ['Title', 'Ground', 'Tree', 'Star', 'Lights', 'Gifts', 'Reindeer', 'Snow', 'Finished tree', 'Gallery', 'Ending'];

export function startTuning({ museum, go, camera, slow }) {
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'css/tune.css'; document.head.append(css);
  const el = (tag, props = {}, ...inside) => { const node = Object.assign(document.createElement(tag), props); node.append(...inside); return node; };
  const button = (text, press, props) => el('button', { type: 'button', textContent: text, onclick: (e) => { press(e.currentTarget); e.currentTarget.blur(); }, ...props });
  const rows = new Map(), note = el('p', { className: 'note' }), tell = (text) => { note.textContent = text; };

  const presets = [['My mix', MINE], ['First type', FIRST], ['Camera lens', CAMERA], ['None', NONE]].map(([name, set]) => [button(name, () => { Object.assign(LOOK, set); changed(); }), set]);
  function changed() { show(); keepDraft(); tell(''); }
  function show() {
    for (const [key, [range, value]] of rows) { range.value = LOOK[key]; value.textContent = Number(LOOK[key].toFixed(3)); }
    for (const [b, set] of presets) b.setAttribute('aria-pressed', Object.entries(set).every(([k, v]) => Math.abs(LOOK[k] - v) < 1e-6));
  }
  const row = ([key, name, min, max, step]) => {
    const range = el('input', { type: 'range', min, max, step }), value = el('output'); rows.set(key, [range, value]);
    range.addEventListener('input', () => { LOOK[key] = Number(range.value); changed(); }); range.addEventListener('pointerup', () => range.blur());
    return el('label', {}, el('span', { textContent: name }), value, range);
  };

  const place = el('select', { onchange: () => { go(place.selectedIndex); place.blur(); } }, ...PLACES.map((name) => new Option(name)));
  place.selectedIndex = 9; place.setAttribute('aria-label', 'Jump to');
  let moving = 0, way = -1, steps = 0;
  const toggle = (b, on) => b.setAttribute('aria-pressed', on);
  const move = button('Keep moving', (b) => {
    if (moving) { clearInterval(moving); moving = 0; } else moving = setInterval(() => { if (++steps % 5 === 0) way = -way; museum.swipe(way); }, 700);
    toggle(b, Boolean(moving));
  });
  let slowed = false; const slower = button('Slow motion', (b) => { slowed = !slowed; slow(slowed ? 0.15 : 1); toggle(b, slowed); });
  toggle(move, false); toggle(slower, false);

  const files = el('input', { type: 'file', multiple: true, accept: 'image/*,video/*', hidden: true, onchange: () => {
    const mine = [...files.files].map((f, i) => ({ id: String(i + 1).padStart(2, '0'), type: f.type.startsWith('video') ? 'video' : 'photo', src: URL.createObjectURL(f) }));
    if (mine.length) { museum.fill(mine); go(9); place.selectedIndex = 9; tell(`Showing ${mine.length} of your files until you reload. Nothing is copied.`); }
  } });

  const body = el('div', { className: 'body' },
    el('div', { className: 'line' }, place, button('Hand camera', (b) => { b.disabled = true; camera(); })),
    el('div', { className: 'line' }, move, slower, button('Replay', () => { go(9); place.selectedIndex = 9; })),
    el('div', { className: 'line' }, button('Try my own photos', () => files.click()), files),
    ...GROUPS.map(([name, list]) => el('section', {}, el('h2', { textContent: name }), ...(name === 'Distortion' ? [el('div', { className: 'line' }, ...presets.map(([b]) => b))] : []), ...list.map(row))));
  const foot = el('div', { className: 'foot' },
    el('div', { className: 'line' },
      button('Use on the website', () => { try { saveLook(); tell('Saved. The website in this browser now uses these values.'); } catch { tell('This browser window does not allow saving.'); } }),
      button('Copy values', async () => { try { await navigator.clipboard.writeText(JSON.stringify(LOOK)); tell('Copied. Paste them in the chat to make them permanent.'); } catch { tell(JSON.stringify(LOOK)); } }),
      button('Reset', () => { resetLook(); show(); tell('Back to the normal values.'); })), note);
  const hide = button('Hide', () => fold()), panel = el('aside', { id: 'tune' }, el('header', {}, el('h1', { textContent: 'Gallery debug' }), hide), body, foot);
  const fold = () => { const folded = panel.classList.toggle('folded'); hide.textContent = folded ? 'Show controls' : 'Hide'; };
  panel.setAttribute('aria-label', 'Gallery debug');
  panel.addEventListener('keydown', (e) => e.stopPropagation()); // arrow keys on a slider move the slider, not the gallery
  document.body.append(panel); show();
  museum.stay = true; // the ending never starts by itself here
  go(9, true);
}
