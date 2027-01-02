import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import { ScreenHero } from '../../components/ScreenHero';
import type { ITourRouteName } from '../../navigation-lines';

type IPanelOptions = {
  route: ITourRouteName;
  title: string;
  body: string;
  content: JSX.Element;
};

export function renderPackagePanel(options: IPanelOptions) {
  return (
    <scroll-view
      class="screen"

      contentInsetAdjustmentBehavior="automatic"
    >
      <view class="scroll-content">
        <ScreenHero
          route={options.route}
          title={options.title}
          body={options.body}
        />
        <view class="pkg-card">{options.content}</view>
      </view>
    </scroll-view>
  );
}

type ICardHeaderProps = {
  eyebrow: string;
  title: string;
  pillText: string;
  pillColor: string;
  pillTestID?: string;
};

export function PackageCardHeader(props: ICardHeaderProps) {
  return (
    <view class="pkg-card-header">
      <view class="pkg-card-header-copy">
        <text class="pkg-eyebrow">{props.eyebrow}</text>
        <text class="pkg-card-title">{props.title}</text>
      </view>
      <view class="pkg-pill">
        <text
          class="pkg-pill-text"
          style={{ color: props.pillColor }}
          testID={props.pillTestID}
        >
          {props.pillText}
        </text>
      </view>
    </view>
  );
}
