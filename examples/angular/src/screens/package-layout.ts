import { Component, computed, signal } from '@angular/core';
import {
  SafeAreaProvider,
  initialWindowMetrics,
} from '../../scratch/generated/safe-area-context';
import { PagerView } from '../../scratch/generated/pager-view/PagerView';
import { LINE_COLOR } from '../navigation-lines';
import { accent, PANEL_IMPORTS } from './package-panel';
import { SafeAreaContent } from './package-safe-area';
import { drawSlide, SLIDES } from './package-slide';

@Component({
  standalone: true,
  imports: [SafeAreaProvider, SafeAreaContent],
  template: `
    <SafeAreaProvider [initialMetrics]="initial" [style]="{ flex: 1 }">
      <ng-template><SafeAreaContent /></ng-template>
    </SafeAreaProvider>
  `,
})
export class SafeAreaScreen {
  readonly initial = initialWindowMetrics;
}

@Component({
  standalone: true,
  imports: [PANEL_IMPORTS, PagerView],
  template: `
    <PackagePanel
      route="PagerView"
      title="Pager View"
      body="Swipe between slides or jump to the end. Each page mounts lazily on first visit."
    >
      <PagerView
        #pager
        class="pkg-pager"
        [lazy]="true"
        [lazyPreloadDistance]="0"
        [initialPage]="0"
        [children]="pages"
        [onPageSelected]="select"
      />
      <view class="pkg-dots">
        @for (slide of slides; track slide.number) {
          <view
            [class]="
              selected() === slide.number
                ? 'pkg-dot pkg-dot-current'
                : 'pkg-dot'
            "
            [style]="{ backgroundColor: dot(slide.number, slide.accent) }"
          />
        }
      </view>
      <view class="pkg-card">
        <PackageCardHeader
          eyebrow="LAZY LIFECYCLE"
          title="Mounted pages"
          pill="PRELOAD 0"
        />
        <view class="pkg-metric-row">
          <view class="pkg-metric-tile">
            <text class="pkg-eyebrow">ACTIVE SLIDE</text>
            <text class="pkg-metric-value-sm" testID="pager-selection"
              >Selected {{ selected() }}</text
            >
          </view>
          <view class="pkg-metric-tile">
            <text class="pkg-eyebrow">IN MEMORY</text>
            <text class="pkg-metric-value-sm" testID="pager-mounted"
              >Mounted {{ mountedList() }}</text
            >
          </view>
        </view>
        <view class="pkg-actions-stretch">
          <view class="flex1"
            ><ActionButton
              title="Animate to first"
              testID="pager-first"
              [color]="color"
              (press)="pager.setPage(0)"
          /></view>
          <view class="flex1"
            ><ActionButton
              title="Jump to last"
              testID="pager-last"
              [color]="endColor"
              (press)="pager.setPageWithoutAnimation(pages.length - 1)"
          /></view>
        </view>
      </view>
    </PackagePanel>
  `,
})
export class PagerScreen {
  readonly color = accent;
  readonly endColor = LINE_COLOR.routing;
  readonly selected = signal(1);
  readonly select = ({ nativeEvent }: { nativeEvent: { position: number } }) =>
    this.selected.set(nativeEvent.position + 1);
  readonly slides = SLIDES;
  readonly mounted = signal(new Set<number>());
  readonly mountedList = computed(() => [...this.mounted()].sort().join(', '));
  readonly pages = SLIDES.map(slide =>
    drawSlide(slide, node => {
      this.mounted.update(current => {
        const next = new Set(current);
        if (node) next.add(slide.number);
        else next.delete(slide.number);
        return next;
      });
    }),
  );
  dot(number: number, color: string) {
    if (this.selected() === number) return color;
    return this.mounted().has(number) ? '#4b6b8f' : '#28405d';
  }
}
