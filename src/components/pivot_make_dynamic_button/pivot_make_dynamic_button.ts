import { signal, usePlugin } from "@odoo/owl";

import { positionToZone } from "../../helpers/zones";
import { ViewportsPlugin } from "../../owl_plugins/viewports_owl_plugin";
import { _t } from "../../translation";
import { cssPropertiesToCss } from "../helpers/css";
import { useTimeOut } from "../helpers/time_hooks";
import { OSComponent } from "../os_component";

/** Delay before the popover collapses back when the mouse leaves it */
const COLLAPSE_DELAY = 400;

export class ToDynamicPivotButton extends OSComponent {
  static template = "o-spreadsheet-ToDynamicPivotButton";

  private viewPlugin = usePlugin(ViewportsPlugin);
  private collapseTimeOut = useTimeOut();

  isExpanded = signal(false);

  get title(): string {
    return _t("Make this pivot dynamic");
  }

  get description(): string {
    return _t(
      "A dynamic pivot expands automatically when new rows or columns are added to its source data."
    );
  }

  get popoverStyle(): string {
    const col = 2;
    const row = 2;
    const sheetId = this.viewPlugin.displayedSheetId();
    const position = { sheetId, col, row };
    const visible = this.viewPlugin.viewports().isVisibleInViewport(position);
    const rect = this.viewPlugin.viewports().getVisibleRect(sheetId, positionToZone(position));

    return cssPropertiesToCss({
      visibility: visible ? "visible" : "hidden",
      left: `${rect.x + rect.width}px`,
      top: `${rect.y}px`,
    });
  }

  onMouseEnter() {
    this.collapseTimeOut.clear();
    this.isExpanded.set(true);
  }

  onMouseLeave() {
    this.collapseTimeOut.schedule(() => this.isExpanded.set(false), COLLAPSE_DELAY);
  }

  onConfirm() {
    this.close();
  }

  onDismiss() {
    this.close();
  }

  private close() {
    this.collapseTimeOut.clear();
    this.isExpanded.set(false);
  }
}
