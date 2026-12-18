<script lang="ts">
import styles from './WebView.styles';
import type { WebViewProps } from './WebView';

let {}: WebViewProps = $props();

</script>

<view style={styles.flexStart}>
  <text style={styles.colorRed}>
    React Native WebView does not support this platform.
  </text>
</view>
