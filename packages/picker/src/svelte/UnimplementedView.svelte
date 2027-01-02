<script lang="ts">
import { styles } from './UnimplementedView';

let {
  style,
  children
}: any = $props();

</script>

<view style={[styles.unimplementedView, style]}>
  {@render children?.()}
</view>
