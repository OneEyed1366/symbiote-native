// What every framework's component mount hands a scenario back
export type IMountedComponent = {
  // The props the component holds from now on, each key set or cleared the way the call gives it
  setProps: (next: Record<string, unknown>) => void;
  unmount: () => void;
};

// `component` is what the target exports under the name, which only its own mount can tell apart
export type IMountComponent = (
  component: unknown,
  props: Record<string, unknown>,
) => IMountedComponent;
