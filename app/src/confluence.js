/* Confluence: spaces to premiere in, and the premiere page itself. Pages are written as the app. */
import api, { route, getAppContext } from '@forge/api';
import { randomUUID } from 'node:crypto';
import { macroNode, filmPayload, pageDoc, pageTitle } from './page.js';

const MACRO_KEY = 'cut-film';

async function wiki(r, init) {
  const res = await api.asApp().requestConfluence(r, { headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, ...init });
  if (!res.ok) { const e = new Error(`Confluence ${res.status}: ${(await res.text()).slice(0, 300)}`); e.status = res.status; throw e; }
  return res.status === 204 ? null : res.json();
}

export async function spaces() {
  const out = []; let cursor = '';
  for (let i = 0; i < 5; i++) {
    const r = await wiki(cursor ? route`/wiki/api/v2/spaces?limit=100&status=current&cursor=${cursor}` : route`/wiki/api/v2/spaces?limit=100&status=current`);
    for (const s of r.results || []) if (s.type !== 'personal') out.push({ id: String(s.id), key: s.key, name: s.name });
    const next = r._links && r._links.next; if (!next) break;
    cursor = new URL(next, 'https://x').searchParams.get('cursor') || ''; if (!cursor) break;
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

function ids() {
  const c = getAppContext();
  return { appId: c.appAri.appId, envId: c.environmentAri.environmentId };
}

async function existing(pageId) {
  try { return await wiki(route`/wiki/api/v2/pages/${pageId}`); } catch (e) { if (e.status === 404) return null; throw e; }
}

// create the premiere page, or update it in place if this film already has one
export async function premiere({ rec, audience, spaceId, jiraUrl }) {
  const { appId, envId } = ids();
  const macro = macroNode({ appId, envId, macroKey: MACRO_KEY, localId: randomUUID(), film: filmPayload(rec, audience) });
  const body = { representation: 'atlas_doc_format', value: JSON.stringify(pageDoc({ rec, audience, macro, jiraUrl })) };
  let title = pageTitle(rec.facts);
  const prev = rec.premiere && rec.premiere.pageId && String(rec.premiere.spaceId) === String(spaceId) ? await existing(rec.premiere.pageId) : null;
  let page;
  if (prev && prev.status === 'current') {
    page = await wiki(route`/wiki/api/v2/pages/${prev.id}`, {
      method: 'PUT',
      body: JSON.stringify({ id: prev.id, status: 'current', title: prev.title, body, version: { number: prev.version.number + 1, message: 'New cut' } }),
    });
  } else {
    for (let n = 1; n <= 5; n++) {
      try { page = await wiki(route`/wiki/api/v2/pages`, { method: 'POST', body: JSON.stringify({ spaceId, status: 'current', title, body }) }); break; }
      catch (e) { if (e.status === 400 && /title/i.test(e.message) && n < 5) { title = `${pageTitle(rec.facts)} (${n + 1})`; continue; } throw e; }
    }
  }
  const base = (page._links && page._links.base) || '';
  const url = page._links && page._links.webui ? (base || (await siteBase())) + page._links.webui : '';
  return { pageId: String(page.id), spaceId: String(spaceId), url, title: page.title, audience, at: new Date().toISOString() };
}

async function siteBase() {
  try { const r = await api.asApp().requestJira(route`/rest/api/3/serverInfo`); const j = await r.json(); return j.baseUrl.replace(/\/$/, '') + '/wiki'; } catch { return ''; }
}
