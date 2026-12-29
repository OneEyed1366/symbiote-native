// A Flow file is read as TypeScript: every Flow type form is written as the TypeScript one
import { parse } from '@babel/parser';
import { describe, expect, it } from 'vitest';
import { babelTypes } from './babel-runtime';
import { convertFlowToTs } from './flow-to-ts';
import { printModule } from './port/codegen';

function typed(source: string): string {
  const ast = parse(source, { sourceType: 'module', plugins: ['flow', 'jsx'] });
  convertFlowToTs(ast);
  return printModule(ast).replace(/\s+/g, ' ').trim();
}

const CASES = [
  ['a maybe type', 'type A = ?string;', 'type A = string | null | undefined;'],
  [
    'an exact read-only object with an optional member',
    'type B = $ReadOnly<{| a: number, b?: string |}>;',
    'type B = Readonly<{ a: number; b?: string; }>;',
  ],
  [
    'an inexact object',
    'type C = { a: number, ... };',
    'type C = { a: number; };',
  ],
  [
    'a read-only member',
    'type D = { +a: number };',
    'type D = { readonly a: number; };',
  ],
  [
    'the keys of an object',
    'type E = $Keys<typeof X>;',
    'type E = keyof typeof X;',
  ],
  [
    'a function type with unnamed parameters',
    'type F = (string, ?number) => void;',
    'type F = (arg0: string, arg1: number | null | undefined) => void;',
  ],
  [
    'a read-only array of mixed',
    'type G = $ReadOnlyArray<mixed>;',
    'type G = ReadonlyArray<unknown>;',
  ],
  [
    'an object spread',
    'type H = { ...A, b: number };',
    'type H = A & { b: number; };',
  ],
  [
    'a read-only indexer',
    'type I = { +[key: string]: number };',
    'type I = { readonly [key: string]: number; };',
  ],
  ['a type cast', 'const x = (y: any);', 'const x = y as any;'],
  [
    'a read-only class property',
    "class J { static +done: 'done' = DONE; }",
    'class J { static readonly done: "done" = DONE; }',
  ],
  [
    'an optional parameter with a default, which TypeScript refuses to mark',
    "function h(design?: string = 'default') {}",
    "function h(design: string = 'default') {}",
  ],
  [
    'annotated parameters and a return type',
    'function f(a: ?string, b?: number): void {}',
    'function f(a: string | null | undefined, b?: number): void {}',
  ],
  [
    'a type parameter with a bound',
    'function g<T: string>(x: T): T { return x; }',
    'function g<T extends string>(x: T): T { return x; }',
  ],
  [
    'a union of literals with a negative number',
    "type K = 'a' | -1;",
    'type K = "a" | -1;',
  ],
  [
    'the class of a type',
    'type M = Class<Widget>;',
    'type M = new (...args: any[]) => Widget;',
  ],
  [
    'the class of a host component, which is the component already',
    'type N = Class<HostComponent<Props>>;',
    'type N = HostComponent<Props>;',
  ],
  [
    "react-native's synthetic event, which its TypeScript types name NativeSyntheticEvent",
    "import type { SyntheticEvent } from 'react-native/Libraries/Types/CoreEventTypes';",
    "import type { NativeSyntheticEvent as SyntheticEvent } from 'react-native/Libraries/Types/CoreEventTypes';",
  ],
  [
    "react's node type, which its TypeScript types name ReactNode",
    "import type { Node } from 'react';",
    "import type { ReactNode as Node } from 'react';",
  ],
  [
    "react-native's style props, which its TypeScript types build from StyleProp",
    "import type { TextStyleProp } from 'react-native/Libraries/StyleSheet/StyleSheet';",
    'type TextStyleProp = import("react-native").StyleProp<import("react-native").TextStyle>;',
  ],
  [
    'a style prop imported beside a type TypeScript has',
    "import type { ColorValue, ViewStyleProp } from 'react-native/Libraries/StyleSheet/StyleSheet';",
    'import type { ColorValue } from "react-native"; type ViewStyleProp = import("react-native").StyleProp<import("react-native").ViewStyle>;',
  ],
  [
    "a type of react-native's style sheet, which TypeScript has at the root",
    "import type { ColorValue } from 'react-native/Libraries/StyleSheet/StyleSheet';",
    'import type { ColorValue } from "react-native";',
  ],
  [
    'a style prop taken from the module by its old bare name',
    "import type { TextStyleProp } from 'StyleSheet';",
    'type TextStyleProp = import("react-native").StyleProp<import("react-native").TextStyle>;',
  ],
  ['a string-like value', 'type T = Stringish;', 'type T = string;'],
  [
    'the result of a call',
    'type U = $Call<typeof make>;',
    'type U = ReturnType<typeof make>;',
  ],
  [
    'a rest parameter with a name',
    'type R = (first: string, ...others: Array<number>) => void;',
    'type R = (first: string, ...others: Array<number>) => void;',
  ],
  [
    'an unnamed rest parameter',
    'type S = (...Array<number>) => void;',
    'type S = (...rest: Array<number>) => void;',
  ],
  [
    'a method with an unnamed parameter',
    'type L = { run(string): void };',
    'type L = { run(arg0: string): void; };',
  ],
  [
    'an untyped function',
    'type Fn = Function;',
    'type Fn = (...args: any[]) => any;',
  ],
  [
    'a nullable untyped function',
    'type MaybeFn = ?Function;',
    'type MaybeFn = ((...args: any[]) => any) | null | undefined;',
  ],
];

