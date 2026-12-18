<script setup lang="ts">
import { computed, useAttrs } from 'vue';
import { runEffect } from './effect';
import SvgAst from './SvgAst.vue';
import { err, parse } from './xml';
import type { XmlProps } from './xml';

const {
  onError: _onErrorProp = undefined,
  xml,
  override = undefined,
  fallback = undefined
} = defineProps<{
  onError?: XmlProps["onError"];
  xml: XmlProps["xml"];
  override?: XmlProps["override"];
  fallback?: XmlProps["fallback"];
}>();
const props = useAttrs();
const onError = computed(() => _onErrorProp === undefined ? err : _onErrorProp);
const _useMemo = computed(() => {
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
const ast = computed(() => _useMemo.value.ast);
const failure = computed(() => _useMemo.value.failure);
runEffect(() => {
  if (failure.value !== null) {
    const error = failure.value.error;
    onError.value(error);
  }
}, [() => failure.value]);
</script>

<template>
  <template v-if="failure !== null">
  {{ fallback }}
  </template>
  <SvgAst v-if="!(failure !== null)" :ast="ast" :override="override || {
  ...props,
  onError: _onErrorProp,
  xml: xml,
  override: override,
  fallback: fallback
}" />
</template>
