// The frameworks a package is ported to, each a full copy of the package for that adapter
export const PORT_TARGET = {
  vueSfc: 'vue-sfc',
  vueTsx: 'vue-tsx',
  solid: 'solid',
  svelte: 'svelte',
  angular: 'angular',
  react: 'react',
} as const;
export type IPortTarget = (typeof PORT_TARGET)[keyof typeof PORT_TARGET];
