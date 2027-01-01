import React, { type Ref, useEffect } from 'react';
import { Platform } from "@symbiote-native/react";
import type { ITextProps as TextProps, ITextStyle as TextStyle } from "@symbiote-native/react";
import { createIconSourceCache, type ImageResult } from '../core/create-icon-source-cache';
import { DEFAULT_ICON_COLOR, DEFAULT_ICON_SIZE } from '../core/defaults';
import { dynamicLoader } from '../core/dynamicLoading/dynamic-font-loading';
import { isDynamicLoadingEnabled } from '../core/dynamicLoading/dynamic-loading-setting';
import type { FontSource } from '../core/dynamicLoading/types';
import { type GetImageSourceOptions, getImageSource as getImageSourceImpl, getImageSourceSync as getImageSourceSyncImpl } from './get-image-source';
type IGetImageSourceSyncIconFunc<GM> = {
  (name: GM, options: GetImageSourceOptions): ImageResult;
  (name: GM, size?: number, color?: TextStyle['color']): ImageResult;
};
type IGetImageSourceIconFunc<GM> = {
  (name: GM, options: GetImageSourceOptions): Promise<ImageResult>;
  (name: GM, size?: number, color?: TextStyle['color']): Promise<ImageResult>;
};
export type IIconProps<T> = TextProps & {
  name: T;
  size?: number;
  color?: TextStyle['color'];
  innerRef?: Ref<import("@symbiote-native/react").IHostInstance>;
};
type IGlyphMap = Record<string, number | string>;
export type IIconComponent<GM extends IGlyphMap> = React.FC<TextProps & {
  name: keyof GM;
  size?: number;
  color?: TextStyle['color'];
  innerRef?: Ref<import("@symbiote-native/react").IHostInstance>;
} & React.RefAttributes<import("@symbiote-native/react").IHostInstance>> & {
  getImageSource: IGetImageSourceIconFunc<keyof GM>;
  getImageSourceSync: IGetImageSourceSyncIconFunc<keyof GM>;
};
export type ICreateIconSetOptions = {
  postScriptName: string;
  fontFileName: string;
  fontSource?: FontSource;
  fontStyle?: TextProps['style'];
};
export function createIconSet<GM extends IGlyphMap>(glyphMap: GM, postScriptName: string, fontFileName: string, fontStyle?: TextProps['style']): IIconComponent<GM>;
export function createIconSet<GM extends IGlyphMap>(glyphMap: GM, options: ICreateIconSetOptions): IIconComponent<GM>;
export function createIconSet<GM extends IGlyphMap>(glyphMap: GM, postScriptNameOrOptions: string | ICreateIconSetOptions, fontFileNameParam?: string, fontStyleParam?: TextProps['style']): IIconComponent<GM> {
  const {
    postScriptName,
    fontFileName,
    fontStyle
  } = typeof postScriptNameOrOptions === 'string' ? {
    postScriptName: postScriptNameOrOptions,
    fontFileName: fontFileNameParam,
    fontStyle: fontStyleParam
  } : postScriptNameOrOptions;
  const fontBasename = fontFileName ? fontFileName.replace(/\.(otf|ttf)$/, '') : postScriptName;
  const fontReference = Platform.select({
    windows: `/Assets/${fontFileName}#${postScriptName}`,
    android: fontBasename,
    default: postScriptName
  });
  const fontSource = typeof postScriptNameOrOptions === 'object' && postScriptNameOrOptions?.fontSource;
  const resolveGlyph = (name: keyof GM): string => {
    const glyph = glyphMap[name] || '?';
    if (typeof glyph === 'number') {
      return String.fromCodePoint(glyph);
    }
    return glyph;
  };
  const Icon = ({
    name,
    size = DEFAULT_ICON_SIZE,
    color = DEFAULT_ICON_COLOR,
    style,
    children,
    allowFontScaling = false,
    innerRef,
    ...props
  }: IIconProps<keyof GM>) => {
    const canUseDynamicLoading = !!fontSource && isDynamicLoadingEnabled();
    const [isFontLoaded, setIsFontLoaded] = React.useState(canUseDynamicLoading ? dynamicLoader.isLoaded(fontReference) : true);
    const shouldLoadFontDynamically = !isFontLoaded && canUseDynamicLoading;
    useEffect(() => {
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
    }, [shouldLoadFontDynamically]);
    const styleDefaults = {
      fontSize: size,
      color
    };
    const styleOverrides: TextProps['style'] = {
      fontFamily: fontReference,
      fontWeight: 'normal',
      fontStyle: 'normal'
    };
    const glyph = isFontLoaded && name ? resolveGlyph(name) : '';
    const newProps: TextProps = {
      ...props,
      style: [styleDefaults, style, styleOverrides, fontStyle],
      allowFontScaling
    };
    const isSelectable = false;
    return React.createElement('text', { ref: innerRef, selectable: isSelectable, ...newProps }, glyph, children);
  };
  const WrappedIcon = ({ ref, ...props }: IIconProps<keyof typeof glyphMap> & React.RefAttributes<import("@symbiote-native/react").IHostInstance>) =>
    React.createElement(Icon, { innerRef: ref, ...props });
  WrappedIcon.displayName = `Icon(${postScriptName})`;
  const imageSourceCache = createIconSourceCache();
  const getImageSource: IGetImageSourceIconFunc<keyof GM> = async (name: keyof GM, sizeOrOptions?: number | GetImageSourceOptions, color?: TextStyle['color']) => {
    const canUseDynamicLoading = !!fontSource && isDynamicLoadingEnabled();
    if (canUseDynamicLoading && !dynamicLoader.isLoaded(fontReference)) {
      await dynamicLoader.loadFontAsync(fontReference, fontSource);
    }
    const options = typeof sizeOrOptions === 'object' ? sizeOrOptions : {
      size: sizeOrOptions,
      color
    };
    return getImageSourceImpl(imageSourceCache, fontReference, resolveGlyph(name), options);
  };
  const getImageSourceSync: IGetImageSourceSyncIconFunc<keyof GM> = (name: keyof GM, sizeOrOptions?: number | GetImageSourceOptions, color?: TextStyle['color']) => {
    const options = typeof sizeOrOptions === 'object' ? sizeOrOptions : {
      size: sizeOrOptions,
      color
    };
    return getImageSourceSyncImpl(imageSourceCache, fontReference, resolveGlyph(name), options);
  };
  const IconNamespace = Object.assign(WrappedIcon, {
    getImageSource,
    getImageSourceSync
  });
  return IconNamespace;
}
