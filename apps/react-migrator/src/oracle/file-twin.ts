// The target's own file behind a file of our hand port: `asset-uris` is upstream's `AssetUris`
import { basename } from 'node:path';

// Our names for the entry and for the seam, which have rules of their own
const OWN_NAMES = ['index', 'core', 'native-module'] as const;
const MODULE_EXTENSION = /\.[jt]sx?$/;
// A svelte port keeps a file's runes in `Thing.runes.svelte.ts`
const RUNES_SUFFIX = /\.runes\.svelte$/;

type IOwnName = (typeof OWN_NAMES)[number];

const spelled = (name: string): string =>
  name.replace(/[-.]/g, '').toLowerCase();

const stemOf = (path: string): string =>
  spelled(
    basename(path).replace(MODULE_EXTENSION, '').replace(RUNES_SUFFIX, ''),
  );

// `types` of ours is `Thing.types` upstream, the unit it types written before the part
const partOf = (path: string, name: string): boolean =>
  basename(path)
    .replace(MODULE_EXTENSION, '')
    .toLowerCase()
    .endsWith(`.${name.toLowerCase()}`);

const onlyOne = (twins: string[]): string | undefined =>
  twins.length === 1 ? twins[0].replace(MODULE_EXTENSION, '') : undefined;

// Its path without the extension, or nothing where no file or more than one is spelled alike
// The native file stands for the seam, so a file of ours spelled like it is not its twin
export function twinOf(
  specifier: string,
  files: string[],
  nativeFile?: string,
): string | undefined {
  const name = basename(specifier);
  if (OWN_NAMES.some((own: IOwnName) => own === name)) return undefined;
  const own = files.filter(
    file => file.replace(MODULE_EXTENSION, '') !== nativeFile,
  );
  const alike = own.filter(file => stemOf(file) === spelled(name));
  return alike.length > 0
    ? onlyOne(alike)
    : onlyOne(own.filter(file => partOf(file, name)));
}
