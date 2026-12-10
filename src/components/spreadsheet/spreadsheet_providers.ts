import { PluginConstructor, providePlugins, Signal, usePlugin } from "@odoo/owl";
import { Model } from "../../model";
import { CellHoverOverlayPlugin } from "../../owl_plugins/cell_hover_overlay_owl_plugin";
import { ClientFocusPlugin } from "../../owl_plugins/client_focus_plugin";
import { ClipboardPlugin } from "../../owl_plugins/clipboard_owl_plugin";
import { CustomNumberFormatPlugin } from "../../owl_plugins/custom_number_format_plugin";
import { DevicePixelRatioPlugin } from "../../owl_plugins/device_pixel_ratio_owl_plugin";
import { DOMFocusableElementPlugin } from "../../owl_plugins/dom_focusable_element_plugin";
import { FocusedSelectionInputPlugin } from "../../owl_plugins/focused_selection_input_plugin";
import { FormulaFingerprintPlugin } from "../../owl_plugins/formula_fingerprints_plugin";
import { HighlightPlugin } from "../../owl_plugins/highlight_plugin";
import {
  DelayedHoveredCellPlugin,
  HoveredCellPlugin,
} from "../../owl_plugins/hovered_cell_owl_plugin";
import { HoveredIconPlugin } from "../../owl_plugins/hovered_icon_plugin";
import { ImageProviderPlugin } from "../../owl_plugins/image_provider_owl_plugin";
import { IsSmallPlugin } from "../../owl_plugins/is_small_plugin";
import { MainViewportPlugin } from "../../owl_plugins/main_viewport_plugin";
import { ModelPlugin } from "../../owl_plugins/model_owl_plugin";
import { NavigatorClipboardPlugin } from "../../owl_plugins/navigator_clipboard_plugin";
import { NotificationPlugin } from "../../owl_plugins/notification_owl_plugin";
import { PrintModePlugin } from "../../owl_plugins/print_mode_owl_plugin";
import { RendererPlugin } from "../../owl_plugins/renderer_plugin";
import { SpreadsheetRectPlugin } from "../../owl_plugins/spreadsheet_rect_plugin";
import { TableResizePlugin } from "../../owl_plugins/table_resize_plugin";
import { TrimWhitespacePlugin } from "../../owl_plugins/trim_whitespace_owl_plugin";
import { ViewportsPlugin } from "../../owl_plugins/viewports_owl_plugin";
import { ZoomPlugin } from "../../owl_plugins/zoom_plugin";
import { Registry } from "../../registries/registry";
import { AutoCompletePlugin } from "../composer/autocomplete_dropdown/autocomplete_dropdown_plugin";
import { CellComposerPlugin } from "../composer/composer/cell_composer_owl_plugin";
import { ComposerFocusPlugin } from "../composer/composer_focus_owl_plugin";
import { ChartAnimationPlugin } from "../figures/chart/chartJs/chartjs_animation_owl_plugin";
import { ZoomableChartPlugin } from "../figures/chart/chartJs/zoomable_chart/zoomable_chart_owl_plugin";
import { DraggedFigurePlugin } from "../figures/figure_dnd_container/figure_dnd_owl_plugin";
import { FullScreenFigurePlugin } from "../full_screen_figure/full_screen_figure_owl_plugin";
import { provideSpreadsheetRect } from "../helpers/position_hook";
import { PaintFormatPlugin } from "../paint_format_button/paint_format_plugin";
import { CellPopoverPlugin } from "../popover/cell_popover_owl_plugin";
import { PopoverContainerPlugin } from "../popover/popover_container_owl_plugin";
import { SidePanelPlugin } from "../side_panel/side_panel/side_panel_plugin";
import { SplitToColumnsPlugin } from "../side_panel/split_to_columns_panel/split_to_columns_owl_plugin";
import { TopBarToolPlugin } from "../top_bar/top_bar_tool_plugin";

interface SpreadsheetProvidersConfig {
  model: Model;
  spreadsheetRef: Signal<HTMLElement | null>;
}

const plugins: PluginConstructor[] = [
  ZoomPlugin,
  DOMFocusableElementPlugin,
  IsSmallPlugin,
  PopoverContainerPlugin,
  ModelPlugin,
  FormulaFingerprintPlugin,
  ClipboardPlugin,
  NavigatorClipboardPlugin,
  ImageProviderPlugin,
  DevicePixelRatioPlugin,
  TableResizePlugin,
  TrimWhitespacePlugin,
  SplitToColumnsPlugin,
  CellPopoverPlugin,
  CellHoverOverlayPlugin,
  HoveredCellPlugin,
  DelayedHoveredCellPlugin,
  FullScreenFigurePlugin,
  ChartAnimationPlugin,
  ZoomableChartPlugin,
  ViewportsPlugin,
  MainViewportPlugin,
  TopBarToolPlugin,
  AutoCompletePlugin,
  HoveredIconPlugin,
  FocusedSelectionInputPlugin,
  SidePanelPlugin,
  CustomNumberFormatPlugin,
  PrintModePlugin,
  NotificationPlugin,
  RendererPlugin,
  DraggedFigurePlugin,
  HighlightPlugin,
  PaintFormatPlugin,
  ClientFocusPlugin,
  CellComposerPlugin,
  ComposerFocusPlugin,
];

