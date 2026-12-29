// The song: fades in softly at Start, steps back while a video with sound plays, and fades away at the end.
const FULL = 0.62, BEHIND = 0.2;                     // loudness, 0 to 1
const IN = 5, BACK = 0.9, UP = 2, AWAY = 9, MUTE = 0.3; // seconds for each change

export class Music {
  constructor(src) { this.src = src; this.level = 0; this.muted = false; this.over = false; this.before = performance.now(); }

  async start() {
    if (!this.src || this.audio) return;
    const audio = this.audio = new Audio(); audio.loop = true; audio.volume = 0;
    // The whole file is fetched first, so it can go round without a stop.
    try { const answer = await fetch(this.src); if (!answer.ok) throw new Error(answer.status); audio.src = URL.createObjectURL(await answer.blob()); }
    catch (error) { console.warn('The song could not be opened', error); this.audio = null; this.src = null; return; }
    audio.play().catch((error) => console.warn('The song could not start', error));
  }

  // Every frame. `behind`: a video is speaking. `over`: the ending has finished.
  update(behind, over) {
    const now = performance.now(), dt = Math.min(0.25, (now - this.before) / 1000); this.before = now;
    const audio = this.audio; if (!audio?.src) return;
    if (this.over && !over) { this.over = false; if (this.level < 0.02) audio.currentTime = 0; if (audio.paused) audio.play().catch(() => {}); this.fresh = true; } // a new visit
    this.over = over;
    const goal = this.muted || over ? 0 : behind ? BEHIND : FULL;
    if (this.level >= FULL) this.fresh = false;
    const time = this.muted ? MUTE : over ? AWAY : goal < this.level ? BACK : this.fresh ?? true ? IN : UP, step = FULL * dt / time;
    this.level += Math.max(-step, Math.min(step, goal - this.level));
    audio.volume = (this.level / FULL) ** 1.6 * FULL; // even to the ear
    if (over && this.level === 0 && !audio.paused) audio.pause();
  }
}
