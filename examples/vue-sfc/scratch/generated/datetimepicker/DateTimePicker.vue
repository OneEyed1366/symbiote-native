<script setup lang="ts">
import { runEffect } from './effect';
import { Platform } from '@symbiote-native/vue';

defineOptions({ render: () => null });
runEffect(() => {
  console.warn(`DateTimePicker is not supported on: ${Platform.OS}`);
}, []);
</script>
