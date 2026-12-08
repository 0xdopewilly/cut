/* Jira project settings: where and how films premiere. Project admins edit; everyone else can read. */
import { CutFilm } from './film-engine.js';
import { NARRATORS, voiceFor, voiceLabel, onVoices } from './narrator.js';
import { Score } from './audio.js';
import { call } from './jira-app.js';
import { $, $$, esc, icon, loop, toast, AUD_LABEL } from './ui.js';

const { make } = CutFilm;
const LOOKS = [['premiere', 'Premiere', 'Ink, cream and signal orange'], ['daylight', 'Daylight', 'Navy and white, for wide rooms'], ['noir', 'Noir', 'Black and white, no colour']];
const PREVIEW_LINE = 'Platform shipped Gamma today. Three hundred and twelve work items, over six weeks.';
// a sample release, only to preview looks
const SAMPLE = {
  id: 's', kind: 'release', project: 'Your project', name: 'Gamma', released: true, date: '8 December', count: 312, span: 'six weeks', accent: '#ff5b1f', alt: '#2684ff',
  items: [{ key: 'CUT-12', t: 'Checkout rebuilt on the new payments API', done: true }, { key: 'CUT-9', t: 'Search results load 3x faster', done: true }, { key: 'CUT-31', t: 'Dark mode for the mobile app', done: true }],
  highlights: [{ key: 'CUT-9', t: 'Search is three times faster.' }], big: { key: 'CUT-12', title: 'Checkout, rebuilt', card: 'Checkout v2', status: 'Done', done: true },
  stats: [[41, 'bugs fixed'], [6, 'weeks'], [14, 'people']], people: ['Ada', 'Kemi', 'Tomás', 'Priya'], crew: [],
};

