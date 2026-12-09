const { xml, signal, t, useProps } = owl;
const { Component } = o_spreadsheet.compatibility;
const { PivotHTMLRenderer } = o_spreadsheet.components;
const { topbarMenuRegistry } = o_spreadsheet.registries;

export class PivotCellDialog extends Component {
  props = useProps({ model: t.object() });

  /** @type {{ pivotId: string, position: object } | undefined} */
  dialog = signal(undefined);

  setup() {
    topbarMenuRegistry.addChild("insert_pivot_cell", ["data"], {
      name: "Re-insert pivot cell",
      sequence: 72,
      icon: "o-spreadsheet-Icon.INSERT_PIVOT",
      isVisible: (env) =>
        env
          .model()
          .getters.getPivotIds()
          .some((id) => env.model().getters.getPivot(id).isValid()),
      children: [
        (env) =>
          env
            .model()
            .getters.getPivotIds()
            .map((pivotId, index) => ({
              id: `insert_pivot_cell_${pivotId}`,
              name: env.model().getters.getPivotDisplayName(pivotId),
              sequence: index,
              execute: (env) => this.open(env.model(), pivotId),
              isVisible: (env) => env.model().getters.getPivot(pivotId).isValid(),
            })),
      ],
    });
  }

  open(model, pivotId) {
    const position = model.getters.getActivePosition();
    model.dispatch("PIVOT_START_PRESENCE_TRACKING", { pivotId, sheetId: position.sheetId });
    model.dispatch("EVALUATE_CELLS");
    this.dialog.set({ pivotId, position });
  }

  close() {
    this.props.model.dispatch("PIVOT_STOP_PRESENCE_TRACKING");
    this.dialog.set(undefined);
  }

  insertCell(content) {
    const { sheetId, col, row } = this.dialog().position;
    this.close();
    this.props.model.dispatch("UPDATE_CELL", { sheetId, col, row, content });
  }
}

PivotCellDialog.template = xml/* xml */ `
  <div
    t-if="this.dialog()"
    class="modal d-block"
    style="background-color: rgba(0, 0, 0, 0.5)"
    t-on-click.self="() => this.close()">
    <div class="modal-dialog modal-xl modal-dialog-centered modal-dialog-scrollable">
      <div class="modal-content">
        <div class="modal-header">
          <h5 class="modal-title">Insert a pivot cell</h5>
          <button type="button" class="btn-close" t-on-click="() => this.close()"/>
        </div>
        <div class="modal-body overflow-auto">
          <PivotHTMLRenderer
            model="this.props.model"
            pivotId="this.dialog().pivotId"
            onCellClicked="(content) => this.insertCell(content)"/>
        </div>
      </div>
    </div>
  </div>
`;
PivotCellDialog.components = { PivotHTMLRenderer };
