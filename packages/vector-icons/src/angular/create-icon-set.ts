import { createState } from '@symbiote-native/angular/port-runtime';
import { runEffect } from '@symbiote-native/angular/port-runtime';
import { textComponent } from '@symbiote-native/angular/port-runtime';
import type { Ref } from 'react';
import { type TextProps as _TextProps } from 'react-native';
import { Platform } from '@symbiote-native/angular';
import type { ITextStyle as TextStyle } from '@symbiote-native/angular';
type TextProps = Omit<_TextProps, 'style' | 'styleProp'> & {
  style?: import('@symbiote-native/angular').IStyleProp<
    import('@symbiote-native/angular').ITextStyle
  >;
};
import {
  createIconSourceCache,
  type ImageResult,
} from '../core/create-icon-source-cache';
import { DEFAULT_ICON_COLOR, DEFAULT_ICON_SIZE } from '../core/defaults';
import { dynamicLoader } from '../core/dynamicLoading/dynamic-font-loading';
import { isDynamicLoadingEnabled } from '../core/dynamicLoading/dynamic-loading-setting';
import type { FontSource } from '../core/dynamicLoading/types';
import {
  type GetImageSourceOptions,
  getImageSource as getImageSourceImpl,
  getImageSourceSync as getImageSourceSyncImpl,
} from './get-image-source';
type GetImageSourceSyncIconFunc<GM> = {
  (name: GM, options: GetImageSourceOptions): ImageResult;
  (name: GM, size?: number, color?: TextStyle['color']): ImageResult;
};
type GetImageSourceIconFunc<GM> = {
  (name: GM, options: GetImageSourceOptions): Promise<ImageResult>;
  (name: GM, size?: number, color?: TextStyle['color']): Promise<ImageResult>;
};
export type IconProps<T> = TextProps & {
  name: T;
  size?: number;
  color?: TextStyle['color'];
  innerRef?: Ref<import('@symbiote-native/angular').IHostInstance>;
};
type GlyphMap = Record<string, number | string>;
export type IconComponent<GM extends GlyphMap> = ReturnType<
  typeof textComponent<
    TextProps & {
      name: keyof GM;
      size?: number;
      color?: TextStyle['color'];
      innerRef?: Ref<import('@symbiote-native/angular').IHostInstance>;
    }
  >
> & {
  getImageSource: GetImageSourceIconFunc<keyof GM>;
  getImageSourceSync: GetImageSourceSyncIconFunc<keyof GM>;
};
export type CreateIconSetOptions = {
  postScriptName: string;
  fontFileName: string;
  fontSource?: FontSource;
  fontStyle?: TextProps['style'];
};
export function createIconSet<GM extends GlyphMap>(
  glyphMap: GM,
  postScriptName: string,
  fontFileName: string,
  fontStyle?: TextProps['style'],
): IconComponent<GM>;
export function createIconSet<GM extends GlyphMap>(
  glyphMap: GM,
  options: CreateIconSetOptions,
): IconComponent<GM>;
export function createIconSet<GM extends GlyphMap>(
  glyphMap: GM,
  postScriptNameOrOptions: string | CreateIconSetOptions,
  fontFileNameParam?: string,
  fontStyleParam?: TextProps['style'],
): IconComponent<GM> {
  const { postScriptName, fontFileName, fontStyle } =
    typeof postScriptNameOrOptions === 'string'
      ? {
          postScriptName: postScriptNameOrOptions,
          fontFileName: fontFileNameParam,
          fontStyle: fontStyleParam,
        }
      : postScriptNameOrOptions;
  const fontBasename = fontFileName
    ? fontFileName.replace(/\.(otf|ttf)$/, '')
    : postScriptName;
  const fontReference = Platform.select({
    windows: `/Assets/${fontFileName}#${postScriptName}`,
    android: fontBasename,
    default: postScriptName,
  });
  const styleOverrides: TextProps['style'] = {
    fontFamily: fontReference,
    fontWeight: 'normal',
    fontStyle: 'normal',
  };
  const fontSource =
    typeof postScriptNameOrOptions === 'object' &&
    postScriptNameOrOptions?.fontSource;
  const resolveGlyph = (name: keyof GM): string => {
    const glyph = glyphMap[name] || '?';
    if (typeof glyph === 'number') {
      return String.fromCodePoint(glyph);
    }
    return glyph;
  };
  const Icon = textComponent(() => {
    const canUseDynamicLoading = !!fontSource && isDynamicLoadingEnabled();
    const [isFontLoaded, setIsFontLoaded] = createState(
      canUseDynamicLoading ? dynamicLoader.isLoaded(fontReference) : true,
    );
    const shouldLoadFontDynamically = !isFontLoaded() && canUseDynamicLoading;
    runEffect(() => {
      let isMounted = true;
      if (shouldLoadFontDynamically) {
        dynamicLoader.loadFontAsync(fontReference, fontSource).finally(() => {
          if (isMounted) {
            setIsFontLoaded(true);
          }
        });
      }
      return () => {
        isMounted = false;
      };
    }, []);
    return (_input: IconProps<keyof GM>) => {
      const {
        name,
        size = DEFAULT_ICON_SIZE,
        color = DEFAULT_ICON_COLOR,
        style,
        children,
        allowFontScaling = false,
        innerRef,
        ...props
      } = _input;
      const glyph = isFontLoaded() && name ? resolveGlyph(name) : '';
      const styleDefaults = {
        fontSize: size,
        color,
      };
      const newProps: TextProps = {
        ...props,
        style: [styleDefaults, style, styleOverrides, fontStyle],
        allowFontScaling,
      };
      return {
        ref: innerRef,
        props: {
          selectable: false,
          ...newProps,
        },
        children: [glyph, children],
      };
    };
  });
  const WrappedIcon = Icon;
  const imageSourceCache = createIconSourceCache();
  const getImageSource: GetImageSourceIconFunc<keyof GM> = async (
    name: keyof GM,
    sizeOrOptions?: number | GetImageSourceOptions,
    color?: TextStyle['color'],
  ) => {
    const canUseDynamicLoading = !!fontSource && isDynamicLoadingEnabled();
    if (canUseDynamicLoading && !dynamicLoader.isLoaded(fontReference)) {
      await dynamicLoader.loadFontAsync(fontReference, fontSource);
    }
    const options =
      typeof sizeOrOptions === 'object'
        ? sizeOrOptions
        : {
            size: sizeOrOptions,
            color,
          };
    return getImageSourceImpl(
      imageSourceCache,
      fontReference,
      resolveGlyph(name),
      options,
    );
  };
  const getImageSourceSync: GetImageSourceSyncIconFunc<keyof GM> = (
    name: keyof GM,
    sizeOrOptions?: number | GetImageSourceOptions,
    color?: TextStyle['color'],
  ) => {
    const options =
      typeof sizeOrOptions === 'object'
        ? sizeOrOptions
        : {
            size: sizeOrOptions,
            color,
          };
    return getImageSourceSyncImpl(
      imageSourceCache,
      fontReference,
      resolveGlyph(name),
      options,
    );
  };
  const IconNamespace = Object.assign(WrappedIcon, {
    getImageSource,
    getImageSourceSync,
  });
  return IconNamespace;
}
