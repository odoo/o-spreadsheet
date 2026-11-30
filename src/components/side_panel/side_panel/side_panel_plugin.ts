import { computed, signal, useOnChange, usePlugin } from "@odoo/owl";
import { IsSmallPlugin } from "../../../owl_plugins/is_small_plugin";
import { NotificationPlugin } from "../../../owl_plugins/notification_owl_plugin";
import { OwlPluginWithModel } from "../../../owl_plugins/owl_plugin_with_model";
import { SpreadsheetRectPlugin } from "../../../owl_plugins/spreadsheet_rect_plugin";
import { sidePanelRegistry } from "../../../registries/side_panel_registry_definition";
import { _t } from "../../../translation";

export interface SidePanelComponentProps {
  onCloseSidePanel?: () => void;
  [key: string]: any;
}

interface OpenSidePanel {
  isOpen: true;
  props?: SidePanelComponentProps;
  key?: string;
}

interface ClosedSidePanel {
  isOpen: false;
}

export type SidePanelState = OpenSidePanel | ClosedSidePanel;

export const DEFAULT_SIDE_PANEL_SIZE = 350;
export const COLLAPSED_SIDE_PANEL_SIZE = 45;
export const MIN_SHEET_VIEW_WIDTH = 150;

interface PanelInfo {
  currentPanelProps: SidePanelComponentProps;
  componentTag: string;
  size: number;
  isCollapsed?: boolean;
}

export class SidePanelPlugin extends OwlPluginWithModel {
  mainPanel = signal<(PanelInfo & { isPinned?: boolean }) | undefined>(undefined);
  secondaryPanel = signal<PanelInfo | undefined>(undefined);
  availableWidth: number = 0;

  isSmallPlugin = usePlugin(IsSmallPlugin);
  notificationPlugin = usePlugin(NotificationPlugin);
  spreadsheetRectPlugin = usePlugin(SpreadsheetRectPlugin);

  setup() {
    super.setup();
    useOnChange(
      () => [this.spreadsheetRectPlugin.rect().width],
      () => {
        const width = this.spreadsheetRectPlugin.rect().width;
        this.availableWidth = width - MIN_SHEET_VIEW_WIDTH;
        if (this.secondaryPanel() && width - this.totalPanelSize() < MIN_SHEET_VIEW_WIDTH) {
          this.closeSecondaryPanel();
        }
        const mainPanel = this.mainPanel();
        if (mainPanel && width - this.totalPanelSize() < MIN_SHEET_VIEW_WIDTH) {
          this.mainPanel.set({
            ...mainPanel,
            size: Math.max(width - MIN_SHEET_VIEW_WIDTH, DEFAULT_SIDE_PANEL_SIZE),
          });
        }
      }
    );
  }

  isMainPanelOpen = computed(() => {
    const mainPanel = this.mainPanel();
    return !mainPanel || !mainPanel.componentTag ? false : this.computeState(mainPanel).isOpen;
  });

  isSecondaryPanelOpen = computed(() => {
    const secondaryPanel = this.secondaryPanel();
    return secondaryPanel && secondaryPanel.componentTag
      ? this.computeState(secondaryPanel).isOpen
      : false;
  });

  mainPanelProps = computed((): SidePanelComponentProps | undefined => {
    const mainPanel = this.mainPanel();
    return mainPanel ? this.getPanelProps(mainPanel) : undefined;
  });

  mainPanelKey = computed((): string | undefined => {
    const mainPanel = this.mainPanel();
    return mainPanel ? this.getPanelKey(mainPanel) : undefined;
  });

  secondaryPanelProps = computed((): SidePanelComponentProps | undefined => {
    const secondaryPanel = this.secondaryPanel();
    return secondaryPanel ? this.getPanelProps(secondaryPanel) : undefined;
  });

  secondaryPanelKey = computed((): string | undefined => {
    const secondaryPanel = this.secondaryPanel();
    return secondaryPanel ? this.getPanelKey(secondaryPanel) : undefined;
  });

  totalPanelSize = computed(
    () => (this.mainPanel()?.size || 0) + (this.secondaryPanel()?.size ?? 0)
  );

