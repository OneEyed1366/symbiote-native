import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  NATIVE_PACKAGE_LAYERS,
  isNativePackageLayerName,
} from './native-package-layers.js';
import { templatesRoot } from './templates-root.js';
import { parseArgv } from './cli.js';
import { detectAddedLayers } from './detect-added-layers.js';
import { resolveAddLayers, buildAddLayerOptions } from './add-layer-prompts.js';

const noFlags = {
  hasNavigation: false,
  hasExpoModules: false,
  hasTesting: false,
  hasSplashScreen: false,
  hasSlider: false,
  hasReanimated: false,
};

describe('native package layers', () => {
  it.each(NATIVE_PACKAGE_LAYERS)(
    '$id has a fragment, flag, and dependency marker',
    layer => {
      const fragment = JSON.parse(
        fs.readFileSync(
          path.join(
            templatesRoot,
            'layers',
            layer.id,
            'package.json.fragment.json',
          ),
          'utf8',
        ),
      );
      expect(fragment).toEqual({
        dependencies: { [layer.symbiotePackage]: 'latest' },
      });
      expect(isNativePackageLayerName(layer.id)).toBe(true);
      expect(detectAddedLayers({ [layer.symbiotePackage]: 'latest' })).toEqual(
        new Set([layer.id]),
      );
      expect(parseArgv(['new', 'app', `--${layer.id}`])).toMatchObject({
        nativePackages: new Set([layer.id]),
        hasExpoModules: false,
      });
      expect(parseArgv(['add', `--${layer.id}`])).toMatchObject({
        nativePackages: new Set([layer.id]),
        hasExpoModules: false,
      });
    },
  );

  it('rejects other layer names', () => {
    expect(isNativePackageLayerName('battery')).toBe(false);
    expect(isNativePackageLayerName('slider')).toBe(false);
  });

  it('selects native packages without Expo and groups them separately', async () => {
    await expect(
      resolveAddLayers(
        { ...noFlags, nativePackages: new Set(['webview']) },
        new Set(),
      ),
    ).resolves.toEqual(['webview']);
    const groups = buildAddLayerOptions(new Set(['webview']));
    expect(
      groups['Native packages'].find(option => option.value === 'webview')
        ?.disabled,
    ).toBe(true);
    expect(
      groups['Core layers'].some(option => option.value === 'webview'),
    ).toBe(false);
    expect(
      groups['Expo packages'].some(option => option.value === 'webview'),
    ).toBe(false);
  });
});
