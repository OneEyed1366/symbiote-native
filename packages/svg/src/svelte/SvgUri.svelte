<script lang="ts">
import { runEffect } from '@symbiote-native/svelte/port-runtime';
import SvgXml from './SvgXml.svelte';
import { fetchText } from '../core/utils/fetchData';
import { err } from './xml';
import type { UriProps } from './xml';

let {
  onError: _onErrorProp2,
  uri,
  onLoad,
  fallback,
  ...props
}: UriProps = $props();
const onError = $derived.by(() => _onErrorProp2 === undefined ? err : _onErrorProp2);
let xml = $state.raw<string | null>(null);
let isError = $state.raw(false);
runEffect(() => {
  if (uri) {
    fetchText(uri).then(data => {
      xml = data;
      if (isError) {
        isError = false;
      }
      onLoad?.();
    }).catch(e => {
      onError(e);
      isError = true;
    });
  } else {
    xml = null;
  }
}, [() => onError, () => uri, () => onLoad]);
</script>

{#if isError}
  {fallback}
{/if}
{#if !isError}
  <SvgXml xml={xml} override={{
  ...props,
  onError: _onErrorProp2,
  uri: uri,
  onLoad: onLoad,
  fallback: fallback
}} fallback={fallback} />
{/if}
