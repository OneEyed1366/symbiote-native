import { expect, it } from 'vitest';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

type IOptions = {
  memo?: string;
  setup?: string;
  extra?: string;
  ref?: string;
};

for (const target of [PORT_TARGET.vueSfc, PORT_TARGET.vueTsx]) {
  function port(name: string, options: IOptions = {}) {
    const { memo = 'useMemo', setup = '', extra = '', ref = '' } = options;
    const source = `
      import React, { useMemo, useMemo as cache, useRef } from 'react';
      import { View } from 'react-native';
      import { audit, customMemo, services } from 'services';
      export function Screen() {
        ${setup}
        const ready = useRef(null);
        const pending = ${memo}(() => new Promise(resolve => {
          ready.current = resolve;
        }), []${extra});
        return <View ${ref} onLayout={() => { ready.current(); pending.then(audit); }} />;
      }`;
    const result = portSource(
      `promise/${target}/${name}`,
      { 'index.js': source },
      target,
      { entryFile: 'index.js' },
    );
    return statusOf(result, 'Screen');
  }

  it(`refuses to discard an audit call after the dependency list in ${target}`, () => {
    expect(port('audit', { extra: ', audit()' })).toMatch(
      /useMemo.*extra argument/,
    );
  });

  it.each([
    ['local', 'useMemo', 'const useMemo = customMemo;'],
    ['namespace', 'React.useMemo', 'const React = { useMemo: customMemo };'],
    ['alias', 'cache', 'const cache = customMemo;'],
  ])(`refuses a shadowed %s hook in ${target}`, (name, memo, setup) => {
    expect(port(name, { memo, setup })).toMatch(/shadowed.*useMemo/);
  });

  it(`refuses a local Promise constructor in ${target}`, () => {
    const setup = 'const Promise = services.Deferred;';
    expect(port('constructor', { setup })).toMatch(/shadowed Promise/);
  });

  it(`refuses a dynamic React method in ${target}`, () => {
    const memo = 'React[useMemo]';
    expect(port('computed', { memo })).toMatch(/computed.*useMemo/);
  });

  it.each(['cache', 'React.useMemo'])(
    `accepts React's %s in ${target}`,
    memo => {
      expect(port(memo, { memo })).toBe('ported');
    },
  );

  it(`still reports an unsupported view ref in ${target}`, () => {
    const ref = 'ref={services.viewRef}';
    expect(port('ref', { ref })).toMatch(/a ref other than the forwarded one/);
  });
}
