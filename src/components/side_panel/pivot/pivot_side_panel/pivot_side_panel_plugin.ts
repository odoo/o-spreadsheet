import { PIVOT_MAX_NUMBER_OF_CELLS } from "../../../../constants";
import { deepCopy, deepEquals } from "../../../../helpers/misc";
import { isDateOrDatetimeField } from "../../../../helpers/pivot/pivot_helpers";
import { pivotRegistry } from "../../../../helpers/pivot/pivot_registry";
import { ViewportsPlugin } from "../../../../owl_plugins/viewports_owl_plugin";
import { _t } from "../../../../translation";
import { Command } from "../../../../types/commands";
import { UID } from "../../../../types/misc";
import {
  PivotCoreDefinition,
  PivotCoreDimension,
  PivotCoreMeasure,
  PivotDimension,
  PivotDomain,
  PivotField,
  PivotFields,
  PivotMeasure,
} from "../../../../types/pivot";

import { computed, signal, types, useConfig, usePlugin } from "@odoo/owl";
import { getFirstPivotFunction } from "../../../../helpers/pivot/pivot_composer_helpers";
import { NotificationPlugin } from "../../../../owl_plugins/notification_owl_plugin";
import { OwlPluginWithModel } from "../../../../owl_plugins/owl_plugin_with_model";
import { getPivotTooBigErrorMessage } from "../../../translations_terms";

export class PivotSidePanelPlugin extends OwlPluginWithModel {
  private pivotId = useConfig("pivotId", types.string());
  private updateMode = useConfig("updateMode", types.string().optional("canDefer"));

  private _updatesAreDeferred = signal<boolean>(
    this.model().getters.getPivotCoreDefinition(this.pivotId).deferUpdates ?? false
  );
  private draft = signal<PivotCoreDefinition | null>(null);
  private notification = usePlugin(NotificationPlugin);
  private viewPlugin = usePlugin(ViewportsPlugin);
  private alreadyNotified = signal(false);
  private alreadyNotifiedForPivotSize = signal(false);

  handle(cmd: Command) {
    switch (cmd.type) {
      case "UPDATE_PIVOT":
        if (cmd.pivotId === this.pivotId) {
          this.model().getters.getPivot(this.pivotId).init();
        }
    }
  }

  updatesAreDeferred = computed(() => {
    return this.updateMode === "neverDefer" ? false : this._updatesAreDeferred();
  });

  get fields() {
    return this.pivot.getFields();
  }

  get pivot() {
    return this.model().getters.getPivot(this.pivotId);
  }

  definition = computed(() => {
    const Definition = pivotRegistry.get(this.pivot.type).definition;
    const draft = this.draft();
    return draft ? new Definition(draft, this.fields, this.model().getters) : this.pivot.definition;
  });

  isDirty = computed(() => {
    return !!this.draft();
  });

  measureFields = computed(() => {
    const measureFields: PivotField[] = [
      {
        name: "__count",
        string: _t("Count"),
        type: "integer",
        aggregator: "sum",
      },
    ];
    const fields = this.fields;
    for (const fieldName in fields) {
      const field = fields[fieldName];
      if (!field) {
        continue;
      }
      if (pivotRegistry.get(this.pivot.type).isMeasureCandidate(field)) {
        measureFields.push(field);
      }
    }
    return measureFields.sort((a, b) => a.string.localeCompare(b.string));
  });

  unusedGroupableFields = computed(() => {
    const groupableFields: PivotField[] = [];
    const fields = this.fields;
    for (const fieldName in fields) {
      const field = fields[fieldName];
      if (!field) {
        continue;
      }
      if (pivotRegistry.get(this.pivot.type).isGroupable(field)) {
        groupableFields.push(field);
      }
    }
    const { columns, rows, measures } = this.definition();
    const currentlyUsed = (measures as (PivotMeasure | PivotDimension)[])
      .concat(rows)
      .concat(columns)
      .map((field) => field.fieldName);
    const unusedGranularities = this.unusedGranularities();
    return groupableFields
      .filter((field) => {
        if (isDateOrDatetimeField(field)) {
          return !currentlyUsed.includes(field.name) || unusedGranularities[field.name].size > 0;
        }
        return !currentlyUsed.includes(field.name);
      })
      .sort((a, b) => a.string.localeCompare(b.string));
  });

