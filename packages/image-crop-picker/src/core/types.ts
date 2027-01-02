import type { IDomRect } from '@symbiote-native/engine';

export type ISmartAlbums =
  | 'Regular'
  | 'SyncedEvent'
  | 'SyncedFaces'
  | 'SyncedAlbum'
  | 'Imported'
  | 'PhotoStream'
  | 'CloudShared'
  | 'Generic'
  | 'Panoramas'
  | 'Videos'
  | 'Favorites'
  | 'Timelapses'
  | 'AllHidden'
  | 'RecentlyAdded'
  | 'Bursts'
  | 'SlomoVideos'
  | 'UserLibrary'
  | 'Screenshots'
  | 'SelfPortraits';

export type ICompressVideoPresets =
  | '640x480'
  | '960x540'
  | '1280x720'
  | '1920x1080'
  | 'HEVC3840x2160'
  | 'LowQuality'
  | 'MediumQuality'
  | 'HighestQuality'
  | 'Passthrough';

export type ICommonOptions = {
  multiple?: boolean;
  minFiles?: number;
  maxFiles?: number;
  waitAnimationEnd?: boolean;
  smartAlbums?: ISmartAlbums[];
  useFrontCamera?: boolean;
  loadingLabelText?: string;
  showsSelectedCount?: boolean;
  sortOrder?: 'none' | 'asc' | 'desc';
  hideBottomControls?: boolean;
  writeTempFile?: boolean;
};

export type IImageOptions = ICommonOptions & {
  mediaType: 'photo';
  width?: number;
  height?: number;
  includeBase64?: boolean;
  includeExif?: boolean;
  forceJpg?: boolean;
  cropping?: boolean;
  avoidEmptySpaceAroundImage?: boolean;
  cropperActiveWidgetColor?: string;
  cropperStatusBarLight?: boolean;
  cropperNavigationBarLight?: boolean;
  cropperToolbarColor?: string;
  cropperToolbarWidgetColor?: string;
  cropperToolbarTitle?: string;
  freeStyleCropEnabled?: boolean;
  cropperTintColor?: string;
  cropperCircleOverlay?: boolean;
  cropperCancelText?: string;
  cropperCancelColor?: string;
  cropperChooseText?: string;
  cropperChooseColor?: string;
  cropperRotateButtonsHidden?: boolean;
  showCropGuidelines?: boolean;
  showCropFrame?: boolean;
  enableRotationGesture?: boolean;
  disableCropperColorSetters?: boolean;
  compressImageMaxWidth?: number;
  compressImageMaxHeight?: number;
  compressImageQuality?: number;
};

export type ICropperOptions = IImageOptions & {
  path: string;
};

export type IVideoOptions = ICommonOptions & {
  mediaType: 'video';
  compressVideoPreset?: ICompressVideoPresets;
};

export type IAnyOptions = Omit<IImageOptions, 'mediaType'> &
  Omit<IVideoOptions, 'mediaType'> & {
    mediaType?: 'any';
  };

export type IOptions = IAnyOptions | IVideoOptions | IImageOptions;

export type ICropRect = IDomRect;

export type IImageVideoCommon = {
  path: string;
  size: number;
  width: number;
  height: number;
  mime: string;
  exif?: Record<string, unknown>;
  localIdentifier?: string;
  sourceURL?: string;
  filename?: string;
  creationDate?: string;
  modificationDate?: string;
};

export type IImage = IImageVideoCommon & {
  data?: string | null;
  cropRect?: ICropRect | null;
};

export type IVideo = IImageVideoCommon & {
  duration: number | null;
};

export type IImageOrVideo = IImage | IVideo;

export type IPickerErrorCodeCommon =
  | 'E_PICKER_CANCELLED'
  | 'E_NO_IMAGE_DATA_FOUND'
  | 'E_NO_LIBRARY_PERMISSION'
  | 'E_NO_CAMERA_PERMISSION'
  | 'E_ERROR_WHILE_CLEANING_FILES';

export type IPickerErrorCodeIOS =
  | 'E_PICKER_CANNOT_RUN_CAMERA_ON_SIMULATOR'
  | 'E_CROPPER_IMAGE_NOT_FOUND'
  | 'E_CANNOT_SAVE_IMAGE'
  | 'E_CANNOT_PROCESS_VIDEO';

export type IPickerErrorCodeAndroid =
  | 'E_ACTIVITY_DOES_NOT_EXIST'
  | 'E_CALLBACK_ERROR'
  | 'E_FAILED_TO_SHOW_PICKER'
  | 'E_FAILED_TO_OPEN_CAMERA'
  | 'E_CAMERA_IS_NOT_AVAILABLE'
  | 'E_CANNOT_LAUNCH_CAMERA';

export type IPickerErrorCode =
  | IPickerErrorCodeCommon
  | IPickerErrorCodeIOS
  | IPickerErrorCodeAndroid;

export type IPossibleArray<O, T> = O extends { multiple: true } ? T[] : T;

export type IMediaType<O> = O extends { mediaType: 'photo' }
  ? IImage
  : O extends { mediaType: 'video' }
    ? IVideo
    : IImageOrVideo;

export type IImageCropPicker = {
  openPicker<O extends IOptions>(options: O): Promise<IPossibleArray<O, IMediaType<O>>>;
  openCamera<O extends IOptions>(options: O): Promise<IPossibleArray<O, IMediaType<O>>>;
  openCropper(options: ICropperOptions): Promise<IImage>;
  clean(): Promise<void>;
  cleanSingle(path: string): Promise<void>;
};
