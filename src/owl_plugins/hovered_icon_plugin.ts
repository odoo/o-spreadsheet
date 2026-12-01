import { signal } from "@odoo/owl";
import { CellPosition } from "../types/misc";
import { OwlPluginWithModel } from "./owl_plugin_with_model";

interface HoveredIcon {
  id: string;
  position: CellPosition;
}

export class HoveredIconPlugin extends OwlPluginWithModel {
  hoveredIcon = signal<HoveredIcon | undefined>(undefined);

  setHoveredIcon(icon: HoveredIcon | undefined) {
    this.hoveredIcon.set(icon);
  }
}
