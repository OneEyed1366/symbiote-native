import { defineComponent, ref } from 'vue';
import { Platform } from '@symbiote-native/vue';
import Picker from '../scratch/generated/datetimepicker';
import { ActionButton } from '../components/ActionButton';
import { ScreenHero } from '../components/ScreenHero';
import { LINE_COLOR, NAV_LINE } from '../navigation-lines';
import { ROUTE_NAME } from '../routes';

type IPickerMode = 'date' | 'time';

const MODES: readonly IPickerMode[] = ['date', 'time'];
const MODE_LABELS: Record<IPickerMode, string> = {
  date: 'Date',
  time: 'Time',
};
const INITIAL_DATE = new Date(2026, 0, 1, 12);
const INLINE_PICKER = Platform.select({ ios: true, default: false });
const ACCENT = LINE_COLOR[NAV_LINE.Presentation];
const SELECTED_TEXT = '#0b1622';
const WHEEL_TEXT = '#ffffff';
const twoDigits = (value: number) => String(value).padStart(2, '0');

function formatDay(date: Date): string {
  return [
    date.getFullYear(),
    twoDigits(date.getMonth() + 1),
    twoDigits(date.getDate()),
  ].join('-');
}

function formatTime(date: Date): string {
  return `${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`;
}

export const DateTimePickerScreen = defineComponent(() => {
  const value = ref(INITIAL_DATE);
  const mode = ref<IPickerMode>(MODES[0]);
  const visible = ref(INLINE_PICKER);
  const dismiss = () => {
    visible.value = INLINE_PICKER;
  };
  function select(_: unknown, date: Date) {
    value.value = date;
    dismiss();
  }
  function show(next: IPickerMode) {
    mode.value = next;
    visible.value = true;
  }

  return () => (
    <scroll-view
      class="screen"
      contentContainerStyle="scroll-content"
      contentInsetAdjustmentBehavior="automatic"
    >
      <ScreenHero
        route={ROUTE_NAME.DateTimePicker}
        title="Date and time"
        body="Choose a date or time on the native spinner. Reset restores January 1, 2026 at noon."
      />
      <view class="pkg-card">
        <view class="pkg-card-header">
          <view class="pkg-card-header-copy">
            <text class="pkg-eyebrow">CONTROLLED VALUE</text>
            <text class="pkg-card-title">Selected timestamp</text>
          </view>
          <view class="pkg-pill">
            <text class="pkg-pill-text" style={{ color: ACCENT }}>
              {mode.value.toUpperCase()}
            </text>
          </view>
        </view>
        <view class="pkg-metric-row">
          <view class="pkg-metric-tile">
            <text class="pkg-eyebrow">DATE</text>
            <text class="pkg-metric-value" numberOfLines={1} testID="date-value">
              {formatDay(value.value)}
            </text>
          </view>
          <view class="pkg-metric-tile">
            <text class="pkg-eyebrow">TIME</text>
            <text class="pkg-metric-value" testID="time-value">
              {formatTime(value.value)}
            </text>
          </view>
        </view>
        <view class="pkg-control-group">
          <text class="pkg-eyebrow">MODE</text>
          <view class="pkg-actions">
            {MODES.map(item => {
              const isSelected = mode.value === item;
              return (
                <pressable
                  key={item}
                  testID={`${item}-show`}
                  class={isSelected ? 'choice-chip pkg-choice pkg-choice-selected' : 'choice-chip pkg-choice'}
                  onPress={() => show(item)}
                >
                  <text
                    class="choice-chip-text"
                    style={{ color: isSelected ? SELECTED_TEXT : ACCENT }}
                  >
                    {MODE_LABELS[item]}
                  </text>
                </pressable>
              );
            })}
          </view>
        </view>
        {visible.value && (
          <view class="pkg-stage">
            <Picker
              key={mode.value}
              value={value.value}
              mode={mode.value}
              display="spinner"
              themeVariant="dark"
              textColor={WHEEL_TEXT}
              accentColor={ACCENT}
              onValueChange={select}
              onDismiss={dismiss}
            />
          </view>
        )}
        <ActionButton
          color={LINE_COLOR[NAV_LINE.Routing]}
          title="Reset to 2026-01-01 12:00"
          testID="date-reset"
          onPress={() => {
            value.value = INITIAL_DATE;
          }}
        />
      </view>
    </scroll-view>
  );
});
