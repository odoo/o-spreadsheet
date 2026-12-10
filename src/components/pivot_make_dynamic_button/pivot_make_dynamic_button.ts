import { signal, usePlugin, useProps } from "@odoo/owl";

import { positionToZone } from "../../helpers/zones";
import { MakePivotDynamicOwlPlugin } from "../../owl_plugins/make_pivot_dynamic_owl_plugin";
import { ViewportsPlugin } from "../../owl_plugins/viewports_owl_plugin";
import { _t } from "../../translation";
import { PropsOf } from "../../types/props_of";
import { Rect } from "../../types/rendering";
import { useTimeOut } from "../helpers/time_hooks";
import { OSComponent } from "../os_component";
import { Popover } from "../popover/popover";
import { types } from "../props_validation";

/** Delay before the popover collapses back when the mouse leaves it */
const COLLAPSE_DELAY = 400;

export class ToDynamicPivotButton extends OSComponent {
  static template = "o-spreadsheet-ToDynamicPivotButton";
  static components = { Popover };

  protected props = useProps({
    gridRect: types.Rect(),
  });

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

  get popoverProps(): PropsOf<Popover> {
    return {
      anchorRect: this.anchorRect,
      positioning: "bottom-left",
      onPopoverHidden: () => this.collapse(),
    };
  }

  private get anchorRect(): Rect {
    const pivotZone = this.makePivotDynamicPlugin.staticPivotZone();
    if (!pivotZone) {
      return { x: 0, y: 0, width: 0, height: 0 };
    }
    const { sheetId, zone } = pivotZone;
    const bottomLeft = { sheetId, col: zone.left, row: zone.bottom };
    const rect = this.viewPlugin
      .viewports()
      .getVisibleRectWithZoom(sheetId, positionToZone(bottomLeft));
    return {
      x: this.props.gridRect.x + rect.x,
      y: this.props.gridRect.y + rect.y,
      width: 0,
      height: 0,
    };
  }

  onMouseEnter() {
    this.collapseTimeOut.clear();
    this.isExpanded.set(true);
  }

  onMouseLeave() {
    this.collapseTimeOut.schedule(() => this.isExpanded.set(false), COLLAPSE_DELAY);
  }

  onConfirm() {
    this.makePivotDynamicPlugin.makePivotDynamic();
    this.collapse();
  }

  onDismiss() {
    this.collapse();
    this.makePivotDynamicPlugin.clearPivotZone();
  }

  private collapse() {
    this.collapseTimeOut.clear();
    this.isExpanded.set(false);
  }
}
