<script lang="ts">
  // The rest carries a caller's attachments, which the spread puts on the text
  let {
    insets,
    label,
    ...rest
  }: { insets: { top: number }; label: string; [key: symbol]: unknown } = $props();
</script>

<text {...rest}>{`hoc top=${insets.top} label=${label}`}</text>
