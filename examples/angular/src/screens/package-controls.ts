import { Component, computed, signal } from '@angular/core';
import { SYMBIOTE_ELEMENTS } from '@symbiote-native/angular';
import { DateTimePickerIOS as DatePicker } from '@symbiote-native/datetimepicker/angular';
import {
  PickerIOSWithForwardedRef as Wheel,
  PickerIOSItem,
} from '@symbiote-native/picker/angular';
import { LINE_COLOR } from '../navigation-lines';
import {
  accent,
  PackageCardHeader,
  PackageChoice,
  PackagePanel,
  PANEL_IMPORTS,
} from './package-panel';

@Component({
  standalone: true,
  imports: [PANEL_IMPORTS, PackageChoice, DatePicker],
  template: `
    <PackagePanel
      route="DateTimePicker"
      title="Date and time"
      body="Choose a date or time on the native spinner. Reset restores January 1, 2026 at noon."
    >
      <view class="pkg-card">
        <PackageCardHeader
          eyebrow="CONTROLLED VALUE"
          title="Selected timestamp"
          [pill]="mode().toUpperCase()"
        />
        <view class="pkg-metric-row">
          <view class="pkg-metric-tile">
            <text class="pkg-eyebrow">DATE</text>
            <text
              testID="date-value"
              class="pkg-metric-value"
              [numberOfLines]="1"
              >{{ day }}</text
            >
          </view>
          <view class="pkg-metric-tile">
            <text class="pkg-eyebrow">TIME</text>
            <text testID="time-value" class="pkg-metric-value">{{ time }}</text>
          </view>
        </view>
        <view class="pkg-control-group">
          <text class="pkg-eyebrow">MODE</text>
          <view class="pkg-actions">
            <PackageChoice
              label="Date"
              testID="date-show"
              [selected]="mode() === 'date'"
              (choose)="mode.set('date')"
            />
            <PackageChoice
              label="Time"
              testID="time-show"
              [selected]="mode() === 'time'"
              (choose)="mode.set('time')"
            />
          </view>
        </view>
        <view class="pkg-stage">
          @for (current of [mode()]; track current) {
            <Picker
              [value]="date()"
              [mode]="current"
              display="spinner"
              themeVariant="dark"
              textColor="#ffffff"
              [accentColor]="color"
              [onValueChange]="choose"
            />
          }
        </view>
        <ActionButton
          title="Reset to 2026-01-01 12:00"
          testID="date-reset"
          [color]="resetColor"
          (press)="date.set(initial)"
        />
      </view>
    </PackagePanel>
  `,
})
export class DateScreen {
  readonly color = accent;
  readonly resetColor = LINE_COLOR.routing;
  readonly initial = new Date(2026, 0, 1, 12);
  readonly date = signal(this.initial);
  readonly mode = signal<'date' | 'time'>('date');
  readonly choose = (_: unknown, date: Date) => this.date.set(date);
  get day() {
    const date = this.date();
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map(n => String(n).padStart(2, '0'))
      .join('-');
  }
  get time() {
    const date = this.date();
    return [date.getHours(), date.getMinutes()]
      .map(n => String(n).padStart(2, '0'))
      .join(':');
  }
}

const SIZES = ['Small', 'Medium', 'Large'] as const;
type IWheelSize = (typeof SIZES)[number];
const BOXES: Record<IWheelSize, { width: number; height: number }> = {
  Small: { width: 84, height: 36 },
  Medium: { width: 136, height: 48 },
  Large: { width: 204, height: 60 },
};

@Component({
  standalone: true,
  imports: [
    PackagePanel,
    PackageCardHeader,
    SYMBIOTE_ELEMENTS,
    Wheel,
    PickerIOSItem,
  ],
  template: `
    <PackagePanel
      route="Picker"
      title="Picker"
      body="Spin the native wheel to resize the preview. The first row reports index 0."
    >
      <view class="pkg-card">
        <PackageCardHeader
          eyebrow="LIVE PREVIEW"
          title="Selected size"
          pill="{{ sizes[index()] }} ({{ index() }})"
          pillTestID="picker-result"
        />
        <view class="pkg-size-stage">
          <view class="pkg-size-box" [style]="box()">
            <text class="pkg-size-box-text"
              >{{ box().width }} × {{ box().height }} pt</text
            >
          </view>
        </view>
        <view class="pkg-stage-flush">
          <PickerIOSWithForwardedRef
            [numberOfLines]="1"
            selectionColor="white"
            themeVariant="dark"
            [selectedValue]="sizes[index()]"
            [onValueChange]="choose"
          >
            @for (item of sizes; track item) {
              <PickerIOSItem [value]="item" [label]="item" color="white" />
            }
          </PickerIOSWithForwardedRef>
        </view>
      </view>
    </PackagePanel>
  `,
})
export class WheelScreen {
  readonly sizes = SIZES;
  readonly index = signal(1);
  readonly box = computed(() => BOXES[SIZES[this.index()]]);
  readonly choose = (value: string | number, index: number) => {
    if (SIZES[index] === value) this.index.set(index);
  };
}
