import type { DatePickerOptions, TimePickerOptions } from './types';
import invariant from 'invariant';
export function toMilliseconds<const K extends string[]>(
  options: DateInput<DatePickerOptions | TimePickerOptions, string>,
  ...keys: K
): asserts options is typeof options & {
  [P in K[number]]?: string extends P
    ? unknown
    : P extends { [I in keyof K]: [K[I]] extends [P] ? P : never }[number]
      ? typeof options extends infer T
        ? T extends unknown
          ? Exclude<T[P & keyof T], Date>
          : never
        : never
      : unknown;
} {
  keys.forEach(function each(key) {
    const _fields: Record<typeof key, unknown> = options;
    const value = _fields[key];
    if (
      ((value: unknown): value is Date =>
        Object.prototype.toString.call(value) === '[object Date]')(value)
    ) {
      _fields[key] = value.getTime();
    }
  });
}
export function dateToMilliseconds(
  date: Date | null | undefined,
): number | null | undefined {
  if (!date) {
    return;
  }
  return date.getTime();
}
export function sharedPropsValidation({
  value,
  timeZoneName,
  timeZoneOffsetInMinutes,
  minimumDate,
  maximumDate,
}: {
  value: Date;
  timeZoneName?: string | null | undefined;
  timeZoneOffsetInMinutes?: number | null | undefined;
  minimumDate?: Date | null | undefined;
  maximumDate?: Date | null | undefined;
}) {
  invariant(value, 'A date or time must be specified as `value` prop');
  invariant(
    value instanceof Date,
    '`value` prop must be an instance of Date object',
  );
  invariant(
    timeZoneName == null || timeZoneOffsetInMinutes == null,
    '`timeZoneName` and `timeZoneOffsetInMinutes` cannot be specified at the same time',
  );
  if (minimumDate && maximumDate) {
    invariant(
      minimumDate <= maximumDate,
      `DateTimePicker: minimumDate (${minimumDate.toISOString()}) is after maximumDate (${maximumDate.toISOString()}). Ensure minimumDate < maximumDate.`,
    );
  }
  if (timeZoneOffsetInMinutes !== undefined) {
    console.warn(
      '`timeZoneOffsetInMinutes` is deprecated and will be removed in a future release. Use `timeZoneName` instead.',
    );
  }
}
let hasWarnedOnChange = false;
export function warnIfOnChangeIsUsed(onChange: Function | null | undefined) {
  if (__DEV__ && onChange && !hasWarnedOnChange) {
    hasWarnedOnChange = true;
    console.warn(
      'DateTimePicker: `onChange` is deprecated. Use `onValueChange`, `onDismiss`, and `onNeutralButtonPress` instead.',
    );
  }
}
type DateInput<T, Keys> = {
  [P in keyof T]: P extends Keys
    ? Date extends T[P]
      ? T[P] | number
      : T[P]
    : T[P];
};
