import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.solid])(
  'Flow helpers on %s',
  target => {
    it('infers a nullable module cache populated by an untyped import', async () => {
      const port = portSource(
        `flow-null-cache-${target}`,
        {
          'native.js': `let calls = 0;
        export function getNative() { return {getConstants: () => ({calls: ++calls})}; }`,
          'index.js': `// @flow
        import {getNative} from './native';
        let constants = null;
        function getConstants() {
          if (constants == null) constants = getNative().getConstants();
          return constants;
        }
        export function readCalls(): number { return getConstants().calls; }
      `,
        },
        target,
      );
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      expect(result.readCalls()).toBe(1);
      expect(result.readCalls()).toBe(1);
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('reports a missing property on a cached JavaScript result', () => {
      const port = portSource(
        `flow-null-cache-property-${target}`,
        {
          'native.js': `export function open() { return {load: () => ({count: 1})}; }`,
          'index.js': `// @flow
        import {open} from './native';
        let value = null;
        export function read(): number {
          if (value == null) value = open().load();
          return value.missing;
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual([
        expect.stringContaining("Property 'missing' does not exist"),
      ]);
    });

    it('collects dynamic keys from an untyped object into an initially empty object', async () => {
      const port = portSource(
        `flow-dynamic-object-${target}`,
        {
          'index.js': `// @flow
        export function normalize(space: Object): Object {
          const numbers = {};
          for (const key of Object.keys(space)) numbers[key] = Number(space[key]);
          if ('internal_free' in numbers && !('free' in numbers)) {
            return { free: numbers.internal_free, total: numbers.internal_total, ...numbers };
          }
          return numbers;
        }
      `,
        },
        target,
      );
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      expect(
        result.normalize({ internal_free: '12', internal_total: '30' }),
      ).toEqual({
        free: 12,
        total: 30,
        internal_free: 12,
        internal_total: 30,
      });
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('uses the literal keys of a Flow object in an Object.keys loop', async () => {
      const port = portSource(
        `flow-object-keys-${target}`,
        {
          'index.js': `// @flow
        const names = {old: 'new', legacy: 'modern'};
        export function normalize(options: Object): Array<string> {
          const values = [];
          for (const key of Object.keys(names)) {
            if (key in options) values.push(names[key]);
          }
          return values;
        }
      `,
        },
        target,
      );
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      expect(result.normalize({ old: true, unrelated: true })).toEqual(['new']);
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('infers an array populated by a nested Flow function', async () => {
      const port = portSource(
        `flow-nested-array-${target}`,
        {
          'index.js': `// @flow
        export function decode(input: Array<number>): string {
          const units = [];
          const push = (code: number) => { units.push(code); };
          for (const code of input) push(code);
          return String.fromCharCode(...units);
        }
      `,
        },
        target,
      );
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      expect(result.decode([65, 66])).toBe('AB');
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('infers an array populated with numeric bitwise expressions in a nested function', async () => {
      const port = portSource(
        `flow-nested-literals-${target}`,
        {
          'index.js': `// @flow
        export function decode(): string {
          const units = [];
          const push = (code) => {
            if (code >= 0x10000) {
              code -= 0x10000;
              units.push(0xd800 + (code >> 10), 0xdc00 + (code & 0x3ff));
            } else {
              units.push(code);
            }
          };
          push(65);
          push(66);
          return String.fromCharCode.apply(null, units);
        }
      `,
        },
        target,
      );
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      expect(result.decode()).toBe('AB');
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('reports incompatible values in an array populated by a nested function', () => {
      const port = portSource(
        `flow-nested-array-conflict-${target}`,
        {
          'index.js': `// @flow
        export function decode(input: Array<number>): string {
          const units = [];
          const push = (code: number) => { units.push(code); };
          for (const code of input) push(code);
          units.push('bad');
          return String.fromCharCode(...units);
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual([
        expect.stringContaining(
          "Argument of type 'string' is not assignable to parameter of type 'number'",
        ),
      ]);
    });

    it('reports arbitrary string access to a Flow object without an indexer', () => {
      const port = portSource(
        `flow-object-arbitrary-key-${target}`,
        {
          'index.js': `// @flow
        const names = {old: 'new', legacy: 'modern'};
        export function read(key: string): string { return names[key]; }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual(
        expect.arrayContaining([expect.stringContaining('No index signature')]),
      );
    });

    it('reports unguarded reads from an initially empty Flow object', () => {
      const port = portSource(
        `flow-empty-object-read-${target}`,
        {
          'index.js': `// @flow
        export function read(space: Object): number {
          const numbers = {};
          for (const key of Object.keys(space)) numbers[key] = Number(space[key]);
          return numbers.internal_total;
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual(
        expect.arrayContaining([
          expect.stringContaining("Property 'internal_total' does not exist"),
        ]),
      );
    });

    it('reports missing properties in the negative branch of an in check', () => {
      const port = portSource(
        `flow-empty-object-negative-${target}`,
        {
          'index.js': `// @flow
        export function read(): number {
          const numbers = {};
          if (!('known' in numbers)) return numbers.missing;
          return 0;
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual(
        expect.arrayContaining([
          expect.stringContaining("Property 'missing' does not exist"),
        ]),
      );
    });

    it('reports typed dynamic writes to an empty Flow object', () => {
      const port = portSource(
        `flow-empty-object-typed-key-${target}`,
        {
          'index.js': `// @flow
        export function write(key: string): void {
          const numbers = {};
          numbers[key] = 1;
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual(
        expect.arrayContaining([expect.stringContaining('No index signature')]),
      );
    });

    it('reports writes to a missing literal key in an empty Flow object', () => {
      const port = portSource(
        `flow-empty-object-literal-${target}`,
        {
          'index.js': `// @flow
        export function write(): void {
          const numbers = {};
          numbers['missing'] = 1;
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual(
        expect.arrayContaining([
          expect.stringContaining("Property 'missing' does not exist"),
        ]),
      );
    });

    it('forwards Flow any rest arguments to fixed parameters', async () => {
      const port = portSource(
        `flow-any-spread-${target}`,
        {
          'index.js': `// @flow
        const events: Array<string> = [];
        const client = {
          prefix: 'client',
          request(options: {}, method: string, url: string): string {
            events.push(this.prefix);
            return this.prefix + ':' + method + ':' + url + ':' + arguments.length;
          },
        };
        export function fetch(...args: any): string {
          events.push('before');
          const result = client.request((events.push('options'), {}), ...args);
          return result + ':' + events.join(',');
        }
      `,
        },
        target,
      );
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      expect(result.fetch('GET', '/items')).toBe(
        'client:GET:/items:3:before,options,client',
      );
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('forwards any rest arguments after an optional parameter', async () => {
      const port = portSource(
        `flow-any-spread-optional-${target}`,
        {
          'index.js': `// @flow
        function request(method?: string): string { return String(method); }
        export function fetch(...args: any): string {
          return request('GET', ...args);
        }
      `,
        },
        target,
      );
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      expect(result.fetch()).toBe('GET');
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('forwards any rest arguments into a rest parameter', async () => {
      const port = portSource(
        `flow-any-spread-rest-${target}`,
        {
          'index.js': `// @flow
        function request(...values: Array<string>): string { return values.join(','); }
        export function fetch(...args: any): string {
          return request('GET', ...args);
        }
      `,
        },
        target,
      );
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      expect(result.fetch('item')).toBe('GET,item');
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('preserves the result of a generic call with an any spread', async () => {
      const port = portSource(
        `flow-any-spread-generic-${target}`,
        {
          'index.js': `// @flow
        function first<T>(value: T): T { return value; }
        export function fetch(...args: any): string {
          return first(...args);
        }
      `,
        },
        target,
      );
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      expect(result.fetch('GET')).toBe('GET');
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('keeps the first overload result for a Flow any spread', async () => {
      const port = portSource(
        `flow-any-spread-overload-${target}`,
        {
          'index.js': `// @flow
        const identity: ((value: string) => string) & ((value: number) => number) =
          (value: any): any => value;
        export function fetch(...args: any): string {
          return identity(...args);
        }
      `,
        },
        target,
      );
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      expect(result.fetch('GET')).toBe('GET');
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('checks fixed arguments before a Flow any spread', () => {
      const port = portSource(
        `flow-any-spread-fixed-${target}`,
        {
          'index.js': `// @flow
        function request(method: string, url: string): void {}
        export function fetch(...args: any): void {
          request(42, ...args);
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual(
        expect.arrayContaining([
          expect.stringContaining(
            "Argument of type 'number' is not assignable to parameter of type 'string'",
          ),
        ]),
      );
    });

    it('reports incompatible typed rest arguments', () => {
      const port = portSource(
        `flow-typed-spread-${target}`,
        {
          'index.js': `// @flow
        function request(options: {}, method: string, url: string): void {}
        export function fetch(...args: Array<number>): void {
          request({}, ...args);
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).not.toEqual([]);
    });

    it('keeps the contextual type of a Flow arrow parameter', () => {
      const port = portSource(
        `flow-contextual-helper-${target}`,
        {
          'index.js': `// @flow
        const upper: (value: string) => string = value => {
          // @ts-expect-error - string has no such method
          value.nonexistent();
          return value.toUpperCase();
        };
        export const run = () => upper('hello');
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('keeps the contextual type of an event callback passed to a typed emitter', () => {
      const port = portSource(
        `flow-typed-event-${target}`,
        {
          'index.js': `// @flow
        function addListener(listener: (event: { detail: string }) => void): void {
          listener({ detail: 'data' });
        }
        export function listen(): void {
          const subscribe = addListener;
          subscribe(event => {
            // @ts-expect-error - the event has no missing property
            event.missing();
            event.detail.toUpperCase();
          });
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('keeps JSDoc types from an imported JavaScript emitter', () => {
      const port = portSource(
        `flow-jsdoc-event-${target}`,
        {
          'emitter.js': `/** @param {(event: {detail: string}) => void} listener */
        export function addListener(listener) { listener({ detail: 'data' }); }`,
          'index.js': `// @flow
        import { addListener } from './emitter';
        export function listen(): void {
          addListener(event => {
            // @ts-expect-error - the event has no missing property
            event.missing();
            event.detail.toUpperCase();
          });
        }`,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('accepts an event callback passed to an untyped JavaScript emitter', async () => {
      const port = portSource(
        `flow-untyped-event-${target}`,
        {
          'emitter.js': `export function getEmitter() {
        return { addListener: (name, listener) => listener({ detail: name }) };
      }`,
          'index.js': `// @flow
        import { getEmitter } from './emitter';
        export function listen(): string {
          let result = '';
          getEmitter().addListener('data', event => { result = event.detail; });
          return result;
        }
      `,
        },
        target,
      );
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      expect(result.listen()).toBe('data');
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('accepts callbacks on an emitter obtained from an untyped import', async () => {
      const port = portSource(
        `flow-local-emitter-${target}`,
        {
          'emitter.js': `export function getEmitter() {
        return { addListener: (name, listener) => listener({ detail: name }) };
      }`,
          'index.js': `// @flow
        import { getEmitter } from './emitter';
        export function run(): string {
          const emitter = getEmitter();
          let result = '';
          emitter.addListener('data', event => { result = event.detail; });
          return result;
        }
      `,
        },
        target,
      );
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      expect(result.run()).toBe('data');
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('resolves emitter aliases in their declaration scope', () => {
      const port = portSource(
        `flow-emitter-shadow-${target}`,
        {
          'emitter.js': `export function getEmitter() { return {}; }`,
          'index.js': `// @flow
        import { getEmitter } from './emitter';
        const emitter: { addListener: (name: string, callback: (event: {detail: string}) => void) => void } = {
          addListener(name, callback) { callback({ detail: name }); },
        };
        const alias = emitter;
        export function listen(): void {
          const emitter = getEmitter();
          alias.addListener('data', event => {
            // @ts-expect-error - the event has no missing property
            event.missing();
            event.detail.toUpperCase();
          });
          void emitter;
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('reports unannotated local listener parameters', async () => {
      const port = portSource(
        `flow-local-event-${target}`,
        {
          'emitter.js': `export function getEmitter() {
        return { addListener: (name, listener) => listener({ detail: name }) };
      }`,
          'index.js': `// @flow
        import { getEmitter } from './emitter';
        export function run(): string {
          const emitter = getEmitter();
          let result = '';
          function listen(name, handler) {
            emitter.addListener(name, event => handler(event));
          }
          listen('data', event => { result = event.detail; });
          return result;
        }
      `,
        },
        target,
      );
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      expect(result.run()).toBe('data');
      const diagnostics = typecheckPort(port.outDir, target);
      expect(diagnostics).toEqual(
        expect.arrayContaining([
          "index.ts: Parameter 'name' implicitly has an 'any' type.",
          "index.ts: Parameter 'handler' implicitly has an 'any' type.",
        ]),
      );
      expect(diagnostics).not.toContain(
        "index.ts: Parameter 'event' implicitly has an 'any' type.",
      );
    });

    it('accepts a Flow Promise without an explicit result type', async () => {
      const port = portSource(
        `flow-bare-promise-${target}`,
        {
          'index.js': `// @flow
        export function fetch(): Promise { return Promise.resolve('ok'); }
        export function inspect() {
          fetch().then(value => {
            // @ts-expect-error - an unspecified result cannot be used without narrowing
            value.missing();
          });
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual([]);
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      expect(await result.fetch()).toBe('ok');
    });

    it('preserves a local type named Promise', () => {
      const port = portSource(
        `flow-shadowed-promise-${target}`,
        {
          'index.js': `// @flow
        type Promise = string;
        export const message: Promise = 'ok';
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('preserves unannotated helper parameters when converting a Flow module', async () => {
      const port = portSource(
        `flow-untyped-helper-${target}`,
        {
          'index.js': `// @flow
        const old = (name, target, fn) => fn(name, target);
        export const run = () => old('first', 'second', (a: string, b: string) => a + b);
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual([]);
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      expect(result.run()).toBe('firstsecond');
    });

    it('keeps Flow Function wrappers callable and assignable to declared signatures', async () => {
      const port = portSource(
        `flow-function-wrapper-${target}`,
        {
          'wrap.js': `// @flow
        export function wrap(prefix: string, fn: Function): Function {
          return (...args: any) => prefix + ':' + fn(...args);
        }
      `,
          'index.js': `// @flow
        import { wrap } from './wrap';
        const format = wrap('tag', (value: string) => value.toUpperCase());
        export default { format };
      `,
          'index.d.ts': `export interface Api {
        format(value: string): string;
      }
      declare const api: Api;
      export default api;`,
        },
        target,
      );
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      expect(result.default.format('ok')).toBe('tag:OK');
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('rejects non-function values assigned to Flow Function', () => {
      const port = portSource(
        `flow-function-non-callable-${target}`,
        {
          'index.js': `// @flow
        export const broken: Function = 42;
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual([
        expect.stringContaining(
          "Type 'number' is not assignable to type '(...args: any[]) => any'",
        ),
      ]);
    });

    it('accepts callback parameters on methods of a Flow Object parameter', async () => {
      const port = portSource(
        `flow-object-method-callback-${target}`,
        {
          'index.js': `// @flow
        export function normalize(options: Object): Object {
          if (!Array.isArray(options.hosts)) return options;
          return {
            ...options,
            hosts: options.hosts.map((host) => typeof host === 'string' ? host.toLowerCase() : host),
          };
        }
      `,
        },
        target,
      );
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      expect(result.normalize({ hosts: ['EXAMPLE.COM', 42] })).toEqual({
        hosts: ['example.com', 42],
      });
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });
  },
);
