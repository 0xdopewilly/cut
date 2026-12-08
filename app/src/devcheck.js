/* DEV ONLY: runs the film pipeline as the app for one version and reports what happened.
   Never deployed to production; guarded by a secret Forge variable. */
import api, { route } from '@forge/api';

export function makeDevCheck({ build, getFilm, putFilm, getSettings, premiere, jiraVersionUrl }) {
  return async function devCheck(req) {
    const q = req.queryParameters || {}, one = (k) => (q[k] && q[k][0]) || '';
    const json = (status, body) => ({ statusCode: status, headers: { 'Content-Type': ['application/json'] }, body: JSON.stringify(body, null, 1) });
    if (!process.env.DEV_CHECK_KEY || one('key') !== process.env.DEV_CHECK_KEY) return json(403, { error: 'no' });
    try {
      const versionId = one('version'), v = await (await api.asApp().requestJira(route`/rest/api/3/version/${versionId}`)).json();
      const projectId = String(v.projectId), prev = await getFilm(projectId, versionId);
      const rec = await build('app', versionId, prev, await getSettings(projectId));
      await putFilm(rec);
      const out = { facts: { ...rec.facts, crew: rec.facts.crew.length }, scripts: rec.scripts };
      if (one('space')) {
        const s = await (await api.asApp().requestConfluence(route`/wiki/api/v2/spaces?keys=${one('space')}`)).json();
        const spaceId = s.results && s.results[0] && s.results[0].id;
        if (!spaceId) return json(404, { ...out, error: 'space not found', s });
        rec.premiere = await premiere({ rec, audience: one('audience') || 'team', spaceId, jiraUrl: jiraVersionUrl(rec.facts) });
        await putFilm(rec); out.premiere = rec.premiere;
      }
      return json(200, out);
    } catch (e) { return json(500, { error: e.message, stack: String(e.stack).slice(0, 800) }); }
  };
}
