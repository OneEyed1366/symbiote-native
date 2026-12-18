import { defineComponent, onMounted, onUnmounted, ref } from 'vue';
import { registerComponent } from '@symbiote-native/engine';
import PagerView, {
  type PagerViewMethods,
} from '../scratch/generated/pager-view';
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

function dotColor(accent: string, isCurrent: boolean, isMounted: boolean): string {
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

export const PagerViewScreen = defineComponent(() => {
  let pager: unknown;
  function attach(instance: unknown) {
    pager = instance;
  }
  // `setPage` is a getter that throws until the native view mounts
  const first = () => {
    if (hasCommands(pager)) pager.setPage(0);
  };
  const last = () => {
    if (hasCommands(pager)) pager.setPageWithoutAnimation(SLIDES.length - 1);
  };
  const selected = ref(1);
  const mounted = ref(new Set<number>());

  const Page = defineComponent<{ slide: ISlideSpec }>(
    props => {
      onMounted(() => mounted.value.add(props.slide.number));
      onUnmounted(() => mounted.value.delete(props.slide.number));
      return () => (
        <view
          class="pkg-pager-slide"
          testID={`pager-page-${props.slide.number}`}
        >
          <view
            class="pkg-pager-bar"
            style={{ backgroundColor: props.slide.accent }}
          />
          <view class="pkg-pager-slide-body">
            <view class="pkg-pager-slide-top">
              <view
                class="pkg-pager-num"
                style={{ backgroundColor: props.slide.accent }}
              >
                <text class="pkg-pager-num-text">
                  {`0${props.slide.number}`}
                </text>
              </view>
              <view class="pkg-pill">
                <text
                  class="pkg-pill-text"
                  style={{ color: props.slide.accent }}
                >
                  {props.slide.tag}
                </text>
              </view>
            </view>
            <view class="pkg-card-header-copy">
              <text class="pkg-pager-title">
                {`Page ${props.slide.number} of ${SLIDES.length}`}
              </text>
              <text class="pkg-pager-caption">{props.slide.caption}</text>
            </view>
          </view>
        </view>
      );
    },
    { props: ['slide'] },
  );

  const renderPages = () =>
    SLIDES.map(slide => (
      <view key={slide.number} collapsable={false}>
        <Page slide={slide} />
      </view>
    ));

  return () => (
    <scroll-view
      class="screen"
      contentContainerStyle="scroll-content"
      contentInsetAdjustmentBehavior="automatic"
    >
      <ScreenHero
        route={ROUTE_NAME.PagerView}
        title="Pager View"
        body="Swipe between slides or jump to the end. Each page mounts lazily on first visit."
      />
      <PagerView
        ref={attach}
        lazy={true}
        lazyPreloadDistance={0}
        initialPage={0}
        class="pkg-pager"
        onPageSelected={event => {
          selected.value = event.nativeEvent.position + 1;
        }}
      >
        {renderPages()}
      </PagerView>
      <view class="pkg-dots">
        {SLIDES.map(slide => {
          const isCurrent = selected.value === slide.number;
          const isMounted = mounted.value.has(slide.number);
          return (
            <view
              key={slide.number}
              class={isCurrent ? 'pkg-dot pkg-dot-current' : 'pkg-dot'}
              style={{
                backgroundColor: dotColor(slide.accent, isCurrent, isMounted),
              }}
            />
          );
        })}
      </view>
      <view class="pkg-card">
        <view class="pkg-card-header">
          <view class="pkg-card-header-copy">
            <text class="pkg-eyebrow">LAZY LIFECYCLE</text>
            <text class="pkg-card-title">Mounted pages</text>
          </view>
          <view class="pkg-pill">
            <text class="pkg-pill-text" style={{ color: ACCENT }}>
              PRELOAD 0
            </text>
          </view>
        </view>
        <view class="pkg-metric-row">
          <view class="pkg-metric-tile">
            <text class="pkg-eyebrow">ACTIVE SLIDE</text>
            <text
              class="pkg-metric-value-sm"
              testID="pager-selection"
            >{`Selected ${selected.value}`}</text>
          </view>
          <view class="pkg-metric-tile">
            <text class="pkg-eyebrow">IN MEMORY</text>
            <text
              class="pkg-metric-value-sm"
              testID="pager-mounted"
            >{`Mounted ${[...mounted.value].sort().join(', ')}`}</text>
          </view>
        </view>
        <view class="pkg-actions-stretch">
          <view class="flex1">
            <ActionButton
              color={ACCENT}
              title="Animate to first"
              testID="pager-first"
              onPress={first}
            />
          </view>
          <view class="flex1">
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
});

type IPagerCommands = Pick<
  PagerViewMethods,
  'setPage' | 'setPageWithoutAnimation'
>;

function hasCommands(instance: unknown): instance is IPagerCommands {
  if (!instance || typeof instance !== 'object') return false;
  return (
    'setPage' in instance &&
    typeof instance.setPage === 'function' &&
    'setPageWithoutAnimation' in instance &&
    typeof instance.setPageWithoutAnimation === 'function'
  );
}
