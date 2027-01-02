// Regression tests for face-detector views/Camera.tsx root causes across all targets
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { PORT_TARGET } from './port-package';
import type { IPortTarget } from './port-package';
import { portSource } from './rules-harness';

const SIBLINGS = { 'some-camera-pkg': 'some-camera-pkg' };

const CAMERA_WRAPPER = [
  "import React, { useCallback, useRef } from 'react';",
  "import { Camera as VisionCamera } from 'some-camera-pkg';",
  "import type { RefObject } from 'react';",
  "import type { CameraRef, CameraViewProps } from 'some-camera-pkg';",
  'interface Options {',
  '  onFacesDetected: (faces: string[]) => void;',
  '  onError: (error: Error) => void;',
  '  autoMode?: boolean;',
  '}',
  "interface ComponentType extends Omit<CameraViewProps, 'onError'>, Options {",
  '  ref?: RefObject<CameraRef | null>;',
  '}',
  'export function Camera({',
  '  onFacesDetected,',
  '  onError,',
  '  autoMode,',
  '  ref,',
  '  ...cameraProps',
  '}: ComponentType) {',
  '  const cameraRef = useRef<CameraRef | null>(null);',
  '  const setCameraRef = useCallback((camera: CameraRef | null) => {',
  '    cameraRef.current = camera;',
  '    if (ref != null) {',
  '      ref.current = camera;',
  '    }',
  '  }, [ref]);',
  '  const handleFacesDetected = useCallback((faces: Parameters<typeof onFacesDetected>[0]) => {',
  '    if (!autoMode || faces.length === 0) {',
  '      onFacesDetected(faces);',
  '      return;',
  '    }',
  '    const camera = cameraRef.current;',
  '    if (camera?.preview == null) return;',
  '    onFacesDetected(faces);',
  '  }, [autoMode, onFacesDetected]);',
  '  return (',
  '    <VisionCamera',
  '      {...cameraProps}',
  '      ref={setCameraRef}',
  '      onError={onError}',
  '    />',
  '  );',
  '}',
  'export default Camera;',
].join('\n');

function readEmitted(
  outDir: string,
  entryOut: string,
  entries: { status: string; name: string }[],
  target: IPortTarget,
): string {
  const candidates = [entryOut];
  if (target === PORT_TARGET.vueSfc) candidates.push('Camera.vue');
  if (target === PORT_TARGET.svelte) candidates.push('Camera.svelte');
  const parts: string[] = [];
  for (const file of candidates) {
    try {
      parts.push(readFileSync(join(outDir, file), 'utf8'));
    } catch {
      // Not emitted
    }
  }
  return parts.join('\n');
}

