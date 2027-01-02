export type Edge = 'top' | 'right' | 'bottom' | 'left';
export type EdgeMode = 'off' | 'additive' | 'maximum';
export type CornerAdaptation = 'vertical' | 'horizontal';
export type EdgeRecord = Partial<Record<Edge, EdgeMode>>;
export type Edges = readonly Edge[] | Readonly<EdgeRecord>;
export interface EdgeInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface CornerAdaptedInsets {
  vertical: EdgeInsets;
  horizontal: EdgeInsets;
}
export interface Metrics {
  insets: EdgeInsets;
  frame: Rect;
  verticalCornerAdaptedInsets?: EdgeInsets;
  horizontalCornerAdaptedInsets?: EdgeInsets;
}
