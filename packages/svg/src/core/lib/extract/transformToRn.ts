import type { TransformsStyle } from 'react-native';
import { parseTransforms, type ITransform } from './transform';

type INativeTransforms = Exclude<TransformsStyle['transform'], string | undefined>;
const START_RULE = 'start';

function toNative({ name, values }: ITransform): INativeTransforms {
  const first = values[0];
  switch (name) {
    case 'matrix':
      if (values.length !== 9) throw new SyntaxError('Expected nine matrix coefficients.');
      return [{ matrix: values }];
    case 'translate': return [{ translateX: first }, { translateY: values[1] ?? 0 }];
    case 'translateX': return [{ translateX: first }];
    case 'translateY': return [{ translateY: first }];
    case 'scale':
      return values.length === 1 ? [{ scale: first }] : [{ scaleX: first }, { scaleY: values[1] }];
    case 'scaleX': return [{ scaleX: first }];
    case 'scaleY': return [{ scaleY: first }];
    case 'rotate': return [{ rotate: `${first}deg` }];
    case 'skewX': return [{ skewX: `${first}deg` }];
    case 'skewY': return [{ skewY: `${first}deg` }];
  }
}

export function parse(input: string, options?: { startRule?: string }): INativeTransforms {
  if (options?.startRule !== undefined && options.startRule !== START_RULE) {
    throw new Error(`Can't start parsing from rule "${options.startRule}".`);
  }
  const transforms = parseTransforms(input);
  if (transforms.length === 0) throw new SyntaxError('Expected a transform function.');
  return transforms.flatMap(toNative);
}
