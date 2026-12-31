// Restores non-props `ref` fields dropped for template refs and retypes ambient `React.Component`
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import type { NodePath } from '@babel/traverse';
import type {
  Node,
  Program,
  Statement,
  TSInterfaceDeclaration,
  TSPropertySignature,
  TSTypeElement,
} from '@babel/types';
import { babelTypes as t, type IReadFile } from '../../source-graph.ts';
import { importOf } from '../native-views.ts';
import { PORT_RUNTIME } from '../vue-sfc/runtime-names.ts';

const COMPONENT_BASE_NAMES = ['Component', 'PureComponent'] as const;
type IComponentBase = (typeof COMPONENT_BASE_NAMES)[number];
const COMPONENT_BASES: ReadonlySet<string> = new Set<IComponentBase>(
  COMPONENT_BASE_NAMES,
);
const REF_OBJECT_TYPE_NAMES = ['MutableRefObject', 'RefObject'] as const;
type IRefObjectType = (typeof REF_OBJECT_TYPE_NAMES)[number];
const REF_OBJECT_TYPES: ReadonlySet<string> = new Set<IRefObjectType>(
  REF_OBJECT_TYPE_NAMES,
);

function isNamedRefField(member: TSTypeElement): member is TSPropertySignature {
  if (!t.isTSPropertySignature(member) || member.computed) return false;
  return t.isIdentifier(member.key, { name: 'ref' });
}

function interfaceOf(stmt: Statement): TSInterfaceDeclaration | null {
  const decl = t.isExportNamedDeclaration(stmt) ? stmt.declaration : stmt;
  return t.isTSInterfaceDeclaration(decl) ? decl : null;
}

function reactMemberName(typeName: Node): string | null {
  if (!t.isTSQualifiedName(typeName)) return null;
  if (!t.isIdentifier(typeName.left, { name: 'React' })) return null;
  return t.isIdentifier(typeName.right) ? typeName.right.name : null;
}

function collectUpstreamRefMembers(
  upstream: Program,
): Map<string, TSPropertySignature> {
  const saved = new Map<string, TSPropertySignature>();
  for (const stmt of upstream.body) {
    const iface = interfaceOf(stmt);
    if (!iface) continue;
    const refMember = iface.body.body.find(member => {
      if (!isNamedRefField(member)) return false;
      const ann = member.typeAnnotation?.typeAnnotation;
      if (!t.isTSTypeReference(ann)) return false;
      const name = t.isIdentifier(ann.typeName)
        ? ann.typeName.name
        : reactMemberName(ann.typeName);
      return name !== null && REF_OBJECT_TYPES.has(name);
    });
    if (refMember && isNamedRefField(refMember)) {
      saved.set(iface.id.name, refMember);
    }
  }
  return saved;
}

export function restoreAngularRefMembers(
  program: NodePath<Program>,
  file: string,
  readFile: IReadFile,
): void {
  let usesRefCurrent = false;
  program.traverse({
    MemberExpression(path) {
      const { node } = path;
      if (
        node.computed ||
        !t.isIdentifier(node.property, { name: 'current' })
      ) {
        return;
      }
      if (
        !t.isMemberExpression(node.object) ||
        node.object.computed ||
        !t.isIdentifier(node.object.property, { name: 'ref' })
      ) {
        return;
      }
      usesRefCurrent = true;
      path.stop();
    },
  });
  if (!usesRefCurrent) return;
  let upstream: Program;
  try {
    upstream = readFile(file).program;
  } catch {
    return;
  }
  const upstreamByName = collectUpstreamRefMembers(upstream);
  if (upstreamByName.size === 0) return;
  for (const stmt of program.node.body) {
    const iface = interfaceOf(stmt);
    if (!iface) continue;
    const saved = upstreamByName.get(iface.id.name);
    if (!saved) continue;
    if (iface.body.body.some(isNamedRefField)) continue;
    iface.body.body.unshift(t.cloneNode(saved, true));
  }
}

function packageSourceDir(file: string): string {
  let dir = dirname(file);
  while (true) {
    const manifestPath = join(dir, 'package.json');
    if (!existsSync(manifestPath)) {
      const parent = dirname(dir);
      if (parent === dir) return dirname(file);
      dir = parent;
      continue;
    }
    try {
      const parsed: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'));
      const isObject = parsed !== null && typeof parsed === 'object';
      if (isObject && 'source' in parsed && typeof parsed.source === 'string') {
        return dirname(resolve(dir, parsed.source));
      }
    } catch {
      // Fall through to src/ check
    }
    const srcDir = join(dir, 'src');
    return existsSync(srcDir) ? srcDir : dir;
  }
}

export function retypeAmbientAngularComponentInstances(
  program: NodePath<Program>,
  file: string,
): void {
  if (importOf(program.node.body, 'React') !== undefined) return;
  let retyped = false;
  program.traverse({
    TSTypeReference({ node, parentPath }) {
      const inInstancePosition =
        parentPath.isTSTypeAnnotation() ||
        parentPath.isTSAsExpression() ||
        parentPath.isTSUnionType();
      if (!inInstancePosition) return;
      const name = reactMemberName(node.typeName);
      if (name === null || !COMPONENT_BASES.has(name)) return;
      node.typeName = t.identifier(PORT_RUNTIME.portedComponent);
      retyped = true;
    },
    TSExpressionWithTypeArguments({ node, parentPath }) {
      if (!parentPath.isTSInterfaceDeclaration()) return;
      const name = reactMemberName(node.expression);
      if (name === null || !COMPONENT_BASES.has(name)) return;
      node.expression = t.identifier(PORT_RUNTIME.portedComponent);
      retyped = true;
    },
  });
  if (!retyped) return;
  if (importOf(program.node.body, PORT_RUNTIME.portedComponent) !== undefined) {
    return;
  }
  const rel = relative(dirname(file), packageSourceDir(file)).replace(
    /\\/g,
    '/',
  );
  const sourcePath =
    rel === '' ? './ported-component' : `${rel}/ported-component`;
  const imp = t.importDeclaration(
    [
      t.importSpecifier(
        t.identifier(PORT_RUNTIME.portedComponent),
        t.identifier(PORT_RUNTIME.portedComponent),
      ),
    ],
    t.stringLiteral(sourcePath),
  );
  imp.importKind = 'type';
  program.node.body.unshift(imp);
}
