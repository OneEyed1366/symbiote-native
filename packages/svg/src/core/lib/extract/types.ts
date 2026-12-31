import type {
  CodegenTypes,
  GestureResponderEvent,
  Insets,
  TransformsStyle,
} from 'react-native';
import type { IResponderProps as GestureResponderHandlers } from '@symbiote-native/components';
import type {
  IColorValue as ColorValue,
  ISymbioteEvent as LayoutChangeEvent,
} from '@symbiote-native/engine';
export type INumberProp = string | number;
export type INumberArray = INumberProp[] | INumberProp;
export type IBooleanProp = boolean | 'true' | 'false';
export type IFillRule = 'evenodd' | 'nonzero';
export type IUnits = 'userSpaceOnUse' | 'objectBoundingBox';
export type ITextAnchor = 'start' | 'middle' | 'end';
export type IFontStyle = 'normal' | 'italic' | 'oblique';
export type IFontVariant = 'normal' | 'small-caps';
export type IFontWeight =
  | INumberProp
  | 'normal'
  | 'bold'
  | 'bolder'
  | 'lighter'
  | '100'
  | '200'
  | '300'
  | '400'
  | '500'
  | '600'
  | '700'
  | '800'
  | '900';
export type IFontStretch =
  | 'normal'
  | 'wider'
  | 'narrower'
  | 'ultra-condensed'
  | 'extra-condensed'
  | 'condensed'
  | 'semi-condensed'
  | 'semi-expanded'
  | 'expanded'
  | 'extra-expanded'
  | 'ultra-expanded';
export type ITextDecoration =
  'none' | 'underline' | 'overline' | 'line-through' | 'blink';
export type IFontVariantLigatures = 'normal' | 'none';
export type IAlignmentBaseline =
  | 'baseline'
  | 'text-bottom'
  | 'alphabetic'
  | 'ideographic'
  | 'middle'
  | 'central'
  | 'mathematical'
  | 'text-top'
  | 'bottom'
  | 'center'
  | 'top'
  | 'text-before-edge'
  | 'text-after-edge'
  | 'before-edge'
  | 'after-edge'
  | 'hanging';
export type IBaselineShift =
  'sub' | 'super' | 'baseline' | ReadonlyArray<INumberProp> | INumberProp;
export type ILengthAdjust = 'spacing' | 'spacingAndGlyphs';
export type ITextPathMethod = 'align' | 'stretch';
export type ITextPathSpacing = 'auto' | 'exact';
export type ITextPathMidLine = 'sharp' | 'smooth';
export type ILinecap = 'butt' | 'square' | 'round';
export type ILinejoin = 'miter' | 'bevel' | 'round';
export type IFilterEdgeMode = 'duplicate' | 'wrap' | 'none';
export type IFilterColorMatrixType =
  'matrix' | 'saturate' | 'hueRotate' | 'luminanceToAlpha';
export type ITouchableProps = {
  disabled?: boolean;
  touchSoundDisabled?: boolean;
  onPress?: (event: GestureResponderEvent) => void;
  onPressIn?: (event: GestureResponderEvent) => void;
  onPressOut?: (event: GestureResponderEvent) => void;
  onLongPress?: (event: GestureResponderEvent) => void;
  delayPressIn?: number;
  delayPressOut?: number;
  delayLongPress?: number;
};
export type IResponderProps = GestureResponderHandlers & {
  pointerEvents?: 'box-none' | 'none' | 'box-only' | 'auto';
};
export type IFillProps = {
  fill?: ColorValue;
  fillOpacity?: INumberProp;
  fillRule?: IFillRule;
};
export type IColorProps = {
  color?: ColorValue;
};
export type IClipProps = {
  clipRule?: IFillRule;
  clipPath?: string;
};
export type IVectorEffectProps = {
  vectorEffect?:
    | 'none'
    | 'non-scaling-stroke'
    | 'nonScalingStroke'
    | 'default'
    | 'inherit'
    | 'uri';
};
export type IDefinitionProps = {
  id?: string;
};
export type IStrokeProps = {
  stroke?: ColorValue;
  strokeWidth?: INumberProp;
  strokeOpacity?: INumberProp;
  strokeDasharray?: ReadonlyArray<INumberProp> | INumberProp;
  strokeDashoffset?: INumberProp;
  strokeLinecap?: ILinecap;
  strokeLinejoin?: ILinejoin;
  strokeMiterlimit?: INumberProp;
  vectorEffect?: IVectorEffect;
};
export type IVectorEffect =
  | 'none'
  | 'non-scaling-stroke'
  | 'nonScalingStroke'
  | 'default'
  | 'inherit'
  | 'uri';
