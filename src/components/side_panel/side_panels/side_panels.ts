import { usePlugin } from "@odoo/owl";
import { useLayoutEffect } from "../../../owl3_compatibility_layer";
import { sidePanelRegistry } from "../../../registries/side_panel_registry";
import { PropsOf } from "../../../types/props_of";
import { cssPropertiesToCss } from "../../helpers/css";
import { startDnd } from "../../helpers/drag_and_drop";
import { OSComponent } from "../../os_component";
import { SidePanel } from "../side_panel/side_panel";
import { SidePanelPlugin } from "../side_panel/side_panel_plugin";

export class SidePanels extends OSComponent {
  static template = "o-spreadsheet-SidePanels";
  static components = { SidePanel };
  sidePanelPlugin = usePlugin(SidePanelPlugin);

  setup() {
    useLayoutEffect(
      () => {
        if (this.sidePanelPlugin.mainPanel() && !this.sidePanelPlugin.isMainPanelOpen()) {
          this.sidePanelPlugin.closeMainPanel();
        }
        if (this.sidePanelPlugin.secondaryPanel() && !this.sidePanelPlugin.isSecondaryPanelOpen()) {
          this.sidePanelPlugin.close();
        }
      },
      () => [this.sidePanelPlugin.isMainPanelOpen(), this.sidePanelPlugin.isSecondaryPanelOpen()]
    );
  }

  startHandleDrag(panel: "mainPanel" | "secondaryPanel", ev: MouseEvent) {
    const startingCursor = document.body.style.cursor;
    const panelInfo =
      panel === "mainPanel"
        ? this.sidePanelPlugin.mainPanel()
        : this.sidePanelPlugin.secondaryPanel();
    if (!panelInfo) {
      return;
    }
    const startSize = panelInfo.size;
    const startPosition = ev.clientX;
    const onMouseMove = (ev: MouseEvent) => {
      document.body.style.cursor = "col-resize";
      const newSize = startSize + startPosition - ev.clientX;
      this.sidePanelPlugin.changePanelSize(panel, newSize);
    };
    const cleanUp = () => {
      document.body.style.cursor = startingCursor;
    };
    startDnd(onMouseMove, cleanUp);
  }

  get mainPanelProps(): PropsOf<SidePanel> | undefined {
    const panelProps = this.sidePanelPlugin.mainPanelProps();
    const mainPanel = this.sidePanelPlugin.mainPanel();
    if (!mainPanel || !panelProps) {
      return undefined;
    }
    return {
      panelContent: sidePanelRegistry.get(mainPanel.componentTag),
      panelProps,
      onCloseSidePanel: () => this.sidePanelPlugin.closeMainPanel(),
      onTogglePinPanel: () => this.sidePanelPlugin.togglePinPanel(),
      onStartHandleDrag: (ev: MouseEvent) => this.startHandleDrag("mainPanel", ev),
      onResetPanelSize: () => this.sidePanelPlugin.resetPanelSize("mainPanel"),
      isPinned: mainPanel.isPinned,
      onToggleCollapsePanel: () => this.sidePanelPlugin.toggleCollapsePanel("mainPanel"),
      isCollapsed: mainPanel.isCollapsed,
    };
  }

  get secondaryPanelProps(): PropsOf<SidePanel> | undefined {
    const panelProps = this.sidePanelPlugin.secondaryPanelProps();
    const secondaryPanel = this.sidePanelPlugin.secondaryPanel();
    if (!secondaryPanel || !panelProps) {
      return undefined;
    }
    return {
      panelContent: sidePanelRegistry.get(secondaryPanel.componentTag),
      panelProps,
      onCloseSidePanel: () => this.sidePanelPlugin.close(),
      onStartHandleDrag: (ev: MouseEvent) => this.startHandleDrag("secondaryPanel", ev),
      onResetPanelSize: () => this.sidePanelPlugin.resetPanelSize("secondaryPanel"),
      onToggleCollapsePanel: () => this.sidePanelPlugin.toggleCollapsePanel("secondaryPanel"),
      isCollapsed: secondaryPanel.isCollapsed,
    };
  }

  get panelList() {
    return [
      {
        key: this.sidePanelPlugin.secondaryPanelKey(),
        props: this.secondaryPanelProps,
        style: this.sidePanelPlugin.secondaryPanel()
          ? cssPropertiesToCss({ width: `${this.sidePanelPlugin.secondaryPanel()?.size}px` })
          : "",
      },
      {
        key: this.sidePanelPlugin.mainPanelKey(),
        props: this.mainPanelProps,
        style: this.sidePanelPlugin.mainPanel()
          ? cssPropertiesToCss({ width: `${this.sidePanelPlugin.mainPanel()?.size}px` })
          : "",
      },
    ].filter((panel) => panel.key && panel.props);
  }
}
