# @symbiote-native/image-crop-picker

SymbioteNative wrapper for `react-native-image-crop-picker`.

## Install

```sh
npx @symbiote-native/cli add image-crop-picker
```

Or install `@symbiote-native/image-crop-picker` directly and rebuild the native app.

## Use it

```ts
import ImageCropPicker from '@symbiote-native/image-crop-picker';

const image = await ImageCropPicker.openPicker({
  width: 300,
  height: 400,
  cropping: true,
});
```

Every adapter entry (`./react`, `./vue`, `./svelte`, `./solid`, `./angular`) re-exports the same framework-agnostic API.

## API

### Methods

| Method | Signature | Description |
| --- | --- | --- |
| `openPicker` | `(options: IRawPickerOptions) => Promise<IRawPickerResponse>` | Opens the native photo/video picker with optional cropping. |
| `openCamera` | `(options: IRawPickerOptions) => Promise<IRawPickerResponse>` | Opens the native camera to capture media. |
| `openCropper` | `(options: IRawPickerOptions) => Promise<IRawPickerResponse>` | Opens the cropper for an existing local image path. |
| `clean` | `() => Promise<void>` | Removes all temporary files created by the picker. |
| `cleanSingle` | `(path: string) => Promise<void>` | Removes a single temporary file at the given path. |

## Test it

```sh
pnpm --filter @symbiote-native/image-crop-picker test
```
