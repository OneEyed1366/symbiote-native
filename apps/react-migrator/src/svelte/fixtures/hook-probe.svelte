<script lang="ts">
  // Calls a ported hook while the component initializes, as an app does
  let { hook, expose }: { hook: () => unknown; expose: (result: unknown) => void } = $props();

  expose(hook());
</script>
