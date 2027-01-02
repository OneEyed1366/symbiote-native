import type { IReadFile } from '../../source-graph.ts';
import type { IPortTarget } from '../targets.ts';

export type IFileExports = {
  values: string[];
  types: string[];
  components: string[];
  componentFiles?: Record<string, string>;
  componentValues?: string[];
  forwardsDefaultHost?: boolean;
  defaultStatics?: Set<string>;
};

export type ILibrary = {
  dir: string;
  declaredIn: ReadonlyMap<string, string>;
  hookFiles: ReadonlySet<string>;
};

// A service can expose the hook's result as a field
export type IHookTwin = { name: string; field?: string };

export type IPackageState = {
  target: IPortTarget;
  sfcExtension: string;
  root: string;
  readFile: IReadFile;
  exportsOf: Map<string, IFileExports>;
  outPathOf: (sourceFile: string) => string;
  runeModules: Set<string>;
  adapterModule: string;
  adapterExports: ReadonlySet<string>;
  adapterTypes: ReadonlySet<string>;
  typeTwins: Readonly<Record<string, string>>;
  hookTwins: Readonly<Record<string, IHookTwin>>;
  intrinsicTags: ReadonlySet<string>;
  library: ILibrary | null;
  siblings: Readonly<Record<string, string>>;
  siblingExports: Readonly<Record<string, ReadonlySet<string>>>;
};
