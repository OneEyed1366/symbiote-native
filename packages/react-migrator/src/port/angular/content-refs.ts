import {
  hasNativeRefForward,
  componentRefLines,
} from './forwarded-ref-below-root.ts';
import { dynamicRefLines } from './dynamic-tag.ts';
import type { IDrawn } from './content-tree.ts';

export type IRefHolder = Pick<
  IDrawn,
  'key' | 'viewName' | 'isComponent' | 'chosen'
> & {
  isDynamic?: boolean;
  element?: IDrawn['element'];
};

function hostRefField(key: string): string {
  return `  private readonly ${key}Attach = this.hostRef(node => this.handOver(this.scope.${key}Ref(), node));`;
}

// A query setter: the ref gets each node that appears and never a missing one. A ported component
// hands out its own instance, a host tag the native node it drew
export function refLines(holder: IRefHolder): string[] {
  if (holder.isDynamic) return dynamicRefLines(holder.key);
  const { key, isComponent, viewName } = holder;
  // The outlet of a chosen view swaps its node when the choice changes, which no query setter sees,
  // so the class looks at the outlet after every check
  if (holder.chosen !== null)
    return [
      hostRefField(key),
      `  @ViewChild('${key}') ${key}Outlet?: DescriptorOutlet;`,
      `  ${key}Sync(): void {`,
      `    this.${key}Attach(hostInstance(this.${key}Outlet?.rootNode) ?? null);`,
      '  }',
    ];
  if (!isComponent)
    return [
      hostRefField(key),
      `  @ViewChild('${key}', { read: AngularElementRef }) set ${key}(ref: AngularElementRef<unknown> | undefined) {`,
      `    this.${key}Attach(hostInstance(ref?.nativeElement) ?? null);`,
      '  }',
    ];
  return componentRefLines(
    key,
    viewName,
    hasNativeRefForward(holder.element) ? hostRefField(key) : undefined,
  );
}

export function localOutletRefLines(key: string): string[] {
  return [
    `  @ViewChild('${key}', { read: NgComponentOutlet }) ${key}Outlet?: NgComponentOutlet;`,
    `  ${key}Sync(): void {`,
    `    const node = hostInstance(this.${key}Outlet?.componentInstance) ?? null;`,
    `    const box: unknown = this.scope.${key}Ref();`,
    `    if (typeof box === 'function') Reflect.apply(box, null, [node]);`,
    `    else if (box !== null && typeof box === 'object') Reflect.set(box, 'current', node);`,
    '  }',
  ];
}
