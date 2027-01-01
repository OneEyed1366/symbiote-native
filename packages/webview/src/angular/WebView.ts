import { PortedElement } from '@symbiote-native/angular/port-runtime';
import { Component, NO_ERRORS_SCHEMA, computed } from '@angular/core';
import type { Signal } from '@angular/core';
import {
  SYMBIOTE_ELEMENTS,
  SymbioteHostPropsDirective,
} from '@symbiote-native/angular';
import {
  type IOSWebViewProps,
  type AndroidWebViewProps,
  type WindowsWebViewProps,
} from './WebViewTypes';
import styles from '../core/WebView.styles';
export type WebViewProps = IOSWebViewProps &
  AndroidWebViewProps &
  WindowsWebViewProps;
function setupWebView(_inputs: Signal<Partial<object>>) {
  return {
    nativeProps: computed(() => ({
      style: styles.flexStart,
    })),
    drawn0Props: computed(() => ({
      style: styles.colorRed,
    })),
  };
}
@Component({
  selector: 'WebView',
  standalone: true,
  imports: [SymbioteHostPropsDirective, SYMBIOTE_ELEMENTS],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '<view [symbioteHostProps]="scope.nativeProps()"><text [symbioteHostProps]="scope.drawn0Props()">React Native WebView does not support this platform.</text></view>',
})
class WebView extends PortedElement<object, ReturnType<typeof setupWebView>> {
  protected readonly setup = setupWebView;
}
export { WebView };
export default WebView;
