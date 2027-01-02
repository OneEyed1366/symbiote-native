// An Angular port built as an app builds it: `ngc` partial, then the adapter's two Babel plugins
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { URL, fileURLToPath } from 'node:url';
import { performCompilation, readConfiguration } from '@angular/compiler-cli';
import { transformSync } from '@babel/core';
import ts from 'typescript';
import { filesUnder } from '../source-graph.ts';

const ADAPTER_CONFIG = fileURLToPath(
  new URL(
    '../../../../adapters/angular/tsconfig.angular.base.json',
    import.meta.url,
  ),
);
const TYPE_ROOTS = fileURLToPath(
  new URL('../../node_modules/@types', import.meta.url),
);
// In the order of an app's `babel.config.js`: registration reads what the linker rewrites
const APP_PLUGINS = [
  '@symbiote-native/angular/babel-register-composed',
  '@symbiote-native/angular/babel-linker',
];

function linkAsAnApp(outDir: string): void {
  const require_ = createRequire(import.meta.url);
  const plugins = APP_PLUGINS.map(name => require_.resolve(name));
  for (const file of filesUnder(outDir).filter(path => path.endsWith('.js'))) {
    const linked = transformSync(readFileSync(file, 'utf8'), {
      filename: file,
      babelrc: false,
      configFile: false,
      plugins,
    });
    if (linked?.code == null)
      throw new Error(`the Angular linker emitted nothing for ${file}`);
    writeFileSync(file, linked.code);
  }
}

// `rootDir` is for sources that import from outside their own folder; the output mirrors it
export function buildAngularPort(
  sourceDir: string,
  entries: readonly string[],
  outDir: string,
  rootDir = sourceDir,
) {
  rmSync(outDir, { recursive: true, force: true });
  const config = readConfiguration(ADAPTER_CONFIG, {
    outDir,
    rootDir,
    typeRoots: [TYPE_ROOTS],
    sourceMap: false,
    // Vitest runs the adapter in JIT, whose `ɵfac` getter an AOT subclass cannot assign over
    useDefineForClassFields: true,
  });
  const declarations = filesUnder(sourceDir).filter(
    file =>
      file.endsWith('.d.ts') && !file.split(/[\\/]/).includes('node_modules'),
  );
  const rootNames = [
    ...new Set([
      ...entries.map(entry => join(sourceDir, entry)),
      ...declarations,
    ]),
  ];
  const result = performCompilation({
    rootNames,
    options: config.options,
  });
  const diagnostics = [...config.errors, ...result.diagnostics].map(each =>
    ts.flattenDiagnosticMessageText(each.messageText, ' '),
  );
  // Thrown, not returned: `ngc` emits nothing then, so there is no port to run
  if (diagnostics.length > 0) throw new Error(diagnostics.join('\n'));
  linkAsAnApp(outDir);
}
