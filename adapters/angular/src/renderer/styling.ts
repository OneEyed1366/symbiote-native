import {
  getExplicitStyle,
  isSameShallowStyle,
  routeProp,
  type ISymbioteNode,
} from '@symbiote-native/engine';
import {
  countAngular,
  noteAngularStyleWrite,
  noteAngularWrite,
} from '../diagnostics';
import { isSurface, RendererTree, type IHostElement } from './tree';

const STYLE_CACHE = 16;
type IStyle = Record<string, unknown>;
type IStyleEntry = { style: IStyle; size: number };

function isStyleObject(value: unknown): value is IStyle {
  return typeof value === 'object' && value !== null;
}

// Angular hands over individual keys. Reuse whole objects so JSI converts each distinct style once
class PublishedStyles {
  private readonly entries: IStyleEntry[] = [];

  matchFirstKey(key: string, value: unknown): IStyleEntry | undefined {
    if (value === undefined) return undefined;
    for (const entry of this.entries) {
      if (Object.is(entry.style[key], value)) return entry;
    }
    return undefined;
  }

  intern(style: IStyle): IStyle {
    for (const [index, entry] of this.entries.entries()) {
      if (!isSameShallowStyle(style, entry.style)) continue;
      if (index > 0) {
        this.entries.splice(index, 1);
        this.entries.unshift(entry);
      }
      return entry.style;
    }
    this.entries.unshift({ style, size: Object.keys(style).length });
    if (this.entries.length > STYLE_CACHE) this.entries.pop();
    return style;
  }
}

export class RendererStyling extends RendererTree {
  private pendingStyleNode: ISymbioteNode | undefined;
  private pendingStyle: IStyle = {};
  private matchCandidate: IStyleEntry | undefined;
  private isChoosingCandidate = false;
  private readonly matchedKeys: string[] = [];
  private readonly published = new PublishedStyles();
  private pendingClassNode: ISymbioteNode | undefined;
  // Rebinding the full class string must not erase independently bound tokens
  private readonly classTokens = new WeakMap<ISymbioteNode, Set<string>>();
  private readonly classStrings = new WeakMap<ISymbioteNode, string>();

  // `flushOps` calls this before every drain. Requesting a commit here would enqueue a second one
  protected flushStyling(): void {
    const styled = this.pendingStyleNode;
    if (styled !== undefined) {
      this.pendingStyleNode = undefined;
      const candidate = this.matchCandidate;
      if (
        candidate !== undefined &&
        this.matchedKeys.length === candidate.size
      ) {
        this.matchCandidate = undefined;
        routeProp(styled, 'style', candidate.style);
      } else {
        this.materializeMatch();
        const style = this.pendingStyle;
        this.pendingStyle = {};
        routeProp(styled, 'style', this.published.intern(style));
      }
    }
    const classed = this.pendingClassNode;
    if (classed !== undefined) {
      this.pendingClassNode = undefined;
      routeProp(classed, 'class', this.classStringFor(classed));
    }
  }

  private classStringFor(el: ISymbioteNode): string | undefined {
    const tokens = this.classTokens.get(el);
    const whole = this.classStrings.get(el);
    if (whole === undefined) {
      return tokens !== undefined && tokens.size > 0
        ? [...tokens].join(' ')
        : undefined;
    }
    if (tokens === undefined || tokens.size === 0)
      return whole.length > 0 ? whole : undefined;
    const union = new Set(
      whole.split(/\s+/u).filter(token => token.length > 0),
    );
    for (const token of tokens) union.add(token);
    return union.size > 0 ? [...union].join(' ') : undefined;
  }

  private openRun(el: ISymbioteNode): void {
    if (this.pendingStyleNode === el) return;
    this.flushStyling();
    this.pendingStyleNode = el;
    // Angular sends only changed keys. Read the explicit style, not its merge with classes
    const current = getExplicitStyle(el);
    if (isStyleObject(current)) {
      this.pendingStyle = { ...current };
      return;
    }
    this.isChoosingCandidate = true;
    this.matchedKeys.length = 0;
  }

  private materializeMatch(): void {
    this.isChoosingCandidate = false;
    const candidate = this.matchCandidate;
    if (candidate === undefined) return;
    this.matchCandidate = undefined;
    for (const key of this.matchedKeys)
      this.pendingStyle[key] = candidate.style[key];
  }

  private writeStyle(el: ISymbioteNode, key: string, value: unknown): void {
    this.openRun(el);
    if (this.isChoosingCandidate) {
      this.isChoosingCandidate = false;
      this.matchCandidate = this.published.matchFirstKey(key, value);
    }
    const candidate = this.matchCandidate;
    const matchesCandidate =
      candidate !== undefined &&
      value !== undefined &&
      Object.is(candidate.style[key], value);
    if (matchesCandidate && !this.matchedKeys.includes(key)) {
      this.matchedKeys.push(key);
      return;
    }
    this.materializeMatch();
    this.pendingStyle[key] = value;
  }

  addClass(el: IHostElement, name: string): void {
    if (isSurface(el)) return;
    countAngular('rendererWrites');
    noteAngularWrite('class');
    const tokens = this.classTokens.get(el) ?? new Set<string>();
    tokens.add(name);
    this.classTokens.set(el, tokens);
    this.openClassRun(el);
    this.surface.requestCommit();
  }

  removeClass(el: IHostElement, name: string): void {
    if (isSurface(el)) return;
    const tokens = this.classTokens.get(el);
    if (tokens === undefined) return;
    countAngular('rendererWrites');
    noteAngularWrite('class');
    tokens.delete(name);
    this.openClassRun(el);
    this.surface.requestCommit();
  }

  protected setClassString(el: ISymbioteNode, value: unknown): void {
    this.openClassRun(el);
    this.classStrings.set(el, typeof value === 'string' ? value : '');
    this.surface.requestCommit();
  }

  private openClassRun(el: ISymbioteNode): void {
    if (this.pendingClassNode === el) return;
    this.flushStyling();
    this.pendingClassNode = el;
  }

  setStyle(el: IHostElement, style: string, value: unknown): void {
    if (isSurface(el)) return;
    countAngular('rendererWrites');
    noteAngularStyleWrite(style);
    this.writeStyle(el, style, value);
    this.surface.requestCommit();
  }

  removeStyle(el: IHostElement, style: string): void {
    if (isSurface(el)) return;
    // A clear from a binding that never set a value must not publish an empty style
    if (this.pendingStyleNode !== el && !isStyleObject(getExplicitStyle(el)))
      return;
    countAngular('rendererWrites');
    noteAngularStyleWrite(style);
    this.openRun(el);
    this.materializeMatch();
    delete this.pendingStyle[style];
    this.surface.requestCommit();
  }
}
