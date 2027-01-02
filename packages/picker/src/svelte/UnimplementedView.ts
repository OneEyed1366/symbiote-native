import { StyleSheet } from '@symbiote-native/svelte';
declare const __DEV__: boolean;
export const styles = StyleSheet.create({
  unimplementedView: __DEV__
    ? {
        alignSelf: 'flex-start',
        borderColor: 'red',
        borderWidth: 1,
      }
    : {},
});
export { default } from './UnimplementedView.svelte';
