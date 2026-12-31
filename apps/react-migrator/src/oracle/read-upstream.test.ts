// What the oracle reads off upstream's sources before it puts a fake under them
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readUpstream } from './native-loader';

const SCRATCH = fileURLToPath(
  new URL('../../.ports/rules/read-upstream', import.meta.url),
);
const OWN_LOADER = "export const expoThing = requireNativeModule('ExpoThing');";
const LOAD = "const Thing = requireNativeModule('ExpoThing');";

function upstreamOf(name: string, nativeFile: string): string {
  const dir = join(SCRATCH, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'ExpoThing.ts'), nativeFile);
  return dir;
}

describe('the native file of upstream', () => {
  it('wraps its module when it declares functions of its own around it', () => {
    const code = `${LOAD}\nexport async function getThing() { return Thing.getThing(); }`;

    const read = readUpstream(upstreamOf('wrapped', code), OWN_LOADER);

    expect(read.wrappedModule).toBe('ExpoThing');
  });

  it('wraps nothing when it only hands the module on', () => {
    const code = "export default requireNativeModule('ExpoThing');";

    const read = readUpstream(upstreamOf('plain', code), OWN_LOADER);

    expect(read.wrappedModule).toBeUndefined();
  });
});
