<script lang="ts">
  import { forwardAttachments } from '@symbiote-native/svelte/native-view-bridge';

  // The rest carries a caller's attachments, which the bag does not run on the text by itself
  let {
    insets,
    label,
    ...rest
  }: { insets: { top: number }; label: string; [key: symbol]: unknown } = $props();
</script>

<text p={{ ...rest }} {@attach forwardAttachments(() => rest)}
  >{`hoc top=${insets.top} label=${label}`}</text
>
