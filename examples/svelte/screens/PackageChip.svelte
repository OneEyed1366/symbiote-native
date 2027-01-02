<script lang="ts">
  import { LINE_COLOR } from '../navigation-lines';
  let {
    testID,
    label,
    isSelected,
    onPress,
  }: {
    testID: string;
    label: string;
    isSelected: boolean;
    onPress: () => void;
  } = $props();
  const accent = LINE_COLOR.presentation;
</script>

<pressable
  {testID}
  p={{ onPress }}
  class="choice-chip"
  style={{
    borderColor: accent,
    backgroundColor: isSelected ? accent : 'transparent',
  }}
>
  <text
    class="choice-chip-text"
    style={{ color: isSelected ? '#0b1622' : accent }}
  >
    {label}
  </text>
</pressable>
