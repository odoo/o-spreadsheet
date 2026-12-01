import { computed, signal } from "@odoo/owl";
import { usePluginButTheCorrectVersion } from "../../helpers/owl3_helpers";
import { positionToZone } from "../../helpers/zones";
import { DelayedHoveredCellPlugin } from "../../owl_plugins/hovered_cell_owl_plugin";
import { OwlPluginWithModel } from "../../owl_plugins/owl_plugin_with_model";
import { ViewportsPlugin } from "../../owl_plugins/viewports_owl_plugin";
import { cellPopoverRegistry } from "../../registries/cell_popovers_registry";
import {
  CellPopoverType,
  ClosedCellPopover,
  OpenCellPopover,
  PositionedCellPopoverComponent,
} from "../../types/cell_popovers";
import { Command } from "../../types/commands";
import { CellPosition, Position } from "../../types/misc";
import { Rect } from "../../types/rendering";

export class CellPopoverPlugin extends OwlPluginWithModel {
  private persistentPopover = signal<(CellPosition & { type: CellPopoverType }) | undefined>(
    undefined
  );

  protected hoveredCell = usePluginButTheCorrectVersion(DelayedHoveredCellPlugin);
  private viewPlugin = usePluginButTheCorrectVersion(ViewportsPlugin);

  handle(cmd: Command) {
    switch (cmd.type) {
      case "ACTIVATE_SHEET":
        this.close();
    }
  }

  open({ col, row }: Position, type: CellPopoverType): void {
    const sheetId = this.viewPlugin.displayedSheetId();
    if (!cellPopoverRegistry.contains(type)) {
      return;
    }
    this.persistentPopover.set({ col, row, sheetId, type });
  }

  close() {
    this.persistentPopover.set(undefined);
  }

  persistentCellPopover = computed<OpenCellPopover | ClosedCellPopover>(() => {
    const persistentPopover = this.persistentPopover();
    return persistentPopover ? { isOpen: true, ...persistentPopover } : { isOpen: false };
  });

  isOpen = computed(() => this.persistentPopover() !== undefined);

  cellPopover = computed<ClosedCellPopover | PositionedCellPopoverComponent>(() => {
    const sheetId = this.viewPlugin.displayedSheetId();

    const persistentPopover = this.persistentPopover();
    if (
      persistentPopover &&
      persistentPopover.sheetId === sheetId &&
      this.viewPlugin.viewports().isVisibleInViewport(persistentPopover)
    ) {
      const position = this.model().getters.getMainCellPosition(persistentPopover);
      const popover = cellPopoverRegistry
        .get(persistentPopover.type)
        .onOpen?.(position, this.model().getters);
      return !popover?.isOpen
        ? { isOpen: false }
        : {
            ...popover,
            anchorRect: this.computePopoverAnchorRect(persistentPopover),
          };
    }
    const hoveredPosition = this.hoveredCell.position();
    if (
      hoveredPosition === undefined ||
      hoveredPosition.sheetId !== sheetId ||
      !this.viewPlugin.viewports().isVisibleInViewport(hoveredPosition)
    ) {
      return { isOpen: false };
    }
    const position = this.model().getters.getMainCellPosition(hoveredPosition);
    const popover = cellPopoverRegistry
      .getAll()
      .map((matcher) => matcher.onHover?.(position, this.model().getters))
      .find((popover) => popover?.isOpen);
    return !popover?.isOpen
      ? { isOpen: false }
      : {
          ...popover,
          anchorRect: this.computePopoverAnchorRect(position),
        };
  });

  private computePopoverAnchorRect({ col, row }: Position): Rect {
    const sheetId = this.viewPlugin.displayedSheetId();
    const merge = this.model().getters.getMerge({ sheetId, col, row });
    if (merge) {
      return this.viewPlugin.viewports().getVisibleRect(sheetId, merge);
    }
    return this.viewPlugin.viewports().getVisibleRect(sheetId, positionToZone({ col, row }));
  }
}
