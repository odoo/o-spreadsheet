import { onWillUpdateProps, PluginInstance, providePlugins, proxy, useProps } from "@odoo/owl";
import { formatValue } from "../../../helpers/format/format";
import { usePluginButTheCorrectVersion } from "../../../helpers/owl3_helpers";
import { AggregateStatisticsPlugin } from "../../../owl_plugins/aggregate_statistics_plugin";
import { MenuItemRegistry } from "../../../registries/menu_items_registry";
import { useStore } from "../../../store_engine/store_hooks";
import { MenuMouseEvent } from "../../../types/misc";
import { Store } from "../../../types/store_engine";
import { Ripple } from "../../animation/ripple";
import { OSComponent } from "../../os_component";
import { types } from "../../props_validation";
import { SidePanelStore } from "../../side_panel/side_panel/side_panel_store";

// -----------------------------------------------------------------------------
// SpreadSheet
// -----------------------------------------------------------------------------

export class BottomBarStatistic extends OSComponent {
  static template = "o-spreadsheet-BottomBarStatistic";
  static components = { Ripple };

  protected props = useProps({
    openContextMenu: types.function<(x: number, y: number, registry: MenuItemRegistry) => void>(),
    closeContextMenu: types.function(),
  });

  private state = proxy({ selectedStatisticFn: "" });
  private aggregateStatisticsPlugin!: PluginInstance<typeof AggregateStatisticsPlugin>;
  private sidePanelStore!: Store<SidePanelStore>;

  setup() {
    providePlugins([AggregateStatisticsPlugin]);
    this.aggregateStatisticsPlugin = usePluginButTheCorrectVersion(AggregateStatisticsPlugin);
    this.sidePanelStore = useStore(SidePanelStore);
    onWillUpdateProps(() => {
      if (
        Object.values(this.aggregateStatisticsPlugin.statisticFnResults()).every(
          (result) => result?.value === undefined
        )
      ) {
        this.props.closeContextMenu();
      }
    });
  }

  getSelectedStatistic() {
    // don't display button if no function has a result
    if (
      Object.values(this.aggregateStatisticsPlugin.statisticFnResults()).every(
        (result) => result?.value === undefined
      )
    ) {
      return undefined;
    }
    if (!this.aggregateStatisticsPlugin.statisticFnResults()[this.state.selectedStatisticFn]) {
      return this.getComposedFnName(
        Object.keys(this.aggregateStatisticsPlugin.statisticFnResults())[0]
      );
    }
    return this.getComposedFnName(this.state.selectedStatisticFn);
  }

  listSelectionStatistics(ev: MenuMouseEvent) {
    if (ev.closedMenuId === "listSelectionStatistics") {
      this.props.closeContextMenu();
      return;
    }
    const registry = new MenuItemRegistry();
    let i = 0;
    for (const [fnName] of Object.entries(this.aggregateStatisticsPlugin.statisticFnResults())) {
      registry.add(fnName, {
        name: () => this.getComposedFnName(fnName),
        sequence: i,
        isReadonlyAllowed: true,
        execute: () => {
          this.state.selectedStatisticFn = fnName;
        },
      });
      i++;
    }
    const target = ev.currentTarget as HTMLElement;
    const { top, left, width } = target.getBoundingClientRect();
    this.props.openContextMenu(left + width, top, registry);
  }

  private getComposedFnName(fnName: string): string {
    const locale = this.model().getters.getLocale();
    const fnValue = this.aggregateStatisticsPlugin.statisticFnResults()[fnName];
    if (!fnValue?.value) {
      return "";
    }
    return fnName + ": " + formatValue(fnValue.value(), { locale, format: fnValue.format() });
  }

  get isDataAnalysisOpen(): boolean {
    return (
      (this.sidePanelStore.mainPanel?.componentTag === "DataAnalysisPanel" &&
        this.sidePanelStore.isMainPanelOpen) ||
      (this.sidePanelStore.secondaryPanel?.componentTag === "DataAnalysisPanel" &&
        this.sidePanelStore.isSecondaryPanelOpen)
    );
  }

  toggleDataAnalysisPanel() {
    this.sidePanelStore.togglePinnedSidePanel("DataAnalysisPanel");
  }
}
