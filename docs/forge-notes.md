# Forge notes for Cut (verified 2026-12-08)

Sources were read on 2026-12-08: developer.atlassian.com pages (server-rendered HTML, including hidden "Custom UI" tabs), the official Jira v3 and Confluence v2 OpenAPI specs, community.developer.atlassian.com threads, Atlassian's own example app `forge-q-and-a-creator`, and ZenUML's production Forge app (`ZenUml/conf-app`).

Labels used below:
- **[doc]** stated in official docs.
- **[spec]** taken from the OpenAPI spec.
- **[example]** taken from working code by Atlassian or a Marketplace vendor.
- **[community]** taken from a CDAC thread.
- **UNCONFIRMED** the evidence is weak or conflicting.

---

## 0. Cross-cutting facts (read first)

- **An app with both Jira and Confluence modules must declare compatibility.** [doc] Exactly one product is required and the other is optional. Install into the required product first, then run `forge install -p jira` (or `-p confluence`) for the optional one. Data residency follows the required product. Multi-product apps can be listed on Marketplace only as paid apps.
  https://developer.atlassian.com/platform/forge/app-compatibility/ ·
  https://developer.atlassian.com/platform/forge/add-support-for-jira-as-an-optional-atlassian-app/
  ```yaml
  app:
    id: ari:cloud:ecosystem::app/<app-id>
    runtime:
      name: nodejs24.x
    compatibility:
      jira:
        required: true
      confluence:
        required: false
  ```
- **Trigger events can arrive up to 3 minutes late.** [doc] This is platform behaviour. https://developer.atlassian.com/platform/forge/manifest-reference/modules/trigger/
- **Custom UI vs UI Kit.** [doc] Custom UI means `resource:` pointing at a build directory that contains `index.html`, with no `render: native`. `render: native` means UI Kit.

---

## 1. `macro` module with Custom UI

Source: https://developer.atlassian.com/platform/forge/manifest-reference/modules/macro/ (updated Oct 29, 2026)

### Manifest keys [doc]

| Key | Notes |
|---|---|
| `key` | Required. Must match `^[a-zA-Z0-9_-]+$`. |
| `resource` | Required for Custom UI. |
| `render` | Omit for Custom UI. `native` means UI Kit. |
| `resolver` | `{ function: <fn-key> }`, or `{ endpoint }` for Forge Remote. |
| `title` | Required. A string or `{ i18n }`. |
| `description` | Optional. |
| `icon` | A resource-relative path or an absolute URL. |
| `category` | One of `structure`, `media`, `embed`, `text-formatting`, `data-and-charts`. `categories` is deprecated: macros stop using it on Feb 25, 2027. |
| `layout` | `block` (default), `inline`, `bodied`, or `inline-bodied` (needs CLI 14+). Custom UI inline macros have a minimum width of about 300px unless the body is set to `width: fit-content`. |
| `viewportSize` | `small`, `medium`, `large`, or `xlarge`. It pre-reserves height and disables auto-resize. Main macro, Custom UI only. |
| `config` | `true` (classic), `{ openOnInsert: bool }` (classic), or a config object (custom). See below. |
| Others | `hidden`, `adfExport: { function }`, `autoConvert.matchers[].pattern`, `emitsReadyEvent`, `unlicensedAccess`, `static` (static macros, Preview), `migratedFrom`. |

### Custom UI macro with custom config (recommended for Custom UI) [doc]

This is the Custom UI tab of the tutorial: https://developer.atlassian.com/platform/forge/add-custom-configuration-to-a-macro/

```yaml
modules:
  macro:
    - key: cut-macro
      resource: main
      resolver:
        function: resolver
      title: Cut
      description: Release film
      layout: block
      config:
        resource: macro-config      # Custom UI: no render: native
        viewportSize: max           # optional: small|medium|large|xlarge|max|fullscreen|resizable(Preview)|{width,height}(Preview)
        title: Configure Cut        # optional
        # openOnInsert defaults to true for custom config
        # parameters:               # optional, typed params (values always strings)
        #   - identifier: versionId
        #     type: string          # string | confluence-content | attachment | spacekey
  function:
    - key: resolver
      handler: index.handler
resources:
  - key: main
    path: static/macro/build
  - key: macro-config
    path: static/config/build
```

