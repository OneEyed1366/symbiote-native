import { createSignal, Show } from 'solid-js';
import { Platform } from '@symbiote-native/solid';
import Picker from '@symbiote-native/datetimepicker/solid';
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
const IOS_WHEEL = Platform.select({
  ios: { themeVariant: 'dark', textColor: '#ffffff', accentColor: ACCENT },
  default: {},
});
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

export function DateTimePickerScreen() {
  const [value, setValue] = createSignal(INITIAL_DATE);
  const [mode, setMode] = createSignal<IPickerMode>('date');
  const [visible, setVisible] = createSignal(INLINE_PICKER);
  function dismiss() {
    setVisible(INLINE_PICKER);
  }
  function select(_: unknown, date: Date) {
    setValue(date);
    dismiss();
  }
  function show(next: IPickerMode) {
    setMode(next);
    setVisible(true);
  }
  return (
    <scroll-view
      class="screen"

      contentInsetAdjustmentBehavior="automatic"
    >
      <view class="scroll-content">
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
                {mode().toUpperCase()}
              </text>
            </view>
          </view>
          <view class="pkg-metric-row">
            <view class="pkg-metric-tile">
              <text class="pkg-eyebrow">DATE</text>
              <text
                class="pkg-metric-value"
                numberOfLines={1}
                testID="date-value"
              >
                {formatDay(value())}
              </text>
            </view>
            <view class="pkg-metric-tile">
              <text class="pkg-eyebrow">TIME</text>
              <text class="pkg-metric-value" testID="time-value">
                {formatTime(value())}
              </text>
            </view>
          </view>
          <view class="pkg-control-group">
            <text class="pkg-eyebrow">MODE</text>
            <view class="pkg-actions">
              {MODES.map(item => {
                const isSelected = () => mode() === item;
                return (
                  <pressable
                    testID={`${item}-show`}
                    class={
                      isSelected()
                        ? 'choice-chip pkg-choice pkg-choice-selected'
                        : 'choice-chip pkg-choice'
                    }
                    onPress={() => show(item)}
                  >
                    <text
                      class="choice-chip-text"
                      style={{ color: isSelected() ? SELECTED_TEXT : ACCENT }}
                    >
                      {MODE_LABELS[item]}
                    </text>
                  </pressable>
                );
              })}
            </view>
          </view>
          <Show when={visible() && mode()} keyed>
            {(active: IPickerMode) => (
              <view class="pkg-stage">
                <Picker
                  value={value()}
                  mode={active}
                  display="spinner"
                  {...IOS_WHEEL}
                  onValueChange={select}
                  onDismiss={dismiss}
                />
              </view>
            )}
          </Show>
          <ActionButton
            color={LINE_COLOR[NAV_LINE.Routing]}
            title="Reset to 2026-01-01 12:00"
            testID="date-reset"
            onPress={() => {
              setValue(INITIAL_DATE);
            }}
          />
        </view>
      </view>
    </scroll-view>
  );
}
