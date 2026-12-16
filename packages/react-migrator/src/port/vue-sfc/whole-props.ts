// `(props) => props.a` as `({ a }) => a`, the one form every target's rules read
import type { NodePath } from '@babel/traverse';
import type {
  Function as IFunction,
  ObjectPattern,
  ObjectProperty,
  TSType,
  VariableDeclarator,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';

export const CHILDREN_PROP = 'children';

// The names the element writes on either side of the spread
function writtenAround(spread: NodePath): {
  before: string[];
  after: string[];
} {
  const attribute = spread.parentPath;
  const element = attribute?.parentPath?.node;
  if (!attribute?.isJSXSpreadAttribute() || !t.isJSXOpeningElement(element))
    return { before: [], after: [] };
  const at = element.attributes.indexOf(attribute.node);
  const names = element.attributes.map(each =>
    t.isJSXAttribute(each) && t.isJSXIdentifier(each.name)
      ? each.name.name
      : '',
  );
  return { before: names.slice(0, at), after: names.slice(at + 1) };
}

// The reads `props.a` by name: a write, or `props[key]`, is not one
export function readsOf(references: NodePath[]): Map<string, NodePath[]> {
  const reads = new Map<string, NodePath[]>();
  for (const reference of references) {
    const member = reference.parentPath;
    if (!member?.isMemberExpression() && !member?.isOptionalMemberExpression())
      continue;
    const { object, property, computed } = member.node;
    if (object !== reference.node || computed || !t.isIdentifier(property))
      continue;
    const target = member.parentPath.node;
    if (t.isAssignmentExpression(target) && target.left === member.node)
      continue;
    reads.set(property.name, [...(reads.get(property.name) ?? []), reference]);
  }
  return reads;
}

// The object as a value: an argument, an attribute `given={props}`, a side of `a || props`
function isHandedOn(reference: NodePath): boolean {
  const parent = reference.parentPath;
  if (parent?.isCallExpression()) return parent.node.callee !== reference.node;
  return (
    parent?.isLogicalExpression() === true ||
    parent?.isJSXExpressionContainer() === true
  );
}

// Where the object is taken whole: `{...props}`, as a value, `const { a } = props;` in the body
function wholeUsesOf(references: NodePath[], fn: NodePath<IFunction>) {
  const spreads: NodePath[] = [];
  const passed: NodePath[] = [];
  const taken: NodePath<VariableDeclarator>[] = [];
  for (const reference of references) {
    const parent = reference.parentPath;
    if (parent?.isJSXSpreadAttribute()) spreads.push(reference);
    if (isHandedOn(reference)) passed.push(reference);
    if (!parent?.isVariableDeclarator() || parent.node.init !== reference.node)
      continue;
    const declaration = parent.parentPath;
    if (
      !declaration.isVariableDeclaration() ||
      declaration.node.declarations.length !== 1
    )
      continue;
    const isOwn = declaration.parentPath.parentPath === fn;
    if (isOwn && t.isObjectPattern(parent.node.id)) taken.push(parent);
  }
  return { spreads, passed, taken };
}

// A callee gets every prop as the caller gave it, so a default leaves the pattern for the body.
// False where a name of the pattern is not one plain binding
function handOn(
  pattern: ObjectPattern,
  passed: NodePath[],
  declarator: NodePath,
  rest: string,
) {
  const named = pattern.properties.flatMap(each => {
    if (!t.isObjectProperty(each) || !t.isIdentifier(each.key)) return [];
    const { value } = each;
    const bound = t.isAssignmentPattern(value) ? value.left : value;
    return t.isIdentifier(bound) ? [{ each, key: each.key, bound }] : [];
  });
  if (named.length !== pattern.properties.length) return false;
  const defaulted = named.flatMap(({ each, key, bound }) => {
    const { value } = each;
    if (!t.isAssignmentPattern(value)) return [];
    const raw = declarator.scope.generateUidIdentifier(`${key.name}Prop`);
    const isMissing = t.binaryExpression('===', raw, t.identifier('undefined'));
    const chosen = t.conditionalExpression(
      isMissing,
      value.right,
      t.cloneNode(raw),
    );
    each.value = t.cloneNode(raw);
    each.shorthand = false;
    return [
      t.variableDeclaration('const', [t.variableDeclarator(bound, chosen)]),
    ];
  });
  for (const use of passed) {
    const given = named.map(({ each, key }) =>
      t.objectProperty(t.cloneNode(key), t.cloneNode(each.value)),
    );
    use.replaceWith(
      t.objectExpression([t.spreadElement(t.identifier(rest)), ...given]),
    );
  }
  declarator.parentPath?.insertAfter(defaulted);
  pattern.properties.push(t.restElement(t.identifier(rest)));
  return true;
}

const propertyOf = (
  pattern: ObjectPattern,
  key: string,
): ObjectProperty | undefined =>
  pattern.properties.find(
    (each): each is ObjectProperty =>
      t.isObjectProperty(each) && t.isIdentifier(each.key, { name: key }),
  );

// A name written before a spread is one the spread may override
export function isWrittenEarlier(
  spreads: NodePath[],
  names: string[],
): boolean {
  const earlier = spreads.flatMap(spread => writtenAround(spread).before);
  return names.some(name => earlier.includes(name));
}

// A default on a read name, or a rest beside it, would change what the read gets.
// Beside a spread the same holds for every name and a shadowed one, and an attribute before it
// gives way only to a prop the caller passed, which no name can say
function isRewritable(
  pattern: ObjectPattern,
  read: string[],
  spreads: NodePath[],
  declarator?: NodePath,
): boolean {
  const isRested = pattern.properties.some(each => t.isRestElement(each));
  const isPlain = (key: string) =>
    t.isIdentifier(propertyOf(pattern, key)?.value ?? t.identifier(key));
  if ((read.length > 0 && isRested) || !read.every(isPlain)) return false;
  if (spreads.length === 0) return true;
  if (isWrittenEarlier(spreads, read)) return false;
  return pattern.properties.every(each => {
    if (!t.isObjectProperty(each) || !t.isIdentifier(each.key)) return false;
    if (
      !t.isIdentifier(each.value) ||
      isWrittenEarlier(spreads, [each.key.name])
    )
      return false;
    const { name } = each.value;
    const bound = declarator?.scope.getBinding(name);
    return spreads.every(spread => spread.scope.getBinding(name) === bound);
  });
}

// Each read takes the name the pattern binds, or one added to it
function nameReads(
  fn: NodePath<IFunction>,
  pattern: ObjectPattern,
  reads: Map<string, NodePath[]>,
  spreads: NodePath[],
): void {
  for (const [key, uses] of reads) {
    const own = propertyOf(pattern, key)?.value;
    const isFree = [...uses, ...spreads].every(
      use => use.scope.getBinding(key) === undefined,
    );
    const name = t.isIdentifier(own)
      ? own.name
      : (isFree ? t.identifier(key) : fn.scope.generateUidIdentifier(key)).name;
    if (own === undefined)
      pattern.properties.push(
        t.objectProperty(
          t.identifier(key),
          t.identifier(name),
          false,
          name === key,
        ),
      );
    for (const use of uses) use.parentPath?.replaceWith(t.identifier(name));
  }
}

// React's spread holds every prop, so one the pattern named is written again after it.
// An attribute the element writes later wins anyway, and no template takes a name twice
export function restoreNamed(
  spreads: NodePath[],
  pattern: ObjectPattern,
  options?: { asSpread: boolean },
): void {
  const named = pattern.properties.flatMap(each => {
    if (!t.isObjectProperty(each) || !t.isIdentifier(each.key)) return [];
    const bound = t.isAssignmentPattern(each.value)
      ? each.value.left
      : each.value;
    return t.isIdentifier(bound)
      ? [{ key: each.key.name, local: bound.name }]
      : [];
  });
  for (const spread of spreads) {
    const { after } = writtenAround(spread);
    const carried = named.filter(
      ({ key }) => key !== CHILDREN_PROP && !after.includes(key),
    );
    if (carried.length === 0) continue;
    const restored = options?.asSpread
      ? [
          t.jsxSpreadAttribute(
            t.objectExpression(
              carried.map(({ key, local }) =>
                t.objectProperty(t.identifier(key), t.identifier(local)),
              ),
            ),
          ),
        ]
      : carried.map(({ key, local }) =>
          t.jsxAttribute(
            t.jsxIdentifier(key),
            t.jsxExpressionContainer(t.identifier(local)),
          ),
        );
    spread.parentPath?.insertAfter(restored);
  }
}

export function projectRestQueries(
  fn: NodePath<IFunction>,
  rest: string,
  type: TSType,
  reads?: ReadonlyMap<string, NodePath[]>,
) {
  const binding = fn.scope.getBinding(rest);
  if (!binding?.constant) return;
  fn.traverse({
    TSTypeQuery(path) {
      const { exprName } = path.node;
      if (
        !t.isTSQualifiedName(exprName) ||
        !t.isIdentifier(exprName.left, { name: rest })
      )
        return;
      if (
        path.scope.getBinding(rest) !== binding ||
        reads?.has(exprName.right.name) === false
      )
        return;
      const key = t.tsLiteralType(t.stringLiteral(exprName.right.name));
      path.replaceWith(t.tsIndexedAccessType(t.cloneNode(type), key));
    },
  });
}

export function destructureRestReads(fn: NodePath<IFunction>): boolean {
  const [first] = fn.node.params;
  if (!t.isObjectPattern(first)) return false;
  const rest = first.properties.at(-1);
  if (!t.isRestElement(rest) || !t.isIdentifier(rest.argument)) return false;
  const binding = fn.scope.getBinding(rest.argument.name);
  if (!binding?.constant) return false;
  const { referencePaths } = binding;
  const { spreads } = wholeUsesOf(referencePaths, fn);
  const reads = readsOf(referencePaths);
  if (
    spreads.length + [...reads.values()].flat().length !==
    referencePaths.length
  )
    return false;

  const named = new Map(
    [...reads].filter(
      ([key]) =>
        ![CHILDREN_PROP, 'ref', 'key'].includes(key) &&
        propertyOf(first, key) === undefined &&
        !isWrittenEarlier(spreads, [key]),
    ),
  );
  if (named.size === 0) return false;
  if (t.isTSTypeAnnotation(first.typeAnnotation)) {
    projectRestQueries(
      fn,
      rest.argument.name,
      first.typeAnnotation.typeAnnotation,
      named,
    );
  }
  const extracted = t.objectPattern([]);
  nameReads(fn, extracted, named, spreads);
  restoreNamed(spreads, extracted, { asSpread: true });
  first.properties.splice(-1, 0, ...extracted.properties);
  fn.scope.crawl();
  return true;
}

export function destructureWholeProps(fn: NodePath<IFunction>): void {
  const [first] = fn.node.params;
  if (!t.isIdentifier(first)) return;
  const references = fn.scope.getBinding(first.name)?.referencePaths ?? [];
  const { spreads, passed, taken } = wholeUsesOf(references, fn);
  const reads = readsOf(references);
  // A spread hands the object on as a rest does; any other such use has no destructured form
  const named = [...reads.values()].flat();
  const [declarator, second] = taken;
  const known = taken.length + spreads.length + passed.length + named.length;
  if (second !== undefined || known !== references.length) return;
  const id = declarator?.node.id;
  const pattern = t.isObjectPattern(id) ? id : t.objectPattern([]);
  if (!isRewritable(pattern, [...reads.keys()], spreads, declarator)) return;
  // A call is handed the object only beside a body pattern, with no other way in
  const isAlone =
    declarator !== undefined && spreads.length + named.length === 0;
  if (
    passed.length > 0 &&
    !(isAlone && handOn(pattern, passed, declarator, first.name))
  )
    return;
  nameReads(fn, pattern, reads, spreads);
  if (spreads.length > 0) {
    restoreNamed(spreads, pattern);
    pattern.properties.push(t.restElement(t.identifier(first.name)));
  }
  pattern.typeAnnotation = first.typeAnnotation;
  fn.node.params[0] = pattern;
  declarator?.parentPath.remove();
  fn.scope.crawl();
}
