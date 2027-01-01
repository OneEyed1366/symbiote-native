type IMatrix = [number, number, number, number, number, number];
export type ITransformName = keyof typeof ARITIES;
export type ITransform = {
  name: ITransformName;
  values: number[];
}

const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/;
const NAME = /^[a-zA-Z]+/;
const SPACE = /^[ \t\r\n]*/;
const DEG_TO_RAD = Math.PI / 180;
const ARITIES = {
  matrix: [6, 9], translate: [1, 2], translateX: [1], translateY: [1],
  scale: [1, 2], scaleX: [1], scaleY: [1], rotate: [1, 3], skewX: [1], skewY: [1],
};

function multiply(left: IMatrix, right: IMatrix): IMatrix {
  return [
    left[0] * right[0] + left[1] * right[3],
    left[0] * right[1] + left[1] * right[4],
    left[0] * right[2] + left[1] * right[5] + left[2],
    left[3] * right[0] + left[4] * right[3],
    left[3] * right[1] + left[4] * right[4],
    left[3] * right[2] + left[4] * right[5] + left[5],
  ];
}

function rotation(values: number[]): IMatrix {
  const angle = values[0] * DEG_TO_RAD;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const centerX = values[1] ?? 0;
  const centerY = values[2] ?? 0;
  return [cosine, -sine, cosine * -centerX + -sine * -centerY + centerX,
    sine, cosine, sine * -centerX + cosine * -centerY + centerY];
}

function toMatrix(name: ITransformName, values: number[]): IMatrix {
  const first = values[0];
  switch (name) {
    case 'matrix': return [first, values[2], values[4], values[1], values[3], values[5]];
    case 'translate': return [1, 0, first, 0, 1, values[1] ?? 0];
    case 'translateX': return [1, 0, first, 0, 1, 0];
    case 'translateY': return [1, 0, 0, 0, 1, first];
    case 'scale': return [first, 0, 0, 0, values[1] ?? first, 0];
    case 'scaleX': return [first, 0, 0, 0, 1, 0];
    case 'scaleY': return [1, 0, 0, 0, first, 0];
    case 'rotate': return rotation(values);
    case 'skewX': return [1, Math.tan(first * DEG_TO_RAD), 0, 0, 1, 0];
    case 'skewY': return [1, 0, 0, Math.tan(first * DEG_TO_RAD), 1, 0];
  }
}

function isTransformName(name: string): name is ITransformName {
  return Object.hasOwn(ARITIES, name);
}

class TransformParser {
  private position = 0;
  constructor(private readonly input: string) {}

  private fail(expected: string): never {
    throw new SyntaxError(`Expected ${expected} at position ${this.position}.`);
  }

  private whitespace(): boolean {
    const spaces = SPACE.exec(this.input.slice(this.position))?.[0] ?? '';
    this.position += spaces.length;
    return spaces.length > 0;
  }

  private separator(): 'comma' | 'space' | null {
    const spaces = this.whitespace();
    if (this.input[this.position] === ',') {
      this.position++;
      this.whitespace();
      return 'comma';
    }
    return spaces ? 'space' : null;
  }

  private number(): number {
    const match = NUMBER.exec(this.input.slice(this.position));
    if (!match) return this.fail('a number');
    this.position += match[0].length;
    return Number(match[0]);
  }

  private arguments(): number[] {
    const values: number[] = [];
    this.whitespace();
    while (this.input[this.position] !== ')') {
      values.push(this.number());
      const separated = this.separator();
      if (this.input[this.position] === ')') {
        if (separated === 'comma') this.fail('a number');
        break;
      }
      if (!separated) this.fail('a separator or closing parenthesis');
    }
    this.position++;
    return values;
  }

  private transform(): ITransform {
    const match = NAME.exec(this.input.slice(this.position));
    if (!match || !isTransformName(match[0])) return this.fail('a transform function');
    const name = match[0];
    this.position += name.length;
    this.whitespace();
    if (this.input[this.position] !== '(') return this.fail('an opening parenthesis');
    this.position++;
    const values = this.arguments();
    if (!ARITIES[name].includes(values.length)) return this.fail(`valid arguments for ${name}`);
    return { name, values };
  }

  parse(): ITransform[] {
    this.whitespace();
    const transforms: ITransform[] = [];
    while (this.position < this.input.length) {
      transforms.push(this.transform());
      const separated = this.separator();
      if (separated === 'comma' && this.position === this.input.length) {
        this.fail('a transform function');
      }
    }
    return transforms;
  }
}

export function parseTransforms(input: string): ITransform[] {
  return new TransformParser(input).parse();
}

export function parse(input: string, options?: { startRule?: string }): IMatrix | null {
  if (options?.startRule !== undefined && options.startRule !== 'transformList') {
    throw new Error(`Can't start parsing from rule "${options.startRule}".`);
  }
  const transforms = parseTransforms(input);
  if (transforms.length === 0) return null;
  for (const transform of transforms) {
    if (transform.name === 'matrix' && transform.values.length !== 6) {
      throw new SyntaxError('Expected six matrix coefficients.');
    }
  }
  return transforms.map(({ name, values }) => toMatrix(name, values))
    .reduceRight((right, left) => multiply(left, right));
}
