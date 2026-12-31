// Exposes callback-ref attached methods and live host node on Svelte `bind:this`
import type {
  Function as IFunction,
  JSXElement,
  ObjectExpression,
  Statement,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { isFunctionValue, unwrapCasts } from '../react-shapes.ts';
import { takeAttributes } from '../vue-sfc/host-refs.ts';
import {
  attributeValue,
  isRefAttribute,
  type ITemplateHost,
} from '../vue-sfc/template.ts';

const CURRENT_PROP = 'current';
const HOST_NODE = "import('@symbiote-native/svelte').IHostInstance";

function setterTargetName(init: ObjectExpression): string | null {
  const setter = init.properties.find(
    prop =>
      t.isObjectMethod(prop, { kind: 'set' }) &&
      t.isIdentifier(prop.key, { name: CURRENT_PROP }),
  );
  if (!setter || !t.isObjectMethod(setter)) return null;
  const last = setter.body.body.at(-1);
  const branch = t.isIfStatement(last) ? last.consequent : last;
  if (!t.isExpressionStatement(branch)) return null;
  const { expression } = branch;
  if (!t.isCallExpression(expression) || !t.isIdentifier(expression.callee))
    return null;
  return expression.callee.name;
}

export function callbackCalledByBox(
  statements: Statement[],
  boxName: string,
): string | null {
  for (const statement of statements) {
    if (!t.isVariableDeclaration(statement)) continue;
    const box = statement.declarations.find(decl =>
      t.isIdentifier(decl.id, { name: boxName }),
    );
    if (box && t.isObjectExpression(box.init))
      return setterTargetName(box.init);
  }
  return null;
}

function callbackFunctionNamed(
  statements: Statement[],
  name: string,
): IFunction | null {
  for (const statement of statements) {
    if (t.isFunctionDeclaration(statement) && statement.id?.name === name)
      return statement;
    if (!t.isVariableDeclaration(statement)) continue;
    const decl = statement.declarations.find(
      each => t.isIdentifier(each.id, { name }) && isFunctionValue(each.init),
    );
    if (decl && isFunctionValue(decl.init)) return decl.init;
  }
  return null;
}

function attachedMethodOf(
  fn: IFunction,
): { key: string; local: string } | null {
  const [param] = fn.params;
  if (!t.isIdentifier(param) || !t.isBlockStatement(fn.body)) return null;
  const attach = fn.body.body.at(-1);
  if (!t.isIfStatement(attach) || attach.alternate) return null;
  if (!t.isIdentifier(unwrapCasts(attach.test), { name: param.name }))
    return null;
  const consequent = t.isBlockStatement(attach.consequent)
    ? attach.consequent.body
    : [attach.consequent];
  const [only] = consequent;
  if (consequent.length !== 1 || !t.isExpressionStatement(only)) return null;
  const write = only.expression;
  if (!t.isAssignmentExpression(write, { operator: '=' })) return null;
  const { left, right } = write;
  if (!t.isMemberExpression(left, { computed: false })) return null;
  const writesParam = t.isIdentifier(unwrapCasts(left.object), {
    name: param.name,
  });
  if (!writesParam || !t.isIdentifier(left.property)) return null;
  if (!t.isIdentifier(right)) return null;
  return { key: left.property.name, local: right.name };
}

export function exportCallbackRef(name: string, host: ITemplateHost): void {
  const block = host.body.isFunction() ? host.body.get('body') : host.body;
  if (!block.isBlockStatement()) return;
  const statements = block.node.body;
  const callbackName = callbackCalledByBox(statements, name);
  if (!callbackName) return;
  const callback = callbackFunctionNamed(statements, callbackName);
  if (!callback) return;
  const method = attachedMethodOf(callback);
  if (!method || !block.scope.hasBinding(method.local)) return;
  const exports: Statement[] = [
    t.exportNamedDeclaration(null, [
      t.exportSpecifier(t.identifier(method.local), t.identifier(method.key)),
    ]),
  ];
  const nodeName = `${name}Node`;
  const hasNode = statements.some(
    statement =>
      t.isVariableDeclaration(statement) &&
      statement.declarations.some(decl =>
        t.isIdentifier(decl.id, { name: nodeName }),
      ),
  );
  if (method.key !== CURRENT_PROP && hasNode) {
    exports.push(
      t.exportNamedDeclaration(null, [
        t.exportSpecifier(t.identifier(nodeName), t.identifier(CURRENT_PROP)),
      ]),
    );
  }
  block.pushContainer('body', exports);
}

// Lowers a forwarded prop ref on a Svelte component tag to an `{@attach}` directive
export function takeComponentPropRef(
  element: JSXElement,
  host: ITemplateHost,
  addBridge: (name: string) => void,
): string {
  const { rest, taken } = takeAttributes(element, attribute => {
    if (!isRefAttribute(attribute)) return false;
    const value = attributeValue(attribute);
    if (!t.isIdentifier(value)) return false;
    if (value.name === host.refName || host.localRefs.has(value.name))
      return false;
    return host.propNames.has(value.name);
  });
  if (taken.length === 0) return '';
  element.openingElement.attributes = rest.openingElement.attributes;
  addBridge('hostInstance');
  return taken
    .map(attribute => {
      const value = attributeValue(attribute);
      if (!t.isIdentifier(value)) return '';
      const name = value.name;
      return ` {@attach ((target: unknown) => (node: ${HOST_NODE}) => { const host = hostInstance(node); if (!host || !target) return; if (typeof target === 'function') { const cleanup: unknown = target(host); return () => { if (typeof cleanup === 'function') cleanup(); else target(null); }; } if (typeof target === 'object' && 'current' in target) { target.current = host; return () => { target.current = null; }; } })(${name})}`;
    })
    .join('');
}
