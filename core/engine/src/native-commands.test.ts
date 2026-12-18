// RN's builder dispatches through React's renderer, which knows no engine node
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { describe, expect, it } from 'vitest';

import {
  codegenNativeCommands,
  createElement,
  createSurface,
  type ISymbioteNode,
} from './index';

const fabric = installRecordingFabric();
const ROOT_TAG = 9_700;

type IBoxCommands = {
  goTo: (ref: ISymbioteNode, url: string) => void;
};

describe('the commands a native component spec declares', () => {
  it('throws before dispatch when the view ref has not attached', () => {
    const commands = codegenNativeCommands<IBoxCommands>({
      supportedCommands: ['goTo'],
    });
    const before = fabric.commands.length;
    expect(() => commands.goTo(undefined, 'about:blank')).toThrow(TypeError);
    expect(() => commands.goTo(null, 'about:blank')).toThrow(TypeError);
    expect(fabric.commands).toHaveLength(before);
  });

  it('reach the committed view with the arguments of the call', () => {
    const surface = createSurface(ROOT_TAG);
    const node = createElement('RCTView');
    surface.appendChild(node);
    surface.commit();
    const commands = codegenNativeCommands<IBoxCommands>({
      supportedCommands: ['goTo'],
    });

    commands.goTo(node, 'https://example.com');

    expect(
      fabric.commands.map(({ commandName, args }) => ({ commandName, args })),
    ).toEqual([{ commandName: 'goTo', args: ['https://example.com'] }]);
  });
});
