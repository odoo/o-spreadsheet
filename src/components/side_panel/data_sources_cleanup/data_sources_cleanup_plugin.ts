import { computed } from "@odoo/owl";
import { OwlPluginWithModel } from "../../../owl_plugins/owl_plugin_with_model";
import {
  UnusedDataSource,
  unusedDataSourceRegistry,
} from "../../../registries/data_source_registry";
import { DispatchResult } from "../../../types/commands";
import { UID } from "../../../types/misc";

interface DataSourceToDelete {
  type: string;
  id: UID;
}

interface UnusedDataSourceCategory {
  type: string;
  label: string;
  dataSources: UnusedDataSource[];
}

export class DataSourcesCleanupPlugin extends OwlPluginWithModel {
  deleteDataSources(dataSources: DataSourceToDelete[]) {
    return this.model().dispatchScope({
      execute: (model, dataSources) => {
        for (const { type, id } of dataSources) {
          unusedDataSourceRegistry.get(type).deleteDataSource(model.dispatch, id);
        }
        return DispatchResult.Success;
      },
      initialArgs: dataSources,
    });
  }

  unusedDataSourcesCategories = computed<UnusedDataSourceCategory[]>(() => {
    const unusedDataSourcesCategories: UnusedDataSourceCategory[] = [];
    for (const dataSourceType of unusedDataSourceRegistry.getAll()) {
      unusedDataSourcesCategories.push({
        type: dataSourceType.type,
        label: dataSourceType.unusedLabel,
        dataSources: dataSourceType.getUnusedInstances(this.model().getters),
      });
    }

    return unusedDataSourcesCategories;
  });
}
