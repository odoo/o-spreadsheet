import { GenericCriterion } from "../../../types/generic_criterion";
import { ComposerFocusPlugin } from "../../composer/composer_focus_owl_plugin";
import { OSComponent } from "../../os_component";

import { usePlugin, useProps } from "@odoo/owl";
import { types } from "../../props_validation";

interface CriterionFormProps<T extends GenericCriterion> {
  criterion: T;
  onCriterionChanged: (criterion: T) => void;
  disableFormulas?: boolean;
  autofocus?: boolean;
}

export abstract class CriterionForm<
  T extends GenericCriterion = GenericCriterion
> extends OSComponent {
  protected props: CriterionFormProps<T> = useProps({
    criterion: types.object(),
    onCriterionChanged: types.function<(criterion: T) => void>(),
    disableFormulas: types.boolean().optional(),
    autofocus: types.boolean().optional(),
  }) as unknown as CriterionFormProps<T>;

  setup() {
    const composerFocusPlugin = usePlugin(ComposerFocusPlugin);
    if (composerFocusPlugin.activeComposer().editionMode() !== "inactive") {
      composerFocusPlugin.activeComposer().stopEdition();
    }
  }

  updateCriterion(criterion: Partial<T>) {
    const filteredCriterion = {
      ...this.props.criterion,
      ...criterion,
    };
    this.props.onCriterionChanged(filteredCriterion);
  }
}
