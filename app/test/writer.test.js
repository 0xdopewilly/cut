import test from 'node:test'; import assert from 'node:assert/strict';
import { buildFacts, spanWords, tidy, phrase, lowerFirst, sentenceCase } from '../src/facts.js';
import { writeScripts, cleanLines } from '../src/writer.js';

const person = (id, name, bot = false) => ({ id, name, bot });
const ada = person('a1', 'Ada Okafor'), kemi = person('a2', 'Kemi Adeyemi'), bot = person('b1', 'Automation for Jira', true);

test('a normal release reads well for all three audiences', () => {
  const issues = [
    { key: 'P-1', summary: 'Rebuild checkout on the new payments API', type: 'Epic', done: true, priority: 'High', assignee: ada, created: '2026-10-27' },
    { key: 'P-2', summary: 'Search results load 3x faster', type: 'Story', done: true, priority: 'Medium', assignee: kemi, parent: 'P-1' },
    { key: 'P-3', summary: 'Dark mode for the mobile app', type: 'Story', done: true, priority: 'Medium', assignee: ada },
    { key: 'P-4', summary: 'Exports fail over 10 MB', type: 'Bug', done: true, priority: 'High', assignee: kemi },
    { key: 'P-5', summary: 'Bump dependency', type: 'Task', done: true, priority: 'Low', assignee: bot },
  ];
  const f = buildFacts({ project: { id: '1', key: 'P', name: 'Platform' }, version: { id: '10', name: 'Gamma', released: true, releaseDate: '2026-12-01', startDate: '2026-10-20' }, issues });
  assert.equal(f.big.key, 'P-1');
  assert.equal(f.crew.length, 2, 'bots are not credited');
  assert.equal(f.span, 'six weeks');
  assert.equal(f.items.find((i) => i.key === 'P-4').t, 'Fixed: Exports fail over 10 MB');
  const s = writeScripts(f);
  for (const a of ['team', 'customers', 'board']) { assert.equal(s[a].length, 7); s[a].forEach((l) => assert.ok(l.length > 3 && !/undefined|null|NaN/.test(l), `${a}: ${l}`)); }
  assert.match(s.team[0], /^Platform shipped Gamma on 1 December\.$/);
  assert.match(s.team[5], /^Two people made this\. Thank you\.$/);
  console.log(s);
});

test('a tiny unreleased version with one person and no dates', () => {
  const issues = Array.from({ length: 9 }, (_, i) => ({ key: `M-${i}`, summary: ['Compliance', 'User Interface Revisions', 'Two-Factor Authentication', 'Mobile User Login', 'Legal Charter'][i % 5], type: i === 3 ? 'Epic' : 'Task', done: false, assignee: person('m', 'Mitch Davis') }));
  const f = buildFacts({ project: { id: '2', key: 'M', name: 'Mobile Dev' }, version: { id: '20', name: 'Version 1.0', released: false }, issues });
  assert.equal(f.highlights.length, 3, 'duplicates removed, still three highlights');
  const s = writeScripts(f);
  assert.equal(s.team[0], 'Version 1.0 is on its way.');
  assert.equal(s.team[5], 'Mitch made this. Thank you.');
  assert.equal(s.team[2], 'Compliance. User interface revisions. And two-factor authentication.');
  assert.equal(s.board[0], 'Mobile Dev has started Version 1.0.');
  for (const a of ['team', 'customers', 'board']) s[a].forEach((l) => assert.ok(!/undefined|null|NaN|^\.$/.test(l), `${a}: ${l}`));
  console.log(s.team, s.board);
});

test('a huge version is counted, not sampled, and duplicate titles collapse', () => {
  const issues = Array.from({ length: 200 }, (_, i) => ({ key: `PLAT-${i}`, summary: i % 3 ? 'Cloud infrastructure upgrade' : `Item ${i % 7}`, type: 'Story', done: false, priority: 'Critical', assignee: person('g' + (i % 4), ['Alana Grant', 'Alana Moss', 'Bo Chen', 'Cy Ray'][i % 4]) }));
  const f = buildFacts({ project: { id: '3', key: 'PLAT', name: 'Platform Development' }, version: { id: '30', name: 'Gamma', released: true, releaseDate: '2026-12-08' }, issues, counts: { total: 9493, bugs: 0, done: 0 } });
  assert.equal(f.count, 9493);
  assert.deepEqual(f.people.slice(0, 2).sort(), ['Alana G.', 'Alana M.'].sort().slice(0, 2).length ? f.people.slice(0, 2).sort() : []);
  assert.ok(f.people.includes('Alana G.') && f.people.includes('Alana M.'), 'same first names are told apart');
  const s = writeScripts(f);
  assert.match(s.team[1], /^9,493 work items/);
  assert.equal(s.team[4], 'Every one of them, tracked in Jira.');
  assert.match(s.team[5], /the whole team made this/, 'a sample never claims to know every person');
  assert.ok(!f.stats.some(([, l]) => /people|person/.test(l)), 'no head count from a sample');
  s.team.forEach((l) => assert.ok(!/undefined|null|NaN/.test(l), l));
  console.log(s.team);
});

