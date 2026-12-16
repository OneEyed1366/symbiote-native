import { defineComponent, ref } from 'vue';
import { Platform, StyleSheet } from '@symbiote-native/vue';
import Picker from '../scratch/generated/datetimepicker';
import { ActionButton } from '../components/ActionButton';
import { ScreenHero } from '../components/ScreenHero';
import { LINE_COLOR, NAV_LINE } from '../navigation-lines';
import { ROUTE_NAME } from '../routes';

const initial = new Date(2026, 0, 1, 12);
const inline = Platform.select({ ios: true, default: false });
const accent = LINE_COLOR[NAV_LINE.Presentation];
const twoDigits = (value: number) => String(value).padStart(2, '0');

export const DateTimePickerScreen = defineComponent(() => {
  const value = ref(initial);
  const mode = ref<'date' | 'time'>('date');
  const visible = ref(inline);
  const dismiss = () => {
    visible.value = inline;
  };
  function select(_: unknown, date: Date) {
    value.value = date;
    dismiss();
  }
  function show(next: 'date' | 'time') {
    mode.value = next;
    visible.value = true;
  }
  return () => {
    const date = value.value;
    const day = [
      date.getFullYear(),
      twoDigits(date.getMonth() + 1),
      twoDigits(date.getDate()),
    ].join('-');
    const time = `${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`;
    return (
      <scroll-view
        class="screen"
        contentContainerStyle="scroll-content"
        contentInsetAdjustmentBehavior="automatic"
      >
        <ScreenHero
          route={ROUTE_NAME.DateTimePicker}
          title="Date and time"
          body="Choose a date or time. Reset returns both to January 1, 2026 at noon."
        />
        <view class="log-card">
          <text class="hero-title" testID="date-value">
            {day}
          </text>
          <text class="info-text" testID="time-value">
            {time}
          </text>
          <view style={styles.actions}>
            <ActionButton
              color={accent}
              title="Date"
              testID="date-show"
              onPress={() => show('date')}
            />
            <ActionButton
              color={accent}
              title="Time"
              testID="time-show"
              onPress={() => show('time')}
            />
            <ActionButton
              color={accent}
              title="Reset"
              testID="date-reset"
              onPress={() => {
                value.value = initial;
              }}
            />
          </view>
          {visible.value && (
            <Picker
              key={mode.value}
              value={date}
              mode={mode.value}
              display="spinner"
              onValueChange={select}
              onDismiss={dismiss}
            />
          )}
        </view>
      </scroll-view>
    );
  };
});

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
});
