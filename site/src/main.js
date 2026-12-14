/* Cut: the site. Premiere night at the drive-in.
   The film on the screen is the real one: Cut's own engine, facts and script writer, the same code that runs inside Jira. */
import { CutFilm } from '../../app/ui/src/film-engine.js';
import { createPlayer } from '../../app/ui/src/player.js';
import { fitScenes, onVoices } from '../../app/ui/src/narrator.js';
import { Score } from '../../app/ui/src/audio.js';
import { paletteFor } from '../../app/src/facts.js';
import demo from './demo.json';
import { createWorld } from './world.js';

// where "Add to Jira" goes: the app's install link, once it is published
const INSTALL = 'https://developer.atlassian.com/console/install/cd14c92e-3d9d-4dce-9e8b-6f204821e254?signature=AYABePKebecOO79bPYZBWY915n8AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBrZaiqkKOjWLWTIrVYHyYxAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDDZIBhZuQ%2B1brDBYywIBEIA7orgF1bvyDRpiQJcfhZg%2Fy3O3JYnpVQ00Yoz6FxsRC8LxvrytwhJix7sqW7v%2FNNm0NzyjJ7z6kqbNbScAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHIfsLqRF%2Bag%2ByJTVTOK3B5AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMoQC%2FFizQvUgC4yPkAgEQgDsLXIL6Qo76PkFG17HJWj31AAns0z%2BSnMmeUtSSlyNIy%2F0rn2vsVo2HJYnfWW0RGvwKEXlQRudsQyHzvQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAZq%2FGw7DUqIhkeuRI%2BVawYsAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzTLbDI3MjwJNIP5TsCARCAO8BXK7B09i3MHtKS%2FMmMkWX688MRqlKAbGayp3YlBEHxRihczu8kDaXTkeK2%2FqlxYpji8BUYNF9tBHHMAgAAAAAMAAAQAAAAAAAAAAAAAAAAAIpn%2BGI3M9iYzRHRjANPUub%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLBNkruMRF4mD6EpKk02ov4L5hS5N6zHvxQk0CQ0x69h9C33HWnzMEktHUGJ0bkADJBfdPvHEocrbuIbRvGoOLvMEc%3D&product=jira&product=confluence';

const { make, leader, poster } = CutFilm;
const $ = (id) => document.getElementById(id);
const lerp = (a, b, k) => a + (b - a) * k;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const smooth = (x) => x * x * (3 - 2 * x);
const expo = (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
const expoInOut = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x < .5 ? Math.pow(2, 20 * x - 10) / 2 : (2 - Math.pow(2, -20 * x + 10)) / 2);
const seg2 = (x, [a, b]) => clamp01((x - a) / (b - a));
const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
// critically damped follower, so scroll-driven values glide instead of snapping
function follower(k = 9) { let v = null; return (target, dt) => { if (v == null) v = target; v += (target - v) * (1 - Math.exp(-k * dt)); return v; }; }
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

if (INSTALL) document.querySelectorAll('[data-install]').forEach((a) => { a.href = INSTALL; a.target = '_blank'; a.rel = 'noopener'; });

/* ============================== the film ============================== */
const F = demo.facts, LINES = demo.scripts;
let film = make(F, 'premiere', fitScenes(LINES.team, 'wren'));
const FILM_LEN = () => film.len;
const drawFilm = (c, t) => film.draw(c, t);

/* ============================== world + screen ============================== */
const world = createWorld($('world'));
const filmCanvas = $('film'), filmCtx = filmCanvas.getContext('2d');
const tiny = document.createElement('canvas'); tiny.width = 4; tiny.height = 2; const tinyCtx = tiny.getContext('2d', { willReadFrequently: true });
let screenRGB = [.92, .88, .8];
function sampleScreen() { tinyCtx.drawImage(filmCanvas, 0, 0, 4, 2); const d = tinyCtx.getImageData(0, 0, 4, 2).data; let r = 0, g = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; } const n = d.length / 4 * 255; screenRGB = [r / n, g / n, b / n]; }

