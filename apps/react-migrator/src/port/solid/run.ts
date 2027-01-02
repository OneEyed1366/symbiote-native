// What the Solid target does with a parsed file: signals, accessors, a copied helper for open types
import { apiRun } from '../api-run.ts';
import { alignAngularChildReads } from '../angular/child-foreach.ts';
import { classInputs } from '../react/flow-components.ts';
import { reactBindings } from '../react-shapes.ts';
import type { IFileRun, ITargetRun } from '../vue-sfc/statements.ts';
import {
  answerReaders,
  deferChildElementJsx,
  deferCloneElementReturns,
  lowerChildrenReads,
  widenChildArrayQueries,
} from './children.ts';
import { widenAnimatedComponentBase } from './animated-component-base.ts';
import { portSolidComponent } from './component.ts';
import { restoreSolidClassStatics } from './class-statics.ts';
import { retargetSolidComponentProps } from './component-props.ts';
import { portSolidFactory } from './factory.ts';
import { preserveForwardedAttributes } from './forwarded-attributes.ts';
import {
  lowerSolidRefreshControl,
  widenSolidScrollViewProps,
} from './refresh-control.ts';
import { lowerDrawnTypeReferences } from './kept-type-refs.ts';
import { lowerSolidFetchSignal } from './fetch-signal.ts';
import { lowerPropsWithChildren } from './props-with-children.ts';
import { snapshotTypeofProps } from './typeof-prop.ts';
import {
  narrowGuardedGetters,
  snapshotGuardedConfig,
} from './guarded-config.ts';
import {
  SOLID_MODULE,
  solidImportLines,
  solidReactivity,
} from './reactivity.ts';

export function solidRun({
  program,
  react,
}: Pick<IFileRun, 'program' | 'react'>): ITargetRun {
  if (program.node.extra?.fromFlow) {
    program.traverse({
      ClassDeclaration(path) {
        classInputs(path, react, SOLID_MODULE);
      },
    });
  }
  const run = apiRun({
    reactivity: solidReactivity,
    factory: portSolidFactory,
    importLines: solidImportLines,
    component: (site, apis) => {
      lowerSolidRefreshControl(site.fn, site);
      lowerChildrenReads(site.fn, site.rules);
      deferChildElementJsx(site.fn, site.rules);
      snapshotTypeofProps(site.fn);
      const ported = portSolidComponent(site, apis);
      narrowGuardedGetters(site.fn);
      lowerPropsWithChildren(ported.component, apis);
      answerReaders(ported.component, site.rules);
      return ported;
    },
  }).run;
  return {
    ...run,
    portFactoryCalls: (root, file, readFile) => {
      restoreSolidClassStatics(root, file, readFile);
      alignAngularChildReads(root);
      widenChildArrayQueries(root);
      preserveForwardedAttributes(root);
      snapshotGuardedConfig(root);
      if (run.runtime) {
        const runtime = run.runtime;
        root.traverse({
          Function(path) {
            deferChildElementJsx(path, { runtime });
          },
        });
        deferCloneElementReturns(root, react, runtime);
      }
      widenSolidScrollViewProps(root);
      lowerDrawnTypeReferences(root, file);
      lowerSolidFetchSignal(root);
      widenAnimatedComponentBase(root);
      retargetSolidComponentProps(
        root,
        reactBindings(root, true),
        file,
        readFile,
      );
    },
  };
}
