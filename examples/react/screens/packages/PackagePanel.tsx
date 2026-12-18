import type { ReactNode } from 'react';
import { ScreenHero } from '../../components/ScreenHero';
import type { ITourRouteName } from '../../navigation-lines';

type IPanelOptions = {
  route: ITourRouteName;
  title: string;
  body: string;
  content: ReactNode;
};

export function renderPackagePanel(options: IPanelOptions) {
  return (
    <scroll-view
      className="screen"
      contentContainerStyle="scroll-content"
      contentInsetAdjustmentBehavior="automatic"
    >
      <ScreenHero
        route={options.route}
        title={options.title}
        body={options.body}
      />
      <view className="pkg-card">{options.content}</view>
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
    <view className="pkg-card-header">
      <view className="pkg-card-header-copy">
        <text className="pkg-eyebrow">{props.eyebrow}</text>
        <text className="pkg-card-title">{props.title}</text>
      </view>
      <view className="pkg-pill">
        <text
          className="pkg-pill-text"
          style={{ color: props.pillColor }}
          testID={props.pillTestID}
        >
          {props.pillText}
        </text>
      </view>
    </view>
  );
}
