/**
 * This file will be run before each test file
 */
// @ts-ignore

import { App } from "@odoo/owl";
import * as ChartHelpers from "chart.js";
import Chart from "chart.js/auto"; /* Need to be imported before Path2D is mocked in window by canvas.mock.ts */
import "chartjs-adapter-luxon";
import { HEADER_HEIGHT, HEADER_WIDTH, setDefaultSheetViewSize } from "../../src/constants";
import "../../src/types/chart/chartjs_tree_map_type";
import { getCompiledTemplates } from "../../tools/owl_templates/compile_templates.cjs";
import {
  extendMockGetBoundingClientRect,
  mockGetBoundingClientRect,
  resetMockGetBoundingClientRect,
} from "../test_helpers/mock_helpers";
import "./canvas.mock";
import { defineMissingJSDomClipboardProperties, mockNavigatorClipboard } from "./clipboard.mock";
import "./jest_extend";
import "./polyfill";
import "./resize_observer.mock";
import { Resizers } from "./resize_observer.mock";

// Mock getCanvas for all imports
jest.mock("../../src/helpers/text_helper", () => {
  const actual = jest.requireActual("../../src/helpers/text_helper");
  return {
    ...actual,
    getCanvas: () => new (require("./canvas.mock").MockCanvasRenderingContext2D)(),
  };
});

jest.mock("../../src/helpers/figures/charts/chart_ui_common", () => {
  return {
    ...jest.requireActual("../../src/helpers/figures/charts/chart_ui_common"),
    chartToImageUrl: () => "data:image/png;base64,randomDataThatIsActuallyABase64Image",
  };
});

jest.mock("../../src/constants", () => {
  // This ensure the tested snapshot UI test are not dependent on the user machine
  const actual = jest.requireActual("../../src/constants");
  return { ...actual, DEFAULT_FONT: "Roboto", USABLE_FONTS: actual.POSSIBLE_FONTS };
});

window.Chart = Object.assign(Chart, ChartHelpers);
window.alert = () => {};
window.confirm = () => true;

/**
 * jsdom implements `window.requestAnimationFrame` with a real ~16ms timer, which `nextTick()` and
 * the other test helpers do not wait for or control (they only patch the rAF used by the Owl
 * scheduler). Code relying on it, such as the grid animations started by `RendererPlugin.startAnimation`
 * whenever a cell looks different between two draws, would then draw again at a time depending on
 * the machine load: a test asserting on the number of draws passes on an idle machine and fails on
 * a loaded one. Animation frames never run unless a test explicitly mocks `requestAnimationFrame`
 * (or uses jest fake timers) to drive them.
 */
window.requestAnimationFrame = () => 1;
window.cancelAnimationFrame = () => {};

declare global {
  interface Window {
    resizers: Resizers;
    Chart: typeof Chart & typeof ChartHelpers;
  }
}

function registerOwlTemplates() {
  const templates = getCompiledTemplates();
  for (const tName in templates) {
    App.registerTemplate(tName, templates[tName]);
  }
}

class PointerEventPolyfill extends MouseEvent {
  pointerId: number;
  constructor(type: string, eventInitDict: PointerEventInit) {
    super(type, eventInitDict);
    this.pointerId = eventInitDict.pointerId ?? 0;
  }
}

beforeAll(() => {
  registerOwlTemplates();
  setDefaultSheetViewSize(1000);
  Object.defineProperty(Element.prototype, "innerText", {
    get: function () {
      return this.textContent;
    },
    set: function (value) {
      this.textContent = value;
      this.innerHTML = value;
    },
  });

  HTMLDivElement.prototype.scrollTo = function (
    x: ScrollToOptions | undefined | number,
    y?: number
  ) {
    if (typeof x === "number" && typeof y === "number") {
      this.scrollTop = y;
      this.scrollLeft = x;
    } else if (typeof x === "object" && x !== null) {
      const options = x as ScrollToOptions;
      this.scrollTop = options["top"] ?? this.scrollTop;
      this.scrollLeft = options["left"] ?? this.scrollLeft;
    }
  };

  console.debug = () => {};

  // Not implemented in JSDOM
  Element.prototype.animate = jest.fn().mockReturnValue({
    finished: Promise.resolve(),
    addEventListener: () => {},
    removeEventListener: () => {},
  });

  // @ts-ignore
  window.PointerEvent = PointerEventPolyfill;

  window.matchMedia = () =>
    ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    } as unknown as MediaQueryList);

  Element.prototype.scrollIntoView = () => {};
  defineMissingJSDomClipboardProperties();
});