**Config resource (Custom UI)** [doc]:

```js
import { view } from '@forge/bridge';

const ctx = await view.getContext();
const existing = ctx.extension?.config;        // current saved config
await view.submit({ config: { versionId: '10001', projectKey: 'CUT' } }); // saves and closes the modal
// view.submit({ config, keepEditing: true }) keeps the modal open.
// view.close() cancels; on first insert it also cancels the insert.
```

**Macro resource reads config** [doc]:

```js
const ctx = await view.getContext();
const cfg = ctx.extension?.config || {};
```

The tutorial says: "`useConfig()` from `@forge/react` does not work for custom macro config". For a Custom UI macro, use `view.getContext()`.

- `extension.macro.isConfiguring` and `extension.macro.isInserting` are available in the config editor context.
- Resolvers also receive `context.extension.config` for macros. [doc: https://developer.atlassian.com/platform/forge/runtime-reference/forge-resolver/]

**Config payload rules** [doc]:
- Allowed values: JSON-serialisable strings, numbers, booleans, objects, and arrays.
- Not allowed: `null`, nested arrays, and arrays with mixed item types.
- When typed `config.parameters` are declared, the values are strings, and JSON-valued types must be stringified.
- `view.submit()` errors: `INVALID_PAYLOAD`, `INVALID_CONFIG`, `INVALID_EXTENSION_TYPE`, `INVALID_BODY`, `MACRO_NOT_FOUND`.

**Classic config (`config: true`) with Custom UI** also works. [doc] Inside the Custom UI bundle you import `ForgeReconciler` from `@forge/react`, call `ForgeReconciler.addConfig(<Config/>)` with UI Kit form components, and read values with `useConfig()`. Source: https://developer.atlassian.com/platform/forge/add-configuration-to-a-macro-with-ui-kit/ (Custom UI tab). This pulls `@forge/react` into the bundle, so custom config is the cleaner choice for Custom UI.

### Extension context for a macro (`view.getContext().extension`) [doc]

| Field | Notes |
|---|---|
| `type` | `"macro"` |
| `content.id` | |
| `content.type` | `page`, `blogpost`, or `space` |
| `content.subtype` | |
| `space.id`, `space.key` | |
| `isEditing` | |
| `references` | |
| `config` | The saved config. |
| `macro.body` | Present for bodied layouts. |
| `autoConvertLink` | |
| `template.id` | |

---

## 2. Creating a Confluence page that already contains our macro

### Endpoint [spec]

`POST /wiki/api/v2/pages`

- Scope: `write:page:confluence` (granular). The example app also uses `read:page:confluence` and `read:content.metadata:confluence`.
- Body fields:
  - `spaceId` (required; a space ID, not the key)
  - `status`: `current` or `draft`
  - `title`: required unless the status is `draft`
  - `parentId`
  - `subtype: "live"`: optional; creates a live doc
  - `body`: either `{ representation, value }` or a nested `{ storage | atlas_doc_format | wiki: { representation, value } }`
- `representation` is one of `storage`, `atlas_doc_format`, `wiki`. For ADF, `value` is the ADF document as a JSON string.
- Query flags: `embedded`, `private`, `root-level`.
- The response includes `id` and `_links.webui` (plus `_links.base` when creating).

Spec: https://dac-static.atlassian.com/cloud/confluence/openapi-v2.v3.json · docs: https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-page/#api-pages-post

To get a space ID from its key: `GET /wiki/api/v2/spaces?keys=KEY` → `results[0].id`. This needs `read:space:confluence`.

### Use ADF (atlas_doc_format)

Atlassian's own example builds this node. **[example]** Source: `forge-q-and-a-creator`, `src/backend/action.js`, linked from the doc https://developer.atlassian.com/platform/forge/build-a-q-and-a-rovo-agent-for-confluence/ (Step 8: "The required format was determined by retrieving a page with the macro in it. Whilst not a format API, this format is stable."). Raw file: https://bitbucket.org/atlassian/forge-q-and-a-creator/raw/main/src/backend/action.js

ZenUML's production app writes the same shape with a `guestParams` block. **[example]** https://github.com/ZenUml/conf-app/blob/main/functions/agent-link/macroNode.ts and `src/utils/byline/addToPage.ts`. That node was "modelled on a real one captured from [a live page] on 2026-09-05".

```js
import api, { route, getAppContext } from '@forge/api';
import { randomUUID } from 'node:crypto';

function buildCutMacroNode(config) {
  const { appAri, environmentAri, environmentType } = getAppContext(); // not available in legacy runtime
  const appId = appAri.appId;                       // UUID
  const envId = environmentAri.environmentId;       // UUID (NOT the full ARI)
  const macroKey = 'cut-macro';                     // the macro module key from manifest
  const extensionKey = `${appId}/${envId}/static/${macroKey}`;
  const localId = randomUUID();
  return {
    type: 'extension',               // 'bodiedExtension' for bodied/inline-bodied, 'inlineExtension' for inline
    attrs: {
      layout: 'default',
      extensionType: 'com.atlassian.ecosystem',
      extensionKey,
      text: 'Cut',
      parameters: {
        localId,
        extensionId: `ari:cloud:ecosystem::extension/${extensionKey}`,
        extensionTitle: 'Cut',
        forgeEnvironment: environmentType,   // seen on real Confluence-authored nodes (ZenUML capture); optional
        guestParams: config,                 // => context.extension.config in the macro
      },
      localId,
    },
  };
}

export async function createCutPage({ spaceId, parentId, title, config }) {
  const adf = {
    type: 'doc', version: 1,
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Release film:' }] },
      buildCutMacroNode(config),
    ],
  };
  const res = await api.asApp().requestConfluence(route`/wiki/api/v2/pages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      spaceId, parentId, status: 'current', title,
      body: { representation: 'atlas_doc_format', value: JSON.stringify(adf) },
    }),
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return res.json(); // { id, _links: { webui, base? } ... }
}
```

**Evidence that `guestParams` becomes `context.extension.config`:**
- [doc] The Connect→Forge migration page shows the Forge storage node as `parameters.guestParams.myForgeField` and says "existing config parameters are provided to your Forge macro". https://developer.atlassian.com/platform/adopting-forge-from-connect/migrate-macro/
- [example] ZenUML's comment says "The macro reads this [guestParams] on render".
- I found no dedicated API doc. Treat this as strong but undocumented.

### IDs and where to get them at runtime

**The `extensionKey` format.** It is `{appId}/{environmentId}/static/{macroKey}`.
- [doc] The macro index says "fully qualified form: `{appId}/{environmentId}/static/{name}`". https://developer.atlassian.com/platform/app-migration/confluence-macro-index/
- The migration doc shows only `<appId>/static/<key>`. That is simplified; real nodes include the environment ID.

**Backend function.** `getAppContext()` from `@forge/api` returns these fields [doc: https://developer.atlassian.com/platform/forge/runtime-reference/app-context-api/]:
- `appAri.appId`
- `environmentAri.environmentId` (the UUID)
- `environmentAri.toString()` = `ari:cloud:ecosystem::environment/<appId>/<envId>`
- `environmentType` (`DEVELOPMENT`, `STAGING`, or `PRODUCTION`)
- `installationAri`, `moduleKey`, `appVersion`, `invocationId`

The Atlassian example uses `environmentAri.toString().split('/')[2]`, which gives the same UUID.

**Resolver.** [doc] `req.context.environmentId`, `req.context.environmentType`, and `req.context.installContext` (the site ARI). https://developer.atlassian.com/platform/forge/runtime-reference/forge-resolver/

**Custom UI frontend.** `view.getContext()` returns `environmentId` in practice: ZenUML reads it, and a 2022 thread shows it on a globalPage. However, it is **not in the documented `Context` interface**. UNCONFIRMED as documented. Prefer the backend sources.

**`process.env`.** No documented env-ID variable exists. You can only set your own with `forge variables set`.

**Gotcha:**
- [example] Forge Remote's FIT carries `environmentId` as the full ARI. ZenUML concatenated it and got "unknown extension" on a customer page. Always use the bare UUID.
- Never hard-code the IDs. Dev, staging and prod have different env IDs, so a page created by the dev app references the dev environment.

### Storage-format alternative (if you must use `storage`)

[community] Real dumps: https://community.developer.atlassian.com/t/create-confluence-page-via-api-but-with-new-editor/50146 and https://community.developer.atlassian.com/t/storage-format-differences-between-connect-and-forge/88643

```xml
<ac:adf-extension><ac:adf-node type="extension">
  <ac:adf-attribute key="extension-type">com.atlassian.ecosystem</ac:adf-attribute>
  <ac:adf-attribute key="extension-key">APPID/ENVID/static/cut-macro</ac:adf-attribute>
  <ac:adf-attribute key="parameters">
    <ac:adf-parameter key="local-id">UUID</ac:adf-parameter>
    <ac:adf-parameter key="extension-id">ari:cloud:ecosystem::extension/APPID/ENVID/static/cut-macro</ac:adf-parameter>
    <ac:adf-parameter key="extension-title">Cut</ac:adf-parameter>
    <ac:adf-parameter key="guest-params">
      <ac:adf-parameter key="version-id">10001</ac:adf-parameter>
    </ac:adf-parameter>
  </ac:adf-attribute>
  <ac:adf-attribute key="text">Cut</ac:adf-attribute>
  <ac:adf-attribute key="layout">default</ac:adf-attribute>
  <ac:adf-attribute key="local-id">UUID</ac:adf-attribute>
