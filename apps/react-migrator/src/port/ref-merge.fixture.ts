// `ViewShot` adds `capture` to the host before forwarding it
export const CALLBACK_REF = {
  'index.tsx': `
    import * as React from 'react';
    import { View } from 'react-native';
    type Shot = React.ComponentRef<typeof View> & { capture: () => string };
    export const events: string[] = [];
    export const Box = React.forwardRef<Shot, { label: string }>(({ label }, parent) => {
      const own = React.useRef<React.ComponentRef<typeof View> | null>(null);
      const capture = React.useCallback(() => own.current ? label : 'gone', [label]);
      const setRoot = React.useCallback((node: React.ComponentRef<typeof View> | null) => {
        own.current = node;
        events.push(node ? 'attach' : 'detach');
        if (node) (node as Shot).capture = capture;
        if (typeof parent === 'function') parent(node as Shot | null);
        else if (parent) parent.current = node as Shot | null;
      }, [capture, parent]);
      return <View ref={setRoot} />;
    });
  `,
};

// As `PickerIOS`: its own ref and the forwarded one merged onto an element below the root
export const MERGED_REF = {
  'index.tsx': [
    "import * as React from 'react';",
    "import { Text, View } from 'react-native';",
    'function useBoth<T>(...refs: Array<React.Ref<T> | undefined>) {',
    '  return React.useCallback((node: T | null) => {',
    "    for (const ref of refs) if (typeof ref === 'function') ref(node);",
    '  }, refs);',
    '}',
    'export const Box = React.forwardRef<Text, { label: string }>(({ label }, ref) => {',
    '  const own = React.useRef<Text>(null);',
    '  const both = useBoth<Text>(own, ref);',
    '  React.useLayoutEffect(() => {',
    "    own.current?.setNativeProps({ nativeID: 'own' });",
    '  }, []);',
    '  return (',
    '    <View testID="outer">',
    '      <Text ref={both}>{label}</Text>',
    '    </View>',
    '  );',
    '});',
  ].join('\n'),
};
