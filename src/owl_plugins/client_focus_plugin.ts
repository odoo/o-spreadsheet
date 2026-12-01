import { computed, onWillDestroy, signal } from "@odoo/owl";
import { usePluginButTheCorrectVersion } from "../helpers/owl3_helpers";
import { ClientId } from "../types/collaborative/session";
import { OwlPluginWithModel } from "./owl_plugin_with_model";
import { ViewportsPlugin } from "./viewports_owl_plugin";

export class ClientFocusPlugin extends OwlPluginWithModel {
  mutators = [
    "focusClient",
    "unfocusClient",
    "showClientTag",
    "hideClientTag",
    "jumpToClient",
  ] as const;

  private _showClientTag = signal(false);
  private focusedIds = signal<ReadonlySet<ClientId>>(new Set());
  private clientFocusTimeout: Record<ClientId, ReturnType<typeof setTimeout>> = {};
  private viewPlugin = usePluginButTheCorrectVersion(ViewportsPlugin);

  setup() {
    super.setup();
    onWillDestroy(() => {
      for (const clientId in this.clientFocusTimeout) {
        clearTimeout(this.clientFocusTimeout[clientId]);
      }
    });
  }

  focusedClients = computed(() => {
    const focused = new Set<ClientId>();
    this.model()
      .getters.getConnectedClients()
      .forEach((client) => {
        if (this._showClientTag() || this.focusedIds().has(client.id)) {
          focused.add(client.id);
        }
      });
    return focused;
  });

  jumpToClient(clientId: ClientId) {
    const client = this.model().getters.getClient(clientId);
    this.focusClient(clientId);
    if (client.position) {
      this.model().dispatch("ACTIVATE_SHEET", {
        sheetIdTo: client.position.sheetId,
        sheetIdFrom: this.model().getters.getActiveSheetId(),
      });
      this.viewPlugin.scrollToCell(
        client.position.sheetId,
        client.position.col,
        client.position.row
      );
    }
  }

  showClientTag() {
    this._showClientTag.set(true);
  }

  hideClientTag() {
    this._showClientTag.set(false);
  }

  focusClient(clientId: ClientId) {
    clearTimeout(this.clientFocusTimeout[clientId]);
    this.clientFocusTimeout[clientId] = setTimeout(() => this.unfocusClient(clientId), 3000);
    this.focusedIds.set(new Set(this.focusedIds()).add(clientId));
  }

  unfocusClient(clientId: ClientId) {
    clearTimeout(this.clientFocusTimeout[clientId]);
    delete this.clientFocusTimeout[clientId];
    const ids = new Set(this.focusedIds());
    ids.delete(clientId);
    this.focusedIds.set(ids);
  }
}
