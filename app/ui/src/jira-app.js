/* Jira project page: Showtimes (every film of the project) and the Screening room (one film). */
import { invoke, router, rovo, view } from '@forge/bridge';
import { CutFilm } from './film-engine.js';
import { createPlayer } from './player.js';
import { fitScenes, onVoices, NARRATORS } from './narrator.js';
import { Score } from './audio.js';
import { exportFilm, canExport, fileName } from './export.js';
import { paletteFor, longDate, shortDate } from '../../src/facts.js';
import { $, $$, esc, icon, loop, ambient, wireSeg, setSeg, segThumb, toast, tilt, AUD_LABEL, faceHTML, ago } from './ui.js';

const { make, poster, fmt, AV } = CutFilm;
const BY = { cut: 'Written by Cut from Jira', rovo: 'Written by Rovo', you: 'Edited by you' };

export async function call(name, payload = {}) {
  const r = await invoke(name, payload);
  if (!r || !r.ok) { const e = new Error((r && r.error) || 'Something went wrong.'); e.code = r && r.code; throw e; }
  return r.data;
}

function copy(text) {
  const done = () => toast('Link copied');
  if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).then(done, () => fallback());
  fallback();
  function fallback() { const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); done(); } catch { toast('Copy this link: ' + esc(text)); } t.remove(); }
}

