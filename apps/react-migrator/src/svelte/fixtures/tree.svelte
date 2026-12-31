<script lang="ts">
  import { captureHost } from '@symbiote-native/svelte/native-view-bridge';
  import {
    SafeAreaConsumer,
    SafeAreaListener,
    SafeAreaProvider,
    SafeAreaView,
    withSafeAreaInsets,
  } from '../../../.ports/oracle/safe-area-context/svelte/index';
  import CornerProbe from './corner-probe.svelte';
  import InsetsProbe from './insets-probe.svelte';
  import Labelled from './labelled.svelte';

  let { scenario, metrics, initialSafeAreaInsets, onRender, onHost, onChange } = $props();

  const WithInsets = withSafeAreaInsets(Labelled);
  const capture = captureHost((host) => {
    if (host !== null) onHost?.(host);
  });
</script>

{#snippet tree()}
  {#if scenario === 'refs'}
    <SafeAreaView {@attach capture} />
  {:else if scenario === 'wrappedRef'}
    <WithInsets label="a" {@attach capture} />
  {:else if scenario === 'corner'}
    <CornerProbe />
  {:else if scenario === 'probe'}
    <InsetsProbe {onRender} />
  {:else if scenario === 'nested'}
    <SafeAreaProvider>
      <InsetsProbe {onRender} />
    </SafeAreaProvider>
  {:else if scenario === 'consumer'}
    <SafeAreaConsumer>
      {#snippet children(insets)}
        <text>{`consumer top=${insets?.top}`}</text>
      {/snippet}
    </SafeAreaConsumer>
  {:else if scenario === 'withInsets'}
    <WithInsets label="a" />
  {:else if scenario === 'viewChildren'}
    <SafeAreaView><text>inside</text></SafeAreaView>
  {:else if scenario === 'edges'}
    <SafeAreaView edges={['top']} />
  {/if}
{/snippet}

<!-- The listener needs no Provider, and its events would reach an outer one first -->
{#if scenario === 'listener'}
  <SafeAreaListener {onChange} pointerEvents="none"><text>listening</text></SafeAreaListener>
{:else}
  <SafeAreaProvider
    initialMetrics={metrics}
    {initialSafeAreaInsets}
    {@attach scenario === 'refs' && capture}>
    {@render tree()}
  </SafeAreaProvider>
{/if}
