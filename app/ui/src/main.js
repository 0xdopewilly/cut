/* One bundle for every Cut screen; the module it is opened in decides what it shows. */
import { view } from '@forge/bridge';
import { mountSprite } from './ui.js';
import { jiraApp } from './jira-app.js';
import { settingsApp } from './settings-app.js';
import { macroApp } from './macro-app.js';

(async () => {
  try { await view.theme.enable(); } catch { /* host without theming */ }
  mountSprite();
  const root = document.getElementById('root');
  try {
    const ctx = await view.getContext();
    if (ctx.moduleKey === 'cut-film') return macroApp(root, ctx);
    if (ctx.moduleKey === 'cut-settings') return settingsApp(root, ctx);
    return jiraApp(root, ctx);
  } catch (e) {
    root.innerHTML = '<div class="app"><div class="page"><div class="card errorCard"><b>Cut could not start</b><p></p></div></div></div>';
    root.querySelector('p').textContent = (e && e.message) || String(e);
  }
})();
