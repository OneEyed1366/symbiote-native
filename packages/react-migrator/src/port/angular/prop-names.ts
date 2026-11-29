// The members of a props type, followed through the package's own declarations: each is an input
import type {
  Statement,
  TSInterfaceDeclaration,
  TSType,
  TSTypeAliasDeclaration,
  TSTypeElement,
} from '@babel/types';
import { babelTypes as t, importedNameOf, resolveModule } from '../../source-graph.ts';
import type { IReadFile } from '../../source-graph.ts';
import { printCode } from '../codegen.ts';
import { refuse } from '../ledger.ts';
import { REACT_NATIVE_MODULE } from '../vue-sfc/sfc-imports.ts';
import { FRAMEWORK_MEMBERS } from '../vue-sfc/statements.ts';

// The `react-native` type whose members `SymbioteElement` already declares as inputs
const ELEMENT_PROPS = 'ViewProps';

export type ITypeSource = { file: string; readFile: IReadFile };

type ITypeDeclaration = TSInterfaceDeclaration | TSTypeAliasDeclaration;

export type IPropMember = { name: string; isRequired: boolean };

// A member the walk missed would get no input, and a static attribute for it would vanish
const unlisted = (what: string): never => refuse(`${what} has members no input can be listed for`);

function memberOf(member: TSTypeElement): IPropMember {
  if (!t.isTSPropertySignature(member) && !t.isTSMethodSignature(member)) {
    return unlisted('a props signature without a name');
  }
  const { key } = member;
  const isRequired = !member.optional;
  if (t.isIdentifier(key)) return { name: key.name, isRequired };
  return t.isStringLiteral(key) ? { name: key.value, isRequired } : unlisted('a computed props member');
}

function declarationNamed(body: Statement[], name: string): ITypeDeclaration | null {
  for (const statement of body) {
    const declaration = t.isExportNamedDeclaration(statement) ? statement.declaration : statement;
    const isType = t.isTSInterfaceDeclaration(declaration) || t.isTSTypeAliasDeclaration(declaration);
    if (isType && declaration.id.name === name) return declaration;
  }
  return null;
}

function importedMembers(name: string, source: ITypeSource): IPropMember[] {
  const imports = source.readFile(source.file).program.body.filter((each) => t.isImportDeclaration(each));
  for (const declaration of imports) {
    const specifier = declaration.specifiers.find((each) => each.local.name === name);
    if (specifier === undefined) continue;
    const imported = importedNameOf(specifier);
    if (declaration.source.value === REACT_NATIVE_MODULE && imported === ELEMENT_PROPS) return [];
    const target = resolveModule(source.file, declaration.source.value);
    return target === null ? unlisted(`props base ${name}`) : namedMembers(imported, { ...source, file: target });
  }
  return unlisted(`props base ${name}`);
}

function namedMembers(name: string, source: ITypeSource): IPropMember[] {
  const declaration = declarationNamed(source.readFile(source.file).program.body, name);
  if (declaration === null) return importedMembers(name, source);
  if (t.isTSTypeAliasDeclaration(declaration)) return typeMemberNames(declaration.typeAnnotation, source);
  const inherited = (declaration.extends ?? []).flatMap((base) => {
    const isPlain = t.isIdentifier(base.expression) && !base.typeParameters;
    return isPlain && t.isIdentifier(base.expression)
      ? namedMembers(base.expression.name, source)
      : unlisted(`interface ${name}`);
  });
  return [...inherited, ...declaration.body.body.map(memberOf)];
}

function typeMemberNames(type: TSType, source: ITypeSource): IPropMember[] {
  if (t.isTSTypeLiteral(type)) return type.members.map(memberOf);
  if (t.isTSIntersectionType(type)) return type.types.flatMap((each) => typeMemberNames(each, source));
  const isPlainName = t.isTSTypeReference(type) && !type.typeParameters && t.isIdentifier(type.typeName);
  if (isPlainName && t.isIdentifier(type.typeName)) return namedMembers(type.typeName.name, source);
  return unlisted(`props type ${printCode(type)}`);
}

// `children` and `ref` are the template's to hand over, so neither is an input
export function inputsOf(type: TSType, source: ITypeSource): IPropMember[] {
  const members = new Map<string, boolean>();
  for (const { name, isRequired } of typeMemberNames(type, source)) {
    if (!FRAMEWORK_MEMBERS.has(name)) members.set(name, isRequired || members.get(name) === true);
  }
  return [...members].map(([name, isRequired]) => ({ name, isRequired }));
}
