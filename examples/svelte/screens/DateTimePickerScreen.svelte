<script lang="ts">
  import { Platform } from '@symbiote-native/svelte';
  import Picker from '../scratch/generated/datetimepicker';
  import type {
    AndroidNativeProps,
    IOSNativeProps,
  } from '../scratch/generated/datetimepicker/types';
  import PackagePanel from './PackagePanel.svelte';
  import ActionButton from '../components/ActionButton.svelte';
  import { LINE_COLOR } from '../navigation-lines';
  import { ROUTE_NAME } from '../routes';
  const initial = new Date(2026, 0, 1, 12);
  const inline = Platform.select({ ios: true, default: false });
  const modes = ['date', 'time'] as const;
  type IMode = (typeof modes)[number];
  const color = LINE_COLOR.presentation;
  const pad = (n: number) => String(n).padStart(2, '0');
  let date = $state.raw(initial);
  let mode = $state<IMode | undefined>(inline ? modes[0] : undefined);
  function dismiss() {
    if (!inline) mode = undefined;
  }
  function pickerOptions(
    activeMode: IMode,
  ): Pick<IOSNativeProps & AndroidNativeProps, 'mode' | 'display'> {
    return { mode: activeMode, display: 'spinner' };
  }
</script>

<PackagePanel
  route={ROUTE_NAME.DateTimePicker}
  title="Date and time"
  body="Choose a date or time. Reset returns both to January 1, 2026 at noon."
>
  <view class="log-card">
    <text class="hero-title" testID="date-value">
      {[date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join(
        '-',
      )}
    </text>
    <text class="info-text">
      {`${pad(date.getHours())}:${pad(date.getMinutes())}`}
    </text>
    <ActionButton {color} title="Date" onPress={() => (mode = modes[0])} />
    <ActionButton {color} title="Time" onPress={() => (mode = modes[1])} />
    <ActionButton
      {color}
      title="Reset"
      testID="date-reset"
      onPress={() => (date = initial)}
    />
    {#if mode}{#key mode}<Picker
          {...pickerOptions(mode)}
          value={date}
          onValueChange={(_, next) => {
            date = next;
            dismiss();
          }}
          onDismiss={dismiss}
        />{/key}{/if}
  </view>
</PackagePanel>
