<!-- `Context.Consumer`: the render-prop child is a `children` snippet, rendered with the value -->
<script lang="ts">
  let { value, children } = $props();
</script>

{@render children?.(value)}
