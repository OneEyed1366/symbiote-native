// A mock of our `core` may stand for one unit the hook leans on, as `Asset` is for `useAssets`.
// Then that unit alone is mocked, and nothing else of upstream has to load
import type { CallExpression } from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';

export type IUnitMock = {
  // The file to mock, and for each import the file its names are taken from
  unit: string;
  homes: string[];
};

type IPackageFiles = {
  // Each export of the target -> the file that declares it
  declaredIn: Record<string, string>;
  nativeFile: string;
};

// The names a factory fakes, where it plainly returns an object
function fakedNames(mock: CallExpression): string[] {
  const [, factory] = mock.arguments;
  if (!t.isArrowFunctionExpression(factory)) return [];
  const { body } = factory;
  if (!t.isObjectExpression(body)) return [];
  const keys = body.properties.flatMap(property =>
    t.isObjectProperty(property) && t.isIdentifier(property.key)
      ? [property.key.name]
      : [],
  );
  return keys.length === body.properties.length ? keys : [];
}

// The one file that declares every name, or nothing
function sharedHome(
  names: string[],
  declaredIn: Record<string, string>,
): string | undefined {
  const [home, ...rest] = names.map(name => declaredIn[name]);
  return rest.every(each => each === home) ? home : undefined;
}

// `imported` holds the names of each import the test takes from our package
export function unitMockOf(
  mock: CallExpression,
  imported: string[][],
  files: IPackageFiles,
): IUnitMock | undefined {
  const unit = sharedHome(fakedNames(mock), files.declaredIn);
  if (unit === undefined || unit === files.nativeFile) return undefined;
  const homes = imported.flatMap(names => {
    const home = sharedHome(names, files.declaredIn);
    return home === undefined || home === unit ? [] : [home];
  });
  const isEveryImportPlaced = homes.length === imported.length;
  return imported.length > 0 && isEveryImportPlaced
    ? { unit, homes }
    : undefined;
}
