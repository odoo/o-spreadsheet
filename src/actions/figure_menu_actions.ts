import { UID } from "..";
import { convertImageToPng } from "../components/helpers/convert_image_to_png";
import { downloadFile } from "../components/helpers/dom_helpers";
import { SidePanelPlugin } from "../components/side_panel/side_panel/side_panel_plugin";
import { getPoppedOutChartAnchor } from "../helpers/carousel_helpers";
import { chartToImageFile, chartToImageUrl } from "../helpers/figures/charts/chart_ui_common";
import { getMaxFigureSize } from "../helpers/figures/figure/figure";
import { UuidGenerator } from "../helpers/uuid";
import { ClipboardPlugin } from "../owl_plugins/clipboard_owl_plugin";
import { ImageProviderPlugin } from "../owl_plugins/image_provider_owl_plugin";
import { IsSmallPlugin } from "../owl_plugins/is_small_plugin";
import { NavigatorClipboardPlugin } from "../owl_plugins/navigator_clipboard_plugin";
import { NotificationPlugin } from "../owl_plugins/notification_owl_plugin";
import { _t } from "../translation";
import { SpreadsheetActionEnv } from "../types/spreadsheet_env";
import { xmlEscape } from "../xlsx/helpers/xml_helpers";
import { Action, ActionSpec, createActions } from "./action";
import * as ACTIONS from "./menu_items_actions";

export function getChartMenuActions(figureId: UID, env: SpreadsheetActionEnv): Action[] {
  const chartId = env.model().getters.getChartIdFromFigureId(figureId);
  if (!chartId) {
    return [];
  }
  const menuItemSpecs: ActionSpec[] = [
    getMergeCarouselMenuItem(figureId, env),
    {
      id: "edit",
      name: _t("Edit"),
      execute: () => {
        env.model().dispatch("SELECT_FIGURE", { figureId });
        env.getPlugin(SidePanelPlugin).open("ChartPanel");
      },
      icon: "o-spreadsheet-Icon.EDIT",
      isEnabled: (env) => !env.getPlugin(IsSmallPlugin).isSmall(),
    },
    getCopyMenuItem(figureId, env),
    getCutMenuItem(figureId, env),
    {
      id: "paste_into_chart",
      name: _t("Paste and create carousel"),
      execute: (env) => {
        env.model().dispatch("SELECT_FIGURE", { figureId });
        return ACTIONS.PASTE_ACTION(env);
      },
      icon: "o-spreadsheet-Icon.PASTE",
      isVisible: (env) => env.getPlugin(ClipboardPlugin).canPasteChartsOrUniqueZone(figureId),
    },
    getCopyAsImageMenuItem(figureId, env),
    getDownloadChartMenuItem(figureId, env),
    getDeleteMenuItem(figureId, env),
  ];
  return createActions(menuItemSpecs).filter((action) =>
    env.model().getters.isReadonly() ? action.isReadonlyAllowed : true
  );
}

export function getImageMenuActions(figureId: UID, env: SpreadsheetActionEnv): Action[] {
  const menuItemSpecs: ActionSpec[] = [
    getCopyMenuItem(figureId, env, _t("Image copied to clipboard")),
    getReadonlyImageCopyMenuItem(figureId, env),
    getCutMenuItem(figureId, env),
    {
      id: "reset_size",
      name: _t("Reset size"),
      execute: async () => {
        const imageProvider = env.getPlugin(ImageProviderPlugin);
        const sheetId = env.model().getters.getActiveSheetId();
        const figure = env.model().getters.getFigure(sheetId, figureId);
        if (!figure) {
          return;
        }
        const imagePath = env.model().getters.getImagePath(figureId);
        const size =
          env.model().getters.getImageSize(figureId) ??
          (await imageProvider.getImageOriginalSize(imagePath));
        if (!env.model().getters.getImageSize(figureId)) {
          const image = env.model().getters.getImage(figureId);
          image.size = size;
        }
        const { col, row } = figure;
        const { height, width } = getMaxFigureSize(size);
        env.model().dispatch("UPDATE_FIGURE", {
          sheetId,
          figureId,
          height,
          width,
          col,
          row,
        });
      },
      icon: "o-spreadsheet-Icon.REFRESH",
    },
    {
      id: "download",
      name: _t("Download"),
      execute: async () => {
        env.model().dispatch("SELECT_FIGURE", { figureId });
        const path = env.model().getters.getImagePath(figureId);
        downloadFile(path, "image");
      },
      icon: "o-spreadsheet-Icon.DOWNLOAD",
      isReadonlyAllowed: true,
    },
    getDeleteMenuItem(figureId, env),
  ];
  return createActions(menuItemSpecs).filter((action) =>
    env.model().getters.isReadonly() ? action.isReadonlyAllowed : true
  );
}

