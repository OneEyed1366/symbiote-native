// Mounts and updates a custom scroll component returned by `renderScrollComponent`
import {
  reflectComponentType,
  type ComponentRef,
  type EmbeddedViewRef,
  type TemplateRef,
  type Type,
  type ViewContainerRef,
} from '@angular/core';
import {
  isRecord,
  isSymbioteNode,
  type ISymbioteNode,
} from '@symbiote-native/engine';
import type { IScrollComponentDescriptor } from './list-props';

type IResolvedScrollComponent = {
  component: Type<unknown>;
  props: Record<string, unknown>;
};

export function resolveScrollComponentDescriptor(
  result: IScrollComponentDescriptor | Type<unknown> | undefined,
): IResolvedScrollComponent | undefined {
  if (typeof result === 'function') {
    return { component: result, props: {} };
  }
  if (result !== undefined && typeof result.component === 'function') {
    return {
      component: result.component,
      props: isRecord(result.props) ? result.props : {},
    };
  }
  return undefined;
}

export class CustomScrollController {
  private componentRef: ComponentRef<unknown> | undefined = undefined;
  private componentType: Type<unknown> | undefined = undefined;
  private bodyView: EmbeddedViewRef<unknown> | undefined = undefined;
  private declaredInputs = new Set<string>();
  private readonly lastProps = new Map<string, unknown>();

  get active(): boolean {
    return this.componentRef !== undefined;
  }

  get node(): ISymbioteNode | null {
    const ref = this.componentRef;
    if (ref === undefined) return null;
    const instance = ref.instance;
    if (isRecord(instance) && 'nativeElement' in instance) {
      const candidate = instance['nativeElement'];
      if (isSymbioteNode(candidate)) return candidate;
    }
    const host = ref.location.nativeElement;
    return isSymbioteNode(host) ? host : null;
  }

  sync(
    anchor: ViewContainerRef | undefined,
    bodyTemplate: TemplateRef<unknown> | undefined,
    result: IScrollComponentDescriptor | Type<unknown> | undefined,
    baseProps: Record<string, unknown>,
  ): void {
    const resolved = resolveScrollComponentDescriptor(result);
    if (
      anchor === undefined ||
      bodyTemplate === undefined ||
      resolved === undefined
    ) {
      this.dispose();
      return;
    }
    if (this.componentType !== resolved.component) {
      this.dispose();
      const bodyView = bodyTemplate.createEmbeddedView({});
      bodyView.detectChanges();
      const componentRef = anchor.createComponent(resolved.component, {
        projectableNodes: [bodyView.rootNodes],
      });
      this.bodyView = bodyView;
      this.componentRef = componentRef;
      this.componentType = resolved.component;
      const mirror = reflectComponentType(resolved.component);
      this.declaredInputs = new Set(
        mirror?.inputs.map(input => input.propName),
      );
    }
    this.applyProps({ ...baseProps, ...resolved.props });
    this.bodyView?.detectChanges();
    this.componentRef?.changeDetectorRef.detectChanges();
  }

  private applyProps(props: Record<string, unknown>): void {
    const ref = this.componentRef;
    if (ref === undefined) return;
    if (this.declaredInputs.has('forwardedProps')) {
      ref.setInput('forwardedProps', props);
      return;
    }
    for (const [key, value] of Object.entries(props)) {
      if (!this.declaredInputs.has(key)) continue;
      if (Object.is(this.lastProps.get(key), value)) continue;
      ref.setInput(key, value);
      this.lastProps.set(key, value);
    }
  }

  dispose(): void {
    this.componentRef?.destroy();
    this.bodyView?.destroy();
    this.componentRef = undefined;
    this.bodyView = undefined;
    this.componentType = undefined;
    this.declaredInputs.clear();
    this.lastProps.clear();
  }
}
