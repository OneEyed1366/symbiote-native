import { createSignal } from 'solid-js';
import { registerComponent, type ISymbioteNode } from '@symbiote-native/engine';
import PagerView, { type PagerViewRef } from '../scratch/generated/pager-view';
import { DrawNode } from '../scratch/generated/pager-view/draw-node';
import { drawData } from '../scratch/generated/pager-view/ported-component';
import { ActionButton } from '../components/ActionButton';
import { ScreenHero } from '../components/ScreenHero';
import { LINE_COLOR } from '../navigation-lines';
import { ROUTE_NAME } from '../routes';

registerComponent('RNCViewPager', {
  events: ['PageScroll', 'PageSelected', 'PageScrollStateChanged'].map(
    name => ({
      raw: `top${name}`,
      listener: name.charAt(0).toLowerCase() + name.slice(1),
      direct: true,
    }),
  ),
});

const pageCount = 5;
const fill = { flex: 1 };
export function PagerViewScreen() {
  let pager: PagerViewRef | null = null;
  function attach(node: PagerViewRef | ISymbioteNode | null) {
    pager = node && 'setPage' in node ? node : null;
  }
  const [selected, select] = createSignal(1);
  const pages = DrawNode(() =>
    Array.from({ length: pageCount }, (_, index) =>
      drawData({
        type: 'view',
        props: {
          key: index,
          collapsable: false,
          testID: `pager-page-${index + 1}`,
        },
        children: drawData({
          type: 'text',
          props: { class: 'hero-title' },
          children: `Page ${index + 1} of ${pageCount}`,
        }),
      }),
    ),
  );
  return (
    <scroll-view class="screen" contentInsetAdjustmentBehavior="automatic">
      <view class="scroll-content">
        <ScreenHero
          route={ROUTE_NAME.PagerView}
          title="Pager View"
          body="Swipe between pages or use the buttons to jump to either end."
        />
        <view class="pager-preview">
          <PagerView
            lazy
            lazyPreloadDistance={0}
            ref={attach}
            style={fill}
            onPageSelected={event => {
              select(event.nativeEvent.position + 1);
            }}
          >
            {pages}
          </PagerView>
        </view>
        <text
          class="info-text"
          testID="pager-selection"
        >{`Selected ${selected()}`}</text>
        <ActionButton
          title="Animate to first"
          color={LINE_COLOR.presentation}
          testID="pager-first"
          onPress={() => pager?.setPage(0)}
        />
        <ActionButton
          title="Jump to last"
          color={LINE_COLOR.presentation}
          testID="pager-last"
          onPress={() => pager?.setPageWithoutAnimation(pageCount - 1)}
        />
      </view>
    </scroll-view>
  );
}