// the film, letterboxed into the wide drive-in screen; the projectionist's leader first
function drawScreen(state, ambient = 1) {
  const W = filmCanvas.width, H = filmCanvas.height, c = filmCtx;
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
  if (state.mode === 'blank') {
    const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#f2eadb'); g.addColorStop(1, '#e2d6c1'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.fillStyle = `rgba(14,16,30,${(1 - ambient) * .86})`; c.fillRect(0, 0, W, H);
  } else {
    const fw = H * 16 / 9, ox = (W - fw) / 2;
    c.fillStyle = '#0b0a08'; c.fillRect(0, 0, W, H);
    c.translate(ox, 0); c.scale(fw / 1280, H / 720);
    if (state.mode === 'leader') leader(c, Math.min(2.999, state.t)); else drawFilm(c, state.t);
    c.setTransform(1, 0, 0, 1, 0, 0);
    if (state.flicker) { c.fillStyle = `rgba(255,248,235,${.04 + .04 * Math.sin(performance.now() * .09)})`; c.fillRect(0, 0, W, H); }
  }
  c.restore();
}

/* ============================== full-bleed film (crisp, at screen resolution) ============================== */
const full = $('full'), fullCtx = full.getContext('2d');
function sizeFull() { const d = Math.min(2, devicePixelRatio || 1); full.width = Math.round(innerWidth * d); full.height = Math.round(innerHeight * d); }
sizeFull();
// where the film sits once it fills the frame (CSS px): clear of the nav above and the scene strip below
let chromeH = 0;
function fitRect() {
  const portrait = innerWidth < innerHeight, top = portrait ? 0 : 66, bot = portrait ? innerHeight : innerHeight - chromeH - 4;
  const s = Math.min(innerWidth / 1280, (bot - top) / 720), w = 1280 * s, h = 720 * s;
  return { x: (innerWidth - w) / 2, y: portrait ? innerHeight * .36 - h / 2 : top + (bot - top - h) / 2, w, h };
}
function drawFull(t) {
  const W = full.width, H = full.height, d = W / innerWidth, r = fitRect(), c = fullCtx;
  const x = r.x * d, y = r.y * d, s = r.w * d / 1280;
  c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#0b0a08'; c.fillRect(0, 0, W, H);
  c.setTransform(s, 0, 0, s, x, y); drawFilm(c, t); c.setTransform(1, 0, 0, 1, 0, 0);
  // bleed: the film's own edges stretch out to the frame, so the picture fills the screen and nothing hides under the strip
  // (nearest-neighbour, so a stretched edge never picks up the dark fill next to it)
  const x0 = Math.ceil(x) + 1, x1 = Math.floor(x + r.w * d) - 2, y0 = Math.ceil(y) + 1, y1 = Math.floor(y + r.h * d) - 2;
  c.imageSmoothingEnabled = false;
  if (x0 > 1) { c.drawImage(full, x0, y0, 1, y1 - y0 + 1, 0, y0, x0, y1 - y0 + 1); c.drawImage(full, x1, y0, 1, y1 - y0 + 1, x1 + 1, y0, W - x1 - 1, y1 - y0 + 1); }
  if (y0 > 1) c.drawImage(full, 0, y0, W, 1, 0, 0, W, y0);
  if (y1 < H - 1) c.drawImage(full, 0, y1, W, 1, 0, y1 + 1, W, H - y1 - 1);
  c.imageSmoothingEnabled = true;
  // is the top of the picture light? then the nav goes dark to stay readable
  if ((frames & 7) === 0) { tinyCtx.drawImage(full, 0, 0, W, Math.round(60 * d), 0, 0, 4, 2); const p = tinyCtx.getImageData(0, 0, 4, 2).data; let l = 0; for (let i = 0; i < p.length; i += 4) l += p[i] * .3 + p[i + 1] * .59 + p[i + 2] * .11; filmLight = l / 8 > 150; }
}
let filmLight = false;

