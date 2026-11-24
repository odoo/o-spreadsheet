import { OwlPluginWithModel } from "../../owl_plugins/owl_plugin_with_model";

export class SpreadsheetPrintFirstPagePlugin extends OwlPluginWithModel {
  printFirstPage(page: HTMLElement) {
    return page;
  }
}