export async function settingsApp(root, ctx) {
  const project = ctx.extension.project;
  root.innerHTML = `<div class="app"><div class="page narrow" id="sp"><header class="phead"><div><div class="crumbs">${esc(project.key)}<span>/</span>Project settings</div><h1 class="pt">Cut</h1></div></header><div class="card set"><div class="spin"></div></div></div></div>`;
  let r;
  try { r = await call('settings'); }
  catch (e) { $('#sp .set').innerHTML = `<b>Cut could not load its settings</b><p class="muted">${esc(e.message)}</p>`; return; }
  let s = r.settings; const admin = r.admin, spaces = r.spaces;
  const dis = admin ? '' : 'disabled';
  const spaceName = () => (spaces.find((x) => x.id === s.spaceId) || {}).name || s.spaceName || 'choose a space';

  $('#sp').innerHTML = `
    <header class="phead rise" style="--i:0"><div><div class="crumbs">${esc(project.key)}<span>/</span>Project settings</div><h1 class="pt">Cut</h1></div>
      <div class="pact"><span class="chip ${admin ? '' : 'offc'}"><i></i>${admin ? 'You can edit these' : 'Read only · project admins can edit'}</span></div></header>
    <article class="card set rise" style="--i:1">
      <div class="setH"><div><h3>Auto-premiere</h3><p>When a version is released, Cut makes its film and premieres it on a Confluence page. No one has to press anything.</p></div>
        <button class="sw ${s.auto ? 'on' : ''}" id="auto" role="switch" aria-checked="${s.auto}" aria-label="Auto-premiere" ${dis}></button></div>
      <div class="flow">
        <div class="node"><em class="n1">${icon('rel')}</em><div>You press Release<small>Jira · ${esc(project.key)}</small></div></div>
        <div class="wire"><i></i></div>
        <div class="node"><em class="n2">${icon('spark')}</em><div>Cut writes the script<small>from the work in Jira</small></div></div>
        <div class="wire"><i></i></div>
        <div class="node"><em class="n3"><svg viewBox="0 0 22 18" class="lg"><use href="#i-logo"/></svg></em><div>The premiere goes live<small id="flowSpace">Confluence · ${esc(spaceName())}</small></div></div>
      </div>
      <div class="fields two">
        <div class="fld"><label for="space">Premiere in the space</label><div class="selw"><select id="space" ${dis}><option value="">Choose a space…</option>${spaces.map((x) => `<option value="${esc(x.id)}" ${x.id === s.spaceId ? 'selected' : ''}>${esc(x.name)} (${esc(x.key)})</option>`).join('')}</select>${icon('chev', 'ch')}</div></div>
        <div class="fld"><label for="aud">Narrated for</label><div class="selw"><select id="aud" ${dis}>${['team', 'customers', 'board'].map((a) => `<option value="${a}" ${a === s.audience ? 'selected' : ''}>${AUD_LABEL[a][0].toUpperCase() + AUD_LABEL[a].slice(1)}</option>`).join('')}</select>${icon('chev', 'ch')}</div></div>
      </div>
      ${r.spacesError ? `<p class="warn">${icon('info')}Cut cannot see your Confluence spaces yet. Install Cut in Confluence on this site too. (${esc(r.spacesError)})</p>` : !spaces.length ? `<p class="warn">${icon('info')}No Confluence spaces found. Create one, then come back.</p>` : ''}
      <p class="hint2">Each film can be rewritten for another audience, or by Rovo, in its Screening room.</p>
    </article>
    <article class="card set rise" style="--i:2">
      <div class="setH"><div><h3>Narrator</h3><p>Cut writes the words; your browser's English voice reads them. Press a narrator to hear a line.</p></div></div>
      <div class="voices" id="voices">${Object.entries(NARRATORS).map(([id, n]) => `<button class="voice ${id === s.narrator ? 'on' : ''}" data-v="${id}" ${dis}><span class="orb" style="background:${n.tint}"><i></i><i></i><i></i><i></i></span><div><b>${n.name}</b><span>${n.blurb}</span><small class="sys"></small></div><span class="pl">${icon('play')}</span></button>`).join('')}</div>
    </article>
    <article class="card set rise" style="--i:3">
      <div class="setH"><div><h3>Score</h3><p>Music under the narration, made live in the browser. It ducks when the voice speaks.</p></div></div>
      <div class="tracks" id="tracks">${Score.MOODS.map((m, k) => `<div class="trk ${k === s.score ? 'on' : ''}" data-k="${k}" role="button" tabindex="0"><span class="pl">${icon('play')}</span><div><b>${m.name}</b><span>${m.blurb}</span></div><div class="wave">${Array.from({ length: 44 }, (_, i) => `<i style="height:${Math.round(22 + 70 * Math.abs(Math.sin(i * (0.37 + k * .11)) * Math.sin(i * .09 + k)))}%"></i>`).join('')}</div><time class="num">live</time></div>`).join('')}</div>
    </article>
    <article class="card set rise" style="--i:4">
      <div class="setH"><div><h3>Look</h3><p>Colours for every film. Hover to preview.</p></div></div>
      <div class="looks" id="looks">${LOOKS.map(([id, n, d]) => `<button class="look ${id === s.look ? 'on' : ''}" data-look="${id}" ${dis}><div class="lk"><canvas width="512" height="288"></canvas></div><b>${n}</b><span>${d}</span></button>`).join('')}</div>
    </article>`;

  async function save(patch, msg) {
    if (!admin) return;
    const next = { ...s, ...patch };
    try { s = await call('saveSettings', { settings: next }); toast(msg || 'Saved'); sync(); }
    catch (e) { toast(esc(e.message)); sync(); }
  }
  function sync() {
    const a = $('#auto'); a.classList.toggle('on', !!s.auto); a.setAttribute('aria-checked', !!s.auto);
    $('#space').value = s.spaceId || ''; $('#aud').value = s.audience;
    $('#flowSpace').textContent = `Confluence · ${spaceName()}`;
  }
  $('#auto').onclick = () => {
    if (!s.spaceId && !s.auto) { toast('Choose a space first, then turn this on'); $('#space').focus(); return; }
    save({ auto: !s.auto }, !s.auto ? 'Auto-premiere is <b>on</b>' : 'Auto-premiere is off');
  };
  $('#space').onchange = (e) => { const sp = spaces.find((x) => x.id === e.target.value); save({ spaceId: e.target.value, spaceKey: sp ? sp.key : '', spaceName: sp ? sp.name : '', auto: e.target.value ? s.auto : false }, sp ? `Films premiere in <b>${esc(sp.name)}</b>` : 'No space chosen'); };
  $('#aud').onchange = (e) => save({ audience: e.target.value }, `New films are narrated for ${AUD_LABEL[e.target.value]}`);

  // narrators: show which English voice this computer will use, and let people hear it
  onVoices(() => $$('.voice').forEach((b) => { $('.sys', b).textContent = voiceLabel(voiceFor(b.dataset.v)); }));
  $$('.voice').forEach((b) => b.addEventListener('click', () => {
    $$('.voice').forEach((x) => { x.classList.toggle('on', x === b); x.classList.remove('talk'); });
    if ('speechSynthesis' in window) {
      speechSynthesis.cancel(); const v = voiceFor(b.dataset.v), u = new SpeechSynthesisUtterance(PREVIEW_LINE);
      if (v) { u.voice = v; u.lang = v.lang; } b.classList.add('talk'); u.onend = u.onerror = () => b.classList.remove('talk'); speechSynthesis.speak(u);
      setTimeout(() => b.classList.remove('talk'), 9000);
    }
    if (b.dataset.v !== s.narrator) save({ narrator: b.dataset.v }, `${NARRATORS[b.dataset.v].name} narrates new films`);
  }));
  $$('.trk').forEach((t) => t.addEventListener('click', () => {
    const k = +t.dataset.k; $$('.trk').forEach((x) => x.classList.toggle('on', x === t)); Score.preview(k);
    if (k !== s.score) save({ score: k }, `New films play ${Score.MOODS[k].name}`);
  }));
  $$('.look').forEach((b) => {
    const f = make(SAMPLE, b.dataset.look), cv = $('canvas', b), x = cv.getContext('2d'); x.scale(.4, .4);
    let t = 1.9, hover = false; f.draw(x, t);
    if (document.fonts) document.fonts.ready.then(() => f.draw(x, t));
    b.addEventListener('pointerenter', () => { hover = true; }); b.addEventListener('pointerleave', () => { hover = false; });
    b.addEventListener('click', () => { $$('.look').forEach((y) => y.classList.toggle('on', y === b)); if (b.dataset.look !== s.look) save({ look: b.dataset.look }, `New films use the ${b.querySelector('b').textContent} look`); });
    loop((dt) => { if (!hover) return; t = (t + dt * 1.5) % f.len; f.draw(x, t); });
  });
}
