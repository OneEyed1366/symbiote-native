import { useState } from 'react';
import { Platform } from '@symbiote-native/react';
import Picker from '../scratch/generated/datetimepicker';
import { ScreenHero } from '../components/ScreenHero';
import { ActionButton } from '../components/ActionButton';
import { LINE_COLOR } from '../navigation-lines';
import { ROUTE_NAME } from '../routes';

const initial = new Date(2026, 0, 1, 12);
const inline = Platform.select({ios: true, default: false});
const pad = (value: number) => String(value).padStart(2, '0');

export function DateTimePickerScreen() {
  const [date, select] = useState(initial);
  const [mode, choose] = useState<'date' | 'time'>('date');
  const [visible, show] = useState(inline);
  const day = [date.getFullYear(), pad(date.getMonth()+1), pad(date.getDate())].join('-');
  const options = { mode, display: 'spinner' as const };
  return <scroll-view className="screen" contentInsetAdjustmentBehavior="automatic">
    <view className="scroll-content">
      <ScreenHero route={ROUTE_NAME.DateTimePicker} title="Date and time" body="Choose a date or time. Reset returns both to January 1, 2026 at noon." />
      <view className="log-card">
        <text className="hero-title" testID="date-value">{day}</text>
        <text className="info-text" testID="time-value">{`${pad(date.getHours())}:${pad(date.getMinutes())}`}</text>
        <view className="picker-actions">
          <ActionButton color={LINE_COLOR.presentation} title="Date" testID="date-show" onPress={() => {choose('date'); show(true);}} />
          <ActionButton color={LINE_COLOR.presentation} title="Time" testID="time-show" onPress={() => {choose('time'); show(true);}} />
          <ActionButton color={LINE_COLOR.presentation} title="Reset" testID="date-reset" onPress={() => select(initial)} />
        </view>
        {visible && <Picker key={mode} {...options} value={date} onValueChange={(_, next) => {select(next); show(inline);}} onDismiss={() => show(inline)} />}
      </view>
    </view>
  </scroll-view>;
}
