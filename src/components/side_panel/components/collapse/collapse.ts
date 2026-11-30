import { onMounted, signal, useEffect, useProps } from "@odoo/owl";
import { OSComponent } from "../../../os_component";

import { types } from "../../../props_validation";

export class Collapse extends OSComponent {
  static template = "o-spreadsheet-Collapse";
  protected props = useProps({
    isCollapsed: types.boolean(),
  });

  private contentRef = signal.ref();

  setup() {
    onMounted(() => {
      if (this.props.isCollapsed) {
        this.contentRef()?.classList.add("d-none");
      }
    });
    let wasCollapsed = this.props.isCollapsed;
    useEffect(() => {
      const isCollapsed = this.props.isCollapsed;
      if (isCollapsed !== wasCollapsed) {
        wasCollapsed = isCollapsed;
        this.startTransition(isCollapsed);
      }
    });
  }

  startTransition(isCollapsed: boolean) {
    const el = this.contentRef();
    if (!el) {
      return;
    }
    el.classList.remove("d-none");
    el.classList.add("overflow-hidden");
    const startHeight = isCollapsed ? el.scrollHeight : 0;
    const endHeight = isCollapsed ? 0 : el.scrollHeight;

    const animation = el.animate(
      [{ maxHeight: startHeight + "px" }, { maxHeight: endHeight + "px" }],
      { duration: 350, easing: "ease" }
    );
    animation.onfinish = () => {
      el.classList.remove("overflow-hidden");
      if (this.props.isCollapsed) {
        el.classList.add("d-none");
      }
    };
  }
}
