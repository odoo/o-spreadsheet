import { signal, usePlugin } from "@odoo/owl";

import { MakePivotDynamicOwlPlugin } from "../../owl_plugins/make_pivot_dynamic_owl_plugin";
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
  private makePivotDynamicPlugin = usePlugin(MakePivotDynamicOwlPlugin);
  private collapseTimeOut = useTimeOut();

  isExpanded = signal(false);

  get isDisplayed(): boolean {
    const pivotZone = this.makePivotDynamicPlugin.staticPivotZone();
    return (
      !!pivotZone &&
      this.viewPlugin.viewports().isZoneVisibleInViewport(pivotZone.sheetId, pivotZone.zone)
    );
  }

  get title(): string {
    return _t("Create dynamic pivot");
  }

  get description(): string {
    return _t("The current pivot will not expand with new data. Do you want to see new data ?");
  }

  get popoverStyle(): string {
    const pivotZone = this.makePivotDynamicPlugin.staticPivotZone();
    if (!pivotZone) {
      return "";
    }
    const { sheetId, zone } = pivotZone;
    const rect = this.viewPlugin.viewports().getVisibleRect(sheetId, zone);

    return cssPropertiesToCss({
      left: `${rect.x + rect.width}px`,
      top: `${rect.y + rect.height}px`,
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