</ac:adf-node>
<ac:adf-fallback>...same node...</ac:adf-fallback></ac:adf-extension>
```

- Storage keys are kebab-case (`guest-params`, `version-id`). ADF uses camelCase (`guestParams`).
- **Caveat:** pages created through the API from storage format may open in the **legacy editor**. [community, conflicting] One report says v2 gives the editor `v2` by default for simple bodies. Others (Jul 2026) say storage-format API pages are legacy unless you set the `editor` content property. https://community.developer.atlassian.com/t/confluence-rest-api-v2-struggling-to-create-a-page-with-the-new-editor/75235
- Fix: after creating the page, call `POST /wiki/api/v2/pages/{id}/properties` with `{ "key": "editor", "value": "v2" }` (scopes `read:page:confluence`, `write:page:confluence`). Use PUT with `version.number + 1` if the property already exists. Using ADF avoids most of this.

---

## 3. `jira:projectPage` and `jira:projectSettingsPage`

Sources: https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-project-page/ · https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-project-settings-page/

```yaml
modules:
  jira:projectPage:
    - key: cut-project-page
      resource: main            # Custom UI build dir
      resolver:
        function: resolver
      title: Cut                # required; also the tab label
      icon: resource:main;icon.svg   # or absolute URL; generic icon if missing
      layout: native            # Custom UI: native (default) | blank | basic (deprecated)
      # pages: [{ title, route, icon, displayConditions }]  OR  sections: [{ header, pages, displayConditions }]
      # displayConditions: {...}
  jira:projectSettingsPage:
    - key: cut-project-settings
      resource: settings
      resolver:
        function: resolver
      title: Cut settings
      layout: native            # same options
