import { useCallback, useEffect, useRef, useState } from 'react';
import { registerComponent } from '@symbiote-native/engine';
import PagerView, { type PagerViewRef } from '../scratch/generated/pager-view';
import { ScreenHero } from '../components/ScreenHero';
import { ActionButton } from '../components/ActionButton';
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

const pages = [1, 2, 3, 4, 5];
type IPageProps = { page: number; track: (page: number) => () => void };

function Page({ page, track }: IPageProps) {
  useEffect(() => track(page), [page, track]);
  return (
    <view className="log-card flex1" testID={`pager-page-${page}`}>
      <text className="hero-title">{`Page ${page} of ${pages.length}`}</text>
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
  return (
    <scroll-view className="screen" contentInsetAdjustmentBehavior="automatic">
      <view className="scroll-content">
        <ScreenHero
          route={ROUTE_NAME.PagerView}
          title="Pager View"
          body="Swipe or jump to the last page. Only visited pages stay mounted."
        />
        <view className="pager-preview">
          <PagerView
            ref={pager}
            lazy
            lazyPreloadDistance={0}
            style={pagerStyle}
            onPageSelected={event => select(event.nativeEvent.position + 1)}
          >
            {pages.map(page => (
              <view key={page} collapsable={false}>
                <Page page={page} track={track} />
              </view>
            ))}
          </PagerView>
        </view>
        <view className="log-card">
          <text
            testID="pager-selection"
            className="info-text"
          >{`Selected ${selected}`}</text>
          <text
            testID="pager-mounted"
            className="info-text"
          >{`Mounted ${mounted.join(', ')}`}</text>
          <ActionButton
            title="Animate to first"
            color={LINE_COLOR.presentation}
            testID="pager-first"
            onPress={() => pager.current?.setPage(0)}
          />
          <ActionButton
            title="Jump to last"
            color={LINE_COLOR.presentation}
            testID="pager-last"
            onPress={() =>
              pager.current?.setPageWithoutAnimation(pages.length - 1)
            }
          />
        </view>
      </view>
    </scroll-view>
  );
}

const pagerStyle = { flex: 1 };
