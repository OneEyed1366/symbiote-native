import { defineComponent, h, ref } from 'vue';
import { registerComponent } from '@symbiote-native/engine';
import { Picker, PickerItem } from '../../scratch/generated/picker';
import { LINE_COLOR, NAV_LINE } from '../../navigation-lines';
import { ROUTE_NAME } from '../../routes';
import { PackageCardHeader, renderPackagePanel } from './PackagePanel';

const ACCENT = LINE_COLOR[NAV_LINE.Presentation];
const WHEEL_ITEM_STYLE = { color: '#ffffff' };

registerComponent('RNCPicker', {
  events: [{ raw: 'topChange', listener: 'change', direct: false }],
});

const SIZES = ['Small', 'Medium', 'Large'] as const;
type ISize = (typeof SIZES)[number];

const SIZE_BOX: Record<ISize, { width: number; height: number; note: string }> =
  {
    Small: { width: 84, height: 36, note: '84 × 36 pt' },
    Medium: { width: 136, height: 48, note: '136 × 48 pt' },
    Large: { width: 204, height: 60, note: '204 × 60 pt' },
  };

export const PickerScreen = defineComponent(() => {
  const value = ref<ISize>(SIZES[1]);
  const index = ref(1);

  function select(next: string | number, row: number) {
    const size = SIZES.find(label => label === next);
    if (size) value.value = size;
    index.value = row;
  }

  return () =>
    renderPackagePanel({
      route: ROUTE_NAME.Picker,
      title: 'Picker',
      body: 'Spin the native wheel to resize the preview. The first row reports index 0.',
      content: (
        <>
          <PackageCardHeader
            eyebrow="LIVE PREVIEW"
            title="Selected size"
            pillText={`${value.value} (${index.value})`}
            pillColor={ACCENT}
            pillTestID="picker-result"
          />
          <view class="pkg-size-stage">
            <view
              class="pkg-size-box"
              style={{
                width: SIZE_BOX[value.value].width,
                height: SIZE_BOX[value.value].height,
              }}
            >
              <text class="pkg-size-box-text">
                {SIZE_BOX[value.value].note}
              </text>
            </view>
          </view>
          <view class="pkg-stage-flush">
            <Picker
              selectedValue={value.value}
              onValueChange={select}
              themeVariant="dark"
              itemStyle={WHEEL_ITEM_STYLE}
            >
              {SIZES.map(label =>
                h(PickerItem, { key: label, label, value: label }),
              )}
            </Picker>
          </view>
        </>
      ),
    });
});
