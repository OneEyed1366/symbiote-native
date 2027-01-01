<script lang="ts">
import { runEffect } from '@symbiote-native/svelte/port-runtime';
import SvgAst from './SvgAst.svelte';
import { err, parse } from './xml';
import type { XmlProps } from './xml';

let {
  onError: _onErrorProp,
  xml,
  override,
  fallback,
  ...props
}: XmlProps = $props();
const onError = $derived.by(() => _onErrorProp === undefined ? err : _onErrorProp);
const _useMemo = $derived.by(() => {
  const [ast, failure] = (() => {
    try {
      return [xml !== null ? parse(xml) : null, null];
    } catch (error) {
      return [null, {
        error: error
      }];
    }
  })();
  return {
    ast: ast,
    failure: failure
  };
});
runEffect(() => {
  const _failure = _useMemo.failure;
  if (_failure !== null) {
    const error = _failure.error;
    onError(error);
  }
}, [() => _useMemo.failure]);
</script>

{#if _useMemo.failure !== null}
  {fallback}
{/if}
{#if !(_useMemo.failure !== null)}
  <SvgAst ast={_useMemo.ast} override={override || {
  ...props,
  onError: _onErrorProp,
  xml: xml,
  override: override,
  fallback: fallback
}} />
{/if}