/* ============================== tonight card ============================== */
$('tnName').textContent = `${F.project} · ${F.name}`;
$('tnMeta').textContent = `${F.count} work items · ${F.crew.length} people`;
const posterCtx = $('poster').getContext('2d');
function paintSmall(ctx, w, h, t) { ctx.save(); ctx.setTransform(w / 1280, 0, 0, h / 720, 0, 0); drawFilm(ctx, t); ctx.restore(); }
const arcPath = $('arcDone'), arcLen = arcPath.getTotalLength(), sunDot = $('sun');
arcPath.style.strokeDasharray = arcLen;
function setArc(k) { const pt = arcPath.getPointAtLength(arcLen * k); sunDot.setAttribute('cx', pt.x); sunDot.setAttribute('cy', pt.y); arcPath.style.strokeDashoffset = arcLen * (1 - k); }
function clockAt(k) { const m = Math.round(lerp(19 * 60 + 4, 19 * 60 + 44, k)); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; }

/* ============================== scene strip: the film's seven scenes ============================== */
const strip = $('strip');
let sceneEls = [];
function buildStrip() {
  strip.innerHTML = '';
  sceneEls = film.scenes.map((s) => {
    const el = document.createElement('div'); el.className = 'scene';
    el.innerHTML = `<canvas width="256" height="144"></canvas><b>${s.name}</b><span class="fill"></span>`;
    strip.appendChild(el); paintSmall(el.querySelector('canvas').getContext('2d'), 256, 144, s.t0 + Math.min(2.4, s.d * .6)); return el;
  });
}

/* ============================== how it works ============================== */
const how = $('how'), stepEls = [...document.querySelectorAll('.step')];
const planes = [$('pj'), $('rv'), $('cf')];
const SCRIPT_LINES = LINES.customers.slice(0, 5);
const scriptEl = $('script'); SCRIPT_LINES.forEach((_, i) => scriptEl.insertAdjacentHTML('beforeend', `<li><em>${i + 1}</em><span></span></li>`)); const scriptLis = [...scriptEl.children];
const faceCols = ['#ff5b1f', '#579dff', '#4bce97', '#a28dff', '#f5cd47', '#ff8f73', '#9fd8ff', '#e9dfcd', '#7ee2b8'];
F.crew.forEach((p, i) => $('faces').insertAdjacentHTML('beforeend', `<i style="background:${faceCols[i % faceCols.length]}" title="${p.first}">${p.first[0]}</i>`));
const cfCtx = $('cfFilm').getContext('2d');
const toastCtx = document.querySelector('#toast canvas').getContext('2d');
let howP = 0; const fH = follower(6);
function frameHow(T, dt) {
  const k = fH(howP, dt);
  // a stack in depth: the current surface up front, the next waiting behind, the last settling back and away
  const raw = Math.max(0, Math.min(2.4, k * 2.6 - .1));
  // hold on each surface while its moment plays, then move on
  const idx = Math.min(2, Math.floor(raw)), fr = raw - idx; const a = idx >= 2 ? 2 : idx + expoInOut(Math.max(0, (fr - .58) / .42));
  const active = Math.round(a);
  stepEls.forEach((el, i) => { el.classList.toggle('on', i === active); const local = clamp01(a - i + .5); el.querySelector('.bar').style.height = `${(i < active ? 1 : i === active ? Math.min(1, local) : 0) * 100}%`; });
  planes.forEach((el, i) => {
    const d = i - a; let x, y, z, ry, rx, o, br;
    if (d >= 0) { const e = Math.min(d, 2.2); x = e * 150; y = -e * 70; z = -e * 340; ry = -10 - e * 6; rx = 4 + e * 2; o = 1 - Math.max(0, e - 1.6) * 1.5; br = 1 - Math.min(.45, e * .32); }
    else { const e = Math.min(-d, 1.2); const ee = expo(e); x = -ee * 160; y = ee * 260; z = -ee * 420; ry = -10 + ee * 8; rx = 4 + ee * 38; o = 1 - Math.min(1, e * 1.7); br = 1 - ee * .4; }
    el.style.transform = `translate3d(${x}px, ${y}px, ${z}px) rotateY(${ry}deg) rotateX(${rx}deg)`;
    el.style.opacity = Math.max(0, o); el.style.filter = br < .99 ? `brightness(${br})` : ''; el.style.zIndex = String(10 - Math.round(Math.abs(d) * 3));
  });
  // 1 · the release: the cursor glides to the button and presses it
  const c1 = clamp01((raw - .04) / .5);
  const cur = $('cur'), rel = $('rel');
  cur.style.left = `${lerp(320, 600, expo(Math.min(1, c1 / .7)))}px`; cur.style.top = `${lerp(300, 74, expo(Math.min(1, c1 / .7)))}px`;
  const pressed = c1 > .75; rel.classList.toggle('done', pressed); rel.textContent = pressed ? 'Released ✓' : 'Release'; rel.style.transform = c1 > .7 && c1 < .78 ? 'scale(.94)' : '';
  $('loz').textContent = pressed ? 'Released' : 'Unreleased'; $('loz').classList.toggle('green', pressed); $('toast').classList.toggle('on', c1 > .85);
  // 2 · Cut Director retells it, line by line
  const c2 = clamp01((raw - 1.02) / .5); const total = SCRIPT_LINES.reduce((s, l) => s + l.length, 0); let shown = Math.floor(c2 * total);
  scriptLis.forEach((li, i) => { const txt = SCRIPT_LINES[i]; const n = Math.max(0, Math.min(txt.length, shown)); shown -= txt.length; const sp = li.lastElementChild; if (sp.textContent.length !== n) sp.textContent = txt.slice(0, n); li.classList.toggle('typing', n > 0 && n < txt.length); });
  // 3 · the premiere page plays the film
  if (raw > 1.5) { cfCtx.setTransform(.5, 0, 0, .5, 0, 0); drawFilm(cfCtx, (T * .9) % FILM_LEN()); }
}

