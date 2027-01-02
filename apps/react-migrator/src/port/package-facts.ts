// What a port has to know about all files of a package before it ports the first one
import type {
  ClassDeclaration,
  File,
  Node,
  Program,
  Statement,
} from '@babel/types';
import {
  DEFAULT_EXPORT,
  PLATFORM_PART,
  babelTypes as t,
  importedNameOf,
  parseFile,
  resolveModule,
  someNode,
  traverse,
} from '../source-graph.ts';
import type { IReadFile } from '../source-graph.ts';
import { nativeOptions } from './flow-native-options.ts';
import { platformInputs } from './flow-platform.ts';
import { colorInputs } from './flow-color-inputs.ts';
import { dateInputs } from './flow-date-inputs.ts';
import { rejectionFields, typeRejections } from './flow-rejections.ts';
import { COMPONENT_BASES, extendsReactComponent } from './class-components.ts';
import { inlineClassMixin } from './class-mixin.ts';
import { RENDER, lifecycleOf } from './class-members.ts';
import { REACT_API, REACT_MODULE, reactBindings } from './react-shapes.ts';
import {
  reactiveParamsIn,
  setReactiveParams,
} from './vue-sfc/reactive-arguments.ts';

// A class that stays a class: one of a hierarchy over `React.Component`, or one with a state
export type IKeptClass = {
  // By a `render` of its own or of a class above it, so it gets a component
  isDrawn: boolean;
  // The name of the class above it where that one is drawn, and so renamed
  drawnBase: string | null;
};
type IFound = {
  key: string;
  name: string;
  hasRender: boolean;
  // Its state and life are all ones the component of a kept class tells it
  isStateful: boolean;
  baseKey: string | null;
  isOverReact: boolean;
};
type IImport = { source: string; imported: string };

const keyOf = (file: string, name: string): string => `${file}#${name}`;

let kept: ReadonlyMap<string, IKeptClass> = new Map();
// Every class of the package, under `default` too where its file exports it so
let classes: ReadonlyMap<string, IFound> = new Map();

// A module with no platform and no extension: one import stands for every file of it
const moduleOf = (file: string): string =>
  file.replace(PLATFORM_PART, '').replace(/\.[jt]sx?$/, '');
// What hands out a handle: a module an import can name, and `file#name` of a top-level component
let handles: ReadonlySet<string> = new Set();

// Whether the tag `name` of `file`, declared by `declaration`, is a component with a handle
export function exposesHandle(
  file: string,
  name: string,
  declaration: Node | undefined,
): boolean {
  if (!t.isImportDeclaration(declaration))
    return handles.has(keyOf(file, name));
  const target = resolveModule(file, declaration.source.value);
  return target !== null && handles.has(moduleOf(target));
}

function handlesIn(file: string, { program }: File): string[] {
  const names = program.body.flatMap(statement => {
    const isHandled = someNode(statement, node =>
      t.isIdentifier(node, { name: REACT_API.useImperativeHandle }),
    );
    // An import of the hook names it too, and hands out nothing
    if (!isHandled || t.isImportDeclaration(statement)) return [];
    return Object.keys(t.getOuterBindingIdentifiers(statement));
  });
  return names.length === 0
    ? []
    : [moduleOf(file), ...names.map(name => keyOf(file, name))];
}

export function classLineage(file: string, name: string): string[] {
  const keys: string[] = [];
  let current = classes.get(keyOf(file, name));
  while (current && !keys.includes(current.key)) {
    keys.push(current.key);
    current = current.baseKey ? classes.get(current.baseKey) : undefined;
  }
  return keys;
}

export function exposesKeptClass(
  file: string,
  name: string,
  declaration: Node | undefined,
): boolean {
  const isDrawnAt = (target: string, imported: string): boolean => {
    const found = classes.get(keyOf(target, imported));
    return found !== undefined && kept.get(found.key)?.isDrawn === true;
  };
  if (!t.isImportDeclaration(declaration)) return isDrawnAt(file, name);
  const target = resolveModule(file, declaration.source.value);
  if (!target) return false;
  return declaration.specifiers.some(specifier =>
    isDrawnAt(target, importedNameOf(specifier) || name),
  );
}

