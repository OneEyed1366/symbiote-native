import type { NumberProp } from './types';
export default function extractPolyPoints(
  points: string | readonly NumberProp[],
) {
  const polyPoints = typeof points === 'string' ? points : points.join(',');
  return polyPoints
    .replace(/[^eE]-/, ' -')
    .split(/(?:\s+|\s*,\s*)/g)
    .join(' ');
}
