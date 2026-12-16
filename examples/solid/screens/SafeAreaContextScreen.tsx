import { createSignal } from 'solid-js';
import {
  SafeAreaProvider,
  SafeAreaView,
  initialWindowMetrics,
  useSafeAreaFrame,
  useSafeAreaInsets,
} from '../scratch/generated/safe-area-context';
import { ScreenHero } from '../components/ScreenHero';
import { ActionButton } from '../components/ActionButton';
import { LINE_COLOR } from '../navigation-lines';
import { ROUTE_NAME } from '../routes';

function Readings() {
  const frame = useSafeAreaFrame();
  const insets = useSafeAreaInsets();
  const [outside, setOutside] = createSignal(false);
  const mode = () => (outside() ? 'margin' : 'padding');
  return (
    <scroll-view class="screen" contentInsetAdjustmentBehavior="automatic">
      <view class="scroll-content">
        <ScreenHero
          route={ROUTE_NAME.SafeAreaContext}
          title="Safe Area Context"
          body="Rotate the device to see how the frame and insets change."
        />
        <view class="log-card">
          <text class="hero-title" testID="orientation">
            {frame().width > frame().height ? 'Landscape' : 'Portrait'}
          </text>
          <text class="info-text">{`${frame().width} x ${frame().height}`}</text>
          <text class="info-text">{`Top ${insets().top}, bottom ${insets().bottom}`}</text>
          <text class="info-text">{`Left ${insets().left}, right ${insets().right}`}</text>
          <SafeAreaView
            mode={mode()}
            edges={['left', 'right']}
            style={{ backgroundColor: LINE_COLOR.structure }}
          >
            <text testID="inset-mode">{mode()}</text>
          </SafeAreaView>
          <ActionButton
            title="Switch inset mode"
            color={LINE_COLOR.structure}
            testID="toggle-mode"
            onPress={() => setOutside(value => !value)}
          />
        </view>
      </view>
    </scroll-view>
  );
}

export function SafeAreaContextScreen() {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <Readings />
    </SafeAreaProvider>
  );
}
