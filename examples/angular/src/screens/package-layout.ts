import { Component, signal } from '@angular/core';
import {
  SafeAreaListener,
  SafeAreaView,
  type Metrics,
} from '../../scratch/generated/safe-area-context';
import { PagerView } from '../../scratch/generated/pager-view/PagerView';
import { drawData } from '../../scratch/generated/pager-view/ported-component';
import { accent, PANEL_IMPORTS } from './package-panel';

const MODES = ['padding', 'margin'] as const;
type IMode = (typeof MODES)[number];
@Component({
  standalone: true,
  imports: [PANEL_IMPORTS, SafeAreaListener, SafeAreaView],
  template: ` <SafeAreaListener [style]="{ flex: 1 }" [onChange]="measure">
    <PackagePanel
      route="SafeAreaContext"
      title="Safe Area"
      body="Rotate the phone and compare the frame and insets."
    >
      <SafeAreaView [mode]="mode()">
        <text class="hero-title" testID="orientation">{{ orientation() }}</text>
        <text class="info-text">{{ insets() }}</text>
        <text class="info-text" testID="inset-mode">{{ mode() }}</text>
      </SafeAreaView>
      <ActionButton
        title="Switch inset mode"
        testID="toggle-mode"
        [color]="color"
        (press)="toggle()"
      />
    </PackagePanel>
  </SafeAreaListener>`,
})
export class SafeAreaScreen {
  readonly color = accent;
  readonly mode = signal<IMode>(MODES[0]);
  readonly orientation = signal('Measuring');
  readonly insets = signal('');
  readonly measure = ({ frame, insets }: Metrics) => {
    this.orientation.set(frame.width > frame.height ? 'Landscape' : 'Portrait');
    this.insets.set(`Top ${insets.top} · Bottom ${insets.bottom}`);
  };
  toggle() {
    this.mode.update(mode => (mode === MODES[0] ? MODES[1] : MODES[0]));
  }
}

@Component({
  standalone: true,
  imports: [PANEL_IMPORTS, PagerView],
  template: ` <PackagePanel
    route="PagerView"
    title="Pager View"
    body="Swipe between pages or jump to either end."
  >
    <PagerView
      #pager
      [style]="{ height: 180 }"
      [lazy]="true"
      [lazyPreloadDistance]="0"
      [children]="pages"
      [onPageSelected]="select"
    />
    <text class="info-text" testID="pager-selection"
      >Selected {{ selected() }}</text
    >
    <ActionButton
      title="Animate to first"
      testID="pager-first"
      [color]="color"
      (press)="pager.setPage(0)"
    />
    <ActionButton
      title="Jump to last"
      testID="pager-last"
      [color]="color"
      (press)="pager.setPageWithoutAnimation(pages.length - 1)"
    />
  </PackagePanel>`,
})
export class PagerScreen {
  readonly color = accent;
  readonly selected = signal(1);
  readonly select = ({ nativeEvent }: { nativeEvent: { position: number } }) =>
    this.selected.set(nativeEvent.position + 1);
  readonly pages = Array.from({ length: 5 }, (_, index) =>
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
        children: `Page ${index + 1}`,
      }),
    }),
  );
}
