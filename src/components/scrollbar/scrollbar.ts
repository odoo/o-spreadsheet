import { onMounted, onPatched, signal, useProps, xml } from "@odoo/owl";
import { Component } from "../../owl3_compatibility_layer";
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
  private syncedScroll: Pixel = 0;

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
    this.syncedScroll = this.scrollbar.scroll;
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

  onScroll() {
    // ignore the browser rounding the scroll again after a layout change, e.g. a zoom
    if (Math.abs(this.scrollbar.scroll - this.syncedScroll) > 1) {
      this.props.onScroll(this.scrollbar.scroll);
    }
  }
}
