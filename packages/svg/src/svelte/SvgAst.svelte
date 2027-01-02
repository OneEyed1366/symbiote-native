<script lang="ts">
import { DrawNode } from '@symbiote-native/svelte/port-runtime';
import { tags } from './xmlTags';
import type { AstProps } from './xml';

let {
  ast,
  override
}: AstProps = $props();
const innerProps = $derived.by(() => {
  if (!ast) throw new Error("read behind its guard");
  return ast.props;
});
const children = $derived.by(() => {
  if (!ast) throw new Error("read behind its guard");
  return ast.children;
});
const Svg = tags.svg;
</script>

{#if ast}
  <Svg {...innerProps} {...override}>
    <DrawNode value={children} />
  </Svg>
{/if}
