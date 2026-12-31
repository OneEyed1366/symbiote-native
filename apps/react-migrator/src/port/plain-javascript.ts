import { existsSync } from 'node:fs';
import type { IReadFile } from '../source-graph.ts';
import { babelTypes as t, someNode } from '../source-graph.ts';

const FLOW_PRAGMA = /@flow\b/;

const UNTYPED_NOCHECK_HEADER =
  '// @ts-nocheck — ported from untyped JS/Flow upstream; see original source for runtime contract';

export function isPlainJavaScript(file: string, readFile: IReadFile): boolean {
  if (!file.endsWith('.js') || existsSync(file.replace(/\.js$/, '.d.ts')))
    return false;
  const ast = readFile(file);
  if (ast.comments?.some(comment => FLOW_PRAGMA.test(comment.value)))
    return false;
  return !someNode(
    ast,
    node =>
      node.type.startsWith('TS') ||
      t.isFlow(node) ||
      t.isJSXElement(node) ||
      t.isJSXFragment(node),
  );
}

export function markUntypedCode(
  file: string,
  code: string | null,
  readFile: IReadFile,
): string | null {
  if (code === null || !file.endsWith('.js')) return code;
  const hasFlow =
    readFile(file).comments?.some(comment => FLOW_PRAGMA.test(comment.value)) ??
    false;
  if (!hasFlow && !isPlainJavaScript(file, readFile)) return code;
  if (/^\s*\/\/\s*@ts-nocheck\b/.test(code)) return code;
  return `${UNTYPED_NOCHECK_HEADER}\n${code}`;
}
