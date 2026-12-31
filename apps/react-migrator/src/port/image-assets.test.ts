import { join } from 'node:path';
import { setImageSourceResolver } from '@symbiote-native/engine';
import { afterEach, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const files = {
  'index.ts': `
  import { Image as NativeImage } from 'react-native';
  export function parse(source): string | undefined {
    if (typeof source === 'string') return source;
    if (typeof source === 'object') return JSON.stringify(source);
    if (typeof source === 'number') return NativeImage.resolveAssetSource(source).uri;
    return undefined;
  }
  export function url(id: number): string { return NativeImage.resolveAssetSource(id).uri; }
  export function font(id: number): { uri: string; hash: string } {
    const asset = NativeImage.resolveAssetSource(id);
    return { hash: 'hash', ...asset };
  }
  export function override(id: number) {
    const asset = NativeImage.resolveAssetSource(id);
    return { ...asset, uri: 'override' };
  }
  export function raw(id: number) { return NativeImage.resolveAssetSource(id); }
  export function local(NativeImage: { resolveAssetSource(id: number): { uri: number } }) {
    return NativeImage.resolveAssetSource(1).uri;
  }
`,
};

afterEach(() => setImageSourceResolver(source => source));

it.each(Object.values(PORT_TARGET))(
  'reads an asset URI and spreads metadata in %s',
  target => {
    const port = portSource(`image-assets-${target}`, files, target);
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it('does not introduce unknown property reads outside the numeric branch', () => {
  const port = portSource(
    'unguarded-asset-field',
    {
      'index.ts': `
    import { Image } from 'react-native';
    export function parse(source): string {
      if (typeof source === 'number') return Image.resolveAssetSource(source).uri;
      return source.uri;
    }
  `,
    },
    PORT_TARGET.angular,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.angular)).toEqual([
    expect.stringContaining('implicitly has'),
  ]);
});

it('checks the required URI without changing raw or shadowed resolver calls', async () => {
  const port = portSource('image-assets-runtime', files, PORT_TARGET.react);
  const api = await import(/* @vite-ignore */ join(port.outDir, port.entryOut));
  setImageSourceResolver(id => ({ uri: `file:${String(id)}`, scale: 2 }));
  expect(api.url(3)).toBe('file:3');
  expect(api.font(4)).toEqual({ hash: 'hash', uri: 'file:4', scale: 2 });
  expect(api.local({ resolveAssetSource: () => ({ uri: 5 }) })).toBe(5);
  let reads = 0;
  setImageSourceResolver(() => ({
    get uri() {
      reads++;
      return 'file:single';
    },
    get scale() {
      throw new Error('unexpected metadata read');
    },
  }));
  expect(api.url(3)).toBe('file:single');
  expect(reads).toBe(1);
  setImageSourceResolver(() => null);
  expect(api.raw(3)).toBeNull();
  expect(api.override(3)).toEqual({ uri: 'override' });
  expect(() => api.url(3)).toThrow(TypeError);
  setImageSourceResolver(() => 'custom');
  expect(api.raw(3)).toBe('custom');
  expect(() => api.font(3)).toThrow(TypeError);
});
