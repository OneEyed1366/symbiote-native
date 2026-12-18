<script lang="ts">
  import { Platform } from '@symbiote-native/svelte';
  import Picker from '../scratch/generated/datetimepicker';
  import type {
    AndroidNativeProps,
    IOSNativeProps,
  } from '../scratch/generated/datetimepicker/types';
  import PackagePanel from './PackagePanel.svelte';
  import PackageCardHeader from './PackageCardHeader.svelte';
  import PackageChip from './PackageChip.svelte';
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
  let mode = $state<IMode>(modes[0]);
  let visible = $state(inline);
  function dismiss() {
    visible = inline;
  }
  function pickerOptions(
    activeMode: IMode,
  ): Pick<IOSNativeProps & AndroidNativeProps, 'mode' | 'display'> &
    Pick<IOSNativeProps, 'themeVariant' | 'textColor' | 'accentColor'> {
    const wheel = inline
      ? ({
          themeVariant: 'dark',
          textColor: '#ffffff',
          accentColor: color,
        } as const)
      : {};
    return { mode: activeMode, display: 'spinner', ...wheel };
  }
</script>

<PackagePanel
  route={ROUTE_NAME.DateTimePicker}
  title="Date and time"
  body="Choose a date or time on the native spinner. Reset restores January 1, 2026 at noon."
>
  <view class="pkg-card">
    <PackageCardHeader
      eyebrow="CONTROLLED VALUE"
      title="Selected timestamp"
      pillText={mode.toUpperCase()}
      pillColor={color}
    />
    <view class="pkg-metric-row">
      <view class="pkg-metric-tile">
        <text class="pkg-eyebrow">DATE</text>
        <text class="pkg-metric-value" numberOfLines={1} testID="date-value">
          {[
            date.getFullYear(),
            pad(date.getMonth() + 1),
            pad(date.getDate()),
          ].join('-')}
        </text>
      </view>
      <view class="pkg-metric-tile">
        <text class="pkg-eyebrow">TIME</text>
        <text class="pkg-metric-value" testID="time-value">
          {`${pad(date.getHours())}:${pad(date.getMinutes())}`}
        </text>
      </view>
    </view>
    <view class="pkg-control-group">
      <text class="pkg-eyebrow">MODE</text>
      <view class="pkg-actions">
        {#each modes as item (item)}
          <PackageChip
            testID={`${item}-show`}
            label={item === modes[0] ? 'Date' : 'Time'}
            isSelected={mode === item}
            onPress={() => {
              mode = item;
              visible = true;
            }}
          />
        {/each}
      </view>
    </view>
    {#if visible}
      <view class="pkg-stage">
        {#key mode}
          <Picker
            {...pickerOptions(mode)}
            value={date}
            onValueChange={(_, next) => {
              date = next;
              dismiss();
            }}
            onDismiss={dismiss}
          />
        {/key}
      </view>
    {/if}
    <ActionButton
      color={LINE_COLOR.routing}
      title="Reset to 2026-01-01 12:00"
      testID="date-reset"
      onPress={() => (date = initial)}
    />
  </view>
</PackagePanel>
