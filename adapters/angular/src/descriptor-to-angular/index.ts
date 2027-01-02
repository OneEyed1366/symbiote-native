// Angular needs an outlet because its templates cannot return elements like React or Vue
// Patching by type and key preserves native identity for Fabric's clone-on-write commits

import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Input,
  Renderer2,
  type OnChanges,
  type OnDestroy,
  type SimpleChanges,
} from '@angular/core';
import type {
  IDescriptor,
  IDescriptorChild,
} from '@symbiote-native/components';
import { hostInstance, type IHostInstance } from '@symbiote-native/engine';

type IRenderedChild = IRenderedElement | IRenderedText;

type IRenderedElement = {
  kind: 'element';
  node: unknown;
  descriptor: IDescriptor;
  props: Record<string, unknown>;
  children: IRenderedChild[];
};

type IRenderedText = {
  kind: 'text';
  node: unknown;
  value: string;
};

function attachNativeRef(
  ref: unknown,
  node: IHostInstance,
): (() => void) | undefined {
  if (typeof ref === 'function') {
    const cleanup: unknown = ref(node);
    return typeof cleanup === 'function' ? () => cleanup() : () => ref(null);
  }
  if (typeof ref !== 'object' || ref === null || !('current' in ref))
    return undefined;
  ref.current = node;
  return () => {
    ref.current = null;
  };
}

class DescriptorRefs {
  private readonly attached = new Map<
    IHostInstance,
    { ref: unknown; clear: () => void }
  >();
  private readonly pending = new Map<IHostInstance, unknown>();

  record(node: unknown, ref: unknown): void {
    if (ref == null) return;
    const instance = hostInstance(node);
    if (instance !== undefined) this.pending.set(instance, ref);
  }

  commit(): void {
    const next = this.pending;
    for (const [node, { ref, clear }] of this.attached) {
      if (ref === next.get(node)) continue;
      this.attached.delete(node);
      clear();
    }
    for (const [node, ref] of next) {
      if (this.attached.has(node)) continue;
      const clear = attachNativeRef(ref, node);
      if (clear !== undefined) this.attached.set(node, { ref, clear });
    }
  }

  reset(): void {
    this.pending.clear();
  }
}

