/* The premiere page: a Confluence page with the film at the top and, under it, everything the film
   says in plain text (what shipped, the numbers, who made it, the script), so it reads without sound.
   Pure: builds ADF only. */

const text = (t, marks) => (marks ? { type: 'text', text: t, marks } : { type: 'text', text: t });
const para = (...content) => ({ type: 'paragraph', content: content.filter(Boolean) });
const heading = (t, level = 2) => ({ type: 'heading', attrs: { level }, content: [text(t)] });
const link = (t, href) => (href ? text(t, [{ type: 'link', attrs: { href } }]) : text(t));
const bullets = (items) => ({ type: 'bulletList', content: items.map((c) => ({ type: 'listItem', content: [para(...c)] })) });
const ordered = (items) => ({ type: 'orderedList', attrs: { order: 1 }, content: items.map((t) => ({ type: 'listItem', content: [para(text(t))] })) });
const cell = (t, header) => ({ type: header ? 'tableHeader' : 'tableCell', attrs: {}, content: [para(text(t))] });

// the film travels inside the macro's own parameters, so the page needs nothing else to play it
export function macroNode({ appId, envId, macroKey, localId, film }) {
  const extensionKey = `${appId}/${envId}/static/${macroKey}`;
  return {
    type: 'extension',
    attrs: {
      layout: 'full-width', extensionType: 'com.atlassian.ecosystem', extensionKey, text: 'Cut film',
      parameters: { localId, extensionId: `ari:cloud:ecosystem::extension/${extensionKey}`, extensionTitle: 'Cut film', guestParams: { v: '1', film: JSON.stringify(film) } },
      localId,
    },
  };
}

// what the macro needs: the facts it draws and the lines it says. Trimmed: no avatars, a bounded crew
export function filmPayload(rec, audience) {
  const f = rec.facts;
  return {
    facts: { ...f, list: undefined, crew: f.crew.slice(0, 40).map(({ id, name, first, count }) => ({ id, name, first, count })) },
    lines: rec.scripts[audience], audience, narrator: rec.narrator || 'wren', look: rec.look || 'premiere', score: rec.score || 0,
    rovo: rec.written && rec.written[audience] === 'rovo',
  };
}

export function pageTitle(f) { return `${f.project} ${f.name} · the film`; }

export function pageDoc({ rec, audience, macro, jiraUrl }) {
  const f = rec.facts, lines = rec.scripts[audience];
  const when = f.released ? `released on ${f.date}` : f.releaseIso ? `due on ${f.date}` : 'in production';
  const crew = f.crew.map((p) => p.name);
  const content = [
    macro,
    {
      type: 'panel', attrs: { panelType: 'info' },
      content: [para(
        text(`${f.project} ${f.name}, ${when}. `),
        text('This film was made by Cut from the work in Jira'),
        rec.written && rec.written[audience] === 'rovo' ? text(', and its script was written with Rovo. ') : text('. '),
        jiraUrl ? link('Open the version in Jira', jiraUrl) : null,
      )],
    },
  ];
  if (f.highlights.length || f.big) {
    content.push(heading(f.released ? 'What shipped' : 'What is coming'));
    const seen = new Set(), rows = [];
    const pool = f.list || f.items;
    for (const it of [f.big && { key: f.big.key, t: f.big.title, url: (pool.find((i) => i.key === f.big.key) || {}).url }, ...pool].filter(Boolean)) {
      if (seen.has(it.key)) continue; seen.add(it.key);
      rows.push([link(it.key, it.url), text(` ${it.t.replace(/[.]$/, '')}`)]);
    }
    content.push(bullets(rows));
    if (f.count > rows.length) content.push(para(text(`…and ${(f.count - rows.length).toLocaleString('en-US')} more.`, [{ type: 'em' }])));
  }
  content.push(heading('By the numbers'));
  content.push({
    type: 'table', attrs: { isNumberColumnEnabled: false, layout: 'default' },
    content: [
      { type: 'tableRow', content: [cell('Work items', true), ...f.stats.map(([, l]) => cell(l[0].toUpperCase() + l.slice(1), true))] },
      { type: 'tableRow', content: [cell(f.count.toLocaleString('en-US')), ...f.stats.map(([n]) => cell(n.toLocaleString('en-US')))] },
    ],
  });
  if (crew.length) {
    content.push(heading('Made by'));
    content.push(para(text(crew.length > 1 ? crew.slice(0, -1).join(', ') + ' and ' + crew[crew.length - 1] + '.' : crew[0] + '.')));
  }
  content.push(heading('The script'));
  content.push(para(text(`Written for the ${audience === 'board' ? 'board' : audience === 'customers' ? 'customers' : 'team'}. Seven lines, one per scene:`, [{ type: 'em' }])));
  content.push(ordered(lines));
  return { type: 'doc', version: 1, content };
}
