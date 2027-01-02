import type { IColorValue as ColorValue } from '@symbiote-native/angular';
import { processColor } from '@symbiote-native/angular';
import { convertPercentageColor } from '../../../core/lib/utils/convertPercentageColor';
const urlIdPattern = /^url\(#(.+)\)$/;
const currentColorBrush = {
  type: 2,
};
const contextFillBrush = {
  type: 3,
};
const contextStrokeBrush = {
  type: 4,
};
export default function extractBrush(color: ColorValue) {
  if (color === 'none') {
    return null;
  }
  if (color === 'currentColor') {
    return currentColorBrush;
  }
  if (color === 'context-fill') {
    return contextFillBrush;
  }
  if (color === 'context-stroke') {
    return contextStrokeBrush;
  }
  const brush = typeof color === 'string' && color.match(urlIdPattern);
  if (brush) {
    return {
      type: 1,
      brushRef: brush[1],
    };
  }
  const colorToProcess = convertPercentageColor(color);
  const processedColor = processColor(colorToProcess);
  if (typeof processedColor === 'number') {
    return {
      type: 0,
      payload: processedColor,
    };
  }
  if (typeof processedColor === 'object' && processedColor !== null) {
    return {
      type: 0,
      payload: processedColor,
    };
  }
  console.warn(`"${String(color)}" is not a valid color or brush`);
  return null;
}
