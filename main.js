import { demoData } from "./data.js";
import { currenciesData } from "./currencies.js";
import { geoJsonService } from "./geo_json/geo_json_service.js";

const { xml, whenReady, proxy, markRaw } = owl;

const { Spreadsheet, Model } = o_spreadsheet;
const { topbarMenuRegistry } = o_spreadsheet.registries;
const { useStoreProvider } = o_spreadsheet.stores;
const { Component, App } = o_spreadsheet.compatibility;

/**
 * There is no server on GitHub Pages: uploaded images are kept in memory
 * as object URLs for the lifetime of the page.
 */
class LocalFileStore {
  async upload(file) {
    return URL.createObjectURL(file);
  }

  async delete(path) {
    URL.revokeObjectURL(path);
  }

  async getFile(path) {
    const response = await fetch(path);
    return await response.blob();
  }
}

topbarMenuRegistry.addChild("xlsx", ["file"], {
  name: "Save as XLSX",
  sequence: 20,
  execute: async (env) => {
    const doc = await env.model.exportXLSX();
    const zip = new JSZip();
    for (const file of doc.files) {
      if (file.imageSrc) {
        const fetchedImage = await fetch(file.imageSrc).then((response) => response.blob());
        zip.file(file.path, fetchedImage);
      } else {
        zip.file(file.path, file.content.replaceAll(` xmlns=""`, ""));
      }
    }
    zip.generateAsync({ type: "blob" }).then(function (blob) {
      saveAs(blob, doc.name);
    });
  },
  icon: "o-spreadsheet-Icon.EXPORT_XLSX",
  isEnabledOnLockedSheet: true,
});

