type IBrushProperty = 'fill' | 'stroke' | 'stopColor' | 'floodColor' | 'lightingColor';
const BRUSH_PROPERTIES: readonly IBrushProperty[] = [
  'fill',
  'stroke',
  'stopColor',
  'floodColor',
  'lightingColor',
] as const;
export const BrushProperties: readonly string[] = BRUSH_PROPERTIES;
