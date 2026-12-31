import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import ts from 'typescript';
import type { IPropMember } from './prop-names-mapped.ts';

const PROP_TYPES = {
  scroll: 'ScrollViewProps',
  text: 'TextProps',
  drawer: 'DrawerLayoutAndroidProps',
  list: 'FlatListProps',
  feedback: 'TouchableWithoutFeedbackProps',
  opacity: 'TouchableOpacityProps',
  highlight: 'TouchableHighlightProps',
  nativeFeedback: 'TouchableNativeFeedbackProps',
} as const;
const nativeTypes: ReadonlySet<string> = new Set(Object.values(PROP_TYPES));

// `FlatList` inherits inputs from a separate package, `@react-native/virtualized-lists`
function readNativeProps() {
  const manifest = createRequire(import.meta.url).resolve(
    'react-native/package.json',
  );
  const file = join(dirname(manifest), 'types/index.d.ts');
  const program = ts.createProgram([file], {
    module: ts.ModuleKind.NodeNext,
    types: [],
  });
  const checker = program.getTypeChecker();
  const entry = program.getSourceFile(file);
  const module = entry && checker.getSymbolAtLocation(entry);
  if (!module)
    throw new Error(`Cannot read React Native declarations in ${file}`);
  const result = new Map<string, IPropMember[]>();
  for (const symbol of checker.getExportsOfModule(module)) {
    if (!nativeTypes.has(symbol.name)) continue;
    const type = checker.getDeclaredTypeOfSymbol(symbol);
    const members = checker.getPropertiesOfType(type);
    if (!members.length || checker.getIndexInfosOfType(type).length) continue;
    result.set(
      symbol.name,
      members.map(member => ({
        name: member.name,
        isRequired: !(member.flags & ts.SymbolFlags.Optional),
      })),
    );
  }
  return result;
}

let cached: Map<string, IPropMember[]> | undefined;

export function nativePropNames(name: string): IPropMember[] | null {
  if (!nativeTypes.has(name)) return null;
  cached ??= readNativeProps();
  return cached.get(name) ?? null;
}
