import type { IReadFile } from '../../source-graph.ts';

// Prop metadata shares the source used to resolve imported declarations
export type ISfcSource = {
  file: string;
  readFile: IReadFile;
  commonUnionProps?: ReadonlyMap<string, boolean>;
  indexedProps?: ReadonlyMap<string, boolean>;
  declaredProps?: ReadonlyMap<string, boolean>;
  refusedTypes?: ReadonlySet<string>;
  siblings?: Readonly<Record<string, string>>;
};
