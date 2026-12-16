import { Component, input } from '@angular/core';
import { SYMBIOTE_ELEMENTS } from '@symbiote-native/angular';
import { registerComponent } from '@symbiote-native/engine';
import { ScreenHero } from '../components/ScreenHero';
import { ActionButton } from '../components/ActionButton';
import { LINE_COLOR, type ITourRouteName } from '../navigation-lines';

function registerEvents(view: string, names: string[], direct: boolean) {
  registerComponent(view, {
    events: names.map(name => ({
      raw: `top${name}`,
      listener: name.charAt(0).toLowerCase() + name.slice(1),
      direct,
    })),
  });
}
registerEvents('RNCPicker', ['Change'], false);
registerEvents(
  'RNCViewPager',
  ['PageScroll', 'PageSelected', 'PageScrollStateChanged'],
  true,
);
registerEvents(
  'LottieAnimationView',
  ['AnimationFinish', 'AnimationLoaded', 'AnimationFailure'],
  false,
);
registerEvents(
  'RNCWebView',
  [
    'Message',
    'LoadingStart',
    'LoadingFinish',
    'LoadingError',
    'LoadingProgress',
    'ShouldStartLoadWithRequest',
  ],
  true,
);

@Component({
  selector: 'PackagePanel',
  standalone: true,
  imports: [ScreenHero, SYMBIOTE_ELEMENTS],
  template: ` <scroll-view
    class="screen"
    contentInsetAdjustmentBehavior="automatic"
  >
    <view class="scroll-content">
      <ScreenHero [route]="route()" [title]="title()" [body]="body()" />
      <ng-content />
    </view>
  </scroll-view>`,
})
export class PackagePanel {
  readonly route = input.required<ITourRouteName>();
  readonly title = input.required<string>();
  readonly body = input.required<string>();
}
export const PANEL_IMPORTS = [PackagePanel, ActionButton, SYMBIOTE_ELEMENTS];
export const accent = LINE_COLOR.presentation;
