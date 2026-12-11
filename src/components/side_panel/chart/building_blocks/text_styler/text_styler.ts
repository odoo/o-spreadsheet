import { proxy, useListener, useProps } from "@odoo/owl";
import { ActionSpec } from "../../../../../actions/action";
import { DEFAULT_FONT, DEFAULT_STYLE } from "../../../../../constants";
import { _t } from "../../../../../translation";
import { ChartStyle } from "../../../../../types/chart/chart";
import { Align, Color, Font, VerticalAlign } from "../../../../../types/misc";
import { ActionButton } from "../../../../action_button/action_button";
import { ColorPickerWidget } from "../../../../color_picker/color_picker_widget";
import { FontEditor } from "../../../../font_editor/font_editor";
import { FontSizeEditor } from "../../../../font_size_editor/font_size_editor";
import { OSComponent } from "../../../../os_component";
import { types } from "../../../../props_validation";

export interface TextStylerState {
  activeTool: string;
}

export class TextStyler extends OSComponent {
  static template = "o-spreadsheet.TextStyler";
  static components = { ColorPickerWidget, ActionButton, FontEditor, FontSizeEditor };

  protected props = useProps({
    style: types.ChartStyle(),
    updateStyle: types.function<(style: ChartStyle) => void>(),
    defaultStyle: types.object<Partial<ChartStyle>>().optional(),
    hasVerticalAlign: types.boolean().optional(),
    hasHorizontalAlign: types.boolean().optional(),
    hasFontSelector: types.boolean().optional(),
    hasForegroundColor: types.boolean().optional(true),
    hasBackgroundColor: types.boolean().optional(),
    class: types.string().optional(),
  });
  openedEl: HTMLElement | null = null;

  setup() {
    useListener(window, "click", this.onExternalClick.bind(this));
  }

  state = proxy({
    activeTool: "",
  });

  updateFontSize(fontSize: number) {
    this.props.updateStyle?.({ ...this.props.style, fontSize });
  }

  updateFont(font: Font) {
    this.props.updateStyle?.({ ...this.props.style, font });
    this.closeMenus();
  }

  toggleDropdownTool(tool: string, ev: MouseEvent) {
    const isOpen = this.state.activeTool === tool;
    this.closeMenus();
    this.state.activeTool = isOpen ? "" : tool;
    this.openedEl = isOpen ? null : (ev.target as HTMLElement);
  }

  /**
   * TODO: This is clearly not a goot way to handle external click, but
   * we currently have no other way to do it ... Should be done in
   * another task to handle the fact we want only one menu opened at a
   * time with something like a menu plugin ?
   */
  onExternalClick(ev: MouseEvent) {
    if (this.openedEl === ev.target) {
      return;
    }
    this.closeMenus();
  }

  onTextColorChange(color: Color) {
    this.props.updateStyle?.({ ...this.props.style, color });
    this.closeMenus();
  }

  onFillColorChange(color: Color) {
    this.props.updateStyle?.({ ...this.props.style, fillColor: color });
    this.closeMenus();
  }

  updateAlignment(align: Align) {
    this.props.updateStyle?.({ ...this.props.style, align });
    this.closeMenus();
  }

  updateVerticalAlignment(verticalAlign: VerticalAlign) {
    this.props.updateStyle?.({ ...this.props.style, verticalAlign });
    this.closeMenus();
  }

  toggleBold() {
    this.props.updateStyle?.({ ...this.props.style, bold: !this.bold });
  }

  toggleItalic() {
    this.props.updateStyle?.({ ...this.props.style, italic: !this.italic });
  }

  closeMenus() {
    this.state.activeTool = "";
    this.openedEl = null;
  }

  get align() {
    return this.props.style.align ?? this.props.defaultStyle?.align;
  }

  get verticalAlign() {
    return this.props.style.verticalAlign || this.props.defaultStyle?.verticalAlign;
  }

  get bold() {
    return this.props.style.bold ?? this.props.defaultStyle?.bold;
  }

  get italic() {
    return this.props.style.italic ?? this.props.defaultStyle?.italic;
  }

  get currentFontSize() {
    return this.props.style.fontSize ?? this.props.defaultStyle?.fontSize ?? DEFAULT_STYLE.fontSize;
  }

  get currentFont() {
    return this.props.style.font ?? this.props.defaultStyle?.font ?? DEFAULT_FONT;
  }

  get boldButtonAction(): ActionSpec {
    return {
      name: _t("Bold"),
      execute: () => this.toggleBold(),
      isActive: () => this.bold || false,
      isEnabledOnLockedSheet: true,
      icon: "o-spreadsheet-Icon.BOLD",
    };
  }

  get italicButtonAction(): ActionSpec {
    return {
      name: _t("Italic"),
      execute: () => this.toggleItalic(),
      isActive: () => this.italic || false,
      isEnabledOnLockedSheet: true,
      icon: "o-spreadsheet-Icon.ITALIC",
    };
  }

  get horizontalAlignButtonAction(): ActionSpec {
    let icon = "o-spreadsheet-Icon.ALIGN_LEFT";
    if (this.align === "center") {
      icon = "o-spreadsheet-Icon.ALIGN_CENTER";
    } else if (this.align === "right") {
      icon = "o-spreadsheet-Icon.ALIGN_RIGHT";
    }
    return { name: _t("Horizontal alignment"), icon, isEnabledOnLockedSheet: true };
  }

  get horizontalAlignActions(): ActionSpec[] {
    return [
      {
        name: _t("Left"),
        execute: () => this.updateAlignment("left"),
        isActive: () => this.align === "left",
        isEnabledOnLockedSheet: true,
        icon: "o-spreadsheet-Icon.ALIGN_LEFT",
      },
      {
        name: _t("Center"),
        execute: () => this.updateAlignment("center"),
        isActive: () => this.align === "center",
        isEnabledOnLockedSheet: true,
        icon: "o-spreadsheet-Icon.ALIGN_CENTER",
      },
      {
        name: _t("Right"),
        execute: () => this.updateAlignment("right"),
        isActive: () => this.align === "right",
        isEnabledOnLockedSheet: true,
        icon: "o-spreadsheet-Icon.ALIGN_RIGHT",
      },
    ];
  }

  get verticalAlignButtonAction(): ActionSpec {
    let icon = "o-spreadsheet-Icon.ALIGN_MIDDLE";
    if (this.verticalAlign === "top") {
      icon = "o-spreadsheet-Icon.ALIGN_TOP";
    } else if (this.verticalAlign === "bottom") {
      icon = "o-spreadsheet-Icon.ALIGN_BOTTOM";
    }
    return { name: _t("Vertical alignment"), icon, isEnabledOnLockedSheet: true };
  }

  get verticalAlignActions(): ActionSpec[] {
    return [
      {
        name: _t("Top"),
        execute: () => this.updateVerticalAlignment("top"),
        isActive: () => this.verticalAlign === "top",
        isEnabledOnLockedSheet: true,
        icon: "o-spreadsheet-Icon.ALIGN_TOP",
      },
      {
        name: _t("Middle"),
        execute: () => this.updateVerticalAlignment("middle"),
        isActive: () => this.verticalAlign === "middle",
        isEnabledOnLockedSheet: true,
        icon: "o-spreadsheet-Icon.ALIGN_MIDDLE",
      },
      {
        name: _t("Bottom"),
        execute: () => this.updateVerticalAlignment("bottom"),
        isActive: () => this.verticalAlign === "bottom",
        isEnabledOnLockedSheet: true,
        icon: "o-spreadsheet-Icon.ALIGN_BOTTOM",
      },
    ];
  }
}
