// One React component over a native view as a `PortedElement` class, its body as `setup`
import type { NodePath } from '@babel/traverse';
import type { ReturnStatement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { printCode } from '../codegen.ts';
import { refuse } from '../ledger.ts';
import { componentShape } from '../vue-sfc/component.ts';
import type { IProps } from '../vue-sfc/component.ts';
import { typeHostRefs } from '../vue-sfc/host-refs.ts';
import { settleForwardedHandle } from '../vue-sfc/forwarded-ref.ts';
import { hasRefAttribute, refNameOf } from '../vue-sfc/template.ts';
import { typeHandlers, withViewChoices } from '../vue-tsx/component.ts';
import type { ITsxComponentInput, ITsxPort } from '../vue-tsx/component.ts';
import {
  contentNotes,
  contentOf,
  fragmentContent,
  projectionsIn,
  viewKindOf,
  viewNameOf,
} from './content.ts';
import type { IRoot } from './content.ts';
import { componentInputs, declaredInputs } from './prop-names.ts';
import { angularApisOf, portedClass } from './ported-class.ts';
import type { IAngularApi } from './reactivity.ts';
import { baseOf, moduleSetup } from './setup.ts';

export const ANGULAR_REF_NOTE =
  'a caller reaches the native view as `nativeElement` of the component';

function nativeRootOf(
  returned: NodePath<ReturnStatement>,
  input: ITsxComponentInput,
  props: IProps,
): IRoot {
  const element = returned.node.argument;
  const isLocalTag = (tag: ReturnType<typeof input.tagOf>) => {
    if (!('name' in tag) || tag.isView) return false;
    const path = returned.scope.getBinding(tag.name)?.path;
    return (
      path?.isVariableDeclarator() === true && !path.scope.path.isProgram()
    );
  };
  const source = {
    props,
    tagOf: input.tagOf,
    nativePropsOf: input.nativePropsOf,
    isLocalTag,
    tally: { count: 0 },
  };
  if (t.isJSXFragment(element)) {
    return { view: null, content: fragmentContent(element, source) };
  }
  if (!t.isJSXElement(element))
    return refuse('component renders no single element');
  const tag = input.tagOf(element.openingElement.name);
  const viewName =
    viewNameOf(tag) ?? refuse('Angular renders only a native view yet');
  const isRefLost = props.refName !== null && !hasRefAttribute(element);
  if (isRefLost) refuse('a forwarded ref the native view does not take');
  if (isLocalTag(tag)) {
    const fragment = t.jsxFragment(
      t.jsxOpeningFragment(),
      t.jsxClosingFragment(),
      [element],
    );
    return { view: null, content: fragmentContent(fragment, source) };
  }
  const { name } = element.openingElement;
  const propsAlias = t.isJSXIdentifier(name)
    ? input.nativePropsOf(name.name)
    : null;
  if (propsAlias !== null) typeHandlers(element, propsAlias);
  const content = contentOf(element, source);
  if (projectionsIn(content) > 1)
    refuse('children projected in more than one place');
  // The forwarded ref is the class's own, so only another name is a ref the view hands out
  const named = refNameOf(element);
  const ref = named === props.refName ? null : named;
  return {
    view: { element, viewName, ...viewKindOf(tag, content), ref },
    content,
  };
}

export function portAngularComponent(
  site: ITsxComponentInput,
  apis: Set<IAngularApi>,
): ITsxPort {
  const input = withViewChoices(site, true);
  const shape = componentShape(input.fn);
  // The handle takes the forwarded ref, so it is declared before the root is asked to carry it
  const target = { rules: input.rules, handOut: () => [], isKept: true };
  const handle = settleForwardedHandle(shape, input, target);
  const { propsType, inputs } = componentInputs(input, shape.props);
  if (!shape.isHeadless) typeHostRefs(shape.body, shape.returned, input);
  const root = shape.isHeadless
    ? null
    : nativeRootOf(shape.returned, input, shape.props);
  const { statement: setup, registry } = moduleSetup({
    input,
    shape,
    root,
    handle,
    propsType,
    inputs,
  });
  const members = declaredInputs(inputs, root !== null);
  const parts = {
    name: input.name,
    root,
    handle,
    propsType: printCode(propsType),
    inputs: members,
    registry,
  };
  for (const each of [baseOf(root), ...registry.runtime])
    input.rules.runtime.add(each);
  for (const api of angularApisOf(root, members.length > 0, registry))
    apis.add(api);
  const notes = shape.props.refName === null ? [] : [ANGULAR_REF_NOTE];
  if (root !== null) notes.push(...contentNotes(root));
  return { component: portedClass(parts), helpers: [setup], notes };
}
