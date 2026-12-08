/* A player: countdown → film, with the narrator conducting.
   The voice leads. Lines start a beat early (the measured start-up delay), and a scene will not
   wipe away while its line is still being said; it keeps breathing (slow push-in) until the line ends. */
import { CutFilm } from './film-engine.js';
import { createNarrator, fitScenes } from './narrator.js';
import { Score } from './audio.js';

const { make, leader } = CutFilm;
const WIPE = .5;

export function createPlayer({ canvas, ambCanvas, caption, cut, look = 'premiere', narrator = 'wren', lines, onTick, onEnd, loop }) {
  const x = canvas.getContext('2d');
  const ax = ambCanvas ? ambCanvas.getContext('2d') : null;
  const N = createNarrator();
  const st = { t: 0, mode: 'idle', lead: 0, voice: true, music: true, drift: 0, scene: 0, holding: false };
  let film, script = lines.slice(), voiceId = narrator, lookId = look, ambN = 0, shown = -1;

  function rebuild() { film = make(cut, lookId, fitScenes(script, voiceId)); st.t = Math.min(st.t, film.len - .01); api.film = film; }
  // the still before play: the shipped scene once its count has landed, never a number caught mid-count
  const stillT = () => { const sc = film.scenes[1]; return sc ? Math.min(sc.t1 - .05, sc.t0 + 2.4) : 1.9; };
  const sceneAt = (t) => { let i = 0; while (i < film.scenes.length - 1 && t >= film.scenes[i].t1) i++; return i; };
  function render(force) {
    if (st.mode === 'leader') leader(x, st.lead);
    else film.draw(x, st.mode === 'idle' && st.t === 0 ? stillT() : st.t, st.drift);
    if (ax && (force || ambN++ % 3 === 0)) ax.drawImage(canvas, 0, 0, ambCanvas.width, ambCanvas.height);
  }
  function setCaption(i) {
    if (i === shown || !caption) return; shown = i; caption.classList.remove('show');
    if (i < 0) return;
    const text = script[i]; setTimeout(() => { if (shown === i) { caption.textContent = text; caption.classList.add('show'); } }, 90);
  }

  function step(dt) {
    if (st.mode === 'leader') {
      st.lead += dt;
      if (st.voice && !N.asked(0) && st.lead >= 3 - N.lead) N.speak(0, script[0]);
      // the last count holds until the first word is actually heard
      if (st.lead >= 3 && st.voice && N.asked(0) && !N.started(0) && !N.failed(0) && N.waiting(0) < 1.8) { st.lead = 2.999; return; }
      if (st.lead >= 3) { st.mode = 'playing'; st.t = 0; st.drift = 0; st.scene = 0; }
      return;
    }
    if (st.mode !== 'playing') return;
    const S = film.scenes, i = sceneAt(st.t), n = S.length;
    if (i !== st.scene) { st.scene = i; st.drift = 0; }
    let nt = st.t + dt;
    st.holding = false;
    if (st.voice) {
      // after a seek: say the current line if there is still time for it to matter
      if (!N.asked(i) && st.t - S[i].t0 < Math.min(1.2, S[i].d * .4)) N.speak(i, script[i]);
      // ask for the next line a beat early, so it lands as its scene begins
      if (i + 1 < n && !N.asked(i + 1) && nt >= S[i + 1].t0 - N.lead) N.speak(i + 1, script[i + 1]);
      // hold before the wipe until this scene's line has been said in full
      const hold = S[i].t1 - (i === n - 1 ? .7 : WIPE);
      // ...and, if the next line has been asked for but its voice has not begun (slow online voices),
      // wait for it, so the cut lands on the first word
      const nextLate = i + 1 < n && N.asked(i + 1) && !N.started(i + 1) && !N.failed(i + 1) && N.waiting(i + 1) < 1.8;
      if (nt >= hold && (N.busy(i) || nextLate)) { nt = Math.max(st.t, hold); st.drift += dt; st.holding = true; }
    }
    st.t = nt;
    if (st.t >= film.len - .001) { st.t = film.len - .001; end(); return; }
    // captions follow the voice when there is one, the picture when there is not
    const j = sceneAt(st.t);
    if (!st.voice || !N.asked(j)) setCaption(st.t - S[j].t0 > .1 ? j : -1);
    else setCaption(N.started(j) ? j : (j === i && shown === i ? i : -1));
    if (st.music) Score.duck(st.voice && N.busy(j));
  }
  function end() { st.mode = 'ended'; N.stop(); Score.stop(); setCaption(-1); onTick && onTick(st, film); onEnd && onEnd(); }

  loop((dt) => {
    if (st.mode !== 'leader' && st.mode !== 'playing') return;
    step(dt); render(); onTick && onTick(st, film);
  });

  const api = {
    st, film: null, _narrator: N,
    get script() { return script; },
    render,
    play() {
      if (st.mode === 'playing' || st.mode === 'leader') return;
      const fromTop = st.mode === 'idle' || st.mode === 'ended' || st.t <= 0;
      if (st.voice) N.begin(voiceId);
      if (fromTop) { st.mode = 'leader'; st.lead = 0; st.t = 0; }
      else { st.t = film.scenes[sceneAt(st.t)].t0; st.mode = 'playing'; } // resume at the start of the scene: lines stay whole
      st.drift = 0; shown = -2; setCaption(-1);
      if (st.music) Score.start(cut.score || 0);
      onTick && onTick(st, film);
    },
    pause() { if (st.mode !== 'playing' && st.mode !== 'leader') return; st.mode = st.mode === 'leader' ? 'idle' : 'paused'; N.stop(); Score.stop(); render(true); onTick && onTick(st, film); },
    toggle() { st.mode === 'playing' || st.mode === 'leader' ? api.pause() : api.play(); },
    stop() { st.mode = 'idle'; st.t = 0; N.stop(); Score.stop(); setCaption(-1); render(true); onTick && onTick(st, film); },
    seek(t) {
      st.t = Math.max(0, Math.min(film.len - .01, t)); st.drift = 0; st.scene = sceneAt(st.t);
      const playing = st.mode === 'playing';
      if (st.mode === 'idle' || st.mode === 'ended' || st.mode === 'leader') st.mode = 'paused';
      N.reset(0); if (playing && st.voice) N.begin(voiceId);
      setCaption(st.mode === 'paused' ? sceneAt(st.t) : -1); render(true); onTick && onTick(st, film);
    },
    // new words (audience switch, Rovo rewrite, an edit): refit the film to them
    setLines(next) {
      script = next.slice(); const k = film ? st.t / film.len : 0; rebuild();
      if (st.mode === 'playing') { st.t = film.scenes[sceneAt(k * film.len)].t0; N.reset(0); N.begin(voiceId); }
      shown = -2; render(true); onTick && onTick(st, film);
    },
    setNarrator(id) { voiceId = id; rebuild(); render(true); },
    setLook(id) { lookId = id; rebuild(); render(true); },
    setVoice(on) { st.voice = on; if (!on) N.stop(); else if (st.mode === 'playing') { N.begin(voiceId); st.t = film.scenes[sceneAt(st.t)].t0; } },
    setMusic(on) { st.music = on; on && st.mode === 'playing' ? Score.start(cut.score || 0) : Score.stop(); },
    sceneAt: (t) => sceneAt(t),
  };
  rebuild(); render(true);
  return api;
}
