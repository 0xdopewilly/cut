/* What Cut remembers: one record per film, one settings record per project. */
import { kvs } from '@forge/kvs';

export const AUDIENCE_DEFAULT = 'team';
export const SETTINGS_DEFAULT = { auto: false, spaceId: '', spaceKey: '', spaceName: '', audience: 'team', narrator: 'wren', look: 'premiere', score: 0 };

const filmKey = (projectId, versionId) => `cut:${projectId}:${versionId}`;
const settingsKey = (projectId) => `settings:${projectId}`;

export async function getFilm(projectId, versionId) { return (await kvs.get(filmKey(projectId, versionId))) || null; }
export async function putFilm(film) { film.updated = new Date().toISOString(); await kvs.set(filmKey(film.facts.projectId, film.facts.id), film); return film; }

export async function getSettings(projectId) { return { ...SETTINGS_DEFAULT, ...((await kvs.get(settingsKey(projectId))) || {}) }; }
export async function putSettings(projectId, s) {
  const clean = { ...SETTINGS_DEFAULT };
  for (const k of Object.keys(SETTINGS_DEFAULT)) if (s[k] !== undefined && s[k] !== null) clean[k] = s[k];
  clean.auto = !!clean.auto && !!clean.spaceId; // auto-premiere needs somewhere to premiere
  await kvs.set(settingsKey(projectId), clean); return clean;
}