describe('a Flow file read as TypeScript', () => {
  it.each(CASES)('writes %s as TypeScript', (_title, flow, expected) => {
    expect(typed(flow)).toBe(expected);
  });

  // Both fields print alike, and only the tree says which one a rule written for TypeScript reads
  it("reads React Native's `global` through `globalThis`, which TypeScript knows", () => {
    const source =
      'const on = !!global?.fabric; global.flag = on; const f = (global) => global.x;';

    expect(typed(source)).toBe(
      'const on = !!Object(globalThis)?.fabric; Object(globalThis).flag = on; ' +
        'const f = global => global.x;',
    );
  });

  // `getEnforcing` throws for a module that is missing, so the `?Spec` upstream casts it to is wide
  it('keeps no `null` on a module `getEnforcing` returns', () => {
    const source =
      "// @flow\nexport default (Registry.getEnforcing<Spec>('RNCPicker'): ?Spec);";

    expect(typed(source)).toBe(
      "export default Registry.getEnforcing<Spec>('RNCPicker') as Spec;",
    );
  });

  it('keeps the `null` on a module `get` returns', () => {
    const source =
      "// @flow\nexport default (Registry.get<Spec>('RNCPicker'): ?Spec);";

    expect(typed(source)).toBe(
      "export default Registry.get<Spec>('RNCPicker') as Spec | null | undefined;",
    );
  });

  it('keeps the generics of a call where TypeScript has them', () => {
    // Flow reads `<T>` of a call only in a file that says it is Flow
    const source =
      '// @flow\nuseRef<?View>(null); new Set<string>(); box?.read<number>();';
    const ast = parse(source, {
      sourceType: 'module',
      plugins: ['flow', 'jsx'],
    });
    convertFlowToTs(ast);
    const found: (string | undefined)[] = [];
    babelTypes.traverseFast(ast, node => {
      const isCall =
        babelTypes.isCallExpression(node) ||
        babelTypes.isNewExpression(node) ||
        babelTypes.isOptionalCallExpression(node);
      if (isCall) found.push(node.typeParameters?.type);
    });

    expect(found).toEqual(Array(3).fill('TSTypeParameterInstantiation'));
  });

  it('marks Flow class fields definitely assigned when copied via Object.assign or Object.defineProperty', () => {
    const source = `// @flow
class Item {
  _manager: Manager;
  id: string;
  label: ?string;
  constructor(native: NativeItem, manager: Manager) {
    Object.assign(this, native);
    Object.defineProperty(this, '_manager', { value: manager });
  }
}`;
    expect(typed(source)).toBe(
      "class Item { _manager!: Manager; id!: string; label: string | null | undefined; constructor(native: NativeItem, manager: Manager) { Object.assign(this, native); Object.defineProperty(this, '_manager', { value: manager }); } }",
    );
  });

  it('marks Flow class fields definitely assigned when constructor has a singleton early return', () => {
    const source = `// @flow
class Manager {
  count: number;
  sub: ?Sub;
  static instance: Manager | null = null;
  constructor() {
    if (Manager.instance !== null) {
      return Manager.instance;
    }
    this.count = 0;
    Manager.instance = this;
  }
}`;
    expect(typed(source)).toBe(
      'class Manager { count!: number; sub: Sub | null | undefined; static instance: Manager | null = null; constructor() { if (Manager.instance !== null) { return Manager.instance; } this.count = 0; Manager.instance = this; } }',
    );
  });

  it('preserves tuple types for conditional array spreads and optional trailing maybe params', () => {
    const source = `// @flow
class Runner {
  exec(a: string, b: ?number): void {
    const commonArgs = [a];
    const args = flag ? commonArgs : [...commonArgs, b];
    this.exec(...args);
  }
}`;
    expect(typed(source)).toBe(
      'class Runner { exec(a: string, b?: number | null | undefined): void { const commonArgs = [a] as const; const args: readonly [...typeof commonArgs, (typeof b)?] = flag ? commonArgs : [...commonArgs, b]; this.exec(...args); } }',
    );
  });

  it('types unannotated catch variables as any in Flow files', () => {
    const source = `// @flow
try {
  work();
} catch (error) {
  log(error.message);
}`;
    expect(typed(source)).toBe(
      'try { work(); } catch (error: any) { log(error.message); }',
    );
  });

  it('types a Flow Promise executor that never calls resolve as Promise<never>', () => {
    const source = `// @flow
const neverResolving = new Promise((resolve, reject) => {
  save(reject);
});`;
    expect(typed(source)).toBe(
      'const neverResolving = new Promise<never>((resolve, reject) => { save(reject); });',
    );
  });

  it('uses InstanceType<typeof X> when a Flow file types a value-imported constructor', () => {
    const source = `// @flow
import { Emitter } from './emitter';
class Manager {
  emitter: Emitter;
  constructor() {
    this.emitter = new Emitter();
  }
}`;
    expect(typed(source)).toBe(
      "import { Emitter } from './emitter'; class Manager { emitter: InstanceType<typeof Emitter>; constructor() { this.emitter = new Emitter(); } }",
    );
  });

  it('types a field assigned a method result of a value-imported constructor via ReturnType', () => {
    const source = `// @flow
import { Emitter } from './emitter';
class Manager {
  emitter: Emitter;
  sub: ?Emitter;
  constructor() {
    this.emitter = new Emitter();
  }
  start() {
    this.sub = this.emitter.addListener('ev', () => {});
  }
}`;
    expect(typed(source)).toBe(
      "import { Emitter } from './emitter'; class Manager { emitter: InstanceType<typeof Emitter>; sub: ReturnType<InstanceType<typeof Emitter>['addListener']> | null | undefined; constructor() { this.emitter = new Emitter(); } start() { this.sub = this.emitter.addListener('ev', () => {}); } }",
    );
  });
});
