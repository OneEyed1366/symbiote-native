import { createSignal } from 'solid-js';
import { registerComponent } from '@symbiote-native/engine';
import { Picker, PickerItem } from '../scratch/generated/picker';
import { ScreenHero } from '../components/ScreenHero';
import { ROUTE_NAME } from '../routes';
import { LINE_COLOR } from '../navigation-lines';

registerComponent('RNCPicker', {
  events: [{ raw: 'topChange', listener: 'change', direct: false }],
});

type IPickerSize = 'Small' | 'Medium' | 'Large';

const sizes = ['Small', 'Medium', 'Large'] satisfies readonly IPickerSize[];
export function PickerScreen() {
  const [selection, select] = createSignal({ value: String(sizes[1]), row: 1 });
  return (
    <scroll-view class="screen" contentInsetAdjustmentBehavior="automatic">
      <view class="scroll-content">
        <ScreenHero
          route={ROUTE_NAME.Picker}
          title="Picker"
          body="Choose a size. The first row has index zero."
        />
        <view>
          <text
            class="hero-title"
            testID="picker-result"
          >{`${selection().value} (${selection().row})`}</text>
          <Picker
            selectedValue={selection().value}
            onValueChange={(value, row) => {
              select({ value: String(value), row });
            }}
          >
            {sizes.map(label => (
              <PickerItem
                label={label}
                value={label}
                color={LINE_COLOR.presentation}
              />
            ))}
          </Picker>
        </view>
      </view>
    </scroll-view>
  );
}
