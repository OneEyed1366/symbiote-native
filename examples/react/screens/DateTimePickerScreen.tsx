import { useState } from 'react';
import { Platform } from '@symbiote-native/react';
import Picker from '@symbiote-native/datetimepicker/react';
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
  const [value, setValue] = useState(INITIAL_DATE);
  const [mode, setMode] = useState<IPickerMode>('date');
  const [visible, setVisible] = useState(INLINE_PICKER);
  const dismiss = () => setVisible(INLINE_PICKER);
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
      className="screen"
      contentContainerStyle="scroll-content"
      contentInsetAdjustmentBehavior="automatic"
    >
      <ScreenHero
        route={ROUTE_NAME.DateTimePicker}
        title="Date and time"
        body="Choose a date or time on the native spinner. Reset restores January 1, 2026 at noon."
      />
      <view className="pkg-card">
        <view className="pkg-card-header">
          <view className="pkg-card-header-copy">
            <text className="pkg-eyebrow">CONTROLLED VALUE</text>
            <text className="pkg-card-title">Selected timestamp</text>
          </view>
          <view className="pkg-pill">
            <text className="pkg-pill-text" style={{ color: ACCENT }}>
              {mode.toUpperCase()}
            </text>
          </view>
        </view>
        <view className="pkg-metric-row">
          <view className="pkg-metric-tile">
            <text className="pkg-eyebrow">DATE</text>
            <text
              className="pkg-metric-value"
              numberOfLines={1}
              testID="date-value"
            >
              {formatDay(value)}
            </text>
          </view>
          <view className="pkg-metric-tile">
            <text className="pkg-eyebrow">TIME</text>
            <text className="pkg-metric-value" testID="time-value">
              {formatTime(value)}
            </text>
          </view>
        </view>
        <view className="pkg-control-group">
          <text className="pkg-eyebrow">MODE</text>
          <view className="pkg-actions">
            {MODES.map(item => {
              const isSelected = mode === item;
              return (
                <pressable
                  key={item}
                  testID={`${item}-show`}
                  className="choice-chip"
                  onPress={() => show(item)}
                  style={{
                    borderColor: ACCENT,
                    backgroundColor: isSelected ? ACCENT : 'transparent',
                  }}
                >
                  <text
                    className="choice-chip-text"
                    style={{ color: isSelected ? SELECTED_TEXT : ACCENT }}
                  >
                    {MODE_LABELS[item]}
                  </text>
                </pressable>
              );
            })}
          </view>
        </view>
        {visible && (
          <view className="pkg-stage">
            <Picker
              key={mode}
              value={value}
              mode={mode}
              display="spinner"
              {...IOS_WHEEL}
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
            setValue(INITIAL_DATE);
          }}
        />
      </view>
    </scroll-view>
  );
}
