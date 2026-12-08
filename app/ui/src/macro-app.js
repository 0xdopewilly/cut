/* The Confluence macro: plays the film that travels in its own parameters. */
import { CutFilm } from './film-engine.js';
import { createPlayer } from './player.js';
import { onVoices } from './narrator.js';
import { Score } from './audio.js';
import { $, esc, icon, loop, AUD_LABEL } from './ui.js';

const { fmt } = CutFilm;

export function macroApp(root, ctx) {
  const cfg = (ctx.extension && ctx.extension.config) || {};
  let film = null;
  try { film = cfg.film ? JSON.parse(cfg.film) : null; } catch { film = null; }
  if (!film || !film.facts || !Array.isArray(film.lines)) {
    root.innerHTML = `<div class="app bare"><div class="macroEmpty"><span class="cutAv"><svg viewBox="0 0 22 18"><use href="#i-logo"/></svg></span><div><b>This Cut film has no reel yet</b><span>Premiere one from the Cut tab of a Jira project, and it plays here.</span></div></div></div>`;
    return;
  }
  const f = film.facts;
  root.innerHTML = `<div class="app bare"><div class="macroWrap">
    <div class="amb"><canvas id="macAmb" width="40" height="22"></canvas></div>
    <div class="macro">
      <div class="filmBox player mplayer ui" id="player"><canvas class="film" id="macFilm" width="1280" height="720"></canvas><div class="gloss"></div>
        <div class="capt"><span id="macCapt"></span></div>
        <div class="idle"><button class="bigplay" id="macPlay" aria-label="Play ${esc(f.name)}">${icon('play')}</button><span>Play with sound · <span class="num" id="lenLbl"></span></span></div>
        <div class="ctrl">
          <button class="ib" id="pp" aria-label="Play or pause">${icon('play')}</button>
          <span class="time num" id="tlbl"></span>
          <div class="scrub" id="scrub"><div class="tr" id="trk"><div class="fill" id="fill"></div><div class="knob" id="knob"></div></div></div>
          <button class="ib" id="ccBtn" aria-label="Captions">${icon('cc')}</button>
          <button class="ib" id="vBtn" aria-label="Narration">${icon('voice')}</button>
          <button class="ib" id="mBtn" aria-label="Music">${icon('note')}</button>
        </div>
      </div>
      <div class="mbar">
        <div class="t"><b>${esc(f.project)} ${esc(f.name)}</b><span id="mmeta">A release film · narrated for ${AUD_LABEL[film.audience] || 'the team'}${film.rovo ? ' · written with Rovo' : ''}</span></div>
        <div class="stub"><div class="adm"><div><small>ADMIT ONE</small><b class="num">${esc(f.short || f.date || '')}</b></div><span class="perf"></span><div class="admt">${f.released ? 'Out<br>now' : 'Coming<br>soon'}</div></div></div>
      </div>
    </div></div></div>`;
  const player = $('#player');
  const P = createPlayer({ canvas: $('#macFilm'), ambCanvas: $('#macAmb'), caption: $('#macCapt'), cut: { ...f, score: film.score }, look: film.look, narrator: film.narrator, lines: film.lines, onTick: tick, loop });
  function labels() { $('#lenLbl').textContent = fmt(P.film.len); }
  function tick(st) {
    const k = st.t / P.film.len;
    $('#fill').style.width = (k * 100) + '%'; $('#knob').style.left = (k * 100) + '%';
    $('#tlbl').textContent = `${fmt(st.t)} / ${fmt(P.film.len)}`;
    player.classList.toggle('playing', st.mode === 'playing' || st.mode === 'paused'); player.classList.toggle('leader', st.mode === 'leader');
    if (st.mode !== 'playing') player.classList.add('ui');
    $('#pp').innerHTML = icon(st.mode === 'playing' || st.mode === 'leader' ? 'pause' : 'play');
  }
  labels(); tick(P.st);
  onVoices(() => { if (P.st.mode === 'idle') { P.setNarrator(film.narrator); labels(); tick(P.st); } });
  $('#macPlay').onclick = () => { Score.unlock(); P.play(); };
  $('#pp').onclick = () => P.toggle();
  $('#macFilm').onclick = () => P.toggle();
  $('#ccBtn').onclick = () => { player.classList.toggle('noCC'); $('#ccBtn').classList.toggle('off'); };
  $('#vBtn').onclick = () => { const on = !P.st.voice; P.setVoice(on); $('#vBtn').classList.toggle('off', !on); };
  $('#mBtn').onclick = () => { const on = !P.st.music; P.setMusic(on); $('#mBtn').classList.toggle('off', !on); };
  const scrub = $('#scrub'); let drag = false;
  const at = (e) => { const r = $('#trk').getBoundingClientRect(); P.seek(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * P.film.len); };
  scrub.addEventListener('pointerdown', (e) => { drag = true; scrub.setPointerCapture(e.pointerId); at(e); });
  scrub.addEventListener('pointermove', (e) => drag && at(e));
  scrub.addEventListener('pointerup', () => { drag = false; });
  let idleT; const wake = () => { player.classList.add('ui'); clearTimeout(idleT); idleT = setTimeout(() => P.st.mode === 'playing' && player.classList.remove('ui'), 2200); };
  player.addEventListener('pointermove', wake); player.addEventListener('pointerleave', () => P.st.mode === 'playing' && player.classList.remove('ui'));
}
