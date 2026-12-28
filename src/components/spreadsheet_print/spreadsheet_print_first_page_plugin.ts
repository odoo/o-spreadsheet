import { OwlPluginWithModel } from "../../owl_plugins/owl_plugin_with_model";

export class SpreadsheetPrintFirstPagePlugin extends OwlPluginWithModel {
  getFirstPageCSS() {
    return "";
  }

  printFirstPage(page: HTMLElement) {
    return page;
  }
}