```

- **URLs.** [doc] The project page is `/jira/{projectType}/projects/{projectKey}/apps/{appId}/{envId}`. The settings page is `/jira/software/projects/{projectKey}/settings/apps/{appId}/{envId}`.
- **Placement.** The project page appears in the horizontal tab navigation (left nav in JSM). The settings page appears in the project settings sidebar.
- **Subpages.** `pages` and `sections` work with Custom UI only. Route inside the app with `view.createHistory()`.
- **Window title.** `view.changeWindowTitle()` works on both modules.
- **Who can see the settings page.** The doc doesn't state it. Project-admin gating is implied by the location only. UNCONFIRMED.

**`view.getContext().extension`** [doc]:
- `type`
- `project.id` (string)
- `project.key`
- `project.type`
- `location` (full host URL)
- projectPage only, Jira Software only: `board.id` and `board.type` (`simple`, `scrum`, or `kanban`)

---

## 4. Rovo: `rovo:agent` and `action`

Sources: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent/ (updated Oct 2, 2026) · https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/ (updated Aug 3, 2026)

```yaml
modules:
  rovo:agent:
    - key: cut-agent
      name: Cut Director              # required, max 30 chars
      description: Turns a release into a 60s film
      icon: resource:static-resources;cut-agent.svg
      prompt: resource:agent-resource;prompts/cut.txt   # or inline string; file needs CLI >= 10.6.0
      conversationStarters:
        - Make a film for the latest release
      actions:
        - list-releases
        - make-film
      # skills: [...]      # rovo:skill is Preview
      # followUpPrompt: "..."
  action:
    - key: make-film
      name: Make release film
      function: makeFilm             # or endpoint: (Forge Remote)
      actionVerb: CREATE             # GET | CREATE | UPDATE | DELETE | TRIGGER
      description: Creates the Cut film page for a Jira version
      inputs:                        # mandatory block
        versionId:
          title: Version ID
          type: string               # string | integer | number | boolean
          required: true
          description: The Jira version ID to film
  function:
    - key: makeFilm
      handler: index.makeFilm
