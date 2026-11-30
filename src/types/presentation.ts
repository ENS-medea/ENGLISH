export type SyncTransportMode = 'firebase' | 'websocket' | 'local-channel';

export type CanvasElementType = 'text' | 'icon' | 'shape';

export type ShapeVariant =
  | 'rectangle'
  | 'rounded'
  | 'circle'
  | 'diamond'
  | 'arrow-left'
  | 'arrow-right'
  | 'line'
  | 'callout';

export interface CanvasElement {
  id: string;
  type: CanvasElementType;
  /** Logical X coordinate on the 1600px wide board */
  x: number;
  /** Logical Y coordinate on the 2800px tall board */
  y: number;
  width: number;
  height: number;
  text?: string;
  fontSize?: number;
  fontWeight?: 'normal' | 'bold';
  textAlign?: 'right' | 'center' | 'left';
  iconName?: string;
  shapeVariant?: ShapeVariant;
  color: string;
  bgColor?: string;
  borderColor?: string;
  opacity?: number;
  zIndex: number;
}

export interface ViewportSyncState {
  /** Normalized horizontal focal center [0..1] across CANVAS_WIDTH */
  focusX: number;
  /** Normalized vertical focal center [0..1] across CANVAS_HEIGHT */
  focusY: number;
  /** When true, scrolling/panning by presenter moves all connected devices */
  syncActive: boolean;
}

export interface LaserState {
  active: boolean;
  /** Logical X coordinate on board */
  x: number;
  /** Logical Y coordinate on board */
  y: number;
}

export interface CanvasState {
  elements: CanvasElement[];
  viewport: ViewportSyncState;
  laser: LaserState;
  updatedAt: number;
}

export interface AuthSession {
  authenticated: boolean;
  provider: 'firebase' | 'preview';
}