export const keptClassOf = (
  file: string,
  name: string,
): IKeptClass | undefined => kept.get(keyOf(file, name));

export const holdsKeptClass = (file: string): boolean =>
  [...kept.keys()].some(key => key.startsWith(keyOf(file, '')));

// The name of a drawn class that an import brings in, null for anything else
export function drawnClassImported(
  file: string,
  source: string,
  imported: string,
): string | null {
  const target = resolveModule(file, source);
  const found = target ? classes.get(keyOf(target, imported)) : undefined;
  return found && kept.get(found.key)?.isDrawn ? found.name : null;
}

function importsOf({ body }: Program): Map<string, IImport> {
  const imports = new Map<string, IImport>();
  for (const statement of body) {
    if (!t.isImportDeclaration(statement)) continue;
    for (const specifier of statement.specifiers) {
      const imported = importedNameOf(specifier);
      imports.set(specifier.local.name, {
        source: statement.source.value,
        imported,
      });
    }
  }
  return imports;
}

function classOf(statement: Statement): ClassDeclaration | null {
  const isExport =
    t.isExportNamedDeclaration(statement) ||
    t.isExportDefaultDeclaration(statement);
  const declaration = isExport ? statement.declaration : statement;
  return t.isClassDeclaration(declaration) ? declaration : null;
}

function baseOf(
  file: string,
  base: ClassDeclaration['superClass'],
  imports: Map<string, IImport>,
) {
  const isMember = t.isMemberExpression(base);
  const root = isMember ? base.object : base;
  if (!t.isIdentifier(root)) return { baseKey: null, isOverReact: false };
  const from = imports.get(root.name);
  if (from?.source === REACT_MODULE) {
    const property =
      isMember && t.isIdentifier(base.property)
        ? base.property.name
        : from.imported;
    return { baseKey: null, isOverReact: COMPONENT_BASES.has(property) };
  }
  if (from === undefined)
    return { baseKey: keyOf(file, root.name), isOverReact: false };
  const target = resolveModule(file, from.source);
  return {
    baseKey: target && keyOf(target, from.imported),
    isOverReact: false,
  };
}

// Each class under its own name, and under `default` where the file exports it so
function classesIn(file: string, ast: File): [string, IFound][] {
  const imports = importsOf(ast.program);
  const byDefault = ast.program.body.find(each =>
    t.isExportDefaultDeclaration(each),
  );
  return ast.program.body.flatMap((statement): [string, IFound][] => {
    const declaration = classOf(statement);
    const name = declaration?.id?.name;
    if (!declaration || !name) return [];
    const hasRender = declaration.body.body.some(
      each =>
        t.isClassMethod(each) && t.isIdentifier(each.key, { name: RENDER }),
    );
    const above = baseOf(file, declaration.superClass, imports);
    const { told, untold } = lifecycleOf(declaration);
    const isStateful = told.length > 0 && untold.length === 0;
    const found = {
      key: keyOf(file, name),
      name,
      hasRender,
      isStateful,
      ...above,
    };
    const isDefault =
      statement === byDefault ||
      (t.isExportDefaultDeclaration(byDefault) &&
        t.isIdentifier(byDefault.declaration, { name }));
    const own: [string, IFound] = [found.key, found];
    return isDefault ? [own, [keyOf(file, DEFAULT_EXPORT), found]] : [own];
  });
}

