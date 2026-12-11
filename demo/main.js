// Don't remove unused import
// organize-imports-ignore
import { demoData, makeLargeDataset } from "./data.js";
import { makePivotDataset } from "./pivot.js";
import { PivotCellDialog } from "./pivot_cell_dialog.js";
import { currenciesData } from "./currencies.js";
import { WebsocketTransport } from "./transport.js";
import { FileStore } from "./file_store.js";
import { geoJsonService } from "./geo_json/geo_json_service.js";

const {
  xml,
  whenReady,
  onWillStart,
  onMounted,
  proxy,
  onWillUnmount,
  onError,
  markRaw,
  useListener,
  providePlugins,
  usePlugin,
} = owl;
const { Spreadsheet, Model } = o_spreadsheet;
const { topbarMenuRegistry } = o_spreadsheet.registries;
const { UuidGenerator } = o_spreadsheet.helpers;
const { Component, App } = o_spreadsheet.compatibility;
const { NotificationPlugin } = o_spreadsheet.owlPlugins;

topbarMenuRegistry.addChild("reload", ["file"], {
  name: "Clear & reload demo",
  sequence: 10,
  execute: async (env) => {
    await fetch(`http://${window.location.hostname}:9090/clear`);
    document.location.reload();
  },
  icon: "o-spreadsheet-Icon.CLEAR_AND_RELOAD",
  isEnabledOnLockedSheet: true,
});

