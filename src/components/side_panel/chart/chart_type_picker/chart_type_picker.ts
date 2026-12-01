import { proxy, signal, useProps } from "@odoo/owl";
import { usePluginButTheCorrectVersion } from "../../../../helpers/owl3_helpers";
import { chartDataSourceRegistry } from "../../../../registries/chart_data_source_registry";
import { chartSubtypeRegistry } from "../../../../registries/chart_subtype_registry";
import { CHART_TYPES, ChartDefinition, ChartType } from "../../../../types/chart/chart";
import { ChartSubtypeProperties } from "../../../../types/chart_subtype_properties";
import { UID } from "../../../../types/misc";
import { PropsOf } from "../../../../types/props_of";
import { OSComponent } from "../../../os_component";
import { Popover } from "../../../popover/popover";
import { types } from "../../../props_validation";
import { Section } from "../../components/section/section";
import { ChartTypePickerPopover } from "../chart_type_picker_popover/chart_type_picker_popover";
import { MainChartPanelPlugin } from "../main_chart_panel/main_chart_panel_plugin";

const CHART_TYPE_WITHOUT_DATA_SOURCE: Set<ChartType> = new Set([
  "scorecard",
  "gauge",
  "bubble",
  "heatmap",
]);

interface ChartTypePickerState {
  popoverProps: PropsOf<Popover> | undefined;
}

export class ChartTypePicker extends OSComponent {
  static template = "o-spreadsheet-ChartTypePicker";
  static components = { Section, ChartTypePickerPopover };

  protected props = useProps({
    chartId: types.UID(),
  });

  private mainChartPanelPlugin = usePluginButTheCorrectVersion(MainChartPanelPlugin);

  selectRef = signal.ref();

  state = proxy<ChartTypePickerState>({ popoverProps: undefined });

  getSupportedChartTypes(): Set<ChartType> {
    let supportedTypes: Set<ChartType>;

    const definition = this.getChartDefinition(this.props.chartId);
    if (definition.dataSource) {
      const dataSourceBuilder = chartDataSourceRegistry.get(definition.dataSource.type);
      supportedTypes = new Set(dataSourceBuilder.supportedChartTypes);
    } else if (!definition.dataSource && CHART_TYPE_WITHOUT_DATA_SOURCE.has(definition.type)) {
      // These chart types don't have a data source but can still be converted to other types of charts
      supportedTypes = new Set(CHART_TYPES);
    } else {
      throw new Error("Missing chart data source for a chart type that requires it");
    }
    return supportedTypes;
  }

  onTypeChange(type: ChartType) {
    this.mainChartPanelPlugin.changeChartType(this.props.chartId, type);
  }

  private getChartDefinition(chartId: UID): ChartDefinition {
    return this.model().getters.getChartDefinition(chartId);
  }

  getSelectedChartSubtypeProperties(): ChartSubtypeProperties {
    const definition = this.getChartDefinition(this.props.chartId);
    const matchedChart = chartSubtypeRegistry
      .getAll()
      .find((c) => c.matcher?.(definition) || false);
    return matchedChart || chartSubtypeRegistry.get(definition.type);
  }

  onPointerDown(ev: PointerEvent) {
    if (this.state.popoverProps) {
      this.closePopover();
      return;
    }
    const target = ev.currentTarget as HTMLElement;
    const { bottom, right, width } = target.getBoundingClientRect();
    this.state.popoverProps = {
      anchorRect: { x: right, y: bottom, width: 0, height: 0 },
      positioning: "top-right",
      verticalOffset: 0,
      maxWidth: width,
    };
  }

  closePopover() {
    this.state.popoverProps = undefined;
  }
}