// The classes that extend a class of the package, and the classes they extend
function keptClassesIn(
  found: ReadonlyMap<string, IFound>,
): Map<string, IKeptClass> {
  const parentOf = ({ baseKey }: IFound) =>
    baseKey === null ? undefined : found.get(baseKey);
  const isOverReact = (each: IFound): boolean => {
    const parent = parentOf(each);
    return parent === undefined ? each.isOverReact : isOverReact(parent);
  };
  const isDrawn = (each: IFound): boolean => {
    const parent = parentOf(each);
    return each.hasRender || (parent !== undefined && isDrawn(parent));
  };
  const result = new Map<string, IKeptClass>();
  for (const each of new Set(found.values())) {
    const above = parentOf(each);
    // No function takes the place of a state, so a lone class with one stays too
    if (each.isStateful && each.isOverReact && each.hasRender) {
      result.set(each.key, { isDrawn: true, drawnBase: null });
    }
    if (above === undefined || !isOverReact(above)) continue;
    for (const one of [above, each]) {
      const parent = parentOf(one);
      const drawnBase =
        parent !== undefined && isDrawn(parent) ? parent.name : null;
      result.set(one.key, { isDrawn: isDrawn(one), drawnBase });
    }
  }
  return result;
}

function collectRejections(files: string[], readFile: IReadFile): Set<string> {
  const rejections = new Set<string>();
  for (const file of files) {
    const ast = readFile(file);
    const imports = importsOf(ast.program);
    rejectionFields(
      ast,
      type => {
        if (!t.isTSTypeReference(type) || !t.isIdentifier(type.typeName))
          return null;
        const from = imports.get(type.typeName.name);
        if (!from) return keyOf(file, type.typeName.name);
        const target = from.source.startsWith('.')
          ? resolveModule(file, from.source)
          : from.source.split('/')[0];
        return target && keyOf(target, from.imported);
      },
      rejections,
    );
  }
  return rejections;
}

function componentAncestor(
  found: IFound | undefined,
  originals: ReadonlyMap<string, IFound>,
): boolean {
  const seen = new Set<string>();
  while (found && !seen.has(found.key)) {
    if (found.isOverReact) return true;
    seen.add(found.key);
    found = found.baseKey ? originals.get(found.baseKey) : undefined;
  }
  return false;
}
function prepareMixins(
  file: string,
  ast: File,
  readFile: IReadFile,
  originals: ReadonlyMap<string, IFound>,
): File {
  const imports = importsOf(ast.program);
  traverse(ast, {
    Program(program) {
      const react = reactBindings(program);
      for (const statement of program.get('body')) {
        const isExport =
          statement.isExportNamedDeclaration() ||
          statement.isExportDefaultDeclaration();
        const declaration = isExport ? statement.get('declaration') : statement;
        if (Array.isArray(declaration) || !declaration.isClassDeclaration())
          continue;
        inlineClassMixin(
          declaration,
          base => {
            if (extendsReactComponent(base, react)) return true;
            const { baseKey } = baseOf(file, base, imports);
            return componentAncestor(
              baseKey ? originals.get(baseKey) : undefined,
              originals,
            );
          },
          react,
          { file, readFile },
        );
      }
      program.stop();
    },
  });
  return ast;
}
export function readPackageFacts(
  files: string[],
  readFile: IReadFile,
): IReadFile {
  setReactiveParams(reactiveParamsIn(files));
  const originals = new Map(
    files.flatMap(file => classesIn(file, readFile(file))),
  );
  const prepare = (file: string, ast: File) =>
    prepareMixins(file, ast, readFile, originals);
  classes = new Map(
    files.flatMap(file =>
      classesIn(file, prepare(file, t.cloneNode(readFile(file), true))),
    ),
  );
  kept = keptClassesIn(classes);
  handles = new Set(files.flatMap(file => handlesIn(file, readFile(file))));
  const platform = platformInputs();
  const typeColors = colorInputs(files, readFile, platform.collect);
  const typeOptions = nativeOptions(files, readFile);
  const rejections = collectRejections(files, readFile);
  return file => {
    const ast = prepare(file, parseFile(file));
    if (!ast.program.extra?.fromFlow) return ast;
    platform.apply(file, ast);
    typeColors(file, ast);
    typeOptions(file, ast);
    dateInputs(file, ast, readFile);
    if (!rejections.size) return ast;
    for (const statement of ast.program.body) {
      const type = t.isExportNamedDeclaration(statement)
        ? statement.declaration
        : statement;
      if (t.isTSTypeAliasDeclaration(type))
        typeRejections(
          type.typeAnnotation,
          keyOf(file, type.id.name),
          rejections,
        );
    }
    return ast;
  };
}
