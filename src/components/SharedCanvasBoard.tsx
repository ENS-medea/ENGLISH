import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Crosshair,
  Edit3,
  FilePlus2,
  Hand,
  ImagePlus,
  Layers,
  Lock,
  LogOut,
  Minus,
  Plus,
  RotateCw,
  Shapes,
  SlidersHorizontal,
  Smile,
  Square,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { CANVAS_HEIGHT, DEFAULT_PAGE } from '../services/syncService';
import {
  CanvasElement,
  CanvasPage,
  CanvasState,
  ImageShapeMask,
  PageTransitionType,
  ShapeVariant,
  SyncTransportMode,
} from '../types/presentation';
import {
  AVAILABLE_ICONS,
  CanvasElementRenderer,
} from './CanvasElementRenderer';
import { ImageModal } from './ImageModal';

interface SharedCanvasBoardProps {
  state: CanvasState;
  isAuthenticated: boolean;
  transportMode: SyncTransportMode;
  connected: boolean;
  onPatchState: (
    partial: Partial<Omit<CanvasState, 'updatedAt'>>,
    immediateCloudSync?: boolean
  ) => void;
  onOpenLogin: () => void;
  onSignOut: () => void;
}

const COLOR_PALETTE = [
  { label: 'فحمي', value: '#1C1917', bg: 'rgba(28, 25, 23, 0.07)' },
  { label: 'أزرق أكاديمي', value: '#1E3A8A', bg: 'rgba(30, 58, 138, 0.09)' },
  { label: 'طوبي', value: '#9A3412', bg: 'rgba(154, 52, 18, 0.09)' },
  { label: 'أخضر غامق', value: '#14532D', bg: 'rgba(20, 83, 45, 0.09)' },
  { label: 'كهرماني', value: '#B45309', bg: 'rgba(180, 83, 9, 0.10)' },
  { label: 'رمادي', value: '#57534E', bg: 'rgba(87, 83, 78, 0.08)' },
];

const SHAPE_OPTIONS: { variant: ShapeVariant; label: string }[] = [
  { variant: 'rectangle', label: 'مستطيل' },
  { variant: 'rounded', label: 'إطار دائري' },
  { variant: 'circle', label: 'دائرة' },
  { variant: 'diamond', label: 'معين' },
  { variant: 'arrow-left', label: 'سهم يسار' },
  { variant: 'arrow-right', label: 'سهم يمين' },
  { variant: 'line', label: 'خط فاصل' },
  { variant: 'callout', label: 'بطاقة نصية' },
];

const IMAGE_SHAPES: { value: ImageShapeMask; label: string }[] = [
  { value: 'rect', label: 'مستطيل' },
  { value: 'rounded', label: 'دائري الحواف' },
  { value: 'circle', label: 'دائرة' },
  { value: 'pill', label: 'بيضاوي' },
  { value: 'diamond', label: 'معين' },
  { value: 'frame', label: 'إطار عرض' },
];

const PAGE_TRANSITIONS: { value: PageTransitionType; label: string }[] = [
  { value: 'fade', label: 'تلاشي ناعم' },
  { value: 'slide-up', label: 'صعود للأعلى' },
  { value: 'slide-left', label: 'انزلاق يسار' },
  { value: 'slide-right', label: 'انزلاق يمين' },
  { value: 'zoom', label: 'تكبير وتلاشي' },
  { value: 'flip', label: 'التفاف ناعم' },
  { value: 'none', label: 'انتقال فوري' },
];

function getPageVariants(transition: PageTransitionType) {
  switch (transition) {
    case 'slide-up':
      return {
        initial: { opacity: 0, y: 48 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: -36 },
        transition: { duration: 0.36, ease: [0.16, 1, 0.3, 1] as const },
      };
    case 'slide-left':
      return {
        initial: { opacity: 0, x: 64 },
        animate: { opacity: 1, x: 0 },
        exit: { opacity: 0, x: -64 },
        transition: { duration: 0.36, ease: [0.16, 1, 0.3, 1] as const },
      };
    case 'slide-right':
      return {
        initial: { opacity: 0, x: -64 },
        animate: { opacity: 1, x: 0 },
        exit: { opacity: 0, x: 64 },
        transition: { duration: 0.36, ease: [0.16, 1, 0.3, 1] as const },
      };
    case 'zoom':
      return {
        initial: { opacity: 0, scale: 0.9 },
        animate: { opacity: 1, scale: 1 },
        exit: { opacity: 0, scale: 1.05 },
        transition: { duration: 0.36, ease: [0.16, 1, 0.3, 1] as const },
      };
    case 'flip':
      return {
        initial: { opacity: 0, rotateY: 18, scale: 0.96 },
        animate: { opacity: 1, rotateY: 0, scale: 1 },
        exit: { opacity: 0, rotateY: -18, scale: 0.96 },
        transition: { duration: 0.42, ease: [0.16, 1, 0.3, 1] as const },
      };
    case 'none':
      return {
        initial: { opacity: 1 },
        animate: { opacity: 1 },
        exit: { opacity: 1 },
        transition: { duration: 0 },
      };
    case 'fade':
    default:
      return {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        exit: { opacity: 0 },
        transition: { duration: 0.3, ease: [0.16, 1, 0.3, 1] as const },
      };
  }
}

