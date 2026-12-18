<script setup lang="ts">
import { computed, shallowRef, useAttrs } from 'vue';
import { runEffect } from './effect';
import SvgXml from './SvgXml.vue';
import { fetchText } from './utils/fetchData';
import { err } from './xml';
import type { UriProps } from './xml';

const {
  onError: _onErrorProp2 = undefined,
  uri,
  onLoad = undefined,
  fallback = undefined
} = defineProps<{
  onError?: UriProps["onError"];
  uri: UriProps["uri"];
  onLoad?: UriProps["onLoad"];
  fallback?: UriProps["fallback"];
}>();
const props = useAttrs();
const onError = computed(() => _onErrorProp2 === undefined ? err : _onErrorProp2);
const xml = shallowRef<string | null>(null);
const isError = shallowRef(false);
runEffect(() => {
  uri ? fetchText(uri).then(data => {
    xml.value = data;
    isError.value && (isError.value = false);
    onLoad?.();
  }).catch(e => {
    onError.value(e);
    isError.value = true;
  }) : xml.value = null;
}, [() => onError.value, () => uri, () => onLoad]);
</script>

<template>
  <template v-if="isError">
  {{ fallback }}
  </template>
  <SvgXml v-if="!isError" :xml="xml" :override="{
  ...props,
  onError: _onErrorProp2,
  uri: uri,
  onLoad: onLoad,
  fallback: fallback
}" :fallback="fallback" />
</template>