class Demo extends Component {
  setup() {
    this.state = proxy({ key: 0 });
    this.fileStore = new LocalFileStore();
    this.notifyUser = this.notifyUser.bind(this);
    const stores = useStoreProvider();

    topbarMenuRegistry.addChild("readonly", ["file"], {
      name: "Open in read-only",
      sequence: 11,
      isVisible: () => this.model.config.mode !== "readonly",
      execute: () => this.model.updateMode("readonly"),
      icon: "o-spreadsheet-Icon.OPEN_READ_ONLY",
      isEnabledOnLockedSheet: true,
    });

    topbarMenuRegistry.addChild("dashboard", ["file"], {
      name: "Open in dashboard",
      sequence: 12,
      isReadonlyAllowed: true,
      isVisible: () => this.model.config.mode !== "dashboard",
      execute: () => this.model.updateMode("dashboard"),
      icon: "o-spreadsheet-Icon.OPEN_DASHBOARD",
      isEnabledOnLockedSheet: true,
    });

    topbarMenuRegistry.addChild("dark_mode", ["file"], {
      name: "Toggle dark mode",
      sequence: 12.5,
      isReadonlyAllowed: true,
      execute: () => {
        this.model.dispatch("UPDATE_COLOR_SCHEME", {
          colorScheme: this.model.getters.isDarkMode() ? "light" : "dark",
        });
      },
      icon: "o-spreadsheet-Icon.DARK_MODE",
      isEnabledOnLockedSheet: true,
    });

    topbarMenuRegistry.addChild("read_write", ["file"], {
      name: "Open with write access",
      sequence: 13,
      isReadonlyAllowed: true,
      isVisible: () => this.model.config.mode !== "normal",
      execute: () => this.model.updateMode("normal"),
      icon: "o-spreadsheet-Icon.OPEN_READ_WRITE",
      isEnabledOnLockedSheet: true,
    });

    topbarMenuRegistry.addChild("xlsxImport", ["file"], {
      name: "Import XLSX",
      sequence: 25,
      execute: async () => {
        const input = document.createElement("input");
        input.setAttribute("type", "file");
        input.setAttribute("style", "display: none");
        document.body.appendChild(input);
        input.addEventListener("change", async () => {
          if (input.files.length <= 0) {
            return false;
          }
          const myjszip = new JSZip();
          const zip = await myjszip.loadAsync(input.files[0]);
          const files = Object.keys(zip.files);
          const images = [];
          const contents = await Promise.all(
            files.map((file) => {
              if (file.includes("media/image")) {
                images.push(file);
                return zip.files[file].async("blob");
              }
              return zip.files[file].async("text");
            })
          );
          const inputFiles = {};
          for (let i = 0; i < contents.length; i++) {
            inputFiles[files[i]] = contents[i];
          }
          for (let i = 0; i < images.length; i++) {
            const blob = inputFiles[images[i]];
            const file = new File([blob], images[i].split("/").at(-1));
            const imageSrc = await this.fileStore.upload(file);
            inputFiles[images[i]] = { imageSrc };
          }
          this.createModel(inputFiles);
          stores.resetStores();
          this.state.key = this.state.key + 1;

          // note : the onchange won't be called if we cancel the dialog w/o selecting a file, so this won't be called.
          // It's kinda annoying (or not possible?) to fire an event on close, so the hidden input will just stay there
          input.remove();
        });
        input.click();
      },
      icon: "o-spreadsheet-Icon.IMPORT_XLSX",
      isEnabledOnLockedSheet: true,
    });

    topbarMenuRegistry.addChild("osheetExport", ["file"], {
      name: "Download as OSHEET",
      sequence: 28,
      execute: async (env) => {
        const date = new Date();
        const num2date = (num) => num.toString().padStart(2, "0");
        const name = `${date.getFullYear()}${num2date(date.getMonth() + 1)}${num2date(
          date.getDate()
        )}${num2date(date.getHours())}${num2date(date.getMinutes())}.osheet.json`;

        const data = await env.model.exportData();
        saveAs(
          new Blob([JSON.stringify(data)], {
            type: "application/json",
          }),
          name
        );
      },
      icon: "o-spreadsheet-Icon.EXPORT_XLSX",
      isEnabledOnLockedSheet: true,
    });

    topbarMenuRegistry.addChild("osheetImport", ["file"], {
      name: "Import OSHEET",
      sequence: 30,
      execute: async () => {
        const input = document.createElement("input");
        input.setAttribute("type", "file");
        input.setAttribute("style", "display: none");
        input.setAttribute("accept", ".json");
        document.body.appendChild(input);
        input.addEventListener("change", async () => {
          if (input.files.length <= 0) {
            return false;
          }
          const file = await input.files[0].text();
          this.createModel(JSON.parse(file));
          stores.resetStores();
          this.state.key = this.state.key + 1;
          input.remove();
        });
        input.click();
      },
      icon: "o-spreadsheet-Icon.IMPORT_XLSX",
      isEnabledOnLockedSheet: true,
    });

    this.createModel(demoData);
  }

  createModel(data) {
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    this.model = new Model(data, {
      external: {
        loadCurrencies: async () => currenciesData,
        fileStore: this.fileStore,
        geoJsonService: geoJsonService,
      },
      custom: {},
      mode: "normal",
      colorScheme: prefersDark ? "dark" : "light",
    });
    markRaw(this.model);
    o_spreadsheet.__DEBUG__ = o_spreadsheet.__DEBUG__ || {};
    o_spreadsheet.__DEBUG__.model = this.model;
  }

  notifyUser(notification) {
    const div = document.createElement("div");
    const text = document.createTextNode(notification.text);
    div.appendChild(text);
    div.classList.add(
      "o-test-notification",
      "bg-white",
      "p-3",
      "shadow",
      "rounded",
      notification.type
    );
    const element = document.querySelector(".o-spreadsheet") || document.body;
    div.onclick = () => {
      element.removeChild(div);
    };
    element.appendChild(div);

    if (!notification.sticky) {
      setTimeout(() => {
        if (document.body.contains(div)) {
          element.removeChild(div);
        }
      }, 5000);
    }
  }
}

Demo.template = xml/* xml */ `
  <div class="w-100 h-100">
    <Spreadsheet model="this.model" t-key="this.state.key" notifyUser="this.notifyUser"/>
  </div>`;
Demo.components = { Spreadsheet };
Demo.props = {};

// Setup code
async function setup() {
  const templates = await (await fetch("o_spreadsheet.xml")).text();
  const app = new App({ dev: true, templates });
  const root = app.createRoot(Demo);
  root.mount(document.body);
}

whenReady(setup);