  private getPanelProps(panelInfo: PanelInfo): SidePanelComponentProps {
    const state = this.computeState(panelInfo);
    if (state.isOpen) {
      panelInfo.currentPanelProps = state.props ?? panelInfo.currentPanelProps;
      return state.props ?? {};
    }
    return {};
  }

  private getPanelKey(panelInfo: PanelInfo): string | undefined {
    const state = this.computeState(panelInfo);
    if (state.isOpen) {
      return state.key;
    }
    return undefined;
  }

  open(componentTag: string, currentPanelProps: SidePanelComponentProps = {}) {
    if (this.isSmallPlugin.isSmall()) {
      return;
    }

    const newPanelInfo = { currentPanelProps, componentTag, size: DEFAULT_SIDE_PANEL_SIZE };
    const state = this.computeState(newPanelInfo);
    if (!state.isOpen) {
      return;
    }

    const mainPanel = this.mainPanel();
    if (!mainPanel || !mainPanel.isPinned || this.mainPanelKey() === state.key) {
      this._openPanel("mainPanel", newPanelInfo, state);
      return;
    }

    // Try to open secondary panel if main panel is pinned
    if (
      !this.secondaryPanel() &&
      COLLAPSED_SIDE_PANEL_SIZE + DEFAULT_SIDE_PANEL_SIZE > this.availableWidth
    ) {
      this.notificationPlugin.notifyUser({
        sticky: false,
        type: "warning",
        text: _t("The window is too small to display multiple side panels."),
      });
      return;
    }

    if (!mainPanel.isCollapsed) {
      this.toggleCollapsePanel("mainPanel");
    }

    this._openPanel("secondaryPanel", newPanelInfo, state);
  }

  replace(
    componentTag: string,
    currentPanelKey: string,
    currentPanelProps: SidePanelComponentProps = {}
  ) {
    if (currentPanelKey !== this.mainPanelKey() && currentPanelKey !== this.secondaryPanelKey()) {
      return;
    }
    const newPanelInfo = { currentPanelProps, componentTag, size: DEFAULT_SIDE_PANEL_SIZE };
    const state = this.computeState(newPanelInfo);
    if (!state.isOpen) {
      return;
    }
    const ensureMainPanelExpanded = () => {
      if (this.mainPanel()?.isCollapsed) {
        this.toggleCollapsePanel("mainPanel");
      }
    };

    // Close the current panel if the target panel is already open
    const isMainPanel = this.mainPanelKey() === state.key;
    const isSecondaryPanel = this.secondaryPanelKey() === state.key;
    if (isMainPanel && this.secondaryPanel()) {
      this.close();
      ensureMainPanelExpanded();
      return;
    }
    if (isSecondaryPanel) {
      this.closeMainPanel();
      this.togglePinPanel();
      ensureMainPanelExpanded();
      return;
    }

    const targetPanel = this.mainPanelKey() === currentPanelKey ? "mainPanel" : "secondaryPanel";
    this._openPanel(targetPanel, newPanelInfo, state);
  }

  private _openPanel(
    panel: "mainPanel" | "secondaryPanel",
    newPanel: PanelInfo,
    state: OpenSidePanel
  ) {
    const currentPanel = this[panel]();

    if (currentPanel && newPanel.componentTag !== currentPanel.componentTag) {
      currentPanel.currentPanelProps?.onCloseSidePanel?.();
    }
    this[panel].set({
      currentPanelProps: state.props ?? {},
      componentTag: newPanel.componentTag,
      size: currentPanel?.size || DEFAULT_SIDE_PANEL_SIZE,
      isCollapsed: currentPanel?.isCollapsed || false,
      isPinned: panel === "mainPanel" ? this.mainPanel()?.isPinned : false,
    });
    if (currentPanel?.isCollapsed) {
      this.toggleCollapsePanel(panel);
    }
  }

  toggle(componentTag: string, panelProps: SidePanelComponentProps = {}) {
    const panel = this.mainPanel()?.isPinned ? this.secondaryPanel() : this.mainPanel();
    if (panel && componentTag === panel.componentTag) {
      this.close();
    } else {
      this.open(componentTag, panelProps);
    }
  }

