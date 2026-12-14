/* The writer: facts → seven narration lines, one per scene, for three audiences.
   Deterministic, so a release always gets a film the moment it ships, even with Rovo switched off.
   Rovo (the Cut Director agent) can rewrite any of these; its lines replace these ones. */
import { numberWords } from './facts.js';

export const AUDIENCES = ['team', 'customers', 'board'];

import { sentenceCase, lowerFirst } from './facts.js';
// mid-sentence: lower the first letter unless the first word is an acronym or a name-like word (iOS, API, Okta stays only if not sentence start)
const lower = (s) => lowerFirst(sentenceCase(s));
const strip = (s) => s.replace(/[.!?…]+$/, '');
const num = (n) => (n >= 1000 ? n.toLocaleString('en-US') : String(n));
const say = (n) => (n <= 12 ? numberWords(n) : num(n)); // small numbers read better as words
const cap = (x) => x[0].toUpperCase() + x.slice(1);

function listOf(parts, joiner = 'and') {
  const p = parts.filter(Boolean);
  if (p.length <= 1) return p[0] || '';
  return p.slice(0, -1).join(', ') + `, ${joiner} ` + p[p.length - 1];
}

export function writeScripts(f) {
  const h = f.highlights.map((x) => strip(x.t));
  const big = f.big ? strip(f.big.title) : null;
  const n = f.crew.length;
  const rough = !f.released, ready = rough && f.count > 0 && f.done >= f.count;
  const fixed = f.bugsFixed ?? (rough ? 0 : f.bugs), open = f.bugsOpen ?? (rough ? f.bugs : 0);
  const when = f.releaseIso === new Date().toISOString().slice(0, 10) ? 'today' : `on ${f.date}`;
  const over = f.span ? `, over ${f.span}` : '';
  const items = (w) => `${say(f.count)} ${w}${f.count === 1 ? '' : 's'}`;
  const Items = (w) => cap(items(w));
  const firsts = f.crew.slice(0, 2).map((p) => p.first);
  const who = f.sampled ? (n ? `${listOf([...firsts, 'the whole team'])} made this. Thank you.` : 'The team made this. Thank you.') : n === 0 ? 'The team made this.' : n === 1 ? `${f.crew[0].first} made this. Thank you.` : `${say(n)[0].toUpperCase() + say(n).slice(1)} people made this. Thank you.`;
  // the numbers scene shows f.stats; the line says the same numbers, so voice and picture agree
  function numbersLine() {
    const spoken = { 'weeks': 'weeks of work', 'week': 'week of work', 'days': 'days of work', 'day': 'day of work', 'people': 'people on it', 'person': 'person on it' };
    const real = f.stats.filter(([, l]) => !/^(work items?|people|person)$/.test(l));
    if (real.length) return cap(listOf(f.stats.map(([v, l]) => `${say(v)} ${spoken[l] || l}`))) + '.';
    if (rough) return f.done ? `${cap(say(f.done))} done, ${say(f.count - f.done)} to go.` : `Every one of them, planned and tracked.`;
    if (!f.done) return `Every one of them, tracked in Jira.`;
    return f.done < f.count ? `${cap(say(f.done))} of them done and dusted.` : `Every one of them, done.`;
  }
  // no work items tagged to the version: say so plainly, and say how to fill the film (the same for every audience)
  if (!f.count) {
    const lines = [
      rough ? `${f.name} is on its way.` : `${f.project} shipped ${f.name} ${when}.`,
      `No work items are tagged to it yet.`,
      `A quiet one, for now.`,
      `Give work items this fix version in Jira.`,
      `Cut writes them into the film.`,
      `The team made this.`,
      rough ? `${f.name}. Coming soon.` : `${f.name}. Out now.`,
    ];
    return { team: lines, customers: [...lines], board: [...lines] };
  }
  const highlightTeam = h.length ? h.map((x, i) => (i === h.length - 1 && h.length > 1 ? `And ${lower(x)}.` : `${sentenceCase(x)}.`)).join(' ') : rough ? `Work in progress, item by item.` : f.done >= f.count ? `Every item, done and dusted.` : `Item by item, it came together.`;

  const team = [
    ready ? `${f.name} is ready to ship.` : rough ? `${f.name} is on its way.` : `${f.project} shipped ${f.name} ${when}.`,
    `${Items('work item')}${over}.`,
    highlightTeam,
    big ? `And the big one: ${lower(big)}.` : `And everything in between.`,
    numbersLine(),
    who,
    rough ? `${f.name}. Coming soon.` : `${f.name}. Out now.`,
  ];
  const customers = [
    rough ? `${f.name} is almost here.` : `${f.name} is here.`,
    `${Items('improvement')}${f.span ? `, in ${f.span}` : ''}.`,
    h.length ? `${listOf(h.map((x, i) => (i ? lower(x) : sentenceCase(x))))}.` : `Lots of small things, done right.`,
    big ? `The biggest change: ${lower(big)}.` : `All of it, for you.`,
    !rough && fixed > 0 ? `${cap(say(fixed))} ${fixed === 1 ? 'fix' : 'fixes'}, so things just work.` : rough && fixed + open > 0 ? `${cap(say(fixed + open))} ${fixed + open === 1 ? 'fix' : 'fixes'} on the way.` : rough ? `Polished as it goes.` : `Polished, start to finish.`,
    f.sampled ? `Made by a team who care.` : n > 1 ? `Made by ${say(n)} people who care.` : n === 1 ? `Made with care by ${f.crew[0].first}.` : `Made with care.`,
    rough ? `${f.name}. Coming soon.` : `${f.name}. Available today.`,
  ];
  const board = [
    ready ? `${f.project} has finished every item in ${f.name}.` : rough ? (f.count && f.done / f.count >= .05 ? `${f.project} is ${Math.round(f.done / f.count * 100)} percent through ${f.name}.` : `${f.project} has started ${f.name}.`) : `${f.project} delivered ${f.name} ${when}.`,
    `${Items('item')} ${rough ? 'planned' : 'shipped'}${f.span ? ` in ${f.span}` : ''}.`,
    h.length ? `Highlights: ${listOf(h.map(lower))}.` : `Scope delivered as planned.`,
    big ? `Headline: ${lower(big)}.` : `No surprises.`,
    fixed > 0 && open > 0 ? `${cap(say(fixed))} ${fixed === 1 ? 'defect' : 'defects'} closed, ${say(open)} open.` : fixed > 0 ? `${cap(say(fixed))} ${fixed === 1 ? 'defect' : 'defects'} closed.` : open > 0 ? `${cap(say(open))} ${open === 1 ? 'defect' : 'defects'} in scope.` : rough ? `On track.` : `Quality held.`,
    f.sampled ? `Delivered by the team.` : n > 1 ? `A team of ${say(n)}.` : n === 1 ? `Delivered by ${f.crew[0].first}.` : `Delivered by the team.`,
    ready ? `${f.name}. Ready to ship.` : rough ? `${f.name}. In progress.` : `${f.name}. Shipped.`,
  ];
  const speak = (l) => l.replace(/\b(\d+)x\b/g, (m, n) => `${say(+n)} times`);
  return { team: team.map(speak), customers: customers.map(speak), board: board.map(speak) };
}

// what Rovo hands back must fit the film: seven short lines, plain text
export function cleanLines(lines) {
  const out = (lines || []).slice(0, 7).map((l) => String(l || '').replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 180));
  if (out.length !== 7 || out.some((l) => !l)) throw new Error('A film script needs exactly seven non-empty lines, one per scene.');
  return out;
}
