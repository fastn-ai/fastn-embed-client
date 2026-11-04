import { defineConfig, type ProxyOptions } from "vite";
import react from "@vitejs/plugin-react";

const fastn: ProxyOptions = {
  target: process.env.VITE_PROXY_TARGET ?? "https://api.fastn.dev",
  changeOrigin: true,
  configure: (proxy) => {
    // Drop the browser's Origin so fastn sees an ordinary server-to-server
    // call. Forwarding http://localhost:5180 would put the request back in
    // front of the per-credential origin gate the proxy exists to avoid —
    // harmless while the key has no origins registered, a 403 the moment it
    // does.
    proxy.on("proxyReq", (proxyReq) => proxyReq.removeHeader("origin"));
  },
};

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5180,
    // Everything the SDK calls lives under /v1 (and the OAuth return under
    // /api/v1), so the browser talks to this origin and Vite forwards
    // server-side. Same-origin means no preflight and no CORS at all — which is
    // the point: api.fastn.dev's allowlist is a static deploy-time list plus each
    // key's registered origins, and no localhost is in either. The dashboard
    // solves its own local-dev problem the same way.
    //
    // A real partner serving from a registered origin does not need this block.
    proxy: {
      "/v1": fastn,
      "/api/v1": fastn,
    },
  },
});
