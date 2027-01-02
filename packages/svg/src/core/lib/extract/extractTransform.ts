import type { TransformsStyle } from 'react-native';
import { append, appendTransform, identity, reset, toArray } from '../Matrix2D';
import { parse } from './transform';
import { parse as parseTransformSvgToRnStyle } from './transformToRn';
import type {
  ColumnMajorTransformMatrix,
  NumberProp,
  TransformedProps,
  TransformProps,
} from './types';

type ITransformsStyleArray = Exclude<TransformsStyle['transform'], string>;
export type { ITransformsStyleArray as TransformsStyleArray };

function appendTransformProps(props: TransformedProps) {
  const { x, y, originX, originY, scaleX, scaleY, rotation, skewX, skewY } =
    props;
  appendTransform(
    x + originX,
    y + originY,
    scaleX,
    scaleY,
    rotation,
    skewX,
    skewY,
    originX,
    originY,
  );
}

function universal2axis(
  universal: NumberProp | NumberProp[] | undefined,
  axisX: NumberProp | void,
  axisY: NumberProp | void,
  defaultValue?: number,
): [number, number] {
  const coords = typeof universal === 'string' ? universal.split(/\s*,\s*/) : universal;
  let horizontal: number | undefined;
  let vertical: number | undefined;
  if (typeof coords === 'number') {
    horizontal = coords;
    vertical = coords;
  } else if (Array.isArray(coords) && coords.length === 2) {
    horizontal = +coords[0];
    vertical = +coords[1];
  } else if (Array.isArray(coords) && coords.length === 1) {
    horizontal = +coords[0];
    vertical = +coords[0];
  }
  const explicitX = Number(axisX);
  const explicitY = Number(axisY);
  if (!Number.isNaN(explicitX)) horizontal = explicitX;
  if (!Number.isNaN(explicitY)) vertical = explicitY;
  return [horizontal || defaultValue || 0, vertical || defaultValue || 0];
}

export function props2transform(
  props: TransformProps | undefined,
): TransformedProps | null {
  if (!props) {
    return null;
  }
  const {
    rotation,
    translate,
    translateX,
    translateY,
    origin,
    originX,
    originY,
    scale,
    scaleX,
    scaleY,
    skew,
    skewX,
    skewY,
    x,
    y,
  } = props;
  const values = [rotation, translate, translateX, translateY, origin, originX,
    originY, scale, scaleX, scaleY, skew, skewX, skewY, x, y];
  if (values.every(value => value == null)) {
    return null;
  }

  if (Array.isArray(x) || Array.isArray(y)) {
    console.warn(
      'Passing SvgLengthList to x or y attribute where SvgLength expected',
    );
  }
  const tr = universal2axis(
    translate,
    translateX || (Array.isArray(x) ? x[0] : x),
    translateY || (Array.isArray(y) ? y[0] : y),
  );
  const or = universal2axis(origin, originX, originY);
  const sc = universal2axis(scale, scaleX, scaleY, 1);
  const sk = universal2axis(skew, skewX, skewY);

  return {
    rotation: rotation == null ? 0 : +rotation || 0,
    originX: or[0],
    originY: or[1],
    scaleX: sc[0],
    scaleY: sc[1],
    skewX: sk[0],
    skewY: sk[1],
    x: tr[0],
    y: tr[1],
  };
}

function isMatrix(value: unknown): value is ColumnMajorTransformMatrix {
  return Array.isArray(value) && value.length === 6 && value.every(item => typeof item === 'number');
}

function isStyleTransforms(value: unknown): value is NonNullable<ITransformsStyleArray> {
  return Array.isArray(value) && value.every(item => typeof item === 'object' && item !== null);
}

function isTransformProps(value: unknown): value is TransformProps {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function appendParsedMatrix(matrix: number[] | null): void {
  if (!matrix) return;
  append(matrix[0], matrix[3], matrix[1], matrix[4], matrix[2], matrix[5]);
}

export function transformToMatrix(
  props: TransformedProps | null,
  transform: TransformProps['transform'],
): ColumnMajorTransformMatrix | null {
  if (!props && !transform) {
    return null;
  }
  reset();
  if (props) {
    appendTransformProps(props);
  }

  if (isMatrix(transform)) {
    append(...transform);
  } else if (isStyleTransforms(transform)) {
    appendParsedMatrix(parse(stringifyTransformArrayProps(transform)));
  } else if (typeof transform === 'string') {
    try {
      appendParsedMatrix(parse(transform));
    } catch (error) {
      console.error(error);
    }
  } else if (isTransformProps(transform)) {
    const transformProps = props2transform(transform);
    if (transformProps) appendTransformProps(transformProps);
  }

  return toArray();
}

export default function extractTransform(
  props: TransformProps | TransformProps['transform'],
): ColumnMajorTransformMatrix | null {
  if (isMatrix(props)) return props;
  if (typeof props === 'string') {
    try {
      const matrix = parse(props);
      if (!matrix) return identity;
      return [matrix[0], matrix[3], matrix[1], matrix[4], matrix[2], matrix[5]];
    } catch (e) {
      console.error(e);
      return identity;
    }
  }

  if (!isTransformProps(props)) return null;
  return transformToMatrix(props2transform(props), props.transform);
}

export function extractTransformSvgView(
  props: TransformsStyle,
): TransformsStyle['transform'] {
  if (typeof props.transform === 'string') {
    return parseTransformSvgToRnStyle(props.transform);
  }
  return props.transform;
}

const getAngleValueInDeg = (angle: string) => {
  if (angle.endsWith('rad')) {
    return parseFloat(angle) * (180 / Math.PI);
  }
  if (angle.endsWith('deg')) {
    return parseFloat(angle);
  }
};

export function stringifyTransformArrayProps(
  transformArray: ITransformsStyleArray,
) {
  if (!transformArray) {
    return '';
  }

  return transformArray
    .map(transform => {
      const [key, value] = Object.entries(transform)[0];
      switch (key) {
        case 'translateX':
          return `translate(${value}, 0)`;
        case 'translateY':
          return `translate(0, ${value})`;
        case 'rotate':
          return `rotate(${getAngleValueInDeg(value)})`;
        case 'scale':
          return `scale(${value})`;
        case 'scaleX':
          return `scale(${value}, 1)`;
        case 'scaleY':
          return `scale(1, ${value})`;
        case 'skewX':
          return `skewX(${getAngleValueInDeg(value)})`;
        case 'skewY':
          return `skewY(${getAngleValueInDeg(value)})`;
        case 'matrix':
          return `matrix(${value.join(', ')})`;
        default:
          return '';
      }
    })
    .join(' ');
}
