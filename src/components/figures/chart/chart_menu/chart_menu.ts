import { proxy, usePlugin, useProps } from "@odoo/owl";
import { Action } from "../../../../actions/action";
import { getChartMenuActions } from "../../../../actions/figure_menu_actions";
import { _t } from "../../../../translation";
import { GeoChartDefinition } from "../../../../types/chart/geo_chart";
import { MenuMouseEvent, ValueAndLabel } from "../../../../types/misc";
import { Rect } from "../../../../types/rendering";
import { FullScreenFigurePlugin } from "../../../full_screen_figure/full_screen_figure_owl_plugin";
import { getBoundingRectAsPOJO } from "../../../helpers/dom_helpers";
import { MenuPopover } from "../../../menu_popover/menu_popover";
import { OSComponent } from "../../../os_component";
import { types } from "../../../props_validation";
import { Select } from "../../../select/select";

import { InfoPopover } from "../../../info_popover/info_popover";

interface MenuItem {
  id: string;
  label: string;
  icon: string;
  onClick: (ev: MouseEvent) => void;
}

interface ChartMenuState {
  openedPopover?: "menu" | "info";
  anchorRect: null | Rect;
  menuItems: Action[];
}

export class ChartMenu extends OSComponent {
  static template = "o-spreadsheet-ChartMenu";
  static components = { MenuPopover, InfoPopover, Select };
  protected props = useProps({
    chartId: types.UID(),
    hasFullScreenButton: types.boolean().optional(true),
    displayEllipsisButton: types.boolean().optional(true),
  });

  private fullScreenFigurePlugin = usePlugin(FullScreenFigurePlugin);

  private state: ChartMenuState = proxy({
    openedPopover: undefined,
    anchorRect: null,
    menuItems: [],
  });

  getMenuItems(): MenuItem[] {
    const items: MenuItem[] = [];
    if (this.fullScreenMenuItem) {
      items.push(this.fullScreenMenuItem);
    }
    if (this.getAnnotationLink() || this.getAnnotationText()) {
      items.push({
        id: "chartInfo",
        label: _t("Chart Info"),
        icon: "o-spreadsheet-Icon.INFO",
        onClick: (ev: MenuMouseEvent) => this.showInfo(ev),
      });
    }
    return items;
  }

  get figureId() {
    return this.model().getters.getFigureIdFromChartId(this.props.chartId);
  }

  get chartDefinition() {
    return this.model().getters.getChartDefinition(this.props.chartId);
  }

  get backgroundColor() {
    const color = this.chartDefinition.background;
    return "background-color: " + (color || "#FFFFFF");
  }

  onClose() {
    this.state.openedPopover = undefined;
    this.state.anchorRect = null;
    this.state.menuItems = [];
  }

  openContextMenu(ev: MenuMouseEvent) {
    if (ev.closedMenuId === "menu-popover") {
      this.onClose();
      return;
    }
    this.state.openedPopover = "menu";
    this.state.anchorRect = getBoundingRectAsPOJO(ev.currentTarget as HTMLElement);
    this.state.menuItems = getChartMenuActions(this.figureId, this.spEnv);
  }

  showInfo(ev: MenuMouseEvent) {
    if (ev.closedMenuId === "info-popover") {
      this.onClose();
      return;
    }
    this.state.openedPopover = "info";
    this.state.anchorRect = getBoundingRectAsPOJO(ev.currentTarget as HTMLElement);
  }

  getAnnotationText() {
    return this.chartDefinition.annotationText;
  }

  getAnnotationLink() {
    return this.chartDefinition.annotationLink;
  }

  get fullScreenMenuItem(): MenuItem | undefined {
    if (!this.props.hasFullScreenButton) {
      return undefined;
    }
    if (this.chartDefinition.type === "scorecard") {
      return undefined;
    }
    const isFullScreen = this.figureId === this.fullScreenFigurePlugin.fullScreenFigure()?.id;
    return {
      id: "fullScreenChart",
      label: isFullScreen ? _t("Exit Full Screen") : _t("Full Screen"),
      icon: isFullScreen ? "o-spreadsheet-Icon.FULLSCREEN_OUT" : "o-spreadsheet-Icon.FULLSCREEN_IN",
      onClick: () => {
        this.fullScreenFigurePlugin.toggleFullScreenFigure(this.figureId);
      },
    };
  }

  get regionOptions(): ValueAndLabel[] {
    return this.model()
      .getters.getAvailableChartRegions(this.props.chartId)
      .map((r) => ({ value: r.id, label: r.label }));
  }

  get selectedRegion(): string {
    const definition = this.model().getters.getChartDefinition(this.props.chartId);
    if (!definition.type.includes("geo")) {
      return "";
    }
    const geoDef = definition as GeoChartDefinition<string>;
    const availableRegions = this.model().getters.getGeoChartAvailableRegions();
    return geoDef.region || availableRegions[0]?.id || "";
  }

  onRegionSelected(region: string) {
    this.model().dispatch("UPDATE_CHART_REGION", {
      chartId: this.props.chartId,
      region,
    });
  }

  isMenuAvailable() {
<<<<<<< 1c584115314315810f828b3fe3ed17d578443c44
    return (
      (this.model().getters.isDashboard() || !this.model().getters.isReadonly()) &&
      this.props.displayEllipsisButton
    );
||||||| 5737aa46f8c238307b5f714b82e44e8491442b3c
    return (
      (this.env.model.getters.isDashboard() || !this.env.model.getters.isReadonly()) &&
      this.props.displayEllipsisButton
    );
=======
    return this.props.displayEllipsisButton;
>>>>>>> 0c9395f223989dd5062c11e5e6bed59b8820430f
  }
}
