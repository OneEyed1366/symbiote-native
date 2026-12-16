// An Angular input is a member of the props type, seen through TypeScript's wrappers
import { parse } from '@babel/parser';
import { describe, expect, it } from 'vitest';
import { babelTypes as t } from '../../source-graph';
import { inputsOf } from './prop-names';

function inputsOfAlias(source: string) {
  const ast = parse(source, { sourceType: 'module', plugins: ['typescript'] });
  const [alias] = ast.program.body;
  if (!t.isTSTypeAliasDeclaration(alias))
    throw new Error('the source is no type alias');
  const readFile = () => {
    throw new Error('the type names no other file');
  };
  return inputsOf(alias.typeAnnotation, { file: 'props.ts', readFile });
}

describe('the inputs of a props type', () => {
  it('read through Readonly as the members it wraps', () => {
    expect(
      inputsOfAlias('type P = Readonly<{ a: string; b?: number }>;'),
    ).toEqual([
      { name: 'a', isRequired: true },
      { name: 'b', isRequired: false },
    ]);
  });

  it('read through Readonly around an intersection', () => {
    expect(
      inputsOfAlias('type P = Readonly<{ a: string } & { b: number }>;'),
    ).toEqual([
      { name: 'a', isRequired: true },
      { name: 'b', isRequired: true },
    ]);
  });

  it('read through Partial as optional members', () => {
    expect(inputsOfAlias('type P = Partial<{ a: string }>;')).toEqual([
      { name: 'a', isRequired: false },
    ]);
  });

  it('read through Required as required members', () => {
    expect(inputsOfAlias('type P = Required<{ a?: string }>;')).toEqual([
      { name: 'a', isRequired: true },
    ]);
  });

  it('read through Omit without the member it names', () => {
    expect(
      inputsOfAlias("type P = Omit<{ a: string; b: number }, 'b'>;"),
    ).toEqual([{ name: 'a', isRequired: true }]);
  });

  it('read through Omit without every member of a union of names', () => {
    expect(
      inputsOfAlias(
        "type P = Omit<{ a: string; b: number; c: number }, 'a' | 'c'>;",
      ),
    ).toEqual([{ name: 'b', isRequired: true }]);
  });

  it('read through Omit without the members of the object the keys come from', () => {
    expect(
      inputsOfAlias(
        'type P = Omit<{ a: string; b: number }, keyof { a: string }>;',
      ),
    ).toEqual([{ name: 'b', isRequired: true }]);
  });

  it('read through Pick as only the members it names', () => {
    expect(
      inputsOfAlias("type P = Pick<{ a: string; b: number }, 'b'>;"),
    ).toEqual([{ name: 'b', isRequired: true }]);
  });

  it.each([
    'react-native',
    'react-native/Libraries/Components/View/ViewPropTypes',
  ])(
    'leave out the view props that %s names, the element has them already',
    module => {
      const source = `import type { ViewProps } from '${module}';\ntype P = ViewProps & { a: string };`;
      const file = parse(source, {
        sourceType: 'module',
        plugins: ['typescript'],
      });
      const [, alias] = file.program.body;
      if (!t.isTSTypeAliasDeclaration(alias))
        throw new Error('the source is no type alias');
      const inputs = inputsOf(alias.typeAnnotation, {
        file: 'props.ts',
        readFile: () => file,
      });

      expect(inputs).toEqual([{ name: 'a', isRequired: true }]);
    },
  );

  it('list the responder handlers that react-native names, which a class takes as inputs', () => {
    const source =
      "import type { GestureResponderHandlers } from 'react-native';\ntype P = GestureResponderHandlers & { a: string };";
    const file = parse(source, {
      sourceType: 'module',
      plugins: ['typescript'],
    });
    const [, alias] = file.program.body;
    if (!t.isTSTypeAliasDeclaration(alias))
      throw new Error('the source is no type alias');
    const names = inputsOf(alias.typeAnnotation, {
      file: 'props.ts',
      readFile: () => file,
    }).map(each => each.name);

    expect(names).toEqual(
      expect.arrayContaining([
        'a',
        'onResponderGrant',
        'onStartShouldSetResponder',
      ]),
    );
    expect(names).toHaveLength(13);
  });

  it('refuse Omit of keys that no name can be read from', () => {
    expect(() => inputsOfAlias('type P = Omit<{ a: string }, Keys>;')).toThrow(
      'Omit',
    );
  });
});