  close() {
    if (this.mainPanel()?.isPinned) {
      if (this.secondaryPanel()) {
        this.closeSecondaryPanel();
      }
      return;
    }
    this.mainPanel()?.currentPanelProps.onCloseSidePanel?.();
    this.mainPanel.set(undefined);
  }

  private closeSecondaryPanel() {
    this.secondaryPanel()?.currentPanelProps.onCloseSidePanel?.();
    this.secondaryPanel.set(undefined);
    if (this.mainPanel()?.isCollapsed) {
      this.toggleCollapsePanel("mainPanel");
    }
  }

  closeMainPanel() {
    this.mainPanel()?.currentPanelProps.onCloseSidePanel?.();
    this.mainPanel.set(this.secondaryPanel() || undefined);
    this.secondaryPanel.set(undefined);
  }

  changePanelSize(panel: "mainPanel" | "secondaryPanel", size: number) {
    const panelInfo = this[panel]();
    if (!panelInfo || ("isCollapsed" in panelInfo && panelInfo.isCollapsed)) {
      return;
    }

    size = Math.max(size, DEFAULT_SIDE_PANEL_SIZE);
    let otherPanelSize =
      panel === "mainPanel" ? this.secondaryPanel()?.size || 0 : this.mainPanel()?.size || 0;

    if (size > this.availableWidth - otherPanelSize) {
      const secondaryPanel = this.secondaryPanel();
      if (panel === "mainPanel" && secondaryPanel) {
        // reduce the secondary panel size to fit the main panel
        otherPanelSize = Math.max(this.availableWidth - size, DEFAULT_SIDE_PANEL_SIZE);
        this.secondaryPanel.set({ ...secondaryPanel, size: otherPanelSize });
      }
      size = Math.max(this.availableWidth - otherPanelSize, DEFAULT_SIDE_PANEL_SIZE);
    }
    this[panel].set({ ...panelInfo, size });
  }

  resetPanelSize(panel: "mainPanel" | "secondaryPanel") {
    const currentPanel = this[panel]();
    if (currentPanel) {
      this[panel].set({ ...currentPanel, size: DEFAULT_SIDE_PANEL_SIZE });
    }
  }

  togglePinPanel() {
    const mainPanel = this.mainPanel();
    if (!mainPanel) {
      return;
    }
    const isPinned = !mainPanel.isPinned;
    this.mainPanel.set({ ...mainPanel, isPinned });
    if (!isPinned && this.secondaryPanel()) {
      this.secondaryPanel()?.currentPanelProps.onCloseSidePanel?.();
      this.mainPanel.set(this.secondaryPanel());
      this.secondaryPanel.set(undefined);
    }
  }

  togglePinnedSidePanel(componentTag: string, panelProps: SidePanelComponentProps = {}) {
    if (this.mainPanel()?.componentTag === componentTag && this.isMainPanelOpen()) {
      if (this.mainPanel()?.isCollapsed) {
        this.toggleCollapsePanel("mainPanel");
      } else {
        this.closeMainPanel();
      }
      return;
    }
    if (this.secondaryPanel()?.componentTag === componentTag && this.isSecondaryPanelOpen()) {
      this.closeSecondaryPanel();
      return;
    }
    this.open(componentTag, panelProps);
    if (!this.mainPanel()?.isPinned) {
      this.togglePinPanel();
    }
  }

  toggleCollapsePanel(panel: "mainPanel" | "secondaryPanel") {
    const panelInfo = this[panel]();
    if (!panelInfo) {
      return;
    }
    if (panelInfo.isCollapsed) {
      this[panel].set({ ...panelInfo, isCollapsed: false });
      this.changePanelSize(panel, DEFAULT_SIDE_PANEL_SIZE);
    } else {
      this[panel].set({ ...panelInfo, isCollapsed: true, size: COLLAPSED_SIDE_PANEL_SIZE });
    }
  }

  private computeState({
    componentTag,
    currentPanelProps: initialPanelProps,
  }: PanelInfo): SidePanelState {
    const customComputeState = sidePanelRegistry.get(componentTag).computeState;
    const state: SidePanelState = customComputeState
      ? customComputeState(this.model().getters, initialPanelProps)
      : { isOpen: true, props: initialPanelProps };
    return state.isOpen ? { ...state, key: state.key || componentTag } : state;
  }
}
