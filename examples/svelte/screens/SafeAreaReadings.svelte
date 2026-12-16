<script lang="ts">
  import {
    SafeAreaView,
    useSafeAreaFrame,
    useSafeAreaInsets,
  } from '../scratch/generated/safe-area-context';
  import PackagePanel from './PackagePanel.svelte';
  import ActionButton from '../components/ActionButton.svelte';
  import { LINE_COLOR } from '../navigation-lines';
  import { ROUTE_NAME } from '../routes';
  const frame = useSafeAreaFrame();
  const insets = useSafeAreaInsets();
  let outside = $state(false);
  const mode = $derived(outside ? 'margin' : 'padding');
</script>

<PackagePanel
  route={ROUTE_NAME.SafeAreaContext}
  title="Safe Area Context"
  body="Rotate the device to see how the frame and insets change."
>
  <text class="hero-title" testID="orientation">
    {frame.current.width > frame.current.height ? 'Landscape' : 'Portrait'}
  </text>
  <text class="info-text">{frame.current.width} x {frame.current.height}</text>
  <text class="info-text">
    Top {insets.current.top}, bottom {insets.current.bottom}
  </text>
  <SafeAreaView {mode} edges={['left', 'right']}>
    <text class="info-text" testID="inset-mode">{mode}</text>
  </SafeAreaView>
  <ActionButton
    title="Switch mode"
    color={LINE_COLOR.structure}
    testID="toggle-mode"
    onPress={() => (outside = !outside)}
  />
</PackagePanel>
