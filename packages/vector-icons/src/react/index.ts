export type {
  ICreateIconSetOptions as CreateIconSetOptions,
  IIconComponent as IconComponent,
  IIconProps as IconProps,
} from './create-icon-set';
export { createIconSet } from './create-icon-set';
export { DEFAULT_ICON_COLOR, DEFAULT_ICON_SIZE } from '../core/defaults';
export {
  isDynamicLoadingEnabled,
  isDynamicLoadingSupported,
  setDynamicLoadingEnabled,
  setDynamicLoadingErrorCallback,
} from '../core/dynamicLoading/dynamic-loading-setting';
