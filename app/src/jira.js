/* Jira: versions, their work items, and honest counts.
   Reads run as the user where there is one (so a film never shows what its viewer cannot see),
   and as the app for the release trigger, where there is no user. */
import api, { route } from '@forge/api';

const as = (who) => (who === 'app' ? api.asApp() : api.asUser());

async function jira(who, r, init) {
  const res = await as(who).requestJira(r, { headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, ...init });
  if (!res.ok) { const e = new Error(`Jira ${res.status}: ${(await res.text()).slice(0, 300)}`); e.status = res.status; throw e; }
  return res.status === 204 ? null : res.json();
}

export async function siteUrl(who) {
  try { return (await jira(who, route`/rest/api/3/serverInfo`)).baseUrl.replace(/\/$/, ''); } catch { return ''; }
}

export async function project(who, idOrKey) {
  const p = await jira(who, route`/rest/api/3/project/${idOrKey}`);
  return { id: String(p.id), key: p.key, name: p.name, type: p.projectTypeKey || 'software' };
}

export async function versions(who, idOrKey) {
  const vs = await jira(who, route`/rest/api/3/project/${idOrKey}/versions`);
  return vs.filter((v) => !v.archived).map(shapeVersion);
}

export async function version(who, id) { return shapeVersion(await jira(who, route`/rest/api/3/version/${id}`)); }

const shapeVersion = (v) => ({
  id: String(v.id), projectId: String(v.projectId), name: v.name, description: v.description || '',
  released: !!v.released, releaseDate: v.releaseDate || null, startDate: v.startDate || null, overdue: !!v.overdue,
});

export async function count(who, jql) {
  try { return (await jira(who, route`/rest/api/3/search/approximate-count`, { method: 'POST', body: JSON.stringify({ jql }) })).count; }
  catch { return null; } // e.g. a project without a Bug type: no count, not an error
}

// total, done, every bug, and the bugs that are fixed
export async function counts(who, v) {
  const base = `fixVersion = ${Number(v.id)}`;
  const [total, done, bugs, bugsDone] = await Promise.all([
    count(who, base),
    count(who, `${base} AND statusCategory = Done`),
    count(who, `${base} AND issuetype = Bug`),
    count(who, `${base} AND issuetype = Bug AND statusCategory = Done`),
  ]);
  return { total, done, bugs, bugsDone };
}

const FIELDS = ['summary', 'issuetype', 'status', 'assignee', 'priority', 'created', 'resolutiondate', 'parent'];

// the most important work items first; big versions are sampled (their counts come from counts())
async function search(who, jql, limit) {
  const out = []; let nextPageToken;
  do {
    const page = await jira(who, route`/rest/api/3/search/jql`, { method: 'POST', body: JSON.stringify({ jql, fields: FIELDS, maxResults: 100, nextPageToken }) });
    for (const it of page.issues || []) out.push(shapeIssue(it));
    nextPageToken = page.isLast ? null : page.nextPageToken;
  } while (nextPageToken && out.length < limit);
  return out.slice(0, limit);
}
// a small version is read whole. A big one is sampled for variety: epics, the most important work,
// and the newest work (seeded and copied data repeats titles, so one ordering alone can show one title 300 times)
export async function issues(who, v, limit = 300) {
  const base = `fixVersion = ${Number(v.id)}`;
  const first = await search(who, `${base} ORDER BY priority DESC, updated DESC`, limit);
  if (first.length < limit) return first;
  const [epics, newest] = await Promise.all([
    search(who, `${base} AND issuetype = Epic ORDER BY updated DESC`, 50).catch(() => []),
    search(who, `${base} ORDER BY created DESC`, 100),
  ]);
  const seen = new Set(), out = [];
  for (const it of [...epics, ...first.slice(0, limit - 150), ...newest]) if (!seen.has(it.key)) { seen.add(it.key); out.push(it); }
  out.sampled = true;
  return out;
}

// bots and integrations: real ones are app accounts, but many sites run them as ordinary users
const BOT = /(^|[\s_-])bot($|[\s_-])|automation|bitbucket|github|gitlab|jenkins|integration|service account|\bci\b/i;
const isBot = (a) => a.accountType === 'app' || BOT.test(a.displayName || '');
function shapeIssue(it) {
  const f = it.fields || {}, a = f.assignee;
  return {
    key: it.key, summary: f.summary || '', type: f.issuetype ? f.issuetype.name : '', status: f.status ? f.status.name : '',
    done: !!(f.status && f.status.statusCategory && f.status.statusCategory.key === 'done'),
    priority: f.priority ? f.priority.name : '', created: f.created ? f.created.slice(0, 10) : null, resolved: f.resolutiondate || null,
    parent: f.parent ? f.parent.key : null,
    assignee: a ? { id: a.accountId, name: a.displayName, bot: isBot(a), avatar: a.avatarUrls ? a.avatarUrls['48x48'] : null } : null,
  };
}

// can the current user administer this project? (settings are for project admins)
export async function canAdmin(projectId) {
  try {
    // project admins, and Jira admins (who can open every project's settings)
    const r = await jira('user', route`/rest/api/3/mypermissions?projectId=${projectId}&permissions=ADMINISTER_PROJECTS,ADMINISTER`);
    const has = (k) => !!(r.permissions && r.permissions[k] && r.permissions[k].havePermission);
    return has('ADMINISTER_PROJECTS') || has('ADMINISTER');
  } catch { return false; }
}
