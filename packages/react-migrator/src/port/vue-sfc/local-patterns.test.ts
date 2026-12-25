import type { Scope } from '@babel/traverse';
import type {
  Expression,
  ObjectPattern,
  PatternLike,
  VariableDeclarator,
  VoidPattern,
} from '@babel/types';
import { describe, expect, it } from 'vitest';
import { babelTypes as t, parseSource, traverse } from '../../source-graph.ts';
import { printCode } from '../codegen.ts';
import {
  isPatternUnused,
  isSimpleSource,
  pruneObjectPattern,
  resolvePattern,
} from './local-patterns.ts';

function parseDeclarator(code: string): {
  declarator: VariableDeclarator;
  scope: Scope;
} {
  const file = parseSource(code, 'test.ts');
  let found: { declarator: VariableDeclarator; scope: Scope } | null = null;
  traverse(file, {
    VariableDeclarator(path) {
      if (found) return;
      found = { declarator: path.node, scope: path.scope };
    },
  });
  if (!found) throw new Error(`Expected variable declarator in: ${code}`);
  return found;
}

function parseExpression(code: string): Expression {
  const { declarator } = parseDeclarator(`const x = ${code};`);
  if (!declarator.init) throw new Error(`Expected initializer in: ${code}`);
  return declarator.init;
}

function runResolved(
  code: string,
  name: string,
  env: Record<string, unknown>,
): unknown {
  const { declarator, scope } = parseDeclarator(code);
  if (!declarator.init || !t.isLVal(declarator.id)) {
    throw new Error(`Expected LVal declarator with initializer in: ${code}`);
  }
  const resolved = resolvePattern(
    declarator.id,
    t.cloneNode(declarator.init),
    name,
    scope,
  );
  if (!resolved) return undefined;
  const keys = Object.keys(env);
  const fn = new Function(...keys, `return (${printCode(resolved)});`);
  return fn(...keys.map(key => env[key]));
}

describe('isSimpleSource', () => {
  const isReactive = (callee: { name: string }) => callee.name === 'useValue';

  it('accepts pure reads, TS assertions, and zero-arg reactive getters', () => {
    expect(isSimpleSource(parseExpression('props'), isReactive)).toBe(true);
    expect(isSimpleSource(parseExpression('props.a.b'), isReactive)).toBe(true);
    expect(isSimpleSource(parseExpression("props['key']"), isReactive)).toBe(
      true,
    );
    expect(isSimpleSource(parseExpression('props[0]'), isReactive)).toBe(true);
    expect(isSimpleSource(parseExpression('props[key]'), isReactive)).toBe(
      true,
    );
    expect(isSimpleSource(parseExpression('props as Foo'), isReactive)).toBe(
      true,
    );
    expect(isSimpleSource(parseExpression('props!'), isReactive)).toBe(true);
    expect(
      isSimpleSource(parseExpression('props satisfies Foo'), isReactive),
    ).toBe(true);
    expect(isSimpleSource(parseExpression('useValue()'), isReactive)).toBe(
      true,
    );
    expect(
      isSimpleSource(parseExpression('useValue().current'), isReactive),
    ).toBe(true);
  });

  it('rejects non-reactive calls, calls with arguments, and computed expressions', () => {
    expect(isSimpleSource(parseExpression('getValue()'), isReactive)).toBe(
      false,
    );
    expect(isSimpleSource(parseExpression('useValue(arg)'), isReactive)).toBe(
      false,
    );
    expect(isSimpleSource(parseExpression('a + b'), isReactive)).toBe(false);
    expect(isSimpleSource(parseExpression('cond ? a : b'), isReactive)).toBe(
      false,
    );
    expect(isSimpleSource(parseExpression('props[getKey()]'), isReactive)).toBe(
      false,
    );
  });
});