  unusedFilterFields = computed(() => {
    const filterFields = Object.values(this.fields).filter((field) => field !== undefined);
    const { filters } = this.definition();
    const currentlyUsed = (filters ?? []).map((field) => field.fieldName);
    return filterFields
      .filter((field) => !currentlyUsed.includes(field.name))
      .sort((a, b) => a.string.localeCompare(b.string));
  });

  datetimeGranularities = computed(() => {
    //ici
    return pivotRegistry.get(this.pivot.type).datetimeGranularities;
  });

  dateGranularities = computed(() => {
    //iici
    return pivotRegistry.get(this.pivot.type).dateGranularities;
  });

  unusedGranularities = computed(() => {
    return this.getUnusedGranularities(
      this.fields,
      this.draft() ?? this.model().getters.getPivotCoreDefinition(this.pivotId)
    );
  });

  reset(pivotId: UID) {
    this.pivotId = pivotId;
    this._updatesAreDeferred.set(true);
    this.draft.set(null);
  }

  deferUpdates(shouldDefer: boolean) {
    const draft = this.draft();
    if (shouldDefer === false && draft) {
      draft.deferUpdates = false;
      this.applyUpdate();
    } else {
      this.update({ deferUpdates: shouldDefer });
    }
    this._updatesAreDeferred.set(shouldDefer);
  }

  applyUpdate() {
    const draft = this.draft();
    if (draft) {
      this.model().dispatch("UPDATE_PIVOT", {
        pivotId: this.pivotId,
        pivot: draft,
      });
      this.draft.set(null);
      if (!this.alreadyNotified() && this.isUpdatedPivotVisibleInViewportOnlyAsStaticPivot()) {
        const formulaId = this.model().getters.getPivotFormulaId(this.pivotId);
        const pivotExample = `=PIVOT(${formulaId})`;
        this.alreadyNotified.set(true);
        this.notification.notifyUser({
          type: "info",
          text: _t(
            "Pivot updates only work with dynamic pivot tables. Use the formula '%s' or re-insert the static pivot from the Data menu.",
            pivotExample
          ),
          sticky: true,
        });
      }

      const pivot = this.model().getters.getPivot(this.pivotId);
      const pivotStyle = this.model().getters.getPivotStyle(this.pivotId);
      const numberOfCells = pivot.isValid()
        ? pivot.getCollapsedTableStructure().getNumberOfCells(pivotStyle)
        : 0;
      if (!this.alreadyNotifiedForPivotSize() && numberOfCells > PIVOT_MAX_NUMBER_OF_CELLS) {
        this.alreadyNotifiedForPivotSize.set(true);
        this.notification.notifyUser({
          type: "warning",
          text: getPivotTooBigErrorMessage(numberOfCells, this.model().getters.getLocale()),
          sticky: true,
        });
      }
    }
  }

  discardPendingUpdate() {
    this.draft.set(null);
  }

  update(definitionUpdate: Partial<PivotCoreDefinition>) {
    const coreDefinition = this.model().getters.getPivotCoreDefinition(this.pivotId);
    const definition: PivotCoreDefinition = {
      ...coreDefinition,
      ...this.draft(),
      ...definitionUpdate,
    };
    // clean to make sure we only keep the core properties
    const cleanedDefinition: PivotCoreDefinition = {
      ...definition,
      columns: definition.columns.map((col) => ({
        fieldName: col.fieldName,
        order: col.order,
        granularity: col.granularity,
      })),
      rows: definition.rows.map((row) => ({
        fieldName: row.fieldName,
        order: row.order,
        granularity: row.granularity,
      })),
      measures: definition.measures.map((measure: PivotCoreMeasure) => ({
        id: measure.id,
        fieldName: measure.fieldName,
        aggregator: measure.aggregator,
        userDefinedName: measure.userDefinedName,
        computedBy: measure.computedBy,
        isHidden: measure.isHidden,
        format: measure.format,
        display: measure.display,
      })),
      filters: (definition.filters ?? []).map((filter) =>
        filter.filterType === "values"
          ? {
              fieldName: filter.fieldName,
              filterType: filter.filterType,
              hiddenValues: filter.hiddenValues,
            }
          : {
              fieldName: filter.fieldName,
              filterType: filter.filterType,
              type: filter.type,
              values: filter.values,
              dateValue: filter.dateValue,
            }
      ),
      sortedColumn: this.shouldKeepSortedColumn(definition) ? definition.sortedColumn : undefined,
    };
    if (cleanedDefinition.collapsedDomains) {
      const { COL, ROW } = cleanedDefinition.collapsedDomains;
      cleanedDefinition.collapsedDomains = {
        COL: COL.filter((domain) => this.areDomainFieldsValid(domain, cleanedDefinition.columns)),
        ROW: ROW.filter((domain) => this.areDomainFieldsValid(domain, cleanedDefinition.rows)),
      };
    }

    if (!this.draft() && deepEquals(coreDefinition, cleanedDefinition)) {
      return;
    }
    const cleanedWithGranularity = this.addDefaultDateTimeGranularity(
      this.fields,
      cleanedDefinition
    );
    this.draft.set(cleanedWithGranularity);
    if (!this.updatesAreDeferred()) {
      this.applyUpdate();
    }
  }

