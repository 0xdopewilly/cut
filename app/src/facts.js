/* Facts: a Jira version (or sprint) and its work items become the plain data a film is made of.
   Pure functions, no I/O, so they are tested without Jira. Everything said in a film comes from here:
   numbers are counted, never invented. */

const ACCENTS = [
  { accent: '#ff5b1f', alt: '#2684ff', pbg: '#0c0c0b', pfg: '#f4efe6' },
  { accent: '#2684ff', alt: '#ff5b1f', pbg: '#f4efe6', pfg: '#0c0c0b' },
  { accent: '#f5cd47', alt: '#ff5b1f', pbg: '#1a1712', pfg: '#f4efe6' },
  { accent: '#4bce97', alt: '#2684ff', pbg: '#0c0c0b', pfg: '#f4efe6' },
  { accent: '#a28dff', alt: '#ff5b1f', pbg: '#141218', pfg: '#f4efe6' },
];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

export const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
export function paletteFor(id) { return ACCENTS[hash(id) % ACCENTS.length]; }

export function longDate(iso) {
  if (!iso) return null; const d = new Date(iso.length === 10 ? iso + 'T12:00:00Z' : iso);
  return isNaN(d) ? null : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}
export function shortDate(iso) { const l = longDate(iso); return l ? l.replace(/^(\d+) (\w{3})\w*$/, '$1 $2') : null; }

// "six weeks", "three days", "two months" — said out loud, so words, not digits
export function spanWords(fromIso, toIso) {
  if (!fromIso || !toIso) return null;
  const days = Math.round((new Date(toIso) - new Date(fromIso)) / 864e5);
  if (!(days > 0)) return null;
  const w = (n, unit) => `${n <= 12 ? WORDS[n] : n} ${unit}${n === 1 ? '' : 's'}`;
  if (days < 14) return w(days, 'day');
  if (days < 70) return w(Math.round(days / 7), 'week');
  if (days < 730) return w(Math.round(days / 30.4), 'month');
  return w(Math.round(days / 365), 'year');
}
export function numberWords(n) { return n <= 12 ? WORDS[n] : String(n); }

// clean a work item title for the screen: tidy spaces, drop ticket noise, keep it short
export function tidy(summary, max = 64) {
  let s = String(summary || '').replace(/\s+/g, ' ').replace(/^\s*\[[^\]]{1,24}\]\s*/, '').trim();
  s = s.replace(/\s*[-–—:]+\s*$/, '');
  if (s.length > max) { s = s.slice(0, max); s = s.slice(0, Math.max(s.lastIndexOf(' '), max * .6)).replace(/[,;:\-–—]$/, '') + '…'; }
  return s;
}
const sentence = (s) => { s = s.replace(/…$/, ''); return /[.!?]$/.test(s) ? s : s + '.'; };
// Title Case Summaries Read Badly Mid-Sentence: turn them into sentence case, keeping acronyms and brand-style words (iOS, API, PayPal)
const keep = (w) => /^[A-Z0-9]{2,}s?$/.test(w) || /[a-z][A-Z]/.test(w) || /\d/.test(w);
export const lowerFirst = (s) => { const w = s.split(' ')[0]; return /^[A-Z][a-z]/.test(w) && !/[A-Z]/.test(w.slice(1)) ? s[0].toLowerCase() + s.slice(1) : s; };
export function sentenceCase(s) {
  const words = s.split(' '), caps = words.filter((w) => /^[A-Z]/.test(w)).length;
  if (words.length < 2 || caps / words.length < .6) return s;
  return words.map((w, i) => (keep(w) ? w : i === 0 ? w[0] + w.slice(1).toLowerCase() : w.toLowerCase())).join(' ');
}
const isBug = (it) => /bug|defect|incident|problem/i.test(it.type || '');
const isEpic = (it) => /epic/i.test(it.type || '');
const isSub = (it) => /sub-?task/i.test(it.type || '');
const CHORE = /\b(bump|upgrade dependenc\w*|chore|refactor|cleanup|clean up|typo|lint)\b/i;
const PRIORITY = { highest: 5, critical: 5, blocker: 5, high: 4, major: 4, medium: 3, low: 2, minor: 2, lowest: 1, trivial: 1 };

// how much a work item deserves the spotlight
function weight(it, childCount) {
  return (isEpic(it) ? 6 : 0) + (childCount[it.key] || 0) * 1.5 + (PRIORITY[(it.priority || '').toLowerCase()] || 2)
    + (it.done ? 2 : 0) + (isBug(it) ? -1 : 0) + (isSub(it) ? -3 : 0) + Math.min(2, (it.points || 0) / 4)
    + (/story|feature|improvement/i.test(it.type || '') ? 1 : 0) + (it.assignee && it.assignee.bot ? -4 : 0)
    + (CHORE.test(it.summary || '') ? -3 : 0);
}

/* issues: [{ key, summary, type, status, done, priority, assignee: { id, name, bot }, created, resolved, parent, points }]
   counts: { total, bugs, done } from approximate counts (big versions are sampled, counts are not) */
