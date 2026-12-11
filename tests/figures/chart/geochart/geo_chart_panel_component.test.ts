import { Model, schemeToColorScale, UID } from "../../../../src";
import { MainChartPanelPlugin } from "../../../../src/components/side_panel/chart/main_chart_panel/main_chart_panel_plugin";
import { SidePanels } from "../../../../src/components/side_panel/side_panels/side_panels";
import { GeoChartDefinition } from "../../../../src/types/chart/geo_chart";
import { SpreadsheetActionEnv } from "../../../../src/types/spreadsheet_env";
import {
  changeRoundColorPickerColor,
  click,
  createGeoChart,
  getHTMLCheckboxValue,
  getRoundColorPickerValue,
  setInputValueAndTrigger,
  simulateClick,
} from "../../../test_helpers";
import {
  openChartConfigSidePanel,
  openChartDesignSidePanel,
  toChartDataSource,
} from "../../../test_helpers/chart_helpers";
import { mockChart, mockGeoJsonService, mountComponent } from "../../../test_helpers/helpers";
import { makeOwlPluginManager } from "../../../test_helpers/owl_plugins_helpers";

let model: Model;
let fixture: HTMLElement;
let env: SpreadsheetActionEnv;

mockChart();

const chartId = "chartId";

function getGeoChartDefinition(chartId: UID): GeoChartDefinition<string> {
  return model.getters.getChartDefinition(chartId) as GeoChartDefinition<string>;
}

describe("Geo chart side panel", () => {
  beforeEach(async () => {
    model = new Model({}, { external: { geoJsonService: mockGeoJsonService } });
    ({ fixture, env } = await mountComponent(SidePanels, { model }));
  });

  describe("Config panel", () => {
    test("Geo chart config panel is correctly initialized", async () => {
      createGeoChart(model, {
        ...toChartDataSource({
          dataSets: [{ dataRange: "A1:A3" }],
          labelRanges: ["B1:B3"],
          dataSetsHaveTitle: true,
        }),
        region: "usa",
      });
      await openChartConfigSidePanel(model, env, chartId);

      expect(".o-data-series input").toHaveValue("A1:A3");
      expect(".o-data-labels input").toHaveValue("B1:B3");
      expect(getHTMLCheckboxValue('input[name="dataSetsHaveTitle"]')).toBe(true);
      expect(".o-geo-region .o-select").toHaveText("United States");
    });

    test("Only one data range is enabled", async () => {
      createGeoChart(model, {
        ...toChartDataSource({
          dataSets: [{ dataRange: "A1:A3" }],
        }),
      });
      await openChartConfigSidePanel(model, env, chartId);
      expect(".o-data-series input").toHaveCount(1);

      await setInputValueAndTrigger(".o-data-series input", "A1:D3");
      await simulateClick(".o-data-series .o-selection-ok");

      expect(".o-data-series input").toHaveCount(4);
      expect(".o-data-series input.o-disabled-ranges").toHaveCount(3);
    });

    test("Can change the displayed region", async () => {
      createGeoChart(model, {});
      await openChartConfigSidePanel(model, env, chartId);

      expect(".o-geo-region .o-select").toHaveText("World");
      await simulateClick(".o-geo-region .o-select");
      const choices = [
        ...fixture.querySelectorAll<HTMLOptionElement>(".o-popover .o-select-option"),
      ];
      expect(choices.map((el) => el.dataset.id)).toEqual(["world", "usa", "northAmerica"]);

      await simulateClick(`.o-popover .o-select-option[data-id="usa"]`);
      expect(getGeoChartDefinition(chartId)?.region).toEqual("usa");
      expect(".o-geo-region .o-select").toHaveText("United States");
    });
  });

  describe("Design panel", () => {
    test("Geo design panel is correctly initialized", async () => {
      createGeoChart(model, {
        colorScale: schemeToColorScale("purples"),
        legendPosition: "right",
        background: "#000000",
        title: { text: "Title", bold: true },
      });
      await openChartDesignSidePanel(model, env, fixture, chartId);

      expect(getRoundColorPickerValue(".o-chart-background-color")).toEqual("#000000");
      expect(".o-chart-title input").toHaveValue("Title");
      expect(".o-chart-legend-position").toHaveText("Top right");
      expect("span[title=Bold]").toHaveClass("active");
      expect(".o-color-scale .color-scale-preview").toHaveAttribute(
        "data-test-colorscale",
        "purples"
      );
    });

    test("Can edit the color scale", async () => {
      createGeoChart(model, { colorScale: schemeToColorScale("purples") });
      await openChartDesignSidePanel(model, env, fixture, chartId);

      await click(fixture, ".color-scale-container");
      await click(fixture, "[data-test-id=oranges-color-scale]");
      expect(getGeoChartDefinition(chartId)?.colorScale).toEqual(schemeToColorScale("oranges"));
      expect(".o-color-scale .color-scale-preview").toHaveAttribute(
        "data-test-colorscale",
        "oranges"
      );
    });

    test("Can edit a custom color scale", async () => {
      createGeoChart(model, {});
      await openChartDesignSidePanel(model, env, fixture, chartId);

      await click(fixture, ".color-scale-container");
      await click(fixture, "[data-test-id='custom-color-scale']");

      await changeRoundColorPickerColor(".o-min-color", "#FF0000");
      await changeRoundColorPickerColor(".o-mid-color", "#00FF00");
      await changeRoundColorPickerColor(".o-max-color", "#0000FF");

      expect(getGeoChartDefinition(chartId)?.colorScale).toMatchObject({
        minColor: "#FF0000",
        midColor: "#00FF00",
        maxColor: "#0000FF",
      });
    });

    test("Can edit the color of the countries with no value", async () => {
      createGeoChart(model, { missingValueColor: "#f00" });
      await openChartDesignSidePanel(model, env, fixture, chartId);

      await changeRoundColorPickerColor(".o-missing-value", "#FF9900");
      expect(getGeoChartDefinition(chartId)?.missingValueColor).toEqual("#FF9900");
      expect(getRoundColorPickerValue(".o-missing-value")).toEqual("#FF9900");
    });
  });
});

test("missingValueColor survives a round trip through another chart type", () => {
  const model = new Model({}, { external: { geoJsonService: mockGeoJsonService } });
  const chartId = "chartId";
  createGeoChart(model, { missingValueColor: "#ff0000" }, chartId);
  const chartPanelPlugin = makeOwlPluginManager([MainChartPanelPlugin], { model }).getPlugin(
    MainChartPanelPlugin
  );

  chartPanelPlugin.changeChartType(chartId, "bar");
  chartPanelPlugin.changeChartType(chartId, "geo");

  const definition = model.getters.getChartDefinition(chartId) as GeoChartDefinition<string>;
  expect(definition.missingValueColor).toBe("#ff0000");
});