  /**
   * @returns true if the updated pivot is visible in the viewport only as a
   * static pivot and not as a dynamic pivot
   */
  private isUpdatedPivotVisibleInViewportOnlyAsStaticPivot() {
    let staticPivotCount = 0;
    const updatedPivotFormulaId = this.model().getters.getPivotFormulaId(this.pivotId);
    for (const position of this.viewPlugin.visibleCellPositions) {
      const cell = this.model().getters.getCell(position);
      if (cell?.isFormula) {
        const pivotFunction = getFirstPivotFunction(cell.compiledFormula, this.model().getters);
        const pivotFormulaId = pivotFunction?.args[0]?.value;
        if (pivotFunction && updatedPivotFormulaId === pivotFormulaId.toString()) {
          if (pivotFunction.functionName === "PIVOT") {
            // if we have at least one dynamic pivot visible inserted the viewport
            // we return false
            return false;
          } else {
            staticPivotCount++;
          }
        }
      }
    }
    // we return true if there are only static pivots visible inserted the viewport,
    // otherwise false
    return staticPivotCount > 0;
  }

  private addDefaultDateTimeGranularity(fields: PivotFields, definition: PivotCoreDefinition) {
    const { columns, rows } = definition;
    const columnsWithGranularity = deepCopy(columns);
    const rowsWithGranularity = deepCopy(rows);
    const unusedGranularities = this.getUnusedGranularities(fields, definition);
    for (const dimension of columnsWithGranularity.concat(rowsWithGranularity)) {
      const fieldType = fields[dimension.fieldName]?.type;
      if ((fieldType === "date" || fieldType === "datetime") && !dimension.granularity) {
        const granularity = unusedGranularities[dimension.fieldName]?.values().next().value;
        unusedGranularities[dimension.fieldName]?.delete(granularity);
        dimension.granularity = granularity;
      }
    }
    return {
      ...definition,
      columns: columnsWithGranularity,
      rows: rowsWithGranularity,
    };
  }

  private getUnusedGranularities(
    fields: PivotFields,
    definition: PivotCoreDefinition
  ): Record<string, Set<string>> {
    const { columns, rows, measures } = definition;
    const dateFields = columns
      .concat(rows)
      .concat(measures)
      .filter((dimension) => {
        const fieldType = fields[dimension.fieldName]?.type;
        return fieldType === "date" || fieldType === "datetime";
      });
    const granularitiesPerFields = {};
    for (const field of dateFields) {
      granularitiesPerFields[field.fieldName] = new Set(
        fields[field.fieldName]?.type === "date"
          ? this.dateGranularities()
          : this.datetimeGranularities()
      );
    }
    for (const field of dateFields) {
      granularitiesPerFields[field.fieldName].delete(field.granularity);
    }
    return granularitiesPerFields;
  }

  /**
   * Check if we want to keep the sorted column when updating the pivot definition. We should remove it if either
   * the measure is not in the new definition or the columns have changed.
   */
  private shouldKeepSortedColumn(newDefinition: PivotCoreDefinition) {
    const { sortedColumn } = newDefinition;
    if (!sortedColumn) {
      return true;
    }
    const oldDefinition = this.model().getters.getPivotCoreDefinition(this.pivotId);
    return (
      newDefinition.measures.find((measure) => measure.id === sortedColumn.measure) &&
      deepEquals(oldDefinition.columns, newDefinition.columns)
    );
  }

  private areDomainFieldsValid(domain: PivotDomain, dims: PivotCoreDimension[]) {
    const fieldsNameWithGranularity = dims.map(
      ({ fieldName, granularity }) => fieldName + (granularity ? `:${granularity}` : "")
    );
    for (let i = 0; i < domain.length; i++) {
      if (domain[i].field !== fieldsNameWithGranularity[i]) {
        return false;
      }
    }
    return true;
  }
}
