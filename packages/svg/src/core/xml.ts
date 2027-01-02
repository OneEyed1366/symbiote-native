export type IStyles = {
  [property: string]: string;
};

export type IXmlProps = {
  [prop: string]: IStyles | string | undefined;
};

type IAttributeBag = {
  [prop: string]: IStyles | string | number | boolean | undefined;
  style?: string | IStyles | undefined;
};

export type IAstNode<TTag, TChild> = {
  tag: string;
  style?: IStyles;
  styles?: string;
  priority?: Map<string, boolean | undefined>;
  parent: IAstNode<TTag, TChild> | null;
  children: (IAstNode<TTag, TChild> | string)[] | TChild[];
  props: IXmlProps;
  Tag: TTag;
};

export type IXmlAstNode<TTag> = {
  tag: string;
  style?: IStyles;
  styles?: string;
  priority?: Map<string, boolean | undefined>;
  parent: IXmlAstNode<TTag> | null;
  children: (IXmlAstNode<TTag> | string)[];
  props: IXmlProps;
  Tag: TTag;
};

export type IJsxAstNode<TTag, TChild> = {
  tag: string;
  style?: IStyles;
  styles?: string;
  priority?: Map<string, boolean | undefined>;
  parent: IAstNode<TTag, TChild> | null;
  children: TChild[];
  props: IXmlProps;
  Tag: TTag;
};

export type IParseXmlOptions<TTag, TChild> = {
  resolveTag: (tag: string) => TTag;
  toChild: (value: IXmlAstNode<TTag> | string, index: number) => TChild;
  middleware?: (ast: IXmlAstNode<TTag>) => IXmlAstNode<TTag>;
};