resources:
  - key: agent-resource
    path: resource/agent
```

### Handler [doc]

The handler signature is `export const makeFilm = async (payload, context) => { ... }`.
- Inputs arrive at the top level: `payload.versionId`.
- `payload.context` is present when the user is on a page or issue:
  - Jira: `{ cloudId, moduleKey, jira: { url, resourceType: 'issue', issueKey, issueId, issueType, issueTypeId, projectKey, projectId } }`
  - Confluence: `{ cloudId, moduleKey, confluence: { url, resourceType, contentId, spaceKey, spaceId } }`
- The user's account ID comes from the second argument, `context.principal.accountId` (standard function context: https://developer.atlassian.com/platform/forge/function-reference/arguments/). The docs warn never to authorise on input values, because they are LLM-extracted and can be hallucinated.

### Returning results [doc]

"Your function can return any string or JSON object, which the Agent will interpret and transform into a natural-language response."

**Links.** Not documented. [community] Rovo chat renders Markdown, and Atlassian staff describe "dropping a link where a richer UI can take over" as a known pattern (https://community.developer.atlassian.com/t/rendering-more-complex-data-structures/84925). Return the full URL and tell the prompt to show it as a Markdown link. Whether the agent rewrites it is UNCONFIRMED.

**Building user-facing URLs from the backend:**
- API `self` links point to `api.atlassian.com/ex/jira/<cloudId>/...`. Use `GET /rest/api/3/serverInfo` → `baseUrl` instead. [spec, community: https://community.developer.atlassian.com/t/how-get-baseurl-in-rovo-agent-forge-app/95473]
- For Confluence, use `_links.base` + `_links.webui`.

### Limits and requirements [doc]

- Agent `name` is at most 30 characters.
- Actions handle at most 5 MB of data.
- Agents triggered by Automation **won't invoke** `CREATE`, `UPDATE`, `DELETE`, or `TRIGGER` actions.
- Rovo must be activated on the site.
- Forge CLI 10.3+ is required (templates need 10.8+).
- App agents only see data from products where the app is installed.
- Atlassian safety-screens agents and may block deployment.
- There is **no `app.rovo` key**. Nothing like it appears in the docs.
- No limits are documented for the number of starters or actions, or for prompt length. Long inline prompts inflate the manifest, so prefer a prompt resource.
- `inputs` is marked mandatory in the manifest tree. The docs disagree on whether `required` and `description` are optional, so always include both.

---

## 5. Opening Rovo chat from Custom UI: `rovo` bridge

Source: https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/rovo/ (updated Mar 23, 2026)

```js
import { rovo } from '@forge/bridge';

