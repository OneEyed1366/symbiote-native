import { castNativeRef } from './cast-native-ref.fixture';

export const animatedHostFiles = {
  ...castNativeRef(),
  'index.tsx': `
    import { useRef } from 'react';
    import { Animated } from 'react-native';
    import Reanimated from 'react-native-reanimated';
    import NativeButton from './NativeButton';
    const Wrapped = Reanimated.createAnimatedComponent(
      Animated.createAnimatedComponent(NativeButton),
    );
    export function Owner({ register }: { register: (box: unknown) => void }) {
      const viewRef = useRef<React.Component>(null);
      register(viewRef);
      return <Wrapped ref={viewRef} testID="wrapped" />;
    }
  `,
};
