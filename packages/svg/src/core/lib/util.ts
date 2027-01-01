export function pickNotNil(object: { [prop: string]: unknown }) {
  const result: {
    [prop: string]: unknown;
  } = {};
  for (const key in object) {
    if (Object.hasOwn(object, key)) {
      const value = object[key];
      if (value !== undefined && value !== null) {
        result[key] = value;
      }
    }
  }
  return result;
}
export const idPattern = /#([^)]+)'?\)?$/;
const PRODUCTION = 'production';
const DEV = process.env.NODE_ENV !== PRODUCTION;
const warnings = new Set<string>();
function warnOnce(condition: boolean, ...rest: unknown[]) {
  if (DEV && condition) {
    const key = rest.join(' ');
    if (warnings.has(key)) {
      return;
    }
    warnings.add(key);
    console.warn(...rest);
  }
}
export const warnUnimplementedFilter = () => {
  warnOnce(
    true,
    `Some of the used filters are not yet supported on native platforms. Please check the USAGE.md for more info. Not implemented filters:\n`,
    JSON.stringify(
      [
        'FeComponentTransfer',
        'FeConvolveMatrix',
        'FeDiffuseLighting',
        'FeDisplacementMap',
        'FeFuncA',
        'FeFuncB',
        'FeFuncG',
        'FeFuncR',
        'FeImage',
        'FeMorphology',
        'FePointLight',
        'FeSpecularLighting',
        'FeSpotLight',
        'FeTile',
        'FeTurbulence',
      ],
      null,
      2,
    ),
  );
};
