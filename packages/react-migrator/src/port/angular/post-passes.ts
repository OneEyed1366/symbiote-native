// Runs Angular type and signal post-passes after statements in a file are ported
import type { NodePath } from '@babel/traverse';
import type { Program } from '@babel/types';
import type { IReadFile } from '../../source-graph.ts';
import { alignAngularChildReads } from './child-foreach.ts';
import { alignAngularChildPredicates } from './child-predicate.ts';
import { widenAngularPlatformSelect } from './platform-select.ts';
import { snapshotSignalParamReads } from './prop-signals.ts';
import { alignAngularPrototypeProps } from './prototype-props.ts';
import {
  restoreAngularRefMembers,
  retypeAmbientAngularComponentInstances,
} from './ref-types.ts';
import { widenAngularScrollViewProps } from './scroll-props.ts';
import { alignTouchableHighlightColor } from './touchable-props.ts';

export function runAngularPostPasses(
  program: NodePath<Program>,
  file: string,
  readFile: IReadFile,
): void {
  alignAngularPrototypeProps(program);
  alignAngularChildReads(program);
  alignAngularChildPredicates(program);
  widenAngularPlatformSelect(program);
  widenAngularScrollViewProps(program);
  alignTouchableHighlightColor(program);
  snapshotSignalParamReads(program);
  restoreAngularRefMembers(program, file, readFile);
  retypeAmbientAngularComponentInstances(program, file);
}
