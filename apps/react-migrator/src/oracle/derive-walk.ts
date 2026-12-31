// What deriving a test is given, and what one walk over a hand test reads and collects
import type { CallExpression } from '@babel/types';
import type { IEdit } from './edit-text.ts';
import type { IListenerEvents } from './native-seam.ts';

export type IDerivePlan = {
  // Absolute paths: the seam helper, the target's native-module file and its entry
  seamModule: string;
  nativeFile: string;
  unitFile: string;
  events: IListenerEvents;
  // The folder the test is read from, where a fixture it imports stays
  sourceDir: string;
  // The mount of this run's framework, put where a scenario imports `mount-target.fixture`
  mountModule: string;
  // The same for `mount-component-target.fixture`, which mounts a component with props
  componentMountModule: string;
  // The name the hand test imports -> the name the target exports it under
  renames: Record<string, string>;
  // Our angular port holds a hook in `XService.connect()`, the copy exports it as `injectX()`
  hasInjectedHooks?: boolean;
  // Our svelte tests compile a rune of ours by path, the copy's runes compile on import
  hasCompiledRunes?: boolean;
  // The modules of the target, where a file of ours may have its twin
  targetFiles?: string[];
  // What a port imports in place of `react-native`, absent for upstream
  adapterModule?: string;
  // Whose `Platform` stands for `react-native`'s where a test fakes none, named for upstream
  platformModule?: string;
  // The native module's name, where the native file wraps it and so has to run
  wrappedModule?: string;
  // Where our port loads several native modules: the export that holds one -> its name
  moduleNames?: Record<string, string>;
  // Each export of the target -> the file that declares it
  declaredIn?: Record<string, string>;
  // A name our entry exports that upstream keeps in a file beside its entry -> that file
  strayHomes?: Record<string, string>;
  // A package of ours a hand test names -> the upstream package it stands for, for upstream's run
  siblings?: Record<string, string>;
};

// `imports` are the ones sent to the target, `others` change the test without retargeting it
export type IFoundEdits = {
  mocks: IEdit[];
  imports: IEdit[];
  others: IEdit[];
  // Whether an import fell to the entry, which loads the native module and so needs the seam
  usesEntry: boolean;
  // Whether the hand test fakes the runtime itself, so the entry loads that fake as it stands
  isRuntimeFaked: boolean;
};

export type IPackageImport = { names: string[]; point: (file: string) => void };

export type IDeriveWalk = {
  code: string;
  plan: IDerivePlan;
  found: IFoundEdits;
  // The mock of our native-module file with its called factory, and the hand's mock of the runtime
  faked?: { edit: IEdit; made: string; names?: Record<string, string> };
  runtimeMock?: CallExpression;
  hasOwnReactNative?: boolean;
  // The mock of `core`, with the seam call that builds the native module from it
  coreMock?: { edit: IEdit; call: CallExpression; seam: string };
  // Each import of our package known ahead of the run: its names, and how to send it to a file
  imported: IPackageImport[];
  // An `import()` of the entry takes names the walk cannot see
  loadsEntryLater?: boolean;
};