export async function jiraApp(root, ctx) {
  const P = ctx.extension.project; // { id, key, type }
  const site = (ctx.siteUrl || '').replace(/\/$/, '');
  const [, appId, envId] = /extension\/([^/]+)\/([^/]+)\/static/.exec(ctx.localId || '') || [];
  const appPage = appId ? `${site}/jira/${P.type || 'software'}/projects/${P.key}/apps/${appId}/${envId}` : '';
  const settingsPage = appId ? `${site}/jira/${P.type || 'software'}/projects/${P.key}/settings/apps/${appId}/${envId}` : '';
  const rovoOn = await rovo.isEnabled().catch(() => false);

  root.innerHTML = `<div class="app" id="app">
    <section class="screen on" data-screen="showtimes"><div class="page" id="st"></div></section>
    <section class="screen room" data-screen="room"><div class="roomIn" id="rm"></div></section>
  </div>`;
  const app = $('#app');
  let screen = 'showtimes', data = null, heroStop = null, room = null;
  const films = {}; // versionId → film record
  const stale = (rec) => Date.now() - new Date(rec.updated).getTime() > 5 * 60e3;
  // what a viewer would notice: counts, people, highlights, the big one
  // what Jira says, not how Cut words it: work items (and whether they are done), people, the big one
  const sig = (rec) => rec ? JSON.stringify([rec.facts.count, rec.facts.done, (rec.facts.crew || []).map((p) => p.first), (rec.facts.items || []).map((x) => x.key + (x.done ? '+' : '-')), rec.facts.big && rec.facts.big.key]) : '';

  let history = null;
  try { history = await view.createHistory(); } catch { history = null; }

  function go(name) {
    screen = name;
    $$('.screen', app).forEach((s) => s.classList.toggle('on', s.dataset.screen === name));
    app.classList.toggle('lightsDown', name === 'room'); document.documentElement.classList.toggle('lightsDown', name === 'room');
    requestAnimationFrame(() => $$(`[data-screen="${name}"] .seg, [data-screen="${name}"] .tabs`).forEach(segThumb));
    window.scrollTo(0, 0);
  }

  /* ---------------- showtimes ---------------- */
  async function loadShowtimes() {
    const st = $('#st');
    st.innerHTML = skeleton();
    try { data = await call('showtimes'); }
    catch (e) { st.innerHTML = errorCard(e.message); return; }
    if (data.hero) films[data.hero.facts.id] = data.hero;
    renderShowtimes();
  }

  function cutOf(v) {
    // what a poster needs, from the film if there is one, otherwise from Jira's counts
    const rec = films[v.id], f = rec && rec.facts;
    if (f) return f;
    const pal = paletteFor(`${P.key}:${v.id}`), c = v.counts || {};
    return { project: data.project.name, name: v.name, kind: 'release', count: v.film ? v.film.count : c.total || 0, done: c.done || 0, people: [], released: v.released,
      peopleCount: v.film ? v.film.people : 0, date: longDate(v.releaseDate) || (v.released ? 'recently' : 'soon'), short: shortDate(v.releaseDate), releaseIso: v.releaseDate, ...pal };
  }

  function renderShowtimes() {
    const st = $('#st'), s = data.settings, latest = data.released[0] || data.upcoming.find((v) => v.id === data.heroId) || null, shipped = !!(latest && latest.released), recent = latest && latest.film && latest.film.made === 'auto' && latest.film.shippedAt && Date.now() - new Date(latest.film.shippedAt).getTime() < 864e5;
    st.innerHTML = `
      <header class="phead rise" style="--i:0">
        <div><div class="crumbs">${esc(data.project.name)}<span>/</span>Apps</div><h1 class="pt">Showtimes</h1></div>
        <div class="pact">
          <span class="chip ${s.auto ? '' : 'offc'}"><i></i>${s.auto ? 'Auto-premiere on' : 'Auto-premiere off'}</span>
          ${settingsPage ? `<button class="btn glass" data-act="settings">${icon('gear')}Settings</button>` : ''}
          ${rovoOn ? `<button class="btn primary" data-act="rovo">${icon('spark')}Ask Cut Director</button>` : ''}
        </div>
      </header>
      ${recent ? `<div class="banner rise" style="--i:1"><div class="spot">${icon('ship')}</div>
        <p><b>${esc(latest.name)} was released ${ago(latest.film.shippedAt)}.</b> <span>${latest.film.premiere ? 'Its film is made, and the premiere is live in Confluence.' : 'Its film is made and ready to watch.'}</span></p>
        <div class="x">${latest.film.premiere ? `<button class="btn glass sm" data-open="${esc(latest.film.premiere.url)}">Open premiere${icon('out')}</button>` : ''}<button class="close" data-act="dismiss" aria-label="Dismiss">${icon('x')}</button></div></div>` : ''}
      <div id="heroSlot"></div>
      ${data.upcoming.length ? `<div class="secH rise" style="--i:3"><h3>Coming soon</h3><span>Each one becomes a film the moment you press Release.</span></div><div class="soon rise" style="--i:4" id="soon"></div>` : ''}
      ${data.released.length > (shipped ? 1 : 0) ? `<div class="secH rise" style="--i:5"><h3>Back catalogue</h3><span>${data.released.length} ${data.released.length === 1 ? 'film' : 'films'}</span></div><div class="shelf rise" style="--i:6" id="shelf"></div>` : ''}
      <div class="trust rise" style="--i:7">${icon('shield')}Films are drawn in your browser from your Jira data, and premiere in your own Confluence.</div>`;
    // hero
    if (latest) hero(latest); else $('#heroSlot').innerHTML = emptyHero();
    // coming soon
    const soon = $('#soon');
    if (soon) data.upcoming.slice(0, 4).forEach((v) => {
      const c = cutOf(v), total = (v.counts && v.counts.total) ?? (v.film && v.film.count) ?? 0, done = (v.counts && v.counts.done) ?? (v.film && v.film.done) ?? 0, p = total ? Math.min(1, done / total) : 0;
      const days = v.releaseDate ? Math.round((new Date(v.releaseDate + 'T12:00:00Z') - Date.now()) / 864e5) : null;
      const ang = Math.PI * (1 - p), sx = 48 + 40 * Math.cos(ang), sy = 40 - 34 * Math.sin(ang);
      const el = document.createElement('article'); el.className = 'card soonCard';
      el.innerHTML = `<div class="pc"></div><div>
        <h4>${esc(v.name)}${v.releaseDate ? `<span class="chip">Due ${esc(shortDate(v.releaseDate))}</span>` : ''}</h4>
        <div class="sub">${total ? `${done.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} work items done` : 'No work items yet'}</div>
        <div class="arc"><svg viewBox="0 0 96 40"><path d="M8 40a40 34 0 0 1 80 0" fill="none" stroke="currentColor" stroke-opacity=".16" stroke-width="2" stroke-dasharray="2 4"/><path d="M8 40a40 34 0 0 1 80 0" fill="none" stroke="#ff5b1f" stroke-width="2" stroke-linecap="round" pathLength="1" stroke-dasharray="${p.toFixed(3)} 1"/><circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="5" fill="#ff5b1f"/><circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="10" fill="#ff5b1f" opacity=".18"/></svg>
          <div class="days">${days == null ? '<b>No date</b>set yet' : days > 0 ? `<b>${days} ${days === 1 ? 'day' : 'days'}</b>to premiere` : days === 0 ? '<b>Today</b>is release day' : `<b>${-days} ${days === -1 ? 'day' : 'days'}</b>overdue`}</div></div>
        <div class="bar"><i style="width:${(p * 100).toFixed(1)}%"></i></div>
        <div class="foot"><span class="num">${Math.round(p * 100)}% done</span>${total ? `<a class="link" href="#" data-room="${v.id}">Rough cut${icon('out')}</a>` : ''}</div></div>`;
      el.querySelector('.pc').appendChild(posterCanvas({ ...c, short: shortDate(v.releaseDate) }, 336, 504, { upcoming: true, progress: p }));
      soon.appendChild(el);
    });
    // back catalogue
    const shelf = $('#shelf');
    if (shelf) {
      data.released.slice(shipped ? 1 : 0, 11).forEach((v) => {
        const c = cutOf(v), d = document.createElement('div');
        d.innerHTML = `<div class="poster" data-room="${v.id}" role="button" tabindex="0" aria-label="Watch ${esc(v.name)}"></div><div class="cap"><b>${esc(data.project.name)} ${esc(v.name)}</b><span>${v.film ? 'Release film' : 'Ready to film'}${v.releaseDate ? ' · ' + esc(shortDate(v.releaseDate)) : ''}</span></div>`;
        d.querySelector('.poster').appendChild(posterCanvas(c, 400, 600, { rovo: v.film && v.film.written && v.film.written[v.film.audience] === 'rovo' }));
        shelf.appendChild(d);
      });
      tilt($$('.poster', shelf));
    }
  }

  function posterCanvas(c, w, h, o) { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; poster(cv.getContext('2d'), c, w, h, o); return cv; }

  async function hero(v) {
    const slot = $('#heroSlot');
    slot.innerHTML = `<div class="heroWrap rise" style="--i:2"><div class="amb"><canvas id="heroAmb" width="40" height="22"></canvas></div>
      <article class="hero"><div class="filmBox"><canvas class="film" id="heroFilm" width="1280" height="720"></canvas><div class="gloss"></div>
        <button class="bigplay" data-room="${v.id}" data-autoplay aria-label="Watch ${esc(v.name)}">${icon('play')}</button><span class="tc num" id="heroTc"></span></div>
        <div class="heroCopy" id="heroCopy"><div class="eyebrow"><span class="live"></span>${v.released ? 'Latest release' : 'Rough cut · in production'}</div><h2>${esc(data.project.name)} ${esc(v.name)}</h2>
          <div class="meta"><span>${icon('cal')}${v.released ? `Released ${esc(shortDate(v.releaseDate) || 'recently')}` : v.releaseDate ? `Due ${esc(shortDate(v.releaseDate))}` : 'No date yet'}</span></div><div class="quote shim">Making its film…<cite>&nbsp;</cite></div></div></article></div>`;
    let rec = films[v.id];
    if (!rec) {
      try { rec = films[v.id] = await call('film', { versionId: v.id }); }
      catch (e) { $('#heroCopy .quote').outerHTML = `<div class="quote">${esc(e.message)}</div>`; return; }
    } else if (stale(rec)) {
      call('film', { versionId: v.id }).then((fresh) => { const was = films[v.id]; films[v.id] = fresh; if (screen === 'showtimes' && sig(was) !== sig(fresh)) heroFill(v, fresh); }).catch(() => {});
    }
    heroFill(v, rec);
  }

  function heroFill(v, rec) {
    if (!$('#heroCopy')) return;
    const f = rec.facts, lines = rec.scripts[rec.audience], film = make(f, rec.look, fitScenes(lines, rec.narrator));
    $('#heroTc').textContent = fmt(film.len);
    $('#heroCopy').innerHTML = `<div class="eyebrow"><span class="live"></span>${rec.premiere && f.released ? 'Latest premiere' : f.released ? 'Latest release' : 'Rough cut · in production'}</div>
      <h2>${esc(f.project)} ${esc(f.name)}</h2>
      <div class="meta"><span>${icon('cal')}${f.released ? `Released ${esc(f.short || f.date)}` : f.releaseIso ? `Due ${esc(f.short)}` : 'No date yet'}</span><span>${icon('clock')}${fmt(film.len)}</span><span>${icon('ship')}${f.released ? `${f.count.toLocaleString('en-US')} work item${f.count === 1 ? '' : 's'}` : `${(f.done || 0).toLocaleString('en-US')} of ${f.count.toLocaleString('en-US')} done`}</span>${f.crew.length && !f.sampled ? `<span>${icon('people')}${f.crew.length} ${f.crew.length === 1 ? 'person' : 'people'}</span>` : ''}</div>
      <div class="quote">“${esc(lines[3])}”<cite>${BY[rec.written[rec.audience]] || BY.cut} for ${AUD_LABEL[rec.audience]}, read aloud in the film</cite></div>
      <div class="heroBtns"><button class="btn primary" data-room="${v.id}" data-autoplay>${icon('play')}${f.released ? 'Watch with sound' : 'Watch the rough cut'}</button>
        ${rec.premiere ? `<button class="btn onDark" data-open="${esc(rec.premiere.url)}">Premiere page${icon('out')}</button>` : `<button class="btn onDark" data-room="${v.id}">Open the film${icon('out')}</button>`}</div>
      ${f.crew.length ? `<div class="seen"><div class="faces">${f.crew.slice(0, 5).map((p, k) => faceHTML(p.first, k, AV)).join('')}</div><span>Made by <b>${esc(f.crew.slice(0, 2).map((p) => p.first).join(' and '))}</b>${f.sampled ? ' and the whole team' : f.crew.length > 2 ? ` and ${f.crew.length - 2} more` : ''}</span></div>` : ''}`;
    // the hero plays silently, on a loop, only while it can be seen
    const c = $('#heroFilm'), x = c.getContext('2d'), amb = ambient(c, $('#heroAmb'));
    let t = 1.2, visible = true;
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }); io.observe(c);
    if (heroStop) heroStop();
    const stop = loop((dt) => { if (screen !== 'showtimes' || !visible || document.hidden) return; t = (t + dt) % film.len; film.draw(x, t); amb(); });
    heroStop = () => { stop(); io.disconnect(); };
    film.draw(x, t); amb(true);
  }

  /* ---------------- screening room ---------------- */
  async function openRoom(versionId, { autoplay = false, push = true } = {}) {
    if (heroStop) { heroStop(); heroStop = null; }
    go('room');
    if (push && history) try { history.push(`/film/${versionId}`); } catch { /* not routable here */ }
    const rm = $('#rm');
    if (room) { room.destroy(); room = null; }
    rm.innerHTML = `<div class="roomTop"><button class="back" data-act="back">${icon('back')}Showtimes</button><div class="rtTitle"><b>Loading the film…</b><span>&nbsp;</span></div></div><div class="player load"><div class="spin"></div></div>`;
    let rec = films[versionId];
    if (!rec) {
      try { rec = films[versionId] = await call('film', { versionId, fast: true }); }
      catch (e) { rm.innerHTML = `<div class="roomTop"><button class="back" data-act="back">${icon('back')}Showtimes</button></div>` + errorCard(e.message, true); return; }
    }
    room = buildRoom(rm, rec);
    if (autoplay) setTimeout(() => room.play(), 450);
    if (stale(rec)) {
      const mine = room;
      call('film', { versionId }).then((fresh) => {
        const was = films[versionId]; films[versionId] = fresh;
        if (room !== mine || sig(was) === sig(fresh)) return;
        toast('Jira has moved on since this cut.', { label: 'Recut', run: () => openRoom(versionId, { push: false }) });
      }).catch(() => {});
    }
  }

  function buildRoom(rm, rec) {
    const f = rec.facts;
    let aud = rec.audience, lines = rec.scripts[aud].slice();
    rm.innerHTML = `
      <div class="roomTop rise" style="--i:0">
        <button class="back" data-act="back">${icon('back')}Showtimes</button>
        <div class="rtTitle"><b>${esc(f.project)} ${esc(f.name)}</b><span>${f.released ? 'Released ' + esc(f.short || f.date) : f.releaseIso ? 'Rough cut · due ' + esc(f.short) : 'Rough cut'} · ${f.count.toLocaleString('en-US')} work item${f.count === 1 ? '' : 's'}${f.crew.length && !f.sampled ? ` · ${f.crew.length} ${f.crew.length === 1 ? 'person' : 'people'}` : ''}</span></div>
        <div class="seg" id="aud"><span class="thumb"></span>${['team', 'customers', 'board'].map((a) => `<button data-a="${a}" class="${a === aud ? 'on' : ''}">For ${AUD_LABEL[a]}</button>`).join('')}</div>
      </div>
      <div class="roomGrid">
        <div class="stage rise" style="--i:1">
          <div class="amb"><canvas id="roomAmb" width="40" height="22"></canvas></div>
          <div class="player ui" id="player">
            <canvas id="roomFilm" width="1280" height="720"></canvas><div class="gloss"></div>
            <div class="capt"><span id="capt"></span></div>
            <div class="idle"><button class="bigplay" id="bigPlay" aria-label="Play">${icon('play')}</button><span>Play with sound · <span class="num" id="lenLbl"></span></span></div>
            <div class="ctrl">
              <button class="ib" id="pp" aria-label="Play or pause">${icon('play')}</button>
              <span class="time num" id="tlbl"></span>
              <div class="scrub" id="scrub"><div class="tr" id="trk"><div class="fill" id="fill"></div><div class="knob" id="knob"></div></div></div>
              <button class="ib" id="ccBtn" aria-label="Captions" title="Captions">${icon('cc')}</button>
              <button class="ib" id="vBtn" aria-label="Narration" title="Narration">${icon('voice')}</button>
              <button class="ib" id="mBtn" aria-label="Music" title="Music">${icon('note')}</button>
              ${document.fullscreenEnabled ? `<button class="ib" id="fsBtn" aria-label="Full screen">${icon('full')}</button>` : ''}
            </div>
          </div>
          <div class="strip" id="strip"></div>
          <div class="roomActs">
            <button class="btn primary" id="premiereBtn">${icon('page')}<span>${rec.premiere ? 'Update the premiere' : 'Premiere in Confluence'}</span></button>
            ${rec.premiere ? `<button class="btn onDark" data-open="${esc(rec.premiere.url)}">Open premiere${icon('out')}</button>` : ''}
            <button class="btn ghost" id="copyBtn">${icon('link')}Copy link</button>
            ${canExport() ? `<button class="btn ghost prog" id="mp4Btn">${icon('down')}<span>Download MP4</span></button>` : ''}
            <span class="note">${icon('shield')}Drawn on this computer</span>
          </div>
        </div>
        <aside class="rail card rise" style="--i:2">
          <div class="tabs" id="tabs"><span class="thumb"></span><button class="on" data-tab="script">Script</button><button data-tab="scenes">Scenes</button><button data-tab="credits">Credits</button></div>
          <div class="pane on" data-pane="script">
            <div class="by"><span class="rovo">${icon('spark')}</span><span id="byLbl"></span></div>
            <div class="lines" id="lines"></div>
            <div class="railFoot">${rovoOn ? `<button class="btn glass sm" id="rewrite">${icon('spark')}Rewrite with Rovo</button>` : ''}<button class="btn ghost sm" id="reset">Cut's own lines</button><span class="hint">Words change, the film fits them.</span></div>
          </div>
          <div class="pane" data-pane="scenes">
            ${f.big ? `<div class="pick"><div><div class="k">THE BIG ONE</div><b>${esc(f.big.key)} · ${esc(f.big.title)}</b></div>${(f.items.find((i) => i.key === f.big.key) || {}).url ? `<button class="btn glass sm" data-open="${esc(f.items.find((i) => i.key === f.big.key).url)}">Open${icon('out')}</button>` : ''}</div>` : ''}
            <div class="scl" id="scl"></div>
          </div>
          <div class="pane" data-pane="credits">
            <div class="by">${f.crew.length ? (f.sampled ? `People from a sample of ${f.name}'s ${f.count.toLocaleString('en-US')} work items, most work first. Bots are left out.` : `Everyone with work in ${esc(f.name)}, most work first. Bots are left out.`) : `No one is assigned to work in ${esc(f.name)} yet, so the film thanks the team.`}</div>
            <div class="ppl" id="ppl">${f.crew.map((p, k) => `<div class="pp">${faceHTML(p.first, k, AV)}<div><b>${esc(p.name)}</b><span>${p.count} work item${p.count === 1 ? '' : 's'}</span></div></div>`).join('')}</div>
          </div>
        </aside>
      </div>`;
    const player = $('#player', rm);
    const P = createPlayer({ canvas: $('#roomFilm', rm), ambCanvas: $('#roomAmb', rm), caption: $('#capt', rm), cut: { ...f, score: rec.score }, look: rec.look, narrator: rec.narrator, lines, onTick: tick, loop });
    let film = P.film;

    function strip() {
      film = P.film;
      $('#lenLbl', rm).textContent = fmt(film.len);
      const thumbs = film.scenes.map((s) => { const cv = document.createElement('canvas'); cv.width = 256; cv.height = 144; const x = cv.getContext('2d'); x.scale(.2, .2); film.draw(x, s.t0 + Math.min(2.4, s.d * .6)); return cv; });
      $('#strip', rm).innerHTML = ''; $('#scl', rm).innerHTML = '';
      film.scenes.forEach((s, i) => {
        const b = document.createElement('button'); b.className = 'sc'; b.innerHTML = `<b>${s.name}</b><span class="f"></span>`; b.prepend(thumbs[i]);
        b.onclick = () => { P.seek(s.t0 + .01); P.play(); }; $('#strip', rm).appendChild(b);
        const r = document.createElement('div'); r.className = 'scr';
        const tc = document.createElement('canvas'); tc.width = 128; tc.height = 72; tc.getContext('2d').drawImage(thumbs[i], 0, 0, 128, 72);
        r.innerHTML = `<span class="sn num">${i + 1}</span><span class="cv"></span><div><b>${s.name}</b><br><span>${fmt(s.t0)} · ${s.d.toFixed(1)} s</span></div>`;
        r.querySelector('.cv').replaceWith(tc); r.onclick = () => P.seek(s.t0 + .01); $('#scl', rm).appendChild(r);
      });
      $$('.tick', rm).forEach((k) => k.remove());
      film.scenes.slice(1).forEach((s) => { const k = document.createElement('i'); k.className = 'tick'; k.style.left = (s.t0 / film.len * 100) + '%'; $('#trk', rm).appendChild(k); });
    }
    function byLabel() { $('#byLbl', rm).textContent = `${BY[rec.written[aud]] || BY.cut} for ${AUD_LABEL[aud]} · click a line to edit`; $('#reset', rm).style.display = rec.written[aud] === 'cut' ? 'none' : ''; }
    function renderLines(typed) {
      $('#lines', rm).innerHTML = lines.map((t, j) => `<div class="ln ${typed ? 'typed' : ''}" style="--k:${j}"><time class="num">${fmt(film.scenes[j].t0)}</time><p contenteditable="true" spellcheck="true">${esc(t)}</p><span class="pr"><i></i></span></div>`).join('');
      $$('#lines .ln', rm).forEach((l, j) => {
        const p = $('p', l);
        l.addEventListener('click', (e) => { if (e.target === p && document.activeElement === p) return; P.seek(film.scenes[j].t0 + .01); });
        p.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); p.blur(); } if (e.key === 'Escape') { p.textContent = lines[j]; p.blur(); } });
        p.addEventListener('blur', () => { const t = p.textContent.replace(/\s+/g, ' ').trim(); if (!t) { p.textContent = lines[j]; return; } if (t !== lines[j]) saveLine(j, t); });
      });
      byLabel(); tick(P.st, film);
    }
    async function saveLine(j, t) {
      const next = lines.slice(); next[j] = t;
      try {
        const r = await call('saveScript', { versionId: f.id, audience: aud, lines: next });
        Object.assign(rec, r); films[f.id] = rec; lines = rec.scripts[aud].slice();
        P.setLines(lines); strip(); renderLines(false); toast('Line saved · the film refits to it');
      } catch (e) { toast(esc(e.message)); renderLines(false); }
    }
    function tick(st) {
      film = P.film; const k = st.t / film.len;
      $('#fill', rm).style.width = (k * 100) + '%'; $('#knob', rm).style.left = (k * 100) + '%';
      $('#tlbl', rm).textContent = `${fmt(st.t)} / ${fmt(film.len)}`;
      player.classList.toggle('playing', st.mode === 'playing' || st.mode === 'paused'); player.classList.toggle('leader', st.mode === 'leader');
      player.classList.toggle('holding', !!st.holding);
      if (st.mode !== 'playing') player.classList.add('ui');
      $('#pp', rm).innerHTML = icon(st.mode === 'playing' || st.mode === 'leader' ? 'pause' : 'play');
      const i = st.mode === 'leader' || st.mode === 'idle' ? -1 : P.sceneAt(st.t);
      $$('.sc', rm).forEach((b, j) => { b.classList.toggle('on', j === i); $('.f', b).style.width = j < i ? '100%' : j === i ? Math.min(100, (st.t - film.scenes[j].t0) / film.scenes[j].d * 100) + '%' : '0'; });
      $$('#lines .ln', rm).forEach((l, j) => { l.classList.toggle('on', j === i); if (j === i) $('.pr i', l).style.width = Math.min(100, (st.t - film.scenes[j].t0) / film.scenes[j].d * 100) + '%'; });
    }

    strip(); renderLines(false);
    const offVoices = onVoices(() => { if (P.st.mode === 'idle') { P.setNarrator(rec.narrator); strip(); renderLines(false); } });

    // controls
    $('#bigPlay', rm).onclick = () => P.play();
    $('#pp', rm).onclick = () => P.toggle();
    $('#roomFilm', rm).onclick = () => P.toggle();
    $('#ccBtn', rm).onclick = () => { player.classList.toggle('noCC'); $('#ccBtn', rm).classList.toggle('off'); };
    $('#vBtn', rm).onclick = () => { const on = !P.st.voice; P.setVoice(on); $('#vBtn', rm).classList.toggle('off', !on); };
    $('#mBtn', rm).onclick = () => { const on = !P.st.music; P.setMusic(on); $('#mBtn', rm).classList.toggle('off', !on); };
    if ($('#fsBtn', rm)) $('#fsBtn', rm).onclick = () => (document.fullscreenElement ? document.exitFullscreen() : player.requestFullscreen().catch(() => {}));
    const scrub = $('#scrub', rm); let drag = false;
    const at = (e) => { const r = $('#trk', rm).getBoundingClientRect(); P.seek(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * film.len); };
    scrub.addEventListener('pointerdown', (e) => { drag = true; scrub.setPointerCapture(e.pointerId); at(e); });
    scrub.addEventListener('pointermove', (e) => drag && at(e));
    scrub.addEventListener('pointerup', () => { drag = false; });
    let idleT; const wake = () => { player.classList.add('ui'); clearTimeout(idleT); idleT = setTimeout(() => P.st.mode === 'playing' && player.classList.remove('ui'), 2200); };
    player.addEventListener('pointermove', wake); player.addEventListener('pointerleave', () => P.st.mode === 'playing' && player.classList.remove('ui'));
    document.addEventListener('keydown', onKey);
    function onKey(e) { if (screen !== 'room' || e.target.isContentEditable || /input|select|textarea/i.test(e.target.tagName)) return; if (e.code === 'Space') { e.preventDefault(); P.toggle(); } }

    const tabs = $('#tabs', rm); wireSeg(tabs, (b) => $$('.pane', rm).forEach((p) => p.classList.toggle('on', p.dataset.pane === b.dataset.tab)));
    wireSeg($('#aud', rm), async (b) => {
      aud = b.dataset.a; lines = rec.scripts[aud].slice();
      $('#lines', rm).classList.add('busy');
      P.setLines(lines); strip();
      setTimeout(() => { $('#lines', rm).classList.remove('busy'); renderLines(true); }, 380);
      call('setStyle', { versionId: f.id, audience: aud }).then((r) => { Object.assign(rec, r); }).catch(() => {});
    });
    $('#reset', rm).onclick = async () => {
      try { const r = await call('resetScript', { versionId: f.id, audience: aud }); Object.assign(rec, r); lines = rec.scripts[aud].slice(); P.setLines(lines); strip(); renderLines(true); toast(`Back to Cut's lines for ${AUD_LABEL[aud]}`); }
      catch (e) { toast(esc(e.message)); }
    };
    if ($('#rewrite', rm)) $('#rewrite', rm).onclick = async () => {
      try {
        await rovo.open({ type: 'forge', agentName: 'Cut Director', agentKey: 'cut-director', prompt: `Rewrite the ${aud} script of the ${f.name} film in project ${f.projectKey}.` });
        watchForRovo();
      } catch (e) { toast('Rovo could not open here: ' + esc(e.message || e)); }
    };
    // Rovo saves through its own action; pick its lines up the moment they land
    let watchT = null;
    function watchForRovo() {
      clearInterval(watchT); const since = rec.updated; let n = 0;
      $('#byLbl', rm).textContent = 'Waiting for Rovo to save a new script…';
      watchT = setInterval(async () => {
        if (++n > 60 || screen !== 'room') { clearInterval(watchT); byLabel(); return; }
        try {
          const r = await call('film', { versionId: f.id });
          if (r.updated !== since && r.written) {
            clearInterval(watchT); Object.assign(rec, r); aud = r.audience; setSeg($('#aud', rm), (x) => x.dataset.a === aud);
            lines = rec.scripts[aud].slice(); $('#lines', rm).classList.add('busy'); P.setLines(lines); strip();
            setTimeout(() => { $('#lines', rm).classList.remove('busy'); renderLines(true); }, 500);
            toast(`<b>Rovo</b> wrote a new script for ${AUD_LABEL[aud]}`);
          }
        } catch { /* keep waiting */ }
      }, 4000);
    }
    $('#premiereBtn', rm).onclick = async function () {
      if (this.dataset.busy) return; this.dataset.busy = 1; const lbl = $('span', this), was = lbl.textContent; lbl.textContent = 'Premiering…';
      try {
        const r = await call('premiere', { versionId: f.id, audience: aud }); Object.assign(rec, r);
        lbl.textContent = 'Update the premiere';
        toast(`<b>Premiered</b> in Confluence`, { label: 'Open page', run: () => router.open(rec.premiere.url) });
        if (!$('[data-open]', $('.roomActs', rm))) this.insertAdjacentHTML('afterend', `<button class="btn onDark" data-open="${esc(rec.premiere.url)}">Open premiere${icon('out')}</button>`);
      } catch (e) {
        lbl.textContent = was;
        if (e.code === 'NO_SPACE' && settingsPage) toast('Choose a Confluence space for premieres first', { label: 'Settings', run: () => router.navigate(settingsPage) });
        else toast(esc(e.message), { bad: true, label: 'OK', run: () => {} });
      }
      delete this.dataset.busy;
    };
    $('#copyBtn', rm).onclick = () => copy(rec.premiere ? rec.premiere.url : appPage);
    // the film as a file for Slack, release notes or socials: made here, on this computer
    const mp4 = $('#mp4Btn', rm);
    if (mp4) mp4.onclick = async () => {
      if (mp4.classList.contains('busy')) return;
      if (P.st.mode === 'playing' || P.st.mode === 'leader') P.pause();
      const lbl = $('span', mp4); mp4.classList.add('busy');
      try {
        const { blob } = await exportFilm({ cut: { ...f, score: rec.score }, look: rec.look, narrator: rec.narrator, lines: lines.slice(),
          onProgress: (k) => { lbl.textContent = `Making the MP4 · ${Math.round(k * 100)}%`; mp4.style.setProperty('--k', k.toFixed(3)); } });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fileName(f, aud);
        document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 8000);
        toast(`Saved <b>${esc(a.download)}</b> · ${(blob.size / 1048576).toFixed(1)} MB, captions and music`);
      } catch (e) { toast(esc(e.message || String(e)), { bad: true, label: 'Try again', run: () => mp4.click() }); }
      finally { mp4.classList.remove('busy'); lbl.textContent = 'Download MP4'; mp4.style.removeProperty('--k'); }
    };

    return {
      play: () => P.play(),
      destroy() { P.stop(); clearInterval(watchT); document.removeEventListener('keydown', onKey); if (offVoices) offVoices(); },
    };
  }

  /* ---------------- shared ---------------- */
  app.addEventListener('click', (e) => {
    const r = e.target.closest('[data-room]'); if (r) { e.preventDefault(); Score.unlock(); openRoom(r.dataset.room, { autoplay: r.hasAttribute('data-autoplay') }); return; }
    const o = e.target.closest('[data-open]'); if (o) { e.preventDefault(); router.open(o.dataset.open); return; }
    const a = e.target.closest('[data-act]'); if (!a) return;
    const act = a.dataset.act;
    if (act === 'back') { if (room) { room.destroy(); room = null; } go('showtimes'); if (history) try { history.push('/'); } catch { /* fine */ } renderShowtimes(); }
    if (act === 'settings') router.navigate(settingsPage);
    if (act === 'dismiss') a.closest('.banner').remove();
    if (act === 'rovo') rovo.open({ type: 'forge', agentName: 'Cut Director', agentKey: 'cut-director', prompt: `Write the film script for the latest release of project ${P.key}.` }).catch(() => {});
    if (act === 'retry') loadShowtimes();
  });
  app.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.poster[data-room]')) { e.preventDefault(); e.target.click(); } });

  await loadShowtimes();
  // deep link: /film/<versionId>
  const path = history && history.location ? history.location.pathname : '';
  const m = /\/film\/(\d+)/.exec(path || '');
  if (m) openRoom(m[1], { push: false });
  if (history && history.listen) history.listen((loc) => {
    const mm = /\/film\/(\d+)/.exec(loc.pathname || '');
    if (mm && (!room || screen !== 'room')) openRoom(mm[1], { push: false });
    if (!mm && screen === 'room') { if (room) { room.destroy(); room = null; } go('showtimes'); renderShowtimes(); }
  });
}

function skeleton() {
  return `<header class="phead"><div><div class="crumbs sk w80">&nbsp;</div><h1 class="pt">Showtimes</h1></div></header>
    <div class="heroWrap"><article class="hero sk-hero"><div class="filmBox"><div class="spin"></div></div><div class="heroCopy"><div class="sk w60">&nbsp;</div><div class="sk w90 big">&nbsp;</div><div class="sk w70">&nbsp;</div></div></article></div>`;
}
function emptyHero() {
  return `<div class="card emptyHero rise" style="--i:2"><div class="eh-art"><svg viewBox="0 0 22 18"><use href="#i-logo"/></svg></div>
    <div><h2>No releases yet</h2><p>Create a version in <b>Releases</b> and give it work items. The moment you press <b>Release</b>, Cut makes its film, and premieres it in Confluence if you turn that on in Settings.</p></div></div>`;
}
function errorCard(msg, inRoom) {
  return `<div class="card errorCard"><b>Cut could not load ${inRoom ? 'this film' : 'your films'}</b><p>${esc(msg)}</p><button class="btn glass sm" data-act="${inRoom ? 'back' : 'retry'}">${inRoom ? 'Back to Showtimes' : 'Try again'}</button></div>`;
}
