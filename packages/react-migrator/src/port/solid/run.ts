// What the Solid target does with a parsed file: signals, accessors, a copied helper for open types
import { apiRun } from '../api-run.ts';
import { classInputs } from '../react/flow-components.ts';
import type { IFileRun, ITargetRun } from '../vue-sfc/statements.ts';
import { answerReaders, lowerChildrenReads } from './children.ts';
import { portSolidComponent } from './component.ts';
import { portSolidFactory } from './factory.ts';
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
  return apiRun({
    reactivity: solidReactivity,
    factory: portSolidFactory,
    importLines: solidImportLines,
    component: (site, apis) => {
      lowerChildrenReads(site.fn, site.rules);
      const ported = portSolidComponent(site, apis);
      answerReaders(ported.component, site.rules);
      return ported;
    },
  }).run;
}
