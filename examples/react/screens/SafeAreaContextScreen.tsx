import { useState } from 'react';
import {
  SafeAreaProvider,
  SafeAreaView,
  initialWindowMetrics,
  useSafeAreaFrame,
  useSafeAreaInsets,
} from '../scratch/generated/safe-area-context';
import { ActionButton } from '../components/ActionButton';
import { ScreenHero } from '../components/ScreenHero';
import { LINE_COLOR } from '../navigation-lines';
import { ROUTE_NAME } from '../routes';

function SafeAreaReadings() {
  const frame = useSafeAreaFrame();
  const { top, bottom, left, right } = useSafeAreaInsets();
  const [outside, setOutside] = useState(false);
  const mode = outside ? 'margin' : 'padding';
  return (
    <scroll-view className="screen" contentInsetAdjustmentBehavior="automatic">
      <view className="scroll-content">
        <ScreenHero
          route={ROUTE_NAME.SafeAreaContext}
          title="Safe Area Context"
          body="Rotate the device to see the frame and edge insets change."
        />
        <view className="log-card">
          <text className="hero-title" testID="orientation">
            {frame.width > frame.height ? 'Landscape' : 'Portrait'}
          </text>
          <text className="info-text">{`${frame.width} × ${frame.height}`}</text>
          <text className="info-text">{`Top ${top} · Bottom ${bottom}`}</text>
          <text className="info-text">{`Left ${left} · Right ${right}`}</text>
          <SafeAreaView
            mode={mode}
            edges={['left', 'right']}
            style={{ backgroundColor: LINE_COLOR.structure }}
          >
            <text testID="inset-mode">{mode}</text>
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
      <SafeAreaReadings />
    </SafeAreaProvider>
  );
}
