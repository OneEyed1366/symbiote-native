import type { NumberProp } from './types';
const spaceReg = /\s+/;
const commaReg = /,/g;
export default function extractLengthList(
  lengthList?: readonly NumberProp[] | NumberProp,
): readonly NumberProp[] {
  if (typeof lengthList === 'number') return [lengthList];
  if (typeof lengthList === 'string') {
    return lengthList.trim().replace(commaReg, ' ').split(spaceReg);
  }
  return lengthList ?? [];
}
