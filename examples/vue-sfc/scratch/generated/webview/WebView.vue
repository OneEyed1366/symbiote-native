<script setup lang="ts">
import styles from './WebView.styles';


</script>

<template>
  <view :style="styles.flexStart">
    <text :style="styles.colorRed">
      React Native WebView does not support this platform.
    </text>
  </view>
</template>
