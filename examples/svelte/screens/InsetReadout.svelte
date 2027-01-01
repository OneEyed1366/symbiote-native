<script lang="ts" module>
  import type { EdgeInsets } from '@symbiote-native/safe-area-context/svelte';
  export function formatInsets(insets: EdgeInsets) {
    return `↑ ${insets.top}  → ${insets.right}  ↓ ${insets.bottom}  ← ${insets.left}`;
  }
</script>

<script lang="ts">
  let { insets }: { insets: EdgeInsets } = $props();
</script>

<text testID="safe-area-hoc-value" class="pkg-kv-value">
  {formatInsets(insets)}
</text>
