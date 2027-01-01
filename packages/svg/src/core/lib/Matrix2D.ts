const DEG_TO_RAD = Math.PI / 180;
type IMatrix = [number, number, number, number, number, number];
type ITransform = [number, number, number, number, number, number, number, number, number];
export const identity: IMatrix = [1, 0, 0, 1, 0, 0];
let a = 1;
let b = 0;
let c = 0;
let d = 1;
let tx = 0;
let ty = 0;
let hasInitialState = true;
export function reset() {
  if (hasInitialState) return;
  a = 1;
  d = 1;
  b = 0;
  c = 0;
  tx = 0;
  ty = 0;
  hasInitialState = true;
}
export function toArray(): IMatrix {
  return hasInitialState ? identity : [a, b, c, d, tx, ty];
}
export function append(...[a2, b2, c2, d2, tx2, ty2]: IMatrix) {
  const change = a2 !== 1 || b2 !== 0 || c2 !== 0 || d2 !== 1;
  const translate = tx2 !== 0 || ty2 !== 0;
  if (!change && !translate) return;
  if (hasInitialState) {
    hasInitialState = false;
    a = a2;
    b = b2;
    c = c2;
    d = d2;
    tx = tx2;
    ty = ty2;
    return;
  }
  const a1 = a;
  const b1 = b;
  const c1 = c;
  const d1 = d;
  if (change) {
    a = a1 * a2 + c1 * b2;
    b = b1 * a2 + d1 * b2;
    c = a1 * c2 + c1 * d2;
    d = b1 * c2 + d1 * d2;
  }
  if (translate) {
    tx = a1 * tx2 + c1 * ty2 + tx;
    ty = b1 * tx2 + d1 * ty2 + ty;
  }
}
function rotationComponents(rotation: number): [number, number] {
  if (rotation % 360 === 0) return [1, 0];
  const radians = rotation * DEG_TO_RAD;
  return [Math.cos(radians), Math.sin(radians)];
}

export function appendTransform(...transform: ITransform) {
  const [horizontal, vertical, scaleX, scaleY, rotation, skewX, skewY, regX, regY] = transform;
  const unchangedPosition = horizontal === 0 && vertical === 0 && regX === 0 && regY === 0;
  const unchangedShape = scaleX === 1 && scaleY === 1 && rotation === 0 && skewX === 0 && skewY === 0;
  if (unchangedPosition && unchangedShape) return;
  const [cos, sin] = rotationComponents(rotation);
  const a2 = cos * scaleX;
  const b2 = sin * scaleX;
  const c2 = -sin * scaleY;
  const d2 = cos * scaleY;
  if (skewX || skewY) {
    const b1 = Math.tan(skewY * DEG_TO_RAD);
    const c1 = Math.tan(skewX * DEG_TO_RAD);
    append(a2 + c1 * b2, b1 * a2 + b2, c2 + c1 * d2, b1 * c2 + d2, horizontal, vertical);
  } else {
    append(a2, b2, c2, d2, horizontal, vertical);
  }
  if (regX || regY) {
    tx -= regX * a + regY * c;
    ty -= regX * b + regY * d;
    hasInitialState = false;
  }
}
