import { DEFAULT_FIGURE_HEIGHT, DEFAULT_FIGURE_WIDTH, FIGURE_ID_SPLITTER } from "../../constants";
import { CompiledFormula } from "../../formulas/compiler";
import { SpreadsheetChart } from "../../helpers/figures/chart";
import { deepEquals, isDefined } from "../../helpers/misc";
import { ChartCreationContext, ChartDefinition, ChartType } from "../../types/chart/chart";
import {
  CommandResult,
  CreateChartCommand,
  DeleteChartCommand,
  DeleteFigureCommand,
  UpdateChartCommand,
} from "../../types/commands";
import { HeaderIndex, PixelPosition, RangeAdapterFunctions, UID } from "../../types/misc";
import { DOMDimension } from "../../types/rendering";
import { WorkbookData } from "../../types/workbook_data";
import { CorePlugin } from "../core_plugin";
import { FigurePlugin } from "./figures";

interface FigureChart {
  figureId: UID;
  chart: SpreadsheetChart;
}

interface ChartState {
  readonly charts: Record<UID, FigureChart | undefined>;
}

export class ChartPlugin extends CorePlugin<typeof ChartPlugin, ChartState> implements ChartState {
  static readonly dependencies = [FigurePlugin] as const;
  static getters = [
    "isChartDefined",
    "getChartDefinition",
    "getChartType",
    "getChartIds",
    "getChart",
    "getFigureIdFromChartId",
    "getContextCreationChart",
  ] as const;
  static commands = ["CREATE_CHART", "UPDATE_CHART", "DELETE_CHART"] as const;

  readonly charts: Record<UID, FigureChart | undefined> = {};

  validators = {
    "*ChartPluginCommands": this.getters.isSheetCommandValid,
    CREATE_CHART: this.checkCreateChart,
    UPDATE_CHART: this.checkUpdateChart,
    DELETE_CHART: this.rejectDeleteChart,
  };

  handlers = {
    UPDATE_CHART: this.onUpdateChart,
    CREATE_CHART: this.onCreateChart,
    DELETE_CHART: this.onDeleteChart,
    DELETE_FIGURE: this.onDeleteFigure,
    DUPLICATE_SHEET: this.onDuplicateSheet,
    DELETE_SHEET: this.onDeleteSheet,
  };

  private onDeleteSheet(cmd: { sheetId: UID }) {
    for (const id of this.getChartIds(cmd.sheetId)) {
      this.history.update("charts", id, undefined);
    }
  }

  private onDuplicateSheet(cmd: { sheetId: UID; sheetIdTo: UID }) {
    for (const chartId of this.getChartIds(cmd.sheetId)) {
      const { chart, figureId } = this.charts[chartId] || {};
      if (!chart || !figureId) {
        continue;
      }
      const fig = this.getters.getFigure(cmd.sheetId, figureId);
      if (!fig) {
        continue;
      }
      const figureIdBase = figureId.split(FIGURE_ID_SPLITTER).pop();
      const duplicatedFigureId = `${cmd.sheetIdTo}${FIGURE_ID_SPLITTER}${figureIdBase}`;
      const chartIdBase = chartId.split(FIGURE_ID_SPLITTER).pop();
      const duplicatedChartId = `${cmd.sheetIdTo}${FIGURE_ID_SPLITTER}${chartIdBase}`;
      const definition = chart.duplicateInDuplicatedSheet(cmd.sheetId, cmd.sheetIdTo);
      this.dispatch("CREATE_CHART", {
        figureId: duplicatedFigureId,
        chartId: duplicatedChartId,
        col: fig.col,
        row: fig.row,
        offset: fig.offset,
        size: { width: fig.width, height: fig.height },
        definition,
        sheetId: cmd.sheetIdTo,
      });
    }
  }

  private onDeleteFigure(cmd: DeleteFigureCommand) {
    for (const chartId in this.charts) {
      if (this.charts[chartId]?.figureId === cmd.figureId) {
        this.dispatch("DELETE_CHART", { chartId, sheetId: cmd.sheetId });
      }
    }
  }

