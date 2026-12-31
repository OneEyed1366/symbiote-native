// What every framework's mount hands a scenario back
export type IMountedHook = {
  // What the caller got as the hook mounted, and what it holds now
  first: unknown;
  read: () => unknown;
  unmount: () => void;
};

export type IMountHook = (hook: () => unknown) => IMountedHook;

export const macrotask = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));
