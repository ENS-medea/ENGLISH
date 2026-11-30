export type SyncTransportMode = 'firebase' | 'websocket' | 'local-channel';

export type CanvasElementType = 'text' | 'icon' | 'shape' | 'image';

export type ShapeVariant =
  | 'rectangle'
  | 'rounded'
  | 'circle'
  | 'diamond'
  | 'arrow-left'
  | 'arrow-right'
  | 'line'
  | 'callout';

export type ImageShapeMask =
  | 'rect'
  | 'rounded'
  | 'circle'
  | 'pill'
  | 'diamond'
  | 'frame';

export type PageTransitionType =
  | 'fade'
  | 'slide-up'
  | 'slide-left'
  | 'slide-right'
  | 'zoom'
  | 'flip'
  | 'none';

export interface CanvasElement {
  id: string;
  type: CanvasElementType;
  /** Horizontal center position as percentage [5..95] of device viewport width */
  x: number;
  /** Vertical coordinate in pixels [0..2600] */
  y: number;
  width: number;
  height: number;
  text?: string;
  fontSize?: number;
  fontWeight?: 'normal' | 'bold';
  textAlign?: 'right' | 'center' | 'left';
  iconName?: string;
  shapeVariant?: ShapeVariant;
  /** ImgBB or direct URL for image elements stored in Firebase */
  imageUrl?: string;
  imageFit?: 'cover' | 'contain';
  imageShape?: ImageShapeMask;
  imageBorderColor?: string;
  imageBorderWidth?: number;
  imageShadow?: boolean;
  rotation?: number;
  color: string;
  bgColor?: string;
  borderColor?: string;
  opacity?: number;
  zIndex: number;
}

export interface CanvasPage {
  id: string;
  title: string;
  transition: PageTransitionType;
  elements: CanvasElement[];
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
  /** Vertical position in pixels [0..2600] */
  y: number;
}

export interface CanvasState {
  pages: CanvasPage[];
  currentPageIndex: number;
  viewport: ViewportSyncState;
  laser: LaserState;
  updatedAt: number;
}

export interface AuthSession {
  authenticated: boolean;
  provider: 'firebase' | 'preview';
}
