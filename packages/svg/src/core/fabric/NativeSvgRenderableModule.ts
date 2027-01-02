import type { CodegenTypes, TurboModule } from 'react-native';
import { TurboModuleRegistry } from '@symbiote-native/engine';

type IRect = {
  x: CodegenTypes.Float;
  y: CodegenTypes.Float;
  width: CodegenTypes.Float;
  height: CodegenTypes.Float;
};

type IMatrix = {
  a: CodegenTypes.Float;
  b: CodegenTypes.Float;
  c: CodegenTypes.Float;
  d: CodegenTypes.Float;
  e: CodegenTypes.Float;
  f: CodegenTypes.Float;
};

type IPoint = {
  x: CodegenTypes.Float;
  y: CodegenTypes.Float;
};

export type ISpec = TurboModule & {
  isPointInFill(tag: CodegenTypes.Double | null, options?: object): boolean;
  isPointInStroke(tag: CodegenTypes.Double | null, options?: object): boolean;
  getTotalLength(tag: CodegenTypes.Double | null): CodegenTypes.Float;
  getPointAtLength(tag: CodegenTypes.Double | null, options?: object): IPoint;
  getBBox(tag: CodegenTypes.Double | null, options?: object): IRect;
  getCTM(tag: CodegenTypes.Double | null): IMatrix;
  getScreenCTM(tag: CodegenTypes.Double | null): IMatrix;
  getRawResource(name: string): Promise<string>;
};

export default TurboModuleRegistry.getEnforcing<ISpec>('RNSVGRenderableModule');
