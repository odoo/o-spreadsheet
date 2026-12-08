import { onMounted, onPatched, signal, usePlugin, useProps, xml } from "@odoo/owl";
import { Component } from "../../owl3_compatibility_layer";
import { DevicePixelRatioPlugin } from "../../owl_plugins/device_pixel_ratio_owl_plugin";
import { ZoomPlugin } from "../../owl_plugins/zoom_plugin";
import { Pixel } from "../../types/misc";
import { ScrollDirection } from "../../types/scroll_direction";
import { cssPropertiesToCss } from "../helpers/css";
import { types } from "../props_validation";
import { ScrollBar as ScrollBarElement } from "../scrollbar";

export class ScrollBar extends Component<any> {
  static template = xml/*xml*/ `
    <div
        t-attf-class="o-scrollbar {{this.props.direction}}"
        t-on-scroll="this.onScroll"
        t-ref="this.scrollbarRef"
        t-att-style="this.positionCss">
      <div t-att-style="this.sizeCss"/>
    </div>
  `;

  protected props = useProps({
    width: types.Pixel().optional(1),
    height: types.Pixel().optional(1),
    direction: types.customValidator(types.string() as ScrollDirection, (direction) =>
      ["horizontal", "vertical"].includes(direction)
    ),
    position: types.CSSProperties(),
    offset: types.Pixel(),
    onScroll: types.function<(offset: Pixel) => void>(),
  });

  private scrollbarRef = signal.ref();
  private scrollbar!: ScrollBarElement;
  private zoomPlugin = usePlugin(ZoomPlugin);
  private devicePixelRatioPlugin = usePlugin(DevicePixelRatioPlugin);
  /** The offset the DOM scroll was last set to */
  private syncedOffset: Pixel | undefined = undefined;

  setup() {
    this.scrollbar = new ScrollBarElement(this.scrollbarRef(), this.props.direction);
    onMounted(() => {
      this.scrollbar.el = this.scrollbarRef()!;
      this.syncScroll();
    });
    // Resync on every patch: the browser can reset or clamp the DOM scroll without `offset` changing.
    onPatched(() => this.syncScroll());
  }

  private syncScroll() {
    if (this.scrollbar.scroll !== this.props.offset) {
      this.scrollbar.scroll = this.props.offset;
    }
    this.syncedOffset = this.props.offset;
  }

  get sizeCss() {
    return cssPropertiesToCss({
      width: `${this.props.width}px`,
      height: `${this.props.height}px`,
    });
  }

  get positionCss() {
    return cssPropertiesToCss(this.props.position);
  }

  /**
   * Only report the scrolls of the user, i.e. when the DOM scroll moved away from the offset it
   * was last set to. Compared to the current offset instead, a scroll event received before the
   * DOM is synced with a new offset would move the grid back to the previous one.
   * The browser also snaps the scroll position to the device pixels when it is set, and again
   * when the zoom changes, which is not a scroll from the user either.
   */
  onScroll(ev) {
    const devicePixel =
      1 / (this.zoomPlugin.zoomLevel() * (this.devicePixelRatioPlugin.devicePixelRatio() || 1));
    const scroll = this.scrollbar.scroll;
    if (
      this.syncedOffset === undefined ||
      Math.abs(scroll - this.syncedOffset) >= 2 * devicePixel
    ) {
      this.props.onScroll(scroll);
    }
  }
}