topbarMenuRegistry.addChild("xlsx", ["file"], {
  name: "Save as XLSX",
  sequence: 20,
  execute: async (env) => {
    const doc = await env.model().exportXLSX();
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

let start;

class DemoNotificationPlugin extends NotificationPlugin {
  notifyUser = (notification) => {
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
    const element = document.querySelector(".o-spreadsheet") || document.body; // if we crash on launch, the spreadsheet is not mounted yet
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
  };
}

class Demo extends Component {
  setup() {
    providePlugins([DemoNotificationPlugin]);
    this.notificationPlugin = usePlugin(DemoNotificationPlugin);
    this.state = proxy({ key: 0, displayHeader: false });
    this.stateUpdateMessages = [];
    this.client = {
      id: UuidGenerator.uuidv4(),
      name: "Local",
    };
    this.fileStore = new FileStore();
    this.startInSafeMode = ["1", "true"].includes(
      new URLSearchParams(window.location.search).get("safe_mode")
    );

    topbarMenuRegistry.addChild("clear", ["file"], {
      name: "Clear",
      sequence: 10.5,
      execute: async () => {
        this.leaveCollaborativeSession();
        await fetch(`http://${window.location.hostname}:9090/clear`);
        await this.initiateConnection({});
        this.state.key = this.state.key + 1;
      },
      icon: "o-spreadsheet-Icon.CLEAR_AND_RELOAD",
      isEnabledOnLockedSheet: true,
    });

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

    topbarMenuRegistry.addChild("safe_mode", ["file"], {
      name: () => "Open in safe mode",
      sequence: 14,
      isReadonlyAllowed: true,
      isVisible: () => this.model.getters.isAutomaticEvaluationEnabled(),
      execute: () => {
        const urlParams = new URLSearchParams(window.location.search);
        urlParams.set("safe_mode", "true");
        window.location.search = urlParams.toString();
      },
      icon: "o-spreadsheet-Icon.CALCULATOR",
      isEnabledOnLockedSheet: true,
    });

    topbarMenuRegistry.addChild("display_header", ["view"], {
      name: () => (this.state.displayHeader ? "Hide header" : "Show header"),
      isReadonlyAllowed: true,
      execute: () => (this.state.displayHeader = !this.state.displayHeader),
      icon: "o-spreadsheet-Icon.DISPLAY_HEADER",
      isEnabledOnLockedSheet: true,
      sequence: 1000,
      separator: true,
    });

    topbarMenuRegistry.add("notify", {
      name: "Dummy notifications",
      sequence: 1000,
      isReadonlyAllowed: true,
    });

    topbarMenuRegistry.addChild("fake_notify_sticky", ["notify"], {
      name: "fake notify (sticky)",
      sequence: 13,
      isReadonlyAllowed: true,
      execute: () =>
        this.notificationPlugin.notifyUser({
          text: "I'm a sticky notification ! You want me to leave ? COME FIGHT WITH ME !!!",
          sticky: true,
          type: "warning",
        }),
      isEnabledOnLockedSheet: true,
    });

    topbarMenuRegistry.addChild("fake_notify_no_sticky", ["notify"], {
      name: "fake notify (no sticky)",
      sequence: 14,
      isReadonlyAllowed: true,
      execute: () =>
        this.notificationPlugin.notifyUser({
          text: "I'm not a sticky notification, Just a simple notification. So... CiaoByeBye, see you in another universe...",
          sticky: false,
          type: "warning",
        }),
      isEnabledOnLockedSheet: true,
    });

    topbarMenuRegistry.addChild("throw error", ["notify"], {
      name: "Uncaught error",
      sequence: 11,
      execute: () => a / 0,
      isEnabledOnLockedSheet: true,
    });

    topbarMenuRegistry.addChild("xlsxImport", ["file"], {
      name: "Import XLSX",
      sequence: 25,
      execute: async (env) => {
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
          this.leaveCollaborativeSession();
          await fetch("http://localhost:9090/clear");
          for (let i = 0; i < images.length; i++) {
            const blob = inputFiles[images[i]];
            const file = new File([blob], images[i].split("/").at(-1));
            const imageSrc = await this.fileStore.upload(file);
            inputFiles[images[i]] = { imageSrc };
          }
          await this.initiateConnection(inputFiles);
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

        const data = await env.model().exportData();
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
      execute: async (env) => {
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
          const data = JSON.parse(file);
          this.leaveCollaborativeSession();
          await fetch("http://localhost:9090/clear");
          await this.initiateConnection(data);
          this.state.key = this.state.key + 1;

          input.oncancel = input.remove;
          input.remove();
        });
        input.click();
      },
      icon: "o-spreadsheet-Icon.IMPORT_XLSX",
      isEnabledOnLockedSheet: true,
    });

    useListener(window, "beforeunload", this.leaveCollaborativeSession.bind(this));
    useListener(window, "unhandledrejection", this.notifyError.bind(this));
    useListener(window, "error", (ev) => {
      const message = ev.error || ev.message;
      console.error("Global error caught: ", message);
      if (message !== "ResizeObserver loop completed with undelivered notifications.") {
        this.notifyError();
      }
    });

    onWillStart(() => this.initiateConnection());

    onMounted(() => console.log("Mounted: ", Date.now() - start));
    onWillUnmount(this.leaveCollaborativeSession.bind(this));
    onError((error) => {
      console.error(error.cause || error);
      this.notifyError();
    });
  }

  notifyError() {
    this.notificationPlugin.notifyUser({
      text: "An unexpected error occurred. Open the developer console for details.",
      sticky: true,
      type: "warning",
    });
  }

  async initiateConnection(data = undefined) {
    this.transportService = new WebsocketTransport();
    try {
      const [history, _] = await Promise.all([
        this.fetchHistory(),
        this.transportService.connect(),
      ]);
      this.stateUpdateMessages = history;
    } catch (error) {
      console.warn(
        "Error while connecting to the collaborative server. Starting the spreadsheet without collaborative mode.",
        error
      );
      this.transportService = undefined;
      this.stateUpdateMessages = [];
    }
    this.createModel(data || demoData);
    // this.createModel(makePivotDataset(10_000));
    // this.createModel(makeLargeDataset(26, 10_000, ["numbers"]));
    //this.createModel(makeLargeDataset(26, 10_000, ["formulasSquished"]));
    // this.createModel(makeLargeDataset(26, 10_000, ["arrayFormulas"]));
    // this.createModel(makeLargeDataset(26, 10_000, ["vectorizedFormulas"]));
    // this.createModel({});
  }

  createModel(data) {
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    this.model = new Model(
      data,
      {
        external: {
          loadCurrencies: async () => currenciesData,
          fileStore: this.fileStore,
          geoJsonService: geoJsonService,
        },
        custom: {},
        transportService: this.transportService,
        client: this.client,
        mode: "normal",
        colorScheme: prefersDark ? "dark" : "light",
        automaticEvaluation: !this.startInSafeMode,
      },
      this.stateUpdateMessages
    );
    this.startInSafeMode = false;
    markRaw(this.model);
    o_spreadsheet.__DEBUG__ = o_spreadsheet.__DEBUG__ || {};
    o_spreadsheet.__DEBUG__.model = this.model;
    this.model.joinSession();
    this.activateFirstSheet();
  }

  activateFirstSheet() {
    const sheetId = this.model.getters.getActiveSheetId();
    const firstSheetId = this.model.getters.getSheetIds()[0];
    if (firstSheetId !== sheetId) {
      this.model.dispatch("ACTIVATE_SHEET", { sheetIdFrom: sheetId, sheetIdTo: firstSheetId });
    }
  }

  leaveCollaborativeSession() {
    this.model.leaveSession();
  }

  /**
   * Fetch the list of revisions of the server since the
   * start of the session.
   *
   * @returns {Promise}
   */
  async fetchHistory() {
    const result = await fetch(`http://${window.location.hostname}:9090`);
    return result.json();
  }
}

Demo.template = xml/* xml */ `
  <div t-if="this.state.displayHeader" class="d-flex flex flex-column justify-content w-100 h-100">
    <div class="p-3 border-bottom">A header</div>
    <div class="flex-fill">
      <Spreadsheet model="this.model" t-key="this.state.key"/>
    </div>
  </div>
  <div t-else="" class="w-100 h-100">
    <Spreadsheet model="this.model" t-key="this.state.key"/>
  </div>
  <PivotCellDialog model="this.model"/>
`;
Demo.components = { Spreadsheet, PivotCellDialog };
Demo.props = {};

// Setup code
async function setup() {
  const templates = await (await fetch("../build/o_spreadsheet.xml")).text();
  start = Date.now();

  const app = new App({ dev: true, templates });
  const root = app.createRoot(Demo);
  root.mount(document.body);
}

whenReady(setup);
