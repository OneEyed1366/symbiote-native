<script lang="ts">
  import {
    useSafeAreaFrame,
    useSafeAreaInsets,
  } from '../../../.ports/oracle/safe-area-context/svelte/index';

  let { onRender }: { onRender: () => void } = $props();

  const insets = useSafeAreaInsets();
  const frame = useSafeAreaFrame();
  const label = (): string => {
    onRender();
    return `top=${insets.current.top} w=${frame.current.width}`;
  };
</script>

<text>{label()}</text>