const upperCase = (_match: string, letter: string) => letter.toUpperCase();
const validNameCharacters = /[a-zA-Z0-9:_-]/;
const commentStart = /<!--/;
const whitespace = /[\s\t\r\n]/;
const quotemarks = /['"]/;
const COMMENT_PREFIX = '--';
const COMMENT_END = '-->';
const CDATA_PREFIX = '[CDATA[';
const CDATA_END = ']]>';

export const camelCase = (phrase: string) =>
  phrase.replace(/[:-]([a-z])/g, upperCase);

export function getStyle(styleText: string): IStyles {
  const style: IStyles = {};
  const declarations = styleText.split(';').filter(v => v.trim());
  for (let i = 0; i < declarations.length; i++) {
    const declaration = declarations[i];
    if (declaration.length === 0) {
      continue;
    }
    const [property, value] = declaration.split(':');
    style[camelCase(property.trim())] = value.trim();
  }
  return style;
}

const toSpaces = (tabs: string) => '  '.repeat(tabs.length);

function locate(source: string, i: number) {
  const lines = source.split('\n');
  let column = i;
  let line = 0;
  for (; line < lines.length; line++) {
    const { length } = lines[line];
    if (column >= length) {
      column -= length;
    } else {
      break;
    }
  }
  const before = source.slice(0, i).replace(/^\t+/, toSpaces);
  const beforeLine = /(^|\n).*$/.exec(before)?.[0] ?? '';
  const afterLine = /.*(\n|$)/.exec(source.slice(i))?.[0] ?? '';
  return {
    line,
    column,
    snippet: `${beforeLine}${afterLine}\n${' '.repeat(beforeLine.length)}^`,
  };
}

type IParserState = () => IParserState;

class XmlParser<TTag> {
  private i = 0;
  private readonly length: number;
  private root: IXmlAstNode<TTag> | undefined;
  private readonly stack: IXmlAstNode<TTag>[] = [];

  constructor(
    private readonly source: string,
    private readonly resolveTag: (tag: string) => TTag,
  ) {
    this.length = source.length;
  }

  run(): IXmlAstNode<TTag> | undefined {
    let state: IParserState = () => this.metadata();
    while (this.i < this.length) {
      if (!state) {
        this.error('Unexpected character');
      }
      state = state();
      this.i += 1;
    }
    if (state !== this.neutral) {
      this.error('Unexpected end of input');
    }
    return this.root;
  }

  private current(): IXmlAstNode<TTag> | null {
    return this.stack.at(-1) ?? null;
  }

  private error(message: string): never {
    const { line, column, snippet } = locate(this.source, this.i);
    throw new Error(
      `${message} (${line}:${column}). If this is valid SVG, it's probably a bug. Please raise an issue\n\n${snippet}`,
    );
  }

  private metadata(): IParserState {
    while (
      this.i + 1 < this.length &&
      (this.source[this.i] !== '<' ||
        !(
          validNameCharacters.test(this.source[this.i + 1]) ||
          commentStart.test(this.source.slice(this.i, this.i + 4))
        ))
    ) {
      this.i += 1;
    }
    return this.neutral();
  }

  private readonly neutral = (): IParserState => {
    let text = '';
    while (this.i < this.length && this.source[this.i] !== '<') {
      text += this.source[this.i];
      this.i += 1;
    }
    if (/\S/.test(text)) {
      const parent = this.current();
      if (!parent) {
        this.error('Unexpected text outside root element');
      }
      parent.children.push(text);
    }
    return this.source[this.i] === '<' ? this.openingTag : this.neutral;
  };

  private readonly openingTag = (): IParserState => {
    const special = this.readSpecialTag();
    if (special) {
      return special;
    }
    const tag = this.getName();
    const props: IXmlProps = {};
    const parent = this.current();
    const element: IXmlAstNode<TTag> = {
      tag,
      props,
      children: [],
      parent,
      Tag: this.resolveTag(tag),
    };
    if (parent) {
      parent.children.push(element);
    } else {
      this.root = element;
    }
    this.applyAttributes(props);
    const { style } = props;
    if (typeof style === 'string') {
      element.styles = style;
      props.style = getStyle(style);
    }
    let selfClosing = false;
    if (this.source[this.i] === '/') {
      this.i += 1;
      selfClosing = true;
    }
    if (this.source[this.i] !== '>') {
      this.error('Expected >');
    }
    if (!selfClosing) {
      this.stack.push(element);
    }
    return this.neutral;
  };

  private readSpecialTag(): IParserState | null {
    const char = this.source[this.i];
    if (char === '?') {
      return this.neutral;
    }
    if (char === '/') {
      return this.closingTag;
    }
    if (char !== '!') {
      return null;
    }
    const start = this.i + 1;
    if (this.source.slice(start, this.i + 3) === COMMENT_PREFIX) {
      return this.comment;
    }
    const end = this.i + 8;
    if (this.source.slice(start, end) === CDATA_PREFIX) {
      return this.cdata;
    }
    if (/doctype/i.test(this.source.slice(start, end))) {
      return this.doctype;
    }
    return null;
  }

  private readonly comment = (): IParserState => {
    const index = this.source.indexOf(COMMENT_END, this.i);
    if (index === -1) {
      this.error(`expected ${COMMENT_END}`);
    }
    this.i = index + 2;
    return this.neutral;
  };

  private readonly cdata = (): IParserState => {
    const index = this.source.indexOf(CDATA_END, this.i);
    if (index === -1) {
      this.error(`expected ${CDATA_END}`);
    }
    const parent = this.current();
    if (!parent) {
      this.error('Unexpected CDATA outside root element');
    }
    parent.children.push(
      this.source.slice(this.i + CDATA_PREFIX.length, index),
    );
    this.i = index + 2;
    return this.neutral;
  };

  private readonly doctype = (): IParserState => {
    const index = this.source.indexOf('>', this.i);
    if (index === -1) {
      this.error('expected >');
    }
    this.i = index;
    return this.neutral;
  };

  private readonly closingTag = (): IParserState => {
    const tag = this.getName();
    if (!tag) {
      this.error('Expected tag name');
    }
    const active = this.current();
    if (active && tag !== active.tag) {
      this.error(
        `Expected closing tag </${tag}> to match opening tag <${active.tag}>`,
      );
    }
    this.allowSpaces();
    if (this.source[this.i] !== '>') {
      this.error('Expected >');
    }
    this.stack.pop();
    return this.neutral;
  };

  private getName(): string {
    let name = '';
    while (
      this.i < this.length &&
      validNameCharacters.test(this.source[this.i])
    ) {
      name += this.source[this.i];
      this.i += 1;
    }
    return name;
  }

  private applyAttributes(props: IAttributeBag) {
    while (this.i < this.length) {
      if (!whitespace.test(this.source[this.i])) {
        return;
      }
      this.allowSpaces();
      const name = this.getName();
      if (!name) {
        return;
      }
      let value: boolean | number | string = true;
      this.allowSpaces();
      if (this.source[this.i] === '=') {
        this.i += 1;
        this.allowSpaces();
        value = this.getAttributeValue();
        if (name !== 'id' && !Number.isNaN(+value) && value.trim() !== '') {
          value = +value;
        }
      }
      props[camelCase(name)] = value;
    }
  }

  private getAttributeValue(): string {
    return quotemarks.test(this.source[this.i])
      ? this.getQuotedAttributeValue()
      : this.getUnquotedAttributeValue();
  }

  private getUnquotedAttributeValue(): string {
    let value = '';
    do {
      const char = this.source[this.i];
      if (char === ' ' || char === '>' || char === '/') {
        return value;
      }
      value += char;
      this.i += 1;
    } while (this.i < this.length);
    return value;
  }

  private getQuotedAttributeValue(): string {
    const quotemark = this.source[this.i++];
    let value = '';
    let escaped = false;
    while (this.i < this.length) {
      const char = this.source[this.i++];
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

  private allowSpaces() {
    while (this.i < this.length && whitespace.test(this.source[this.i])) {
      this.i += 1;
    }
  }
}

export function parseXml<TTag, TChild>(
  source: string,
  options: IParseXmlOptions<TTag, TChild>,
): IJsxAstNode<TTag, TChild> | null {
  const root = new XmlParser<TTag>(source, options.resolveTag).run();
  if (!root) {
    return null;
  }
  const xml = (options.middleware ? options.middleware(root) : root) || root;
  return {
    ...xml,
    children: xml.children.map(options.toChild),
  };
}

function isTagName<TTags extends Record<string, unknown>>(
  tags: TTags,
  tag: string,
): tag is Extract<keyof TTags, string> {
  return Object.hasOwn(tags, tag);
}

export function createXmlParser<
  TTags extends Record<string, unknown>,
  TFallback,
  TChild,
>(
  tags: TTags,
  missingTag: TFallback,
  toChild: (
    value: IXmlAstNode<TTags[keyof TTags] | TFallback> | string,
    index: number,
  ) => TChild,
) {
  return (
    source: string,
    middleware?: (
      ast: IXmlAstNode<TTags[keyof TTags] | TFallback>,
    ) => IXmlAstNode<TTags[keyof TTags] | TFallback>,
  ): IJsxAstNode<TTags[keyof TTags] | TFallback, TChild> | null =>
    parseXml(source, {
      resolveTag: (tag: string): TTags[keyof TTags] | TFallback =>
        isTagName(tags, tag) ? tags[tag] : missingTag,
      toChild,
      middleware,
    });
}

export function normalizeXmlProps(props: IXmlProps): IXmlProps {
  if (props?.class) {
    props.className = props.class;
    delete props.class;
  }
  return props;
}
