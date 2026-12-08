/* Cut: a Jira release becomes a narrated film that premieres on a Confluence page.
   Entry points: the UI resolver, the version-released trigger, and the Rovo actions. */
import ResolverModule from '@forge/resolver';
import { getAppContext } from '@forge/api';
import { kvs, WhereConditions } from '@forge/kvs';
import * as jira from './jira.js';
import { spaces, premiere } from './confluence.js';
import { buildFacts } from './facts.js';
import { writeScripts, cleanLines, AUDIENCES } from './writer.js';
import { getFilm, putFilm, getSettings, putSettings } from './store.js';

const SAMPLE = 300;
const FRESH_MS = 5 * 60 * 1000;

/* ---------- films ---------- */

// read a version from Jira and write its film; lines someone wrote (a person or Rovo) are kept
async function build(who, versionId, prev, settings) {
  const v = await jira.version(who, versionId);
  const [p, site, sample] = await Promise.all([jira.project(who, v.projectId), jira.siteUrl(who), jira.issues(who, v, SAMPLE)]);
  // a full read counts itself; a sampled one gets real counts from Jira
  const counts = sample.sampled || sample.length >= SAMPLE ? await jira.counts(who, v) : {};
  const facts = buildFacts({ project: p, version: v, issues: sample, counts, kind: 'release', siteUrl: site });
  facts.projectType = p.type; facts.site = site;
  const scripts = writeScripts(facts), written = { team: 'cut', customers: 'cut', board: 'cut' };
  if (prev) for (const a of AUDIENCES) if (prev.written && prev.written[a] && prev.written[a] !== 'cut' && prev.scripts[a]) { scripts[a] = prev.scripts[a]; written[a] = prev.written[a]; }
  return {
    facts, scripts, written,
    audience: (prev && prev.audience) || settings.audience, narrator: (prev && prev.narrator) || settings.narrator,
    look: (prev && prev.look) || settings.look, score: prev && prev.score != null ? prev.score : settings.score,
    premiere: (prev && prev.premiere) || null, made: (prev && prev.made) || 'manual', shippedAt: (prev && prev.shippedAt) || null,
  };
}

async function film(who, projectId, versionId, { refresh = false, fast = false } = {}) {
  const prev = await getFilm(projectId, versionId);
  if (prev && fast) return prev; // the saved cut, at once; the page refreshes it in the background
  if (prev && !refresh && Date.now() - new Date(prev.updated).getTime() < FRESH_MS) return prev;
  const rec = await build(who, versionId, prev, await getSettings(projectId));
  if (rec.facts.projectId !== String(projectId)) throw new Error('That version belongs to another project.');
  return putFilm(rec);
}

const jiraVersionUrl = (f) => (f.site ? `${f.site}/projects/${f.projectKey}/versions/${f.id}` : '');
function appUrl(f) {
  const { appAri, environmentAri } = getAppContext();
  return f.site ? `${f.site}/jira/${f.projectType || 'software'}/projects/${f.projectKey}/apps/${appAri.appId}/${environmentAri.environmentId}` : '';
}

async function doPremiere(rec, audience) {
  const s = await getSettings(rec.facts.projectId);
  if (!s.spaceId) { const e = new Error('Choose a Confluence space for premieres first: Project settings → Cut.'); e.code = 'NO_SPACE'; throw e; }
  const a = AUDIENCES.includes(audience) ? audience : rec.audience;
  rec.premiere = await premiere({ rec, audience: a, spaceId: s.spaceId, jiraUrl: jiraVersionUrl(rec.facts) });
  rec.audience = a;
  return putFilm(rec);
}

// every film this project has, keyed by version
async function filmsOf(projectId) {
  const out = {}; let cursor;
  do {
    let q = kvs.query().where('key', WhereConditions.beginsWith(`cut:${projectId}:`)).limit(100);
    if (cursor) q = q.cursor(cursor);
    const { results, nextCursor } = await q.getMany();
    for (const r of results) out[r.value.facts.id] = r.value;
    cursor = nextCursor;
  } while (cursor);
  return out;
}

const summary = (rec) => rec && ({
  count: rec.facts.count, done: rec.facts.done, people: rec.facts.sampled ? null : rec.facts.crew.length, accent: rec.facts.accent, alt: rec.facts.alt, pbg: rec.facts.pbg, pfg: rec.facts.pfg,
  premiere: rec.premiere, audience: rec.audience, written: rec.written, made: rec.made, shippedAt: rec.shippedAt, updated: rec.updated,
});

