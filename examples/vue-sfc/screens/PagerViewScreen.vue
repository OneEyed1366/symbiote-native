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
import ScreenHero from '../components/ScreenHero.vue';
import { LINE_COLOR, NAV_LINE } from '../navigation-lines';
import { ROUTE_NAME } from '../routes';
import PagerPage from './PagerPage.vue';
import './pager.css';

const total = 5;
const accent = LINE_COLOR[NAV_LINE.Presentation];
const pager = shallowRef<PagerViewMethods | null>(null);
const selected = ref(1);
const mounted = ref(new Set<number>());
const first = () => pager.value?.setPage(0);
const last = () => pager.value?.setPageWithoutAnimation(total - 1);
</script>

<template>
  <scroll-view
    class="screen"
    content-container-style="scroll-content"
    contentInsetAdjustmentBehavior="automatic"
  >
    <ScreenHero
      :route="ROUTE_NAME.PagerView"
      title="Pager View"
      body="Swipe between pages or jump to the end. Each page loads on its first visit and stays mounted."
    />
    <PagerView
      ref="pager"
      :lazy="true"
      :lazy-preload-distance="0"
      :initial-page="0"
      class="pager-frame"
      @page-selected="selected = $event.nativeEvent.position + 1"
    >
      <view v-for="number in total" :key="number" :collapsable="false">
        <PagerPage
          :number="number"
          :total="total"
          @mount-page="mounted.add($event)"
          @remove-page="mounted.delete($event)"
        />
      </view>
    </PagerView>
    <view class="log-card">
      <text class="hero-title">Lazy loading</text>
      <text class="info-text" testID="pager-selection">{{
        `Selected ${selected}`
      }}</text>
      <text class="info-text" testID="pager-mounted">{{
        `Mounted ${[...mounted].sort().join(', ')}`
      }}</text>
      <view class="pager-actions">
        <ActionButton
          :color="accent"
          title="Animate to first"
          testID="pager-first"
          :on-press="first"
        />
        <ActionButton
          :color="accent"
          title="Jump to last"
          testID="pager-last"
          :on-press="last"
        />
      </view>
    </view>
  </scroll-view>
</template>
