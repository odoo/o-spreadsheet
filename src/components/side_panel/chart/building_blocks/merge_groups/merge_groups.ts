import { hasMultipleLabelRanges } from "../../../../../helpers/figures/charts/chart_common";
import { ChartDefinitionWithDataSource } from "../../../../../types/chart/chart";
import { OSComponent } from "../../../../os_component";
import { Checkbox } from "../../../components/checkbox/checkbox";
import { Section } from "../../../components/section/section";
import { ChartSidePanelProps, chartSidePanelPropsDefinition } from "../../common";

import { useProps } from "@odoo/owl";
export class ChartMergeGroups extends OSComponent {
  static template = "o-spreadsheet-ChartMergeGroups";
  static components = {
    Checkbox,
    Section,
  };
  protected props = useProps(chartSidePanelPropsDefinition) as unknown as ChartSidePanelProps<
    ChartDefinitionWithDataSource<string>
  >;

  get hasMultipleLabelRanges(): boolean {
    return hasMultipleLabelRanges(this.props.definition);
  }
}