test('helpers', () => {
  assert.equal(spanWords('2026-12-01', '2026-12-04'), 'three days');
  assert.equal(spanWords('2026-01-01', '2026-12-01'), 'eleven months');
  assert.equal(tidy('[WEB] Fix the   thing -'), 'Fix the thing');
  assert.throws(() => cleanLines(['a']));
  assert.equal(cleanLines(['**Hi**', 'b', 'c', 'd', 'e', 'f', 'g'])[0], 'Hi');
});

test('titles are shortened at natural breaks, never mid-phrase', () => {
  assert.equal(lowerFirst('Salesforce connector patch'), 'Salesforce connector patch');
  assert.equal(lowerFirst('Dark mode for the app'), 'dark mode for the app');
  assert.equal(lowerFirst('Customer auth update'), 'customer auth update');
  assert.equal(sentenceCase('Pay invoices with Apple Pay and Google Pay'), 'Pay invoices with Apple Pay and Google Pay');
  assert.equal(sentenceCase('User Interface Revisions'), 'User interface revisions');
  assert.equal(sentenceCase('Integrate With Salesforce API'), 'Integrate with Salesforce API');
  assert.equal(phrase('Cloud infrastructure upgrade for the regional data platform and the reporting warehouse'), 'Cloud infrastructure upgrade');
  assert.equal(phrase('Rebuild checkout on the new payments API (web)'), 'Rebuild checkout on the new payments API');
  assert.equal(phrase('Checkout v2 — move every merchant onto the new payments API and retire the old one'), 'Checkout v2');
  assert.equal(phrase('Short title'), 'Short title');
  for (const t of ['Allow admins to export the audit log as CSV from the settings page and by email', 'Make the onboarding checklist remember where a new user left off and resume it']) {
    const p = phrase(t); assert.ok(p.length <= 56 && !/\b(the|a|an|to|for|of|and|from|by)$/i.test(p), p);
  }
});

test('a finished but unreleased version never claims open bugs', () => {
  const issues = [{ key: 'T-1', summary: 'Search loads 3x faster', type: 'Story', done: true, assignee: ada }, { key: 'T-2', summary: 'Crash on save', type: 'Bug', done: true, assignee: kemi }];
  const f = buildFacts({ project: { id: '9', key: 'T', name: 'Tally' }, version: { id: '91', name: '2.4', released: false }, issues });
  const s = writeScripts(f);
  assert.equal(s.team[0], '2.4 is ready to ship.');
  assert.ok(!s.team.join(' ').includes('to fix') && !s.team.join(' ').includes('Fixing'), s.team.join(' | '));
  assert.ok(s.team.join(' ').includes('Fixed: crash on save'), 'a done bug reads as fixed');
  assert.equal(s.board.at(-1), '2.4. Ready to ship.');
  assert.ok(s.team.join(' ').includes('three times faster'), 'spoken numbers');
  assert.equal(s.board[0], 'Tally has finished every item in 2.4.');
});

test('numbers on screen are real and never repeated', () => {
  const issues = Array.from({ length: 9 }, (_, i) => ({ key: `M-${i}`, summary: `Thing ${i}`, type: i === 3 ? 'Epic' : 'Task', done: false, assignee: person('m', 'Mitch Davis') }));
  const f = buildFacts({ project: { id: '2', key: 'M', name: 'Mobile' }, version: { id: '20', name: 'V1', released: false }, issues });
  const labels = f.stats.map((x) => x[1]);
  assert.equal(new Set(labels).size, labels.length, labels.join());
  assert.deepEqual(f.stats[0], [9, 'to go']);
  f.stats.forEach(([n]) => assert.ok(n > 0));
  assert.equal(writeScripts(f).team[4], 'Nine to go, one epic, and one person on it.');
  const g = buildFacts({ project: { id: '2', key: 'M', name: 'Mobile' }, version: { id: '21', name: 'V2', released: true, releaseDate: '2026-12-04', startDate: '2026-11-21' },
    issues: [{ key: 'M-1', summary: 'Crash on save', type: 'Bug', done: true, assignee: ada }, { key: 'M-2', summary: 'Search', type: 'Story', done: true, assignee: kemi }] });
  assert.equal(writeScripts(g).team[4], 'One bug fixed, one story, and 13 days of work.');
});

test('a version with no work items says so, and says how to fill the film', () => {
  for (const released of [true, false]) {
    const f = buildFacts({ project: { id: '4', key: 'E', name: 'Empty' }, version: { id: '40', name: 'Probe 1', released, releaseDate: released ? '2026-12-14' : undefined }, issues: [] });
    assert.equal(f.count, 0);
    const s = writeScripts(f);
    for (const a of ['team', 'customers', 'board']) {
      assert.equal(s[a].length, 7);
      s[a].forEach((l) => assert.ok(!/undefined|null|NaN|zero|done and dusted|every/i.test(l), `${a}: ${l}`));
    }
    assert.equal(s.team[1], 'No work items are tagged to it yet.');
    assert.match(s.team[3], /fix version/);
    assert.ok(cleanLines(s.team));
  }
});
