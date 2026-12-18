<script lang="ts">
import { registerComponent } from '@symbiote-native/engine';

registerComponent('RNCViewPager', {
  events: ['PageScroll', 'PageSelected', 'PageScrollStateChanged'].map(
    name => ({
      raw: `top${name}`,
      listener: name.charAt(0).toLowerCase() + name.slice(1),
      direct: true,
    }),
  ),
});
</script>

<script setup lang="ts">
import { ref, shallowRef } from 'vue';
import PagerView, {
  type PagerViewMethods,
} from '../scratch/generated/pager-view';
import ActionButton from '../components/ActionButton.vue';
import PackagePanel from './PackagePanel.vue';
import PackageCardHeader from './PackageCardHeader.vue';
import { LINE_COLOR, NAV_LINE } from '../navigation-lines';
import { ROUTE_NAME } from '../routes';
import PagerPage from './PagerPage.vue';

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

const pager = shallowRef<PagerViewMethods | null>(null);
const selected = ref(1);
const mounted = ref(new Set<number>());
const first = () => pager.value?.setPage(0);
const last = () => pager.value?.setPageWithoutAnimation(SLIDES.length - 1);
</script>
<template>
  <PackagePanel
    :route="ROUTE_NAME.PagerView"
    title="Pager View"
    body="Swipe between slides or jump to the end. Each page mounts lazily on first visit."
  >
    <template #preview>
      <PagerView
        ref="pager"
        :lazy="true"
        :lazy-preload-distance="0"
        :initial-page="0"
        class="pkg-pager"
        @page-selected="selected = $event.nativeEvent.position + 1"
      >
        <view
          v-for="slide in SLIDES"
          :key="slide.number"
          :collapsable="false"
        >
          <PagerPage
            v-bind="slide"
            :total="SLIDES.length"
            @mount-page="mounted.add($event)"
            @remove-page="mounted.delete($event)"
          />
        </view>
      </PagerView>
      <view class="pkg-dots">
        <view
          v-for="slide in SLIDES"
          :key="slide.number"
          :class="
            selected === slide.number ? 'pkg-dot pkg-dot-current' : 'pkg-dot'
          "
          :style="{
            backgroundColor: dotColor(
              slide.accent,
              selected === slide.number,
              mounted.has(slide.number),
            ),
          }"
        />
      </view>
    </template>
    <PackageCardHeader
      eyebrow="LAZY LIFECYCLE"
      title="Mounted pages"
      pill-text="PRELOAD 0"
      :pill-color="ACCENT"
    />
    <view class="pkg-metric-row">
      <view class="pkg-metric-tile">
        <text class="pkg-eyebrow">
          ACTIVE SLIDE
        </text>
        <text
          class="pkg-metric-value-sm"
          testID="pager-selection"
        >
          Selected {{ selected }}
        </text>
      </view>
      <view class="pkg-metric-tile">
        <text class="pkg-eyebrow">
          IN MEMORY
        </text>
        <text
          class="pkg-metric-value-sm"
          testID="pager-mounted"
        >
          Mounted {{ [...mounted].sort().join(', ') }}
        </text>
      </view>
    </view>
    <view class="pkg-actions-stretch">
      <view class="flex1">
        <ActionButton
          :color="ACCENT"
          title="Animate to first"
          testID="pager-first"
          :on-press="first"
        />
      </view>
      <view class="flex1">
        <ActionButton
          :color="LINE_COLOR[NAV_LINE.Routing]"
          title="Jump to last"
          testID="pager-last"
          :on-press="last"
        />
      </view>
    </view>
  </PackagePanel>
</template>
