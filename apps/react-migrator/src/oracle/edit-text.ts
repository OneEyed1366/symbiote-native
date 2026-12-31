// What the edits of a derived test share: a range of the source, its text, and the seam import
export type IEdit = { start: number; end: number; text: string };

type IRanged = { start?: number | null; end?: number | null };

export function rangeOf(node: IRanged): Omit<IEdit, 'text'> {
  const { start, end } = node;
  if (start == null || end == null)
    throw new Error('a parsed node has no source range');
  return { start, end };
}

export function textOf(code: string, node: IRanged): string {
  const { start, end } = rangeOf(node);
  return code.slice(start, end);
}

const holds = (outer: IEdit, inner: IEdit): boolean =>
  outer.start <= inner.start &&
  inner.end <= outer.end &&
  outer.end - outer.start > inner.end - inner.start;

const sizeOf = (edit: IEdit): number => edit.end - edit.start;

// The text an edit writes carries the source it replaces, so an edit inside that source goes there
// The wider edit goes first: it takes the source of the narrower ones with it
function foldInto(code: string, outer: IEdit, inside: IEdit[]): string {
  const widest = [...inside].sort((a, b) => sizeOf(b) - sizeOf(a));
  return widest.reduce((text, inner) => {
    const written = code.slice(inner.start, inner.end);
    const parts = text.split(written);
    if (parts.length > 2)
      throw new Error(`the edit of ${written} has two places in the text`);
    // Text that left the source out has no place for it, and nothing is lost
    return parts.join(inner.text);
  }, outer.text);
}

// A range inside another is not applied on its own, as the outer one moves what it points at
export function foldNested(code: string, edits: IEdit[]): IEdit[] {
  const isInside = (edit: IEdit): boolean =>
    edits.some(other => holds(other, edit));
  return edits
    .filter(edit => !isInside(edit))
    .map(edit => ({
      ...edit,
      text: foldInto(
        code,
        edit,
        edits.filter(other => holds(edit, other)),
      ),
    }));
}

export const seamImport = (plan: { seamModule: string }): string =>
  `(await import('${plan.seamModule}'))`;
