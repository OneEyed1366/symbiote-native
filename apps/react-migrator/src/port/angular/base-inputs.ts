// The inputs `SymbioteElement` declares, read from the adapter's build: a port leaves them to it
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const ADAPTER = '@symbiote-native/angular';
const BUILD = '../build/angular';
const ELEMENT_BASE = 'element-base.js';
// The compiled declaration of the class, whose `inputs` object holds a name and an alias per input
const INPUT_MAP = /type: SymbioteElement,[^{]*inputs: \{([^}]*)\}/;
const QUOTED = /"([^"]+)"/g;

let cached: ReadonlySet<string> | undefined;

const RESPONDER_HANDLER = /^on\w*Responder/;

// What `GestureResponderHandlers` of `react-native` holds: the element takes exactly those handlers
export const responderInputNames = (): string[] =>
  [...baseInputNames()].filter(name => RESPONDER_HANDLER.test(name));

export function baseInputNames(): ReadonlySet<string> {
  if (cached !== undefined) return cached;
  // The package's `main` is its source, next to the build the ports type-check against
  const source = dirname(createRequire(import.meta.url).resolve(ADAPTER));
  const code = readFileSync(join(source, BUILD, ELEMENT_BASE), 'utf8');
  const map = INPUT_MAP.exec(code)?.[1];
  if (map === undefined)
    throw new Error(`no input map of SymbioteElement in ${ELEMENT_BASE}`);
  cached = new Set([...map.matchAll(QUOTED)].map(each => each[1] ?? ''));
  return cached;
}