if (await rovo.isEnabled()) {
  await rovo.open({
    type: 'forge',
    agentName: 'Cut Director',   // agent display name
    agentKey: 'cut-agent',       // rovo:agent module key
    prompt: 'Make a film for version 10001',  // optional
  });
}
// Also: { type: 'atlassian', agentName, prompt? } and { type: 'default', prompt? }
```

- **Where it works:** all Jira modules, all Confluence modules, and JSM `jiraServiceManagement:organizationPanel` and `queuePage`. [doc]
- **Which agents:** only Forge agents from the **same app**. Non-Forge custom agents are not supported. [doc]
- **Status:**
  - The EAP ran 2025-11-24 → 2025-12-05, then the feature was elevated to **Preview** on 2025-12-05. [community: https://community.developer.atlassian.com/t/early-access-program-forge-bridge-rovo-api/97251]
  - The current page has no Preview or EAP banner, and the nav does not tag it.
  - The view-bridge page's embedded-macro table still lists "rovo (Preview)".
  - GA is UNCONFIRMED. Treat it as Preview or newer, which per Atlassian's release policy is OK for production.

---

## 6. Jira search, versions, and the version-released trigger

### Search: `POST /rest/api/3/search/jql` [spec]

https://dac-static.atlassian.com/cloud/jira/platform/swagger-v3.v3.json

```js
const res = await api.asApp().requestJira(route`/rest/api/3/search/jql`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
  body: JSON.stringify({
    jql: `project = ${projectKey} AND fixVersion = ${versionId} ORDER BY key`,   // must be bounded
    fields: ['summary', 'issuetype', 'status', 'assignee', 'resolutiondate'],   // default is ['id'] only
    maxResults: 100,
    nextPageToken,               // omit/undefined on first page
    // expand: 'names,renderedFields', properties: [...<=5], fieldsByKeys, reconcileIssues: [<=50 ids]
  }),
});
// => { issues: [...], nextPageToken?: string, isLast: boolean, names?, schema?, warnings? }
```

- `jql` must be bounded (it needs a search restriction). `ORDER BY` takes at most 7 fields.
- `maxResults` defaults to 50. The spec says it "returns max 5000 issues" per page with `id`/`key` only, and fewer when many fields are requested. [community] In practice pages are capped at 100 when other fields are requested.
- `nextPageToken` is null or absent on the last page and expires after 7 days.
- There is **no `total`**. For counts, use `POST /rest/api/3/search/approximate-count` with `{ jql }`, which returns `{ count }`.
- Results are eventually consistent. Pass `reconcileIssues` for read-after-write.
- Scope: `read:jira-work`.
- Old `GET/POST /rest/api/3/search` is marked "Currently being removed" (CHANGE-2046). Don't use it.

### Project versions [spec]

- `GET /rest/api/3/project/{projectIdOrKey}/versions` returns all versions in one unpaginated array. `expand=operations`.
- `GET /rest/api/3/project/{projectIdOrKey}/version` is paginated:
  - `startAt` and `maxResults` (default 50)
  - `orderBy`: `[+-]description|name|releaseDate|sequence|startDate`
  - `query` (matches name or description)
  - `status` (`released`, `unreleased`, `archived`)
  - `expand`: `issuesstatus`, `operations`, `driver`, `approvers`
  - Returns `{ values, isLast, total, ... }`.
- Both need `read:jira-work` (granular: `read:project-version:jira`).
- `Version` fields: `id`, `name`, `description`, `projectId` (integer), `released`, `archived`, `overdue`, `releaseDate`, `startDate`, `userReleaseDate`, `driver`, `approvers`, `self`.

### Trigger: `avi:jira:released:version` [doc]

Sources: https://developer.atlassian.com/platform/forge/events-reference/jira/#project-version-events · https://developer.atlassian.com/platform/forge/manifest-reference/modules/trigger/

```yaml
modules:
  trigger:
    - key: on-version-released
      function: onVersionReleased
      events:
        - avi:jira:released:version
      filter:
        ignoreSelf: true     # optional; also appIsLicensed / expression
