import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  Expression,
  Function as IFunction,
  JSXElement,
  TSType,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import {
  attrsType,
  neverRestArgs,
  restAttributes,
  shorthandProperty,
} from '../codegen.ts';
import { PROPS } from '../react-shapes.ts';
import { noInheritAttrs } from '../vue-sfc/component.ts';
import type { IProps } from '../vue-sfc/indexed-props.ts';
import { lowerViewChoices } from '../vue-sfc/chosen-views.ts';
import type { ITag } from '../vue-sfc/template.ts';
import type { IHookRules } from '../vue-sfc/hooks.ts';
import type { IHandle, IHandleTarget } from '../vue-sfc/imperative-handle.ts';
import { VUE_API, VUE_RUNTIME } from '../vue-sfc/hooks.ts';
import { restPropsType, withoutRefType } from '../vue-sfc/slot-reads.ts';

export const SLOTS = 'slots';
export const EXPOSE = 'expose';

export const exposeHandle: IHandleTarget['handOut'] = ({ name }) => [
  t.expressionStatement(
    t.callExpression(t.identifier(EXPOSE), [t.identifier(name)]),
  ),
];

type ISetupExtras = { handle: IHandle | null; attrsName: string | null };

function forwardedTargetProps(target: string): TSType {
  const props = t.tsPropertySignature(
    t.identifier('$props'),
    t.tsTypeAnnotation(t.tsInferType(t.tsTypeParameter(null, null, 'Props'))),
  );
  const constructor = t.tsConstructorType(
    null,
    [neverRestArgs()],
    t.tsTypeAnnotation(t.tsTypeLiteral([props])),
  );
  return t.tsConditionalType(
    t.tsTypeQuery(t.identifier(target)),
    constructor,
    t.tsTypeReference(t.identifier('Props')),
    attrsType(),
  );
}

function castSpreadsToTargets(
  fn: NodePath<IFunction>,
  attrsName: string,
): void {
  fn.traverse({
    JSXSpreadAttribute(path) {
      if (!t.isIdentifier(path.node.argument, { name: attrsName })) return;
      const opening = path.parentPath;
      if (
        !opening?.isJSXOpeningElement() ||
        !t.isJSXIdentifier(opening.node.name)
      )
        return;
      const name = opening.node.name.name;
      if (!fn.scope.getBinding(name)) return;
      path.node.argument = t.tsAsExpression(
        t.cloneNode(path.node.argument, true),
        forwardedTargetProps(name),
      );
    },
  });
}

// Kept apart so `setupFunction` stays readable: handles only the `attrs` rest binding
function bindRestAttrs(
  fn: NodePath<IFunction>,
  first: IFunction['params'][number] | undefined,
  body: BlockStatement,
  attrsName: string,
) {
  const attrs = fn.scope.generateUidIdentifier('attrs');
  const rest = restAttributes(attrsName, t.cloneNode(attrs));
  const program = fn.scope.getProgramParent();
  const programBody = program?.path.isProgram()
    ? program.path.node.body
    : undefined;
  const type = t.isObjectPattern(first)
    ? restPropsType(first, programBody)
    : null;
  const declaration = rest.declarations[0];
  if (type && declaration && t.isIdentifier(declaration.id)) {
    declaration.id.typeAnnotation = null;
    declaration.init = t.tsAsExpression(t.cloneNode(attrs), type);
  }
  body.body.unshift(rest);
  castSpreadsToTargets(fn, attrsName);
  return t.objectProperty(t.identifier('attrs'), attrs);
}

export function setupFunction(
  fn: NodePath<IFunction>,
  body: BlockStatement,
  extras: ISetupExtras,
) {
  const [first] = fn.node.params;
  const props = t.identifier(PROPS);
  props.typeAnnotation =
    t.isObjectPattern(first) && t.isTSTypeAnnotation(first.typeAnnotation)
      ? t.tsTypeAnnotation(
          withoutRefType(
            t.cloneNode(first.typeAnnotation.typeAnnotation, true),
          ),
        )
      : null;
  const { handle, attrsName } = extras;
  const context = [SLOTS, ...(handle === null ? [] : [EXPOSE])].map(
    shorthandProperty,
  );
  if (attrsName !== null)
    context.push(bindRestAttrs(fn, first, body, attrsName));
  const bindings = t.objectPattern(context);
  if (fn.node.typeParameters) {
    bindings.typeAnnotation = t.tsTypeAnnotation(
      t.tsImportType(
        t.stringLiteral(VUE_RUNTIME),
        t.identifier('SetupContext'),
      ),
    );
  }
  const setup = t.arrowFunctionExpression([props, bindings], body);
  setup.typeParameters = fn.node.typeParameters;
  return setup;
}

type IDefined = { props: IProps; attrsName: string | null };

// Kept apart so the printer below reads as its steps: this only spells the `defineComponent` call
export function definedComponent(
  setup: Expression,
  input: { name: string; rules: IHookRules },
  { props, attrsName }: IDefined,
) {
  const names = t.arrayExpression(
    props.names.map(each => t.stringLiteral(each)),
  );
  const options = t.objectExpression([
    t.objectProperty(t.identifier('name'), t.stringLiteral(input.name)),
    t.objectProperty(t.identifier(PROPS), names),
  ]);
  if (attrsName !== null) options.properties.push(noInheritAttrs());
  input.rules.vueApis.add(VUE_API.defineComponent);
  return t.callExpression(t.identifier(VUE_API.defineComponent), [
    setup,
    options,
  ]);
}

export function withViewChoices<
  T extends {
    fn: NodePath<IFunction>;
    rules: IHookRules;
    tagOf: (name: JSXElement['openingElement']['name']) => ITag;
  },
>(site: T, isNamed = false): T {
  const { fn, rules, tagOf } = site;
  return {
    ...site,
    tagOf: lowerViewChoices({ fn, react: rules.react, tagOf }, isNamed),
  };
}