export function getCarouselMenuActions(figureId: UID, env: SpreadsheetActionEnv): Action[] {
  const isChartSelected = (env: SpreadsheetActionEnv) =>
    env.model().getters.getSelectedCarouselItem(figureId)?.type === "chart";
  const menuItemSpecs: ActionSpec[] = [
    {
      id: "edit_carousel",
      name: _t("Edit carousel"),
      execute: () => {
        env.model().dispatch("SELECT_FIGURE", { figureId });
        env.getPlugin(SidePanelPlugin).open("CarouselPanel", { figureId });
      },
      icon: "o-spreadsheet-Icon.EDIT",
      isEnabled: (env) => !env.getPlugin(IsSmallPlugin).isSmall(),
    },
    {
      ...getCopyMenuItem(figureId, env, _t("Carousel copied to clipboard")),
      name: _t("Copy carousel"),
    },
    { ...getCutMenuItem(figureId, env), name: _t("Cut carousel") },
    {
      id: "paste_into_carousel",
      name: _t("Paste into carousel"),
      execute: (env) => {
        env.model().dispatch("SELECT_FIGURE", { figureId });
        return ACTIONS.PASTE_ACTION(env);
      },
      icon: "o-spreadsheet-Icon.PASTE",
      isVisible: (env) => env.getPlugin(ClipboardPlugin).canPasteChartsOrUniqueZone(figureId),
    },
    {
      ...getDeleteMenuItem(figureId, env),
      name: _t("Delete carousel"),
      separator: true,
    },

    {
      id: "edit_chart",
      name: _t("Edit chart"),
      execute: () => {
        env.model().dispatch("SELECT_FIGURE", { figureId });
        env.getPlugin(SidePanelPlugin).open("ChartPanel", {});
      },
      icon: "o-spreadsheet-Icon.EDIT",
      isEnabled: (env) => !env.getPlugin(IsSmallPlugin).isSmall(),
      isVisible: isChartSelected,
    },
    {
      ...getCopyAsImageMenuItem(figureId, env),
      isVisible: isChartSelected,
      name: _t("Copy chart as image"),
    },
    {
      ...getDownloadChartMenuItem(figureId, env),
      isVisible: isChartSelected,
      name: _t("Download chart"),
    },
    {
      id: "popout_chart",
      name: _t("Pop out chart"),
      icon: "o-spreadsheet-Icon.EXTERNAL",
      execute: () => {
        const selectedItem = env.model().getters.getSelectedCarouselItem(figureId);
        if (!selectedItem || selectedItem.type !== "chart") {
          return;
        }
        const sheetId = env.model().getters.getActiveSheetId();
        const anchor = getPoppedOutChartAnchor(env, sheetId, figureId);
        env.model().dispatch("POPOUT_CHART_FROM_CAROUSEL", {
          carouselId: figureId,
          chartId: selectedItem.chartId,
          sheetId,
          ...anchor,
        });
      },
      isVisible: isChartSelected,
    },
    {
      id: "delete_carousel_item",
      name: (env) => {
        const item = env.model().getters.getSelectedCarouselItem(figureId);
        return item?.type === "chart" ? _t("Delete chart") : _t("Delete data view");
      },
      execute: () => {
        const index = env.model().getters.getSelectedCarouselItemIndex(figureId);
        if (index === undefined) {
          return;
        }
        const carousel = env.model().getters.getCarousel(figureId);
        const items = carousel.items.filter((_, i) => i !== index);
        env.model().dispatch("UPDATE_CAROUSEL", {
          figureId,
          sheetId: env.model().getters.getActiveSheetId(),
          definition: env.model().getters.carouselToCarouselData({ ...carousel, items }),
        });
      },
      icon: "o-spreadsheet-Icon.TRASH",
      isVisible: (env) => env.model().getters.getCarousel(figureId).items.length >= 1,
    },
  ];
  return createActions(menuItemSpecs).filter((action) =>
    env.model().getters.isReadonly() ? action.isReadonlyAllowed : true
  );
}

