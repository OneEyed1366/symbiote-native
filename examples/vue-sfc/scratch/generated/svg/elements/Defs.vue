<script setup lang="ts">
import '../fabric/DefsNativeComponent';

const _nativeView2 = "RNSVGDefs";
</script>

<template>
  <component :is="_nativeView2">
    <slot />
  </component>
</template>
