<script lang="ts">
  import { Platform } from '@symbiote-native/svelte';
  import type { Props as IPickerIOSProps } from '../scratch/generated/picker/PickerIOS.ios';
  import { Picker, PickerItem } from '../scratch/generated/picker';
  import PackageCardHeader from './PackageCardHeader.svelte';
  import PackagePanel from './PackagePanel.svelte';
  import { LINE_COLOR } from '../navigation-lines';
  import { ROUTE_NAME } from '../routes';
  const wheel = Platform.select<Pick<IPickerIOSProps, 'themeVariant'>>({
    ios: { themeVariant: 'dark' },
    default: {},
  });
  const sizes = ['Small', 'Medium', 'Large'] as const;
  type ISize = (typeof sizes)[number];
  let row = $state(1);
  const selectedValue: ISize = $derived(sizes[row] ?? sizes[0]);
  const SIZE_BOX: Record<
    ISize,
    { width: number; height: number; note: string }
  > = {
    Small: { width: 84, height: 36, note: '84 × 36 pt' },
    Medium: { width: 136, height: 48, note: '136 × 48 pt' },
    Large: { width: 204, height: 60, note: '204 × 60 pt' },
  };

  const box = $derived(SIZE_BOX[selectedValue]);
</script>

<PackagePanel
  route={ROUTE_NAME.Picker}
  title="Picker"
  body="Spin the native wheel to resize the preview. The first row reports index 0."
>
  <view class="pkg-card">
    <PackageCardHeader
      eyebrow="LIVE PREVIEW"
      title="Selected size"
      pillText={`${selectedValue} (${row})`}
      pillColor={LINE_COLOR.presentation}
      pillTestID="picker-result"
    />
    <view class="pkg-size-stage">
      <view
        class="pkg-size-box"
        style={{
          width: box.width,
          height: box.height,
        }}
      >
        <text class="pkg-size-box-text">
          {box.note}
        </text>
      </view>
    </view>
    <view class="pkg-stage-flush">
      <Picker
        {selectedValue}
        onValueChange={(_, index) => (row = index)}
        {...wheel}
        itemStyle={{ color: '#ffffff' }}
      >
        {#each sizes as label (label)}<PickerItem
            {label}
            value={label}
          />{/each}
      </Picker>
    </view>
  </view>
</PackagePanel>
