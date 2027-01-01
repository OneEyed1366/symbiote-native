import type { ComponentType, ComponentProps, JSX } from 'react';
import { Component, useEffect, useMemo, useState } from 'react';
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
type ITag = ComponentType<ComponentProps<(typeof tags)[keyof typeof tags]>>;
type IJsxChild = JSX.Element | string;
export type IAST = IAstNode<ITag, IJsxChild>;
export type IXmlAST = IXmlAstNode<ITag>;
export type IJsxAST = IJsxAstNode<ITag, IJsxChild>;
export type IAdditionalProps = {
  onError?: (error: Error) => void;
  override?: object;
  onLoad?: () => void;
  fallback?: JSX.Element;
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
export function SvgAst({
  ast,
  override
}: AstProps) {
  if (!ast) {
    return null;
  }
  const {
    props,
    children
  } = ast;
  const Svg = tags.svg;
  return <Svg {...props} {...override}>
      {children}
    </Svg>;
}
const err = console.error.bind(console);
export function SvgXml(props: XmlProps) {
  const {
    onError = err,
    xml,
    override,
    fallback
  } = props;
  try {
    const ast = useMemo<JsxAST | null>(
      () => (xml === null ? null : parse(xml)),
      [xml],
    );
    return <SvgAst ast={ast} override={override || props} />;
  } catch (error) {
    onError(error);
    return fallback ?? null;
  }
}
export function SvgUri(props: UriProps) {
  const {
    onError = err,
    uri,
    onLoad,
    fallback
  } = props;
  const [xml, setXml] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  useEffect(() => {
    if (uri) {
      fetchText(uri).then(data => {
        setXml(data);
        setIsError(prev => (prev ? false : prev));
        onLoad?.();
      }).catch(e => {
        onError(e);
        setIsError(true);
      });
    } else {
      setXml(null);
    }
  }, [onError, uri, onLoad]);
  if (isError) {
    return fallback ?? null;
  }
  return <SvgXml xml={xml} override={props} fallback={fallback} />;
}
export class SvgFromXml extends Component<XmlProps, XmlState> {
  override state = {
    ast: null
  };
  override componentDidMount() {
    this.parse(this.props.xml);
  }
  override componentDidUpdate(prevProps: {
    xml: string | null;
  }) {
    const {
      xml
    } = this.props;
    if (xml !== prevProps.xml) {
      this.parse(xml);
    }
  }
  parse(xml: string | null) {
    const {
      onError = err
    } = this.props;
    try {
      this.setState({
        ast: xml ? parse(xml) : null
      });
    } catch (e) {
      const error = e as Error;
      onError({
        ...error,
        message: `[RNSVG] Couldn't parse SVG, reason: ${error.message}`
      });
    }
  }
  override render() {
    const {
      props,
      state: {
        ast
      }
    } = this;
    return <SvgAst ast={ast} override={props.override || props} />;
  }
}
export class SvgFromUri extends Component<UriProps, UriState> {
  override state = {
    xml: null
  };
  override componentDidMount() {
    this.fetch(this.props.uri);
  }
  override componentDidUpdate(prevProps: {
    uri: string | null;
  }) {
    const {
      uri
    } = this.props;
    if (uri !== prevProps.uri) {
      this.fetch(uri);
    }
  }
  async fetch(uri: string | null) {
    try {
      this.setState({
        xml: uri ? await fetchText(uri) : null
      });
    } catch (e) {
      console.error(e);
    }
  }
  override render() {
    const {
      props,
      state: {
        xml
      }
    } = this;
    return <SvgFromXml xml={xml} override={props} onError={props.onError} />;
  }
}
export { camelCase, getStyle };
export function astToReact(value: IAST | string, index: number): IJsxChild {
  if (typeof value === 'object') {
    const { Tag, props, children } = value;
    if (props?.class) {
      props.className = props.class;
      delete props.class;
    }
    return (
      <Tag key={index} {...props}>
        {(children as (IAST | string)[]).map(astToReact)}
      </Tag>
    );
  }
  return value;
}
export type IMiddleware = (ast: IXmlAST) => IXmlAST;
function resolveReactTag(tag: string): ITag {
  return (tags[tag as keyof typeof tags] || missingTag) as ITag;
}
export function parse(source: string, middleware?: IMiddleware): IJsxAST | null {
  return parseXml(source, {
    resolveTag: resolveReactTag,
    toChild: astToReact,
    middleware,
  });
}
export { tags };
