# fastn client demo

A partner-style integrations screen built entirely on
[`@fastn-ai/embed/headless`](https://www.npmjs.com/package/@fastn-ai/embed), installed
from npm like any partner would. No iframe, no fastn CSS, no fastn components —
every pixel here is ordinary React you could replace with your own design system
without touching the fastn wiring.

It exists to answer one question: *what does using this actually look like?*

## Run it

```bash
cp .env.example .env      # fill in FASTN_API_KEY and FASTN_CUSTOMER_ID
npm install
npm run dev
```

Then open http://localhost:5180.

`npm run dev` starts two things: a ~40-line Node token server on `:8787` and the
Vite app on `:5180`. If either dies the other stops too and says which one went —
running only half of this produces a page that loads and silently fails every
request, which is not a state worth debugging. Run them separately with
`npm run dev:server` and `npm run dev:web` if you want that split deliberately.

Forgot the `.env`? `npm run dev` tells you, rather than starting anyway.

### Getting the two values

- **`FASTN_API_KEY`** — Settings → API Keys in the fastn dashboard. Create a
  **live** key.
- **`FASTN_CUSTOMER_ID`** — the customer (end org) you want to act for. The
  Widget Builder's Embed panel shows the id for whichever customer you select.

### The thing that will bite you first

If every request fails with a bare `Failed to fetch` and nothing appears in the
network tab, it is CORS. The browser blocked the call before it left the page.

Add this app's origin (`http://localhost:5180`) to `allowedOrigins` on the API
key that mints your tokens. A key with no origins is unrestricted, so this only
happens once you have set them — and setting them is what makes a key safe to
mint browser tokens from.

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

`server/token-server.mjs` is the whole backend. The only line that matters for
security is where `endOrgId` comes from: **your session, never the request body.**
Otherwise any caller can mint a token for any customer you have.

## What each file shows

| File | Shows |
|---|---|
| `server/token-server.mjs` | The token exchange. The backend half, complete. |
| `src/App.tsx` | `FastnProvider` and the `getToken` callback. |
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

`App.tsx` passes `VITE_FASTN_ENTRY_ID` (defaulting to `"111"`), which is the v2
shape of what the v1 test app did by handing a fixed `configurationId` to its
configuration form.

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
