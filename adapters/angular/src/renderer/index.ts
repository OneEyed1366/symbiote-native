import type { Renderer2, RendererFactory2, RendererType2 } from '@angular/core';
import {
  registerBeforeFlush,
  routeProp,
  type ISymbioteNode,
  type SymbioteSurface,
} from '@symbiote-native/engine';
import { countAngular, noteAngularWrite } from '../diagnostics';
import { RendererEvents } from './events';
import { isSurface, type IHostElement } from './tree';
import { VALUE_CHANGE_PROP } from './value-change';

const STYLE_PROP_BINDING = 'styleProp';

export class SymbioteRenderer extends RendererEvents implements Renderer2 {
  readonly data: Record<string, unknown> = {};
  destroyNode: ((node: ISymbioteNode) => void) | null = null;
  private readonly releaseBeforeFlush: () => void;

  constructor(surface: SymbioteSurface) {
    super(surface);
    this.releaseBeforeFlush = registerBeforeFlush(() => this.flushStyling());
  }

  // Angular calls this per component, but surviving views still share the renderer
  destroy(): void {
    this.flushStyling();
  }

  dispose(): void {
    this.flushStyling();
    this.releaseBeforeFlush();
  }

  setAttribute(el: IHostElement, name: string, value: string): void {
    if (isSurface(el)) return;
    this.flushStyling();
    countAngular('rendererWrites');
    noteAngularWrite(name);
    routeProp(el, name, value);
    this.surface.requestCommit();
  }

  removeAttribute(el: IHostElement, name: string): void {
    if (isSurface(el)) return;
    this.flushStyling();
    countAngular('rendererWrites');
    noteAngularWrite(name);
    routeProp(el, name, undefined);
    this.surface.requestCommit();
  }

  setProperty(el: IHostElement, name: string, value: unknown): void {
    if (isSurface(el)) return;
    countAngular('rendererWrites');
    noteAngularWrite(name);
    if (name === 'class') {
      this.setClassString(el, value);
      return;
    }
    if (name === VALUE_CHANGE_PROP && this.recordValueHandler(el, value)) {
      this.surface.requestCommit();
      return;
    }
    this.flushStyling();
    // `styleProp` hands the engine the whole RN style, including arrays and callbacks
    const propName = name === STYLE_PROP_BINDING ? 'style' : name;
    routeProp(el, propName, this.wrapCallback(el, propName, value));
    this.surface.requestCommit();
  }
}

export class SymbioteRendererFactory implements RendererFactory2 {
  private renderer: SymbioteRenderer | undefined;

  constructor(private readonly surface: SymbioteSurface) {}

  createRenderer(
    _hostElement: unknown,
    _type: RendererType2 | null,
  ): Renderer2 {
    return (this.renderer ??= new SymbioteRenderer(this.surface));
  }

  // The surface owns the `beforeFlush` registration, not any one Angular view
  dispose(): void {
    this.renderer?.dispose();
    this.renderer = undefined;
  }

  end(): void {
    countAngular('cdPasses');
  }
}
