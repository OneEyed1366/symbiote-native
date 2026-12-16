<script lang="ts">
  import { createIconSet } from '../scratch/generated/icons';
  import PackagePanel from './PackagePanel.svelte';
  import ActionButton from '../components/ActionButton.svelte';
  import { LINE_COLOR } from '../navigation-lines';
  import { ROUTE_NAME } from '../routes';
  const Icon = createIconSet(
    { star: 9_733, heart: 9_829 },
    'Helvetica',
    'Helvetica.ttf',
  );
  let heart = $state(false);
</script>

<PackagePanel
  route={ROUTE_NAME.VectorIcons}
  title="Vector Icons"
  body="Switch the glyph to compare color and size."
>
  <Icon
    testID="glyph"
    name={heart ? 'heart' : 'star'}
    size={heart ? 64 : 48}
    color={heart ? LINE_COLOR.routing : LINE_COLOR.presentation}
  />
  <ActionButton
    color={LINE_COLOR.presentation}
    title="Switch icon"
    testID="swap-icon"
    onPress={() => (heart = !heart)}
  />
</PackagePanel>