// the project's showtimes: films out now, and versions still in production
async function showtimes(projectId) {
  const [project, vs, films, settings] = await Promise.all([jira.project('user', projectId), jira.versions('user', projectId), filmsOf(projectId), getSettings(projectId)]);
  const released = vs.filter((v) => v.released).sort((a, b) => (b.releaseDate || '').localeCompare(a.releaseDate || '') || Number(b.id) - Number(a.id)).slice(0, 12);
  const upcoming = vs.filter((v) => !v.released).sort((a, b) => (a.releaseDate || '9999').localeCompare(b.releaseDate || '9999')).slice(0, 6);
  // counts for versions that have no film yet, so their posters are honest too
  // (versions in production always get fresh counts: their progress moves every day)
  const need = [...released.slice(0, 8).filter((v) => !films[v.id]), ...upcoming.slice(0, 4)];
  const counted = await Promise.all(need.map(async (v) => [v.id, await jira.counts('user', v)]));
  const counts = Object.fromEntries(counted);
  const shape = (v) => ({ ...v, film: summary(films[v.id]), counts: counts[v.id] || null });
  // the latest film comes whole, so the page can play it without a second trip
  // no release yet (a fresh site): lead with the rough cut of the version furthest along
  const ratio = (v) => { const c = counts[v.id]; return c && c.total ? (c.done || 0) / c.total : -1; };
  const heroV = released[0] || upcoming.filter((v) => ratio(v) >= 0).sort((a, b) => ratio(b) - ratio(a))[0] || null;
  const hero = heroV ? films[heroV.id] || null : null;
  return { project, released: released.map(shape), upcoming: upcoming.map(shape), settings, hero, heroId: heroV ? heroV.id : null };
}

/* ---------- UI resolver ---------- */

// CommonJS default export, seen from strict ESM: the class sits on .default
const Resolver = ResolverModule.default || ResolverModule;
const resolver = new Resolver();
const projectOf = (req) => {
  const p = req.context.extension && req.context.extension.project;
  if (!p || !p.id) throw new Error('Open Cut from a Jira project.');
  return String(p.id);
};
const wrap = (fn) => async (req) => {
  try { return { ok: true, data: await fn(req) }; }
  catch (e) { console.error(e); return { ok: false, error: e.message || String(e), code: e.code || null }; }
};

resolver.define('showtimes', wrap(async (req) => showtimes(projectOf(req))));
resolver.define('film', wrap(async (req) => film('user', projectOf(req), String(req.payload.versionId), { refresh: !!req.payload.refresh, fast: !!req.payload.fast })));
resolver.define('saveScript', wrap(async (req) => {
  const { versionId, audience, lines } = req.payload, rec = await film('user', projectOf(req), String(versionId));
  if (!AUDIENCES.includes(audience)) throw new Error('Unknown audience.');
  rec.scripts[audience] = cleanLines(lines); rec.written[audience] = 'you';
  return putFilm(rec);
}));
resolver.define('resetScript', wrap(async (req) => {
  const { versionId, audience } = req.payload, rec = await film('user', projectOf(req), String(versionId));
  rec.scripts[audience] = writeScripts(rec.facts)[audience]; rec.written[audience] = 'cut';
  return putFilm(rec);
}));
resolver.define('setStyle', wrap(async (req) => {
  const { versionId, audience, narrator, look, score } = req.payload, rec = await film('user', projectOf(req), String(versionId));
  if (AUDIENCES.includes(audience)) rec.audience = audience;
  if (typeof narrator === 'string') rec.narrator = narrator;
  if (typeof look === 'string') rec.look = look;
  if (Number.isInteger(score)) rec.score = score;
  return putFilm(rec);
}));
resolver.define('premiere', wrap(async (req) => {
  const { versionId, audience } = req.payload;
  return doPremiere(await film('user', projectOf(req), String(versionId)), audience);
}));
resolver.define('settings', wrap(async (req) => {
  const projectId = projectOf(req);
  const [settings, admin, list] = await Promise.all([getSettings(projectId), jira.canAdmin(projectId), spaces().catch((e) => ({ error: e.message }))]);
  return { settings, admin, spaces: Array.isArray(list) ? list : [], spacesError: Array.isArray(list) ? null : list.error };
}));
resolver.define('saveSettings', wrap(async (req) => {
  const projectId = projectOf(req);
  if (!(await jira.canAdmin(projectId))) throw new Error('Only project admins can change Cut settings.');
  return putSettings(projectId, req.payload.settings || {});
}));

export const handler = resolver.getDefinitions();

/* ---------- the release trigger ---------- */

// a version is released: its film is made at once, and premiered if the project asked for that
export async function onRelease(event) {
  const v = event && event.version; if (!v || !v.id || !v.projectId) return;
  const projectId = String(v.projectId), settings = await getSettings(projectId);
  const rec = await build('app', String(v.id), await getFilm(projectId, String(v.id)), settings);
  rec.made = 'auto'; rec.shippedAt = new Date().toISOString(); await putFilm(rec);
  console.log(`release ${v.name} (${v.id}): film made, ${rec.facts.count} work items`);
  if (settings.auto && settings.spaceId) {
    try { const pg = await doPremiere(rec, settings.audience); console.log(`release ${v.name}: premiered on page ${pg && pg.premiere && pg.premiere.pageId}`); }
    catch (e) { console.error('auto-premiere failed', e.message); }
  }
}

