<script lang="ts">
  import { Picker, PickerItem } from '../scratch/generated/picker';
  import PackagePanel from './PackagePanel.svelte';
  import { LINE_COLOR } from '../navigation-lines';
  import { ROUTE_NAME } from '../routes';
  const sizes = ['Small', 'Medium', 'Large'] as const;
  type ISize = (typeof sizes)[number];
  let row = $state(1);
  const selectedValue: ISize = $derived(sizes[row] ?? sizes[0]);
</script>

<PackagePanel
  route={ROUTE_NAME.Picker}
  title="Picker"
  body="Choose a size. The first row has index zero."
>
  <text class="hero-title" testID="picker-result">
    {`${selectedValue} (${row})`}
  </text>
  <Picker {selectedValue} onValueChange={(_, index) => (row = index)}>
    {#each sizes as label (label)}<PickerItem
        {label}
        value={label}
        color={LINE_COLOR.presentation}
      />{/each}
  </Picker>
</PackagePanel>
