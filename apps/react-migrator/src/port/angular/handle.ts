// The methods of a `useImperativeHandle` as members of the class, which a parent reaches by its ref
import type { IHandle } from '../vue-sfc/imperative-handle.ts';

// Typed from the handle `setup` returns, so a method keeps the parameters and result React gave it
export function handleMethodLines(
  owner: string,
  { keys, getters, isMounted }: IHandle,
): string[] {
  const handle = `ReturnType<typeof setup${owner}>['handle']`;
  if (isMounted)
    return keys.map(key => {
      const property = JSON.stringify(key);
      return `  get [${property}](): ${handle}[${property}] { return this.scope.handle[${property}]; }`;
    });
  return keys.flatMap(key =>
    getters?.has(key)
      ? [
          `  get ${key}(): ${handle}['${key}'] {`,
          `    return this.scope.handle.${key};`,
          '  }',
        ]
      : [
          `  ${key}(...args: Parameters<${handle}['${key}']>): ReturnType<${handle}['${key}']> {`,
          `    return this.scope.handle.${key}(...args);`,
          '  }',
        ],
  );
}