describe('resolvePattern', () => {
  it('resolves identifiers and object properties including renamed and literal keys', () => {
    expect(runResolved('const a = src;', 'a', { src: 42 })).toBe(42);
    expect(
      runResolved('const { a, b: renamed } = src;', 'renamed', {
        src: { a: 1, b: 2 },
      }),
    ).toBe(2);
    expect(
      runResolved("const { 'x-y': xy } = src;", 'xy', {
        src: { 'x-y': 'ok' },
      }),
    ).toBe('ok');
    expect(
      runResolved('const { 0: first } = src;', 'first', {
        src: { 0: 'zero' },
      }),
    ).toBe('zero');
    expect(
      runResolved('const { [key]: val } = src;', 'val', {
        src: { dynamic: 7 },
        key: 'dynamic',
      }),
    ).toBe(7);
  });

  it('preserves indices across array holes', () => {
    const value = runResolved('const [, , third] = src;', 'third', {
      src: ['a', 'b', 'c'],
    });
    expect(value).toBe('c');
  });

  it('skips VoidPattern elements in array destructuring without shifting indices', () => {
    const { declarator, scope } = parseDeclarator(
      'const [first, second] = src;',
    );
    if (!declarator.init || !t.isArrayPattern(declarator.id)) {
      throw new Error('Expected array pattern');
    }
    const voidElement: VoidPattern = { type: 'VoidPattern' };
    const elements: Array<PatternLike | null> = [
      voidElement,
      null,
      ...declarator.id.elements,
    ];
    declarator.id.elements = elements;

    const resolved = resolvePattern(
      declarator.id,
      t.cloneNode(declarator.init),
      'second',
      scope,
    );
    expect(resolved).not.toBeNull();
    const fn = new Function('src', `return (${printCode(resolved!)});`);
    expect(fn(['v0', 'hole', 'first', 'second'])).toBe('second');
  });

  it('evaluates defaulted bases once and only falls back on undefined', () => {
    let calls = 0;
    const read = () => {
      calls += 1;
      return calls === 1 ? undefined : 'unexpected';
    };
    expect(runResolved('const [x = 9] = [read()];', 'x', { read })).toBe(9);
    expect(calls).toBe(1);

    for (const kept of [null, 0, false, '']) {
      calls = 0;
      const readKept = () => {
        calls += 1;
        return kept;
      };
      expect(
        runResolved('const [x = 9] = [readKept()];', 'x', { readKept }),
      ).toBe(kept);
      expect(calls).toBe(1);
    }

    let sourceCalls = 0;
    const getSrc = () => {
      sourceCalls += 1;
      return { nested: undefined };
    };
    expect(
      runResolved(
        "const [, { nested = 'fallback' } = { nested: 'outer' }] = [0, getSrc()];",
        'nested',
        { getSrc },
      ),
    ).toBe('fallback');
    expect(sourceCalls).toBe(1);
  });

  it('returns null for rest elements, missing bindings, and member targets', () => {
    const arrayRest = parseDeclarator('const [first, ...rest] = src;');
    expect(
      resolvePattern(
        arrayRest.declarator.id,
        t.cloneNode(arrayRest.declarator.init!),
        'rest',
        arrayRest.scope,
      ),
    ).toBeNull();
    expect(
      resolvePattern(
        arrayRest.declarator.id,
        t.cloneNode(arrayRest.declarator.init!),
        'first',
        arrayRest.scope,
      ),
    ).not.toBeNull();

    const objectRest = parseDeclarator('const { a, ...rest } = src;');
    expect(
      resolvePattern(
        objectRest.declarator.id,
        t.cloneNode(objectRest.declarator.init!),
        'rest',
        objectRest.scope,
      ),
    ).toBeNull();

    const missing = parseDeclarator('const { a } = src;');
    expect(
      resolvePattern(
        missing.declarator.id,
        t.cloneNode(missing.declarator.init!),
        'absent',
        missing.scope,
      ),
    ).toBeNull();

    expect(
      resolvePattern(
        t.memberExpression(t.identifier('obj'), t.identifier('prop')),
        t.identifier('src'),
        'prop',
        missing.scope,
      ),
    ).toBeNull();
  });
});

describe('isPatternUnused', () => {
  it('returns true only when every binding in the pattern is unreferenced', () => {
    const unused = parseDeclarator('const { a, b } = src;');
    expect(isPatternUnused(unused.declarator.id, unused.scope)).toBe(true);

    const file = parseSource(
      'const { a, b } = src; console.log(b);',
      'test.ts',
    );
    let usedNode: ObjectPattern | null = null;
    let usedScope: Scope | null = null;
    traverse(file, {
      VariableDeclarator(path) {
        if (!t.isObjectPattern(path.node.id)) return;
        usedNode = path.node.id;
        usedScope = path.scope;
      },
    });
    expect(isPatternUnused(usedNode!, usedScope!)).toBe(false);

    expect(isPatternUnused(t.identifier('notInScope'), unused.scope)).toBe(
      false,
    );
  });
});

describe('pruneObjectPattern', () => {
  function parseWithUsage(code: string): {
    pattern: ObjectPattern;
    scope: Scope;
  } {
    const file = parseSource(code, 'test.ts');
    let result: { pattern: ObjectPattern; scope: Scope } | null = null;
    traverse(file, {
      VariableDeclarator(path) {
        if (result || !t.isObjectPattern(path.node.id)) return;
        result = { pattern: path.node.id, scope: path.scope };
      },
    });
    if (!result) throw new Error(`Expected object pattern in: ${code}`);
    return result;
  }

  it('drops unused properties including nested ones while keeping referenced siblings', () => {
    const { pattern, scope } = parseWithUsage(
      'const { a, b: { c, d } = fallback, e } = src; console.log(a, d);',
    );
    expect(pruneObjectPattern(pattern, scope)).toBe(true);
    expect(printCode(pattern)).toBe(
      '{\n  a,\n  b: {\n    d\n  } = fallback\n}',
    );
  });

  it('refuses to prune when a rest element is present', () => {
    const { pattern, scope } = parseWithUsage(
      'const { a, ...rest } = src; console.log(rest);',
    );
    expect(pruneObjectPattern(pattern, scope)).toBe(false);
    expect(pattern.properties).toHaveLength(2);
  });
});
