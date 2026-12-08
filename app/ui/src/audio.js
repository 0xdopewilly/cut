/* The score: generated live with WebAudio (no files, nothing fetched).
   Three moods. It ducks under the narrator and swells in the gaps. */
const MOODS = [
  { name: 'Golden hour', blurb: 'Warm keys, slow build', wave: ['sine', 'triangle'], cut: 1300, level: .13, oct: 1,
    chords: [[220, 277.2, 329.6, 415.3], [196, 246.9, 293.7, 370], [174.6, 220, 261.6, 329.6], [196, 246.9, 293.7, 392]] },
  { name: 'Night drive', blurb: 'Pulsing synth', wave: ['sawtooth', 'sawtooth'], cut: 2000, level: .045, oct: 1, pulse: true,
    chords: [[110, 164.8, 220, 261.6], [98, 146.8, 196, 246.9], [87.3, 130.8, 174.6, 220], [98, 146.8, 196, 233.1]] },
  { name: 'Matinee', blurb: 'Light, bright, airy', wave: ['triangle', 'sine'], cut: 3200, level: .1, oct: 2,
    chords: [[261.6, 329.6, 392, 493.9], [220, 277.2, 329.6, 440], [246.9, 311.1, 370, 440], [196, 246.9, 293.7, 392]] },
];

// one bar of the score (4 s), scheduled on any audio context: the live one, or an offline one for export
function bar(a, dest, M, k, t0) {
  M.chords[k % M.chords.length].forEach((f, i) => {
    const o = a.createOscillator(), g = a.createGain(); o.type = M.wave[i % 2]; o.frequency.value = f * M.oct; o.detune.value = (i - 1.5) * 5;
    g.gain.setValueAtTime(0, t0);
    if (M.pulse) for (let b = 0; b < 8; b++) { g.gain.setValueAtTime(M.level, t0 + b * .5); g.gain.exponentialRampToValueAtTime(.002, t0 + b * .5 + .42); }
    else { g.gain.linearRampToValueAtTime(M.level, t0 + .9); g.gain.linearRampToValueAtTime(0, t0 + 4.4); }
    o.connect(g); g.connect(dest); o.start(t0); o.stop(t0 + 4.5);
  });
}
function chain(a, M) { const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = M.cut; lp.Q.value = .6; return lp; }

// the whole score for a film, rendered faster than real time (for the MP4)
export function renderScore(mood, seconds, sampleRate = 48000) {
  const M = MOODS[mood] || MOODS[0], a = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate);
  const lp = chain(a, M), out = a.createGain();
  out.gain.setValueAtTime(0, 0); out.gain.linearRampToValueAtTime(1, 1.4);
  out.gain.setValueAtTime(1, Math.max(1.5, seconds - 1.6)); out.gain.linearRampToValueAtTime(0, seconds);
  lp.connect(out); out.connect(a.destination);
  for (let k = 0, t = 0; t < seconds; k++, t += 4) bar(a, lp, M, k, t);
  return a.startRendering();
}

let ac = null, bus = null, duckG = null, timer = null, ducked = false;
function ctx() { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); return ac; }

export const Score = {
  MOODS,
  start(mood = 0) {
    Score.stop(true); const a = ctx(), M = MOODS[mood] || MOODS[0];
    bus = a.createGain(); bus.gain.value = 0; bus.gain.linearRampToValueAtTime(1, a.currentTime + 1.4);
    duckG = a.createGain(); duckG.gain.value = 1; ducked = false;
    const lp = chain(a, M);
    lp.connect(duckG); duckG.connect(bus); bus.connect(a.destination);
    let k = 0;
    const next = () => bar(a, lp, M, k++, a.currentTime);
    next(); timer = setInterval(next, 4000);
  },
  // quieter under the voice, back up in the gaps
  duck(on) {
    if (!duckG || on === ducked) return; ducked = on;
    duckG.gain.setTargetAtTime(on ? .42 : 1, ac.currentTime, on ? .08 : .35);
  },
  stop(now) {
    clearInterval(timer); timer = null;
    if (bus && ac) { const b = bus; b.gain.cancelScheduledValues(ac.currentTime); b.gain.setTargetAtTime(0, ac.currentTime, now ? .05 : .25); setTimeout(() => b.disconnect(), now ? 200 : 900); }
    bus = null; duckG = null;
  },
  // called inside a click, so sound is allowed to start a moment later (after the film loads)
  unlock() { try { ctx(); } catch { /* no audio */ } },
  preview(mood) { Score.start(mood); setTimeout(() => Score.stop(), 4200); },
};
