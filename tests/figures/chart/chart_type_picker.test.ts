import { Model } from "../../../src";
import { ChartTypePicker } from "../../../src/components/side_panel/chart/chart_type_picker/chart_type_picker";
import { MainChartPanelPlugin } from "../../../src/components/side_panel/chart/main_chart_panel/main_chart_panel_plugin";
import { ModelPlugin } from "../../../src/owl_plugins/model_owl_plugin";
import { RendererPlugin } from "../../../src/owl_plugins/renderer_plugin";
import { createChart } from "../../test_helpers/commands_helpers";
import { click, pointerDown } from "../../test_helpers/dom_helper";
import { mountComponent } from "../../test_helpers/helpers";

let model: Model;
const chartId = "chartId";
let fixture: HTMLElement;

describe("Chart type picker component", () => {
  beforeEach(async () => {
    model = new Model();
    createChart(model, { type: "bar" }, chartId);
    ({ fixture } = await mountComponent(ChartTypePicker, {
      model,
      props: { chartId },
      providedPlugins: [ModelPlugin, RendererPlugin, MainChartPanelPlugin],
      providedPluginsConfig: { model },
    }));
  });

  test("Clicking on the input toggle the popover", async () => {
    expect(fixture.querySelector(".o-chart-select-popover")).toBeNull();

    await pointerDown(".o-type-selector");
    expect(fixture.querySelector(".o-chart-select-popover")).not.toBeNull();

    await pointerDown(".o-type-selector");
    expect(fixture.querySelector(".o-chart-select-popover")).toBeNull();
  });

  test("Clicking outside the popover closes it", async () => {
    await pointerDown(".o-type-selector");
    expect(fixture.querySelector(".o-chart-select-popover")).not.toBeNull();

    await pointerDown(".o-popover");
    expect(fixture.querySelector(".o-chart-select-popover")).not.toBeNull();

    await pointerDown(".o-chart-select-popover");
    expect(fixture.querySelector(".o-chart-select-popover")).not.toBeNull();

    await pointerDown(document.body);
    expect(fixture.querySelector(".o-chart-select-popover")).toBeNull();
  });

  test("Current chart type is selected", async () => {
    const select = fixture.querySelector(".o-type-selector") as HTMLSelectElement;
    expect(select.textContent).toBe("Column");

    await pointerDown(".o-type-selector");
    expect(fixture.querySelector<HTMLElement>(".o-chart-type-item.selected")?.dataset.id).toBe(
      "column"
    );
  });

  test("Can change the chart type ", async () => {
    const select = fixture.querySelector(".o-type-selector") as HTMLSelectElement;
    expect(select.textContent).toBe("Column");

    await pointerDown(".o-type-selector");
    expect(fixture.querySelector(".o-chart-select-popover")).not.toBeNull();
    await click(fixture.querySelector(".o-chart-type-item[data-id='line']") as HTMLElement);

    expect(fixture.querySelector(".o-chart-select-popover")).toBeNull();
    expect(select.textContent).toBe("Line");
    expect(model.getters.getChartDefinition(chartId).type).toBe("line");
  });
});
