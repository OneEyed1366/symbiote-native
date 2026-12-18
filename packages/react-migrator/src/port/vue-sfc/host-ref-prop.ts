import { hostInstance, type IHostInstance } from '@symbiote-native/vue';

type IRef =
  | ((node: IHostInstance | null) => unknown)
  | { current: IHostInstance | null }
  | null;

export function bindHostRefProp() {
  let release: (() => void) | undefined;
  let attached: IRef | undefined;
  let current: IHostInstance | undefined;
  return (ref?: IRef) => (value: unknown) => {
    const node = hostInstance(value) ?? undefined;
    if (node === current && ref === attached) return;
    release?.();
    release = undefined;
    current = node;
    attached = ref;
    if (!node || !ref) return;
    if (typeof ref === 'function') {
      const cleanup = ref(node);
      release = () => (typeof cleanup === 'function' ? cleanup() : ref(null));
    } else {
      ref.current = node;
      release = () => {
        ref.current = null;
      };
    }
  };
}
