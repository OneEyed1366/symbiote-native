import SvgAst from './SvgAst.svelte';
import { PortedComponent } from '@symbiote-native/engine/port-runtime';
import { drawData } from '@symbiote-native/engine/port-runtime';
import { keptElement } from '@symbiote-native/svelte/port-runtime';
import type { Snippet } from 'svelte';
import type { ComponentProps } from 'react';
import { fetchText } from '../core/utils/fetchData';
import {
  camelCase,
  getStyle,
  parseXml,
  type IAstNode,
  type IJsxAstNode,
  type IStyles,
  type IXmlAstNode,
} from '../core/xml';
import type { SvgProps } from './elements/Svg';
import { tags } from './xmlTags';

function missingTag() {
  return null;
}

type ITag = import('svelte').Component<
  ComponentProps<(typeof tags)[keyof typeof tags]>
>;

type IJsxChild =
  | Snippet
  | {
      type: string | object;
      props: object;
      children?: unknown;
    }
  | string;

export type IAST = IAstNode<ITag, IJsxChild>;
export type IXmlAST = IXmlAstNode<ITag>;
export type IJsxAST = IJsxAstNode<ITag, IJsxChild>;

export type IAdditionalProps = {
  onError?: (error: Error) => void;
  override?: object;
  onLoad?: () => void;
  fallback?:
    | Snippet
    | {
        type: string | object;
        props: object;
        children?: unknown;
      };
};

export type IUriProps = SvgProps & {
  uri: string | null;
} & IAdditionalProps;

export type IUriState = {
  xml: string | null;
};

export type IXmlProps = SvgProps & {
  xml: string | null;
} & IAdditionalProps;

export type IXmlState = {
  ast: IJsxAST | null;
};

export type IAstProps = SvgProps & {
  ast: IJsxAST | null;
} & IAdditionalProps;

export const err = console.error.bind(console);

export class SvgFromXmlElement extends PortedComponent<IXmlProps, IXmlState> {
  override state = {
    ast: null,
  };
  override componentDidMount() {
    this.parse(this.props.xml);
  }
  override componentDidUpdate(prevProps: { xml: string | null }) {
    const { xml } = this.props;
    if (xml !== prevProps.xml) {
      this.parse(xml);
    }
  }
  parse(xml: string | null) {
    const { onError = err } = this.props;
    try {
      this.setState({
        ast: xml ? parse(xml) : null,
      });
    } catch (e) {
      const error = e as Error;
      onError({
        ...error,
        message: `[RNSVG] Couldn't parse SVG, reason: ${error.message}`,
      });
    }
  }
  render() {
    const {
      props,
      state: { ast },
    } = this;
    return this.drawn({
      type: SvgAst,
      props: {
        ast: ast,
        override: props.override || props,
      },
    });
  }
}

export const SvgFromXml = keptElement(SvgFromXmlElement);

export class SvgFromUriElement extends PortedComponent<IUriProps, IUriState> {
  override state = {
    xml: null,
  };
  override componentDidMount() {
    this.fetch(this.props.uri);
  }
  override componentDidUpdate(prevProps: { uri: string | null }) {
    const { uri } = this.props;
    if (uri !== prevProps.uri) {
      this.fetch(uri);
    }
  }
  async fetch(uri: string | null) {
    try {
      this.setState({
        xml: uri ? await fetchText(uri) : null,
      });
    } catch (e) {
      console.error(e);
    }
  }
  render() {
    const {
      props,
      state: { xml },
    } = this;
    return this.drawn({
      type: SvgFromXml,
      props: {
        xml: xml,
        override: props,
        onError: props.onError,
      },
    });
  }
}

export const SvgFromUri = keptElement(SvgFromUriElement);

export { camelCase, getStyle };

export function astToReact(
  value: IAST | string,
  index: number,
): IJsxChild {
  if (typeof value === 'object') {
    const { Tag, props, children } = value;
    if (props?.class) {
      props.className = props.class;
      delete props.class;
    }
    return drawData({
      type: Tag,
      props: {
        key: index,
        ...props,
      },
      children: (children as (IAST | string)[]).map(astToReact),
    });
  }
  return value;
}

export type IMiddleware = (ast: IXmlAST) => IXmlAST;

function resolveSvelteTag(tag: string): ITag {
  return (tags[tag as keyof typeof tags] || missingTag) as ITag;
}

export function parse(source: string, middleware?: IMiddleware): IJsxAST | null {
  return parseXml(source, {
    resolveTag: resolveSvelteTag,
    toChild: astToReact,
    middleware,
  });
}

export { tags };
export { default as SvgAst } from './SvgAst.svelte';
export { default as SvgXml } from './SvgXml.svelte';
export { default as SvgUri } from './SvgUri.svelte';
export type {
  IAST as AST,
  IXmlAST as XmlAST,
  IJsxAST as JsxAST,
  IAdditionalProps as AdditionalProps,
  IUriProps as UriProps,
  IUriState as UriState,
  IXmlProps as XmlProps,
  IXmlState as XmlState,
  IAstProps as AstProps,
  IStyles as Styles,
  IMiddleware as Middleware,
};
