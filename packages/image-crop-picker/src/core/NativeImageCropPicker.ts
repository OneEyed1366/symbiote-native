import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from '@symbiote-native/engine';

export type IRawPickerResponse = {
  path: string;
  localIdentifier?: string;
  sourceURL?: string;
  filename?: string;
  width: number;
  height: number;
  mime: string;
  size: number;
  duration?: number;
  data?: string;
  exif?: Record<string, string>;
  cropRect?: {
    width: number;
    height: number;
    x: number;
    y: number;
  };
  creationDate?: string;
  modificationDate?: string;
};

export type IRawPickerOptions = {
  mediaType?: string;
  multiple?: boolean;
  includeBase64?: boolean;
  includeExif?: boolean;
  cropping?: boolean;
  width?: number;
  height?: number;
  cropperActiveWidgetColor?: string;
  cropperStatusBarLight?: boolean;
  cropperNavigationBarLight?: boolean;
  cropperToolbarColor?: string;
  cropperToolbarTitle?: string;
  cropperToolbarWidgetColor?: string;
  cropperCircleOverlay?: boolean;
  freeStyleCropEnabled?: boolean;
  showCropGuidelines?: boolean;
  showCropFrame?: boolean;
  hideBottomControls?: boolean;
  enableRotationGesture?: boolean;
  disableCropperColorSetters?: boolean;
  useFrontCamera?: boolean;
};

export type IImageCropPickerSpec = TurboModule & {
  openPicker(options: IRawPickerOptions): Promise<IRawPickerResponse>;
  openCamera(options: IRawPickerOptions): Promise<IRawPickerResponse>;
  openCropper(options: IRawPickerOptions): Promise<IRawPickerResponse>;
  clean(): Promise<void>;
  cleanSingle(path: string): Promise<void>;
};

export default TurboModuleRegistry.getEnforcing<IImageCropPickerSpec>('RNCImageCropPicker');
