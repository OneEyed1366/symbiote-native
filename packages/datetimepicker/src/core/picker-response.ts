import { DATE_SET_ACTION, TIME_SET_ACTION, NEUTRAL_BUTTON_ACTION } from './constants';
import { createDateTimeSetEvtParams, createDismissEvtParams, createNeutralEvtParams } from './eventCreators';
import type { AndroidNativeProps } from './types';

type IPickerResponse = { action: string; timestamp: number; utcOffset: number };

// Keep callback decisions apart from dialog setup so each response stays readable
export function handlePickerResponse(response: IPickerResponse, props: AndroidNativeProps): void {
  const { action, timestamp, utcOffset } = response;
  const { value, onChange, onValueChange, onNeutralButtonPress, onDismiss } = props;
  if (action === DATE_SET_ACTION || action === TIME_SET_ACTION) {
    const date = new Date(timestamp);
    if (onValueChange) {
      onValueChange({ nativeEvent: { timestamp, utcOffset } }, date);
    } else {
      const [event] = createDateTimeSetEvtParams(date, utcOffset);
      onChange?.(event, date);
    }
    return;
  }
  if (action === NEUTRAL_BUTTON_ACTION) {
    if (onNeutralButtonPress) {
      onNeutralButtonPress();
    } else {
      const [event] = createNeutralEvtParams(value, utcOffset);
      onChange?.(event, value);
    }
    return;
  }
  if (onDismiss) {
    onDismiss();
  } else {
    const [event] = createDismissEvtParams(value, utcOffset);
    onChange?.(event, value);
  }
}
