<script setup lang="ts">
import { computed } from 'vue';
import { tags } from './xmlTags';

const {
  ast,
  override
} = defineProps(["ast","override"]);
const innerProps = computed(() => {
  if (!ast) throw new Error("read behind its guard");
  return ast.props;
});
const children = computed(() => {
  if (!ast) throw new Error("read behind its guard");
  return ast.children;
});
const Svg = tags.svg;
</script>

<template>
  <template v-if="ast">
  <Svg v-bind="{
  ...innerProps,
  ...override
}">
    {{ children }}
  </Svg>
  </template>
</template>