  private onDeleteChart(cmd: DeleteChartCommand) {
    if (this.isChartDefined(cmd.chartId)) {
      this.history.update("charts", cmd.chartId, undefined);
    }
  }

  private onCreateChart(cmd: CreateChartCommand) {
    const { col, row, offset, size, sheetId, figureId } = cmd;
    // If figure position is not defined, it means that the figure already exist (see the validators)
    if (
      !this.getters.getFigure(sheetId, figureId) &&
      offset !== undefined &&
      col !== undefined &&
      row !== undefined
    ) {
      this.addFigure(figureId, sheetId, col, row, offset, size);
    }
    this.addChart(cmd.figureId, cmd.chartId, cmd.definition);
  }

  private onUpdateChart(cmd: UpdateChartCommand) {
    this.addChart(cmd.figureId, cmd.chartId, cmd.definition);
  }

  adaptRanges(rangeAdapters: RangeAdapterFunctions) {
    for (const [chartId, chart] of Object.entries(this.charts)) {
      if (!chart) {
        continue;
      }
      const newChart = SpreadsheetChart.fromDefinition(
        this.gettersWithSelf,
        chart.chart.sheetId,
        chart.chart.updateRanges(rangeAdapters)
      );
      this.history.update(
        "charts",
        chartId,
        newChart ? { figureId: chart.figureId, chart: newChart } : undefined
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Command Handling
  // ---------------------------------------------------------------------------

  private checkCreateChart(cmd: CreateChartCommand) {
    return this.checkValidations(
      cmd,
      this.chainValidations(
        this.checkFigureArguments,
        this.checkChartDefinition,
        this.checkChartDuplicate
      )
    );
  }

  private checkUpdateChart(cmd: UpdateChartCommand) {
    return this.checkValidations(
      cmd,
      this.chainValidations(
        this.checkChartDefinition,
        this.checkChartExists,
        this.checkChartChanged
      )
    );
  }

  private rejectDeleteChart() {
    return CommandResult.SubCommandOnly;
  }

  // ---------------------------------------------------------------------------
  // Getters
  // ---------------------------------------------------------------------------

  getContextCreationChart(chartId: UID): ChartCreationContext | undefined {
    return this.charts[chartId]?.chart.getContextCreation();
  }

  getChart(chartId: UID): SpreadsheetChart | undefined {
    return this.charts[chartId]?.chart;
  }

  getFigureIdFromChartId(chartId: UID): UID {
    if (!this.charts[chartId]) {
      throw new Error(`Chart with id ${chartId} does not exist.`);
    }
    return this.charts[chartId].figureId;
  }

  getChartType(chartId: UID): ChartType {
    const type = this.charts[chartId]?.chart.getRangeDefinition().type;
    if (!type) {
      throw new Error("Chart not defined.");
    }
    return type;
  }

  isChartDefined(chartId: UID): boolean {
    return chartId in this.charts && this.charts !== undefined;
  }

  getChartIds(sheetId: UID) {
    return Object.entries(this.charts)
      .filter(([, chart]) => chart?.chart.sheetId === sheetId)
      .map(([id]) => id);
  }

  getChartDefinition(chartId: UID): ChartDefinition<string> {
    const definition = this.charts[chartId]?.chart.getDefinition();
    if (!definition) {
      throw new Error(`There is no chart with the given id: ${chartId}`);
    }
    return definition;
  }

  // ---------------------------------------------------------------------------
  // Import/Export
  // ---------------------------------------------------------------------------

  import(data: WorkbookData) {
    for (const sheet of data.sheets) {
      if (sheet.figures) {
        for (const figure of sheet.figures) {
          // TODO:
          // figure data should be external IMO => chart should be in sheet.chart
          // instead of in figure.data
          if (figure.tag === "chart") {
            const chartId = figure.data.chartId;
            const definition = { ...figure.data };
            delete definition.chartId;
            const chart = SpreadsheetChart.fromStrDefinition(
              this.gettersWithSelf,
              sheet.id,
              definition
            );
            this.charts[chartId] = { chart, figureId: figure.id };
          } else if (figure.tag === "carousel") {
            for (const chartId in figure.data.chartDefinitions || {}) {
              const chartDefinition = figure.data.chartDefinitions[chartId];
              const chart = SpreadsheetChart.fromStrDefinition(
                this.gettersWithSelf,
                sheet.id,
                chartDefinition
              );
              this.charts[chartId] = { chart, figureId: figure.id };
            }
          }
        }
      }
    }
  }

  export(data: WorkbookData) {
    if (data.sheets) {
      for (const sheet of data.sheets) {
        for (const figure of sheet.figures) {
          if (figure.tag === "chart") {
            const chartId = Object.keys(this.charts).find(
              (chartId) => this.charts[chartId]?.figureId === figure.id
            );
            if (chartId) {
              const chartData = this.charts[chartId]?.chart.getDefinition();
              if (chartData) {
                figure.data = { ...chartData, chartId };
              }
            }
          } else if (figure.tag === "carousel") {
            const chartIds = Object.keys(this.charts).filter(
              (chartId) => this.charts[chartId]?.figureId === figure.id
            );
            const carouselData = {};
            for (const chartId of chartIds) {
              carouselData[chartId] = this.charts[chartId]?.chart.getDefinition();
            }
            figure.data = { ...figure.data, chartDefinitions: carouselData };
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Private
  // ---------------------------------------------------------------------------

  /**
   * Add a figure with tag chart with the given id at the given position
   */
  private addFigure(
    figureId: UID,
    sheetId: UID,
    col: HeaderIndex,
    row: HeaderIndex,
    offset: PixelPosition,
    size: DOMDimension = {
      width: DEFAULT_FIGURE_WIDTH,
      height: DEFAULT_FIGURE_HEIGHT,
    }
  ) {
    this.dispatch("CREATE_FIGURE", {
      sheetId,
      figureId,
      col,
      row,
      offset,
      size,
      tag: "chart",
    });
  }

  /**
   * Add a chart in the local state. If a chart already exists, this chart is
   * replaced
   */
  private addChart(figureId: UID, chartId: UID, definition: ChartDefinition) {
    const sheetId = this.getters.getFigureSheetId(figureId);
    if (sheetId) {
      const chart = SpreadsheetChart.fromStrDefinition(this.gettersWithSelf, sheetId, definition);
      this.history.update("charts", chartId, { figureId, chart });
    }
  }

  private checkChartDuplicate(cmd: CreateChartCommand): CommandResult {
    return this.isChartDefined(cmd.chartId)
      ? CommandResult.DuplicatedChartId
      : CommandResult.Success;
  }

  private checkChartDefinition(cmd: UpdateChartCommand | CreateChartCommand) {
    return SpreadsheetChart.validate(this, cmd.definition);
  }

  private checkChartExists(
    cmd: UpdateChartCommand | CreateChartCommand | DeleteChartCommand
  ): CommandResult {
    return this.isChartDefined(cmd.chartId)
      ? CommandResult.Success
      : CommandResult.ChartDoesNotExist;
  }

  private checkChartChanged(cmd: UpdateChartCommand): CommandResult {
    if (cmd.figureId !== this.charts[cmd.chartId]?.figureId) {
      return CommandResult.Success;
    }
    return deepEquals(this.getChartDefinition(cmd.chartId), cmd.definition)
      ? CommandResult.NoChanges
      : CommandResult.Success;
  }

  /** If the command is meant to create a new figure, the position & offset argument need to be defined in the command */
  private checkFigureArguments(cmd: CreateChartCommand): CommandResult {
    if (this.getters.getFigure(cmd.sheetId, cmd.figureId)) {
      return CommandResult.Success;
    }

    return cmd.offset !== undefined && cmd.col !== undefined && cmd.row !== undefined
      ? CommandResult.Success
      : CommandResult.MissingFigureArguments;
  }

  getFormulas(): CompiledFormula[] {
    return Object.values(this.charts)
      .filter(isDefined)
      .flatMap(({ chart }) => chart.getFormulas(this.gettersWithSelf));
  }
}