describe('face-detector Camera wrapper patterns', () => {
  it('keeps sibling CameraRef type on useRef and callback param in vue-sfc and svelte', () => {
    for (const target of [PORT_TARGET.vueSfc, PORT_TARGET.svelte]) {
      const { outDir, entryOut, entries } = portSource(
        `fd-ref-type-${target}`,
        { 'index.tsx': CAMERA_WRAPPER },
        target,
        { siblings: SIBLINGS },
      );
      const code = readEmitted(outDir, entryOut, entries, target);
      expect(code).toMatch(
        /import type \{[^}]*CameraRef[^}]*\} from ['"]some-camera-pkg['"]/,
      );
      expect(code).toMatch(/const cameraRef\s*:\s*\{\s*current:\s*CameraRef/);
    }
  });

  it('keeps destructured ref prop bound when ref.current is mutated', () => {
    for (const target of [
      PORT_TARGET.vueSfc,
      PORT_TARGET.vueTsx,
      PORT_TARGET.svelte,
      PORT_TARGET.solid,
    ]) {
      const { outDir, entryOut, entries } = portSource(
        `fd-ref-prop-${target}`,
        { 'index.tsx': CAMERA_WRAPPER },
        target,
        { siblings: SIBLINGS },
      );
      const code = readEmitted(outDir, entryOut, entries, target);
      if (target === PORT_TARGET.vueSfc) {
        expect(code).toContain('"ref"');
      } else if (target === PORT_TARGET.svelte) {
        expect(code).toMatch(/let \{[\s\S]*\bref\b[\s\S]*\} = \$props\(\)/);
      } else if (target === PORT_TARGET.vueTsx) {
        expect(code).toMatch(/props\.ref\b/);
      } else if (target === PORT_TARGET.solid) {
        expect(code).toMatch(/if\s*\(props\.ref != null\)/);
      }
    }
  });

  it('rewrites Parameters<typeof prop> to typeof props.prop in vue-tsx and solid', () => {
    for (const target of [PORT_TARGET.vueTsx, PORT_TARGET.solid]) {
      const { outDir, entryOut, entries } = portSource(
        `fd-typeof-prop-${target}`,
        { 'index.tsx': CAMERA_WRAPPER },
        target,
        { siblings: SIBLINGS },
      );
      const code = readEmitted(outDir, entryOut, entries, target);
      expect(code).toContain('typeof props.onFacesDetected');
      expect(code).not.toMatch(/typeof onFacesDetected\b/);
    }
  });

  it('keeps explicit annotation on faces parameter in vue-sfc and svelte', () => {
    for (const target of [PORT_TARGET.vueSfc, PORT_TARGET.svelte]) {
      const { outDir, entryOut, entries } = portSource(
        `fd-faces-type-${target}`,
        { 'index.tsx': CAMERA_WRAPPER },
        target,
        { siblings: SIBLINGS },
      );
      const code = readEmitted(outDir, entryOut, entries, target);
      expect(code).toMatch(/handleFacesDetected\s*=\s*\(\s*faces\s*:/);
    }
  });

  it('preserves rest spread on sole root component in vue-tsx', () => {
    const { outDir, entryOut, entries } = portSource(
      'fd-vue-tsx-spread',
      { 'index.tsx': CAMERA_WRAPPER },
      PORT_TARGET.vueTsx,
      { siblings: SIBLINGS },
    );
    const code = readEmitted(outDir, entryOut, entries, PORT_TARGET.vueTsx);
    expect(code).toMatch(/<VisionCamera[^>]*\{\.\.\./);
  });

  it('omits ref from extended base in solid when ref is declared as RefObject', () => {
    const { outDir, entryOut, entries } = portSource(
      'fd-solid-ref-object',
      { 'index.tsx': CAMERA_WRAPPER },
      PORT_TARGET.solid,
      { siblings: SIBLINGS },
    );
    const code = readEmitted(outDir, entryOut, entries, PORT_TARGET.solid);
    expect(code).toMatch(
      /Omit<CameraViewProps,\s*['"]onError['"]\s*\|\s*['"]ref['"]>/,
    );
  });

  it('ports Camera extending a sibling props base without refusing in angular', () => {
    const { entries } = portSource(
      'fd-angular-sibling-base',
      { 'index.tsx': CAMERA_WRAPPER },
      PORT_TARGET.angular,
      { siblings: SIBLINGS },
    );
    const refused = entries.filter(entry => entry.status === 'refused');
    expect(refused).toEqual([]);
  });

  it('emits typed defineProps in vue-sfc when extending a sibling props base with rest', () => {
    const { outDir, entryOut, entries } = portSource(
      'fd-vue-sfc-typed-props',
      { 'index.tsx': CAMERA_WRAPPER },
      PORT_TARGET.vueSfc,
      { siblings: SIBLINGS },
    );
    const code = readEmitted(outDir, entryOut, entries, PORT_TARGET.vueSfc);
    expect(code).toMatch(/defineProps<\{/);
    expect(code).not.toMatch(/defineProps\(\[/);
  });

  it('preserves non-host callback ref param type in svelte', () => {
    const { outDir, entryOut, entries } = portSource(
      'fd-svelte-callback-ref-type',
      { 'index.tsx': CAMERA_WRAPPER },
      PORT_TARGET.svelte,
      { siblings: SIBLINGS },
    );
    const code = readEmitted(outDir, entryOut, entries, PORT_TARGET.svelte);
    expect(code).toMatch(
      /const setCameraRef\s*=\s*\(camera:\s*CameraRef \| null\)/,
    );
    expect(code).toMatch(/set current\(node:\s*CameraRef \| null\)/);
  });

  it('unwraps Signal in typeof prop type queries in angular', () => {
    const { outDir, entryOut, entries } = portSource(
      'fd-angular-typeof-signal-prop',
      { 'index.tsx': CAMERA_WRAPPER },
      PORT_TARGET.angular,
      { siblings: SIBLINGS },
    );
    const code = readEmitted(outDir, entryOut, entries, PORT_TARGET.angular);
    expect(code).toContain('ReturnType<typeof onFacesDetected>');
  });
});