/* ---------- Rovo actions (the Cut Director agent) ---------- */

async function findVersion(projectKey, ref) {
  if (!projectKey) throw new Error('Which project? Give its key, like CHK.');
  const p = await jira.project('user', String(projectKey).trim().toUpperCase());
  const vs = await jira.versions('user', p.id);
  if (!vs.length) throw new Error(`${p.name} has no versions yet.`);
  const r = String(ref || '').trim().toLowerCase();
  let v = r && vs.find((x) => x.id === r || x.name.toLowerCase() === r);
  if (!v && r && !/^(latest|last|newest|the latest)$/.test(r)) v = vs.find((x) => x.name.toLowerCase().includes(r));
  if (!v) v = vs.filter((x) => x.released).sort((a, b) => (b.releaseDate || '').localeCompare(a.releaseDate || ''))[0] || vs[vs.length - 1];
  return { p, v };
}

const actionError = (e) => ({ error: e.message || String(e) });

export async function listReleases(payload) {
  try {
    const key = payload.projectKey || (payload.context && payload.context.jira && payload.context.jira.projectKey);
    const p = await jira.project('user', String(key).trim().toUpperCase());
    const [vs, films] = await Promise.all([jira.versions('user', p.id), filmsOf(p.id)]);
    return {
      project: p.name, projectKey: p.key,
      versions: vs.map((v) => ({ id: v.id, name: v.name, released: v.released, releaseDate: v.releaseDate, hasFilm: !!films[v.id], premiere: films[v.id] && films[v.id].premiere ? films[v.id].premiere.url : null })),
    };
  } catch (e) { return actionError(e); }
}

export async function getReleaseFacts(payload) {
  try {
    const key = payload.projectKey || (payload.context && payload.context.jira && payload.context.jira.projectKey);
    const { p, v } = await findVersion(key, payload.version);
    const rec = await film('user', p.id, v.id, { refresh: true }), f = rec.facts;
    return {
      versionId: f.id, version: f.name, project: f.project, released: f.released, date: f.date, span: f.span,
      workItems: f.count, done: f.done, bugs: f.bugs,
      highlights: f.highlights.map((h) => h.t), bigOne: f.big ? f.big.title : null, numbersOnScreen: f.stats.map(([n, l]) => `${n} ${l}`),
      people: f.crew.map((c) => c.first), peopleCount: f.sampled ? null : f.crew.length,
      currentScripts: rec.scripts, writtenBy: rec.written,
      scenes: ['1 Title: names the release', '2 Shipped: how many work items, over how long', '3 Highlights: up to three, in this order', '4 The big one: the biggest change', '5 Numbers: say the numbers shown on screen', '6 Credits: thank the people', '7 Out now: the release name, out now (or coming soon)'],
    };
  } catch (e) { return actionError(e); }
}

const toLines = (script) => String(script || '').split(/\r?\n|\s*\|\s*/).map((l) => l.replace(/^\s*(\d+[.):]|[-*•])\s*/, '').trim()).filter(Boolean);

export async function saveFilmScript(payload) {
  try {
    const key = payload.projectKey || (payload.context && payload.context.jira && payload.context.jira.projectKey);
    const { p, v } = await findVersion(key, payload.version);
    const audience = AUDIENCES.includes(String(payload.audience || '').toLowerCase()) ? String(payload.audience).toLowerCase() : 'team';
    const lines = cleanLines(toLines(payload.script));
    const rec = await film('user', p.id, v.id);
    rec.scripts[audience] = lines; rec.written[audience] = 'rovo'; rec.audience = audience;
    await putFilm(rec);
    return { saved: true, version: v.name, audience, lines, watch: appUrl(rec.facts), note: 'The film now uses these lines. Watch it in the Cut tab of the project.' };
  } catch (e) { return actionError(e); }
}

export async function premiereFilm(payload) {
  try {
    const key = payload.projectKey || (payload.context && payload.context.jira && payload.context.jira.projectKey);
    const { p, v } = await findVersion(key, payload.version);
    const rec = await doPremiere(await film('user', p.id, v.id), String(payload.audience || '').toLowerCase());
    return { premiered: true, version: v.name, page: rec.premiere.url, audience: rec.premiere.audience };
  } catch (e) { return actionError(e); }
}

/* ---------- DEV ONLY (removed before production) ---------- */
import { makeDevCheck } from './devcheck.js';
export const devCheck = makeDevCheck({ build, getFilm, putFilm, getSettings, premiere, jiraVersionUrl });
