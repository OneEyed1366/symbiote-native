import { defineComponent, onMounted, onUnmounted, ref } from 'vue';
import { StyleSheet } from '@symbiote-native/vue';
import { registerComponent } from '@symbiote-native/engine';
import PagerView, {
  type PagerViewMethods,
} from '../scratch/generated/pager-view';
import { ActionButton } from '../components/ActionButton';
import { ScreenHero } from '../components/ScreenHero';
import { LINE_COLOR, NAV_LINE } from '../navigation-lines';
import { ROUTE_NAME } from '../routes';

const pages = [1, 2, 3, 4, 5];
const accent = LINE_COLOR[NAV_LINE.Presentation];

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
    if (hasCommands(pager)) pager.setPageWithoutAnimation(pages.length - 1);
  };
  const selected = ref(1);
  const mounted = ref(new Set<number>());
  const Page = defineComponent<{ number: number }>(
    props => {
      onMounted(() => mounted.value.add(props.number));
      onUnmounted(() => mounted.value.delete(props.number));
      return () => (
        <view
          class="log-card"
          style={styles.page}
          testID={`pager-page-${props.number}`}
        >
          <text class="hero-title">
            Page {props.number} of {pages.length}
          </text>
        </view>
      );
    },
    { props: ['number'] },
  );
  const renderPages = () =>
    pages.map(number => (
      <view key={number} collapsable={false}>
        <Page number={number} />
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
        body="Swipe between pages or jump to the end. Each page loads on its first visit and stays mounted."
      />
      <PagerView
        ref={attach}
        lazy={true}
        lazyPreloadDistance={0}
        initialPage={0}
        style={styles.pager}
        onPageSelected={event => {
          selected.value = event.nativeEvent.position + 1;
        }}
      >
        {renderPages()}
      </PagerView>
      <view class="log-card">
        <text class="hero-title">Lazy loading</text>
        <text
          class="info-text"
          testID="pager-selection"
        >{`Selected ${selected.value}`}</text>
        <text
          class="info-text"
          testID="pager-mounted"
        >{`Mounted ${[...mounted.value].sort().join(', ')}`}</text>
        <view style={styles.actions}>
          <ActionButton
            color={accent}
            title="Animate to first"
            testID="pager-first"
            onPress={first}
          />
          <ActionButton
            color={accent}
            title="Jump to last"
            testID="pager-last"
            onPress={last}
          />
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

const styles = StyleSheet.create({
  pager: { height: 180 },
  page: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
});
