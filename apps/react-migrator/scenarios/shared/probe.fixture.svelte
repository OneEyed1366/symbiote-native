<script lang="ts">
  // Runes need a component to live in, so the scenario hands the hook to this one
  let {
    hook,
    expose,
  }: { hook: () => unknown; expose: (held: unknown) => void } = $props();

  expose(hook());
</script>

<view p={{}} />
