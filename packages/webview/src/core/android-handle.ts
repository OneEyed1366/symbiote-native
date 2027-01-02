export type IAndroidWebViewCommands<THost> = {
  goForward: (viewRef: THost) => void;
  goBack: (viewRef: THost) => void;
  reload: (viewRef: THost) => void;
  stopLoading: (viewRef: THost) => void;
  postMessage: (viewRef: THost, data: string) => void;
  injectJavaScript: (viewRef: THost, javascript: string) => void;
  requestFocus: (viewRef: THost) => void;
  clearFormData: (viewRef: THost) => void;
  clearCache: (viewRef: THost, includeDiskFiles: boolean) => void;
  clearHistory: (viewRef: THost) => void;
};

export function createAndroidWebViewHandle<THost>(
  webViewRef: { current: THost | null },
  commands: IAndroidWebViewCommands<THost>,
  markLoading: () => void,
) {
  return {
    goForward: () => {
      if (webViewRef.current) commands.goForward(webViewRef.current);
    },
    goBack: () => {
      if (webViewRef.current) commands.goBack(webViewRef.current);
    },
    reload: () => {
      markLoading();
      if (webViewRef.current) commands.reload(webViewRef.current);
    },
    stopLoading: () => {
      if (webViewRef.current) commands.stopLoading(webViewRef.current);
    },
    postMessage: (data: string) => {
      if (webViewRef.current) commands.postMessage(webViewRef.current, data);
    },
    injectJavaScript: (data: string) => {
      if (webViewRef.current) {
        commands.injectJavaScript(webViewRef.current, data);
      }
    },
    requestFocus: () => {
      if (webViewRef.current) commands.requestFocus(webViewRef.current);
    },
    clearFormData: () => {
      if (webViewRef.current) commands.clearFormData(webViewRef.current);
    },
    clearCache: (includeDiskFiles: boolean) => {
      if (webViewRef.current) {
        commands.clearCache(webViewRef.current, includeDiskFiles);
      }
    },
    clearHistory: () => {
      if (webViewRef.current) commands.clearHistory(webViewRef.current);
    },
  };
}
