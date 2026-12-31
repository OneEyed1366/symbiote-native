import type { NodePath } from '@babel/traverse';
import type {
  ArrowFunctionExpression,
  FunctionDeclaration,
  Identifier,
  Statement,
  VariableDeclarator,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { constDeclaration } from './hook-rules.ts';
import { memoLocalsFrom } from './body-derived.ts';

const positions = new Map<string, Set<number>>();
const READ = 'readStoreArgument';

// The factory, hook and caller can live in three separate files
export class StoreFactories {
  private factories = new Set<string>();
  private calls = new Map<string, string>();

  record(fn: FunctionDeclaration): void {
    const last = fn.body.body.at(-1);
    if (
      !fn.id ||
      !t.isReturnStatement(last) ||
      !t.isArrowFunctionExpression(last.argument)
    )
      return;
    const { body } = last.argument;
    if (t.isBlockStatement(body) && body.body.some(isStoreStatement))
      this.factories.add(fn.id.name);
  }

  hook({ id, init }: VariableDeclarator): void {
    if (
      t.isIdentifier(id) &&
      t.isCallExpression(init) &&
      t.isIdentifier(init.callee)
    )
      this.calls.set(id.name, init.callee.name);
  }

  resolve(
    found: ReadonlyMap<string, Set<number>>,
    declared: Set<string>,
  ): void {
    positions.clear();
    for (const [hook, factory] of this.calls) {
      const indices = found.get(hook);
      if (!indices || !this.factories.has(factory)) continue;
      declared.add(hook);
      const params = positions.get(factory) ?? new Set<number>();
      indices.forEach(index => params.add(index));
      positions.set(factory, params);
      positions.set(hook, indices);
    }
  }
}

function isStoreStatement(statement: Statement): boolean {
  if (!t.isVariableDeclaration(statement)) return false;
  const init = statement.declarations[0]?.init;
  if (!t.isCallExpression(init)) return false;
  const name = t.isMemberExpression(init.callee)
    ? init.callee.property
    : init.callee;
  return t.isIdentifier(name, { name: 'useSyncExternalStore' });
}

export function storeArgumentBox(name: string) {
  if (!positions.has(name)) return undefined;
  return (getter: ArrowFunctionExpression) =>
    t.objectExpression([t.objectProperty(t.identifier(READ), getter)]);
}

// A direct caller can pass a function too, so tag the getter
function unwrap(param: Identifier, input: Identifier) {
  const annotation = param.typeAnnotation;
  if (t.isTSTypeAnnotation(annotation)) {
    const type = annotation.typeAnnotation;
    const result = t.cloneNode(type);
    const getter = t.tsFunctionType(
      null,
      [],
      t.tsTypeAnnotation(
        param.optional
          ? t.tsUnionType([result, t.tsUndefinedKeyword()])
          : result,
      ),
    );
    const property = t.tsPropertySignature(
      t.identifier(READ),
      t.tsTypeAnnotation(getter),
    );
    input.typeAnnotation = t.tsTypeAnnotation(
      t.tsUnionType([type, t.tsTypeLiteral([property])]),
    );
  }
  input.optional = param.optional;
  const value = () => t.identifier(input.name);
  const object = t.binaryExpression(
    '===',
    t.unaryExpression('typeof', value()),
    t.stringLiteral('object'),
  );
  const tagged = t.logicalExpression(
    '&&',
    t.binaryExpression('!=', value(), t.nullLiteral()),
    t.logicalExpression(
      '&&',
      object,
      t.binaryExpression('in', t.stringLiteral(READ), value()),
    ),
  );
  return constDeclaration(
    param.name,
    t.conditionalExpression(
      tagged,
      t.callExpression(t.memberExpression(value(), t.identifier(READ)), []),
      value(),
    ),
  );
}

export function storeInputs(
  factory: string,
  hook: NodePath<ArrowFunctionExpression>,
  react: Map<string, string>,
): Identifier[] {
  const indices = positions.get(factory);
  const body = hook.get('body');
  if (!indices || !body.isBlockStatement()) return [];
  const deps: Identifier[] = [];
  for (const [index, param] of hook.get('params').entries()) {
    if (!indices.has(index) || !param.isIdentifier()) continue;
    const input = hook.scope.generateUidIdentifier(param.node.name);
    deps.push(t.identifier(param.node.name));
    const local = unwrap(param.node, input);
    param.replaceWith(input);
    body.unshiftContainer('body', local);
  }
  hook.scope.crawl();
  memoLocalsFrom(
    body,
    hook.get('params').filter((_, i) => indices.has(i)),
    react,
  );
  return deps;
}
