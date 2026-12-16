import { registerComponent } from '@symbiote-native/engine';

function register(name: string, direct: boolean, ...names: string[]) {
  registerComponent(name, {
    events: names.map(event => ({
      raw: `top${event}`,
      listener: event.charAt(0).toLowerCase() + event.slice(1),
      direct,
    })),
  });
}
register('RNCPicker', false, 'Change');
register(
  'RNCViewPager',
  true,
  'PageScroll',
  'PageSelected',
  'PageScrollStateChanged',
);
register(
  'LottieAnimationView',
  false,
  'AnimationFinish',
  'AnimationLoaded',
  'AnimationFailure',
);
register(
  'RNCWebView',
  true,
  'Message',
  'LoadingStart',
  'LoadingFinish',
  'LoadingError',
  'LoadingProgress',
  'ShouldStartLoadWithRequest',
);
