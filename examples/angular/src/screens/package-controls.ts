import { Component, signal } from '@angular/core';
import { SYMBIOTE_ELEMENTS } from '@symbiote-native/angular';
import DatePicker from '../../scratch/generated/datetimepicker/datetimepicker.ios';
import Wheel, {
  PickerIOSItem,
} from '../../scratch/generated/picker/PickerIOS.ios';
import { accent, PackagePanel, PANEL_IMPORTS } from './package-panel';

@Component({
  standalone: true,
  imports: [PANEL_IMPORTS, DatePicker],
  template: ` <PackagePanel
    route="DateTimePicker"
    title="Date and time"
    body="Turn the wheels to select a date, then reset it."
  >
    <Picker
      [value]="date()"
      mode="date"
      display="spinner"
      themeVariant="dark"
      [onValueChange]="choose"
    />
    <text testID="date-value" class="hero-title">{{ day }}</text>
    <ActionButton
      title="Reset date"
      testID="date-reset"
      [color]="color"
      (press)="date.set(initial)"
    />
  </PackagePanel>`,
})
export class DateScreen {
  readonly color = accent;
  readonly initial = new Date(2026, 0, 1, 12);
  readonly date = signal(this.initial);
  readonly choose = (_: unknown, date: Date) => this.date.set(date);
  get day() {
    const date = this.date();
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map(n => String(n).padStart(2, '0'))
      .join('-');
  }
}

const SIZES = ['Small', 'Medium', 'Large'] as const;
type ISize = (typeof SIZES)[number];
@Component({
  standalone: true,
  imports: [PackagePanel, SYMBIOTE_ELEMENTS, Wheel, PickerIOSItem],
  template: ` <PackagePanel
    route="Picker"
    title="Picker"
    body="Spin the wheel and check the selected size and row index."
  >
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
    <text testID="picker-result" class="hero-title"
      >{{ sizes[index()] }} ({{ index() }})</text
    >
  </PackagePanel>`,
})
export class WheelScreen {
  readonly sizes: readonly ISize[] = SIZES;
  readonly index = signal(1);
  readonly choose = (value: string | number, index: number) => {
    if (SIZES[index] === value) this.index.set(index);
  };
}
