import { defineConfig } from "cf/config";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "fastn-embed-client",
    compatibilityDate: "2026-11-01",
    entrypoint,
    observability: { enabled: true },
    assets: {
      notFoundHandling: "single-page-application",
      // The token route and the fastn proxy. Everything else is the built app.
      runWorkerFirst: ["/api/*", "/v1/*"],
    },
  },
});
