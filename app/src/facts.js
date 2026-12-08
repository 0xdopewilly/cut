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
const STOP = /^(the|a|an|for|to|of|and|or|with|on|in|into|onto|by|at|from|via|as|is|are|our|your|its|their|this|that|new|when|so|but)$/i;
const BREAK = /^(for|with|on|onto|in|into|to|from|by|via|across|using|when|so|because|after|before|without|and)$/i;
// a work item title shortened to be said out loud: cut at a natural break, never mid-phrase, never trailing off
export function phrase(summary, max = 56) {
  let s = tidy(summary, 1000);
  const bare = s.replace(/\s*\([^)]*\)\s*$/, ''); if (bare.length >= 8) s = bare; // "(web)" is noise when spoken
  if (s.length <= max) return s;
  const m = s.match(/^(.{8,}?)\s*(?: [-–—] |: |; | \(|, )/); // "Checkout v2 — new payments API" → "Checkout v2"
  if (m && m[1].length <= max) return m[1];
  let out = [];
  for (const w of s.split(' ')) { if ([...out, w].join(' ').length > max) break; out.push(w); }
  // "Cloud infrastructure upgrade for the regional…" → "Cloud infrastructure upgrade"
  for (let i = out.length - 1; i >= 3; i--) if (BREAK.test(out[i])) { out = out.slice(0, i); break; }
  while (out.length > 1 && STOP.test(out[out.length - 1])) out.pop();
  return out.join(' ').replace(/[,;:\-–—]$/, '');
}
const sentence = (s) => { s = s.replace(/…$/, ''); return /[.!?]$/.test(s) ? s : s + '.'; };
// Title Case Summaries Read Badly Mid-Sentence: turn them into sentence case, keeping acronyms and brand-style words (iOS, API, PayPal)
const keep = (w) => /^[A-Z0-9]{2,}s?$/.test(w) || /[a-z][A-Z]/.test(w) || /\d/.test(w);
// "plain" words: everyday words that are only capitalised by Title Case. Anything else (Salesforce, Apple Pay) keeps its capital
const COMMON = new Set(('a an the and or of to in on for with by at from as is are be it its your our their this that all any every each more less no not '
  + 'integrate migrate implement refactor handle investigate prevent display validate track cache retry notify ensure convert extend expose introduce rework bump '
  + 'generate schedule archive restore merge split limit block hide reset review approve reject edit save open close fetch parse render rotate '
  + 'add added adds allow allows app apps account accounts admin api audit auth authentication authorization auto automatic bank banks better big billing '
  + 'blank bug bugs build button calendar cart change changed chart charter chat checkout clean client clients cloud comment comments compliance connector '
  + 'create creates crash customer customers dark dashboard data database default delete deploy design desktop detect device devices disable document '
  + 'documents download easier email emails enable enabled error errors export exports face fast faster feature features file files filter filters fingerprint '
  + 'first fix fixed fixes flow form help identity image images improve improved improvement improvements infrastructure instant integration interface invite '
  + 'invoice invoices issue issues last legal let lets light link links list load loads login logout make makes menu message messages migration mobile modal '
  + 'mode move new next notification notifications offline old one onboarding optimize optimise order orders other page pages password patch pay payment '
  + 'payments payout payouts permission permissions plan plans platform portal price pricing problem product profile project projects query quick quicker '
  + 'rebuild recurring redesign reduce refresh release remove removed rename replace report reports request requests revisions role roles rollback screen '
  + 'search security send server service services set setting settings share show shows sign single size sizes slow small smarter sort speed start stop '
  + 'support sync table tablet tablets task tasks team teams template templates test tests theme themes ticket tickets two update updated updates upgrade '
  + 'upload user users version view views voice web work').split(' '));