permissions:
  scopes:
    - read:jira-work         # granular alternative: read:project-version:jira
```

Payload (`event` is the handler's first argument):

```json
{
  "eventType": "avi:jira:released:version",
  "selfGenerated": false,
  "version": {
    "id": "10001", "projectId": "10000", "name": "Version 19c",
    "description": "optional, <=16384 chars", "sequence": "2",
    "startDate": "2019-11-17", "releaseDate": "2020-03-11",
    "released": true, "archived": false, "overdue": false
  },
  "atlassianId": "4ad9aa0c52dc1b420a791d12"
}
```

- `version.id` and `version.projectId` are strings. There is **no project key**: fetch `/rest/api/3/project/{projectId}` if you need it.
- The same `Version` shape is used for created, updated, deleted, released, unreleased, archived, unarchived, moved, and merged.
- `merged` adds `mergedVersion`. `deleted` adds `newFixVersion`, `newAffectsVersion`, and `customFieldReplacements`.

---

## 7. Custom UI theming

Sources: https://developer.atlassian.com/platform/forge/design-tokens-and-theming/ · https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/view/#theme

```js
import { view } from '@forge/bridge';
await view.theme.enable();   // call BEFORE first render; it keeps syncing with the host theme
```

After `enable()`, `<html>` looks like this:

```html
<html data-theme="dark:dark light:light" data-color-mode="dark">
```

- `data-color-mode` is `light`, `dark`, or `auto`. It is the **only** attribute to rely on.
- `data-theme` is internal. Don't read it.
- The ADS tokens become available as CSS variables (`var(--ds-surface-raised)` and so on).

Custom brand colours:

```css
html[data-color-mode="light"] { --cut-bg: #fff; --cut-fg: #111; }
html[data-color-mode="dark"]  { --cut-bg: #111; --cut-fg: #fff; }
```

- **Detect in JS:** read `document.documentElement.dataset.colorMode`. `(await view.getContext()).theme?.colorMode` gives `'light'` or `'dark'`, but the docs say to prefer `theme.enable()` plus tokens over reading it.
- **Surface colour:** `token('utility.elevation.surface.current')` gives the colour of the surface the app is rendered on, for example inside modals in dark mode.

---

## 8. Custom UI fonts and CSP

Sources: https://developer.atlassian.com/platform/forge/custom-ui/ (Security / Accessing static assets) · https://developer.atlassian.com/platform/forge/manifest-reference/permissions/

- **Default CSP.** [doc] "All scripts and assets used in your Custom UI app must come from the same resource directory". Use relative paths: `"./assets/x"`, not `"/assets/x"`.
- **Bundled woff2 via relative URL is fine.** [community] The default policy observed in Forge iframes is `font-src 'self'`. The thread is https://community.developer.atlassian.com/t/font-content-security-policy-directive-with-forge-custom-ui/62872. So `@font-face { src: url('./fonts/Rajdhani-600.woff2') format('woff2'); }` from the resource's own folder needs **no permission**.
- **`data:` (base64) fonts are BLOCKED.** This can't be fixed by any permission (FRGE-578). Don't let esbuild inline fonts as data URLs. Use `--loader:.woff2=file`, which writes the file next to the CSS with a relative `url()`.
- **`permissions.content`** only has `scripts` (`unsafe-inline`, `unsafe-hashes`, `unsafe-eval`, `blob:`, hashes) and `styles` (`unsafe-inline`). There is no fonts key. External font hosts go under `permissions.external.fonts` and need matching `permissions.external.styles` if a CSS file is external.
- **Inline styles** [doc, macro page]:
  - A `<style>` tag or an external stylesheet does **not** need `unsafe-inline`.
  - `style="..."` attributes in HTML markup do. To allow them:
    ```yaml
    permissions:
      content:
        styles:
          - "unsafe-inline"
    ```
  - Any `unsafe-*` addition, or other permission change, is a major version and needs `forge install --upgrade`.
- **Links in the sandboxed iframe aren't clickable.** Use `router.navigate` or `router.open` from `@forge/bridge`.

---

## 9. Forge KVS (`@forge/kvs`)

Sources: https://developer.atlassian.com/platform/forge/runtime-reference/storage-api-basic/ · https://developer.atlassian.com/platform/forge/storage-reference/kvs-api/ · https://developer.atlassian.com/platform/forge/runtime-reference/storage-api-query/ · https://developer.atlassian.com/platform/forge/limits-kvs-ce/ · https://developer.atlassian.com/platform/forge/storage-reference/kvs-batch/

```yaml
permissions:
  scopes:
    - storage:app
```

```js
import { kvs, WhereConditions } from '@forge/kvs';

await kvs.set('cut:film:10001', { status: 'ready', url }, { ttl: { unit: 'DAYS', value: 30 } }); // ttl optional, max 1 year
await kvs.set('cut:lock:10001', true, { keyPolicy: 'FAIL_IF_EXISTS' });  // conditional write
const film = await kvs.get('cut:film:10001');      // undefined if missing; strictly consistent
await kvs.delete('cut:film:10001');                // succeeds even if missing

let cursor;
do {
  let q = kvs.query().where('key', WhereConditions.beginsWith('cut:film:')).limit(100);
  if (cursor) q = q.cursor(cursor);
  const { results, nextCursor } = await q.getMany();   // results: [{ key, value }]
  // ...
  cursor = nextCursor;
} while (cursor);
// query().getOne() -> first match or undefined
// batch: kvs.batchSet([{ key, value, options? }]) / batchGet([{ key }]) / batchDelete([...]) — max 25 keys, 4 MB
```

- **Query rules:**
  - `where` only on `'key'`, with a single condition, and the only one is `beginsWith`. Legacy `startsWith` is the old storage module.
  - `limit` defaults to 10. The doc text says the max is 100, but one code comment on the same page says 20. Use 100 and handle `nextCursor`.
  - Results come back in lexicographic key order.
  - `query` is eventually consistent. Don't persist cursors.
- **Limits** (per installation):

  | Limit | Value |
  |---|---|
  | Key length | 500 characters |
  | Key regex | `/^(?!\s+$)[a-zA-Z0-9:._\s-#]+$/` (so `cut:` is OK) |
  | Value size | **240 KiB** |
  | Object depth | 31 |
  | Requests | 1000 RPS |
  | Reads / writes | 4000 per minute each, counted in 10 KB units (a 65 KB request counts as 7) |
  | Transactions | 25 operations, 4 MB |

- **Values:** any JSON type except `null`. `undefined` and functions are stripped.
- **Isolation:** data is per installation, per environment, and per product. Jira-stored data is not visible from Confluence. In a multi-product app the installation ID is shared, so check by testing whether KVS spans both products. UNCONFIRMED.

---

## Surprises and risks (summary)

1. **Mixed Jira and Confluence modules need `app.compatibility`.** Install into the required product first, then `forge install -p <other>`.
2. **The macro `extensionKey` contains the environment ID** (`appId/envId/static/key`). Compute it at runtime with `getAppContext()` and never use the full ARI. Pages made by the dev environment point at dev.
3. **Create pages with `atlas_doc_format`.** Storage-format pages created through the API can end up in the legacy editor, so set the `editor=v2` property if you use storage.
4. **`guestParams` → `extension.config`** is proven by working code, not by an API doc.
5. **`useConfig()` does not work for custom macro config.** Use `view.getContext().extension.config`.
6. **The `rovo.open()` bridge was Preview as of Dec 2025.** GA is unconfirmed. It only opens agents from the same app.
7. **Automation-triggered agents skip non-GET actions.** Agent name is limited to 30 characters.
8. **Trigger events can lag by up to 3 minutes.** The version event has `projectId` but no project key.
9. **The old `/rest/api/3/search` is being removed.** `/search/jql` has no `total` (use approximate-count) and pages of about 100 when fields are requested.
10. **Fonts must be bundled files.** `data:` fonts are blocked by `font-src 'self'`, so never use esbuild's `dataurl` loader for fonts.