export function buildFacts({ project, version, issues, counts = {}, kind = 'release', siteUrl = '' }) {
  const total = counts.total ?? issues.length;
  const childCount = {}; for (const it of issues) if (it.parent) childCount[it.parent] = (childCount[it.parent] || 0) + 1;

  // distinct titles only: seeded and copied data often repeats a summary hundreds of times
  const seen = new Set(), ranked = [];
  for (const it of [...issues].sort((a, b) => weight(b, childCount) - weight(a, childCount))) {
    const t = tidy(it.summary).toLowerCase(); if (!t || seen.has(t)) continue; seen.add(t); ranked.push(it);
  }
  const featureFirst = ranked.filter((it) => !isSub(it));
  const pool = featureFirst.length ? featureFirst : ranked;
  const big = pool[0] || null;
  const rest = pool.filter((it) => it !== big);
  // features first, then fixes; chores and bot work only if there is nothing else to show
  const chore = (it) => (it.assignee && it.assignee.bot) || CHORE.test(it.summary || '');
  const highlights = [...rest.filter((it) => !isBug(it) && !chore(it)), ...rest.filter((it) => isBug(it) && !chore(it)), ...rest.filter(chore)].slice(0, 3);
  const items = [big, ...rest].filter(Boolean).slice(0, 6);

  // the people who made it: assignees, most work first; bots and integrations left out
  const tally = new Map();
  for (const it of issues) { const a = it.assignee; if (!a || a.bot || !a.name) continue; const p = tally.get(a.id) || { id: a.id, name: a.name, count: 0, avatar: a.avatar }; p.count++; tally.set(a.id, p); }
  const people = [...tally.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const firsts = {}; for (const p of people) { const f = p.name.split(/\s+/)[0]; firsts[f] = (firsts[f] || 0) + 1; }
  for (const p of people) { const parts = p.name.split(/\s+/), f = parts[0]; p.first = firsts[f] > 1 && parts[1] ? `${f} ${parts[1][0]}.` : f; }

  const releaseIso = version.releaseDate || (version.released ? new Date().toISOString().slice(0, 10) : null);
  const startIso = version.startDate || issues.map((i) => i.created).filter(Boolean).sort()[0] || null;
  const span = spanWords(startIso, releaseIso || new Date().toISOString());
  const bugs = counts.bugs ?? issues.filter(isBug).length;
  const weeks = startIso && releaseIso ? Math.max(1, Math.round((new Date(releaseIso) - new Date(startIso)) / 6048e5)) : null;

  // three numbers worth saying; only real ones
  const stats = [];
  if (bugs > 0) stats.push([bugs, bugs === 1 ? 'bug fixed' : 'bugs fixed']);
  const stories = issues.filter((i) => /story|feature|improvement/i.test(i.type || '')).length;
  if (stats.length < 3 && stories > 0 && counts.total == null) stats.push([stories, stories === 1 ? 'story' : 'stories']);
  if (weeks && stats.length < 3) stats.push(weeks < 2 && span && /day/.test(span) ? [Math.max(1, Math.round((new Date(releaseIso) - new Date(startIso)) / 864e5)), 'days'] : [weeks, weeks === 1 ? 'week' : 'weeks']);
  if (stats.length < 3) stats.push([people.length, people.length === 1 ? 'person' : 'people']);
  if (stats.length < 3 && counts.done != null) stats.push([counts.done, 'done']);
  while (stats.length < 3) stats.push([total, total === 1 ? 'work item' : 'work items']);

  const browse = (k) => (siteUrl ? `${siteUrl}/browse/${k}` : null);
  return {
    id: String(version.id), kind, projectId: String(project.id), projectKey: project.key, project: project.name,
    name: version.name, released: !!version.released, releaseIso, date: longDate(releaseIso) || 'this week', short: shortDate(releaseIso),
    count: total, span, bugs, weeks,
    done: counts.done ?? issues.filter((i) => i.done).length,
    items: items.map((it) => ({ key: it.key, t: tidy(isBug(it) && !/^fix/i.test(it.summary) ? 'Fixed: ' + it.summary : it.summary, 60), type: it.type, done: !!it.done, url: browse(it.key) })),
    highlights: highlights.map((it) => ({ key: it.key, t: sentence(isBug(it) && !/^fix/i.test(it.summary) ? 'Fixed: ' + lowerFirst(sentenceCase(tidy(it.summary, 40))) : sentenceCase(tidy(it.summary, 40))) })),
    big: big ? { key: big.key, title: sentenceCase(tidy(big.summary, 40)), card: tidy(big.summary, 30), status: big.status || (big.done ? 'Done' : ''), done: !!big.done, type: big.type } : null,
    stats: stats.slice(0, 3),
    people: people.slice(0, 14).map((p) => p.first),
    crew: people.map((p) => ({ id: p.id, name: p.name, first: p.first, count: p.count, avatar: p.avatar || null })),
    ...paletteFor(`${project.key}:${version.id}`),
  };
}

// progress for a version that has not shipped yet
export function progress(counts) {
  const total = counts.total || 0, done = counts.done || 0;
  return { total, done, progress: total ? done / total : 0 };
}
