<script setup lang="ts">
import type { IStopHandle, StopProps } from './Stop';

defineOptions({ render: () => null });
const {
  parent = undefined
} = defineProps<StopProps>();
const setNativeProps = () => {
  if (parent) {
    parent.forceUpdate();
  }
};
const handle: IStopHandle = {
  setNativeProps
};
defineExpose(handle);
</script>