function getCopyMenuItem(
  figureId: UID,
  env: SpreadsheetActionEnv,
  copiedNotificationMessage?: string
): ActionSpec {
  return {
    id: "copy",
    name: _t("Copy"),
    shortcut: "Ctrl+C",
    execute: async () => {
      if (!env.model().getters.getSelectedFigureIds().includes(figureId)) {
        env.model().dispatch("SELECT_FIGURE", { figureId });
      }
      env.model().dispatch("COPY");
      const clipboardPlugin = env.getPlugin(ClipboardPlugin);
      const osClipboardContent = await clipboardPlugin.getClipboardTextAndImageContent();
      await env.getPlugin(NavigatorClipboardPlugin).write(osClipboardContent);
      if (copiedNotificationMessage) {
        env
          .getPlugin(NotificationPlugin)
          .notifyUser({ sticky: false, type: "success", text: copiedNotificationMessage });
      }
    },
    icon: "o-spreadsheet-Icon.CLIPBOARD",
    isEnabledOnLockedSheet: true,
  };
}

function getReadonlyImageCopyMenuItem(figureId: UID, env: SpreadsheetActionEnv): ActionSpec {
  return {
    id: "copy_image_readonly",
    name: _t("Copy"),
    icon: "o-spreadsheet-Icon.CLIPBOARD",
    isVisible: (env) => env.model().getters.isReadonly(),
    execute: async () => {
      const imagePath = env.model().getters.getImage(figureId).path;
      const innerHTML = `<img src="${xmlEscape(imagePath)}" />`;
      const png = await convertImageToPng(imagePath);
      if (!png) {
        return;
      }
      await env.getPlugin(NavigatorClipboardPlugin).write({
        "text/html": innerHTML,
        "image/png": png,
      });
      env
        .getPlugin(NotificationPlugin)
        .notifyUser({ sticky: false, type: "success", text: _t("Image copied to clipboard") });
    },
    isReadonlyAllowed: true,
  };
}

function getCutMenuItem(figureId: UID, env: SpreadsheetActionEnv): ActionSpec {
  return {
    id: "cut",
    name: _t("Cut"),
    shortcut: "Ctrl+X",
    execute: async () => {
      if (!env.model().getters.getSelectedFigureIds().includes(figureId)) {
        env.model().dispatch("SELECT_FIGURE", { figureId });
      }
      env.model().dispatch("CUT");
      const clipboardPlugin = env.getPlugin(ClipboardPlugin);
      await env
        .getPlugin(NavigatorClipboardPlugin)
        .write(await clipboardPlugin.getClipboardTextAndImageContent());
    },
    icon: "o-spreadsheet-Icon.CUT",
  };
}

