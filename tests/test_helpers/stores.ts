import { Model, StoreConstructor, StoreParams } from "../../src";
import { DependencyContainer } from "../../src/store_engine/dependency_container";
import { globalStores } from "../../src/store_engine/store_registries";
import { ModelStore } from "../../src/stores/model_store";
import { makeSpreadsheetActionTestEnv, mockNotificationMethods } from "./helpers";

export interface StoreSpy {
  getStores: (Store: StoreConstructor) => any[];
}

export function makeStore<T extends StoreConstructor>(Store: T, ...args: StoreParams<T>) {
  return makeStoreWithModel(new Model(), Store, ...args);
}

export function makeGlobalStoreWithModel(model: Model) {
  const testEnv = makeSpreadsheetActionTestEnv(model, { useTrueRenderer: true });

  const container = testEnv.__spreadsheet_stores__;
  container.inject(ModelStore, model);
  mockNotificationMethods(testEnv.getPlugin, {
    raiseError: jest.fn(),
    notifyUser: jest.fn(),
    askConfirmation: jest.fn(),
  });
  for (const store of globalStores.getAll()) {
    container.get(store);
  }

  return {
    container,
    model: container.get(ModelStore),
    getPlugin: testEnv.getPlugin,
  };
}

export function makeStoreWithModel<T extends StoreConstructor>(
  model: Model,
  Store: T,
  ...args: StoreParams<T>
) {
  const { container, getPlugin } = makeGlobalStoreWithModel(model);
  // Use container.get instead of container.instantiate where we can, otherwise the store won't be in the dependency
  // container, and calls to container.get will create a new instance of the store.
  // If we have args, that means the store is a local store and shouldn't be in the dependency container
  let store: InstanceType<T>;
  if (args.length > 0) {
    store = container.instantiate(Store, ...args);
  } else {
    store = container.get(Store);
  }
  return {
    store,
    container,
    model: container.get(ModelStore),
    getPlugin,
  };
}

/**
 * Spy the method `DependencyContainer.instantiate` to keep track of all created store instances. Useful to get a local
 * store in a test, those are not directly accessible through the dependency container.
 *
 */
export function spyStoreCreation(): StoreSpy {
  const storeInstances = new Map<StoreConstructor, any[]>();
  jest
    .spyOn(DependencyContainer.prototype, "instantiate")
    .mockImplementation(function (
      this: DependencyContainer,
      Store: StoreConstructor,
      ...args: StoreParams<StoreConstructor>
    ) {
      const newStoreInstance = this["factory"].build(Store, ...args);
      if (!storeInstances.has(Store)) {
        storeInstances.set(Store, []);
      }
      storeInstances.get(Store)!.push(newStoreInstance);
      newStoreInstance.onDispose?.(() => {
        const instances = storeInstances.get(Store);
        if (instances) {
          const index = instances.indexOf(newStoreInstance);
          if (index !== -1) {
            instances.splice(index, 1);
          }
        }
      });
      return newStoreInstance;
    });

  return { getStores: (Store: StoreConstructor) => storeInstances.get(Store) || [] };
}
