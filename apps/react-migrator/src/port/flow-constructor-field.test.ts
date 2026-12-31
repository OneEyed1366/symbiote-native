import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.solid])(
  'Flow constructor fields on %s',
  target => {
    it('preserves an asynchronous stream method exposed by declarations', async () => {
      const port = portSource(
        `flow-stream-method-${target}`,
        {
          'stream.js': 'export const read = value => Promise.resolve(value);',
          'index.js':
            "import { Response } from './response'; export { Response } from './response'; export function fetch() { return Promise.resolve(new Response()); }",
          'response.js': `// @flow
        import { read } from './stream';
        export class Response {
          readStream: (encoding: string) => string | null;
          constructor() {
            this.readStream = (encoding: string): Promise<string> => read(encoding);
          }
        }
      `,
          'index.d.ts': `export declare class Response {
        readStream(encoding: string): Promise<string>;
      }
      export declare function fetch(): Promise<Response>;`,
        },
        target,
      );
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      const response = await result.fetch();
      await expect(response.readStream('utf8')).resolves.toBe('utf8');
      writeFileSync(
        join(port.outDir, 'consumer.ts'),
        "import { fetch, type Response } from './index'; export const typed: Promise<Response> = fetch(); export const stream: Promise<string> = fetch().then(response => response.readStream('utf8'));",
      );
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('reports when the public response type disagrees with the implementation', () => {
      const port = portSource(
        `flow-public-mismatch-${target}`,
        {
          'index.js':
            "import { Response } from './response'; export { Response } from './response'; export function fetch() { return Promise.resolve(new Response()); }",
          'response.js': `// @flow
        export class Response {
          readStream: (encoding: string) => string | null;
          constructor() {
            this.readStream = (encoding: string): Promise<string> => Promise.resolve(encoding);
          }
        }
      `,
          'index.d.ts': `export declare class Response {
        readStream(encoding: string): Promise<number>;
      }
      export declare function fetch(): Promise<Response>;`,
        },
        target,
      );
      writeFileSync(
        join(port.outDir, 'consumer.ts'),
        "import { fetch, type Response } from './index'; export const typed: Promise<Response> = fetch();",
      );
      expect(typecheckPort(port.outDir, target)).toEqual(
        expect.arrayContaining([expect.stringContaining('Promise<number>')]),
      );
    });

    it('retains an encoding outside the declared field union and reports the mismatch', async () => {
      const port = portSource(
        `flow-stream-encoding-${target}`,
        {
          'index.js': "export { Stream } from './stream';",
          'stream.js': `// @flow
        export class Stream {
          encoding: 'utf8' | 'ascii' | 'base64';
          constructor(encoding: string) { this.encoding = encoding || 'utf8'; }
        }
      `,
        },
        target,
      );
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      expect(new result.Stream('other').encoding).toBe('other');
      expect(typecheckPort(port.outDir, target)).toEqual(
        expect.arrayContaining([
          expect.stringContaining("Type 'string' is not assignable"),
        ]),
      );
    });

    it('retains nullable stream fields when the public declaration excludes null', async () => {
      const port = portSource(
        `flow-nullable-stream-${target}`,
        {
          'index.js': "export { Response } from './response';",
          'response.js': `// @flow
        import { Stream } from './stream';
        export class Response {
          readStream: () => Stream | null;
          constructor() { this.readStream = (): Promise<Stream> => Promise.resolve(new Stream(null)); }
        }
      `,
          'stream.js': `// @flow
        export class Stream {
          bufferSize: ?number;
          constructor(size: ?number) { this.bufferSize = size; }
        }
      `,
          'index.d.ts': `export declare class Stream { bufferSize?: number; }
        export declare class Response { readStream(): Promise<Stream>; }`,
        },
        target,
      );
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      const stream = await new result.Response().readStream();
      expect(stream.bufferSize).toBeNull();
      expect(typecheckPort(port.outDir, target)).toEqual(
        expect.arrayContaining([expect.stringContaining('null')]),
      );
    });

    it('reports an incompatible constructor assignment without a public declaration', () => {
      const port = portSource(
        `flow-incompatible-field-${target}`,
        {
          'stream.js': 'export const read = value => Promise.resolve(value);',
          'index.js': "export { Response } from './response';",
          'response.js': `// @flow
        import { read } from './stream';
        export class Response {
          readStream: (encoding: string) => string | null;
          constructor() {
            this.readStream = (encoding: string): Promise<string> => read(encoding);
          }
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual(
        expect.arrayContaining([
          expect.stringContaining('is not assignable to type'),
        ]),
      );
    });

    it('preserves an optional parameter before a required constructor parameter', async () => {
      const port = portSource(
        `flow-optional-before-required-${target}`,
        {
          'index.js': "export { Stream } from './stream';",
          'stream.js': `// @flow
        export class Stream {
          bufferSize: ?number;
          tick: number;
          constructor(bufferSize?: ?number, tick: number) {
            this.bufferSize = bufferSize;
            this.tick = tick;
          }
        }
      `,
        },
        target,
      );
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      expect(new result.Stream(undefined, 10).tick).toBe(10);
      expect(new result.Stream(null, 10).bufferSize).toBeNull();
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('preserves a nullable callback initialized by a Flow constructor', async () => {
      const port = portSource(
        `flow-nullable-callback-${target}`,
        {
          'index.js': "export { Stream } from './stream';",
          'stream.js': `// @flow
        export class Stream {
          constructor() { this._onData = null; }
          onData(fn: (chunk: string) => void) { this._onData = fn; }
          emit(chunk: string) { if (this._onData) this._onData(chunk); }
        }
      `,
        },
        target,
      );
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      const received: string[] = [];
      const stream = new result.Stream();
      stream.emit('ignored');
      stream.onData((value: string) => received.push(value));
      stream.emit('data');
      expect(received).toEqual(['data']);
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('keeps synthesized nullable callback fields optional against public declarations', async () => {
      const port = portSource(
        `flow-nullable-callback-public-${target}`,
        {
          'index.js': "export { default as Stream } from './stream';",
          'stream.js': `// @flow
        export default class Stream {
          closed: boolean;
          constructor() {
            this.closed = false;
            this._onData = null;
            this._onEnd = null;
            this._onError = null;
          }
          onData(fn: () => void) { this._onData = fn; }
          onEnd(fn) { this._onEnd = fn; }
          onError(fn) { this._onError = fn; }
          emitEnd() { if (this._onEnd) this._onEnd(); }
        }
      `,
          'index.d.ts': `export declare class Stream {
          closed: boolean;
          onData(fn: () => void): void;
          onEnd(fn: () => void): void;
          onError(fn: (err: Error) => void): void;
          emitEnd(): void;
        }`,
        },
        target,
      );
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      const stream = new result.Stream();
      let ended = false;
      stream.onEnd(() => {
        ended = true;
      });
      stream.emitEnd();
      expect(ended).toBe(true);
      writeFileSync(
        join(port.outDir, 'consumer.ts'),
        "import type Stream from './stream';\nimport type { Stream as PublicStream } from './index.public-types';\nexport const fromPublic = (value: PublicStream): Stream => value;\n",
      );
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('preserves a nullable callback assigned an untyped Flow parameter', async () => {
      const port = portSource(
        `flow-untyped-callback-${target}`,
        {
          'index.js': "export { Stream } from './stream';",
          'stream.js': `// @flow
        export class Stream {
          constructor() { this._onEnd = null; }
          onEnd(fn) { this._onEnd = fn; }
          emit(value: string) { if (this._onEnd) this._onEnd(value); }
        }
      `,
        },
        target,
      );
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      const stream = new result.Stream();
      const calls: string[] = [];
      stream.emit('before');
      stream.onEnd((value: string) => calls.push(value));
      stream.emit('after');
      expect(calls).toEqual(['after']);
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('types a module-level Flow session registry from its array value annotations', async () => {
      const port = portSource(
        `flow-session-registry-${target}`,
        {
          'index.js': "export { Session } from './session';",
          'session.js': `// @flow
        let sessions = {};
        export class Session {
          name: string;
          static getSession(name: string): any { return sessions[name]; }
          static setSession(name: string, val: any) { sessions[name] = val; }
          static removeSession(name: string) { delete sessions[name]; }
          constructor(name: string, list: Array<string>) {
            this.name = name;
            if (!sessions[name]) {
              if (Array.isArray(list)) sessions[name] = list;
              else sessions[name] = [];
            }
          }
          add(path: string) { sessions[this.name].push(path); return this; }
          remove(path: string) {
            let list = sessions[this.name];
            for (let i = 0; i < list.length; i++) {
              if (list[i] === path) { sessions[this.name].splice(i, 1); break; }
            }
            return this;
          }
          list(): Array<string> { return sessions[this.name]; }
          dispose() { delete sessions[this.name]; }
        }
      `,
        },
        target,
      );
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      const session = new result.Session('one', ['a.txt']);
      session.add('b.txt');
      session.remove('a.txt');
      expect(session.list()).toEqual(['b.txt']);
      expect(result.Session.getSession('one')).toEqual(['b.txt']);
      session.dispose();
      expect(result.Session.getSession('one')).toBeUndefined();
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('reports incompatible element pushes into an inferred Flow session registry', () => {
      const port = portSource(
        `flow-session-registry-bad-push-${target}`,
        {
          'index.js': "export { Session } from './session';",
          'session.js': `// @flow
        let sessions = {};
        export class Session {
          name: string;
          constructor(name: string) { this.name = name; sessions[name] = []; }
          add(path: number) { sessions[this.name].push(path); }
          list(): Array<string> { return sessions[this.name]; }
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

    it('keeps reporting a Flow session registry when value types conflict', () => {
      const port = portSource(
        `flow-session-registry-conflict-${target}`,
        {
          'index.js': "export { Session } from './session';",
          'session.js': `// @flow
        let sessions = {};
        export class Session {
          name: string;
          constructor(name: string, list: Array<number>) { this.name = name; sessions[name] = list; }
          list(): Array<string> { return sessions[this.name]; }
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual(
        expect.arrayContaining([expect.stringContaining('No index signature')]),
      );
    });

    it('preserves a returned promise referenced inside its callback', async () => {
      const port = portSource(
        `flow-returned-promise-${target}`,
        {
          'index.js': "export { Stream } from './stream';",
          'stream.js': `// @flow
        export class Stream {
          open(): Promise<void> {
            let finished;
            finished = new Promise(resolve => {
              Promise.resolve().then(() => { finished.catch(() => {}); resolve(); });
            });
            return finished;
          }
        }
      `,
        },
        target,
      );
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      await expect(new result.Stream().open()).resolves.toBeUndefined();
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('reports a returned promise resolved with an incompatible value', () => {
      const port = portSource(
        `flow-invalid-returned-promise-${target}`,
        {
          'index.js': "export { Stream } from './stream';",
          'stream.js': `// @flow
        export class Stream {
          open(): Promise<void> {
            let finished;
            finished = new Promise(resolve => { resolve('unexpected'); });
            return finished;
          }
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual(
        expect.arrayContaining([expect.stringContaining('not assignable')]),
      );
    });

    it('preserves a string field initialized by a Flow constructor', async () => {
      const port = portSource(
        `flow-constructor-string-${target}`,
        {
          'index.js': "export { Stream } from './stream';",
          'stream.js': `// @flow
        export class Stream {
          constructor() { this.streamId = 'stream' + String(1); }
        }
      `,
        },
        target,
      );
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      expect(new result.Stream().streamId).toBe('stream1');
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('preserves an unannotated Flow error constructor', async () => {
      const port = portSource(
        `flow-error-constructor-${target}`,
        {
          'index.js': `// @flow
        export class CanceledError extends Error {
          constructor(message) {
            super(message);
            this.name = 'CanceledError';
          }
        }
        export function makeError(): string {
          return new CanceledError('canceled').message;
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual([]);
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      expect(result.makeError()).toBe('canceled');
    });

    it('normalizes response headers in an indexed object', async () => {
      const port = portSource(
        `flow-response-headers-${target}`,
        {
          'index.js': `// @flow
        export class Response {
          headers: { [name: string]: string };
          constructor(headers: { [name: string]: string }) {
            this.headers = Object.keys(headers).reduce((result, name) => {
              result[name.toLowerCase()] = headers[name];
              return result;
            }, {});
          }
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual([]);
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      expect(
        new result.Response({ 'Content-Type': 'text/plain' }).headers,
      ).toEqual({ 'content-type': 'text/plain' });
    });

    it('preserves a method assigned in the constructor', async () => {
      const port = portSource(
        `flow-constructor-field-${target}`,
        {
          'index.js': `// @flow
        type Info = { status: number };
        export class Response {
          respInfo: Info;
          constructor(info: Info) {
            this.respInfo = info;
            this.info = (): Info => this.respInfo;
          }
        }
        export function status(): number { return new Response({status: 200}).info().status; }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual([]);
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      expect(result.status()).toBe(200);
    });

    it('types properties attached to a Flow Promise without widening', async () => {
      const port = portSource(
        `flow-promise-expando-${target}`,
        {
          'index.js': `// @flow
        export function start(taskId: string): Promise {
          const promise = new Promise(resolve => {
            Promise.resolve().then(() => {
              if (promise.onData) promise.onData('ok');
              resolve('ok');
            });
          });
          promise.part = fn => {
            promise.onData = fn;
            return promise;
          };
          promise.cancel = (fn: ?Function): Promise<void> => {
            if (typeof fn === 'function') fn();
            return Promise.resolve();
          };
          promise.taskId = taskId;
          return promise;
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual([]);
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      const received: unknown[] = [];
      const task = result.start('task-1');
      task.part((chunk: unknown) => received.push(chunk));
      expect(task.taskId).toBe('task-1');
      await expect(task).resolves.toBe('ok');
      expect(received).toEqual(['ok']);
    });

    it('reports incompatible writes to a Flow Promise expando property', () => {
      const port = portSource(
        `flow-promise-expando-bad-write-${target}`,
        {
          'index.js': `// @flow
        export function start(taskId: string): Promise {
          const promise = new Promise(resolve => resolve('ok'));
          promise.taskId = taskId;
          promise.taskId = 42;
          return promise;
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual(
        expect.arrayContaining([
          expect.stringContaining(
            "Type 'number' is not assignable to type 'string'",
          ),
        ]),
      );
    });

    it('reports call-only typos on a Flow Promise instead of inventing callbacks', () => {
      const port = portSource(
        `flow-promise-expando-typo-${target}`,
        {
          'index.js': `// @flow
        export function start(taskId: string): Promise {
          const promise = new Promise(resolve => resolve('ok'));
          promise.taskId = taskId;
          promise.onMispelled('x');
          return promise;
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual(
        expect.arrayContaining([
          expect.stringContaining("Property 'onMispelled' does not exist"),
        ]),
      );
    });

    it('preserves generic Promise<T> and native then/catch/finally contracts with expandos', async () => {
      const port = portSource(
        `flow-promise-expando-generic-${target}`,
        {
          'index.js': `// @flow
        export function start(taskId: string): Promise<string> {
          const promise = new Promise<string>(resolve => resolve('ok'));
          promise.taskId = taskId;
          return promise
            .then(value => value.toUpperCase())
            .catch(() => 'fallback')
            .finally(() => {});
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual([]);
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      await expect(result.start('task-1')).resolves.toBe('OK');
    });

    it('types computed Promise registrations from closed string literal call sites', async () => {
      const port = portSource(
        `flow-promise-closed-computed-${target}`,
        {
          'index.js': `// @flow
        export function start(): Promise {
          const promise = new Promise(resolve => {
            Promise.resolve().then(() => {
              if (promise.onProgress) promise.onProgress(1, 2);
              if (promise.onUploadProgress) promise.onUploadProgress(3, 4);
              resolve('ok');
            });
          });
          function register(handlerName) {
            return (fn: (a: number, b: number) => void) => {
              promise[handlerName] = fn;
              return promise;
            };
          }
          promise.progress = register('onProgress');
          promise.uploadProgress = register('onUploadProgress');
          return promise;
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual([]);
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      const events: string[] = [];
      const task = result.start();
      task.progress((a: number, b: number) => events.push(`down:${a}/${b}`));
      task.uploadProgress((a: number, b: number) =>
        events.push(`up:${a}/${b}`),
      );
      await expect(task).resolves.toBe('ok');
      expect(events).toEqual(['down:1/2', 'up:3/4']);
    });

    it('keeps reporting computed Promise registrations when any call site is dynamic', () => {
      const port = portSource(
        `flow-promise-dynamic-computed-${target}`,
        {
          'index.js': `// @flow
        export function start(dynamicName: string): Promise {
          const promise = new Promise(resolve => {
            if (promise.onProgress) promise.onProgress(1);
            resolve('ok');
          });
          function register(handlerName) {
            return (fn: () => void) => {
              promise[handlerName] = fn;
              return promise;
            };
          }
          promise.progress = register('onProgress');
          promise.other = register(dynamicName);
          return promise;
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual(
        expect.arrayContaining([
          expect.stringContaining("Property 'onProgress' does not exist"),
        ]),
      );
    });

    it('keeps reporting computed Promise registrations when the helper escapes', () => {
      const port = portSource(
        `flow-promise-escaping-computed-${target}`,
        {
          'index.js': `// @flow
        export function start(): { promise: Promise, register: Function } {
          const promise = new Promise(resolve => {
            if (promise.onProgress) promise.onProgress(1);
            resolve('ok');
          });
          function register(handlerName) {
            return (fn: () => void) => {
              promise[handlerName] = fn;
              return promise;
            };
          }
          promise.progress = register('onProgress');
          return { promise, register };
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual(
        expect.arrayContaining([
          expect.stringContaining("Property 'onProgress' does not exist"),
        ]),
      );
    });

    it('keeps reporting computed Promise registrations targeting native Promise methods', () => {
      const port = portSource(
        `flow-promise-native-computed-${target}`,
        {
          'index.js': `// @flow
        export function start(): Promise {
          const promise = new Promise(resolve => {
            if (promise.onProgress) promise.onProgress(1);
            resolve('ok');
          });
          function register(handlerName) {
            return (fn: () => void) => {
              promise[handlerName] = fn;
              return promise;
            };
          }
          promise.progress = register('onProgress');
          promise.other = register('then');
          return promise;
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual(
        expect.arrayContaining([
          expect.stringContaining("Property 'onProgress' does not exist"),
        ]),
      );
    });

    it('retains an explicit zero-arg callback signature and reports extra call arguments', () => {
      const port = portSource(
        `flow-zero-arg-callback-${target}`,
        {
          'index.js': `// @flow
        export class Stream {
          constructor() {
            this._onData = null;
          }
          onData(fn: () => void) {
            this._onData = fn;
          }
          emit(chunk: string) {
            if (this._onData) this._onData(chunk);
          }
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual(
        expect.arrayContaining([
          expect.stringContaining('Expected 0 arguments, but got 1.'),
        ]),
      );
    });

    it('retains nullability on a Flow field and reports unguarded numeric comparisons', () => {
      const port = portSource(
        `flow-nullable-comparison-${target}`,
        {
          'index.js': `// @flow
        export class Stream {
          bufferSize: ?number;
          constructor(bufferSize?: ?number) {
            this.bufferSize = bufferSize;
          }
          resolvedSize(): number {
            return this.bufferSize > 0 ? this.bufferSize : 12288;
          }
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual(
        expect.arrayContaining([
          expect.stringContaining("possibly 'null' or 'undefined'"),
        ]),
      );
    });

    it('types Object.keys().reduce() empty accumulator without widening values to any', async () => {
      const port = portSource(
        `flow-keys-reduce-record-${target}`,
        {
          'index.js': `// @flow
        export function normalizeHeaders(headers: ?Object) {
          return headers && Object.keys(headers).reduce((result, key) => {
            result[key] = headers[key] ?? '';
            return result;
          }, {});
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual([]);
      const result = await import(
        /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
      );
      expect(result.normalizeHeaders({ a: '1', b: null })).toEqual({
        a: '1',
        b: '',
      });
    });

    it('keeps reporting when an Object.keys().reduce() result is assigned to a narrower Record type', () => {
      const port = portSource(
        `flow-keys-reduce-narrow-${target}`,
        {
          'index.js': `// @flow
        export function normalizeHeaders(headers: ?Object): { [key: string]: string } {
          return Object.keys(headers || {}).reduce((result, key) => {
            result[key] = headers ? headers[key] ?? '' : '';
            return result;
          }, {});
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual(
        expect.arrayContaining([
          expect.stringContaining('is not assignable to type'),
        ]),
      );
    });

    it('does not widen a non-empty Object.keys().reduce() accumulator', () => {
      const port = portSource(
        `flow-keys-reduce-non-empty-${target}`,
        {
          'index.js': `// @flow
        export function normalizeHeaders(headers: ?Object) {
          return headers && Object.keys(headers).reduce((result, key) => {
            result[key] = headers[key] ?? '';
            return result;
          }, { preset: 'x' });
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual(
        expect.arrayContaining([expect.stringContaining('No index signature')]),
      );
    });

    it('keeps reporting missing annotations on a local Flow event listener helper', () => {
      const port = portSource(
        `flow-listen-unannotated-${target}`,
        {
          'index.js': `// @flow
        export function attach(emitter: any, taskId: string) {
          function listen(eventName, handler) {
            emitter.addListener(eventName, (e) => {
              if (e.taskId === taskId) handler(e);
            });
          }
          listen('progress', (e) => e);
        }
      `,
        },
        target,
      );
      const errors = typecheckPort(port.outDir, target);
      expect(errors).toEqual(
        expect.arrayContaining([
          expect.stringContaining(
            "Parameter 'eventName' implicitly has an 'any' type",
          ),
          expect.stringContaining(
            "Parameter 'handler' implicitly has an 'any' type",
          ),
        ]),
      );
    });
  },
);
