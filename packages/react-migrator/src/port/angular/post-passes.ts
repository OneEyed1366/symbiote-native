// Runs Angular type and signal post-passes after statements in a file are ported
import type { NodePath } from '@babel/traverse';
import type { Program } from '@babel/types';
import type { IReadFile } from '../../source-graph.ts';
import { restoreClassStatics } from './class-statics.ts';
import { alignAngularChildReads } from './child-foreach.ts';
import { alignAngularChildPredicates } from './child-predicate.ts';
import { typeForwardedEvents } from './forwarded-event-types.ts';
import { restoreGuardedHookSnapshots } from './guarded-hook-scope.ts';
import { widenAngularPlatformSelect } from './platform-select.ts';
import { snapshotSignalParamReads } from './prop-signals.ts';
import { alignAngularPrototypeProps } from './prototype-props.ts';
import { restorePrototypeMembers } from './prototype-members.ts';
import {
  restoreAngularRefMembers,
  retypeAmbientAngularComponentInstances,
} from './ref-types.ts';
import { widenAngularScrollViewProps } from './scroll-props.ts';
import { alignTouchableHighlightColor } from './touchable-props.ts';
import { preserveViewChildren } from './view-children.ts';

export function runAngularPostPasses(
  program: NodePath<Program>,
  file: string,
  readFile: IReadFile,
): void {
  restoreClassStatics(program, file, readFile);
  preserveViewChildren(program, file, readFile);
  restorePrototypeMembers(program, file, readFile);
  alignAngularPrototypeProps(program);
  alignAngularChildReads(program);
  alignAngularChildPredicates(program);
  widenAngularPlatformSelect(program);
  widenAngularScrollViewProps(program);
  alignTouchableHighlightColor(program);
  restoreGuardedHookSnapshots(program);
  snapshotSignalParamReads(program);
  typeForwardedEvents(program);
  restoreAngularRefMembers(program, file, readFile);
  retypeAmbientAngularComponentInstances(program, file);
}