/* ============================== premiere wall: posters, drawn by Cut's own poster code ============================== */
const RELEASES = [
  ['Mobile', '4.2', 86, 11, '2 December', 'Mobile 4.2'], ['Payments', 'Q4 close', 141, 17, '4 December'], ['Design system', 'v5', 63, 6, '5 December'],
  ['Search', 'Faster', 151, 14, '9 December'], ['Tally Dev', '2.4', F.count, F.crew.length, '15 December'], ['Android', 'Offline', 74, 7, '11 December'],
  ['Admin', 'Audit log', 58, 5, '12 December'], ['Growth', 'Onboarding', 97, 9, '16 December'], ['Data', 'Pipelines 2', 122, 10, '18 December'], ['Support', 'Macros', 39, 4, '19 December'],
];
const track = $('track'); const N = RELEASES.length; const RADIUS = 1000; const STEP = 21;
const runtimes = ['0:31', '0:35', '0:29', '0:33', '0:34', '0:30', '0:28', '0:32', '0:34', '0:27'];
const cards = RELEASES.map(([project, name, count, people, date], i) => {
  const el = document.createElement('div'); el.className = 'card';
  el.innerHTML = `<div class="frame"><canvas width="500" height="750"></canvas><span class="spec"></span></div><div class="cap"><div><b>${project} ${name}</b><span>Premiered ${date.replace(/(\d+) (\w{3})\w*/, '$1 $2')}</span></div><em>${runtimes[i]}</em></div>`;
  track.appendChild(el);
  el._paint = () => poster(el.querySelector('canvas').getContext('2d'), { project, name, count, peopleCount: people, date, kind: 'release', released: true, ...(project === F.project ? { accent: F.accent, alt: F.alt, pbg: F.pbg, pfg: F.pfg } : paletteFor(project + name)) }, 500, 750, { runtime: runtimes[i] });
  return el;
});

