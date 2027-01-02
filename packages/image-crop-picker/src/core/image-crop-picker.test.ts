import { afterEach, describe, expect, it, vi } from 'vitest';

const mockOpenPicker = vi.fn();
const mockOpenCamera = vi.fn();
const mockOpenCropper = vi.fn();
const mockClean = vi.fn();
const mockCleanSingle = vi.fn();

const mockModule = {
  openPicker: mockOpenPicker,
  openCamera: mockOpenCamera,
  openCropper: mockOpenCropper,
  clean: mockClean,
  cleanSingle: mockCleanSingle,
};

afterEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  delete (globalThis as Record<string, unknown>).__turboModuleProxy;
  delete (globalThis as Record<string, unknown>).nativeModuleProxy;
});

async function loadImageCropPicker() {
  return import('./index');
}

describe('@symbiote-native/image-crop-picker', () => {
  it('forwards picker, camera, cropper, and cleanup calls to RNCImageCropPicker', async () => {
    (globalThis as Record<string, unknown>).__turboModuleProxy = (name: string) =>
      name === 'RNCImageCropPicker' ? mockModule : undefined;

    const sampleImage = {
      path: '/tmp/photo.jpg',
      width: 800,
      height: 600,
      mime: 'image/jpeg',
      size: 12_345,
    };
    mockOpenPicker.mockResolvedValueOnce(sampleImage);
    mockOpenCamera.mockResolvedValueOnce(sampleImage);
    mockOpenCropper.mockResolvedValueOnce(sampleImage);
    mockClean.mockResolvedValueOnce(undefined);
    mockCleanSingle.mockResolvedValueOnce(undefined);

    const mod = await loadImageCropPicker();
    expect(mod.default).toBe(mockModule);

    await expect(mod.openPicker({ mediaType: 'photo', cropping: true })).resolves.toEqual(
      sampleImage,
    );
    expect(mockOpenPicker).toHaveBeenCalledWith({ mediaType: 'photo', cropping: true });

    await expect(mod.openCamera({ mediaType: 'photo' })).resolves.toEqual(sampleImage);
    expect(mockOpenCamera).toHaveBeenCalledWith({ mediaType: 'photo' });

    await expect(
      mod.openCropper({ mediaType: 'photo', path: '/tmp/photo.jpg' }),
    ).resolves.toEqual(sampleImage);
    expect(mockOpenCropper).toHaveBeenCalledWith({
      mediaType: 'photo',
      path: '/tmp/photo.jpg',
    });

    await mod.clean();
    expect(mockClean).toHaveBeenCalledTimes(1);

    await mod.cleanSingle('/tmp/photo.jpg');
    expect(mockCleanSingle).toHaveBeenCalledWith('/tmp/photo.jpg');
  });

  it('throws when RNCImageCropPicker turbo module is unavailable', async () => {
    await expect(loadImageCropPicker()).rejects.toThrow(/RNCImageCropPicker/);
  });
});
