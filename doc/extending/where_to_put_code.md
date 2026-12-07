# Where should this code live?

- [The decision tree](#the-decision-tree)
- [Why `ui_feature` vs `ui_stateful`: the collaborative-replay rule](#why-ui_feature-vs-ui_stateful-the-collaborative-replay-rule)
- [Why global Owl plugin vs local Owl plugin: where it is provided](#why-global-owl-plugin-vs-local-owl-plugin-where-it-is-provided)
- [Capability matrix](#capability-matrix)
- [Gotchas: where the codebase itself blurs the line](#gotchas-where-the-codebase-itself-blurs-the-line)
- [Quick reference](#quick-reference)

o-spreadsheet gives you six legitimate places to put a new feature's code:

1. **Core plugin** (`src/plugins/core/`)
2. **Evaluation plugin** (`src/plugins/evaluation/`)
3. **`ui_feature` plugin** (`src/plugins/ui_feature/`)
4. **`ui_stateful` plugin** (`src/plugins/ui_stateful/`)
5. **Global Owl plugin** (`src/owl_plugins/`, provided by `useSpreadsheetProviders`, obtained with `usePlugin` / `env.getPlugin`)
6. **Local Owl plugin** (co-located with a component, provided by the component with `provideAndUsePlugin`)

This page gives a walkable decision tree to pick one, then explains the two forks that are usually the confusing ones (`ui_feature` vs `ui_stateful`, global vs local Owl plugin) with the actual mechanical rule behind them — not just the soft convention. It ends with a list of known cases where the existing codebase doesn't cleanly follow its own rule, so you don't panic when you find one.

This page assumes you already know what a plugin and a command are — see [architecture.md](./architecture.md), [plugin.md](./plugin.md) and [business_feature.md](./business_feature.md) for that. Owl plugins are the UI-only plugins living outside the model: they hold state that does not belong in the Model, as signals.

## The decision tree

```mermaid
flowchart TD
    Start["New feature code to place"]
    Q1{"Does it define or mutate<br/>persisted spreadsheet data?<br/>(needs import/export,<br/>undo/redo, sync across collaborators)"}
    Q2{"Is its state 100% derivable<br/>from core data / other plugins'<br/>getters, with no state of its own<br/>beyond a cache?"}
    Q3{"Is it owned by exactly one<br/>component instance, or shared/<br/>app-wide UI (many unrelated<br/>components, canvas draw layer,<br/>command multicast)?"}
    Q4{"Must it keep working correctly<br/>when ANOTHER collaborator's<br/>command arrives?<br/>(must be replayed remotely<br/>to stay consistent)"}
    Q5{"If this component were<br/>mounted twice, should both<br/>mounts share the same<br/>state instance?"}

    Core["Core plugin<br/>src/plugins/core/"]
    Evaluation["Evaluation plugin<br/>src/plugins/evaluation/"]
    Stateful["ui_stateful plugin<br/>src/plugins/ui_stateful/"]
    Feature["ui_feature plugin<br/>src/plugins/ui_feature/"]
    GlobalPlugin["Global Owl plugin<br/>providePlugins(...)"]
    LocalPlugin["Local Owl plugin<br/>provideAndUsePlugin(...)"]

    Start --> Q1
    Q1 -- yes --> Core
    Q1 -- no --> Q2
    Q2 -- yes --> Evaluation
    Q2 -- no --> Q3
    Q3 -- "shared / app-wide UI" --> Q4
    Q3 -- "one component" --> Q5
    Q4 -- yes --> Stateful
    Q4 -- "no, only local user actions" --> Feature
    Q5 -- yes --> GlobalPlugin
    Q5 -- no --> LocalPlugin
```

Notes on the tree:

- **Q1** is the only question about _persistence_. If the answer is yes, it's a core plugin, full stop — everything downstream (import/export, `this.history.update`, collaborative sync) is a consequence of this one answer.
- **Q2** is the "derived, not owned" test. Cell evaluation, computed styles, dynamic table ranges — none of these are their own source of truth, they're recomputed from core data (and possibly other evaluation getters). Because every collaborator recomputes the same thing from the same replayed core commands, an evaluation plugin's state never needs to be transmitted itself. Two hard constraints come with the category and are enforced at runtime: an evaluation plugin only sees `EvaluationGetters` (core + evaluation getters, no UI getters), and it can only dispatch evaluation commands (`EVALUATE_CELLS`, `EVALUATE_CHARTS`). If your derived state needs a UI getter or needs to dispatch a core command, it isn't an evaluation plugin.
- **Q3** is the model-plugin-vs-Owl-plugin fork: state that is shared with other collaborators or must be replayed lives in the model, state that is only a matter of UI lives in an Owl plugin.
- **Q4** and **Q5** are each expanded below, because the answer isn't a matter of taste — it's enforced by actual code paths (`src/model.ts` for Q4, `providePlugins` / `provideAndUsePlugin` for Q5).

## Why `ui_feature` vs `ui_stateful`: the collaborative-replay rule

Both categories extend the same `UIPlugin` base class — so, unlike core vs evaluation vs UI (where `PluginRegistry` rejects a plugin that doesn't extend the registry's base class), there is no compile-time or runtime difference between them. The registries only document the _intent_ in a one-line comment each (`src/plugins/plugin_registries.ts`):

```ts
// Plugins which handle a specific feature, without handling any core commands
export const featurePluginRegistry = new PluginRegistry<UIPluginConstructor>(UIPlugin)...

// Plugins which have a state, but which should not be shared in collaborative
export const statefulUIPluginRegistry = new PluginRegistry<UIPluginConstructor>(UIPlugin)...
```

...but the comment alone doesn't tell you _how_ to decide. The real, code-enforced distinction lives in `src/model.ts`, in how a **remote** command (replayed from another collaborator) is dispatched:

```mermaid
flowchart LR
    subgraph Local["Locally dispatched command"]
        L1["core plugins"] --> L2["evaluation plugins"] --> L3["ui_stateful plugins"] --> L4["ui_feature plugins"]
    end
    subgraph Remote["Remote command replay (onRemoteRevisionReceived)"]
        R1["core plugins<br/>(coreHandlers, can allowDispatch)"] --> R2["evaluation plugins<br/>(coreHandlers, can allowDispatch)"] --> R3["ui_stateful plugins<br/>(statefulUIPlugins, handle only)"]
        R4["ui_feature plugins — never called"]
    end
```

- Core and evaluation plugins are in `coreHandlers`: they replay every remote command and can even `allowDispatch`/reject it.
- `ui_stateful` plugins are replayed too (via a separate `statefulUIPlugins` list, `handle()` only, no veto power) — this is what lets `GridSelectionPlugin` adjust the local selection when a remote user deletes the row it was pointing at, for example.
- `ui_feature` plugins are **never** replayed remotely. `model.ts` explicitly guards against it (`isReplayingCommand`), because a feature plugin's job is to expand one local, high-level command (e.g. `SORT_CELLS`) into a sequence of core commands — and only those resulting core commands are what actually gets sent to other collaborators. Replaying the feature plugin itself on a remote peer would be redundant (or wrong, since the _inputs_ to the expansion may no longer make sense after other changes).

So the practical test for Q4 is: **does this plugin need to react to something another user did, in order to stay correct?** If yes → `ui_stateful` (selection, clipboard, header pixel positions — things that must adjust when someone else edits the sheet out from under you). If the plugin only ever fires in response to the local user pressing a button or typing a formula, and its whole job is "turn this one action into several core commands" → `ui_feature`.

## Why global Owl plugin vs local Owl plugin: where it is provided

Global vs local is not a property of the plugin's class or its file location — it's decided purely by **where the plugin is provided**:

- `providePlugins([...])` (in `useSpreadsheetProviders`, `components/spreadsheet/spreadsheet_providers.ts`) starts one instance for the whole spreadsheet. Every component then gets that same instance with `usePlugin(MyPlugin)`, and menu items and actions with `env.getPlugin(MyPlugin)`.
- `provideAndUsePlugin(MyPlugin)` (`src/helpers/owl3_helpers.ts`) starts a brand-new instance owned by the calling component, available to its descendants, and destroyed with it.

A plugin's own dependencies (`usePlugin(OtherPlugin)` inside its setup) resolve through the closest provider, so a locally-provided plugin can still depend on a genuinely global one.

The practical test for Q5: **if this component were mounted twice (e.g. the same side panel opened from two places, or a component reused in a list), should the two mounts see and mutate the same state, or should each have its own independent copy?** Same state → global (`providePlugins`). Independent copies → local (`provideAndUsePlugin`).

## Capability matrix

|                                    | Core plugin    | Evaluation plugin        | `ui_feature` plugin | `ui_stateful` plugin | Global Owl plugin                                                                                       | Local Owl plugin                                      |
| ---------------------------------- | -------------- | ------------------------ | ------------------- | -------------------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Persisted (import/export)          | ✔              | ✘                        | ✘                   | ✘                    | ✘                                                                                                       | ✘                                                     |
| Undo/redo history (`this.history`) | ✔              | ✔ (cache only)           | ✔                   | ✔                    | ✘                                                                                                       | ✘                                                     |
| Replayed on remote commands        | ✔, can reject  | ✔, can reject            | ✘, never            | ✔, cannot reject     | n/a (Owl plugins don't participate in replay directly; they react to the _finalized_ local model state) | n/a                                                   |
| Can dispatch commands              | ✔ core only    | ✔ evaluation only        | ✔                   | ✔                    | indirectly, via `ModelPlugin`/`this.model().dispatch`                                                   | indirectly, via `ModelPlugin`/`this.model().dispatch` |
| Getters it can read                | `CoreGetters`  | `EvaluationGetters`      | `Getters`           | `Getters`            | `Getters` (via `ModelPlugin`)                                                                           | `Getters` (via `ModelPlugin`)                         |
| Can draw on canvas (`drawLayer`)   | ✘              | ✘                        | ✔                   | ✔                    | ✔ (via `RendererPlugin`)                                                                                | ✔ (via `RendererPlugin`)                              |
| Typical scope                      | whole document | whole document (derived) | whole app UI        | whole app UI         | whole app                                                                                               | one component (or subtree)                            |

## Gotchas: where the codebase itself blurs the line

The tree above is the _target_ rule. In practice, several existing plugins don't cleanly follow it — usually because a case turned out messier once written, or because the code predates today's convention. Don't take these as a license to ignore the tree, but don't be surprised by them either:

- **The base class is enforced, the `ui_feature`/`ui_stateful` split is not.** `PluginRegistry.add()` throws if the plugin doesn't extend the registry's base class, so core / evaluation / UI can't be mixed up by accident. Within UI, however, `featurePluginRegistry` and `statefulUIPluginRegistry` take the exact same `UIPlugin` — only the registry decides. Folders are convention only: if a folder and a registry ever disagree, believe the registry.
- **"UI" in a class name doesn't mean UI plugin.** `HeaderSizeUIPlugin` (`evaluation/header_sizes_ui.ts`) and `PivotUIPlugin` (`evaluation/pivot_ui.ts`) are evaluation plugins; the names predate the rename of `ui_core_views/` to `evaluation/`. Check the registry, not the name.
- **`FigureUIPlugin`** expands local commands (`DELETE_FIGURES`) into per-figure core commands, exactly like a `ui_feature` plugin — yet it's registered `ui_stateful`.
- Conversely, some `featurePluginRegistry` plugins hold real, persistent-for-the-session state despite the registry comment saying features don't need one: `GeoFeaturePlugin` (initial region of each geo chart), `HistoryPlugin` (the local undo/redo stack itself).
- **`HighlightPlugin`** (`src/owl_plugins/highlight_plugin.ts`) is the single highlight registry of a spreadsheet: the composer, selection inputs, find & replace, paint format and the `useHighlights` hook all register their providers into the same instance (`usePlugin` in plugins and components, `env.getPlugin` in menu items). The plugin lives as long as the spreadsheet, longer than most of its providers, so a provider must unregister itself when its owner goes away (`onDispose` in a plugin, `onWillUnmount` in `useHighlights`, `onStopHover` in a menu item). Otherwise its highlights stay on the grid.
- **`RendererPlugin`** is provided by `useSpreadsheetProviders` (replaceable through `spreadsheetProvidersRegistry`), and every Owl plugin drawing on the grid registers its `drawLayer` into it. Secondary/standalone canvases (`components/dashboard/dashboard.ts`, `components/standalone_grid_canvas/standalone_grid_canvas.ts`) provide their own `RendererPlugin` to render an independent subset of layers.
- **`SidePanelPlugin`** and the composer plugins live under `src/components/**` or `src/owl_plugins/`, which by convention says nothing about their scope: check where they are provided (`providePlugins` vs `provideAndUsePlugin`).
- **Feature-subtree-scoped plugins** — `ConditionalFormattingEditorPlugin` — are provided once with `provideAndUsePlugin` at the root of a panel; child components read them with `usePlugin`. Take care not to provide the same class a second time in a descendant: it would silently create a second, disconnected instance.
- **The boundary keeps moving.** `git log` on `plugin_registries.ts` shows plugins migrating from `ui_stateful`/`ui_feature` into `evaluation/` once it turns out their state is purely derived (`FilterEvaluation`, `SubtotalEvaluation`, `CellComputedStyle`, `TableComputedStyle`, `HeaderVisibilityEvaluation`, `PivotPresence`, `DynamicTranslate`, the geo loader), and UI state moving out of the model into Owl plugins under `src/owl_plugins/` (`ZoomPlugin`, `RendererPlugin`, `HighlightPlugin`, `AutomaticSumPlugin`, `CheckboxTogglePlugin`, `NotificationPlugin`, `ViewportsPlugin`…). If you're touching one of these areas, check whether it has already moved before assuming the plugin is still where you remember.

## Quick reference

| I want to...                                                                | Put it in...         | Example                                      |
| --------------------------------------------------------------------------- | -------------------- | -------------------------------------------- |
| Add a new spreadsheet-data concept (e.g. a new persisted object type)       | Core plugin          | `SheetPlugin`, `MergePlugin`                 |
| Compute something purely from core data (evaluation, computed style caches) | Evaluation plugin    | `CellEvaluationPlugin`, `HeaderSizeUIPlugin` |
| Translate one high-level user action into several core commands             | `ui_feature` plugin  | `SortPlugin`, `InsertPivotPlugin`            |
| Keep per-user transient state consistent even under remote edits            | `ui_stateful` plugin | `GridSelectionPlugin`, `ClipboardPlugin`     |
| Share UI state/logic across many unrelated components, app-wide             | Global Owl plugin    | `SidePanelPlugin`, `ViewportsPlugin`         |
| Back a single component's own state/business logic (one instance per mount) | Local Owl plugin     | `FindAndReplacePlugin`                       |
