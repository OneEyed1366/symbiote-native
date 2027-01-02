// A directive for the compiler covers the next line only, so a port has to keep that line whole
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { PORT_TARGET } from './port-package';
import { portSource } from './rules-harness';

const WITH_DIRECTIVE = [
  'export function split(input: { id?: string; name?: string }) {',
  '  // @ts-expect-error id is only there for callers that skip the types',
  '  const { id, ...details } = input;',
  '  return [id, details];',
  '}',
].join('\n');

const WITHOUT_DIRECTIVE = WITH_DIRECTIVE.replace(/.*@ts-expect-error.*\n/, '');

function printed(name: string, source: string): string {
  const files = { 'index.ts': source };
  const { outDir, entryOut } = portSource(name, files, PORT_TARGET.vueSfc);
  return readFileSync(join(outDir, entryOut), 'utf8');
}

const MULTILINE_MEMBER_WITH_DIRECTIVE = [
  '// @ts-ignore optional peer dependency',
  "type WebImagesType = typeof import('optional-pkg')['WebImages'];",
  'export function load(): WebImagesType {',
  "  return require('optional-pkg')",
  '    .WebImages as WebImagesType;',
  '}',
].join('\n');

describe('a ported line under a compiler directive', () => {
  it('stays on one line, as it was written', () => {
    expect(printed('directive-kept', WITH_DIRECTIVE)).toContain(
      '// @ts-expect-error id is only there for callers that skip the types\n  const { id, ...details } = input;',
    );
  });

  it('keeps multiline member access parseable when retaining lines', () => {
    const out = printed(
      'directive-multiline-member',
      MULTILINE_MEMBER_WITH_DIRECTIVE,
    );
    expect(out).not.toMatch(/\.\s*\n\s*WebImages\b/);
  });

  it('is printed as the printer likes it when no directive sits above', () => {
    expect(printed('directive-none', WITHOUT_DIRECTIVE)).toContain(
      'const {\n    id,',
    );
  });
});
