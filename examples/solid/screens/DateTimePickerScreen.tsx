import { createSignal, Show } from 'solid-js';
import { Platform } from '@symbiote-native/solid';
import Picker from '../scratch/generated/datetimepicker';
import { ScreenHero } from '../components/ScreenHero';
import { ActionButton } from '../components/ActionButton';
import { LINE_COLOR } from '../navigation-lines';
import { ROUTE_NAME } from '../routes';

const initial = new Date(2026, 0, 1, 12);
const inline = Platform.select({ ios: true, default: false });
const pad = (value: number) => String(value).padStart(2, '0');

export function DateTimePickerScreen() {
  const [date, select] = createSignal(initial);
  const [mode, choose] = createSignal<'date' | 'time' | undefined>(
    inline ? 'date' : undefined,
  );
  const day = () =>
    [
      date().getFullYear(),
      pad(date().getMonth() + 1),
      pad(date().getDate()),
    ].join('-');
  function dismiss() {
    if (!inline) choose(undefined);
  }
  return (
    <scroll-view class="screen" contentInsetAdjustmentBehavior="automatic">
      <view class="scroll-content">
        <ScreenHero
          route={ROUTE_NAME.DateTimePicker}
          title="Date and time"
          body="Choose a date or time. Reset returns both to January 1, 2026 at noon."
        />
        <view class="log-card">
          <text class="hero-title" testID="date-value">
            {day()}
          </text>
          <text
            class="info-text"
            testID="time-value"
          >{`${pad(date().getHours())}:${pad(date().getMinutes())}`}</text>
          <ActionButton
            color={LINE_COLOR.presentation}
            title="Date"
            testID="date-show"
            onPress={() => choose('date')}
          />
          <ActionButton
            color={LINE_COLOR.presentation}
            title="Time"
            testID="time-show"
            onPress={() => choose('time')}
          />
          <ActionButton
            color={LINE_COLOR.presentation}
            title="Reset"
            testID="date-reset"
            onPress={() => select(initial)}
          />
          <Show when={mode()} keyed>
            {(active: 'date' | 'time') => (
              <Picker
                mode={active}
                display="spinner"
                value={date()}
                onValueChange={(_, next) => {
                  select(next);
                  dismiss();
                }}
                onDismiss={dismiss}
              />
            )}
          </Show>
        </view>
      </view>
    </scroll-view>
  );
}