beforeEach(() => {
  mockNavigatorClipboard();
  jest
    .spyOn(HTMLDivElement.prototype, "clientHeight", "get")
    .mockImplementation(function (this: HTMLDivElement) {
      const grid = this.className.includes("o-grid-overlay");
      if (grid) {
        return 985;
      }
      return 0;
    });
  jest
    .spyOn(HTMLDivElement.prototype, "clientWidth", "get")
    .mockImplementation(function (this: HTMLDivElement) {
      if (this.className.includes("o-grid-overlay")) {
        return 985;
      }
      return 0;
    });
  HTMLElement.prototype.scrollIntoView = () => {};
  jest
    .spyOn(HTMLCanvasElement.prototype, "toBlob")
    .mockImplementation(function (callback: BlobCallback, type?: string) {
      const data = new Uint8Array(length);
      const blob = new window.Blob([data], { type });
      setTimeout(() => callback(blob), 0);
    });
  // light-dark() colors are not supported in the color parser used by jsdom. Mock the setColor to avoid parsing color issues
  jest
    .spyOn(CSSStyleDeclaration.prototype, "color", "set")
    .mockImplementation(function (this: CSSStyleDeclaration, color: string) {
      // @ts-ignore
      this._setProperty("color", color);
    });

  // offsetParent should return the nearest positioned ancestor, or null if an ancestor has `display: none`
  jest
    .spyOn(HTMLElement.prototype, "offsetParent", "get")
    .mockImplementation(function (this: HTMLElement) {
      for (let element: HTMLElement | null = this; element; element = element.parentElement) {
        if (getComputedStyle(element).display === "none" || element.classList.contains("d-none")) {
          return null;
        }
      }

      if (
        getComputedStyle(this).position === "fixed" ||
        this.classList.contains("position-fixed")
      ) {
        return null;
      }

      if (["html", "body"].includes(this.tagName.toLowerCase())) {
        return null;
      }

      return this.parentElement; // should be nearest positioned ancestor, but simplified for tests
    });

  /** this is the magic shit
   * ensures that we properly load every files from the library but
   * this needs to happen after we mock the said files. Otherwise,
   * the functions that should be mocked will already have been imported
   * and linked to other functions, making them un-mockable
   */
  require("../../src");
});

beforeEach(() => {
  resetMockGetBoundingClientRect();
  mockGetBoundingClientRect();
  extendMockGetBoundingClientRect({
    "o-spreadsheet": () => ({
      x: 0,
      y: 0,
      width: 1000 + HEADER_WIDTH,
      height: 1000 + HEADER_HEIGHT,
    }),
    "o-grid": () => ({ x: 0, y: 0, width: 1000 + HEADER_WIDTH, height: 1000 + HEADER_HEIGHT }),
    "o-grid-container": () => ({
      x: 0,
      y: 0,
      width: 1000 + HEADER_WIDTH,
      height: 1000 + HEADER_HEIGHT,
    }),
    // "o-grid-overlay": () => ({ x: HEADER_WIDTH, y: HEADER_HEIGHT, width: 1000 + HEADER_WIDTH, height: 1000 + HEADER_HEIGHT }),
    "o-fullscreen-figure": () => ({ x: 0, y: 0, width: 1000, height: 1000 }),
  });
});

afterEach(() => {
  window.resizers.removeAll();
  document.getSelection()?.removeAllRanges();
  executeCleanups();
});

const cleanUps: (() => void)[] = [];

export function registerCleanup(cleanupFn: () => void) {
  cleanUps.push(cleanupFn);
}

function executeCleanups() {
  let cleanupFn: (() => void) | undefined;
  while ((cleanupFn = cleanUps.pop())) {
    cleanupFn();
  }
}

let error = null;

beforeEach(() => {
  error = null;
  jest.spyOn(console, "error").mockImplementation((e) => {
    error = e;
  });
  jest.spyOn(console, "warn").mockImplementation((e) => {
    error = e;
  });
});

afterEach(() => {
  if (error) {
    throw error;
  }
});