const SMALL = new Set('a an the and or of to in on for with by at from as is are be it its into via vs per'.split(' '));
const plainWord = (w) => { if (/^[A-Z][a-z]+-[a-z]/.test(w)) return true; const b = w.toLowerCase().replace(/[^a-z-]/g, '').split('-')[0]; return COMMON.has(b) || COMMON.has(b.replace(/s$/, '')) || /(ing|ed|ion|ment|ness|ity|ly|er|ance|ence|ure)s?$/.test(b); };
export const lowerFirst = (s) => {
  const w = s.split(' ')[0];
  return /^[A-Z][a-z]/.test(w) && !/[A-Z]/.test(w.slice(1)) && plainWord(w) ? s[0].toLowerCase() + s.slice(1) : s;
};
export function sentenceCase(s) {
  const words = s.split(' '), caps = words.filter((w) => /^[A-Z]/.test(w)).length;
  // Title Case only if everyday words are capitalised too ("User Interface Revisions"), not when the capitals are names ("Pay with Apple Pay")
  // a capitalised word right after a name ("Apple Pay", "Google Cloud") belongs to that name and keeps its capital
  const capd = (w) => /^[A-Z][a-z]/.test(w);
  const named = []; words.forEach((w, i) => { named[i] = i > 0 && capd(w) && !SMALL.has(w.toLowerCase()) && capd(words[i - 1]) && (named[i - 1] || !plainWord(words[i - 1])); });
  const loose = (w, i) => i > 0 && capd(w) && !keep(w) && !named[i] && (SMALL.has(w.toLowerCase()) || plainWord(w));
  if (words.length < 2 || caps / words.length < .6 || !words.some(loose)) return s;
  return words.map((w, i) => (i === 0 ? (capd(w) && !keep(w) && plainWord(w) ? w[0] + w.slice(1).toLowerCase() : w) : loose(w, i) ? w.toLowerCase() : w)).join(' ');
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
  const sampled = counts.total != null && counts.total > issues.length; // people are known only from the sample
  const childCount = {}; for (const it of issues) if (it.parent) childCount[it.parent] = (childCount[it.parent] || 0) + 1;

  // distinct titles only: seeded and copied data often repeats a summary hundreds of times
  const seen = new Set(), ranked = [];
  for (const it of [...issues].sort((a, b) => weight(b, childCount) - weight(a, childCount))) {
    const t = tidy(it.summary, 1000).toLowerCase().replace(/\s*\([^)]*\)\s*$/, ''); if (!t || seen.has(t)) continue; seen.add(t); ranked.push(it);
  }
  const featureFirst = ranked.filter((it) => !isSub(it));
  const pool = featureFirst.length ? featureFirst : ranked;
  const big = pool[0] || null;
  const rest = pool.filter((it) => it !== big);
  // features first, then fixes; chores and bot work only if there is nothing else to show
  const chore = (it) => (it.assignee && it.assignee.bot) || CHORE.test(it.summary || '');
  // the big one gets its own scene, so its own parts are not highlights too (unless there is nothing else)
  const own = (it) => big && it.parent && it.parent === big.key;
  const order = (xs) => [...xs.filter((it) => !isBug(it) && !chore(it)), ...xs.filter((it) => isBug(it) && !chore(it)), ...xs.filter(chore)];
  const highlights = [...order(rest.filter((it) => !own(it))), ...order(rest.filter(own))].slice(0, 3);
  const all = [big, ...rest].filter(Boolean), items = all.slice(0, 6);

  // the people who made it: assignees, most work first; bots and integrations left out
  const tally = new Map();
  for (const it of issues) { const a = it.assignee; if (!a || a.bot || !a.name) continue; const p = tally.get(a.id) || { id: a.id, name: a.name, count: 0, avatar: a.avatar }; p.count++; tally.set(a.id, p); }
  const people = [...tally.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const firsts = {}; for (const p of people) { const f = p.name.split(/\s+/)[0]; firsts[f] = (firsts[f] || 0) + 1; }
  for (const p of people) { const parts = p.name.split(/\s+/), f = parts[0]; p.first = firsts[f] > 1 && parts[1] ? `${f} ${parts[1][0]}.` : f; }

  const releaseIso = version.releaseDate || (version.released ? new Date().toISOString().slice(0, 10) : null);
  const startIso = version.startDate || issues.map((i) => i.created).filter(Boolean).sort()[0] || null;
  const span = spanWords(startIso, releaseIso || new Date().toISOString());
  const rough = !version.released;
  // for a shipped version, bugs means bugs fixed; for one in production, bugs in scope
  const bugsFixed = counts.bugsDone ?? issues.filter((i) => isBug(i) && i.done).length;
  const bugsOpen = counts.bugs != null ? Math.max(0, counts.bugs - bugsFixed) : issues.filter((i) => isBug(i) && !i.done).length;
  const bugs = rough ? bugsFixed + bugsOpen : bugsFixed;
  const done = counts.done ?? issues.filter((i) => i.done).length;
  const days = startIso && releaseIso ? Math.max(1, Math.round((new Date(releaseIso) - new Date(startIso)) / 864e5)) : null;
  const weeks = days ? Math.max(1, Math.round(days / 7)) : null;

  // up to three numbers worth saying: only real ones, never the same one twice
  const stats = [];
  const add = (n, one, many) => { const label = n === 1 ? one : many; if (stats.length < 3 && n > 0 && !stats.some((x) => x[1] === label)) stats.push([n, label]); };
  const stories = issues.filter((i) => /story|feature|improvement/i.test(i.type || '')).length;
  const epics = issues.filter(isEpic).length;
  if (rough) {
    add(total - done, 'to go', 'to go'); add(done, 'done', 'done'); add(bugsOpen, 'bug to fix', 'bugs to fix'); add(bugsFixed, 'bug fixed', 'bugs fixed');
    add(epics, 'epic', 'epics'); if (!sampled) add(people.length, 'person', 'people');
  } else {
    add(bugsFixed, 'bug fixed', 'bugs fixed');
    if (counts.total == null) add(stories, 'story', 'stories'); // only when every item was read, not a sample
    if (days && days < 14) add(days, 'day', 'days'); else if (weeks) add(weeks, 'week', 'weeks');
    if (!sampled) add(people.length, 'person', 'people');
    if (done < total) add(done, 'done', 'done');
  }
  if (!stats.length) stats.push([total, total === 1 ? 'work item' : 'work items']);

  const browse = (k) => (siteUrl ? `${siteUrl}/browse/${k}` : null);
  return {
    id: String(version.id), kind, projectId: String(project.id), projectKey: project.key, project: project.name,
    name: version.name, released: !!version.released, releaseIso, date: longDate(releaseIso) || 'this week', short: shortDate(releaseIso),
    count: total, span, bugs, bugsFixed, bugsOpen, weeks, sampled,
    done,
    items: items.map((it) => ({ key: it.key, t: tidy(isBug(it) && !/^fix/i.test(it.summary) ? (!it.done ? 'Fix: ' : 'Fixed: ') + it.summary : it.summary, 60), type: it.type, done: !!it.done, url: browse(it.key) })),
    list: [...all.filter((it) => !chore(it)), ...all.filter(chore)].slice(0, 15).map((it) => ({ key: it.key, t: tidy(isBug(it) && !/^fix/i.test(it.summary) ? (!it.done ? 'Fix: ' : 'Fixed: ') + it.summary : it.summary, 60), type: it.type, done: !!it.done, url: browse(it.key) })),
    highlights: highlights.map((it) => ({ key: it.key, t: sentence(isBug(it) && !/^fix/i.test(it.summary) ? (!it.done ? 'Fixing: ' : 'Fixed: ') + lowerFirst(sentenceCase(phrase(it.summary, 48))) : sentenceCase(phrase(it.summary))) })),
    big: big ? { key: big.key, title: sentenceCase(phrase(big.summary)), card: tidy(big.summary, 30), status: big.status || (big.done ? 'Done' : ''), done: !!big.done, type: big.type } : null,
    stats,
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
