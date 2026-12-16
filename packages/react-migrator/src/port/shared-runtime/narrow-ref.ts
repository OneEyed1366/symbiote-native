// A function ref is handed a loose node, which the adapter's own guard narrows to the engine one
export function narrowRef(
  { ref, ...rest }: Record<string, unknown>,
  narrow: (node: unknown) => unknown,
): Record<string, unknown> {
  if (typeof ref !== 'function') return rest;
  return { ...rest, ref: (node: unknown) => ref(narrow(node) ?? null) };
}
