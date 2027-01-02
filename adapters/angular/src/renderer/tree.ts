import {
  COMPONENT_DESCRIPTORS,
  descriptorFor,
} from '@symbiote-native/components';
import {
  appendChild,
  componentOf,
  createAnchor,
  createElement,
  createRawText,
  dlog,
  insertBefore,
  isDebug,
  isInSurface,
  isRawTextNode,
  isTextContainer,
  nextSiblingOf,
  parentOf,
  removeChild,
  setText,
  SymbioteSurface,
  textOf,
  toPublicInstance,
  type ISymbioteNode,
} from '@symbiote-native/engine';
import { isAnchorHostComponent } from '../anchor-host-registry';
import { markReadBackNode } from '../change-detection-flush';
import {
  countAngular,
  noteAngularCreate,
  noteAngularWrite,
} from '../diagnostics';

export type IHostElement = ISymbioteNode | SymbioteSurface;

export function isSurface(parent: IHostElement): parent is SymbioteSurface {
  return parent instanceof SymbioteSurface;
}

const READ_BACK_NODES = [
  'text-input',
  'text-input-multiline',
  'switch',
  'refresh-control',
] as const satisfies readonly (keyof typeof COMPONENT_DESCRIPTORS)[];
const readBackTags = new Set<string>(READ_BACK_NODES);

// Dashed aliases let `CUSTOM_ELEMENTS_SCHEMA` accept otherwise unknown host tags
const HYPHEN_PREFIX = 'symbiote-';

function hyphenatedIntrinsicAliases(): Record<string, string> {
  const aliases: Record<string, string> = {};
  for (const tag of Object.keys(COMPONENT_DESCRIPTORS)) {
    if (tag.includes('-')) continue;
    aliases[`${HYPHEN_PREFIX}${tag}`] = tag;
  }
  return aliases;
}

const PRIMITIVE_SELECTOR_ALIAS: Record<string, string> = {
  View: 'view',
  Text: 'text',
  ...hyphenatedIntrinsicAliases(),
};

let anchorDebugCounter = 0;
const anchorDebugIds = new WeakMap<ISymbioteNode, number>();

function tagAnchorForDebug(node: ISymbioteNode): ISymbioteNode {
  if (isDebug()) {
    anchorDebugCounter += 1;
    anchorDebugIds.set(node, anchorDebugCounter);
  }
  return node;
}

function describeHost(node: IHostElement | null): string {
  if (node === null) return 'null';
  if (isSurface(node)) return 'surface';
  const name = componentOf(node);
  const anchorId = anchorDebugIds.get(node);
  return anchorId === undefined ? name : `${name}#${anchorId}`;
}

function assertTextPlacement(child: ISymbioteNode, parent: IHostElement): void {
  if (isRawTextNode(child) && (isSurface(parent) || !isTextContainer(parent))) {
    throw new Error(
      `Text string "${textOf(child) ?? ''}" must be rendered inside a <text>`,
    );
  }
}

export class RendererTree {
  constructor(protected readonly surface: SymbioteSurface) {}

  createElement(name: string): ISymbioteNode {
    countAngular('nodesCreated');
    noteAngularCreate(name);
    const engineName = PRIMITIVE_SELECTOR_ALIAS[name] ?? name;
    // A registered wrapper can share its lowercased selector with an intrinsic
    if (
      COMPONENT_DESCRIPTORS[engineName] === undefined &&
      isAnchorHostComponent(engineName)
    ) {
      const anchor = tagAnchorForDebug(createAnchor());
      if (isDebug()) {
        dlog(
          `angular createElement ${name} -> anchor host ${describeHost(anchor)}`,
        );
      }
      return anchor;
    }
    const descriptor = descriptorFor(engineName);
    // Host behavior is keyed by intrinsic tag, not by its Fabric view name
    const node = createElement(
      descriptor.component,
      descriptor.isText,
      engineName,
    );
    if (isDebug()) {
      dlog(`angular createElement ${name} -> ${descriptor.component}`);
    }
    if (readBackTags.has(engineName)) markReadBackNode(node);
    return toPublicInstance(node);
  }

  createComment(): ISymbioteNode {
    countAngular('nodesCreated');
    const anchor = tagAnchorForDebug(createAnchor());
    if (isDebug()) {
      dlog(`Angular renderer createComment -> ${describeHost(anchor)}`);
    }
    return anchor;
  }

  createText(value: string): ISymbioteNode {
    countAngular('nodesCreated');
    return createRawText(value);
  }

  appendChild(parent: IHostElement | null, newChild: ISymbioteNode): void {
    // Angular defers insertion when content is still waiting for projection
    if (parent === null) return;
    countAngular('nodesInserted');
    assertTextPlacement(newChild, parent);
    if (isDebug()) {
      dlog(
        `Angular renderer appendChild parent=${describeHost(parent)} child=${describeHost(newChild)}`,
      );
    }
    if (isSurface(parent)) parent.appendChild(newChild);
    else appendChild(parent, newChild);
    this.surface.requestCommit();
  }

  insertBefore(
    parent: IHostElement | null,
    newChild: ISymbioteNode,
    refChild: ISymbioteNode | null,
  ): void {
    if (parent === null) return;
    countAngular('nodesInserted');
    assertTextPlacement(newChild, parent);
    if (isDebug()) {
      dlog(
        `Angular renderer insertBefore parent=${describeHost(parent)} child=${describeHost(newChild)} ref=${describeHost(refChild)}`,
      );
    }
    if (isSurface(parent)) {
      if (refChild) parent.insertBefore(newChild, refChild);
      else parent.appendChild(newChild);
    } else if (refChild) insertBefore(parent, newChild, refChild);
    else appendChild(parent, newChild);
    this.surface.requestCommit();
  }

  removeChild(
    angularParent: IHostElement | null,
    oldChild: ISymbioteNode,
  ): void {
    // Angular also removes the mount host at teardown; the surface has no parent
    if (isSurface(oldChild)) return;
    countAngular('nodesRemoved');
    const parent = parentOf(oldChild);
    if (isDebug()) {
      dlog(
        `Angular renderer removeChild angularParent=${describeHost(angularParent)} retainedParent=${describeHost(parent ?? null)} child=${describeHost(oldChild)}`,
      );
    }
    if (parent === undefined) this.surface.removeChild(oldChild);
    else removeChild(parent, oldChild);
    this.surface.requestCommit();
  }

  parentNode(node: ISymbioteNode): IHostElement | null {
    const parent = parentOf(node);
    if (parent !== undefined) return parent;
    // The engine hides the surface parent; Angular needs it for top-level embedded views
    return isInSurface(node) ? this.surface : null;
  }

  nextSibling(node: ISymbioteNode): ISymbioteNode | null {
    return nextSiblingOf(node, this.surface) ?? null;
  }

  selectRootElement(selectorOrNode: string | IHostElement): IHostElement {
    return typeof selectorOrNode === 'string' ? this.surface : selectorOrNode;
  }

  setValue(node: ISymbioteNode, value: string): void {
    countAngular('rendererWrites');
    noteAngularWrite('#text');
    if (isDebug()) {
      dlog(`Angular renderer setValue "${value}" on ${describeHost(node)}`);
    }
    setText(node, value);
    this.surface.requestCommit();
  }
}
