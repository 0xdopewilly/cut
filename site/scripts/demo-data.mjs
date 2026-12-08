// Builds the site's demo film with Cut's own fact builder and script writer, from the same
// Tally Dev 2.4 release the demo site holds (see the seed), as it reads on release day.
import { writeFileSync } from 'node:fs';
import { buildFacts } from '../../app/src/facts.js';
import { writeScripts } from '../../app/src/writer.js';

const P = (id, name) => ({ id, name, bot: false });
const team = { Alana: P('u1', 'Alana Grant'), Kevin: P('u2', 'Kevin Campbell'), Max: P('u3', 'Max Taylor'), Ryan: P('u4', 'Ryan Lee'),
  Jennifer: P('u5', 'Jennifer Evans'), Cassi: P('u6', 'Cassi Owens'), Ada: P('u7', 'Ada Isadora'), Emma: P('u8', 'Emma Paris'), Mitch: P('u9', 'Mitch Davis'),
  bot: { id: 'b1', name: 'field-demo-bot', bot: true } };
const rows = [
  ['Instant payouts to your bank', 'Epic', 'Alana', 'Highest'],
  ['Payouts land in seconds for UK and EU banks', 'Story', 'Alana', 'High', 'TD-25'],
  ['Payout status timeline in the app', 'Story', 'Kevin', 'Medium', 'TD-25'],
  ['Fraud checks before a first payout', 'Story', 'Max', 'High', 'TD-25'],
  ['Ledger reconciliation for instant payouts', 'Task', 'Ryan', 'Medium', 'TD-25'],
  ['Pay invoices with Apple Pay and Google Pay', 'Story', 'Jennifer', 'High'],
  ['Recurring invoices on a schedule', 'Story', 'Cassi', 'High'],
  ['Search across invoices loads 3x faster', 'Story', 'Ada', 'High'],
  ['Dark mode for the mobile app', 'Story', 'Emma', 'Medium'],
  ['Invoice reminders by email and text', 'Story', 'Mitch', 'Medium'],
  ['Team roles: viewer, editor and admin', 'Story', 'Kevin', 'Medium'],
  ['Snap receipts with your phone camera', 'Story', 'Emma', 'Medium'],
  ['QuickBooks sync for paid invoices', 'Story', 'Max', 'Medium'],
  ['Multi-currency totals on the dashboard', 'Story', 'Ada', 'Low'],
  ['Late fees you can set per client', 'Story', 'Cassi', 'Low'],
  ['Reminder emails sent twice after a retry', 'Bug', 'Mitch', 'Highest'],
  ['PDF totals round the wrong way for yen', 'Bug', 'Ryan', 'High'],
  ['Payouts stuck on pending over weekends', 'Bug', 'Alana', 'High'],
  ['Dashboard chart is blank in Safari 17', 'Bug', 'Jennifer', 'Medium'],
  ['Client search misses names with accents', 'Bug', 'Ada', 'Medium'],
  ['Export to CSV drops the last row', 'Bug', 'Kevin', 'Low'],
  ['Load tests for payday traffic', 'Task', 'Max', 'Medium'],
  ['Accessibility pass on the checkout screens', 'Task', 'Jennifer', 'Medium'],
  ['Upgrade the Node runtime to 24', 'Task', 'Ryan', 'Low'],
  ['Bump PDF renderer dependency', 'Task', 'bot', 'Lowest'],
];
const issues = rows.map(([summary, type, who, priority, parent], i) => ({ key: `TD-${25 + i}`, summary, type, done: true, priority, assignee: team[who], parent, created: '2026-11-11' }));
const facts = buildFacts({ project: { id: '10190', key: 'TD', name: 'Tally Dev' }, version: { id: '10102', name: '2.4', released: true, releaseDate: '2026-12-15', startDate: '2026-11-11' }, issues });
const scripts = writeScripts(facts);
writeFileSync(new URL('../src/demo.json', import.meta.url), JSON.stringify({ facts, scripts }, null, 1));
console.log(facts.stats, '\n', scripts.team.join('\n '));
