import ImageCropPicker from './NativeImageCropPicker';

export default ImageCropPicker;
export const openPicker = ImageCropPicker.openPicker;
export const openCamera = ImageCropPicker.openCamera;
export const openCropper = ImageCropPicker.openCropper;
export const clean = ImageCropPicker.clean;
export const cleanSingle = ImageCropPicker.cleanSingle;

export type {
  IAnyOptions,
  ICommonOptions,
  ICompressVideoPresets,
  ICropRect,
  ICropperOptions,
  IImage,
  IImageCropPicker,
  IImageOptions,
  IImageOrVideo,
  IImageVideoCommon,
  IMediaType,
  IOptions,
  IPickerErrorCode,
  IPickerErrorCodeAndroid,
  IPickerErrorCodeCommon,
  IPickerErrorCodeIOS,
  IPossibleArray,
  ISmartAlbums,
  IVideo,
  IVideoOptions,
} from './types';
export type {
  IImageCropPickerSpec,
  IRawPickerOptions,
  IRawPickerResponse,
} from './NativeImageCropPicker';
