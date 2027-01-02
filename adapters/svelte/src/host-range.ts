import {
  getNativeTag,
  isAnchor,
  isRawTextNode,
  isSymbioteNode,
  registerPostCommit,
  unregisterPostCommit,
  type ISymbioteNode,
} from '@symbiote-native/engine';

type IReadSibling = (node: ISymbioteNode) => ISymbioteNode | null;
type IReadParent = (node: ISymbioteNode) => object | undefined;
type IObserver = {
  start: ISymbioteNode;
  end: ISymbioteNode;
  sibling: IReadSibling;
  parent: IReadParent;
  notify: (roots: ISymbioteNode[]) => void;
  previous?: ISymbioteNode[];
};
const observers = new Set<IObserver>();
let isScheduled = false;
function rootsInRange(observer: IObserver): ISymbioteNode[] {
  const parent = observer.parent(observer.start);
  if (parent === undefined || observer.parent(observer.end) !== parent)
    return [];
  const roots: ISymbioteNode[] = [];
  let node = observer.sibling(observer.start);
  while (node !== null && node !== observer.end) {
    if (!isAnchor(node) && !isRawTextNode(node)) roots.push(node);
    node = observer.sibling(node);
  }
  return node === observer.end ? roots : [];
}
function notifyRanges(): void {
  isScheduled = false;
  for (const observer of observers) {
    const parent = observer.parent(observer.start);
    if (
      parent !== undefined &&
      (!isSymbioteNode(parent) || getNativeTag(parent) === undefined)
    )
      continue;
    if (parent === undefined && observer.previous === undefined) continue;
    const roots = rootsInRange(observer);
    if (roots.some(root => getNativeTag(root) === undefined)) continue;
    const previous = observer.previous;
    if (
      previous &&
      previous.length === roots.length &&
      previous.every((node, index) => node === roots[index])
    )
      continue;
    observer.previous = roots;
    observer.notify(roots);
  }
}
function scheduleHostRanges(): void {
  if (isScheduled || observers.size === 0) return;
  isScheduled = true;
  notifyRanges();
}
let traversal: Pick<IObserver, 'sibling' | 'parent'> | undefined;
export function configureHostRange(
  operations: Pick<IObserver, 'sibling' | 'parent'>,
): void {
  traversal = operations;
}
export function observeHostRange(
  start: ISymbioteNode,
  end: ISymbioteNode,
  notify: (roots: ISymbioteNode[]) => void,
): () => void {
  if (traversal === undefined)
    throw new Error('Svelte renderer is not initialized');
  const observer: IObserver = { start, end, notify, ...traversal };
  if (observers.size === 0) registerPostCommit(scheduleHostRanges);
  observers.add(observer);
  scheduleHostRanges();
  return () => {
    observers.delete(observer);
    if (observers.size === 0) unregisterPostCommit(scheduleHostRanges);
  };
}