function getCopyAsImageMenuItem(figureId: UID, env: SpreadsheetActionEnv): ActionSpec {
  return {
    id: "copy_as_image",
    name: _t("Copy as image"),
    icon: "o-spreadsheet-Icon.COPY_AS_IMAGE",
    execute: async () => {
      const figureSheetId = env.model().getters.getFigureSheetId(figureId)!;
      const figure = env.model().getters.getFigure(figureSheetId, figureId)!;
      const chartId = env.model().getters.getChartIdFromFigureId(figureId);
      if (!chartId) {
        return;
      }
      const chartType = env.model().getters.getChartType(chartId);
      const runtime = env.model().getters.getChartRuntime(chartId);
      const blob = await chartToImageFile(
        runtime,
        figure,
        chartType,
        env.model().getters.getSpreadsheetTheme().colorThemeName
      );
      if (!blob) {
        return;
      }

      const image: ArrayBuffer = await new Promise((resolve) => {
        const reader = new FileReader();

        reader.addEventListener("loadend", (e) => {
          const base64data = reader.result;
          resolve(base64data as ArrayBuffer);
        });
        reader.readAsArrayBuffer(blob);
      });
      const imageBase = new Uint8Array(image);
      // @ts-ignore // toBase64 added to Uint8Array in Sept 2025
      const imageBase64 = imageBase.toBase64();

      const innerHTML = `<img src="data:image/png;base64,${imageBase64}" />`;

      await env.getPlugin(NavigatorClipboardPlugin).write({
        "text/html": innerHTML,
        "image/png": blob,
      });
      env
        .getPlugin(NotificationPlugin)
        .notifyUser({ sticky: false, type: "success", text: _t("Chart copied to clipboard") });
    },
    isVisible: (env) => env.model().getters.getSelectedFigureIds().length <= 1,
    isReadonlyAllowed: true,
    isEnabledOnLockedSheet: true,
  };
}

function getDownloadChartMenuItem(figureId: UID, env: SpreadsheetActionEnv): ActionSpec {
  return {
    id: "download",
    name: _t("Download"),
    icon: "o-spreadsheet-Icon.DOWNLOAD",
    execute: async () => {
      const figureSheetId = env.model().getters.getFigureSheetId(figureId)!;
      const figure = env.model().getters.getFigure(figureSheetId, figureId)!;
      const chartId = env.model().getters.getChartIdFromFigureId(figureId);
      if (!chartId) {
        return;
      }
      const chartType = env.model().getters.getChartType(chartId);
      const runtime = env.model().getters.getChartRuntime(chartId);
      const url = await chartToImageUrl(
        runtime,
        figure,
        chartType,
        env.model().getters.getSpreadsheetTheme().colorThemeName
      );
      if (!url) {
        return;
      }
      downloadFile(url, "chart");
    },
    isVisible: (env) => env.model().getters.getSelectedFigureIds().length <= 1,
    isReadonlyAllowed: true,
    isEnabledOnLockedSheet: true,
  };
}

function getDeleteMenuItem(figureId: UID, env: SpreadsheetActionEnv): ActionSpec {
  return {
    id: "delete",
    name: _t("Delete"),
    execute: () => {
      const selectedFiguresIds = env.model().getters.getSelectedFigureIds();
      if (selectedFiguresIds.includes(figureId)) {
        env.model().dispatch("DELETE_FIGURES", {
          sheetId: env.model().getters.getActiveSheetId(),
          figureIds: selectedFiguresIds,
        });
      } else {
        env.model().dispatch("DELETE_FIGURE", {
          sheetId: env.model().getters.getActiveSheetId(),
          figureId,
        });
      }
    },
    icon: "o-spreadsheet-Icon.TRASH",
  };
}

function getMergeCarouselMenuItem(figureId: UID, env: SpreadsheetActionEnv): ActionSpec {
  return {
    id: "mergeCarousel",
    name: _t("Create carousel"),
    isVisible: (env) => {
      const selectedFiguresIds = env.model().getters.getSelectedFigureIds();
      if (selectedFiguresIds.length < 2 || !selectedFiguresIds.includes(figureId)) {
        return false;
      }
      const sheetId = env.model().getters.getActiveSheetId();
      const figures = selectedFiguresIds.map((id) => env.model().getters.getFigure(sheetId, id));
      return !figures.some((f) => f === undefined || f.tag !== "chart");
    },
    execute: () => {
      const sheetId = env.model().getters.getActiveSheetId();
      const chartFigureIds = env.model().getters.getSelectedFigureIds();
      env.model().dispatch("MERGE_CHART_FIGURES_INTO_CAROUSEL", {
        sheetId,
        baseFigureId: figureId,
        chartFigureIds,
        newCarouselId: UuidGenerator.smallUuid(),
      });
    },
    icon: "o-spreadsheet-Icon.CAROUSEL",
  };
}
