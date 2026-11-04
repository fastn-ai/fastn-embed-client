import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cloudflare } from "@cloudflare/vite-plugin";

// The Cloudflare plugin runs worker/index.ts inside `vite dev` too, so the token
// route and the same-origin fastn proxy behave locally exactly as they do once
// deployed.
export default defineConfig({
  plugins: [react(), cloudflare()],
  server: { port: 5180 },
});
