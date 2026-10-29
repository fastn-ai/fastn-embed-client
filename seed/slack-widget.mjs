/**
 * Seed the Slack widget the demo's Integrations tab configures.
 *
 * The demo works against whatever a workspace already has, but its most
 * interesting screen — a config field whose choices are fetched live from the
 * customer's own Slack — needs a widget that actually declares one. This script
 * creates that widget, so the dynamic-options path is reproducible instead of
 * living only in whoever's database happened to have it.
 *
 * It is modelled on a real production setup: two multi-selects (users and
 * channels), each backed by its own workflow, each cursor-paged and searchable.
 *
 *   node --env-file=.env seed/slack-widget.mjs
 *
 * Idempotent — re-running reuses what exists rather than duplicating. Requires
 * .env (see .env.example) and a Slack connector in the workspace.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const BASE = process.env.FASTN_BASE_URL ?? "http://localhost:3000";
const KEY = process.env.FASTN_API_KEY;

if (!KEY) {
  console.error("FASTN_API_KEY is not set. Run this via: node --env-file=.env seed/slack-widget.mjs");
  process.exit(1);
}

async function api(path, init = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${KEY}`,
      "content-type": "application/json",
      ...init.headers,
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`${init.method ?? "GET"} ${path} -> ${res.status} ${JSON.stringify(body)}`);
  }
  return body.data ?? body;
}

/**
 * Reuse a workflow with this slug if one exists, so re-runs stay clean.
 *
 * Match on slug, not name: the server camel-cases `name` on the way in, so a
 * workflow created as "slack-users" comes back named "slackUsers" and a
 * name-based lookup creates a duplicate on every run.
 */
async function upsertWorkflow(slug, file) {
  const code = readFileSync(join(here, file), "utf8");
  const existing = (await api("/api/v1/workflows")).find((w) => w.slug === slug);
  if (existing) {
    await api(`/api/v1/workflows/${existing.id}`, { method: "PUT", body: JSON.stringify({ code }) });
    console.log(`  workflow ${existing.id} ${slug} (updated)`);
    return existing.id;
  }
  const created = await api("/api/v1/workflows", {
    method: "POST",
    body: JSON.stringify({ name: slug, slug, code, tier: "instant" }),
  });
  console.log(`  workflow ${created.id} ${slug} (created)`);
  return created.id;
}

/**
 * One dynamic multi-select. `searchable: true` is a promise the *workflow*
 * keeps: it tells the client to stop filtering locally and forward the typed
 * query, so a flow that ignores `ctx.input.query` looks broken to the user
 * while every request still returns 200.
 */
const dynamicField = (key, flowId, configId, pageSize) => ({
  id: `configure.item.${key}`,
  key,
  label: "",
  type: "array",
  category: "enum_choice",
  optionsSource: {
    mode: "dynamic",
    flowId,
    fieldId: `configure.item.${key}`,
    configId,
    pageSize,
    dependsOn: [],
    pagination: "CURSOR",
    searchable: true,
  },
});

const textField = (key) => ({
  id: `configure.item.${key}`,
  key,
  label: "",
  type: "text",
  category: "required_default",
});

async function main() {
  console.log(`Seeding against ${BASE}`);

  const connectors = await api("/api/v1/connectors");
  const slack = connectors.find((c) => c.slug === "slack" || c.name === "Slack");
  if (!slack) throw new Error("No Slack connector in this workspace — add one first.");
  console.log(`  connector ${slack.id} Slack`);

  const providers = await api(`/api/v1/auth-providers?connectorId=${slack.id}`);
  const provider = providers[0];
  if (!provider) throw new Error(`Slack connector ${slack.id} has no auth provider.`);
  console.log(`  authProvider ${provider.id}`);

  const usersFlow = await upsertWorkflow("slack-users", "slack-users.js");
  const channelsFlow = await upsertWorkflow("slack-channels", "slack-channels.js");

  const widgets = await api("/api/v1/widgets");
  let widget = widgets.find((w) => w.name === "Slack");
  if (!widget) {
    // Widget create takes snake_case in and hands camelCase back. A camelCase
    // body is not a validation error — it is read as "no connectors given".
    widget = await api("/api/v1/widgets", {
      method: "POST",
      body: JSON.stringify({
        name: "Slack",
        activation_mode: "SINGLE_ACTIVATION",
        connector_refs: [{ connector_id: slack.id, auth_provider_id: provider.id }],
      }),
    });
    console.log(`  widget ${widget.id} Slack (created)`);
  } else {
    console.log(`  widget ${widget.id} Slack (exists)`);
  }

  const configs = await api(`/api/v1/configs?widget_id=${widget.id}`);
  const configId = "configureSlack";
  const config = {
    configId,
    entities: [
      {
        id: "configure",
        // v1's enableMultiConfigs. Stated rather than left to be inferred: a
        // single-config entity's configuration is an array too, so a consumer
        // reading the shape cannot tell the two apart.
        enableMultiConfigs: true,
        configuration: {
          id: "configure",
          type: "array",
          value: [{ id: "", users: [], channels: [], connectorId: "" }],
          item: {
            id: "configure.item",
            type: "object",
            fields: [
              textField("id"),
              textField("connectorId"),
              dynamicField("users", usersFlow, configId, 200),
              dynamicField("channels", channelsFlow, configId, 10),
            ],
          },
        },
      },
    ],
  };

  if (configs[0]) {
    await api(`/api/v1/configs/${configs[0].id}`, {
      method: "PUT",
      body: JSON.stringify({ config }),
    });
    console.log(`  config ${configs[0].id} (updated)`);
  } else {
    const created = await api("/api/v1/configs", {
      method: "POST",
      body: JSON.stringify({ widget_id: widget.id, config }),
    });
    console.log(`  config ${created.id} (created)`);
  }

  console.log("\nDone. Open the demo, switch to Integrations, and configure the Slack setup.");
}

main().catch((err) => {
  console.error(`\n${err.message}`);
  process.exit(1);
});