export const SharedCanvasBoard: React.FC<SharedCanvasBoardProps> = ({
  state,
  isAuthenticated,
  transportMode,
  connected,
  onPatchState,
  onOpenLogin,
  onSignOut,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const isRemoteScrollingRef = useRef(false);
  const scrollBroadcastTimerRef = useRef<number | null>(null);
  const scrollLerpRafRef = useRef<number | null>(null);
  const rafMoveRef = useRef<number | null>(null);
  const pendingDragActionRef = useRef<(() => void) | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draggingElementId, setDraggingElementId] = useState<string | null>(
    null
  );
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [activePopover, setActivePopover] = useState<
    'icons' | 'shapes' | 'image-style' | null
  >(null);
  const [showImageModal, setShowImageModal] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const dragInfoRef = useRef<{
    mode: 'move-el' | 'resize-el' | 'pan-page' | 'laser';
    elementId?: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    origScrollTop: number;
  } | null>(null);

  const pages = state.pages.length > 0 ? state.pages : [DEFAULT_PAGE];
  const safePageIndex = Math.max(
    0,
    Math.min(pages.length - 1, state.currentPageIndex)
  );
  const activePage: CanvasPage = pages[safePageIndex];
  const elements = activePage.elements;

  const selectedElement =
    elements.find((el) => el.id === selectedId) ?? null;

  // Smooth 60fps rAF scroll interpolation on connected viewer devices
  useEffect(() => {
    if (!state.viewport.syncActive) return;
    if (isAuthenticated && dragInfoRef.current?.mode === 'pan-page') return;

    const container = viewportRef.current;
    if (!container) return;

    const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
    const targetTop = state.viewport.scrollRatio * maxScroll;

    if (Math.abs(container.scrollTop - targetTop) < 1.5) return;

    if (scrollLerpRafRef.current !== null) {
      window.cancelAnimationFrame(scrollLerpRafRef.current);
    }

    isRemoteScrollingRef.current = true;
    const step = () => {
      const diff = targetTop - container.scrollTop;
      if (Math.abs(diff) < 1) {
        container.scrollTop = targetTop;
        scrollLerpRafRef.current = null;
        isRemoteScrollingRef.current = false;
        return;
      }
      container.scrollTop += diff * 0.24;
      scrollLerpRafRef.current = window.requestAnimationFrame(step);
    };

    scrollLerpRafRef.current = window.requestAnimationFrame(step);

    return () => {
      if (scrollLerpRafRef.current !== null) {
        window.cancelAnimationFrame(scrollLerpRafRef.current);
        scrollLerpRafRef.current = null;
      }
      isRemoteScrollingRef.current = false;
    };
  }, [state.viewport.scrollRatio, state.viewport.syncActive, isAuthenticated]);

  const computeScrollRatio = (): number => {
    const container = viewportRef.current;
    if (!container) return 0;
    const maxScroll = Math.max(1, container.scrollHeight - container.clientHeight);
    return Math.max(
      0,
      Math.min(1, Number((container.scrollTop / maxScroll).toFixed(4)))
    );
  };

  const handleContainerScroll = () => {
    if (!isAuthenticated || !state.viewport.syncActive) return;
    if (isRemoteScrollingRef.current) return;

    if (scrollBroadcastTimerRef.current) {
      window.clearTimeout(scrollBroadcastTimerRef.current);
    }

    const scrollRatio = computeScrollRatio();
    onPatchState(
      {
        viewport: {
          ...state.viewport,
          scrollRatio,
        },
      },
      false
    );

    scrollBroadcastTimerRef.current = window.setTimeout(() => {
      onPatchState(
        {
          viewport: {
            ...state.viewport,
            scrollRatio: computeScrollRatio(),
          },
        },
        true
      );
    }, 100);
  };

  const patchActivePage = (
    pagePatch: Partial<CanvasPage>,
    immediate = true
  ) => {
    const nextPages = pages.map((p, idx) =>
      idx === safePageIndex ? { ...p, ...pagePatch } : p
    );
    onPatchState({ pages: nextPages }, immediate);
  };

  const addNewPage = () => {
    const nextIndex = pages.length;
    const newPage: CanvasPage = {
      id: `page_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      title: `صفحة ${nextIndex + 1}`,
      transition: activePage.transition || 'slide-up',
      elements: [],
    };
    onPatchState(
      {
        pages: [...pages, newPage],
        currentPageIndex: nextIndex,
        viewport: { ...state.viewport, scrollRatio: 0 },
      },
      true
    );
    setSelectedId(null);
    setEditingTextId(null);
    setActivePopover(null);
    if (viewportRef.current) {
      viewportRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const switchToPage = (index: number) => {
    const clamped = Math.max(0, Math.min(pages.length - 1, index));
    onPatchState(
      {
        currentPageIndex: clamped,
        viewport: { ...state.viewport, scrollRatio: 0 },
      },
      true
    );
    setSelectedId(null);
    setEditingTextId(null);
    setActivePopover(null);
    if (viewportRef.current) {
      viewportRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const deleteActivePage = () => {
    if (pages.length <= 1) return;
    const nextPages = pages.filter((_, idx) => idx !== safePageIndex);
    const nextIndex = Math.max(0, Math.min(nextPages.length - 1, safePageIndex));
    onPatchState(
      {
        pages: nextPages,
        currentPageIndex: nextIndex,
      },
      true
    );
    setSelectedId(null);
    setEditingTextId(null);
    setActivePopover(null);
  };

  const getNextZIndex = () =>
    elements.reduce((max, el) => Math.max(max, el.zIndex), 0) + 1;

  const getSpawnPosition = (h: number) => {
    const container = viewportRef.current;
    if (!container) return { x: 50, y: 240 };
    const cy = container.scrollTop + container.clientHeight / 2;
    const jitterX = (elements.length % 3) * 5 - 5;
    const jitterY = (elements.length % 4) * 16 - 24;
    return {
      x: Math.max(15, Math.min(85, 50 + jitterX)),
      y: Math.round(
        Math.max(128, Math.min(CANVAS_HEIGHT - h - 40, cy - h / 2 + jitterY))
      ),
    };
  };

  const addTextElement = () => {
    const w = 280;
    const h = 84;
    const pos = getSpawnPosition(h);
    const id = `el_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const nextEl: CanvasElement = {
      id,
      type: 'text',
      x: pos.x,
      y: pos.y,
      width: w,
      height: h,
      text: 'اكتب النص هنا',
      fontSize: 28,
      fontWeight: 'bold',
      textAlign: 'center',
      color: '#1C1917',
      zIndex: getNextZIndex(),
    };
    patchActivePage({ elements: [...elements, nextEl] }, true);
    setSelectedId(id);
    setEditingTextId(id);
    setActivePopover(null);
  };

  const addIconElement = (iconName: string) => {
    const w = 84;
    const h = 84;
    const pos = getSpawnPosition(h);
    const id = `el_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const nextEl: CanvasElement = {
      id,
      type: 'icon',
      x: pos.x,
      y: pos.y,
      width: w,
      height: h,
      iconName,
      color: '#1E3A8A',
      zIndex: getNextZIndex(),
    };
    patchActivePage({ elements: [...elements, nextEl] }, true);
    setSelectedId(id);
    setEditingTextId(null);
    setActivePopover(null);
  };

  const addShapeElement = (variant: ShapeVariant) => {
    const isLine =
      variant === 'line' || variant === 'arrow-left' || variant === 'arrow-right';
    const isCallout = variant === 'callout';
    const w = isCallout ? 280 : isLine ? 220 : 160;
    const h = variant === 'line' ? 28 : isLine ? 60 : isCallout ? 130 : 130;
    const pos = getSpawnPosition(h);
    const id = `el_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const nextEl: CanvasElement = {
      id,
      type: 'shape',
      x: pos.x,
      y: pos.y,
      width: w,
      height: h,
      shapeVariant: variant,
      color: isCallout ? '#1C1917' : '#1E3A8A',
      bgColor: isCallout ? '#FFFFFF' : 'rgba(30, 58, 138, 0.09)',
      borderColor: '#1E3A8A',
      text: isCallout ? 'ملاحظة رئيسية' : undefined,
      fontSize: isCallout ? 20 : undefined,
      fontWeight: isCallout ? 'bold' : undefined,
      textAlign: isCallout ? 'center' : undefined,
      zIndex: getNextZIndex(),
    };
    patchActivePage({ elements: [...elements, nextEl] }, true);
    setSelectedId(id);
    setEditingTextId(isCallout ? id : null);
    setActivePopover(null);
  };

  const handleAddUploadedImage = (payload: {
    url: string;
    shape: ImageShapeMask;
  }) => {
    const isSquare = payload.shape === 'circle' || payload.shape === 'diamond';
    const w = isSquare ? 220 : 280;
    const h = isSquare ? 220 : 200;
    const pos = getSpawnPosition(h);
    const id = `img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const nextEl: CanvasElement = {
      id,
      type: 'image',
      x: pos.x,
      y: pos.y,
      width: w,
      height: h,
      imageUrl: payload.url,
      imageFit: 'cover',
      imageShape: payload.shape,
      imageBorderColor: '#FFFFFF',
      imageBorderWidth: payload.shape === 'frame' ? 2 : 0,
      imageShadow: true,
      rotation: 0,
      color: '#1C1917',
      zIndex: getNextZIndex(),
    };
    patchActivePage({ elements: [...elements, nextEl] }, true);
    setSelectedId(id);
    setActivePopover(null);
  };

  const updateElement = (
    id: string,
    patch: Partial<CanvasElement>,
    immediate = true
  ) => {
    const next = elements.map((el) => (el.id === id ? { ...el, ...patch } : el));
    patchActivePage({ elements: next }, immediate);
  };

  const deleteSelectedElement = () => {
    if (!selectedElement) return;
    const next = elements.filter((el) => el.id !== selectedElement.id);
    patchActivePage({ elements: next }, true);
    setSelectedId(null);
    setEditingTextId(null);
    setActivePopover(null);
  };

  const duplicateSelectedElement = () => {
    if (!selectedElement) return;
    const id = `el_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const clone: CanvasElement = {
      ...selectedElement,
      id,
      x: Math.min(92, selectedElement.x + 5),
      y: Math.min(CANVAS_HEIGHT - selectedElement.height, selectedElement.y + 30),
      zIndex: getNextZIndex(),
    };
    patchActivePage({ elements: [...elements, clone] }, true);
    setSelectedId(id);
  };

  const toggleSyncPageMovement = () => {
    const nextActive = !state.viewport.syncActive;
    onPatchState(
      {
        viewport: {
          scrollRatio: computeScrollRatio(),
          syncActive: nextActive,
        },
      },
      true
    );
  };

  const toggleLaserMode = () => {
    const pos = getSpawnPosition(10);
    onPatchState(
      {
        laser: {
          active: !state.laser.active,
          x: pos.x,
          y: pos.y,
        },
      },
      true
    );
  };

  const scheduleSmoothUpdate = (fn: () => void) => {
    pendingDragActionRef.current = fn;
    if (rafMoveRef.current !== null) return;
    rafMoveRef.current = window.requestAnimationFrame(() => {
      rafMoveRef.current = null;
      const action = pendingDragActionRef.current;
      pendingDragActionRef.current = null;
      if (action) action();
    });
  };

  const handleBoardPointerDown = (e: React.PointerEvent) => {
    if (!isAuthenticated) return;
    if (activePopover !== 'image-style') {
      setActivePopover(null);
    }

    if (state.laser.active && boardRef.current) {
      const rect = boardRef.current.getBoundingClientRect();
      const lxPct = Math.max(
        0,
        Math.min(100, ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100)
      );
      const ly = Math.max(0, Math.min(CANVAS_HEIGHT, e.clientY - rect.top));
      dragInfoRef.current = {
        mode: 'laser',
        startClientX: e.clientX,
        startClientY: e.clientY,
        origX: lxPct,
        origY: ly,
        origW: 0,
        origH: 0,
        origScrollTop: 0,
      };
      (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
      onPatchState(
        {
          laser: {
            active: true,
            x: Number(lxPct.toFixed(2)),
            y: Math.round(ly),
          },
        },
        false
      );
      return;
    }

    setSelectedId(null);
    setEditingTextId(null);
    setActivePopover(null);

    if (state.viewport.syncActive && viewportRef.current) {
      dragInfoRef.current = {
        mode: 'pan-page',
        startClientX: e.clientX,
        startClientY: e.clientY,
        origX: 0,
        origY: 0,
        origW: 0,
        origH: 0,
        origScrollTop: viewportRef.current.scrollTop,
      };
      (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    }
  };

  const handleBoardPointerMove = (e: React.PointerEvent) => {
    if (!isAuthenticated || !dragInfoRef.current) return;
    const drag = dragInfoRef.current;
    const clientX = e.clientX;
    const clientY = e.clientY;

    if (drag.mode === 'laser' && boardRef.current) {
      const rect = boardRef.current.getBoundingClientRect();
      const lxPct = Math.max(
        0,
        Math.min(100, ((clientX - rect.left) / Math.max(1, rect.width)) * 100)
      );
      const ly = Math.max(0, Math.min(CANVAS_HEIGHT, clientY - rect.top));
      scheduleSmoothUpdate(() => {
        onPatchState(
          {
            laser: {
              active: true,
              x: Number(lxPct.toFixed(2)),
              y: Math.round(ly),
            },
          },
          false
        );
      });
      return;
    }

    if (drag.mode === 'pan-page' && viewportRef.current) {
      const dy = clientY - drag.startClientY;
      viewportRef.current.scrollTop = drag.origScrollTop - dy;
      scheduleSmoothUpdate(() => {
        onPatchState(
          {
            viewport: {
              scrollRatio: computeScrollRatio(),
              syncActive: true,
            },
          },
          false
        );
      });
      return;
    }

    if (drag.mode === 'move-el' && drag.elementId && boardRef.current) {
      const boardWidth = Math.max(1, boardRef.current.clientWidth);
      const dxPct = ((clientX - drag.startClientX) / boardWidth) * 100;
      const dy = clientY - drag.startClientY;
      const nextX = Number(Math.max(5, Math.min(95, drag.origX + dxPct)).toFixed(2));
      const nextY = Math.round(
        Math.max(0, Math.min(CANVAS_HEIGHT - drag.origH, drag.origY + dy))
      );
      scheduleSmoothUpdate(() => {
        updateElement(drag.elementId!, { x: nextX, y: nextY }, false);
      });
      return;
    }

    if (drag.mode === 'resize-el' && drag.elementId) {
      const dx = drag.startClientX - clientX;
      const dy = clientY - drag.startClientY;
      const maxW = boardRef.current ? boardRef.current.clientWidth - 20 : 800;
      const nextW = Math.round(Math.max(40, Math.min(maxW, drag.origW + dx)));
      const nextH = Math.round(Math.max(24, Math.min(900, drag.origH + dy)));
      scheduleSmoothUpdate(() => {
        updateElement(drag.elementId!, { width: nextW, height: nextH }, false);
      });
    }
  };

  const handleBoardPointerUp = (e: React.PointerEvent) => {
    if (!dragInfoRef.current) return;
    const mode = dragInfoRef.current.mode;
    dragInfoRef.current = null;
    setDraggingElementId(null);

    if (rafMoveRef.current !== null) {
      window.cancelAnimationFrame(rafMoveRef.current);
      rafMoveRef.current = null;
      if (pendingDragActionRef.current) {
        pendingDragActionRef.current();
        pendingDragActionRef.current = null;
      }
    }
    try {
      (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }

    if (mode === 'pan-page') {
      onPatchState(
        {
          viewport: {
            scrollRatio: computeScrollRatio(),
            syncActive: state.viewport.syncActive,
          },
        },
        true
      );
    } else if (mode === 'move-el' || mode === 'resize-el') {
      patchActivePage({ elements }, true);
    } else if (mode === 'laser') {
      onPatchState({ laser: state.laser }, true);
    }
  };

  const syncStatusLabel =
    transportMode === 'firebase'
      ? connected
        ? 'متصل بـ Firebase'
        : 'جاري الربط'
      : transportMode === 'websocket'
        ? connected
          ? 'بث مباشر'
          : 'إعادة اتصال'
        : 'مزامنة محلية';

  const pageAnim = getPageVariants(activePage.transition || 'fade');

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#FBF9F5] text-[#1C1917]">
      {/* Vertical-only scrollable viewport locked to device width */}
      <div
        ref={viewportRef}
        onScroll={handleContainerScroll}
        className={`h-full w-full overflow-x-hidden overflow-y-auto ${
          isAuthenticated && state.viewport.syncActive
            ? 'cursor-ns-resize'
            : ''
        }`}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={activePage.id}
            ref={boardRef}
            initial={pageAnim.initial}
            animate={pageAnim.animate}
            exit={pageAnim.exit}
            transition={pageAnim.transition}
            onPointerDown={handleBoardPointerDown}
            onPointerMove={handleBoardPointerMove}
            onPointerUp={handleBoardPointerUp}
            onPointerCancel={handleBoardPointerUp}
            style={{ height: `${CANVAS_HEIGHT}px` }}
            className={`relative w-full overflow-hidden bg-[#FBF9F5] ${
              isAuthenticated ? 'presenter-grid' : ''
            } ${
              isAuthenticated && state.viewport.syncActive
                ? 'touch-none'
                : 'touch-pan-y'
            }`}
          >
            {elements.map((el) => (
              <CanvasElementRenderer
                key={el.id}
                element={el}
                isSelected={el.id === selectedId}
                isEditingText={el.id === editingTextId}
                isAuthenticated={isAuthenticated}
                isBeingDragged={draggingElementId === el.id}
                onPointerDown={(e) => {
                  if (!isAuthenticated || state.laser.active) return;
                  e.stopPropagation();
                  setSelectedId(el.id);
                  setDraggingElementId(el.id);
                  if (activePopover !== 'image-style') {
                    setActivePopover(null);
                  }
                  if (editingTextId && editingTextId !== el.id) {
                    setEditingTextId(null);
                  }
                  if (editingTextId === el.id) return;
                  dragInfoRef.current = {
                    mode: 'move-el',
                    elementId: el.id,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    origX: el.x,
                    origY: el.y,
                    origW: el.width,
                    origH: el.height,
                    origScrollTop: 0,
                  };
                  boardRef.current?.setPointerCapture(e.pointerId);
                }}
                onDoubleClick={() => {
                  if (!isAuthenticated) return;
                  if (el.type === 'text' || el.shapeVariant === 'callout') {
                    setSelectedId(el.id);
                    setEditingTextId(el.id);
                  } else if (el.type === 'image') {
                    setSelectedId(el.id);
                    setActivePopover('image-style');
                  }
                }}
                onTextChange={(nextText) =>
                  updateElement(el.id, { text: nextText }, false)
                }
                onTextBlur={() => {
                  setEditingTextId(null);
                  patchActivePage({ elements }, true);
                }}
                onResizePointerDown={(e) => {
                  if (!isAuthenticated) return;
                  setDraggingElementId(el.id);
                  dragInfoRef.current = {
                    mode: 'resize-el',
                    elementId: el.id,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    origX: el.x,
                    origY: el.y,
                    origW: el.width,
                    origH: el.height,
                    origScrollTop: 0,
                  };
                  boardRef.current?.setPointerCapture(e.pointerId);
                }}
              />
            ))}

            {/* Live Virtual Laser Pointer */}
            {state.laser.active && (
              <motion.div
                animate={{
                  left: `${state.laser.x}%`,
                  top: state.laser.y,
                }}
                transition={{
                  type: 'spring',
                  stiffness: 380,
                  damping: 32,
                  mass: 0.4,
                }}
                className="pointer-events-none absolute z-50 -translate-x-1/2 -translate-y-1/2"
                aria-hidden="true"
              >
                <span className="block h-7 w-7 rounded-full bg-red-600/25 blur-[2px]" />
                <span className="absolute top-1/2 left-1/2 block h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-600 ring-2 ring-white" />
              </motion.div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* UNAUTHENTICATED VIEW: Clean empty canvas with ONLY the Lock Button */}
      {!isAuthenticated && (
        <button
          type="button"
          onClick={onOpenLogin}
          aria-label="تسجيل دخول المقدم"
          title="تسجيل الدخول للتحكم"
          className="fixed right-5 bottom-5 z-50 flex h-12 w-12 items-center justify-center rounded-xl border border-stone-300 bg-white/95 text-stone-700 shadow-sm backdrop-blur-sm transition-colors hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-[#1E3A8A]"
        >
          <Lock className="h-5 w-5" />
        </button>
      )}

      {/* AUTHENTICATED PRESENTER CONTROLS */}
      {isAuthenticated && (
        <>
          <div className="fixed top-3 right-3 left-3 z-40 mx-auto flex max-w-6xl flex-col gap-2">
            {/* Primary Tools Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-stone-200 bg-white/95 p-2 shadow-sm backdrop-blur-md">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setActivePopover(null);
                    setShowImageModal(true);
                  }}
                  className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#172E6E]"
                >
                  <ImagePlus className="h-4 w-4" />
                  <span>رفع صورة</span>
                </button>

                <button
                  type="button"
                  onClick={addTextElement}
                  className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#FBF9F5] px-3 py-2 text-xs font-semibold text-[#1C1917] transition-colors hover:bg-stone-100"
                >
                  <Type className="h-4 w-4 text-[#1E3A8A]" />
                  <span>نص</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setActivePopover((prev) =>
                      prev === 'icons' ? null : 'icons'
                    )
                  }
                  className={`flex min-h-[42px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                    activePopover === 'icons'
                      ? 'bg-[#1E3A8A] text-white'
                      : 'bg-[#FBF9F5] text-[#1C1917] hover:bg-stone-100'
                  }`}
                >
                  <Smile className="h-4 w-4" />
                  <span>أيقونات</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setActivePopover((prev) =>
                      prev === 'shapes' ? null : 'shapes'
                    )
                  }
                  className={`flex min-h-[42px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                    activePopover === 'shapes'
                      ? 'bg-[#1E3A8A] text-white'
                      : 'bg-[#FBF9F5] text-[#1C1917] hover:bg-stone-100'
                  }`}
                >
                  <Shapes className="h-4 w-4" />
                  <span>أشكال</span>
                </button>

                <button
                  type="button"
                  onClick={() => addShapeElement('callout')}
                  className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#FBF9F5] px-3 py-2 text-xs font-semibold text-[#1C1917] transition-colors hover:bg-stone-100"
                >
                  <Square className="h-4 w-4 text-[#9A3412]" />
                  <span>بطاقة</span>
                </button>

                <button
                  type="button"
                  onClick={toggleSyncPageMovement}
                  className={`flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                    state.viewport.syncActive
                      ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                      : 'border-stone-200 bg-white text-[#1C1917] hover:bg-stone-100'
                  }`}
                >
                  <Hand className="h-4 w-4" />
                  <span>
                    {state.viewport.syncActive
                      ? 'تحريك الصفحة للجميع (مُفعّل)'
                      : 'تحريك الصفحة للجميع'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={toggleLaserMode}
                  className={`flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                    state.laser.active
                      ? 'border-red-600 bg-red-600 text-white'
                      : 'border-stone-200 bg-white text-[#1C1917] hover:bg-stone-100'
                  }`}
                >
                  <Crosshair className="h-4 w-4" />
                  <span>ليزر</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="hidden px-2 text-[11px] font-medium text-stone-500 lg:inline">
                  {syncStatusLabel}
                </span>

                {elements.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!confirmClear) {
                        setConfirmClear(true);
                        window.setTimeout(() => setConfirmClear(false), 3000);
                      } else {
                        patchActivePage({ elements: [] }, true);
                        setSelectedId(null);
                        setConfirmClear(false);
                      }
                    }}
                    className={`flex min-h-[42px] items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                      confirmClear
                        ? 'bg-red-600 text-white'
                        : 'bg-[#FBF9F5] text-stone-600 hover:bg-red-50 hover:text-red-700'
                    }`}
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>{confirmClear ? 'تأكيد المسح' : 'مسح الصفحة'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onSignOut}
                  title="قفل وإغلاق وضع التحكم"
                  className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
                >
                  <LogOut className="h-4 w-4" />
                  <span>قفل</span>
                </button>
              </div>
            </div>

            {/* Pages & Page Transitions Control Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-stone-200 bg-white/95 px-3 py-2 shadow-sm backdrop-blur-md">
              <div className="flex max-w-full flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePageIndex <= 0}
                  onClick={() => switchToPage(safePageIndex - 1)}
                  aria-label="الصفحة السابقة"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 bg-[#FBF9F5] text-stone-700 hover:bg-stone-100 disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>

                {pages.map((page, idx) => {
                  const isCurrent = idx === safePageIndex;
                  return (
                    <button
                      key={page.id}
                      type="button"
                      onClick={() => switchToPage(idx)}
                      className={`min-h-[36px] rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                        isCurrent
                          ? 'bg-[#1E3A8A] text-white'
                          : 'border border-stone-200 bg-[#FBF9F5] text-stone-700 hover:bg-stone-100'
                      }`}
                    >
                      {page.title}
                    </button>
                  );
                })}

                <button
                  type="button"
                  disabled={safePageIndex >= pages.length - 1}
                  onClick={() => switchToPage(safePageIndex + 1)}
                  aria-label="الصفحة التالية"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 bg-[#FBF9F5] text-stone-700 hover:bg-stone-100 disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={addNewPage}
                  className="flex min-h-[36px] items-center gap-1 rounded-lg border border-dashed border-[#1E3A8A]/50 bg-[#1E3A8A]/[0.05] px-3 py-1 text-xs font-semibold text-[#1E3A8A] hover:bg-[#1E3A8A]/10"
                >
                  <FilePlus2 className="h-3.5 w-3.5" />
                  <span>صفحة جديدة</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <label
                  htmlFor="page-transition-select"
                  className="text-[11px] font-semibold text-stone-500"
                >
                  ظهور الصفحة:
                </label>
                <select
                  id="page-transition-select"
                  value={activePage.transition || 'fade'}
                  onChange={(e) =>
                    patchActivePage({
                      transition: e.target.value as PageTransitionType,
                    })
                  }
                  className="min-h-[36px] rounded-lg border border-stone-300 bg-[#FBF9F5] px-2.5 text-xs font-semibold text-[#1C1917] focus:border-[#1E3A8A] focus:outline-none"
                >
                  {PAGE_TRANSITIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                {pages.length > 1 && (
                  <button
                    type="button"
                    onClick={deleteActivePage}
                    title="حذف الصفحة الحالية"
                    className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-50 text-red-700 hover:bg-red-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Icons Popover Picker */}
          {activePopover === 'icons' && (
            <div className="fixed top-32 right-4 left-4 z-40 mx-auto max-w-md rounded-2xl border border-stone-200 bg-white p-4 shadow-lg">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-xs font-semibold text-stone-600">
                  اختر أيقونة لإضافتها
                </h3>
                <button
                  type="button"
                  onClick={() => setActivePopover(null)}
                  className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-6 gap-2">
                {AVAILABLE_ICONS.map(({ name, label, Icon }) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => addIconElement(name)}
                    title={label}
                    className="flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl border border-stone-200 bg-[#FBF9F5] p-2 text-[#1E3A8A] hover:bg-stone-100"
                  >
                    <Icon className="h-5 w-5" />
                    <span className="truncate text-[10px] text-stone-600">
                      {label}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Shapes Popover Picker */}
          {activePopover === 'shapes' && (
            <div className="fixed top-32 right-4 left-4 z-40 mx-auto max-w-md rounded-2xl border border-stone-200 bg-white p-4 shadow-lg">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-xs font-semibold text-stone-600">
                  اختر شكلاً لإضافته
                </h3>
                <button
                  type="button"
                  onClick={() => setActivePopover(null)}
                  className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {SHAPE_OPTIONS.map((item) => (
                  <button
                    key={item.variant}
                    type="button"
                    onClick={() => addShapeElement(item.variant)}
                    className="min-h-[44px] rounded-xl border border-stone-200 bg-[#FBF9F5] px-3 py-2 text-xs font-semibold text-[#1C1917] hover:bg-stone-100"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Selected Image Shape & Style Popover */}
          {selectedElement &&
            selectedElement.type === 'image' &&
            activePopover === 'image-style' && (
              <div className="fixed right-3 bottom-20 left-3 z-40 mx-auto max-w-lg rounded-2xl border border-stone-200 bg-white p-4 shadow-xl">
                <div className="mb-3 flex items-center justify-between border-b border-stone-100 pb-2">
                  <span className="text-xs font-bold text-[#1C1917]">
                    شكل وإطار الصورة
                  </span>
                  <button
                    type="button"
                    onClick={() => setActivePopover(null)}
                    className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {IMAGE_SHAPES.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() =>
                        updateElement(selectedElement.id, {
                          imageShape: item.value,
                          imageBorderWidth: item.value === 'frame' ? 2 : 0,
                        })
                      }
                      className={`min-h-[38px] rounded-lg border px-2 text-xs font-semibold ${
                        (selectedElement.imageShape || 'rounded') === item.value
                          ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                          : 'border-stone-200 bg-[#FBF9F5] text-stone-700'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateElement(selectedElement.id, {
                        imageFit:
                          selectedElement.imageFit === 'contain'
                            ? 'cover'
                            : 'contain',
                      })
                    }
                    className="min-h-[38px] rounded-lg border border-stone-200 bg-[#FBF9F5] px-3 text-xs font-semibold text-stone-700 hover:bg-stone-100"
                  >
                    الملاءمة:{' '}
                    {selectedElement.imageFit === 'contain'
                      ? 'احتواء كامل'
                      : 'ملء الإطار'}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      updateElement(selectedElement.id, {
                        imageShadow: selectedElement.imageShadow === false,
                      })
                    }
                    className="min-h-[38px] rounded-lg border border-stone-200 bg-[#FBF9F5] px-3 text-xs font-semibold text-stone-700 hover:bg-stone-100"
                  >
                    الظل:{' '}
                    {selectedElement.imageShadow !== false ? 'مُفعّل' : 'بدون'}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      updateElement(selectedElement.id, {
                        rotation: ((selectedElement.rotation ?? 0) + 15) % 360,
                      })
                    }
                    className="flex min-h-[38px] items-center gap-1 rounded-lg border border-stone-200 bg-[#FBF9F5] px-3 text-xs font-semibold text-stone-700 hover:bg-stone-100"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    <span>تدوير ({selectedElement.rotation ?? 0}°)</span>
                  </button>
                </div>
              </div>
            )}

          {/* Selected Element Floating Inspector Bar */}
          {selectedElement && (
            <div className="fixed right-3 bottom-4 left-3 z-40 mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2 rounded-2xl border border-stone-200 bg-white/95 px-3 py-2.5 shadow-lg backdrop-blur-md">
              <div className="flex flex-wrap items-center gap-1.5">
                {selectedElement.type === 'image' && (
                  <button
                    type="button"
                    onClick={() =>
                      setActivePopover((prev) =>
                        prev === 'image-style' ? null : 'image-style'
                      )
                    }
                    className={`flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold ${
                      activePopover === 'image-style'
                        ? 'bg-[#9A3412] text-white'
                        : 'bg-[#1E3A8A] text-white'
                    }`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>شكل الصورة</span>
                  </button>
                )}

                {(selectedElement.type === 'text' ||
                  selectedElement.shapeVariant === 'callout') && (
                  <button
                    type="button"
                    onClick={() => setEditingTextId(selectedElement.id)}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>تعديل النص</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (selectedElement.type === 'text') {
                      updateElement(selectedElement.id, {
                        fontSize: Math.max(
                          14,
                          (selectedElement.fontSize || 28) - 4
                        ),
                      });
                    } else {
                      updateElement(selectedElement.id, {
                        width: Math.max(
                          40,
                          Math.round(selectedElement.width * 0.85)
                        ),
                        height: Math.max(
                          24,
                          Math.round(selectedElement.height * 0.85)
                        ),
                      });
                    }
                  }}
                  aria-label="تصغير"
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 bg-[#FBF9F5] text-stone-700 hover:bg-stone-100"
                >
                  <Minus className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (selectedElement.type === 'text') {
                      updateElement(selectedElement.id, {
                        fontSize: Math.min(
                          96,
                          (selectedElement.fontSize || 28) + 4
                        ),
                      });
                    } else {
                      const maxW = boardRef.current
                        ? boardRef.current.clientWidth - 20
                        : 800;
                      updateElement(selectedElement.id, {
                        width: Math.min(
                          maxW,
                          Math.round(selectedElement.width * 1.15)
                        ),
                        height: Math.min(
                          900,
                          Math.round(selectedElement.height * 1.15)
                        ),
                      });
                    }
                  }}
                  aria-label="تكبير"
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 bg-[#FBF9F5] text-stone-700 hover:bg-stone-100"
                >
                  <Plus className="h-4 w-4" />
                </button>

                {selectedElement.type !== 'image' && (
                  <div className="flex items-center gap-1.5 px-1">
                    {COLOR_PALETTE.map((swatch) => (
                      <button
                        key={swatch.value}
                        type="button"
                        title={swatch.label}
                        onClick={() =>
                          updateElement(selectedElement.id, {
                            color: swatch.value,
                            borderColor: swatch.value,
                            bgColor:
                              selectedElement.shapeVariant === 'callout'
                                ? '#FFFFFF'
                                : swatch.bg,
                          })
                        }
                        className={`h-7 w-7 rounded-full border-2 transition-transform ${
                          selectedElement.color === swatch.value
                            ? 'scale-110 border-stone-900'
                            : 'border-white shadow-sm'
                        }`}
                        style={{ backgroundColor: swatch.value }}
                      />
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={duplicateSelectedElement}
                  title="تكرار"
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 bg-[#FBF9F5] text-stone-700 hover:bg-stone-100"
                >
                  <Copy className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateElement(selectedElement.id, {
                      zIndex: getNextZIndex(),
                    })
                  }
                  title="إحضار للأمام"
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 bg-[#FBF9F5] text-stone-700 hover:bg-stone-100"
                >
                  <Layers className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={deleteSelectedElement}
                  title="حذف"
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-50 text-red-700 hover:bg-red-100"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {/* Immediate Image Upload Modal */}
          {showImageModal && (
            <ImageModal
              onClose={() => setShowImageModal(false)}
              onAddImage={handleAddUploadedImage}
            />
          )}
        </>
      )}
    </div>
  );
};
