import { PortedComponent } from '@symbiote-native/engine/port-runtime';
import { keptElement } from '@symbiote-native/solid/port-runtime';
import { runEffect } from '@symbiote-native/solid/port-runtime';
import { createMemo, createSignal, splitProps } from 'solid-js';
import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import { fetchText } from '../core/utils/fetchData';
import {
  camelCase,
  createXmlParser,
  getStyle,
  normalizeXmlProps,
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
type ITag = (typeof tags)[keyof typeof tags] | typeof missingTag;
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
export const SvgAst = (props: IAstProps) => {
  const innerProps = () => {
    if (!props.ast) throw new Error("read behind its guard");
    return props.ast.props;
  };
  const children = () => {
    if (!props.ast) throw new Error("read behind its guard");
    return props.ast.children;
  };
  const Svg = tags.svg;
  return (
    <>
      {Boolean(props.ast) && (
        <Svg {...innerProps()} {...props.override}>
          {children()}
        </Svg>
      )}
    </>
  );
};
const err = console.error.bind(console);
export const SvgXml = (_props: IXmlProps) => {
  const [, props] = splitProps(_props, ["onError", "xml", "override", "fallback"]);
  const onError = createMemo(() => _props.onError === undefined ? err : _props.onError);
  const _useMemo = createMemo(() => {
    const [ast, failure] = (() => {
      try {
        return [_props.xml === null ? null : parse(_props.xml), null];
      } catch (error) {
        return [null, {
          error: error
        }];
      }
    })();
    return {
      ast: ast,
      failure: failure
    };
  });
  runEffect(() => {
    const _failure = _useMemo().failure;
    if (_failure !== null) {
      const error = _failure.error;
      onError()(error);
    }
  }, [() => _useMemo().failure]);
  return (
    <>
      {_useMemo().failure === null ? (
        <SvgAst
          ast={_useMemo().ast}
          override={
            _props.override || {
              ...props,
              onError: _props.onError,
              xml: _props.xml,
              override: _props.override,
              fallback: _props.fallback,
            }
          }
        />
      ) : (
        _props.fallback ?? null
      )}
    </>
  );
};
export const SvgUri = (_props2: IUriProps) => {
  const [, props] = splitProps(_props2, ["onError", "uri", "onLoad", "fallback"]);
  const onError = createMemo(() => _props2.onError === undefined ? err : _props2.onError);
  const [xml, setXml] = createSignal<string | null>(null);
  const [isError, setIsError] = createSignal(false);
  runEffect(() => {
    if (_props2.uri) {
      fetchText(_props2.uri).then(data => {
        setXml(data);
        if (isError()) setIsError(false);
        _props2.onLoad?.();
      }).catch(e => {
        onError()(e);
        setIsError(true);
      });
    } else {
      setXml(null);
    }
  }, [() => onError(), () => _props2.uri, () => _props2.onLoad]);
  return (
    <>
      {isError() ? (
        _props2.fallback ?? null
      ) : (
        <SvgXml
          xml={xml()}
          override={{
            ...props,
            onError: _props2.onError,
            uri: _props2.uri,
            onLoad: _props2.onLoad,
            fallback: _props2.fallback,
          }}
          fallback={_props2.fallback}
        />
      )}
    </>
  );
};
export class SvgFromXmlElement extends PortedComponent<IXmlProps, IXmlState> {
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
  render() {
    const {
      props,
      state: {
        ast
      }
    } = this;
    return this.drawn({
      type: SvgAst,
      props: {
        ast: ast,
        override: props.override || props
      }
    });
  }
}
export const SvgFromXml = keptElement(SvgFromXmlElement);
export class SvgFromUriElement extends PortedComponent<IUriProps, IUriState> {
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
  render() {
    const {
      props,
      state: {
        xml
      }
    } = this;
    return this.drawn({
      type: SvgFromXml,
      props: {
        xml: xml,
        override: props,
        onError: props.onError
      }
    });
  }
}
export const SvgFromUri = keptElement(SvgFromUriElement);
export { camelCase, getStyle };
export function astToReact(value: IAST | string, _index: number): IJsxChild {
  if (typeof value === 'object') {
    const { Tag, props, children } = value;
    normalizeXmlProps(props);
    return (
      <Tag {...props}>
        {(children as (IAST | string)[]).map(astToReact)}
      </Tag>
    );
  }
  return value;
}
export type IMiddleware = (ast: IXmlAST) => IXmlAST;
export const parse = createXmlParser(tags, missingTag, astToReact);
export { tags };
