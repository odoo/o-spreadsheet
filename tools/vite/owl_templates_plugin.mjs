import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { getOwlTemplatesBundle } = require("../bundle_xml/bundle_xml_templates.cjs");

const VIRTUAL_ID = "virtual:o-spreadsheet-templates";
const RESOLVED_ID = "\0" + VIRTUAL_ID;
const SRC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../src");

/**
 * Expose the xml templates of `src/` as the default export of the virtual module
 * `virtual:o-spreadsheet-templates`, and reload the page when one of them changes.
 */
export function owlTemplatesPlugin() {
  return {
    name: "o-spreadsheet-owl-templates",
    resolveId(id) {
      return id === VIRTUAL_ID ? RESOLVED_ID : undefined;
    },
    load(id) {
      if (id === RESOLVED_ID) {
        return `export default ${JSON.stringify(getOwlTemplatesBundle(true))};`;
      }
    },
    configureServer(server) {
      server.watcher.add(path.join(SRC_DIR, "**/*.xml"));
    },
    handleHotUpdate({ file, server }) {
      if (!file.endsWith(".xml") || !file.startsWith(SRC_DIR)) {
        return;
      }
      const module = server.moduleGraph.getModuleById(RESOLVED_ID);
      if (module) {
        server.moduleGraph.invalidateModule(module);
      }
      server.ws.send({ type: "full-reload" });
      const relativePath = path.relative(server.config.root, file);
      server.config.logger.info(`\x1b[32mpage reload\x1b[39m \x1b[2m${relativePath}\x1b[22m`, {
        clear: true,
        timestamp: true,
      });
      return [];
    },
  };
}
