<script lang="ts">
import { hostProps } from '@symbiote-native/svelte/native-view-bridge';
import './NativeSafeAreaProvider';
import { styles } from './SafeAreaContext';
import type { SafeAreaListenerProps } from './SafeAreaContext';

let {
  onChange,
  style,
  children,
  ...others
}: SafeAreaListenerProps = $props();

</script>

<svelte:element this={'RNCSafeAreaProvider'} {@attach hostProps({
  ...others,
  style: [styles.fill, style],
  onInsetsChange: (e: Parameters<NonNullable<import("./specs/NativeSafeAreaProvider").NativeProps["onInsetsChange"]>>[0]) => {
    onChange({
      insets: e.nativeEvent.insets,
      frame: e.nativeEvent.frame
    });
  }
})}>
  {@render children?.()}
</svelte:element>
