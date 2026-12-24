import { defineConfig, type Plugin } from "vitest/config";

// The policy goes into the built panel only (the dev server needs a websocket for reloads). connect-src 'none': the page never
// fetches anything once loaded. worker-src 'self': the timer worker (kit/core/timer.ts). The installer (web/public/install)
// is copied as it is and carries its own policy.
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; worker-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'";
const csp = (): Plugin => ({
  name: "csp-meta",
  apply: "build",
  transformIndexHtml: (html) => html.replace('<meta charset="utf-8" />', `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
});

export default defineConfig({
  root: process.env.VITEST ? "." : "web",
  base: "./",
  plugins: [csp()],
  oxc: { jsx: { runtime: "automatic", importSource: "preact" } },
  worker: { format: "es" },
  build: { target: "es2022", outDir: "../dist", emptyOutDir: true, sourcemap: false, assetsInlineLimit: 0, modulePreload: { polyfill: false } },
  test: { include: ["tests/**/*.test.ts"], environment: "node" },
});