/**
 * FIXME owl3: we should move useSpreadsheetProviders to a component above Spreadsheet, and let integrators to
 * decide weither they instantiate Spreadsheet or this new component.
 */
export const spreadsheetProvidersRegistry = new Registry<PluginConstructor>();
for (const plugin of plugins) {
  spreadsheetProvidersRegistry.add(plugin.id, plugin);
}

export function useSpreadsheetProviders(config: SpreadsheetProvidersConfig) {
  const { model, spreadsheetRef } = config;
  provideSpreadsheetRect(spreadsheetRef);
  const spreadsheetRectPlugin = usePlugin(SpreadsheetRectPlugin);
<<<<<<< 34e532805f217be18353ca6f78593d21ce10d8d1
  providePlugins(spreadsheetProvidersRegistry.getAll(), {
    popoverContainerRectSignal: spreadsheetRectPlugin.rect,
    model,
    fileStore: model.config.external.fileStore,
  });
||||||| 5c40e23faeb9e195571798a36b4764ed789caed9
  providePlugins(
    [
      ZoomPlugin,
      DOMFocusableElementPlugin,
      IsSmallPlugin,
      PopoverContainerPlugin,
      ModelPlugin,
      FormulaFingerprintPlugin,
      ClipboardPlugin,
      NavigatorClipboardPlugin,
      ImageProviderPlugin,
      DevicePixelRatioPlugin,
      TableResizePlugin,
      TrimWhitespacePlugin,
      SplitToColumnsPlugin,
      CellPopoverPlugin,
      FormulaFingerprintPlugin,
      CellHoverOverlayPlugin,
      HoveredCellPlugin,
      DelayedHoveredCellPlugin,
      FullScreenFigurePlugin,
      ChartAnimationPlugin,
      ZoomableChartPlugin,
      ViewportsPlugin,
      TopBarToolPlugin,
      AutoCompletePlugin,
      HoveredIconPlugin,
      FocusedSelectionInputPlugin,
    ],
    {
      popoverContainerRectSignal: spreadsheetRectPlugin.rect,
      model,
      fileStore: model.config.external.fileStore,
    }
  );
  providePluginsIfNotPresent([PrintModePlugin, NotificationPlugin, RendererPlugin]);

  const stores = useStoreProvider();
  stores.inject(ModelStore, model);

  // HighlightPlugin has to be declared after RendererPlugin to capture it.
  providePlugins([
    DraggedFigurePlugin,
    HighlightPlugin,
    PaintFormatPlugin,
    ClientFocusPlugin,
    ...additionalSpreadsheetProviders.getAll(),
  ]);

  for (const store of globalStores.getAll()) {
    useStore(store);
  }

  const exposeViewportsPlugin = useMaybePlugin(ExposeViewportsPlugin);
  if (exposeViewportsPlugin) {
    exposeViewportsPlugin.exposeViewports(usePlugin(ViewportsPlugin));
  }

  return { stores };
=======
  providePlugins([ModelPlugin], { model });
  // The plugins below depend on these ones, which must be started first.
  providePluginsIfNotPresent([PrintModePlugin, NotificationPlugin, RendererPlugin]);
  providePlugins(
    [
      ZoomPlugin,
      DOMFocusableElementPlugin,
      IsSmallPlugin,
      PopoverContainerPlugin,
      FormulaFingerprintPlugin,
      ClipboardPlugin,
      NavigatorClipboardPlugin,
      ImageProviderPlugin,
      DevicePixelRatioPlugin,
      TableResizePlugin,
      TrimWhitespacePlugin,
      SplitToColumnsPlugin,
      CellPopoverPlugin,
      FormulaFingerprintPlugin,
      CellHoverOverlayPlugin,
      HoveredCellPlugin,
      DelayedHoveredCellPlugin,
      FullScreenFigurePlugin,
      ChartAnimationPlugin,
      ZoomableChartPlugin,
      ViewportsPlugin,
      TopBarToolPlugin,
      AutoCompletePlugin,
      HoveredIconPlugin,
      FocusedSelectionInputPlugin,
    ],
    {
      popoverContainerRectSignal: spreadsheetRectPlugin.rect,
      model,
      fileStore: model.config.external.fileStore,
    }
  );

  const stores = useStoreProvider();
  stores.inject(ModelStore, model);

  // HighlightPlugin has to be declared after RendererPlugin to capture it.
  providePlugins([
    DraggedFigurePlugin,
    HighlightPlugin,
    PaintFormatPlugin,
    ClientFocusPlugin,
    ...additionalSpreadsheetProviders.getAll(),
  ]);

  for (const store of globalStores.getAll()) {
    useStore(store);
  }

  const exposeViewportsPlugin = useMaybePlugin(ExposeViewportsPlugin);
  if (exposeViewportsPlugin) {
    exposeViewportsPlugin.exposeViewports(usePlugin(ViewportsPlugin));
  }

  return { stores };
>>>>>>> adb3f071b685808c299560bd2ea57847a85fe826
}
