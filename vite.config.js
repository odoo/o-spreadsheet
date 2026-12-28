import { createRequire } from "node:module";
import { defineConfig } from "vite";
import { owlTemplatesPlugin } from "./tools/vite/owl_templates_plugin.mjs";

const { bundle } = createRequire(import.meta.url)("./tools/bundle.cjs");

const external = ["@odoo/owl", "chart.js", "chart.js/auto", "luxon"];
const globals = {
  "@odoo/owl": "owl",
  "chart.js": "Chart",
  "chart.js/auto": "Chart",
  luxon: "luxon",
};

/** Library bundles (`vite build`): esm, cjs, iife and minified iife. */
function getLibraryConfig() {
  const common = { globals, banner: bundle.jsBanner(), outro: bundle.outro() };
  const iife = { ...common, format: "iife", name: "o_spreadsheet", extend: true };
  return {
    publicDir: false,
    build: {
      outDir: "dist",
      // `dist/` also receives the declarations and the xml bundle, produced by other scripts
      emptyOutDir: false,
      minify: false,
      lib: { entry: "src/index.ts", name: "o_spreadsheet" },
      rolldownOptions: {
        external,
        checks: { circularDependency: true },
        optimization: { inlineConst: false },
        output: [
          { ...common, format: "esm", entryFileNames: "o-spreadsheet.esm.js" },
          { ...common, format: "cjs", entryFileNames: "o-spreadsheet.cjs" },
          { ...iife, entryFileNames: "o-spreadsheet.iife.js" },
          { ...iife, minify: true, entryFileNames: "o-spreadsheet.iife.min.js" },
        ],
      },
    },
  };
}

export default defineConfig(({ command }) => {
  if (command === "build") {
    return getLibraryConfig();
  }
  // dev server: serves the demo, with the sources loaded as native es modules
  return {
    plugins: [owlTemplatesPlugin()],
    server: { host: "127.0.0.1", port: 8080, open: "/demo/" },
  };
});
