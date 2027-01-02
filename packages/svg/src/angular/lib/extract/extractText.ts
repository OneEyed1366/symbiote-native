import { Children } from '@symbiote-native/engine/port-runtime';
import { drawData } from '@symbiote-native/engine/port-runtime';
import { TemplateRef } from '@angular/core';
import extractLengthList from '../../../core/lib/extract/extractLengthList';
import { resolveTextChildren } from '../../../core/lib/extract/resolveTextChildren';
import { pickNotNil } from '../../../core/lib/util';
import type { NumberArray, NumberProp } from '../../../core/lib/extract/types';
const fontRegExp =
  /^\s*((?:(?:normal|bold|italic)\s+)*)(?:(\d+(?:\.\d+)?(?:%|px|em|pt|pc|mm|cm|in]))*(?:\s*\/.*?)?\s+)?\s*"?([^"]*)/i;
const fontFamilyPrefix = /^[\s"']*/;
const fontFamilySuffix = /[\s"']*$/;
const commaReg = /\s*,\s*/g;
const cachedFontObjectsFromString: {
  [font: string]: {
    fontStyle: string;
    fontSize: NumberProp;
    fontWeight: NumberProp;
    fontFamily: string | null;
  } | null;
} = {};
function extractSingleFontFamily(fontFamilyString?: string) {
  return fontFamilyString
    ? fontFamilyString
        .split(commaReg)[0]
        .replace(fontFamilyPrefix, '')
        .replace(fontFamilySuffix, '')
    : null;
}
function parseFontString(font: string) {
  if (Object.hasOwn(cachedFontObjectsFromString, font)) {
    return cachedFontObjectsFromString[font];
  }
  const match = fontRegExp.exec(font);
  if (!match) {
    cachedFontObjectsFromString[font] = null;
    return null;
  }
  const isBold = /bold/.exec(match[1]);
  const isItalic = /italic/.exec(match[1]);
  cachedFontObjectsFromString[font] = {
    fontSize: match[2] || 12,
    fontWeight: isBold ? 'bold' : 'normal',
    fontStyle: isItalic ? 'italic' : 'normal',
    fontFamily: extractSingleFontFamily(match[3]),
  };
  return cachedFontObjectsFromString[font];
}
type IFontProps = {
  fontStyle?: string;
  fontVariant?: string;
  fontWeight?: NumberProp;
  fontStretch?: string;
  fontSize?: NumberProp;
  fontFamily?: string;
  textAnchor?: string;
  textDecoration?: string;
  letterSpacing?: NumberProp;
  wordSpacing?: NumberProp;
  kerning?: NumberProp;
  fontFeatureSettings?: string;
  fontVariantLigatures?: string;
  fontVariationSettings?: string;
  font?: string;
};
export function extractFont(props: IFontProps) {
  const {
    fontStyle,
    fontVariant,
    fontWeight,
    fontStretch,
    fontSize,
    fontFamily,
    textAnchor,
    textDecoration,
    letterSpacing,
    wordSpacing,
    kerning,
    fontFeatureSettings,
    fontVariantLigatures,
    fontVariationSettings,
    font,
  } = props;
  const ownedFont = pickNotNil({
    fontStyle,
    fontVariant,
    fontWeight,
    fontStretch,
    fontSize,
    fontFamily: extractSingleFontFamily(fontFamily),
    textAnchor,
    textDecoration,
    letterSpacing,
    wordSpacing,
    kerning,
    fontFeatureSettings,
    fontVariantLigatures,
    fontVariationSettings,
  });
  const baseFont = typeof font === 'string' ? parseFontString(font) : font;
  return {
    ...baseFont,
    ...ownedFont,
  };
}
let TSpan: import('@angular/core').Type<Partial<object>>;
export function setTSpan(
  TSpanImplementation: import('@angular/core').Type<Partial<object>>,
) {
  TSpan = TSpanImplementation;
}
type ITextChild =
  | (
      | undefined
      | string
      | number
      | import('@angular/core').Type<Partial<object>>
      | TemplateRef<unknown>
      | {
          type: string | object;
          props: object;
          children?: unknown;
        }
    )
  | ITextChild[];
const textChildrenOptions = {
  count: Children.count,
  map: Children.map,
  wrapText: (text: string) =>
    drawData({
      type: TSpan,
      props: {},
      children: text,
    }),
};
export type ITextProps = {
  x?: NumberArray;
  y?: NumberArray;
  dx?: NumberArray;
  dy?: NumberArray;
  rotate?: NumberArray;
  children?: ITextChild;
  inlineSize?: NumberProp;
  baselineShift?: NumberProp;
  verticalAlign?: NumberProp;
  alignmentBaseline?: string;
} & IFontProps;
export type { ITextChild as TextChild, ITextProps as TextProps };
export default function extractText(props: ITextProps, container: boolean) {
  const {
    x,
    y,
    dx,
    dy,
    rotate,
    children,
    inlineSize,
    baselineShift,
    verticalAlign,
    alignmentBaseline,
  } = props;
  const textChildren = resolveTextChildren(
    children,
    container,
    textChildrenOptions,
  );
  return {
    content: textChildren === null ? String(children) : null,
    children: textChildren,
    inlineSize,
    baselineShift,
    verticalAlign,
    alignmentBaseline,
    font: extractFont(props),
    x: extractLengthList(x),
    y: extractLengthList(y),
    dx: extractLengthList(dx),
    dy: extractLengthList(dy),
    rotate: extractLengthList(rotate),
  };
}
