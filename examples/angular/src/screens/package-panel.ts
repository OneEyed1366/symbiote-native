import { Component, input, output } from '@angular/core';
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
    [testID]="route() === 'SafeAreaContext' ? 'safe-area-screen' : undefined"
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
export const accent = LINE_COLOR.presentation;

@Component({
  selector: 'PackageCardHeader',
  standalone: true,
  imports: [SYMBIOTE_ELEMENTS],
  template: `
    <view class="pkg-card-header">
      <view class="pkg-card-header-copy">
        <text class="pkg-eyebrow">{{ eyebrow() }}</text>
        <text class="pkg-card-title">{{ title() }}</text>
      </view>
      <view class="pkg-pill">
        <text
          class="pkg-pill-text"
          [style]="{ color: color() }"
          [testID]="pillTestID()"
          >{{ pill() }}</text
        >
      </view>
    </view>
  `,
})
export class PackageCardHeader {
  readonly eyebrow = input.required<string>();
  readonly title = input.required<string>();
  readonly pill = input.required<string>();
  readonly color = input<string>(accent);
  readonly pillTestID = input<string>();
}

@Component({
  selector: 'PackageChoice',
  standalone: true,
  imports: [SYMBIOTE_ELEMENTS],
  template: `
    <pressable
      [class]="
        selected()
          ? 'choice-chip pkg-choice pkg-choice-selected'
          : 'choice-chip pkg-choice'
      "
      [testID]="testID()"
      (press)="choose.emit()"
    >
      <text
        class="choice-chip-text"
        [style]="{ color: selected() ? '#0b1622' : color }"
        >{{ label() }}</text
      >
    </pressable>
  `,
})
export class PackageChoice {
  readonly color = accent;
  readonly label = input.required<string>();
  readonly testID = input.required<string>();
  readonly selected = input.required<boolean>();
  readonly choose = output<void>();
}

export const PANEL_IMPORTS = [
  PackagePanel,
  PackageCardHeader,
  ActionButton,
  SYMBIOTE_ELEMENTS,
];
