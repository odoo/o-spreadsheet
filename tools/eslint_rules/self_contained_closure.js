// @ts-check

/**
 * Functions given to `dispatchScope` are stored in the revision and run again
 * later (repeat), so they must only depend on their arguments: no `this`, and no
 * variables from an enclosing function. Module-level bindings (imports, top-level
 * constants and functions) and globals are allowed.
 *
 * Checked properties of the `dispatchScope({ execute, initialArgs, updateArgs })` argument:
 * `closure` and `repeatArgs`. The argument must be an object literal, so that they
 * can be found statically.
 */

const CHECKED_PROPERTIES = ["execute", "updateArgs"];

/** @param {any} property */
function getPropertyName(property) {
  if (property.computed) {
    return undefined;
  }
  if (property.key.type === "Identifier") {
    return property.key.name;
  }
  if (property.key.type === "Literal" && typeof property.key.value === "string") {
    return property.key.value;
  }
  return undefined;
}

/** @param {any} node */
function isFunction(node) {
  return node.type === "ArrowFunctionExpression" || node.type === "FunctionExpression";
}

/** @param {any} callee */
function isdispatchScopeCallee(callee) {
  if (callee.type === "Identifier") {
    return callee.name === "dispatchScope";
  }
  return (
    callee.type === "MemberExpression" &&
    !callee.computed &&
    callee.property.type === "Identifier" &&
    callee.property.name === "dispatchScope"
  );
}

/** @param {any} scope */
function isModuleOrGlobal(scope) {
  return scope.type === "module" || scope.type === "global";
}

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description: "Ensure functions passed to dispatchScope do not capture their enclosing scope",
    },
    schema: [],
    messages: {
      capturedVariable:
        "'{{name}}' is captured from the enclosing scope. Functions passed to dispatchScope must be self-contained: pass it through `args` instead.",
      capturedThis:
        "`this` is captured from the enclosing scope. Functions passed to dispatchScope must be self-contained: use the `model` argument and pass data through `args`.",
      notSelfContained:
        "Functions passed to dispatchScope must be inline functions or module-level bindings.",
      notObjectLiteral:
        "dispatchScope must be given an object literal (without spread) so that its `closure` and `repeatArgs` can be checked.",
    },
  },

  create(context) {
    const sourceCode = context.sourceCode;
    /** @type {Set<any>} */
    const closures = new Set();

    /** @param {any} fn */
    function checkFreeVariables(fn) {
      const reported = new Set();
      for (const ref of sourceCode.getScope(fn).through) {
        // types are erased at runtime, they cannot capture anything
        if (ref.isTypeReference && !ref.isValueReference) {
          continue;
        }
        const variable = ref.resolved;
        if (!variable || isModuleOrGlobal(variable.scope) || reported.has(variable)) {
          continue;
        }
        reported.add(variable);
        context.report({
          node: ref.identifier,
          messageId: "capturedVariable",
          data: { name: ref.identifier.name },
        });
      }
    }

    /** @param {any} value */
    function checkFunction(value) {
      if (isFunction(value)) {
        closures.add(value);
        checkFreeVariables(value);
      } else if (value.type === "Identifier") {
        const ref = sourceCode
          .getScope(value)
          .references.find((/** @type {any} */ r) => r.identifier === value);
        const variable = ref?.resolved;
        if (variable && !isModuleOrGlobal(variable.scope)) {
          context.report({ node: value, messageId: "notSelfContained" });
        }
      } else {
        context.report({ node: value, messageId: "notSelfContained" });
      }
    }

    return {
      CallExpression(node) {
        if (!isdispatchScopeCallee(node.callee)) {
          return;
        }
        const [descriptor] = node.arguments;
        if (!descriptor) {
          return;
        }
        if (
          descriptor.type !== "ObjectExpression" ||
          descriptor.properties.some((/** @type {any} */ p) => p.type !== "Property")
        ) {
          context.report({ node: descriptor, messageId: "notObjectLiteral" });
          return;
        }
        for (const property of descriptor.properties) {
          const name = getPropertyName(property);
          if (name === undefined) {
            context.report({ node: property, messageId: "notObjectLiteral" });
          } else if (CHECKED_PROPERTIES.includes(name) && property.type === "Property") {
            checkFunction(property.value);
          }
        }
      },

      "ThisExpression, Super"(node) {
        // walk up until the closest function that binds its own `this`
        for (const ancestor of sourceCode.getAncestors(node).reverse()) {
          if (closures.has(ancestor)) {
            context.report({ node, messageId: "capturedThis" });
            return;
          }
          if (
            ancestor.type === "FunctionExpression" ||
            ancestor.type === "FunctionDeclaration" ||
            ancestor.type === "ClassBody"
          ) {
            return;
          }
        }
      },
    };
  },
};
