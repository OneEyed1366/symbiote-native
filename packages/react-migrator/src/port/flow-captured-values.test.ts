import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const target = PORT_TARGET.react;

it('cancels the original promise through the reject callback captured by its executor', async () => {
  const port = portSource(
    'flow-captured-reject',
    {
      'index.js': `// @flow
      export function start() {
        let fail;
        const task = new Promise((resolve, reject) => { fail = reject; });
        return {task, cancel: (reason: Error) => { fail(reason); return task; }};
      }`,
    },
    target,
  );
  const { start } = await import(
    /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
  );
  const { task, cancel } = start();
  const error = new Error('cancelled');
  expect(cancel(error)).toBe(task);
  await expect(task).rejects.toBe(error);
  expect(typecheckPort(port.outDir, target)).toEqual([]);
});

it('checks the captured reject callback arity and keeps direct reads uninitialized', () => {
  const port = portSource(
    'flow-captured-reject-errors',
    {
      'index.js': `// @flow
      export function start() {
        let fail;
        new Promise((resolve, reject) => { fail = reject; });
        return () => fail(1, 2);
      }
      export function direct() {
        let fail;
        new Promise((resolve, reject) => { fail = reject; });
        fail(1);
      }`,
    },
    target,
  );
  expect(typecheckPort(port.outDir, target)).toEqual([
    expect.stringContaining('Expected 0-1 arguments'),
    expect.stringContaining("possibly 'undefined'"),
  ]);
});

const emitter = `export function open() { return {listen(name) { return {remove() { return name; }}; }}; }`;

it('infers entries pushed by a nested callback from the imported factory method', () => {
  const port = portSource(
    'flow-captured-subscriptions',
    {
      'native.js': emitter,
      'index.js': `// @flow
      import {open} from './native';
      export function start() {
        const entries = [];
        function listen() {
          const source = open();
          entries.push(source.listen('event'));
        }
        return {listen, stop: () => entries.forEach(entry => entry.remove())};
      }`,
    },
    target,
  );
  expect(typecheckPort(port.outDir, target)).toEqual([]);
});

it('preserves missing member and empty pop errors on captured entries', () => {
  const port = portSource(
    'flow-captured-pop',
    {
      'native.js': emitter,
      'index.js': `// @flow
      import {open} from './native';
      export function start() {
        const entries = [];
        function listen() {
          const source = open();
          entries.push(source.listen('event'));
        }
        function stop() {
          entries.forEach(entry => entry.missing());
          entries.pop().remove();
        }
        return {listen, stop};
      }`,
    },
    target,
  );
  expect(typecheckPort(port.outDir, target)).toEqual([
    expect.stringContaining("Property 'missing' does not exist"),
    expect.stringContaining("Object is possibly 'undefined'"),
  ]);
});
