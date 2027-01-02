// `tsc`/`ngc` strip types so Metro's codegen plugin fails on emitted `build*/` JS
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { listFilesWithSuffix } from './copy-svelte-sources.mjs';
import { publishablePackageEntries } from './lib/publishable-packages.mjs';

const require = createRequire(import.meta.url);
const { FlowParser } = require('@react-native/codegen/lib/parsers/flow/parser');
const {
  TypeScriptParser,
} = require('@react-native/codegen/lib/parsers/typescript/parser');
const RNCodegen = require('@react-native/codegen/lib/generators/RNCodegen');

const flowParser = new FlowParser();
const tsParser = new TypeScriptParser();

const BUILD_DIRS = ['build', 'build-ngc'];
const CODEGEN_IMPORT_RE =
  /^import\s+codegenNativeComponent\s+from\s+['"][^'"]+['"];?\r?\n/m;
const ENGINE_CODEGEN_IMPORT_RE =
  /^import\s*\{([^}]*)\}\s*from\s*(['"]@symbiote-native\/engine['"]);?\r?\n/m;
const DEFAULT_EXPORT_RE =
  /^export\s+default\s+codegenNativeComponent\([\s\S]*?\);[ \t]*(?:\r?\n|$)/m;

function stripViewConfigHeader(viewConfig) {
  return viewConfig
    .replace(/^\/\*\*[\s\S]*?\*\/\s*/m, '')
    .replace(/^'use strict';\s*/m, '')
    .trim();
}

function libraryNameOf(specPath) {
  return path.basename(specPath).replace(/NativeComponent\.(js|ts)$/, '').replace(/\.(js|ts)$/, '');
}

function parseSpecSchema(specPath) {
  const code = fs.readFileSync(specPath, 'utf8');
  const parser = specPath.endsWith('.js') ? flowParser : tsParser;
  return parser.parseString(code);
}

function resolveViewConfig(pkgDir, relativeJs) {
  const relativeTs = relativeJs.replace(/\.js$/, '.ts');
  const basenameNoExt = path.basename(relativeTs, '.ts');
  const candidates = [
    path.join(pkgDir, 'src', relativeTs),
    path.join(pkgDir, 'codegen-specs', `${basenameNoExt}.ts`),
    path.join(pkgDir, 'codegen-specs', `${basenameNoExt}.js`),
  ];

  let lastError;
  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue;
    try {
      const schema = parseSpecSchema(candidate);
      const libraryName = libraryNameOf(candidate);
      return stripViewConfigHeader(
        RNCodegen.generateViewConfig({ libraryName, schema }),
      );
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError ?? new Error(`No codegen spec found for ${relativeJs} in ${pkgDir}`);
}

function stripCodegenNativeComponentImport(js) {
  if (CODEGEN_IMPORT_RE.test(js)) {
    return js.replace(CODEGEN_IMPORT_RE, '');
  }
  return js.replace(ENGINE_CODEGEN_IMPORT_RE, (full, specs, source) => {
    const kept = specs
      .split(',')
      .map(s => s.trim())
      .filter(s => s && !/^codegenNativeComponent(\s+as\s+\w+)?$/.test(s));
    if (kept.length === 0) return '';
    return `import { ${kept.join(', ')} } from ${source};\n`;
  });
}

export function emitCodegenViewConfigs(pkgDir) {
  let rewritten = 0;
  for (const buildDirName of BUILD_DIRS) {
    const buildDir = path.join(pkgDir, buildDirName);
    for (const jsFile of listFilesWithSuffix(buildDir, '.js')) {
      const original = fs.readFileSync(jsFile, 'utf8');
      if (!DEFAULT_EXPORT_RE.test(original)) continue;

      const relativeJs = path.relative(buildDir, jsFile);
      const viewConfig = resolveViewConfig(pkgDir, relativeJs);
      const withoutImport = stripCodegenNativeComponentImport(original);
      const updated = withoutImport.replace(DEFAULT_EXPORT_RE, `${viewConfig}\n`);

      fs.writeFileSync(jsFile, updated);
      rewritten++;
    }
  }
  return rewritten;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const targets = process.argv.slice(2);
  const dirs =
    targets.length > 0
      ? targets.map(target => path.resolve(target))
      : publishablePackageEntries().map(({ dir }) => dir);
  const total = dirs.reduce(
    (sum, dir) => sum + emitCodegenViewConfigs(dir),
    0,
  );
  console.log(`ViewConfig modules emitted into build*/: ${total}`);
}
