// The tests one oracle run is made of: our hand tests, and scenarios for what they cannot show
import { existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { filesUnder } from '../source-graph.ts';

export type ITestRoots = { handRoot: string; scenarioRoot: string };

// `file` is relative to the run's `src`, `path` is where the source is read from
export type ITestSource = { file: string; path: string };

const HAND_TEST = /\.test\.tsx?$/;
// A scenario waits under a name no runner picks up, since its imports resolve only in a run
const SCENARIO = /\.scenario(\.tsx?)$/;
const RUN_SCENARIO = '.scenario.test$1';

function sourcesUnder(
  root: string,
  folder: string,
  name: RegExp,
): ITestSource[] {
  const dir = join(root, folder);
  if (!existsSync(dir)) return [];
  return filesUnder(dir)
    .filter(path => name.test(path))
    .map(path => ({ file: relative(root, path), path }));
}

// Scenarios sit in `folder` too, unless a surface's tests live apart from what it shares
export function testSources(
  roots: ITestRoots,
  folder: string,
  scenarioFolder: string = folder,
): ITestSource[] {
  const scenarios = sourcesUnder(
    roots.scenarioRoot,
    scenarioFolder,
    SCENARIO,
  ).map(({ file, path }) => ({
    file: file.replace(SCENARIO, RUN_SCENARIO),
    path,
  }));
  return [...sourcesUnder(roots.handRoot, folder, HAND_TEST), ...scenarios];
}
