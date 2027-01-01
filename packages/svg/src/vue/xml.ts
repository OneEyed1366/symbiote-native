import { PortedComponent } from '@symbiote-native/engine/port-runtime';
import { keptElement } from '@symbiote-native/vue/port-runtime';
import { runEffect } from '@symbiote-native/vue/port-runtime';
import { computed, defineComponent, h, shallowRef } from '@vue/runtime-core';
import type { VNode } from '@vue/runtime-core';
import type { ComponentProps } from 'react';
import { fetchText } from '../core/utils/fetchData';
import type { SvgProps } from './elements/Svg';
import { tags } from './xmlTags';
function missingTag() {
  return null;
}
type Tag = import("@vue/runtime-core").Component<ComponentProps<(typeof tags)[keyof typeof tags]>>;
export interface AST {
  tag: string;
  style?: Styles;
  styles?: string;
  priority?: Map<string, boolean | undefined>;
  parent: AST | null;
  children: (AST | string)[] | (VNode | string)[];
  props: {
    [prop: string]: Styles | string | undefined;
  };
  Tag: Tag;
}
export interface XmlAST extends AST {
  children: (XmlAST | string)[];
  parent: XmlAST | null;
}
export interface JsxAST extends AST {
  children: (VNode | string)[];
}
export type AdditionalProps = {
  onError?: (error: Error) => void;
  override?: object;
  onLoad?: () => void;
  fallback?: VNode;
};
export type UriProps = SvgProps & {
  uri: string | null;
} & AdditionalProps;
export type UriState = {
  xml: string | null;
};
export type XmlProps = SvgProps & {
  xml: string | null;
} & AdditionalProps;
export type XmlState = {
  ast: JsxAST | null;
};
export type AstProps = SvgProps & {
  ast: JsxAST | null;
} & AdditionalProps;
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
const upperCase = (_match: string, letter: string) => letter.toUpperCase();
export const camelCase = (phrase: string) => phrase.replace(/[:-]([a-z])/g, upperCase);
export type Styles = {
  [property: string]: string;
};
export function getStyle(string: string): Styles {
  const style: Styles = {};
  const declarations = string.split(';').filter(v => v.trim());
  const {
    length
  } = declarations;
  for (let i = 0; i < length; i++) {
    const declaration = declarations[i];
    if (declaration.length !== 0) {
      const split = declaration.split(':');
      const property = split[0];
      const value = split[1];
      style[camelCase(property.trim())] = value.trim();
    }
  }
  return style;
}
export function astToReact(value: AST | string, index: number): VNode | string {
  if (typeof value === 'object') {
    const {
      Tag,
      props,
      children
    } = value;
    if (props?.class) {
      props.className = props.class;
      delete props.class;
    }
    return h(Tag, {
      key: index,
      ...props
    }, {
      default: () => [(children as (AST | string)[]).map(astToReact)]
    });
  }
  return value;
}
function repeat(str: string, i: number) {
  let result = '';
  while (i--) {
    result += str;
  }
  return result;
}
const toSpaces = (tabs: string) => repeat('  ', tabs.length);
function locate(source: string, i: number) {
  const lines = source.split('\n');
  const nLines = lines.length;
  let column = i;
  let line = 0;
  for (; line < nLines; line++) {
    const {
      length
    } = lines[line];
    if (column >= length) {
      column -= length;
    } else {
      break;
    }
  }
  const before = source.slice(0, i).replace(/^\t+/, toSpaces);
  const beforeExec = /(^|\n).*$/.exec(before);
  const beforeLine = (beforeExec && beforeExec[0]) || '';
  const after = source.slice(i);
  const afterExec = /.*(\n|$)/.exec(after);
  const afterLine = afterExec && afterExec[0];
  const pad = repeat(' ', beforeLine.length);
  const snippet = `${beforeLine}${afterLine}\n${pad}^`;
  return {
    line,
    column,
    snippet
  };
}
const validNameCharacters = /[a-zA-Z0-9:_-]/;
const commentStart = /<!--/;
const whitespace = /[\s\t\r\n]/;
const quotemarks = /['"]/;
export type Middleware = (ast: XmlAST) => XmlAST;
type IParseContext = {
  root: XmlAST | undefined;
  stack: XmlAST[];
};
export function parse(source: string, middleware?: Middleware): JsxAST | null {
  const length = source.length;
  const ctx: IParseContext = {
    root: undefined,
    stack: [],
  };
  const current = () => ctx.stack.at(-1) ?? null;
  function error(message: string): never {
    const {
      line,
      column,
      snippet
    } = locate(source, i);
    throw new Error(`${message} (${line}:${column}). If this is valid SVG, it's probably a bug. Please raise an issue\n\n${snippet}`);
  }
  function metadata() {
    while (i + 1 < length && (source[i] !== '<' || !(validNameCharacters.test(source[i + 1]) || commentStart.test(source.slice(i, i + 4))))) {
      i++;
    }
    return neutral();
  }
  function neutral() {
    let text = '';
    while (i < length && source[i] !== '<') {
      text += source[i];
      i += 1;
    }
    if (/\S/.test(text)) {
      const parent = current();
      if (!parent) {
        error('Unexpected text outside root element');
      }
      parent.children.push(text);
    }
    if (source[i] === '<') {
      return openingTag;
    }
    return neutral;
  }
  function openingTag() {
    const char = source[i];
    switch (char) {
      case '?':
        return neutral;
      case '!': {
        const start = i + 1;
        if (source.slice(start, i + 3) === '--') {
          return comment;
        }
        const end = i + 8;
        if (source.slice(start, end) === '[CDATA[') {
          return cdata;
        }
        if (/doctype/i.test(source.slice(start, end))) {
          return doctype;
        }
        break;
      }
      case '/':
        return closingTag;
      default:
        break;
    }
    const tag = getName() as keyof typeof tags;
    const props: {
      [prop: string]: Styles | string | undefined;
    } = {};
    const parent = current();
    const element: XmlAST = {
      tag,
      props,
      children: [],
      parent,
      Tag: (tags[tag] || missingTag) as Tag
    };
    if (parent) {
      parent.children.push(element);
    } else {
      ctx.root = element;
    }
    applyAttributes(props);
    const {
      style
    } = props;
    if (typeof style === 'string') {
      element.styles = style;
      props.style = getStyle(style);
    }
    let selfClosing = false;
    if (source[i] === '/') {
      i += 1;
      selfClosing = true;
    }
    if (source[i] !== '>') {
      error('Expected >');
    }
    if (!selfClosing) {
      ctx.stack.push(element);
    }
    return neutral;
  }
  function comment() {
    const index = source.indexOf('-->', i);
    if (!~index) {
      error('expected -->');
    }
    i = index + 2;
    return neutral;
  }
  function cdata() {
    const index = source.indexOf(']]>', i);
    if (!~index) {
      error('expected ]]>');
    }
    const parent = current();
    if (!parent) {
      error('Unexpected CDATA outside root element');
    }
    parent.children.push(source.slice(i + 7, index));
    i = index + 2;
    return neutral;
  }
  function doctype() {
    const index = source.indexOf('>', i);
    if (index === -1) {
      error('expected >');
    }
    i = index;
    return neutral;
  }
  function closingTag() {
    const tag = getName();
    if (!tag) {
      error('Expected tag name');
    }
    const active = current();
    if (active && tag !== active.tag) {
      error(`Expected closing tag </${tag}> to match opening tag <${active.tag}>`);
    }
    allowSpaces();
    if (source[i] !== '>') {
      error('Expected >');
    }
    ctx.stack.pop();
    return neutral;
  }
  function getName() {
    let name = '';
    while (i < length && validNameCharacters.test(source[i])) {
      name += source[i];
      i += 1;
    }
    return name;
  }
  function applyAttributes(props: {
    [x: string]: Styles | string | number | boolean | undefined;
    style?: string | Styles | undefined;
  }) {
    while (i < length) {
      if (!whitespace.test(source[i])) {
        return;
      }
      allowSpaces();
      const name = getName();
      if (!name) {
        return;
      }
      let value: boolean | number | string = true;
      allowSpaces();
      if (source[i] === '=') {
        i += 1;
        allowSpaces();
        value = getAttributeValue();
        if (name !== 'id' && !Number.isNaN(+value) && value.trim() !== '') {
          value = +value;
        }
      }
      props[camelCase(name)] = value;
    }
  }
  function getAttributeValue(): string {
    return quotemarks.test(source[i]) ? getQuotedAttributeValue() : getUnquotedAttributeValue();
  }
  function getUnquotedAttributeValue() {
    let value = '';
    do {
      const char = source[i];
      if (char === ' ' || char === '>' || char === '/') {
        return value;
      }
      value += char;
      i += 1;
    } while (i < length);
    return value;
  }
  function getQuotedAttributeValue() {
    const quotemark = source[i++];
    let value = '';
    let escaped = false;
    while (i < length) {
      const char = source[i++];
      if (char === quotemark && !escaped) {
        return value;
      }
      if (char === '\\' && !escaped) {
        escaped = true;
      }
      value += escaped ? `\\${char}` : char;
      escaped = false;
    }
    return value;
  }
  function allowSpaces() {
    while (i < length && whitespace.test(source[i])) {
      i += 1;
    }
  }
  let i = 0;
  let state = metadata;
  while (i < length) {
    if (!state) {
      error('Unexpected character');
    }
    state = state();
    i += 1;
  }
  if (state !== neutral) {
    error('Unexpected end of input');
  }
  if (ctx.root) {
    const xml: XmlAST = (middleware ? middleware(ctx.root) : ctx.root) || ctx.root;
    const ast: (VNode | string)[] = xml.children.map(astToReact);
    const jsx: JsxAST = xml as JsxAST;
    jsx.children = ast;
    return jsx;
  }
  return null;
}
export { tags };
