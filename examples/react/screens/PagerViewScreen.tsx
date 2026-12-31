import { useState, useCallback, useEffect, useRef } from 'react';
import { registerComponent } from '@symbiote-native/engine';
import PagerView, { type PagerViewRef } from '@symbiote-native/pager-view/react';
import { ActionButton } from '../components/ActionButton';
import { ScreenHero } from '../components/ScreenHero';
import { LINE_COLOR, NAV_LINE } from '../navigation-lines';
import { ROUTE_NAME } from '../routes';

type ISlideSpec = {
  number: number;
  tag: string;
  caption: string;
  accent: string;
};

const SLIDES: readonly ISlideSpec[] = [
  {
    number: 1,
    tag: 'INITIAL',
    caption: 'Mounted at startup with lazy preload distance 0.',
    accent: LINE_COLOR[NAV_LINE.Presentation],
  },
  {
    number: 2,
    tag: 'SWIPE',
    caption: 'Mounts on first visit and stays warm when swiping back.',
    accent: LINE_COLOR[NAV_LINE.Structure],
  },
  {
    number: 3,
    tag: 'SKIPPED ON JUMP',
    caption: 'Never mounts when jumping directly from page 1 to 5.',
    accent: LINE_COLOR[NAV_LINE.Styling],
  },
  {
    number: 4,
    tag: 'ON DEMAND',
    caption: 'Waits until a swipe or command actually lands here.',
    accent: LINE_COLOR[NAV_LINE.Performance],
  },
  {
    number: 5,
    tag: 'FINAL',
    caption: 'Reached via setPageWithoutAnimation without mounting 2–4.',
    accent: LINE_COLOR[NAV_LINE.Routing],
  },
];

const ACCENT = LINE_COLOR[NAV_LINE.Presentation];
const INACTIVE_DOT = '#28405d';
const MOUNTED_DOT = '#4b6b8f';

function dotColor(
  accent: string,
  isCurrent: boolean,
  isMounted: boolean,
): string {
  if (isCurrent) return accent;
  if (isMounted) return MOUNTED_DOT;
  return INACTIVE_DOT;
}

// `RNCViewPager` emits these on iOS without a legacy view manager
registerComponent('RNCViewPager', {
  events: ['PageScroll', 'PageSelected', 'PageScrollStateChanged'].map(
    name => ({
      raw: `top${name}`,
      listener: name.charAt(0).toLowerCase() + name.slice(1),
      direct: true,
    }),
  ),
});

type IPageProps = { slide: ISlideSpec; track: (page: number) => () => void };
function Page({ slide, track }: IPageProps) {
  useEffect(() => track(slide.number), [slide, track]);
  return (
    <view className="pkg-pager-slide" testID={`pager-page-${slide.number}`}>
      <view
        className="pkg-pager-bar"
        style={{ backgroundColor: slide.accent }}
      />
      <view className="pkg-pager-slide-body">
        <view className="pkg-pager-slide-top">
          <view
            className="pkg-pager-num"
            style={{ backgroundColor: slide.accent }}
          >
            <text className="pkg-pager-num-text">{`0${slide.number}`}</text>
          </view>
          <view className="pkg-pill">
            <text className="pkg-pill-text" style={{ color: slide.accent }}>
              {slide.tag}
            </text>
          </view>
        </view>
        <view className="pkg-card-header-copy">
          <text className="pkg-pager-title">
            {`Page ${slide.number} of ${SLIDES.length}`}
          </text>
          <text className="pkg-pager-caption">{slide.caption}</text>
        </view>
      </view>
    </view>
  );
}
export function PagerViewScreen() {
  const pager = useRef<PagerViewRef>(null);
  const [selected, select] = useState(1);
  const [mounted, update] = useState<number[]>([]);
  const track = useCallback((page: number) => {
    update(current => [...current, page].sort((a, b) => a - b));
    return () => update(current => current.filter(value => value !== page));
  }, []);
  const first = () => pager.current?.setPage(0);
  const last = () => pager.current?.setPageWithoutAnimation(SLIDES.length - 1);
  return (
    <scroll-view
      className="screen"
      contentContainerStyle="scroll-content"
      contentInsetAdjustmentBehavior="automatic"
    >
      <ScreenHero
        route={ROUTE_NAME.PagerView}
        title="Pager View"
        body="Swipe between slides or jump to the end. Each page mounts lazily on first visit."
      />
      <view className="pkg-pager">
        <PagerView
          ref={pager}
          lazy={true}
          lazyPreloadDistance={0}
          initialPage={0}
          style={pagerStyle}
          onPageSelected={event => {
            select(event.nativeEvent.position + 1);
          }}
        >
          {SLIDES.map(slide => (
            <view key={slide.number} collapsable={false}>
              <Page slide={slide} track={track} />
            </view>
          ))}
        </PagerView>
      </view>
      <view className="pkg-dots">
        {SLIDES.map(slide => {
          const isCurrent = selected === slide.number;
          const isMounted = mounted.includes(slide.number);
          return (
            <view
              key={slide.number}
              className="pkg-dot"
              style={{
                width: isCurrent ? 24 : 8,
                backgroundColor: dotColor(slide.accent, isCurrent, isMounted),
              }}
            />
          );
        })}
      </view>
      <view className="pkg-card">
        <view className="pkg-card-header">
          <view className="pkg-card-header-copy">
            <text className="pkg-eyebrow">LAZY LIFECYCLE</text>
            <text className="pkg-card-title">Mounted pages</text>
          </view>
          <view className="pkg-pill">
            <text className="pkg-pill-text" style={{ color: ACCENT }}>
              PRELOAD 0
            </text>
          </view>
        </view>
        <view className="pkg-metric-row">
          <view className="pkg-metric-tile">
            <text className="pkg-eyebrow">ACTIVE SLIDE</text>
            <text
              className="pkg-metric-value-sm"
              testID="pager-selection"
            >{`Selected ${selected}`}</text>
          </view>
          <view className="pkg-metric-tile">
            <text className="pkg-eyebrow">IN MEMORY</text>
            <text
              className="pkg-metric-value-sm"
              testID="pager-mounted"
            >{`Mounted ${mounted.join(', ')}`}</text>
          </view>
        </view>
        <view className="pkg-actions-stretch">
          <view className="flex1">
            <ActionButton
              color={ACCENT}
              title="Animate to first"
              testID="pager-first"
              onPress={first}
            />
          </view>
          <view className="flex1">
            <ActionButton
              color={LINE_COLOR[NAV_LINE.Routing]}
              title="Jump to last"
              testID="pager-last"
              onPress={last}
            />
          </view>
        </view>
      </view>
    </scroll-view>
  );
}
const pagerStyle = { flex: 1 };
