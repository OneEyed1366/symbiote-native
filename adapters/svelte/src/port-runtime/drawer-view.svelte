<script lang="ts">
  import { Platform, type ISymbioteNode } from '@symbiote-native/engine';
  import { StatusBar } from '../index';
  import { captureHost, forwardAttachments, hostProps } from '@symbiote-native/svelte/native-view-bridge';
  import DrawNode from './drawn-value.svelte';
  import { drawerCommands, drawerHostBag, drawerStyles } from '@symbiote-native/engine/port-runtime';

  let { children, renderNavigationView, ref, statusBarBackgroundColor, ...props }: {
    children?: unknown;
    renderNavigationView?: () => unknown;
    ref?: unknown;
    statusBarBackgroundColor?: string;
    onDrawerOpen?: () => void;
    onDrawerClose?: () => void;
    [name: string]: unknown;
  } = $props();
  let opened = $state(false);
  const ANDROID = 'android';
  const isAndroid = Platform.OS === ANDROID;
  const unavailable = () => { throw new Error('DrawerLayoutAndroid is only available on Android'); };
  // Drawer hands its imperative handle to a callback or ref object; not a scroll offset setter
  const assignDrawerRef = (value: unknown) => {
    if (typeof ref === 'function') ref(value);
    else if (typeof ref === 'object' && ref !== null && 'current' in ref) ref.current = value;
  };
  const attach = captureHost((node: ISymbioteNode | null) => {
    if (node === null) { assignDrawerRef(null); return; }
    const commands = isAndroid ? drawerCommands(node) : {
      openDrawer: unavailable, closeDrawer: unavailable, blur: unavailable, focus: unavailable,
      measure: unavailable, measureInWindow: unavailable, measureLayout: unavailable, setNativeProps: unavailable,
    };
    assignDrawerRef(Object.assign(node, commands));
  });
  const drawStatusBar = $derived(statusBarBackgroundColor != null);
  const drawerHostProps = $derived(drawerHostBag(props, next => { opened = next; }, statusBarBackgroundColor));
  const fallbackProps = $derived({
    ...props,
    style: [drawerStyles.unimplementedView, props.style],
  });
</script>

{#if isAndroid}
  <svelte:element this={'AndroidDrawerLayout'} {@attach hostProps(drawerHostProps)} {@attach attach} {@attach forwardAttachments(() => props)}>
    <view p={{ style: drawerStyles.main, collapsable: false }}>
      {#if drawStatusBar}
        <StatusBar translucent backgroundColor={statusBarBackgroundColor} />
        <view p={{ style: [drawerStyles.statusBar, { backgroundColor: statusBarBackgroundColor }] }} />
      {/if}
      <DrawNode value={children} />
    </view>
    <view p={{ style: [drawerStyles.navigation, { width: props.drawerWidth, backgroundColor: props.drawerBackgroundColor ?? 'white' }], pointerEvents: opened ? 'auto' : 'none', collapsable: false }}>
      <DrawNode value={typeof renderNavigationView === 'function' ? renderNavigationView() : undefined} />
      {#if drawStatusBar}
        <view p={{ style: drawerStyles.drawerStatusBar }} />
      {/if}
    </view>
  </svelte:element>
{:else}
  <view p={fallbackProps} {@attach attach} {@attach forwardAttachments(() => props)}><DrawNode value={children} /></view>
{/if}
