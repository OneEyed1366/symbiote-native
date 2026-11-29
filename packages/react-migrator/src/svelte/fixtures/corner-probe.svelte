<script lang="ts">
  import { useSafeAreaInsets } from '../../../.ports/oracle/safe-area-context/svelte/index';
  import { cornerLabel } from '../../../fixtures/safe-area-context/scenarios';

  const plain = useSafeAreaInsets();
  const vertical = useSafeAreaInsets({ cornerAdaptation: 'vertical' });
  const horizontal = useSafeAreaInsets({ cornerAdaptation: 'horizontal' });
</script>

<text>{cornerLabel(plain.current, vertical.current, horizontal.current)}</text>
