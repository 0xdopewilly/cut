/* The narrator. Speaks the script and keeps the picture with the voice.

   Rules, learned the hard way:
   - English voices only. Browsers list voices in dozens of languages (Edge lists hundreds of
     "Natural" ones, the first being Afrikaans), so filter by language before anything else.
   - Never cut a line off. Lines are queued; the film holds its last beat until the line ends.
   - Start each line a little early. Online voices take a moment to begin; that delay is measured
     on every line and used as the lead for the next.
   - Remember how fast each voice really speaks, so the next film is timed to it. */

const ok = typeof window !== 'undefined' && 'speechSynthesis' in window;
const MALE = /\b(Male|Guy|David|Mark|Davis|Andrew|Brian|Christopher|Eric|Roger|Steffan|Ryan|Thomas|George|William|Liam|Connor|Daniel|Tony|Jason)\b/i;

export const NARRATORS = {
  wren: { name: 'Wren', blurb: 'Warm · British', tint: 'linear-gradient(160deg,#ffb38a,#ff5b1f)',
    prefer: [(v) => /en[-_]GB/i.test(v.lang) && !MALE.test(v.name), (v) => /en[-_]GB/i.test(v.lang), (v) => !MALE.test(v.name)] },
  ellis: { name: 'Ellis', blurb: 'Calm · American', tint: 'linear-gradient(160deg,#8fc1ff,#2684ff)',
    prefer: [(v) => /en[-_]US/i.test(v.lang) && MALE.test(v.name), (v) => MALE.test(v.name), (v) => /en[-_]US/i.test(v.lang)] },
  juno: { name: 'Juno', blurb: 'Bright · Australian', tint: 'linear-gradient(160deg,#9cf0c8,#22a06b)',
    prefer: [(v) => /en[-_](AU|NZ)/i.test(v.lang) && !MALE.test(v.name), (v) => /en[-_](AU|NZ)/i.test(v.lang), (v) => /en[-_](IE|ZA|CA|IN)/i.test(v.lang) && !MALE.test(v.name), (v) => /en[-_]US/i.test(v.lang) && !MALE.test(v.name)] },
};

const english = () => (ok ? speechSynthesis.getVoices() : []).filter((v) => /^en([-_]|$)/i.test(v.lang));
const quality = (v) => (/Natural|Neural/i.test(v.name) ? 60 : 0) + (/Online/i.test(v.name) ? 10 : 0) + (/^Google/.test(v.name) ? 30 : 0)
  + (/en[-_](US|GB)/i.test(v.lang) ? 6 : 0) + (v.default ? 1 : 0) - (/Multilingual/i.test(v.name) ? 8 : 0);

export function voiceFor(id) {
  const vs = english().sort((a, b) => quality(b) - quality(a));
  for (const f of (NARRATORS[id] || NARRATORS.wren).prefer) { const m = vs.find(f); if (m) return m; }
  return vs[0] || null;
}
export function voiceLabel(v) {
  return v ? v.name.replace(/^Microsoft /, '').replace(/ Multilingual/, '').replace(/ Online \(Natural\)/, ' · natural').replace(/ - English.*$/, '') : 'Default English voice';
}
export function onVoices(cb) { if (!ok) return () => {}; cb(); speechSynthesis.addEventListener('voiceschanged', cb); return () => speechSynthesis.removeEventListener('voiceschanged', cb); }

/* ---- how long will a line take to say? ---- */
const PAUSE = { ',': .1, ';': .2, ':': .18, '.': .32, '!': .32, '?': .32, '—': .16, '–': .16 };
function spokenLetters(text) {
  // numbers are said in words: "312" is "three hundred and twelve"
  const nums = text.replace(/[\d,]*\d/g, (m) => { const n = +m.replace(/,/g, ''); return 'x'.repeat(n < 10 ? 4 : n < 20 ? 7 : n < 100 ? 8 : n < 1000 ? 16 : 26); });
  return nums.replace(/[^A-Za-z]/g, '').length;
}
function pauses(text) { let p = 0; const body = text.trim().replace(/[.!?]+$/, ''); for (const ch of body) p += PAUSE[ch] || 0; return p; }
const DEFAULT_CPS = 14;
let profiles = {};
try { profiles = JSON.parse(localStorage.getItem('cut.voice.profiles') || '{}'); } catch { profiles = {}; }
const save = () => { try { localStorage.setItem('cut.voice.profiles', JSON.stringify(profiles)); } catch { /* private mode */ } };
export function estimate(text, voice, rate = 1) {
  const p = profiles[voice ? voice.name : '-'] || {};
  const cps = (p.cps || DEFAULT_CPS) * rate;
  return spokenLetters(text) / cps + pauses(text) + .12;
}
function learn(voice, text, seconds, rate) {
  if (!voice || seconds < .4 || seconds > 20) return;
  // a decayed running total (letters over speaking time) follows the voice without swinging on any one line
  const k = voice.name, p = profiles[k] || {};
  p.L = (p.L || 0) * .85 + spokenLetters(text);
  p.S = (p.S || 0) * .85 + Math.max(.3, seconds - pauses(text) - .12) * rate;
  p.cps = Math.max(8, Math.min(24, p.L / p.S)); p.n = (p.n || 0) + 1; profiles[k] = p; save();
}