export type IFontObject = {
  fontStyle?: IFontStyle;
  fontVariant?: IFontVariant;
  fontWeight?: IFontWeight;
  fontStretch?: IFontStretch;
  fontSize?: INumberProp;
  fontFamily?: string;
  textAnchor?: ITextAnchor;
  textDecoration?: ITextDecoration;
  letterSpacing?: INumberProp;
  wordSpacing?: INumberProp;
  kerning?: INumberProp;
  fontFeatureSettings?: string;
  fontVariantLigatures?: IFontVariantLigatures;
  fontVariationSettings?: string;
};
export type IFontProps = IFontObject & {
  font?: IFontObject;
};
export type IColumnMajorTransformMatrix = [
  number,
  number,
  number,
  number,
  number,
  number,
];
export type ITransformProps = {
  translate?: INumberArray;
  translateX?: INumberProp;
  translateY?: INumberProp;
  origin?: INumberArray;
  originX?: INumberProp;
  originY?: INumberProp;
  scale?: INumberArray;
  scaleX?: INumberProp;
  scaleY?: INumberProp;
  skew?: INumberArray;
  skewX?: INumberProp;
  skewY?: INumberProp;
  rotation?: INumberProp;
  x?: INumberArray;
  y?: INumberArray;
  transform?:
    IColumnMajorTransformMatrix | string | TransformsStyle['transform'];
};
export type ITransformedProps = {
  rotation: number;
  originX: number;
  originY: number;
  scaleX: number;
  scaleY: number;
  skewX: number;
  skewY: number;
  x: number;
  y: number;
};
export type IMaskType = 'alpha' | 'luminance';
export type ICommonMaskProps = {
  mask?: string;
};
export type ICommonFilterProps = {
  filter?: string;
};
export type ICommonMarkerProps = {
  marker?: string;
  markerStart?: string;
  markerMid?: string;
  markerEnd?: string;
};
type IOnSvgLayoutEvent = Readonly<{
  layout: {
    x: CodegenTypes.Int32;
    y: CodegenTypes.Int32;
    width: CodegenTypes.Int32;
    height: CodegenTypes.Int32;
  };
}>;
export type INativeProps = {
  onLayout?: (event: LayoutChangeEvent) => void;
};
export type IAccessibilityProps = {
  accessibilityLabel?: string;
  accessible?: boolean;
  testID?: string;
};
export type ICommonPathProps = IColorProps & IFillProps & IStrokeProps & IClipProps & ITransformProps & IVectorEffectProps & IResponderProps & ITouchableProps & IDefinitionProps & ICommonMarkerProps & ICommonMaskProps & ICommonFilterProps & INativeProps & IAccessibilityProps;
export type IHitSlop = {
  hitSlop?: Insets | number | undefined;
};
export type IResponderInstanceProps = {
  touchableHandleResponderMove?: (e: GestureResponderEvent) => void;
  touchableHandleResponderGrant?: (e: GestureResponderEvent) => void;
  touchableHandleResponderRelease?: (e: GestureResponderEvent) => void;
  touchableHandleResponderTerminate?: (e: GestureResponderEvent) => void;
  touchableHandleStartShouldSetResponder?: (
    e: GestureResponderEvent,
  ) => boolean;
  touchableHandleResponderTerminationRequest?: (
    e: GestureResponderEvent,
  ) => boolean;
};
export type IExtractedProps = {
  name?: string;
  mask?: string;
  opacity?: number;
  matrix?: number[];
  propList?: string[];
  onSvgLayout?: CodegenTypes.DirectEventHandler<IOnSvgLayoutEvent>;
  markerStart?: string;
  markerMid?: string;
  markerEnd?: string;
  clipPath?: string;
  clipRule?: number;
  display?: string;
  testID?: string;
  accessibilityLabel?: string;
  accessible?: boolean;
  [touchableProperty: string]: unknown;
};
export type ITextSpecificProps = ICommonPathProps & IFontProps & {
  alignmentBaseline?: IAlignmentBaseline;
  baselineShift?: IBaselineShift;
  verticalAlign?: INumberProp;
  lengthAdjust?: ILengthAdjust;
  textLength?: INumberProp;
  fontData?: null | {
    [name: string]: unknown;
  };
  fontFeatureSettings?: string;
};

export type { INumberProp as NumberProp, INumberArray as NumberArray, IBooleanProp as BooleanProp, IFillRule as FillRule, IUnits as Units, ITextAnchor as TextAnchor, IFontStyle as FontStyle, IFontVariant as FontVariant };

export type { IFontWeight as FontWeight, IFontStretch as FontStretch, ITextDecoration as TextDecoration, IFontVariantLigatures as FontVariantLigatures, IAlignmentBaseline as AlignmentBaseline, IBaselineShift as BaselineShift, ILengthAdjust as LengthAdjust, ITextPathMethod as TextPathMethod, ITextPathSpacing as TextPathSpacing, ITextPathMidLine as TextPathMidLine, ILinecap as Linecap, ILinejoin as Linejoin, IFilterEdgeMode as FilterEdgeMode, IFilterColorMatrixType as FilterColorMatrixType, ITouchableProps as TouchableProps, IResponderProps as ResponderProps, IFillProps as FillProps, IColorProps as ColorProps, IClipProps as ClipProps, IVectorEffectProps as VectorEffectProps, IDefinitionProps as DefinitionProps, IStrokeProps as StrokeProps, IVectorEffect as VectorEffect, IFontObject as FontObject, IFontProps as FontProps, IColumnMajorTransformMatrix as ColumnMajorTransformMatrix, ITransformProps as TransformProps, ITransformedProps as TransformedProps, IMaskType as MaskType, ICommonMaskProps as CommonMaskProps, ICommonFilterProps as CommonFilterProps, ICommonMarkerProps as CommonMarkerProps, INativeProps as NativeProps, IAccessibilityProps as AccessibilityProps, ICommonPathProps as CommonPathProps, IHitSlop as HitSlop, IResponderInstanceProps as ResponderInstanceProps, IExtractedProps as extractedProps, ITextSpecificProps as TextSpecificProps };
