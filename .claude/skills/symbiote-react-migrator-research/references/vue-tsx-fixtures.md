# Mounting a generated Vue TSX component in Vitest

Use ``portSource(`live-ref/${target}`, files, target)`` with a separate `vue-tsx` directory in the resulting path. The JSX transform in `vitest.config.ts` matches `.ports/**/vue-tsx/**/*.tsx`. Passing `PORT_TARGET.vueTsx` alone selects the generator. The directory selects the compiler when Vitest imports the output.

With `live-ref-vue-tsx/index.tsx`, generation succeeded but mounting produced `Text string "[object Object]" must be rendered inside a <Text>` and a Vue warning about extraneous attributes. Check the resolved path before changing the renderer. With `live-ref/vue-tsx/index.tsx`, the same fixture mounted, exposed `$el` and cleared its ref on unmount.

Run `pnpm exec vitest run packages/react-migrator/src/port/nullish-ref.test.ts` to check both Vue targets. Revisit this convention if Vitest changes how it selects the Vue JSX transform.