/* ---- the narrator for one playback ---- */
export function createNarrator() {
  let lead = .35; // seconds between asking a voice to speak and hearing it: learned per line
  let lines = [], voice = null, rate = 1, gen = 0;
  const live = new Set(); // hold references: Chrome drops events of utterances it garbage-collects
  const now = () => performance.now() / 1000;

  function warm() {
    // a silent word wakes online voices up so the first line is not late
    if (!ok || !voice) return; const u = new SpeechSynthesisUtterance('.'); u.voice = voice; u.lang = voice.lang; u.volume = 0; live.add(u);
    u.onend = u.onerror = () => live.delete(u); speechSynthesis.speak(u);
  }
  function speak(i, text) {
    if (!ok || lines[i]) return;
    const L = { state: 'queued', asked: now(), start: 0, end: 0, text, est: estimate(text, voice, rate) };
    lines[i] = L;
    const u = new SpeechSynthesisUtterance(text), g = gen; live.add(u);
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = 'en-GB';
    u.rate = rate; u.pitch = 1;
    u.onstart = () => { if (g !== gen) return; L.state = 'speaking'; L.start = now(); const d = L.start - L.asked; if (d > .02 && d < 2.5 && i > 0 && !L.queuedBehind) lead = lead * .5 + d * .5; };
    u.onend = () => { live.delete(u); if (g !== gen || L.state === 'done') return; L.state = 'done'; L.end = now(); if (L.start) learn(voice, text, L.end - L.start, rate); };
    u.onerror = () => { live.delete(u); if (g !== gen) return; L.state = 'failed'; };
    // if the previous line is still being read, this one waits its turn instead of cutting it off
    L.queuedBehind = lines.some((x, j) => j !== i && x && (x.state === 'queued' || x.state === 'speaking'));
    speechSynthesis.speak(u);
  }
  // is line i still holding the picture?
  function busy(i) {
    const L = lines[i]; if (!L) return false;
    const t = now();
    if (L.state === 'queued') { if (!L.queuedBehind && t - L.asked > 3) { L.state = 'failed'; return false; } return true; }
    if (L.state === 'speaking') { if (t - L.start > L.est * 1.8 + 1.5) { L.state = 'done'; return false; } return true; }
    return false;
  }
  return {
    get lead() { return Math.max(.12, Math.min(1.2, lead)); },
    begin(id, r = 1) { gen++; lines = []; rate = r; voice = voiceFor(id); if (ok) speechSynthesis.cancel(); warm(); },
    speak, busy,
    started(i) { const L = lines[i]; return !!L && (L.state === 'speaking' || L.state === 'done'); },
    // seconds line i has been waiting for its voice to begin (0 once it has, or if it failed)
    waiting(i) { const L = lines[i]; return L && L.state === 'queued' ? now() - L.asked : 0; },
    failed(i) { const L = lines[i]; return !!L && L.state === 'failed'; },
    asked(i) { return !!lines[i]; },
    // forget lines from i on (after a seek), and stop whatever is being said
    reset(from = 0) { gen++; for (let j = from; j < lines.length; j++) lines[j] = undefined; lines.length = Math.min(lines.length, from); if (ok) speechSynthesis.cancel(); },
    stop() { gen++; lines = []; if (ok) speechSynthesis.cancel(); },
    estimate: (text) => estimate(text, voice, rate),
    voice: () => voice,
  };
}

/* ---- fit scene lengths to the narration ---- */
// each scene needs time for its picture (MIN) and for its line: a breath before, the line, a breath after, the wipe
export const MIN_SCENE = [3.6, 4.2, 6.0, 4.6, 4.0, 4.2, 2.8];
export function fitScenes(lines, id, rate = 1) {
  const v = voiceFor(id);
  return MIN_SCENE.map((m, i) => {
    const say = lines[i] ? estimate(lines[i], v, rate) : 0;
    // lean slightly short: if a line runs over, the picture holds and breathes (invisible);
    // if it runs under, there is dead air (noticeable)
    const tail = i === MIN_SCENE.length - 1 ? .8 : .4; // the last scene fades out
    return Math.max(m, .2 + say * .94 + tail + .5);
  });
}
