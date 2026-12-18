<script setup lang="ts">
import { ref, shallowRef } from 'vue';
import {
  SafeAreaListener,
  type Metrics,
  type SafeAreaListenerProps,
} from '../scratch/generated/safe-area-context';
import { ROUTE_NAME } from '../routes';
import PackagePanel from './PackagePanel.vue';
import SafeAreaDetails from './SafeAreaDetails.vue';
import SafeAreaStage from './SafeAreaStage.vue';
const count = ref(0);
const latest = shallowRef<Metrics>();
const onChange: SafeAreaListenerProps['onChange'] = metrics => {
  count.value++;
  latest.value = metrics;
};
</script>

<template>
  <SafeAreaListener :onChange="onChange">
    <PackagePanel
      testID="safe-area-screen"
      :route="ROUTE_NAME.SafeAreaContext"
      title="Safe Area Context"
      body="Try native safe areas, hooks, context and orientation events in Vue SFC."
    >
      <SafeAreaStage />
      <template #details>
        <SafeAreaDetails
          :count="count"
          :latest="latest"
        />
      </template>
    </PackagePanel>
  </SafeAreaListener>
</template>
