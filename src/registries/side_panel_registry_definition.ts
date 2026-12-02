import type { SidePanelState } from "../components/side_panel/side_panel/side_panel_plugin";
import { Getters } from "../types/getters";
import type { SpreadsheetActionEnv } from "../types/spreadsheet_env";
import { Registry } from "./registry";

//------------------------------------------------------------------------------
// Side Panel Registry
//------------------------------------------------------------------------------

/**
 * The registry is defined in its own module, without any reference to the side
 * panel components, to avoid a circular dependency between the side panel plugin
 * (which reads the registry) and the panel components (which use the plugin).
 * The registry content is declared in `side_panel_registry.ts`.
 */

export interface SidePanelContent {
  title: string | ((env: SpreadsheetActionEnv, props: object) => string);
  Body: any;
  Footer?: any;
  /**
   * A callback used to validate the props or generate new props
   * based on the current state of the spreadsheet model, using the getters.
   */
  computeState?: (getters: Getters, initialProps: object) => SidePanelState;
  /**
   * Keep the body mounted (only hidden) while the panel is collapsed, to
   * preserve its local state (sorting, scroll position, ...).
   */
  keepMountedWhenCollapsed?: boolean;
}

export const sidePanelRegistry = new Registry<SidePanelContent>();
