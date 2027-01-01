import { PortedComponent } from '@symbiote-native/engine/port-runtime';
import { keptElement } from '@symbiote-native/vue/port-runtime';
import { runEffect } from '@symbiote-native/vue/port-runtime';
import { computed, defineComponent, h, shallowRef } from '@vue/runtime-core';
import type { VNode } from '@vue/runtime-core';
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
type IJsxChild = VNode | string;
export type IAST = IAstNode<ITag, IJsxChild>;
export type IXmlAST = IXmlAstNode<ITag>;
export type IJsxAST = IJsxAstNode<ITag, IJsxChild>;
export type IAdditionalProps = {
  onError?: (error: Error) => void;
  override?: object;
  onLoad?: () => void;
  fallback?: VNode;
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
export const SvgAst = defineComponent((props: AstProps) => {
  const innerProps = computed(() => {
    if (!props.ast) throw new Error("read behind its guard");
    return props.ast.props;
  });
  const children = computed(() => {
    if (!props.ast) throw new Error("read behind its guard");
    return props.ast.children;
  });
  const Svg = tags.svg;
  return () => props.ast ? h(Svg, { ...innerProps.value, ...props.override }, () => children.value) : null;
}, {
  name: "SvgAst",
  props: ["ast", "override"]
});
const err = console.error.bind(console);
export const SvgXml = defineComponent((props: XmlProps) => {
  const onError = computed(() => props.onError === undefined ? err : props.onError);
  const _useMemo = computed(() => {
    const [ast, failure] = (() => {
      try {
        return [props.xml === null ? null : parse(props.xml), null];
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
    const _failure = _useMemo.value.failure;
    if (_failure !== null) {
      const error = _failure.error;
      onError.value(error);
    }
  }, [() => _useMemo.value.failure]);
  return () => {
    const _failure2 = _useMemo.value.failure;
    return _failure2 === null ? h(SvgAst, {
      ast: _useMemo.value.ast,
      override: props.override || { ...props, onError: props.onError, xml: props.xml, override: props.override, fallback: props.fallback },
    }) : (props.fallback ?? null);
  };
}, {
  name: "SvgXml",
  props: ["onError", "xml", "override", "fallback"]
});
export const SvgUri = defineComponent((props: UriProps) => {
  const onError = computed(() => props.onError === undefined ? err : props.onError);
  const xml = shallowRef<string | null>(null);
  const isError = shallowRef(false);
  runEffect(() => {
    if (props.uri) {
      fetchText(props.uri).then(data => {
        xml.value = data;
        if (isError.value) isError.value = false;
        props.onLoad?.();
      }).catch(e => {
        onError.value(e);
        isError.value = true;
      });
    } else {
      xml.value = null;
    }
  }, [() => onError.value, () => props.uri, () => props.onLoad]);
  return () => isError.value ? props.fallback ?? null : h(SvgXml, {
    xml: xml.value,
    override: { ...props, onError: props.onError, uri: props.uri, onLoad: props.onLoad, fallback: props.fallback },
    fallback: props.fallback,
  });
}, {
  name: "SvgUri",
  props: ["onError", "uri", "onLoad", "fallback"]
});
export class SvgFromXmlElement extends PortedComponent<XmlProps, XmlState> {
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
export class SvgFromUriElement extends PortedComponent<UriProps, UriState> {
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
export function astToReact(value: IAST | string, index: number): IJsxChild {
  if (typeof value === 'object') {
    const { Tag, props, children } = value;
    normalizeXmlProps(props);
    return h(
      Tag,
      {
        key: index,
        ...props,
      },
      {
        default: () => [(children as (IAST | string)[]).map(astToReact)],
      },
    );
  }
  return value;
}
export type IMiddleware = (ast: IXmlAST) => IXmlAST;
export const parse = createXmlParser(tags, missingTag, astToReact);
export { tags };