/* ============================== ticket: tear the stub; the foil catches the light ============================== */
const stub = $('stub'), ticket = $('ticket');
let tear = 0, dragging = false, startX = 0, torn = false, moved = false;
function setTear(k) { stub.style.transform = `translate(${k * 40}px, ${k * 26}px) rotate(${k * 14}deg)`; stub.style.opacity = torn ? 1 - Math.min(1, (k - 1) * 2) : 1; }
ticket.addEventListener('pointerdown', (e) => { if (torn) return; dragging = true; moved = false; startX = e.clientX; ticket.setPointerCapture(e.pointerId); ticket.style.cursor = 'grabbing'; });
ticket.addEventListener('pointermove', (e) => {
  const r = ticket.getBoundingClientRect(); ticket.style.setProperty('--fx', `${100 - ((e.clientX - r.left) / r.width) * 100}%`);
  if (!dragging) return; tear = Math.max(0, Math.min(1.2, (e.clientX - startX) / 160)); if (tear > .05) moved = true; setTear(tear);
});
ticket.addEventListener('pointerup', () => {
  if (!dragging) return; dragging = false; ticket.style.cursor = 'grab';
  if (tear > .7) { torn = true; stub.style.transition = 'transform 1s cubic-bezier(.16,1,.3,1), opacity .8s'; setTear(3.2); if (INSTALL) setTimeout(() => window.open(INSTALL, '_blank', 'noopener'), 650); }
  else { stub.style.transition = 'transform .7s cubic-bezier(.22,1.2,.36,1)'; setTear(0); setTimeout(() => (stub.style.transition = ''), 700); }
  tear = 0;
});
stub.addEventListener('click', (e) => { if (moved || !INSTALL) e.preventDefault(); });

/* ============================== footer wordmark: the field at dawn inside the letters ============================== */
const giant = $('giant'), gctx = giant.getContext('2d');
function drawGiant() {
  const W = giant.width, Hh = giant.height; const src = $('world');
  gctx.clearRect(0, 0, W, Hh);
  gctx.font = '800 100px "Schibsted Grotesk"'; gctx.letterSpacing = '-6px'; const w100 = gctx.measureText('Cut').width; const fs = 100 * W / w100 * .99; gctx.font = `800 ${fs}px "Schibsted Grotesk"`; gctx.letterSpacing = `${-fs * .06}px`;
  const m = gctx.measureText('Cut'); const need = Math.ceil(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent + 6); if (Math.abs(giant.height - need) > 2) { giant.height = need; return; }
  const sh = src.width * Hh / W, sy = src.height * .63 - sh * .6; gctx.drawImage(src, 0, Math.max(0, sy), src.width, sh, 0, 0, W, Hh);
  gctx.globalCompositeOperation = 'destination-in'; gctx.textAlign = 'center'; gctx.textBaseline = 'alphabetic'; gctx.fillText('Cut', W / 2, m.actualBoundingBoxAscent + 3); gctx.globalCompositeOperation = 'source-over';
}

/* ============================== night sounds: crickets, the projector, a pad ============================== */
let audio = null;
function startAudio() {
  const ac = new (window.AudioContext || window.webkitAudioContext)(); const master = ac.createGain(); master.gain.value = 0; master.connect(ac.destination);
  master.gain.linearRampToValueAtTime(.9, ac.currentTime + 1.5);
  const noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const nd = noiseBuf.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const proj = ac.createBufferSource(); proj.buffer = noiseBuf; proj.loop = true; const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = .9;
  const flutter = ac.createGain(); flutter.gain.value = 0; const lfo = ac.createOscillator(); lfo.frequency.value = 24; const lfoGain = ac.createGain(); lfoGain.gain.value = .012; lfo.connect(lfoGain).connect(flutter.gain);
  const projOut = ac.createGain(); projOut.gain.value = 0; proj.connect(bp).connect(flutter).connect(projOut).connect(master); proj.start(); lfo.start();
  const crickets = ac.createGain(); crickets.gain.value = 0; crickets.connect(master);
  function chirp(at, pan) { const o = ac.createOscillator(); o.frequency.value = 4400 + Math.random() * 500; const g = ac.createGain(); g.gain.value = 0; const p = ac.createStereoPanner(); p.pan.value = pan; o.connect(g).connect(p).connect(crickets); for (let i = 0; i < 3; i++) { const s = at + i * .045; g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(.05, s + .008); g.gain.linearRampToValueAtTime(0, s + .03); } o.start(at); o.stop(at + .2); }
  const cricketTimer = setInterval(() => { if (ac.state !== 'running') return; const t = ac.currentTime; for (let i = 0; i < 3; i++) if (Math.random() < .7) chirp(t + Math.random() * .5, Math.random() * 1.6 - .8); }, 520);
  const score = ac.createGain(); score.gain.value = 0; const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; score.connect(lp).connect(master);
  [[220, 0], [277.18, 0], [329.63, 0], [440, -5]].forEach(([f, det]) => { const o = ac.createOscillator(); o.type = 'triangle'; o.frequency.value = f; o.detune.value = det; const g = ac.createGain(); g.gain.value = .045; o.connect(g).connect(score); o.start(); });
  audio = { ac, master, projOut, crickets, score, cricketTimer, flutter };
}
const soundBtn = $('sound');
function setSound(on) {
  if (on) { if (!audio) startAudio(); else audio.ac.resume(); } else if (audio) audio.ac.suspend();
  soundBtn.classList.toggle('on', on); soundBtn.setAttribute('aria-pressed', String(on)); $('soundLabel').textContent = on ? 'Sound on' : 'Sound off';
}
soundBtn.addEventListener('click', () => setSound(!(audio && audio.ac.state === 'running')));
function mixAudio(dusk, projector, filmOn) { if (!audio || audio.ac.state !== 'running') return; const t = audio.ac.currentTime; audio.crickets.gain.setTargetAtTime(.35 + .65 * smooth(Math.min(1, dusk * 1.2)) * (1 - filmOn * .7), t, .3); audio.projOut.gain.setTargetAtTime(projector * (1 - filmOn * .5), t, .2); audio.flutter.gain.setTargetAtTime(projector * .03, t, .2); audio.score.gain.setTargetAtTime(filmOn * .9, t, .4); }

