import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

it.each(Object.values(PORT_TARGET))(
  'checks a readonly conditional field against its declaration on %s',
  target => {
    const { outDir } = portSource(
      `public-conditional-${target}`,
      {
        'index.js': "export { default as Response } from './response';",
        'index.d.ts':
          'export declare class Response { readonly url: string | undefined; readonly invalid: string | undefined }',
        'response.js': [
          '// @flow',
          'export default class Response {',
          '  url: ?string;',
          '  invalid: ?string;',
          '  constructor(paths: Array<string>) {',
          '    this.url = paths.length ? paths[paths.length - 1] : undefined;',
          '    this.invalid = paths.length ? paths[0] : null;',
          '  }',
          '}',
        ].join('\n'),
      },
      target,
    );
    writeFileSync(
      join(outDir, 'consumer.ts'),
      [
        "import { Response } from './index';",
        'declare const response: Response;',
        'export const url: string | undefined = response.url;',
      ].join('\n'),
    );
    expect(typecheckPort(outDir, target)).toEqual([
      expect.stringMatching(/response.ts.*null/),
    ]);
  },
);

it('preserves a public error discriminant after instanceof only when the constructor sets it', () => {
  const target = PORT_TARGET.vueSfc;
  const { outDir } = portSource(
    'public-error-discriminant',
    {
      'index.js': "export { default as Failure } from './error';",
      'index.d.ts':
        "export declare class Failure extends Error { code: 'STOP'; reason: 'retry' }",
      'error.js': [
        '// @flow',
        'class RequestError extends Error {',
        '  code: string;',
        '  reason: string;',
        '  constructor(message) {',
        '    super(message);',
        "    this.code = 'STOP';",
        "    this.reason = 'abort';",
        '  }',
        '}',
        'export default RequestError;',
      ].join('\n'),
    },
    target,
  );
  writeFileSync(
    join(outDir, 'consumer.ts'),
    [
      "import { Failure } from './index';",
      'declare const error: unknown;',
      'if (error instanceof Failure) {',
      "  const code: 'STOP' = error.code;",
      "  const reason: 'retry' = error.reason;",
      '  void code; void reason;',
      '}',
    ].join('\n'),
  );
  expect(typecheckPort(outDir, target)).toEqual([
    expect.stringMatching(/consumer.ts.*retry/),
  ]);
});

it('preserves an inherited Error name initialized from a const literal', () => {
  const target = PORT_TARGET.vueSfc;
  const { outDir } = portSource(
    'public-inherited-error-name',
    {
      'index.js': "export { default as CanceledError } from './error';",
      'index.d.ts':
        "export declare class CanceledError extends Error { name: 'MyCanceledError'; code: 'ECANCELED' }",
      'error.js': [
        '// @flow',
        "const ERROR_NAME = 'MyCanceledError';",
        'class CanceledError extends Error {',
        '  code: string;',
        '  constructor(message) {',
        '    super(message);',
        '    this.name = ERROR_NAME;',
        "    this.code = 'ECANCELED';",
        '  }',
        '}',
        'export default CanceledError;',
      ].join('\n'),
    },
    target,
  );
  writeFileSync(
    join(outDir, 'consumer.ts'),
    [
      "import { CanceledError } from './index';",
      'declare const error: unknown;',
      'if (error instanceof CanceledError) {',
      "  const name: 'MyCanceledError' = error.name;",
      "  const code: 'ECANCELED' = error.code;",
      '  void name; void code;',
      '}',
    ].join('\n'),
  );
  expect(typecheckPort(outDir, target)).toEqual([]);
});

it.each([
  [
    'mutable binding',
    "let ERROR_NAME = 'MyCanceledError';",
    'constructor(message) { super(message); this.name = ERROR_NAME; }',
  ],
  [
    'mismatched const literal',
    "const ERROR_NAME = 'OtherError';",
    'constructor(message) { super(message); this.name = ERROR_NAME; }',
  ],
  [
    'shadowed parameter',
    "export const ERROR_NAME = 'MyCanceledError';",
    'constructor(ERROR_NAME: string) { super(ERROR_NAME); this.name = ERROR_NAME; }',
  ],
])(
  'does not narrow an inherited Error name from a %s',
  (_label, binding, ctor) => {
    const target = PORT_TARGET.vueSfc;
    const { outDir } = portSource(
      `public-inherited-error-name-${_label.replace(/\s+/g, '-')}`,
      {
        'index.js': "export { default as CanceledError } from './error';",
        'index.d.ts':
          "export declare class CanceledError extends Error { name: 'MyCanceledError' }",
        'error.js': [
          '// @flow',
          binding,
          'class CanceledError extends Error {',
          `  ${ctor}`,
          '}',
          'export default CanceledError;',
        ].join('\n'),
      },
      target,
    );
    writeFileSync(
      join(outDir, 'consumer.ts'),
      [
        "import { CanceledError } from './index';",
        'declare const error: unknown;',
        'if (error instanceof CanceledError) {',
        "  const name: 'MyCanceledError' = error.name;",
        '  void name;',
        '}',
      ].join('\n'),
    );
    expect(typecheckPort(outDir, target)).toEqual([
      expect.stringMatching(/consumer\.ts.*MyCanceledError/),
    ]);
  },
);
