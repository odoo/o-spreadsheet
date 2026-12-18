import { ChartJSRuntime, Color, Model } from "../../../src";
import { createChartOnNodeCanvas, toChartDataSource } from "../../test_helpers/chart_helpers";
import { createChart, updateChart } from "../../test_helpers/commands_helpers";
import { createModelFromGrid } from "../../test_helpers/helpers";

interface TooltipArgs {
  tooltipItem: any;
  backgroundColor?: Color;
  title?: string;
  caret?: { x: number; y: number };
}

function makeTestFixture() {
  if (document.querySelector("#fixture")) {
    return {
      fixture: document.querySelector("#fixture") as HTMLElement,
      canvas: document.querySelector("canvas") as HTMLCanvasElement,
    };
  }
  const fixture = document.createElement("div");
  fixture.id = "fixture";
  document.body.appendChild(fixture);

  const chartContainer = document.createElement("div");
  chartContainer.id = "chart-container";
  fixture.appendChild(chartContainer);

  const mockedChartCanvas = document.createElement("canvas");
  chartContainer.appendChild(mockedChartCanvas);

  return { fixture, canvas: mockedChartCanvas };
}

function openTooltip(chartConfig: ChartJSRuntime, args: TooltipArgs) {
  const tooltip = chartConfig.chartJsConfig.options?.plugins?.tooltip as any;

  const { fixture, canvas } = makeTestFixture();
  const mockChart = {
    canvas: canvas,
    config: chartConfig.chartJsConfig,
    chartArea: { left: 0, top: 0, right: 100, bottom: 100 },
  };
  const mockTooltipModel = {
    opacity: 1,
    title: [args.title || ""], // We cannot use callback.title because we rely on chartJS default behavior
    body: [
      {
        before: [tooltip.callbacks.beforeLabel(args.tooltipItem)],
        lines: [tooltip.callbacks.label(args.tooltipItem)],
      },
    ],
    caretX: args.caret?.x ?? 50,
    caretY: args.caret?.y ?? 50,
    dataPoints: [args.tooltipItem],
    labelColors: [{ backgroundColor: args.backgroundColor || "#FF00FF" }],
  };
  tooltip!.external!({ chart: mockChart, tooltip: mockTooltipModel });

  return fixture;
}

describe("Chart tooltip", () => {
  test("Basic chart tooltip", () => {
    const model = new Model();
    createChart(model, { type: "bar" }, "chartId");
    const runtime = model.getters.getChartRuntime("chartId") as ChartJSRuntime;
    const tooltipItem = { parsed: { y: 20 }, dataset: { yAxisID: "y", label: "Ds 1" } };

    const fixture = openTooltip(runtime, {
      tooltipItem,
      backgroundColor: "#FFF000",
      title: "Marc",
    });

    expect(".o-tooltip-title").toHaveText("Marc");
    expect(".o-tooltip-label").toHaveText("Ds 1");
    expect(".o-tooltip-value").toHaveText("20");

    const colorBadge = fixture.querySelector(".badge") as HTMLElement;
    expect(colorBadge.style.backgroundColor).toBeSameColorAs("#FFF000");
  });

  test("Opening a new tooltip closes the previous one", () => {
    const model = new Model();
    createChart(model, { type: "bar" }, "chartId");
    const runtime = model.getters.getChartRuntime("chartId") as ChartJSRuntime;
    const tooltipItem = { parsed: { y: 20 }, dataset: { yAxisID: "y", label: "Ds 1" } };

    openTooltip(runtime, { tooltipItem, title: "Marc" });
    expect(".o-chart-custom-tooltip").toHaveCount(1);
    expect(".o-tooltip-title").toHaveText("Marc");

    openTooltip(runtime, { tooltipItem, title: "Jean" });
    expect(".o-chart-custom-tooltip").toHaveCount(1);
    expect(".o-tooltip-title").toHaveText("Jean");
  });

  test("Title div isn't displayed if there is no title", () => {
    const model = new Model();
    createChart(model, { type: "bar" }, "chartId");
    const runtime = model.getters.getChartRuntime("chartId") as ChartJSRuntime;
    const tooltipItem = { parsed: { y: 20 }, dataset: { yAxisID: "y", label: "Ds 1" } };

    openTooltip(runtime, { tooltipItem, title: "" });
    expect(".o-tooltip-title").toHaveCount(0);
  });

  test("Can handle label with colons", () => {
    const model = new Model();
    createChart(model, { type: "bar" }, "chartId");
    const runtime = model.getters.getChartRuntime("chartId") as ChartJSRuntime;
    const tooltipItem = {
      parsed: { y: 20 },
      dataset: { yAxisID: "y", label: "Avengers: Endgame" },
    };

    openTooltip(runtime, { tooltipItem });
    expect(".o-tooltip-label").toHaveText("Avengers: Endgame");
    expect(".o-tooltip-value").toHaveText("20");
  });

  test("Chart tooltip can be humanized", () => {
    const model = new Model();
    createChart(model, { type: "bar", humanize: false }, "chartId");
    let runtime = model.getters.getChartRuntime("chartId") as ChartJSRuntime;
    const tooltipItem = { parsed: { y: 1000000 }, dataset: { yAxisID: "y", label: "Ds 1" } };

    openTooltip(runtime, {
      tooltipItem,
      backgroundColor: "#FFF000",
      title: "Marc",
    });

    expect(".o-tooltip-value").toHaveText("1,000,000");

    updateChart(model, "chartId", {
      humanize: true,
    });

    runtime = model.getters.getChartRuntime("chartId") as ChartJSRuntime;

    openTooltip(runtime, {
      tooltipItem,
      backgroundColor: "#FFF000",
      title: "Marc",
    });

    expect(".o-tooltip-value").toHaveText("1,000k");
  });

  test("Points outside of the axis range have no tooltip", () => {
    const model = createModelFromGrid({ A1: "10", A2: "-2" });
    createChart(
      model,
      {
        type: "line",
        ...toChartDataSource({ dataSets: [{ dataRange: "A1:A2" }], dataSetsHaveTitle: false }),
        axesDesign: { y: { min: -1.98 } },
      },
      "chartId"
    );
    const runtime = model.getters.getChartRuntime("chartId") as ChartJSRuntime;
    const chart = createChartOnNodeCanvas(runtime);

    // Hover both points
    chart.tooltip!.setActiveElements(
      [
        { datasetIndex: 0, index: 0 },
        { datasetIndex: 0, index: 1 },
      ],
      { x: 0, y: 0 }
    );
    expect(chart.tooltip!.dataPoints.map((point) => point.formattedValue)).toEqual(["10"]);
  });

  test("Tooltip stays inside the chart area", () => {
    const model = new Model();
    createChart(model, { type: "bar" }, "chartId");
    const runtime = model.getters.getChartRuntime("chartId") as ChartJSRuntime;
    const tooltipItem = { parsed: { y: 20 }, dataset: { yAxisID: "y", label: "Ds 1" } };

    // Caret of a bar higher than the axis max, outside of the 100x100 chart area
    const fixture = openTooltip(runtime, { tooltipItem, caret: { x: 150, y: -200 } });
    const tooltipEl = fixture.querySelector<HTMLElement>(".o-chart-custom-tooltip")!;
    expect(tooltipEl.style.top).toBe("0px");
    expect(tooltipEl.style.left).toBe("100px");
  });
});