/* ============================== the screening: the real player, with the narrator and the score ============================== */
const loops = new Set();
const loopFn = (fn) => { loops.add(fn); return () => loops.delete(fn); };
const ICON = { play: '<svg viewBox="0 0 16 16"><path d="M4 2.5v11l9-5.5z" fill="currentColor"/></svg>', pause: '<svg viewBox="0 0 16 16"><path d="M4 2.5h3v11H4zM9 2.5h3v11H9z" fill="currentColor"/></svg>' };
let P = null, shAud = 'team', nightWasOn = false;
const sh = $('screening');
function tick(st) { $('shPlay').innerHTML = st.mode === 'playing' || st.mode === 'leader' ? ICON.pause : ICON.play; $('shTime').textContent = `${fmt(st.t)} / ${fmt(P.film.len)}`; }
function openScreening() {
  sh.hidden = false; document.documentElement.classList.add('screeningOn');
  nightWasOn = !!(audio && audio.ac.state === 'running'); if (nightWasOn) setSound(false);
  Score.unlock();
  if (!P) P = createPlayer({ canvas: $('shFilm'), ambCanvas: $('shAmb'), caption: $('shCap'), cut: { ...F, score: 0 }, look: 'premiere', narrator: 'wren', lines: LINES[shAud], onTick: tick, onEnd: () => tick(P.st), loop: loopFn });
  tick(P.st); setTimeout(() => P.play(), 350);
}
function closeScreening() { if (P) P.stop(); sh.hidden = true; document.documentElement.classList.remove('screeningOn'); if (nightWasOn) setSound(true); }
$('watch').addEventListener('click', openScreening);
sh.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeScreening(); });
addEventListener('keydown', (e) => { if (sh.hidden) return; if (e.key === 'Escape') closeScreening(); if (e.key === ' ') { e.preventDefault(); P && P.toggle(); } });
$('shPlay').addEventListener('click', () => P && P.toggle());
$('shAud').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b || !P) return; shAud = b.dataset.a;
  [...$('shAud').children].forEach((x) => x.classList.toggle('on', x === b));
  P.setLines(LINES[shAud]); if (P.st.mode !== 'playing') P.play();
});
onVoices(() => { if (P && P.st.mode === 'idle') P.setNarrator('wren'); });

