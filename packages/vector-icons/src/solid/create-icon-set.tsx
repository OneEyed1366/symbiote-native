import { bindHostRefProp } from './host-ref-prop';
import { forwardHostRefProp } from './host-ref-prop';
import { runEffect } from './effect';
import { createMemo, createSignal, splitProps } from 'solid-js';
import type { Ref } from "react";
import { Platform } from "@symbiote-native/solid";
import type { ITextProps as TextProps, ITextStyle as TextStyle } from "@symbiote-native/solid";
import { createIconSourceCache, type ImageResult } from '../core/create-icon-source-cache';
import { DEFAULT_ICON_COLOR, DEFAULT_ICON_SIZE } from '../core/defaults';
import { dynamicLoader } from '../core/dynamicLoading/dynamic-font-loading';
import { isDynamicLoadingEnabled } from '../core/dynamicLoading/dynamic-loading-setting';
import type { FontSource } from '../core/dynamicLoading/types';
import { type GetImageSourceOptions, getImageSource as getImageSourceImpl, getImageSourceSync as getImageSourceSyncImpl } from './get-image-source';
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
  innerRef?: Ref<import("@symbiote-native/solid").IHostInstance>;
};
type GlyphMap = Record<string, number | string>;
export type IconComponent<GM extends GlyphMap> = import("solid-js").Component<TextProps & {
  name: keyof GM;
  size?: number;
  color?: TextStyle['color'];
  innerRef?: Ref<import("@symbiote-native/solid").IHostInstance>;
} & {
  ref?: import("solid-js").Ref<import("@symbiote-native/solid").IHostInstance>;
}> & {
  getImageSource: GetImageSourceIconFunc<keyof GM>;
  getImageSourceSync: GetImageSourceSyncIconFunc<keyof GM>;
};
export type CreateIconSetOptions = {
  postScriptName: string;
  fontFileName: string;
  fontSource?: FontSource;
  fontStyle?: TextProps['style'];
};
export function createIconSet<GM extends GlyphMap>(glyphMap: GM, postScriptName: string, fontFileName: string, fontStyle?: TextProps['style']): IconComponent<GM>;
export function createIconSet<GM extends GlyphMap>(glyphMap: GM, options: CreateIconSetOptions): IconComponent<GM>;
export function createIconSet<GM extends GlyphMap>(glyphMap: GM, postScriptNameOrOptions: string | CreateIconSetOptions, fontFileNameParam?: string, fontStyleParam?: TextProps['style']): IconComponent<GM> {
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
  const styleOverrides: TextProps['style'] = {
    fontFamily: fontReference,
    fontWeight: 'normal',
    fontStyle: 'normal'
  };
  const fontSource = typeof postScriptNameOrOptions === 'object' && postScriptNameOrOptions?.fontSource;
  const resolveGlyph = (name: keyof GM): string => {
    const glyph = glyphMap[name] || '?';
    if (typeof glyph === 'number') {
      return String.fromCodePoint(glyph);
    }
    return glyph;
  };
  const Icon = (_props: IconProps<keyof GM>) => {
    const [, props] = splitProps(_props, ["name", "size", "color", "style", "allowFontScaling", "innerRef", "children"]);
    const canUseDynamicLoading = !!fontSource && isDynamicLoadingEnabled();
    const [isFontLoaded, setIsFontLoaded] = createSignal(canUseDynamicLoading ? dynamicLoader.isLoaded(fontReference) : true);
    const glyph = createMemo(() => isFontLoaded() && _props.name ? resolveGlyph(_props.name) : '');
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
    const styleDefaults = createMemo(() => ({
      fontSize: _props.size === undefined ? DEFAULT_ICON_SIZE : _props.size,
      color: _props.color === undefined ? DEFAULT_ICON_COLOR : _props.color
    }));
    const newProps = createMemo((): TextProps => ({
      ...props,
      style: [styleDefaults(), _props.style, styleOverrides, fontStyle],
      allowFontScaling: _props.allowFontScaling === undefined ? false : _props.allowFontScaling
    }));
    return <text ref={bindHostRefProp(() => _props.innerRef ?? void 0)} selectable={false} {...newProps()}>
        {glyph()}
        {_props.children}
      </text>;
  };
  const WrappedIcon = (_props2: IconProps<keyof typeof glyphMap> & {
    ref?: import("solid-js").Ref<import("@symbiote-native/solid").IHostInstance>;
  }) => {
    const [, props] = splitProps(_props2, ["ref"]);
    return <Icon innerRef={forwardHostRefProp(_props2.ref)} {...props} />;
  };
  WrappedIcon.displayName = `Icon(${postScriptName})`;
  const imageSourceCache = createIconSourceCache();
  const getImageSource: GetImageSourceIconFunc<keyof GM> = async (name: keyof GM, sizeOrOptions?: number | GetImageSourceOptions, color?: TextStyle['color']) => {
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
  const getImageSourceSync: GetImageSourceSyncIconFunc<keyof GM> = (name: keyof GM, sizeOrOptions?: number | GetImageSourceOptions, color?: TextStyle['color']) => {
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
