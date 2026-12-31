// `(props) => props.a` as `({ a }) => a`, the one form every target's rules read
import type { NodePath } from '@babel/traverse';
import type {
  Expression,
  Function as IFunction,
  ObjectPattern,
  ObjectProperty,
  VariableDeclaration,
  VariableDeclarator,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import {
  projectRestQueries,
  readsOf,
  writtenAround,
} from './whole-props-queries.ts';

export { projectRestQueries, readsOf } from './whole-props-queries.ts';

export const CHILDREN_PROP = 'children';

type INamedBinding = { key: string; local: string };

const isKeyProp = (key: string): boolean => key === 'key';
const isForwardedProp = (key: string): boolean =>
  key !== CHILDREN_PROP && key !== 'ref';
const isSpecialRestProp = (key: string): boolean =>
  !isForwardedProp(key) || isKeyProp(key);

function boundEntriesOf(pattern: ObjectPattern) {
  return pattern.properties.flatMap(each => {
    if (!t.isObjectProperty(each) || !t.isIdentifier(each.key)) return [];
    const bound = t.isAssignmentPattern(each.value)
      ? each.value.left
      : each.value;
    return t.isIdentifier(bound) ? [{ each, key: each.key, bound }] : [];
  });
}

const carriedObject = (carried: readonly INamedBinding[]) =>
  t.objectExpression(
    carried.map(({ key, local }) =>
      t.objectProperty(t.identifier(key), t.identifier(local)),
    ),
  );

// Spread extracted keys through a nested literal so TS skips excess-property checks
function spreadWith(
  base: Expression,
  carried: readonly INamedBinding[],
): Expression {
  const entries = [t.spreadElement(base)];
  if (carried.length > 0) entries.push(t.spreadElement(carriedObject(carried)));
  return t.objectExpression(entries);
}

// The object as a value: argument, `given={props}`, `a || props`, or array entry
function isHandedOn(reference: NodePath): boolean {
  const parent = reference.parentPath;
  if (parent?.isCallExpression()) return parent.node.callee !== reference.node;
  return (
    parent?.isLogicalExpression() === true ||
    parent?.isJSXExpressionContainer() === true ||
    parent?.isArrayExpression() === true
  );
}

// Where the object is taken whole: `{...props}`, as a value, `const { a } = props;` in the body
function wholeUsesOf(references: NodePath[], fn: NodePath<IFunction>) {
  const spreads: NodePath[] = [];
  const taken: NodePath<VariableDeclarator>[] = [];
  for (const reference of references) {
    const parent = reference.parentPath;
    let spread = reference;
    while (spread.parentPath?.isTSAsExpression()) spread = spread.parentPath;
    if (spread.parentPath?.isJSXSpreadAttribute()) spreads.push(spread);
    if (!parent?.isVariableDeclarator() || parent.node.init !== reference.node)
      continue;
    const declaration = parent.parentPath;
    if (
      !declaration.isVariableDeclaration() ||
      declaration.node.declarations.length !== 1
    )
      continue;
    if (
      declaration.parentPath.parentPath === fn &&
      t.isObjectPattern(parent.node.id)
    )
      taken.push(parent);
  }
  const passed = references.filter(isHandedOn);
  return { spreads, passed, taken };
}

type IHandOn = {
  fn: NodePath<IFunction>;
  pattern: ObjectPattern;
  passed: NodePath[];
  declarator?: NodePath;
  rest: string;
};

// A callee gets every prop as the caller gave it, so a default leaves the pattern for the body.
// False where a name of the pattern is not one plain binding
function handOn({ fn, pattern, passed, declarator, rest }: IHandOn): boolean {
  const named = boundEntriesOf(pattern);
  if (named.length !== pattern.properties.length) return false;
  const defaulted = named.flatMap(({ each, key, bound }) => {
    const { value } = each;
    if (!t.isAssignmentPattern(value)) return [];
    const raw = fn.scope.generateUidIdentifier(`${key.name}Prop`);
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
  const carried = named
    .filter(({ key }) => isForwardedProp(key.name))
    .map(({ each, key }) => ({
      key: key.name,
      local: t.isIdentifier(each.value) ? each.value.name : key.name,
    }));
  for (const use of passed) {
    const copy = spreadWith(t.identifier(rest), carried);
    copy.extra = { ...copy.extra, fromWholeProps: true };
    use.replaceWith(copy);
  }
  if (defaulted.length > 0) declarator?.parentPath?.insertAfter(defaulted);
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
    const keyName = each.key.name;
    if (isWrittenEarlier(spreads, [keyName])) return false;
    const isDefaulted = t.isAssignmentPattern(each.value);
    const boundNode = t.isAssignmentPattern(each.value)
      ? each.value.left
      : each.value;
    if (!t.isIdentifier(boundNode)) return false;
    // A defaulted prop is safe beside a spread only when every spread overrides that key after it
    if (
      isDefaulted &&
      !spreads.every(spread => writtenAround(spread).after.includes(keyName))
    )
      return false;
    const { name } = boundNode;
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
  const named = boundEntriesOf(pattern).map(({ key, bound }) => ({
    key: key.name,
    local: bound.name,
  }));
  for (const spread of spreads) {
    const { after } = writtenAround(spread);
    if (spread.isTSAsExpression()) {
      const carried = named.filter(({ key }) => isForwardedProp(key));
      if (carried.length === 0) continue;
      spread.node.expression = spreadWith(spread.node.expression, carried);
      continue;
    }
    const carried = named.filter(
      ({ key }) => isForwardedProp(key) && !after.includes(key),
    );
    if (carried.length === 0) continue;
    const restored = options?.asSpread
      ? [t.jsxSpreadAttribute(carriedObject(carried))]
      : carried.map(({ key, local }) =>
          t.jsxAttribute(
            t.jsxIdentifier(key),
            t.jsxExpressionContainer(t.identifier(local)),
          ),
        );
    spread.parentPath?.insertAfter(restored);
  }
}

function restUsesOf(fn: NodePath<IFunction>, pattern: ObjectPattern) {
  const rest = pattern.properties.at(-1);
  if (!t.isRestElement(rest) || !t.isIdentifier(rest.argument)) return null;
  const restName = rest.argument.name;
  const binding = fn.scope.getBinding(restName);
  if (!binding?.constant) return null;
  const { spreads, passed } = wholeUsesOf(binding.referencePaths, fn);
  const restReads = readsOf(binding.referencePaths);
  const restReadCount = [...restReads.values()].flat().length;
  if (
    spreads.length + passed.length + restReadCount !==
    binding.referencePaths.length
  )
    return null;
  return { restName, spreads, passed, restReads };
}

export function destructureRestReads(fn: NodePath<IFunction>): boolean {
  const [first] = fn.node.params;
  if (!t.isObjectPattern(first)) return false;
  const restUses = restUsesOf(fn, first);
  if (restUses === null || restUses.passed.length > 0) return false;
  const { restName, spreads, restReads } = restUses;
  const named = new Map(
    [...restReads].filter(
      ([key]) =>
        !isSpecialRestProp(key) &&
        propertyOf(first, key) === undefined &&
        !isWrittenEarlier(spreads, [key]),
    ),
  );
  if (named.size === 0) return false;
  if (t.isTSTypeAnnotation(first.typeAnnotation))
    projectRestQueries(
      fn,
      restName,
      first.typeAnnotation.typeAnnotation,
      named,
    );
  const extracted = t.objectPattern([]);
  nameReads(fn, extracted, named, spreads);
  restoreNamed(spreads, extracted, { asSpread: true });
  first.properties.splice(-1, 0, ...extracted.properties);
  fn.scope.crawl();
  return true;
}

function isBodyRestExtractable(
  pattern: ObjectPattern,
  reads: Map<string, NodePath[]>,
  spreads: NodePath[],
): boolean {
  const keys = [...reads.keys()];
  if (isWrittenEarlier(spreads, keys)) return false;
  if (keys.some(key => key === CHILDREN_PROP || isKeyProp(key))) return false;
  return pattern.properties.slice(0, -1).every(property => {
    if (!t.isObjectProperty(property) || property.computed) return false;
    return t.isIdentifier(property.key) && !reads.has(property.key.name);
  });
}

function mergeBodyRestReads(
  pattern: ObjectPattern,
  reads: Map<string, NodePath[]>,
  restReads: Map<string, NodePath[]>,
  spreads: NodePath[],
): Map<string, NodePath[]> {
  const combined = new Map<string, NodePath[]>(
    [...reads].map(([key, uses]) => [key, [...uses]]),
  );
  for (const [key, uses] of restReads) {
    if (isSpecialRestProp(key) || propertyOf(pattern, key) !== undefined)
      continue;
    if (isWrittenEarlier(spreads, [key])) continue;
    combined.set(key, [...(combined.get(key) ?? []), ...uses]);
  }
  return combined;
}

// JSX spreads, helper calls, and member reads on `rest` can all reconstruct extracted keys
function nameBodyRestReads(
  fn: NodePath<IFunction>,
  pattern: ObjectPattern,
  reads: Map<string, NodePath[]>,
): boolean {
  const restUses = restUsesOf(fn, pattern);
  if (restUses === null) return false;
  const { restName, spreads, passed, restReads } = restUses;
  if (!isBodyRestExtractable(pattern, reads, spreads)) return false;
  if (passed.length > 0) {
    // `rest` still holds these keys: rebuilding it with named keys trips TS weak-type checks
    for (const [key, uses] of reads) {
      for (const use of uses)
        use.parentPath?.replaceWith(
          t.memberExpression(t.identifier(restName), t.identifier(key)),
        );
    }
    return true;
  }
  const combined = mergeBodyRestReads(pattern, reads, restReads, spreads);
  const extracted = t.objectPattern([]);
  nameReads(fn, extracted, combined, [...spreads, ...passed]);
  restoreNamed(spreads, extracted, { asSpread: true });
  const carried = boundEntriesOf(extracted)
    .filter(({ key }) => isForwardedProp(key.name))
    .map(({ key, bound }) => ({ key: key.name, local: bound.name }));
  if (passed.length > 0 && carried.length > 0) {
    for (const use of passed)
      use.replaceWith(spreadWith(t.identifier(restName), carried));
  }
  pattern.properties.splice(-1, 0, ...extracted.properties);
  return true;
}

// A spread of `props` includes the named keys, a spread of `rest` excludes them
function rewriteReads(
  fn: NodePath<IFunction>,
  pattern: ObjectPattern,
  reads: Map<string, NodePath[]>,
  { spreads, passed, taken: [declarator] }: ReturnType<typeof wholeUsesOf>,
): boolean {
  if (passed.length > 0) {
    if (spreads.length > 0) return false;
    if (declarator === undefined && reads.size === 0) return false;
    if (boundEntriesOf(pattern).length !== pattern.properties.length)
      return false;
  }
  if (reads.size > 0 && t.isRestElement(pattern.properties.at(-1)))
    return (
      spreads.length === 0 &&
      passed.length === 0 &&
      nameBodyRestReads(fn, pattern, reads)
    );
  if (!isRewritable(pattern, [...reads.keys()], spreads, declarator))
    return false;
  nameReads(fn, pattern, reads, spreads);
  return true;
}

// Whole uses that a local `props` object can serve directly; dynamic index and writes stay refused
function isLocalPropsUse(reference: NodePath): boolean {
  let use = reference;
  while (use.parentPath?.isTSAsExpression()) use = use.parentPath;
  const parent = use.parentPath;
  if (parent === null) return false;
  if (parent.isSpreadElement())
    return (
      parent.parentPath?.isObjectExpression() === true ||
      parent.parentPath?.isCallExpression() === true
    );
  if (
    parent.isJSXSpreadAttribute() ||
    parent.isArrayExpression() ||
    parent.isLogicalExpression()
  )
    return true;
  if (parent.isCallExpression()) return parent.node.callee !== use.node;
  if (parent.isVariableDeclarator())
    return parent.node.init === use.node && t.isObjectPattern(parent.node.id);
  if (parent.isAssignmentExpression()) return parent.node.right === use.node;
  return false;
}

function isPlainTakenProperty(
  property: ObjectPattern['properties'][number],
): property is ObjectProperty {
  if (!t.isObjectProperty(property) || property.computed) return false;
  if (!t.isIdentifier(property.key)) return false;
  const { value } = property;
  if (t.isIdentifier(value)) return true;
  return t.isAssignmentPattern(value) && t.isIdentifier(value.left);
}

function addTakenProperty(
  fn: NodePath<IFunction>,
  input: {
    property: ObjectProperty;
    kind: VariableDeclaration['kind'];
    into: { pattern: ObjectPattern; defaults: VariableDeclaration[] };
    reads: Map<string, NodePath[]>;
  },
): void {
  const { property, kind, into, reads } = input;
  const { key } = property;
  if (!t.isIdentifier(key) || propertyOf(into.pattern, key.name)) return;
  if (t.isIdentifier(property.value)) {
    into.pattern.properties.push(t.cloneNode(property, true));
    return;
  }
  if (
    !t.isAssignmentPattern(property.value) ||
    !t.isIdentifier(property.value.left)
  )
    return;
  const { left, right } = property.value;
  const temp = fn.scope.generateUidIdentifier(`${key.name}Prop`);
  into.pattern.properties.push(t.objectProperty(t.cloneNode(key), temp));
  const isMissing = t.binaryExpression(
    '===',
    t.cloneNode(temp),
    t.identifier('undefined'),
  );
  const chosen = t.conditionalExpression(isMissing, right, t.cloneNode(temp));
  into.defaults.push(
    t.variableDeclaration(kind, [
      t.variableDeclarator(t.cloneNode(left), chosen),
    ]),
  );
  for (const use of reads.get(key.name) ?? [])
    use.parentPath?.replaceWith(t.identifier(left.name));
  reads.delete(key.name);
}

function mergeTakenPatterns(
  fn: NodePath<IFunction>,
  taken: NodePath<VariableDeclarator>[],
  reads: Map<string, NodePath[]>,
): { pattern: ObjectPattern; defaults: VariableDeclaration[] } | null {
  const ids = taken.map(d => d.node.id);
  if (
    !ids.every(t.isObjectPattern) ||
    !ids.every(id => id.properties.every(isPlainTakenProperty))
  )
    return null;
  const pattern = t.objectPattern([]);
  const defaults: VariableDeclaration[] = [];
  for (const declarator of taken) {
    const parent = declarator.parentPath;
    const { id } = declarator.node;
    if (!parent?.isVariableDeclaration() || !t.isObjectPattern(id)) continue;
    for (const raw of id.properties) {
      if (!isPlainTakenProperty(raw)) continue;
      addTakenProperty(fn, {
        property: raw,
        kind: parent.node.kind,
        into: { pattern, defaults },
        reads,
      });
    }
  }
  return { pattern, defaults };
}

// Keep `props` as a local object rebuilt from the named bindings and the rest, so whole-object
// reads (`{...props}`, hook deps, helper calls, nested destructures) still see every key
function destructureThroughLocalProps(fn: NodePath<IFunction>): void {
  const [first] = fn.node.params;
  const { body } = fn.node;
  if (!t.isIdentifier(first) || !t.isBlockStatement(body)) return;
  const references = fn.scope.getBinding(first.name)?.referencePaths ?? [];
  const reads = readsOf(references);
  const readRefs = new Set([...reads.values()].flat().map(use => use.node));
  if (references.some(ref => !readRefs.has(ref.node) && !isLocalPropsUse(ref)))
    return;
  const taken = wholeUsesOf(references, fn).taken;
  const merged = mergeTakenPatterns(fn, taken, reads);
  if (merged === null) return;
  const { pattern, defaults } = merged;
  nameReads(fn, pattern, reads, []);
  const rest = fn.scope.generateUidIdentifier(`${first.name}Rest`);
  pattern.properties.push(t.restElement(rest));
  pattern.typeAnnotation = first.typeAnnotation;
  fn.node.params[0] = pattern;

  const fields = boundEntriesOf(pattern).map(({ key, bound }) =>
    t.objectProperty(t.identifier(key.name), t.identifier(bound.name)),
  );
  const localProps = t.variableDeclaration('const', [
    t.variableDeclarator(
      t.identifier(first.name),
      t.objectExpression([t.spreadElement(t.cloneNode(rest)), ...fields]),
    ),
  ]);
  for (const declarator of taken) declarator.parentPath?.remove();
  body.body.unshift(localProps, ...defaults);
  fn.scope.crawl();
}

export function destructureWholeProps(fn: NodePath<IFunction>): void {
  const [first] = fn.node.params;
  if (!t.isIdentifier(first)) return;
  const references = fn.scope.getBinding(first.name)?.referencePaths ?? [];
  const uses = wholeUsesOf(references, fn);
  const { spreads, passed, taken } = uses;
  const reads = readsOf(references);
  const named = [...reads.values()].flat();
  const [declarator, second] = taken;
  const known = taken.length + spreads.length + passed.length + named.length;
  if (second !== undefined || known !== references.length)
    return destructureThroughLocalProps(fn);
  const id = declarator?.node.id;
  const pattern = t.isObjectPattern(id) ? id : t.objectPattern([]);
  if (!rewriteReads(fn, pattern, reads, uses)) return;
  if (
    passed.length > 0 &&
    !handOn({ fn, pattern, passed, declarator, rest: first.name })
  )
    return destructureThroughLocalProps(fn);
  if (spreads.length > 0) {
    restoreNamed(spreads, pattern);
    pattern.properties.push(t.restElement(t.identifier(first.name)));
  }
  pattern.typeAnnotation = first.typeAnnotation;
  fn.node.params[0] = pattern;
  declarator?.parentPath.remove();
  fn.scope.crawl();
}
