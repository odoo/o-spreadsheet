import { computed, proxy, signal, usePlugin, useProps } from "@odoo/owl";
import { deepEquals } from "../../../helpers/misc";
import { useEffectAfterPatch } from "../../../helpers/owl3_helpers";
import { getComputedTableStyle } from "../../../helpers/table_helpers";
import { createTableStyleContextMenuActions } from "../../../registries/menus/table_style_menu_registry";
import { TableConfig, TableMetaData, TableStyle } from "../../../types/table";
import { useResizeObserver } from "../../helpers/listener_hook";
import { MenuPopover, MenuState } from "../../menu_popover/menu_popover";
import { OSComponent } from "../../os_component";
import { types } from "../../props_validation";
import { SidePanelPlugin } from "../../side_panel/side_panel/side_panel_plugin";
import { drawPreviewTable } from "./table_canvas_helpers";

export class TableStylePreview extends OSComponent {
  static template = "o-spreadsheet-TableStylePreview";
  static components = { MenuPopover };

  protected props = useProps({
    tableConfig: types.signal<TableConfig>(),
    tableStyle: types.signal<TableStyle>(),
    type: types.signal<"table" | "pivot">(),
    styleId: types.string().optional(),
    selected: types.boolean().optional(),
    onClick: types.function().optional(),
  });

  private sidePanelPlugin = usePlugin(SidePanelPlugin);

  private canvasRef = signal.ref(HTMLCanvasElement);
  menu: MenuState = proxy({ isOpen: false, anchorRect: null, menuItems: [] });

  private tableConfig = computed(() => this.props.tableConfig(), { equals: deepEquals });
  private tableStyle = computed(() => this.props.tableStyle(), { equals: deepEquals });

  setup() {
    useEffectAfterPatch(() => this.drawTable());
    useResizeObserver(this.canvasRef, () => this.drawTable());
  }

  private drawTable() {
    const canvas = this.canvasRef();
    if (!canvas) {
      return;
    }
    const tableConfig = this.tableConfig();
    const tableStyle = this.tableStyle();
    const type = this.props.type();
    const ctx = canvas.getContext("2d")!;
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) {
      return;
    }
    canvas.width = width;
    canvas.height = height;
    let tableMetaData: TableMetaData;
    if (type === "table") {
      tableMetaData = { mode: "table", numberOfCols: 5, numberOfRows: 5 };
    } else {
      tableMetaData = {
        mode: "pivot",
        numberOfCols: 5,
        numberOfRows: 8,
        mainSubHeaderRows: new Set([tableConfig.numberOfHeaders, tableConfig.numberOfHeaders + 3]),
      };
    }
    const computedStyle = getComputedTableStyle(tableConfig, tableStyle, tableMetaData);
    drawPreviewTable(ctx, computedStyle, {
      ...tableMetaData,
      colWidth: (width - 1) / tableMetaData.numberOfCols,
      rowHeight: (height - 1) / tableMetaData.numberOfRows,
    });
  }

  onContextMenu(event: MouseEvent) {
    if (!this.props.styleId) {
      return;
    }
    this.menu.menuItems = createTableStyleContextMenuActions(this.spEnv, this.props.styleId);
    this.menu.isOpen = true;
    this.menu.anchorRect = { x: event.clientX, y: event.clientY, width: 0, height: 0 };
  }

  closeMenu() {
    this.menu.isOpen = false;
    this.menu.anchorRect = null;
    this.menu.menuItems = [];
  }

  get styleName(): string {
    if (!this.props.styleId) {
      return "";
    }
    return this.props.tableStyle().displayName;
  }

  get isStyleEditable(): boolean {
    if (!this.props.styleId) {
      return false;
    }
    return this.model().getters.isTableStyleEditable(this.props.styleId);
  }

  editTableStyle() {
    this.sidePanelPlugin.open("TableStyleEditorPanel", { styleId: this.props.styleId });
  }
}
