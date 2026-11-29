// A class of a fixed shape, written as source: only its names vary from one port to the next
import { parse } from '@babel/parser';
import type { ParserPlugin } from '@babel/parser';
import type { ClassDeclaration } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';

const CLASS_SYNTAX = ['typescript', 'decorators-legacy'] as const satisfies readonly ParserPlugin[];

export function parsedClass(lines: string[]): ClassDeclaration {
  const [parsed] = parse(lines.join('\n'), { sourceType: 'module', plugins: [...CLASS_SYNTAX] }).program.body;
  if (!t.isClassDeclaration(parsed)) throw new Error(`no class parsed out of: ${lines.join('\n')}`);
  return parsed;
}
