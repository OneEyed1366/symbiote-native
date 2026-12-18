// Runs our hand tests over real upstream under React and over every generated copy of a package
// Usage: node src/oracle/run.ts <package> [--keep]
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { URL, fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { PORT_STATUS } from '../port/ledger.ts';
import {
  PORT_TARGET,
  entryOf,
  outPathRule,
  portPackage,
  writeOut,
} from '../port/port-package.ts';
import type { IPortTarget } from '../port/port-package.ts';
import {
  linkDependencies,
  PLATFORM_SUFFIX,
  readJson,
  takeNativeFiles,
} from '../source-graph.ts';
import { calledExports } from './called-exports.ts';
import type { ICoverage } from './called-exports.ts';
import { deriveTest } from './derive-test.ts';
import type { IDerivePlan } from './derive-test.ts';
import {
  nativeUnitPath,
  readOwnLoader,
  readUpstream,
} from './native-loader.ts';
import type { IUpstreamModule } from './native-loader.ts';
import { ORACLE_PACKAGES } from './packages.ts';
import type { IOraclePackage } from './packages.ts';
import { declaringFiles, missingExports, strayExports } from './surface.ts';
import { testSources } from './test-sources.ts';
import type { ITestRoots } from './test-sources.ts';
import { addedErrors, moduleFiles, typecheckPort } from './typecheck.ts';

const REPO = fileURLToPath(new URL('../../../..', import.meta.url));
const PORTS = join(REPO, 'packages/react-migrator/.ports');
const SEAM_MODULE = join(
  REPO,
  'packages/react-migrator/src/oracle/native-seam.ts',
);
const VITEST = join(REPO, 'node_modules/.bin/vitest');
// Kept out of `src`, so neither vitest nor tsc meets a scenario in place
const SCENARIOS = join(REPO, 'packages/react-migrator/scenarios');
const UPSTREAM_RUN = 'upstream';
// Upstream's `react-native` is the one a React port gets from its adapter
const REACT_ADAPTER = '@symbiote-native/react';
// The folder of our hand port that tests each run, beside the framework-free `core` tests
const HAND_FOLDERS = {
  upstream: 'react',
  react: 'react',
  'vue-sfc': 'vue',
  'vue-tsx': 'vue',
  solid: 'solid',
  svelte: 'svelte',
  angular: 'angular',
} as const satisfies Record<IPortTarget | typeof UPSTREAM_RUN, string>;
const CASE_CALL = /^\s*(it|test)(\.each\b.*)?\(/gm;
// The folder of our hand port that stands for upstream, unless an entry names another
const CORE_SURFACE = 'core';

type IRun = {
  name: IPortTarget | typeof UPSTREAM_RUN;
  unitFile: string;
  nativeFile: string;
  // Files that only load a native module no hand port has, which a headless run cannot
  bareLoaders: string[];
  // The folder a port wrote and its entry with its extension, which the static checks read
  dir: string;
  entryFile: string;
  refused: string[];
  adapterModule?: string;
};

type IPortRun = IRun & { name: IPortTarget };

// What every run learns from upstream, beside where its own native file is
type ISeamFacts = Pick<
  IUpstreamModule,
  'events' | 'wrappedModule' | 'moduleNames'
>;

type IPrepared = ISeamFacts & {
  upstream: IRun;
  ports: IPortRun[];
};

type IContext = ISeamFacts & {
  spec: IOraclePackage;
  roots: ITestRoots;
  oracleDir: string;
};

type IRunPlan = Omit<IDerivePlan, 'sourceDir'>;

// Kept apart so `deriveRun` reads as its loop: what every test of one run is derived with
function planOf(run: IRun, context: IContext): IRunPlan {
  const { spec, events, wrappedModule, moduleNames } = context;
  const mount = `mount-${HAND_FOLDERS[run.name]}.fixture`;
  const componentMount = `mount-component-${HAND_FOLDERS[run.name]}.fixture`;
  const files = moduleFiles(run.dir);
  return {
    seamModule: SEAM_MODULE,
    nativeFile: run.nativeFile,
    unitFile: run.unitFile,
    events,
    declaredIn: declaringFiles(run.entryFile),
    mountModule: join(SCENARIOS, 'shared', mount),
    componentMountModule: join(SCENARIOS, 'shared', componentMount),
    renames: {
      ...spec.everyRun,
      ...(run.name === UPSTREAM_RUN ? {} : spec.renames[run.name]),
    },
    hasInjectedHooks: run.name === PORT_TARGET.angular,
    hasCompiledRunes: run.name === PORT_TARGET.svelte,
    strayHomes: strayExports(run.entryFile, files),
    targetFiles: files,
    adapterModule: run.adapterModule,
    platformModule: run.name === UPSTREAM_RUN ? REACT_ADAPTER : undefined,
    wrappedModule,
    moduleNames,
    siblings:
      run.name === UPSTREAM_RUN
        ? Object.fromEntries(
            Object.entries(spec.siblings ?? {}).map(([upstream, ours]) => [
              ours,
              upstream,
            ]),
          )
        : undefined,
  };
}

// Writes the derived tests of one run, and says how many cases each of them declares
function deriveRun(run: IRun, context: IContext): Map<string, string> {
  const { spec, oracleDir, roots } = context;
  const sources = [
    ...testSources(roots, spec.surface ?? CORE_SURFACE, CORE_SURFACE),
    ...testSources(roots, HAND_FOLDERS[run.name]),
  ];
  const report = new Map<string, string>();
  const plan = planOf(run, context);
  for (const { file, path } of sources) {
    const skipped = spec.skipped[file];
    if (skipped !== undefined) {
      report.set(`${run.name}/src/${file}`, `skipped: ${skipped}`);
      continue;
    }
    const code = readFileSync(path, 'utf8');
    const out = join(oracleDir, run.name, 'src', file);
    const key = relative(oracleDir, out);
    try {
      const sourceDir = dirname(path);
      const derived = deriveTest(code, { ...plan, sourceDir });
      writeOut(oracleDir, key, derived);
      report.set(key, `${code.match(CASE_CALL)?.length ?? 0}`);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      report.set(key, `not derived: ${reason}`);
    }
  }
  return report;
}

const bare = (file: string): string => file.replace(/\.[jt]sx?$/, '');

type ISource = {
  source: string;
  base: string;
  nativeFile: string;
  bareLoaders: string[];
  // Where a package with more than one surface starts, relative to `source`
  startFile?: string;
  siblings?: Record<string, string>;
};

// One port of upstream, kept apart so `prepareRuns` reads as the list of runs
function portRun(from: ISource, target: IPortTarget): IPortRun {
  const { source, base, nativeFile, bareLoaders, startFile, siblings } = from;
  const out = join(base, target);
  const { entries, entryOut, adapterModule } = portPackage(
    source,
    out,
    target,
    {
      entryFile: startFile,
      siblings,
    },
  );
  const outPathOf = outPathRule(source, target);
  const entryFile = join(out, entryOut);
  return {
    name: target,
    unitFile: bare(entryFile),
    nativeFile:
      nativeFile === ''
        ? ''
        : bare(
            join(out, outPathOf(join(source, nativeFile))).replace(
              PLATFORM_SUFFIX,
              '',
            ),
          ),
    bareLoaders: bareLoaders.map(file =>
      join(out, outPathOf(join(source, file))),
    ),
    dir: out,
    entryFile,
    adapterModule,
    refused: entries
      .filter(each => each.status === PORT_STATUS.refused)
      .map(each => each.name),
  };
}

// Upstream copied unchanged, so its native-module file can be mocked, and one port per target
function prepareRuns(name: string, spec: IOraclePackage): IPrepared {
  const packageDir = join(REPO, 'packages', spec.package ?? name);
  const source = join(packageDir, 'node_modules', spec.upstream, 'src');
  const ownLoader = readOwnLoader(
    join(packageDir, 'src', spec.surface ?? CORE_SURFACE),
  );
  const { nativeFile, bareLoaders, ...facts } = readUpstream(source, ownLoader);
  const entry = entryOf(source, spec.entry);
  const base = join(PORTS, spec.upstream);
  linkDependencies(
    packageDir,
    base,
    spec.upstream,
    Object.keys(spec.siblings ?? {}),
  );
  const copy = join(base, UPSTREAM_RUN);
  rmSync(copy, { recursive: true, force: true });
  cpSync(source, copy, { recursive: true });
  takeNativeFiles(copy);
  const upstreamEntry = join(copy, relative(source, entry));
  const upstream: IRun = {
    name: UPSTREAM_RUN,
    unitFile: bare(upstreamEntry),
    nativeFile: nativeFile === '' ? '' : nativeUnitPath(copy, nativeFile),
    bareLoaders: bareLoaders.map(file => join(copy, file)),
    dir: copy,
    entryFile: upstreamEntry,
    refused: [],
  };
  const from = {
    source,
    base,
    nativeFile,
    bareLoaders,
    startFile: spec.entry,
    siblings: spec.siblings,
  };
  const ports = Object.values(PORT_TARGET).map(each => portRun(from, each));
  return { upstream, ports, ...facts };
}

// After the static checks, which read the loaders as written
function stubBareLoaders(run: IRun): void {
  for (const file of run.bareLoaders.filter(each => existsSync(each))) {
    writeFileSync(file, 'export default {};\n');
  }
}

type IVitestFile = {
  name: string;
  message: string;
  assertionResults: {
    status: string;
    fullName: string;
    failureMessages: string[];
  }[];
};

type IVitestReport = { testResults: IVitestFile[]; coverageMap: ICoverage };

// The report vitest itself writes, so only its outer shape is checked
const isVitestReport = (value: unknown): value is IVitestReport =>
  typeof value === 'object' &&
  value !== null &&
  Array.isArray(Reflect.get(value, 'testResults')) &&
  Boolean(Reflect.get(value, 'coverageMap'));

// Counts the calls into upstream's copy; the reports folder is its own, since vitest empties it
function coverageArgs(upstreamCopy: string, reports: string): string[] {
  const include = `${relative(REPO, upstreamCopy)}/**`;
  return [
    '--coverage.enabled',
    '--coverage.provider=v8',
    '--coverage.reporter=json',
    '--coverage.reportOnFailure=true',
    `--coverage.include=${include}`,
    `--coverage.reportsDirectory=${reports}`,
  ];
}

function runVitest(oracleDir: string, upstreamCopy: string): IVitestReport {
  const outputFile = join(oracleDir, 'result.json');
  const reports = join(oracleDir, 'coverage');
  const filter = `${relative(REPO, oracleDir)}/`;
  const args = ['run', filter, '--reporter=json', `--outputFile=${outputFile}`];
  const env = { ...process.env, MIGRATOR_ORACLE: '1' };
  const spawned = { cwd: REPO, env, encoding: 'utf8' } as const;
  const vitest = spawnSync(
    VITEST,
    [...args, ...coverageArgs(upstreamCopy, reports)],
    spawned,
  );
  const report = existsSync(outputFile) ? readJson(outputFile) : undefined;
  if (!isVitestReport(report))
    throw new Error(`vitest wrote no report with coverage:\n${vitest.stderr}`);
  return report;
}

// A scenario that runs no part of an upstream export proves nothing about its copy
function callLines(upstreamEntry: string, coverage: ICoverage): string[] {
  const { called, uncalled, uncountable } = calledExports(
    upstreamEntry,
    coverage,
  );
  const total = called.length + uncalled.length;
  const values = uncountable.join(', ') || 'none';
  return [
    `  called: ${called.length} of ${total} upstream functions`,
    ...uncalled.map(name => `    not called: ${name}`),
    `  exports with no function to call: ${values}`,
  ];
}

const headOfMessage = (text: string): string => text.split('\n')[0];

function linesOfRun(
  run: string,
  report: Map<string, string>,
  results: IVitestFile[],
  oracleDir: string,
): string[] {
  let passed = 0;
  let declared = 0;
  const details: string[] = [];
  for (const [key, status] of report) {
    const result = results.find(each => each.name === join(oracleDir, key));
    const shown = key.slice(`${run}/src/`.length);
    if (result === undefined) {
      details.push(`  ${shown}: ${status}`);
      continue;
    }
    // A scenario takes its cases from a fixture, so only the run knows how many there are
    declared += Math.max(Number(status), result.assertionResults.length);
    passed += result.assertionResults.filter(
      each => each.status === 'passed',
    ).length;
    if (result.assertionResults.length === 0) {
      details.push(
        `  ${shown}: did not load: ${headOfMessage(result.message)}`,
      );
    }
    for (const failed of result.assertionResults.filter(
      each => each.status !== 'passed',
    )) {
      details.push(
        `  ${shown} > ${failed.fullName}: ${headOfMessage(failed.failureMessages[0] ?? failed.status)}`,
      );
    }
  }
  return [`${run}: ${passed} of ${declared} hand-test cases green`, ...details];
}

// The checks that need no run: upstream's surface in the copy, and tsc over the copy
function staticLines(run: IPortRun, upstream: IRun): string[] {
  const lacking = missingExports(upstream.entryFile, run.entryFile, run.name);
  const errors = typecheckPort(run.dir, run.name);
  const own = addedErrors(errors, typecheckPort(upstream.dir, run.name));
  const shared = errors.length - own.length;
  const gap = `lacks ${lacking.join(', ')}`;
  const surface = lacking.length === 0 ? 'complete' : gap;
  const refused = run.refused.join(', ') || 'none';
  return [
    `  refused: ${refused}`,
    `  surface: ${surface}`,
    `  tsc: ${own.length} errors of the copy, ${shared} more that upstream has too`,
    ...own.map(error => `    ${error}`),
  ];
}

type IFacts = Omit<IPrepared, 'upstream' | 'ports'>;

// The emptied folder derived tests land in, with what deriving them needs.
// Kept apart so `runOracle` reads as its steps: check each copy as ported, then run them all
function freshContext(
  name: string,
  spec: IOraclePackage,
  facts: IFacts,
): IContext {
  const oracleDir = join(PORTS, spec.upstream, 'oracle');
  rmSync(oracleDir, { recursive: true, force: true });
  const roots = {
    handRoot: join(REPO, 'packages', spec.package ?? name, 'src'),
    scenarioRoot: join(SCENARIOS, name),
  };
  return { spec, ...facts, oracleDir, roots };
}

export function runOracle(name: string, isKept: boolean): string {
  const spec = ORACLE_PACKAGES[name];
  if (spec === undefined) throw new Error(`no oracle entry for ${name}`);
  const { upstream, ports, ...facts } = prepareRuns(name, spec);
  const runs = [upstream, ...ports];
  // tsc reads each copy as it was ported, vitest needs it as a phone's bundle has it
  const statics = ports.map(port => staticLines(port, upstream));
  for (const port of ports) takeNativeFiles(port.dir);
  for (const run of runs) stubBareLoaders(run);
  const context = freshContext(name, spec, facts);
  const { oracleDir } = context;
  const reports = runs.map(run => ({
    run: run.name,
    report: deriveRun(run, context),
  }));
  const { testResults: results, coverageMap: coverage } = runVitest(
    oracleDir,
    upstream.dir,
  );
  const checks = [callLines(upstream.entryFile, coverage), ...statics];
  const lines = reports.flatMap((each, at) => [
    ...linesOfRun(each.run, each.report, results, oracleDir),
    ...checks[at],
  ]);
  // A derived test left in place would run with every plain `vitest run`
  if (!isKept) rmSync(oracleDir, { recursive: true, force: true });
  return lines.join('\n');
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { keep: { type: 'boolean' } },
  });
  const [name] = positionals;
  if (!name)
    throw new Error('Usage: node src/oracle/run.ts <package> [--keep]');
  process.stdout.write(`${runOracle(name, values.keep === true)}\n`);
}
