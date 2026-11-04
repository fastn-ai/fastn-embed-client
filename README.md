# fastn client demo

A partner-style integrations screen built entirely on
[`@fastn-ai/embed/headless`](https://www.npmjs.com/package/@fastn-ai/embed), installed
from npm like any partner would. No iframe, no fastn CSS, no fastn components —
every pixel here is ordinary React you could replace with your own design system
without touching the fastn wiring.

It exists to answer one question: *what does using this actually look like?*

## Run it

```bash
npm install
npm run dev
```

Then open http://localhost:5180 and fill in the form. `npm run dev` runs the app
and `worker/index.ts` together (the Cloudflare Vite plugin runs the Worker inside
Vite), so local and deployed behave the same.

### What the form asks for

- **API key** — Settings → API keys in the fastn dashboard, made with the
  **Embed backend** template. The key belongs to one workspace, so it decides
  which org the demo acts in.
- **Tenant ID** — the customer to act for: their fastn id, or your own
  reference for them. Add a **Tenant name** and a tenant that does not exist yet
  is created on first use.
- **User ID**, **Configuration row ID** and **fastn API** are optional.

Saving mints a token first, so a wrong key or tenant fails on the form with
fastn's own explanation. The settings stay in this browser: session storage, or
local storage if you tick "Remember". **Change** and **Sign out** are at the top
of the demo.

### No allowed origins needed

The page only calls its own origin. The Worker forwards `/v1/*` and `/api/v1/*`
to the fastn deployment you picked, without the browser's `Origin`, so there is
no CORS and no origin to register on the key first. The OAuth popup ends on this
origin too (`/api/v1/embed/oauth-done`), which is why the Worker learns the
deployment from a cookie rather than a header.

Your own app can do the same, or call fastn directly and add its origin to the
key's `allowedOrigins`.

## Deploy it

```bash
npm run deploy
```

That typechecks and runs `cf deploy`, which builds the app and the Worker and
publishes both as one Cloudflare Worker. Sign in once with `npx cf auth login`;
if your login can see several accounts, choose one with `CLOUDFLARE_ACCOUNT_ID`.
The hosted copy holds no secrets: every viewer brings their own key.

## The shape to copy

```
your backend            @fastn-ai/embed/headless        fastn
────────────            ────────────────────────        ─────
holds fsk_ key
  │
  └─ POST /embed/token ─────────────────────────────────▶ mints emb_ token
       (endOrgId from YOUR session)
  ◀──────────────────── emb_ token ────────────────────────┘
       │
       └─▶ getToken() ─▶ client ──── all data calls ─────▶ /api/v1/*
```

**The API key never reaches the browser.** It is long-lived and scoped to your
whole organisation; anyone who reads it out of your JS bundle can act as every
one of your customers. The browser only ever holds a short-lived token scoped to
one customer, and the client rotates it silently.

`worker/index.ts` is the whole backend. In your app, the only line that matters
for security is where `endOrgId` comes from: **your session, never the request
body.** Otherwise any caller can mint a token for any customer you have.

This demo deliberately breaks that rule: it takes the key and the tenant from
the request body, so one hosted copy works with any workspace. That is safe here
only because the key in the body is the caller's own. Do not copy it.

## What each file shows

| File | Shows |
|---|---|
| `worker/index.ts` | The token exchange and the same-origin proxy. The backend half, complete. |
| `src/App.tsx` | `FastnProvider` and the `getToken` callback. |
| `src/components/SettingsForm.tsx` | The demo's own settings: key, tenant and user. |
| `src/components/ConnectorList.tsx` | Connect and disconnect, both OAuth and credential auth types. |
| `src/components/IntegrationList.tsx` | Installations and status, using the same rules the hosted hub uses. |
| `src/components/SetupPanel.tsx` | Creating, configuring and deleting a setup. |
| `src/components/ConfigForm.tsx` | Both config shapes, and which parts a customer may edit. |
| `src/components/DynamicSelect.tsx` | A field whose choices are fetched live from the customer's own account. |
| `src/components/ActivityLog.tsx` | Lifecycle events. |

### Three things worth reading closely

**Why `connect()` is called straight from the click handler**
(`ConnectorList.tsx`). Browsers only allow `window.open` while the user's gesture
is still on the stack. Any `await` before it and the popup is blocked. If you
must await first, call `openConnectPopup()` synchronously in the handler and pass
the window to `connect()`.

**Why not every connector opens a popup.** An API-key connector has nothing to
redirect to. `getCredentialFields(authMethod)` tells you what to ask for — and it
is the same function the hosted hub uses, so it already handles the per-auth-type
quirks (`BASIC` wants username and password, `INPUT` nests everything under
`custom`, non-interactive OAuth2 behaves like a credential type) that are easy to
get wrong by hand.

**Why status comes from `describeSetupStatus`** (`IntegrationList.tsx`). Whether
an integration is "connected" is not a field on a row. It depends on connection
auto-adoption, on whether every required app resolves, and on whether the widget
spans several providers. `@fastn-ai/embed/headless/domain` is the hub's own implementation
of those rules, so this list agrees with fastn's by construction rather than by
your care.

## Multi-row configs, and passing one row in

**Most widgets have exactly one configuration.** A widget holds several records
only when its step sets `enableMultiConfigs` — v1's flag, now carried through
migration onto the entity. The demo asks rather than guesses:

```ts
const { data } = useConfigEntriesWithMeta(configId)
data.multiConfig   // false -> one form, no rows chrome
```

When it is false the panel renders that one configuration as a plain form — no
list, no "Add row", and saving writes it through `configs.update`, because a
widget template ships its single configuration as a blank row with no id and
every entries endpoint addresses a row by id. When true it renders the rows
list, where each row is saved on its own.

The seeded widgets show both: **Google Sheets** is single-config, **Slack** is
multi. Shape cannot answer this — a
single-config entity's `configuration` is an array too, with one element — and
the API enforces it either way: a second row on a single-config entity is a 409,
and a row with no connector on a multi-config entity is a 400.

A multi-config row is keyed by `(id, connectorId)`, so **both are required**.
The demo passes the connector from the picker above the list and lets the server
assign the id; the Add button stays disabled until a connector is chosen, because
a row filed under no app is stored but unreachable.

Each row is added, edited and deleted on its own through `configs.entries.*`.

```tsx
// Let the customer pick a row from the list:
<IntegrationList onConnect={startConnect} />

// Or name the row this screen is about, and open it straight away:
<IntegrationList onConnect={startConnect} initialEntryId="111" />
```

`App.tsx` passes the settings form's **Configuration row ID**, which is the v2
shape of what the v1 test app did by handing a fixed `configurationId` to its
configuration form. Leave it empty to pick from the list.

**Why rows and not one big form.** Saving a row calls
`configs.entries.update(configId, entryId, { values })`, which touches that row
alone. Editing the whole config to change one row is a lost update: two rows
saved at the same moment and one write vanishes, with both callers seeing
success.

**Rows are filtered by connector on the server.** One config commonly serves
several connectors, so the rows list takes `connectorId` and the picker above
the list drives it. The match covers the v2 connector id, the v2 slug and the
row's raw `connectorId`, because a row migrated from v1 keeps the *v1* id in
that field and carries the v2 identity in `v2ConnectorId` / `v2ConnectorSlug` —
matching one field alone shows an empty list for a connector that has rows.
Adding a row while filtered stamps the connector onto it, so it does not vanish
from the list that created it.

**Two value shapes exist in the wild.** v1 stored a multi-select as
`[{label,value}]`; v2 stores `["C06…"]`. `EntryForm` reads both, so a config
carried over from v1 shows its selections instead of appearing empty. It
normalises only fields the customer actually edits — an untouched field keeps
whatever shape it already had rather than being silently rewritten.

## Seeding a widget with live-loaded options

The most interesting screen in the SDK is a config field whose choices come from
a workflow rather than a fixed list — pick which of *your* Slack channels this
integration posts to. The demo renders it, but only if the workspace has a widget
that declares one. This creates that widget, its config and the two workflows
behind it, modelled on a real production setup:

```bash
node --env-file=.env seed/slack-widget.mjs
```

It is idempotent, and it needs a Slack connector already in the workspace.

Three things it demonstrates that are easy to get wrong:

**`searchable: true` is a promise the workflow keeps, not the client.** It tells
the client to stop filtering locally and forward the typed query instead. A flow
that ignores `ctx.input.query` then returns the same unfiltered page for every
keystroke — 200 OK, no error anywhere, and search that visibly does nothing. Both
seeded workflows honour it.

**Cursor and offset paging are not interchangeable.** These fields declare
`pagination: "CURSOR"`, so "Load more" advances on the previous page's
`endCursor`. Send an offset to a cursor flow and it silently re-serves page one
forever.

**Editing a config forks it.** The widget's config is the author's template,
shared by every customer. Saving from `ConfigForm` calls `configs.create({
forkFromWidgetId, installationId })` when nothing is pinned yet, so the customer's
answers land on their own copy and the template is untouched — verify by saving
in the demo and re-reading the template.

## Adapting it

The SDK is the published `@fastn-ai/embed` package — `npm install @fastn-ai/embed`
in your own app is the whole setup. There is no separate headless package: the
client is subpaths of the same install (`/headless`, `/headless/react`,
`/headless/domain`, `/headless/pickers`), and nothing loads unless imported.

Everything else is yours to replace: the inline styles, the layout, the copy.
The fastn parts are the provider, the hooks, and the domain helpers.
