import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { emitCodegenViewConfigs } from './emit-codegen-view-configs.mjs';

function makeTempPkg(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'symbiote-codegen-vc-'));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
  return dir;
}

test('replaces stripped codegenNativeComponent default export with generated ViewConfig and preserves Commands', () => {
  const pkgDir = makeTempPkg({
    'src/core/WidgetNativeComponent.ts': `
import type { HostComponent, ViewProps } from 'react-native';
import type { BubblingEventHandler, Int32 } from 'react-native/Libraries/Types/CodegenTypes';
import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
import { codegenNativeCommands } from '@symbiote-native/engine';
export type IChangeEvent = Readonly<{ value: Int32 }>;
export interface NativeProps extends ViewProps {
  enabled?: boolean;
  onChange?: BubblingEventHandler<IChangeEvent>;
}
interface NativeCommands {
  reset: (viewRef: import('@symbiote-native/engine').IHostInstance) => void;
}
const commands = codegenNativeCommands<NativeCommands>({ supportedCommands: ['reset'] });
export { commands as Commands };
export default codegenNativeComponent<NativeProps>('Widget') as HostComponent<NativeProps>;
`,
    'build/core/WidgetNativeComponent.js': `
import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
import { codegenNativeCommands } from '@symbiote-native/engine';
const commands = codegenNativeCommands({
    supportedCommands: ['reset'],
});
export { commands as Commands };
export default codegenNativeComponent('Widget');
//# sourceMappingURL=WidgetNativeComponent.js.map
`,
  });

  try {
    const count = emitCodegenViewConfigs(pkgDir);
    assert.equal(count, 1);

    const out = fs.readFileSync(
      path.join(pkgDir, 'build/core/WidgetNativeComponent.js'),
      'utf8',
    );
    assert.doesNotMatch(out, /codegenNativeComponent/);
    assert.match(out, /NativeComponentRegistry\.get/);
    assert.match(out, /uiViewClassName:\s*"Widget"/);
    assert.match(out, /export \{ commands as Commands \};/);
    assert.match(out, /codegenNativeCommands/);
    assert.match(out, /\/\/# sourceMappingURL=WidgetNativeComponent\.js\.map/);

    // Idempotent on second run
    assert.equal(emitCodegenViewConfigs(pkgDir), 0);
  } finally {
    fs.rmSync(pkgDir, { recursive: true, force: true });
  }
});

test('falls back to codegen-specs when src spec cannot be parsed by RN codegen', () => {
  const pkgDir = makeTempPkg({
    'src/core/specs/GadgetNativeComponent.ts': `
import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
type IEmptyEvent = Readonly<Record<string, never>>;
export type INativeProps = { onReady?: unknown };
export default codegenNativeComponent<INativeProps>('Gadget');
`,
    'codegen-specs/GadgetNativeComponent.ts': `
import type { HostComponent, ViewProps } from 'react-native';
import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
export interface NativeProps extends ViewProps {
  title?: string;
}
export default codegenNativeComponent<NativeProps>('Gadget') as HostComponent<NativeProps>;
`,
    'build-ngc/core/specs/GadgetNativeComponent.js': `
import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
export default codegenNativeComponent('Gadget');
`,
  });

  try {
    const count = emitCodegenViewConfigs(pkgDir);
    assert.equal(count, 1);

    const out = fs.readFileSync(
      path.join(pkgDir, 'build-ngc/core/specs/GadgetNativeComponent.js'),
      'utf8',
    );
    assert.doesNotMatch(out, /codegenNativeComponent/);
    assert.match(out, /uiViewClassName:\s*"Gadget"/);
    assert.match(out, /title:\s*true/);
  } finally {
    fs.rmSync(pkgDir, { recursive: true, force: true });
  }
});