/* ============================== choreography ============================== */
const hero = $('hero'), camera = $('camera'), screenEl = $('screen'), copy = $('copy'), tonight = $('tonight'), cue = $('cue'), chrome = $('chrome'), cap = $('caption').firstElementChild;
const wall = $('wall'), admit = $('admit'), nav = $('nav');
// the screen at rest (before any push), and the height of the scene strip
let base = { cx: innerWidth / 2, cy: innerHeight * .555, h: innerWidth * .1 };
function measure() {
  const prev = camera.style.transform; camera.style.transform = 'none';
  const r = screenEl.getBoundingClientRect(); base = { cx: r.left + r.width / 2, cy: r.top + r.height / 2, h: r.height };
  camera.style.transform = prev; chromeH = chrome.offsetHeight;
}
let heroP = 0, wallP = 0, onAdmit = false;
const vis = { hero: true, how: false, wall: false, giant: false };
function readScroll() {
  const r = hero.getBoundingClientRect(); heroP = clamp01(-r.top / (hero.offsetHeight - innerHeight)); vis.hero = r.bottom > 0;
  const h = how.getBoundingClientRect(); howP = clamp01(-h.top / (how.offsetHeight - innerHeight)); vis.how = h.bottom > 0 && h.top < innerHeight;
  const w = wall.getBoundingClientRect(); wallP = clamp01(-w.top / (wall.offsetHeight - innerHeight)); vis.wall = w.bottom > 0 && w.top < innerHeight;
  const g = giant.getBoundingClientRect(); vis.giant = g.top < innerHeight && g.bottom > 0;
  const ad = admit.getBoundingClientRect(); onAdmit = ad.top < 40 && ad.bottom > 40;
}
addEventListener('scroll', readScroll, { passive: true });
$('toTop').addEventListener('click', (e) => { e.preventDefault(); scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' }); });

const PH = { dusk: [0, .26], leader: [.22, .31], push: [.3, .5], film: [.5, .95] };
const fP = follower(7), fW = follower(6);
let last = performance.now(), filmIdle = 0, frames = 0, wasFull = false;
window.__frames = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  if (document.hidden) return;
  for (const fn of loops) fn(dt);
  if (!sh.hidden) return; // the screening has the stage to itself
  const T = now / 1000;
  world.tune(dt);

  if (vis.hero) {
    const p = fP(heroP, dt);
    const duskK = .16 + .84 * smooth(seg2(p, PH.dusk));
    const leaderK = seg2(p, PH.leader), pushK = expoInOut(seg2(p, PH.push)), filmK = seg2(p, PH.film);
    let state;
    if (leaderK <= 0) state = { mode: 'blank' };
    else if (leaderK < 1) state = { mode: 'leader', t: leaderK * 3 };
    else if (pushK < 1) { filmIdle += dt; state = { mode: 'film', t: Math.min(3.2, filmIdle * .9), flicker: true }; }
    else state = { mode: 'film', t: filmK * (FILM_LEN() - .02), flicker: false };
    if (p < PH.leader[0]) filmIdle = 0;
    const fullK = smooth(seg2(p, [.46, .5]));
    // once the film fills the frame, the field and the small screen are hidden: skip them
    if (fullK < 1) {
      drawScreen(state, 1 - smooth(clamp01((duskK - .2) / .7)));
      if ((frames & 3) === 0) sampleScreen();
      const lightRGB = state.mode === 'blank' ? [.94, .88, .78].map((v) => v * (.2 + .8 * (1 - duskK))) : screenRGB;
      // the push ends with the screen's picture exactly where the full-frame film takes over: no jump at the hand-off
      const fr = fitRect(), k = fr.h / base.h;
      camera.style.transformOrigin = `${base.cx}px ${base.cy}px`;
      camera.style.transform = `translate3d(${(fr.x + fr.w / 2 - base.cx) * pushK}px, ${(fr.y + fr.h / 2 - base.cy) * pushK}px, 0) scale(${Math.pow(k, pushK)})`;
      const sr = screenEl.getBoundingClientRect();
      world.draw(T, duskK, smooth(Math.min(1, leaderK * 1.6)) * (1 - pushK * .6), { left: sr.left, right: sr.right, top: sr.top, bottom: sr.bottom }, lightRGB);
    }
    full.style.opacity = fullK; if (fullK > 0) drawFull(state.t || 0); else filmLight = false;
    if (fullK >= 1 !== wasFull) { wasFull = fullK >= 1; camera.style.visibility = wasFull ? 'hidden' : ''; }

    const out = smooth(seg2(p, [.02, .14]));
    copy.style.transform = `translate3d(0, ${-out * 60}px, 0)`; copy.style.opacity = 1 - out; copy.style.visibility = out >= 1 ? 'hidden' : '';
    tonight.style.transform = `translate3d(0, ${-smooth(seg2(p, [.12, .26])) * 40}px, 0)`; tonight.style.opacity = 1 - smooth(seg2(p, [.14, .27]));
    cue.style.opacity = 1 - smooth(seg2(p, [0, .04]));
    const sunK = smooth(seg2(p, PH.dusk)); setArc(Math.min(1, .08 + sunK * .92)); const ck = clockAt(sunK); if ($('clock').textContent !== ck) $('clock').textContent = ck;
    const showing = p > PH.leader[0]; tonight.classList.toggle('showing', showing); const ll = showing ? 'Now showing' : 'Doors open'; if ($('liveLabel').textContent !== ll) $('liveLabel').textContent = ll;

    const chromeK = smooth(seg2(p, [.48, .53])) * (1 - smooth(seg2(p, [.95, .99])));
    chrome.style.opacity = chromeK; chrome.style.transform = `translate3d(0, ${(1 - chromeK) * 20}px, 0)`;
    if (state.mode === 'film' && chromeK > 0) {
      const S = film.scenes; let i = 0; while (i < S.length - 1 && state.t >= S[i].t1) i++;
      const inScene = state.t - S[i].t0, txt = inScene > .15 && S[i].t1 - state.t > .3 ? LINES.team[i] : '';
      if (cap.textContent !== txt) cap.textContent = txt;
      cap.style.opacity = txt ? 1 : 0;
      sceneEls.forEach((el, k) => { el.classList.toggle('on', k === i); el.lastElementChild.style.width = `${clamp01((state.t - S[k].t0) / S[k].d) * 100}%`; });
    }
    mixAudio(duskK, smooth(Math.min(1, leaderK * 2)), filmK > 0 ? 1 : pushK);
  }

  if (vis.how) frameHow(T, dt);
  if (vis.wall) {
    const wk = fW(wallP, dt), focus = 1 + wk * (N - 3);
    cards.forEach((el, i) => {
      const a = (i - focus) * STEP; const hide = Math.abs(a) > 80;
      if (el._hidden !== hide) { el._hidden = hide; el.style.visibility = hide ? 'hidden' : 'visible'; }
      if (hide) return;
      el.style.transform = `rotateY(${-a}deg) translateZ(${-RADIUS}px)`; el.style.opacity = 1 - Math.max(0, (Math.abs(a) - 50) / 30);
      el.firstElementChild.lastElementChild.style.backgroundPosition = `${50 + a * 1.6}% 0`;
    });
  }
  // after the show: the field at dawn, inside the footer wordmark
  if (vis.giant && !vis.hero) { world.draw(T, .05, 0, { left: innerWidth * .4, right: innerWidth * .6, top: innerHeight * .5, bottom: innerHeight * .6 }, [.9, .85, .75]); if ((frames % 2) === 0) drawGiant(); }
  const navLight = onAdmit || (vis.hero && filmLight && heroP < .97); if (navLight !== nav._light) { nav._light = navLight; nav.classList.toggle('light', navLight); }
  frames++; window.__frames = frames;
}

function paintAll() {
  paintSmall(posterCtx, 248, 160, 1.6);
  paintSmall(toastCtx, 92, 52, 1.6);
  buildStrip();
  cards.forEach((el) => el._paint());
  $('tkRun').textContent = fmt(film.len);
}
document.fonts.ready.then(() => {
  // voices arrive late in some browsers: time the film to the narrator once they are known
  film = make(F, 'premiere', fitScenes(LINES.team, 'wren'));
  readScroll(); world.resize(); paintAll(); measure();
  document.body.classList.add('ready');
  requestAnimationFrame(frame);
  if (window.__setTime === undefined) drawGiant();
});
onVoices(() => { film = make(F, 'premiere', fitScenes(LINES.team, 'wren')); if (document.body.classList.contains('ready')) paintAll(); });
addEventListener('resize', () => { world.resize(); readScroll(); sizeFull(); measure(); });
