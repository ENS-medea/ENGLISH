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
  /** Horizontal center position as percentage [5..95] of device viewport width */
  x: number;
  /** Vertical coordinate in pixels [0..2800] */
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
  /** Normalized vertical scroll ratio [0..1] */
  scrollRatio: number;
  /** When true, scrolling/panning vertically by presenter moves all connected devices */
  syncActive: boolean;
}

export interface LaserState {
  active: boolean;
  /** Horizontal position as percentage [0..100] of device width */
  x: number;
  /** Vertical position in pixels [0..2800] */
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