@Component({
  selector: 'symbiote-descriptor-outlet',
  standalone: true,
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DescriptorOutlet implements OnChanges, OnDestroy {
  @Input({ required: true }) node!: IDescriptor;

  private readonly renderer = inject(Renderer2);
  private readonly hostNode =
    inject<ElementRef<unknown>>(ElementRef).nativeElement;
  private rendered: IRenderedElement | undefined;
  private readonly refs = new DescriptorRefs();

  // The host node of the root element, for a component that calls a function of its native view
  get rootNode(): unknown {
    return this.rendered?.node ?? null;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!('node' in changes) || this.node === undefined) return;
    this.refs.reset();
    this.rendered = this.patchRoot(this.rendered, this.node);
    this.refs.commit();
  }

  ngOnDestroy(): void {
    if (this.rendered === undefined) return;
    this.refs.reset();
    this.refs.commit();
    this.renderer.removeChild(this.hostNode, this.rendered.node);
    this.rendered = undefined;
  }

  private patchRoot(
    rendered: IRenderedElement | undefined,
    next: IDescriptor,
  ): IRenderedElement {
    if (rendered === undefined) {
      const created = this.createElement(next);
      this.renderer.appendChild(this.hostNode, created.node);
      return created;
    }
    return this.patchElement(this.hostNode, rendered, next);
  }

  private createChild(child: IDescriptorChild): IRenderedChild {
    return typeof child === 'string'
      ? this.createText(child)
      : this.createElement(child);
  }

  private createText(value: string): IRenderedText {
    return { kind: 'text', node: this.renderer.createText(value), value };
  }

  private createElement(descriptor: IDescriptor): IRenderedElement {
    const node = this.renderer.createElement(descriptor.type);
    const { ref, ...props } = descriptor.props;
    this.refs.record(node, ref);
    // `Object.keys` avoids allocating a pair per prop for every rendered descriptor
    for (const key of Object.keys(props)) {
      this.renderer.setProperty(node, key, props[key]);
    }

    const children = descriptor.children.map(child => this.createChild(child));
    for (const child of children) {
      this.renderer.appendChild(node, child.node);
    }

    return { kind: 'element', node, descriptor, props, children };
  }

  private patchChild(
    parent: unknown,
    rendered: IRenderedChild,
    next: IDescriptorChild,
  ): IRenderedChild {
    if (typeof next === 'string') {
      if (rendered.kind === 'text') {
        if (rendered.value !== next) {
          this.renderer.setValue(rendered.node, next);
          rendered.value = next;
        }
        return rendered;
      }
      const replacement = this.createText(next);
      this.replaceChild(parent, rendered.node, replacement.node);
      return replacement;
    }

    if (rendered.kind === 'element') {
      return this.patchElement(parent, rendered, next);
    }
    const replacement = this.createElement(next);
    this.replaceChild(parent, rendered.node, replacement.node);
    return replacement;
  }

  private patchElement(
    parent: unknown,
    rendered: IRenderedElement,
    next: IDescriptor,
  ): IRenderedElement {
    if (!sameElement(rendered.descriptor, next)) {
      const replacement = this.createElement(next);
      this.replaceChild(parent, rendered.node, replacement.node);
      return replacement;
    }

    const { ref, ...props } = next.props;
    this.refs.record(rendered.node, ref);
    this.patchProps(rendered, props);
    rendered.children = this.patchChildren(
      rendered.node,
      rendered.children,
      next.children,
    );
    rendered.descriptor = next;
    return rendered;
  }

  private patchProps(
    rendered: IRenderedElement,
    nextProps: Record<string, unknown>,
  ): void {
    const prevProps = rendered.props;
    for (const key of Object.keys(prevProps)) {
      if (!(key in nextProps)) {
        this.renderer.setProperty(rendered.node, key, undefined);
      }
    }
    for (const key of Object.keys(nextProps)) {
      const value = nextProps[key];
      if (!Object.is(prevProps[key], value)) {
        this.renderer.setProperty(rendered.node, key, value);
      }
    }
    rendered.props = { ...nextProps };
  }

  private patchChildren(
    parent: unknown,
    renderedChildren: IRenderedChild[],
    nextChildren: IDescriptorChild[],
  ): IRenderedChild[] {
    const slots = new Map<
      string | number,
      { child: IRenderedChild; index: number }
    >();
    for (const [index, rendered] of renderedChildren.entries()) {
      const key =
        rendered.kind === 'element' ? rendered.descriptor.key : undefined;
      slots.set(key === undefined || slots.has(key) ? index : key, {
        child: rendered,
        index,
      });
    }

    const keys = new Set<string>();
    const placements = nextChildren.map((next, index) => {
      const key = typeof next === 'string' ? undefined : next.key;
      const slot = key === undefined || keys.has(key) ? index : key;
      if (key !== undefined) keys.add(key);
      const previous = slots.get(slot);
      if (previous === undefined)
        return { child: this.createChild(next), index: undefined };
      slots.delete(slot);
      const child = this.patchChild(parent, previous.child, next);
      return { child, index: previous.index };
    });

    for (const { child } of slots.values())
      this.renderer.removeChild(parent, child.node);
    let anchor: unknown = null;
    let leftmost = renderedChildren.length;
    for (let position = placements.length - 1; position >= 0; position--) {
      const placement = placements[position];
      if (placement === undefined) continue;
      const { child, index } = placement;
      if (index === undefined || index > leftmost)
        this.renderer.insertBefore(parent, child.node, anchor);
      else leftmost = index;
      anchor = child.node;
    }
    return placements.map(({ child }) => child);
  }

  private replaceChild(
    parent: unknown,
    oldChild: unknown,
    newChild: unknown,
  ): void {
    this.renderer.insertBefore(parent, newChild, oldChild);
    this.renderer.removeChild(parent, oldChild);
  }
}

function sameElement(prev: IDescriptor, next: IDescriptor): boolean {
  return prev.type === next.type && prev.key === next.key;
}
