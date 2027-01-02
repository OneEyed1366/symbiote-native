export const IOS_IMMUTABLE_PROP_NAMES = [
  'allowsInlineMediaPlayback',
  'allowsPictureInPictureMediaPlayback',
  'allowsAirPlayForMediaPlayback',
  'incognito',
  'mediaPlaybackRequiresUserAction',
  'dataDetectorTypes',
  'removeIosKeyboardObserver',
] as const;

export type IIosImmutablePropName = (typeof IOS_IMMUTABLE_PROP_NAMES)[number];

export function warnImmutablePropChange(name: IIosImmutablePropName): void {
  console.warn(
    `Changes to property ${name} do nothing after the initial render.`,
  );
}
