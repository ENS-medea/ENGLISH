import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crosshair,
  Edit3,
  FileText,
  FolderKanban,
  FolderPlus,
  Hand,
  ImagePlus,
  Layers,
  Lock,
  LogOut,
  Minus,
  Monitor,
  Plus,
  RotateCw,
  Save,
  Shapes,
  SlidersHorizontal,
  Smile,
  Square,
  Trash2,
  Type,
  Unlock,
  VideoOff,
  X,
} from 'lucide-react';
import {
  getInstantMediaUrl,
  isMediaDecoded,
  markMediaDecoded,
  useCachedImageSrc,
} from '../services/mediaCacheService';
import {
  CANVAS_HEIGHT,
  DEFAULT_PAGE,
  DESIGN_WIDTH,
  SCREEN_HEIGHT,
} from '../services/syncService';
import {
  CanvasElement,
  CanvasPage,
  CanvasState,
  ImageShapeMask,
  LiveSignalState,
  PageTransitionType,
  ProjectSlide,
  ShapeVariant,
  SyncTransportMode,
} from '../types/presentation';
import {
  AVAILABLE_ICONS,
  CanvasElementRenderer,
  ResizeHandleType,
} from './CanvasElementRenderer';
import {
  GestureStatusBanner,
  HandGestureController,
} from './HandGestureController';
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
  onPatchSignal: (
    partial: Partial<Omit<LiveSignalState, 'updatedAt'>>,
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
        initial: { opacity: 0, y: 24 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: -18 },
        transition: { duration: 0.14, ease: [0.2, 0.8, 0.2, 1] as const },
      };
    case 'slide-left':
      return {
        initial: { opacity: 0, x: 32 },
        animate: { opacity: 1, x: 0 },
        exit: { opacity: 0, x: -32 },
        transition: { duration: 0.14, ease: [0.2, 0.8, 0.2, 1] as const },
      };
    case 'slide-right':
      return {
        initial: { opacity: 0, x: -32 },
        animate: { opacity: 1, x: 0 },
        exit: { opacity: 0, x: 32 },
        transition: { duration: 0.14, ease: [0.2, 0.8, 0.2, 1] as const },
      };
    case 'zoom':
      return {
        initial: { opacity: 0, scale: 0.96 },
        animate: { opacity: 1, scale: 1 },
        exit: { opacity: 0, scale: 1.02 },
        transition: { duration: 0.14, ease: [0.2, 0.8, 0.2, 1] as const },
      };
    case 'flip':
      return {
        initial: { opacity: 0, rotateY: 10, scale: 0.98 },
        animate: { opacity: 1, rotateY: 0, scale: 1 },
        exit: { opacity: 0, rotateY: -10, scale: 0.98 },
        transition: { duration: 0.16, ease: [0.2, 0.8, 0.2, 1] as const },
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
        transition: { duration: 0.12, ease: [0.2, 0.8, 0.2, 1] as const },
      };
  }
}

function useInstantDecodedSlideSrc(targetUrl?: string): string | undefined {
  const [displayedSrc, setDisplayedSrc] = useState<string | undefined>(
    targetUrl
  );

  useEffect(() => {
    if (!targetUrl) {
      setDisplayedSrc(undefined);
      return;
    }

    if (isMediaDecoded(targetUrl)) {
      setDisplayedSrc(targetUrl);
      return;
    }

    let cancelled = false;
    const loader = new Image();
    loader.decoding = 'sync';
    loader.referrerPolicy = 'no-referrer';
    loader.src = targetUrl;

    const commitReady = () => {
      if (cancelled) return;
      markMediaDecoded(targetUrl);
      setDisplayedSrc(targetUrl);
    };

    if (typeof loader.decode === 'function') {
      loader
        .decode()
        .then(commitReady)
        .catch(() => {
          if (cancelled) return;
          if (loader.complete && loader.naturalWidth > 0) {
            commitReady();
          } else {
            loader.onload = commitReady;
            loader.onerror = () => {
              if (!cancelled) setDisplayedSrc(targetUrl);
            };
          }
        });
    } else if (loader.complete && loader.naturalWidth > 0) {
      commitReady();
    } else {
      loader.onload = commitReady;
      loader.onerror = () => {
        if (!cancelled) setDisplayedSrc(targetUrl);
      };
    }

    return () => {
      cancelled = true;
    };
  }, [targetUrl]);

  if (!targetUrl) return undefined;
  if (isMediaDecoded(targetUrl)) return targetUrl;
  return displayedSrc || targetUrl;
}

export const SharedCanvasBoard: React.FC<SharedCanvasBoardProps> = ({
  state,
  isAuthenticated,
  transportMode,
  connected,
  onPatchState,
  onPatchSignal,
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
  const saveTimerRef = useRef<number | null>(null);

  const [viewportSize, setViewportSize] = useState<{
    width: number;
    height: number;
  }>(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : DESIGN_WIDTH,
    height: typeof window !== 'undefined' ? window.innerHeight : SCREEN_HEIGHT,
  }));

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draggingElementId, setDraggingElementId] = useState<string | null>(
    null
  );
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [showWordEditor, setShowWordEditor] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [activePopover, setActivePopover] = useState<
    'icons' | 'shapes' | 'image-style' | null
  >(null);
  const [showImageModal, setShowImageModal] = useState(false);
  const [imageModalInitialMode, setImageModalInitialMode] = useState<
    'slides' | 'overlay'
  >('slides');
  const [showCameraGesture, setShowCameraGesture] = useState(false);
  const [gestureBanner, setGestureBanner] =
    useState<GestureStatusBanner | null>(null);
  const [cameraStreamPromise, setCameraStreamPromise] =
    useState<Promise<MediaStream> | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const handleToggleCameraGesture = () => {
    if (showCameraGesture) {
      setShowCameraGesture(false);
      setCameraStreamPromise(null);
      setGestureBanner(null);
      return;
    }

    if (
      typeof navigator !== 'undefined' &&
      navigator.mediaDevices &&
      navigator.mediaDevices.getUserMedia
    ) {
      const streamPromise = navigator.mediaDevices
        .getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 320 },
            height: { ideal: 240 },
            frameRate: { ideal: 30 },
          },
          audio: false,
        })
        .catch((err: unknown) => {
          if (
            err instanceof Error &&
            (err.name === 'OverconstrainedError' ||
              err.name === 'ConstraintNotSatisfiedError')
          ) {
            return navigator.mediaDevices.getUserMedia({
              video: true,
              audio: false,
            });
          }
          throw err;
        });
      setCameraStreamPromise(streamPromise);
    } else {
      setCameraStreamPromise(null);
    }
    setShowCameraGesture(true);
  };

  const dragInfoRef = useRef<{
    mode: 'move-el' | 'resize-el' | 'pan-page' | 'laser';
    elementId?: string;
    elementType?: CanvasElement['type'];
    resizeHandle?: ResizeHandleType;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    origFontSize: number;
    origScrollTop: number;
  } | null>(null);

  const pages = state.pages.length > 0 ? state.pages : [DEFAULT_PAGE];
  const safePageIndex = Math.max(
    0,
    Math.min(pages.length - 1, state.currentPageIndex)
  );
  const activePage: CanvasPage = pages[safePageIndex];
  const slides = activePage.slides || [];
  const safeSlideIndex =
    slides.length > 0
      ? Math.max(0, Math.min(slides.length - 1, activePage.currentSlideIndex ?? 0))
      : 0;
  const activeSlide: ProjectSlide | null =
    slides.length > 0 ? slides[safeSlideIndex] : null;
  const cachedActiveSlideUrl = useCachedImageSrc(activeSlide?.imageUrl);
  const targetSlideSrc = activeSlide
    ? cachedActiveSlideUrl || activeSlide.imageUrl
    : undefined;
  const displayedSlideSrc = useInstantDecodedSlideSrc(targetSlideSrc);
  const elements = activeSlide ? activeSlide.elements : activePage.elements;

  const logicalStageHeight = activeSlide ? SCREEN_HEIGHT : CANVAS_HEIGHT;

  const latestElementsRef = useRef<CanvasElement[]>(elements);
  latestElementsRef.current = elements;

  const selectedElement =
    elements.find((el) => el.id === selectedId) ?? null;

  const bodyText = activePage.bodyText ?? '';
  const bodyFontSize = activePage.bodyFontSize ?? 32;
  const bodyColor = activePage.bodyColor ?? '#1C1917';
  const bodyAlign = activePage.bodyAlign ?? 'right';
  const bodyBold = Boolean(activePage.bodyBold);
  const bodyLocked = Boolean(activePage.bodyLocked);

  const isAllLocked = activeSlide
    ? elements.length > 0 && elements.every((el) => Boolean(el.locked))
    : bodyLocked && elements.every((el) => Boolean(el.locked));

  const selectedSlideIndices = slides
    .map((s, idx) => (s.selected ? idx : -1))
    .filter((idx) => idx !== -1);

  const hasPrevSelectedSlide = slides.some(
    (s, idx) => s.selected && idx < safeSlideIndex
  );
  const hasNextSelectedSlide = slides.some(
    (s, idx) => s.selected && idx > safeSlideIndex
  );
  const hasActiveSlide = Boolean(activeSlide);

  useEffect(() => {
    const el = viewportRef.current;

    const updateSize = () => {
      if (!el) {
        setViewportSize({
          width: window.innerWidth,
          height: window.innerHeight,
        });
        return;
      }
      const cs = window.getComputedStyle(el);
      const padX =
        (parseFloat(cs.paddingLeft || '0') || 0) +
        (parseFloat(cs.paddingRight || '0') || 0);
      const innerWidth = Math.max(
        0,
        (el.clientWidth || window.innerWidth) - padX
      );
      setViewportSize({
        width: innerWidth || window.innerWidth,
        height: el.clientHeight || window.innerHeight,
      });
    };

    updateSize();
    const observer = el ? new ResizeObserver(updateSize) : null;
    if (observer && el) {
      observer.observe(el);
    }
    window.addEventListener('resize', updateSize);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, [isAuthenticated, hasActiveSlide]);

  const frameHorizontalChrome = isAuthenticated
    ? viewportSize.width < 640
      ? 4
      : 12
    : 0;

  const targetFrameWidth = isAuthenticated
    ? Math.min(
        DESIGN_WIDTH,
        Math.max(220, Math.floor(viewportSize.width - frameHorizontalChrome))
      )
    : Math.max(220, Math.floor(viewportSize.width));

  const stageScale = targetFrameWidth / DESIGN_WIDTH;
  const scaledWidth = Math.round(DESIGN_WIDTH * stageScale);
  const scaledHeight = Math.round(logicalStageHeight * stageScale);
  const scaledFirstScreenHeight = Math.round(SCREEN_HEIGHT * stageScale);

  const scrollBottomSpacer = activeSlide
    ? isAuthenticated
      ? 110
      : 0
    : Math.max(
        isAuthenticated ? 140 : 0,
        Math.round(
          viewportSize.height -
            scaledFirstScreenHeight -
            (isAuthenticated ? 36 : 0)
        )
      );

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
  }, [
    state.viewport.scrollRatio,
    state.viewport.syncActive,
    isAuthenticated,
    stageScale,
  ]);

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
    onPatchSignal(
      {
        viewport: {
          ...state.viewport,
          scrollRatio,
        },
      },
      false
    );

    scrollBroadcastTimerRef.current = window.setTimeout(() => {
      onPatchSignal(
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

  const patchActiveElements = (
    nextElements: CanvasElement[],
    immediate = true
  ) => {
    latestElementsRef.current = nextElements;
    if (activeSlide) {
      const nextSlides = slides.map((s, idx) =>
        idx === safeSlideIndex ? { ...s, elements: nextElements } : s
      );
      patchActivePage({ slides: nextSlides }, immediate);
    } else {
      patchActivePage({ elements: nextElements }, immediate);
    }
  };

  const handleExplicitSave = () => {
    onPatchState({ pages }, true);
    setSavedNotice(true);
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      setSavedNotice(false);
    }, 2200);
  };

  const handleToggleLockAll = () => {
    if (!isAllLocked) {
      const nextElements = latestElementsRef.current.map((el) => ({
        ...el,
        locked: true,
      }));
      latestElementsRef.current = nextElements;

      if (activeSlide) {
        const nextSlides = slides.map((s, idx) =>
          idx === safeSlideIndex ? { ...s, elements: nextElements } : s
        );
        patchActivePage({ slides: nextSlides }, true);
      } else {
        patchActivePage({ elements: nextElements, bodyLocked: true }, true);
      }
      setEditingTextId(null);
      setShowWordEditor(false);
    } else if (!activeSlide && bodyLocked) {
      patchActivePage({ bodyLocked: false }, true);
    }
  };

  // Project Management (مشروع 1، مشروع 2...)
  const addNewProject = () => {
    const nextIndex = pages.length;
    const newProject: CanvasPage = {
      id: `project_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      title: `مشروع ${nextIndex + 1}`,
      transition: activePage.transition || 'slide-left',
      elements: [],
      slides: [],
      currentSlideIndex: 0,
      bodyText: '',
      bodyFontSize: 32,
      bodyColor: '#1C1917',
      bodyAlign: 'right',
      bodyBold: false,
      bodyLocked: false,
    };
    onPatchState(
      {
        pages: [...pages, newProject],
        currentPageIndex: nextIndex,
        viewport: { ...state.viewport, scrollRatio: 0 },
      },
      true
    );
    setSelectedId(null);
    setEditingTextId(null);
    setShowWordEditor(false);
    setActivePopover(null);
    if (viewportRef.current) {
      viewportRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const switchToProject = (index: number, scrollToTop = true) => {
    const clamped = Math.max(0, Math.min(pages.length - 1, index));
    onPatchSignal(
      {
        currentPageIndex: clamped,
        viewport: { ...state.viewport, scrollRatio: 0 },
      },
      true
    );
    setSelectedId(null);
    setEditingTextId(null);
    setShowWordEditor(false);
    setActivePopover(null);
    if (scrollToTop && viewportRef.current) {
      viewportRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const deleteActiveProject = () => {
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
    setShowWordEditor(false);
    setActivePopover(null);
  };

  // Project Slide Management & Presentation Signal-Only Advance
  const handleAddSlides = (urls: string[]) => {
    if (urls.length === 0) return;
    const newSlides: ProjectSlide[] = urls.map((url, idx) => ({
      id: `slide_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
      imageUrl: url,
      selected: true,
      fit: 'contain',
      elements: [],
    }));
    const firstAddedIndex = slides.length;
    patchActivePage(
      {
        slides: [...slides, ...newSlides],
        currentSlideIndex: firstAddedIndex,
      },
      true
    );
    setSelectedId(null);
    setEditingTextId(null);
    setShowWordEditor(false);
  };

  const goToSlide = (index: number) => {
    if (slides.length === 0) return;
    const clamped = Math.max(0, Math.min(slides.length - 1, index));
    // Transmit ONLY the lightweight slide-index signal (images already cached locally)
    onPatchSignal(
      {
        currentPageIndex: safePageIndex,
        slideIndices: {
          [activePage.id]: clamped,
        },
      },
      true
    );
    setSelectedId(null);
    setEditingTextId(null);
    setActivePopover(null);
  };

  const advanceToNextSelectedSlide = () => {
    if (slides.length === 0) return;
    const nextIdx = slides.findIndex(
      (s, idx) => s.selected && idx > safeSlideIndex
    );
    if (nextIdx !== -1) {
      goToSlide(nextIdx);
    }
  };

  const goToPrevSelectedSlide = () => {
    if (slides.length === 0) return;
    for (let i = safeSlideIndex - 1; i >= 0; i--) {
      if (slides[i].selected) {
        goToSlide(i);
        return;
      }
    }
  };

  const toggleSlideSelected = (index: number) => {
    const nextSlides = slides.map((s, idx) =>
      idx === index ? { ...s, selected: !s.selected } : s
    );
    patchActivePage({ slides: nextSlides }, true);
  };

  const selectAllSlides = () => {
    const nextSlides = slides.map((s) => ({ ...s, selected: true }));
    patchActivePage({ slides: nextSlides }, true);
  };

  const deleteSlideAt = (index: number) => {
    const nextSlides = slides.filter((_, idx) => idx !== index);
    const nextIndex =
      nextSlides.length === 0
        ? 0
        : Math.max(0, Math.min(nextSlides.length - 1, safeSlideIndex));
    patchActivePage(
      { slides: nextSlides, currentSlideIndex: nextIndex },
      true
    );
    setSelectedId(null);
  };

  const moveSlideOrder = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= slides.length) return;
    const nextSlides = [...slides];
    const [moved] = nextSlides.splice(index, 1);
    nextSlides.splice(target, 0, moved);
    const nextIndex =
      safeSlideIndex === index
        ? target
        : safeSlideIndex === target
          ? index
          : safeSlideIndex;
    patchActivePage(
      { slides: nextSlides, currentSlideIndex: nextIndex },
      true
    );
  };

  // Keyboard arrow / Space signal in presenter mode (when not editing text or modal)
  useEffect(() => {
    if (!isAuthenticated || editingTextId || showWordEditor || showImageModal)
      return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (slides.length === 0) return;

      if (e.key === 'ArrowLeft' || e.key === ' ') {
        e.preventDefault();
        advanceToNextSelectedSlide();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToPrevSelectedSlide();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const getNextZIndex = () =>
    latestElementsRef.current.reduce((max, el) => Math.max(max, el.zIndex), 0) +
    1;

  const getSpawnPosition = (h: number) => {
    const container = viewportRef.current;
    const logicalTop =
      !activeSlide && container
        ? container.scrollTop / Math.max(0.1, stageScale)
        : 0;
    const cy = logicalTop + SCREEN_HEIGHT / 2;
    const jitterX = (latestElementsRef.current.length % 3) * 5 - 5;
    const jitterY = (latestElementsRef.current.length % 4) * 24 - 36;
    return {
      x: Math.max(15, Math.min(85, 50 + jitterX)),
      y: Math.round(
        Math.max(
          40,
          Math.min(logicalStageHeight - h - 40, cy - h / 2 + jitterY)
        )
      ),
    };
  };

  const addTextElement = () => {
    const w = 520;
    const h = 110;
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
      fontSize: 44,
      fontWeight: 'bold',
      textAlign: 'center',
      color: '#1C1917',
      zIndex: getNextZIndex(),
      locked: false,
    };
    patchActiveElements([...latestElementsRef.current, nextEl], true);
    setSelectedId(id);
    setEditingTextId(id);
    setShowWordEditor(false);
    setActivePopover(null);
  };

  const addIconElement = (iconName: string) => {
    const w = 130;
    const h = 130;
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
      locked: false,
    };
    patchActiveElements([...latestElementsRef.current, nextEl], true);
    setSelectedId(id);
    setEditingTextId(null);
    setShowWordEditor(false);
    setActivePopover(null);
  };

  const addShapeElement = (variant: ShapeVariant) => {
    const isLine =
      variant === 'line' || variant === 'arrow-left' || variant === 'arrow-right';
    const isCallout = variant === 'callout';
    const w = isCallout ? 460 : isLine ? 340 : 240;
    const h = variant === 'line' ? 32 : isLine ? 84 : isCallout ? 180 : 180;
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
      fontSize: isCallout ? 28 : undefined,
      fontWeight: isCallout ? 'bold' : undefined,
      textAlign: isCallout ? 'center' : undefined,
      zIndex: getNextZIndex(),
      locked: false,
    };
    patchActiveElements([...latestElementsRef.current, nextEl], true);
    setSelectedId(id);
    setEditingTextId(isCallout ? id : null);
    setShowWordEditor(false);
    setActivePopover(null);
  };

  const handleAddOverlayImage = (payload: {
    url: string;
    shape: ImageShapeMask;
  }) => {
    const isSquare = payload.shape === 'circle' || payload.shape === 'diamond';
    const w = isSquare ? 320 : 440;
    const h = isSquare ? 320 : 300;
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
      imageFit: 'contain',
      imageShape: payload.shape,
      imageBorderColor: '#FFFFFF',
      imageBorderWidth: payload.shape === 'frame' ? 3 : 0,
      imageShadow: true,
      rotation: 0,
      color: '#1C1917',
      zIndex: getNextZIndex(),
      locked: false,
    };
    patchActiveElements([...latestElementsRef.current, nextEl], true);
    setSelectedId(id);
    setShowWordEditor(false);
    setActivePopover(null);
  };

  const updateElement = (
    id: string,
    patch: Partial<CanvasElement>,
    immediate = true
  ) => {
    const target = latestElementsRef.current.find((item) => item.id === id);
    if (!target) return;
    if (target.locked && patch.locked !== false) {
      return;
    }
    const next = latestElementsRef.current.map((el) =>
      el.id === id ? { ...el, ...patch } : el
    );
    patchActiveElements(next, immediate);
  };

  const toggleElementLock = (id: string) => {
    const target = latestElementsRef.current.find((item) => item.id === id);
    if (!target) return;
    const nextLocked = !target.locked;
    const next = latestElementsRef.current.map((el) =>
      el.id === id ? { ...el, locked: nextLocked } : el
    );
    patchActiveElements(next, true);
    if (nextLocked) {
      if (editingTextId === id) setEditingTextId(null);
      if (draggingElementId === id) setDraggingElementId(null);
      if (activePopover === 'image-style' && selectedId === id) {
        setActivePopover(null);
      }
    }
  };

  const scaleElementUniformly = (
    el: CanvasElement,
    nextFontSizeOrWidth: number,
    immediate: boolean
  ) => {
    if (el.locked) return;
    if (el.type === 'text') {
      const prevFont = Math.max(12, el.fontSize || 42);
      const clampedFont = Math.round(
        Math.max(16, Math.min(140, nextFontSizeOrWidth))
      );
      const ratio = clampedFont / prevFont;
      const nextW = Math.round(
        Math.max(140, Math.min(DESIGN_WIDTH - 20, el.width * ratio))
      );
      const nextH = Math.round(
        Math.max(56, Math.min(640, el.height * ratio))
      );
      updateElement(
        el.id,
        { fontSize: clampedFont, width: nextW, height: nextH },
        immediate
      );
      return;
    }

    const aspect = el.height / Math.max(1, el.width);
    const nextW = Math.round(
      Math.max(48, Math.min(DESIGN_WIDTH - 20, nextFontSizeOrWidth))
    );
    const nextH = Math.round(Math.max(24, Math.min(1100, nextW * aspect)));
    updateElement(el.id, { width: nextW, height: nextH }, immediate);
  };

  const deleteSelectedElement = () => {
    if (!selectedElement || selectedElement.locked) return;
    const next = latestElementsRef.current.filter(
      (el) => el.id !== selectedElement.id
    );
    patchActiveElements(next, true);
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
      locked: false,
      x: Math.min(92, selectedElement.x + 4),
      y: Math.min(
        logicalStageHeight - selectedElement.height,
        selectedElement.y + 40
      ),
      zIndex: getNextZIndex(),
    };
    patchActiveElements([...latestElementsRef.current, clone], true);
    setSelectedId(id);
  };

  const toggleSyncPageMovement = () => {
    const nextActive = !state.viewport.syncActive;
    onPatchSignal(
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
    onPatchSignal(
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
      const ly = Math.max(
        0,
        Math.min(
          logicalStageHeight,
          ((e.clientY - rect.top) / Math.max(1, rect.height)) *
            logicalStageHeight
        )
      );
      dragInfoRef.current = {
        mode: 'laser',
        startClientX: e.clientX,
        startClientY: e.clientY,
        origX: lxPct,
        origY: ly,
        origW: 0,
        origH: 0,
        origFontSize: 42,
        origScrollTop: 0,
      };
      (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
      onPatchSignal(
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
        origFontSize: 42,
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
      const ly = Math.max(
        0,
        Math.min(
          logicalStageHeight,
          ((clientY - rect.top) / Math.max(1, rect.height)) *
            logicalStageHeight
        )
      );
      scheduleSmoothUpdate(() => {
        onPatchSignal(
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
        onPatchSignal(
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
      const rect = boardRef.current.getBoundingClientRect();
      const dxPct = ((clientX - drag.startClientX) / Math.max(1, rect.width)) * 100;
      const dy = (clientY - drag.startClientY) / Math.max(0.1, stageScale);
      const nextX = Number(Math.max(4, Math.min(96, drag.origX + dxPct)).toFixed(2));
      const nextY = Math.round(
        Math.max(0, Math.min(logicalStageHeight - drag.origH, drag.origY + dy))
      );
      scheduleSmoothUpdate(() => {
        updateElement(drag.elementId!, { x: nextX, y: nextY }, false);
      });
      return;
    }

    if (drag.mode === 'resize-el' && drag.elementId) {
      const dx = (clientX - drag.startClientX) / Math.max(0.1, stageScale);
      const dy = (clientY - drag.startClientY) / Math.max(0.1, stageScale);
      const handle = drag.resizeHandle || 'br';

      if (handle === 'l' || handle === 'r') {
        const sx = handle === 'r' ? 1 : -1;
        const nextW = Math.round(
          Math.max(60, Math.min(DESIGN_WIDTH - 20, drag.origW + sx * dx * 2))
        );
        scheduleSmoothUpdate(() => {
          updateElement(drag.elementId!, { width: nextW }, false);
        });
        return;
      }

      const sx = handle === 'tr' || handle === 'br' ? 1 : -1;
      const sy = handle === 'bl' || handle === 'br' ? 1 : -1;
      const rawW = drag.origW + sx * dx * 2;
      const rawH = drag.origH + sy * dy;

      if (drag.elementType === 'shape') {
        const nextW = Math.round(
          Math.max(40, Math.min(DESIGN_WIDTH - 20, rawW))
        );
        const nextH = Math.round(Math.max(24, Math.min(700, rawH)));
        const nextY =
          sy === -1
            ? Math.round(
                Math.max(
                  0,
                  Math.min(
                    drag.origY + drag.origH - 24,
                    drag.origY + (drag.origH - nextH)
                  )
                )
              )
            : drag.origY;
        scheduleSmoothUpdate(() => {
          updateElement(
            drag.elementId!,
            { width: nextW, height: nextH, y: nextY },
            false
          );
        });
        return;
      }

      const scaleW = rawW / Math.max(1, drag.origW);
      const scaleH = rawH / Math.max(1, drag.origH);
      const factor = Math.max(0.3, Math.min(4, (scaleW + scaleH) / 2));

      const nextW = Math.round(
        Math.max(44, Math.min(DESIGN_WIDTH - 20, drag.origW * factor))
      );
      const appliedFactor = nextW / Math.max(1, drag.origW);
      const nextH = Math.round(
        Math.max(28, Math.min(700, drag.origH * appliedFactor))
      );
      const nextY =
        sy === -1
          ? Math.round(
              Math.max(
                0,
                Math.min(
                  drag.origY + drag.origH - 28,
                  drag.origY + (drag.origH - nextH)
                )
              )
            )
          : drag.origY;

      const patch: Partial<CanvasElement> = {
        width: nextW,
        height: nextH,
        y: nextY,
      };
      if (drag.elementType === 'text') {
        patch.fontSize = Math.round(
          Math.max(16, Math.min(140, drag.origFontSize * appliedFactor))
        );
      }

      scheduleSmoothUpdate(() => {
        updateElement(drag.elementId!, patch, false);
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
      onPatchSignal(
        {
          viewport: {
            scrollRatio: computeScrollRatio(),
            syncActive: state.viewport.syncActive,
          },
        },
        true
      );
    } else if (mode === 'move-el' || mode === 'resize-el') {
      patchActiveElements(latestElementsRef.current, true);
    } else if (mode === 'laser') {
      onPatchSignal({ laser: state.laser }, true);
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
  const transitionKey = `${activePage.id}:blank`;

  const renderStageContents = () => (
    <>
      {/* Full 100% Slide Image inside the Computer Screen Frame (Zero Cropping, Instant Swap) */}
      {activeSlide && displayedSlideSrc && (
        <img
          src={displayedSlideSrc}
          alt="شريحة العرض"
          referrerPolicy="no-referrer"
          draggable={false}
          decoding="sync"
          style={{
            objectFit: 'contain',
            maxWidth: '100%',
            maxHeight: '100%',
          }}
          className="pointer-events-none block h-full w-full max-h-full max-w-full object-contain select-none"
        />
      )}

          {/* Direct Word-Style White Sheet Body Layer (when no full-screen slide covers it) */}
          {!activeSlide && (
            <div
              dir="rtl"
              onClick={(e) => {
                if (
                  !isAuthenticated ||
                  state.laser.active ||
                  state.viewport.syncActive
                ) {
                  return;
                }
                e.stopPropagation();
                setSelectedId(null);
                setShowWordEditor(true);
              }}
              className={`absolute inset-0 z-0 box-border max-w-full overflow-hidden px-12 py-10 ${
                isAuthenticated && !bodyLocked ? 'cursor-text' : ''
              }`}
            >
              {bodyText ? (
                <div
                  className="box-border w-full max-w-full whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed"
                  style={{
                    fontSize: `${bodyFontSize}px`,
                    color: bodyColor,
                    textAlign: bodyAlign,
                    fontWeight: bodyBold ? 'bold' : 'normal',
                  }}
                >
                  {bodyText}
                </div>
              ) : isAuthenticated ? (
                <p className="box-border w-full max-w-full select-none text-[32px] leading-relaxed break-words [overflow-wrap:anywhere] text-stone-400">
                  ورقة بيضاء للكتابة والتصميم — اضغط هنا للكتابة مثل ورقة وورد، أو أضف نصوصاً وصوراً وأشكالاً من الأعلى…
                </p>
              ) : null}
            </div>
          )}

          {/* Clean Rectangular Computer Screen Boundary (1280 x 720) in Presenter Mode */}
          {isAuthenticated && (
            <div
              className="pointer-events-none absolute inset-0 z-10"
              aria-hidden="true"
            >
              {!activeSlide && (
                <div
                  style={{ top: `${SCREEN_HEIGHT}px` }}
                  className="pointer-events-none absolute right-0 bottom-0 left-0 border-t border-dashed border-stone-300"
                />
              )}

              <div
                style={{
                  width: `${DESIGN_WIDTH}px`,
                  height: `${SCREEN_HEIGHT}px`,
                }}
                className="box-border absolute top-0 left-0 border-[5px] border-[#1E3A8A]/85"
              />
            </div>
          )}

          {elements.map((el) => (
            <CanvasElementRenderer
              key={el.id}
              element={el}
              stageScale={stageScale}
              isSelected={el.id === selectedId}
              isEditingText={el.id === editingTextId}
              isAuthenticated={isAuthenticated}
              isBeingDragged={draggingElementId === el.id}
              onPointerDown={(e) => {
                if (!isAuthenticated || state.laser.active) return;
                e.stopPropagation();
                setShowWordEditor(false);
                setSelectedId(el.id);
                if (activePopover !== 'image-style') {
                  setActivePopover(null);
                }
                if (editingTextId && editingTextId !== el.id) {
                  setEditingTextId(null);
                }
                if (el.locked || editingTextId === el.id) return;
                setDraggingElementId(el.id);
                dragInfoRef.current = {
                  mode: 'move-el',
                  elementId: el.id,
                  elementType: el.type,
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  origX: el.x,
                  origY: el.y,
                  origW: el.width,
                  origH: el.height,
                  origFontSize: el.fontSize || 42,
                  origScrollTop: 0,
                };
                boardRef.current?.setPointerCapture(e.pointerId);
              }}
              onDoubleClick={() => {
                if (!isAuthenticated || el.locked) return;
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
                patchActiveElements(latestElementsRef.current, true);
              }}
              onToggleLock={() => toggleElementLock(el.id)}
              onResizePointerDown={(e, handle) => {
                if (!isAuthenticated || el.locked) return;
                setDraggingElementId(el.id);
                dragInfoRef.current = {
                  mode: 'resize-el',
                  elementId: el.id,
                  elementType: el.type,
                  resizeHandle: handle,
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  origX: el.x,
                  origY: el.y,
                  origW: el.width,
                  origH: el.height,
                  origFontSize: el.fontSize || 42,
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
              <span className="block h-12 w-12 rounded-full bg-red-600/25 blur-[3px]" />
              <span className="absolute top-1/2 left-1/2 block h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-600 ring-2 ring-white" />
            </motion.div>
          )}
    </>
  );

  const renderScaledStage = () => (
    <div
      dir="ltr"
      style={{
        width: `${scaledWidth}px`,
        maxWidth: '100%',
        height: `${scaledHeight}px`,
        contain: 'layout style',
      }}
      className="relative box-border max-w-full overflow-hidden bg-white"
    >
      {activeSlide ? (
        <div
          key="instant-slide-stage"
          ref={boardRef}
          onPointerDown={handleBoardPointerDown}
          onPointerMove={handleBoardPointerMove}
          onPointerUp={handleBoardPointerUp}
          onPointerCancel={handleBoardPointerUp}
          style={{
            width: `${DESIGN_WIDTH}px`,
            height: `${logicalStageHeight}px`,
            transform: `scale(${stageScale})`,
            transformOrigin: 'top left',
          }}
          className={`absolute top-0 left-0 flex items-center justify-center overflow-hidden bg-white ${
            isAuthenticated && state.viewport.syncActive
              ? 'touch-none'
              : 'touch-pan-y'
          }`}
        >
          {renderStageContents()}
        </div>
      ) : (
        <AnimatePresence initial={false}>
          <motion.div
            key={transitionKey}
            ref={boardRef}
            initial={pageAnim.initial}
            animate={pageAnim.animate}
            exit={pageAnim.exit}
            transition={pageAnim.transition}
            onPointerDown={handleBoardPointerDown}
            onPointerMove={handleBoardPointerMove}
            onPointerUp={handleBoardPointerUp}
            onPointerCancel={handleBoardPointerUp}
            style={{
              width: `${DESIGN_WIDTH}px`,
              height: `${logicalStageHeight}px`,
              transform: `scale(${stageScale})`,
              transformOrigin: 'top left',
            }}
            className={`absolute top-0 left-0 flex items-center justify-center overflow-hidden bg-white ${
              isAuthenticated && state.viewport.syncActive
                ? 'touch-none'
                : 'touch-pan-y'
            }`}
          >
            {renderStageContents()}
          </motion.div>
        </AnimatePresence>
      )}
    </div>
  );

  // UNAUTHENTICATED MAIN DISPLAY VIEW: Full 100% centered uncropped image (instant zero-flash swap) or Word sheet + Lock button
  if (!isAuthenticated) {
    if (activeSlide) {
      return (
        <div className="relative box-border flex h-screen w-full max-w-full items-center justify-center overflow-hidden bg-white text-[#1C1917] supports-[height:100dvh]:h-dvh">
          <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-white">
            {displayedSlideSrc && (
              <img
                src={displayedSlideSrc}
                alt="شريحة العرض"
                referrerPolicy="no-referrer"
                draggable={false}
                decoding="sync"
                style={{
                  objectFit: 'contain',
                  maxWidth: '100%',
                  maxHeight: '100vh',
                }}
                className="block h-full w-full max-h-screen max-w-full object-contain select-none"
              />
            )}

            {(elements.length > 0 || state.laser.active) && (
              <div
                dir="ltr"
                style={{
                  width: `${scaledWidth}px`,
                  height: `${scaledHeight}px`,
                }}
                className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 overflow-hidden"
              >
                <div
                  style={{
                    width: `${DESIGN_WIDTH}px`,
                    height: `${logicalStageHeight}px`,
                    transform: `scale(${stageScale})`,
                    transformOrigin: 'top left',
                  }}
                  className="relative"
                >
                  {elements.map((el) => (
                    <CanvasElementRenderer
                      key={el.id}
                      element={el}
                      stageScale={stageScale}
                      isSelected={false}
                      isEditingText={false}
                      isAuthenticated={false}
                      isBeingDragged={false}
                    />
                  ))}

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
                      <span className="block h-12 w-12 rounded-full bg-red-600/25 blur-[3px]" />
                      <span className="absolute top-1/2 left-1/2 block h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-600 ring-2 ring-white" />
                    </motion.div>
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenLogin}
            aria-label="تسجيل دخول المقدم"
            title="تسجيل الدخول للتحكم"
            className="fixed right-5 bottom-5 z-50 flex h-12 w-12 items-center justify-center rounded-xl border border-stone-300 bg-white/95 text-stone-700 shadow-sm backdrop-blur-sm transition-colors hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-[#1E3A8A]"
          >
            <Lock className="h-5 w-5" />
          </button>
        </div>
      );
    }

    return (
      <div className="relative box-border h-screen w-full max-w-full overflow-hidden bg-white text-[#1C1917] supports-[height:100dvh]:h-dvh">
        <div
          ref={viewportRef}
          className="box-border h-full w-full max-w-full overflow-x-hidden overflow-y-auto bg-white"
        >
          <div
            style={{ paddingBottom: `${scrollBottomSpacer}px` }}
            className="box-border flex w-full max-w-full min-w-0 flex-col items-center overflow-x-hidden"
          >
            {renderScaledStage()}
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenLogin}
          aria-label="تسجيل دخول المقدم"
          title="تسجيل الدخول للتحكم"
          className="fixed right-5 bottom-5 z-50 flex h-12 w-12 items-center justify-center rounded-xl border border-stone-300 bg-white/95 text-stone-700 shadow-sm backdrop-blur-sm transition-colors hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-[#1E3A8A]"
        >
          <Lock className="h-5 w-5" />
        </button>
      </div>
    );
  }

  const sliderMin = selectedElement?.type === 'text' ? 16 : 60;
  const sliderMax = selectedElement?.type === 'text' ? 140 : 1200;
  const sliderValue = selectedElement
    ? selectedElement.type === 'text'
      ? Math.round(selectedElement.fontSize || 42)
      : Math.round(selectedElement.width)
    : 100;

  return (
    <div className="box-border flex h-screen w-full max-w-full flex-col overflow-hidden bg-[#EBEEF3] text-[#1C1917] supports-[height:100dvh]:h-dvh">
      {/* Docked Presenter Toolbars */}
      <div className="z-30 box-border w-full max-w-full shrink-0 border-b border-stone-300/90 bg-white/95 px-2 py-2 backdrop-blur-md sm:px-2.5">
        <div className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-1.5">
          {/* Primary Tools Bar */}
          <div className="box-border flex w-full max-w-full min-w-0 flex-wrap items-center justify-between gap-1.5 rounded-xl border border-stone-200 bg-[#F8FAFC] p-1.5">
            <div className="flex flex-wrap items-center gap-1">
              {!activeSlide && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(null);
                    setActivePopover(null);
                    setShowWordEditor((prev) => !prev);
                  }}
                  className={`flex min-h-[38px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    showWordEditor
                      ? 'bg-[#1E3A8A] text-white'
                      : 'border border-stone-200 bg-white text-[#1C1917] hover:bg-stone-100'
                  }`}
                >
                  <FileText className="h-4 w-4" />
                  <span>كتابة في الورقة</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setActivePopover(null);
                  setShowWordEditor(false);
                  setImageModalInitialMode('overlay');
                  setShowImageModal(true);
                }}
                className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#172E6E]"
              >
                <ImagePlus className="h-4 w-4" />
                <span>إضافة صورة</span>
              </button>

              <button
                type="button"
                onClick={addTextElement}
                className="flex min-h-[38px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1C1917] transition-colors hover:bg-stone-100"
              >
                <Type className="h-4 w-4 text-[#1E3A8A]" />
                <span>مربع نص</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setActivePopover((prev) =>
                    prev === 'icons' ? null : 'icons'
                  )
                }
                className={`flex min-h-[38px] items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  activePopover === 'icons'
                    ? 'bg-[#1E3A8A] text-white'
                    : 'border border-stone-200 bg-white text-[#1C1917] hover:bg-stone-100'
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
                className={`flex min-h-[38px] items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  activePopover === 'shapes'
                    ? 'bg-[#1E3A8A] text-white'
                    : 'border border-stone-200 bg-white text-[#1C1917] hover:bg-stone-100'
                }`}
              >
                <Shapes className="h-4 w-4" />
                <span>أشكال</span>
              </button>

              <button
                type="button"
                onClick={() => addShapeElement('callout')}
                className="flex min-h-[38px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1C1917] transition-colors hover:bg-stone-100"
              >
                <Square className="h-4 w-4 text-[#9A3412]" />
                <span>بطاقة</span>
              </button>

              {!activeSlide && (
                <button
                  type="button"
                  onClick={toggleSyncPageMovement}
                  className={`flex min-h-[38px] items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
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
              )}

              <button
                type="button"
                onClick={toggleLaserMode}
                className={`flex min-h-[38px] items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  state.laser.active
                    ? 'border-red-600 bg-red-600 text-white'
                    : 'border-stone-200 bg-white text-[#1C1917] hover:bg-stone-100'
                }`}
              >
                <Crosshair className="h-4 w-4" />
                <span>ليزر</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <span className="hidden px-2 text-[11px] font-medium text-stone-500 lg:inline">
                {syncStatusLabel}
              </span>

              {/* Save Button */}
              <button
                type="button"
                onClick={handleExplicitSave}
                className={`flex min-h-[38px] items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  savedNotice
                    ? 'bg-[#14532D] text-white'
                    : 'border border-stone-200 bg-white text-[#1C1917] hover:bg-stone-100'
                }`}
              >
                {savedNotice ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Save className="h-4 w-4 text-[#1E3A8A]" />
                )}
                <span>{savedNotice ? 'تم الحفظ' : 'حفظ'}</span>
              </button>

              {/* Lock All Texts & Images Toggle */}
              <button
                type="button"
                onClick={handleToggleLockAll}
                title={
                  isAllLocked
                    ? 'فك قفل النصوص والصور'
                    : 'قفل النصوص والصور ومنع التعديل'
                }
                className={`flex min-h-[38px] items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  isAllLocked
                    ? 'border-[#B45309] bg-[#B45309] text-white'
                    : 'border-stone-200 bg-white text-[#1C1917] hover:bg-stone-100'
                }`}
              >
                {isAllLocked ? (
                  <Lock className="h-4 w-4" />
                ) : (
                  <Unlock className="h-4 w-4 text-[#B45309]" />
                )}
                <span>{isAllLocked ? 'مقفول' : 'قفل التصميم'}</span>
              </button>

              {(elements.length > 0 || (!activeSlide && bodyText.length > 0)) && (
                <button
                  type="button"
                  onClick={() => {
                    if (!confirmClear) {
                      setConfirmClear(true);
                      window.setTimeout(() => setConfirmClear(false), 3000);
                    } else {
                      const lockedElements = latestElementsRef.current.filter(
                        (el) => Boolean(el.locked)
                      );
                      if (activeSlide) {
                        patchActiveElements(lockedElements, true);
                      } else {
                        patchActivePage(
                          {
                            elements: lockedElements,
                            bodyText: bodyLocked ? bodyText : '',
                            bodyLocked,
                          },
                          true
                        );
                      }
                      setSelectedId(null);
                      setConfirmClear(false);
                    }
                  }}
                  className={`flex min-h-[38px] items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    confirmClear
                      ? 'bg-red-600 text-white'
                      : 'border border-stone-200 bg-white text-stone-600 hover:bg-red-50 hover:text-red-700'
                  }`}
                >
                  <Trash2 className="h-4 w-4" />
                  <span>{confirmClear ? 'تأكيد المسح' : 'مسح'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={onSignOut}
                title="إغلاق وضع المقدم"
                className="flex min-h-[38px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100"
              >
                <LogOut className="h-4 w-4" />
                <span>خروج</span>
              </button>
            </div>
          </div>

          {/* Projects Switcher, Project Numbered Upload & Camera Buttons (مشروع 1، مشروع 2...) */}
          <div className="box-border flex w-full max-w-full min-w-0 flex-wrap items-center justify-between gap-1.5 rounded-xl border border-stone-200 bg-white px-2.5 py-1.5">
            <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1">
              <button
                type="button"
                disabled={safePageIndex <= 0}
                onClick={() => switchToProject(safePageIndex - 1)}
                aria-label="المشروع السابق"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-[#F8FAFC] text-stone-700 hover:bg-stone-100 disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>

              {pages.map((project, idx) => {
                const isCurrent = idx === safePageIndex;
                return (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => switchToProject(idx)}
                    className={`min-h-[32px] rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                      isCurrent
                        ? 'bg-[#1E3A8A] text-white'
                        : 'border border-stone-200 bg-[#F8FAFC] text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    {project.title}
                  </button>
                );
              })}

              <button
                type="button"
                disabled={safePageIndex >= pages.length - 1}
                onClick={() => switchToProject(safePageIndex + 1)}
                aria-label="المشروع التالي"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-[#F8FAFC] text-stone-700 hover:bg-stone-100 disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={addNewProject}
                className="flex min-h-[32px] items-center gap-1 rounded-lg border border-dashed border-[#1E3A8A]/50 bg-[#1E3A8A]/[0.05] px-2.5 py-1 text-xs font-semibold text-[#1E3A8A] hover:bg-[#1E3A8A]/10"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                <span>مشروع جديد</span>
              </button>

              <span
                aria-hidden="true"
                className="mx-1 hidden h-5 w-px bg-stone-200 sm:inline-block"
              />

              {/* Dedicated Project Action 1: Upload & Number 10+ Images */}
              <button
                type="button"
                onClick={() => {
                  setActivePopover(null);
                  setShowWordEditor(false);
                  setImageModalInitialMode('slides');
                  setShowImageModal(true);
                }}
                className="flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-[#172E6E]"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                <span>رفع الصور وترقيمها</span>
              </button>

              {/* Dedicated Project Action 2: Camera Hand Gesture Control */}
              <button
                type="button"
                onClick={handleToggleCameraGesture}
                className={`flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  showCameraGesture
                    ? 'border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800'
                    : 'border-stone-300 bg-[#F8FAFC] text-[#1C1917] hover:bg-stone-100'
                }`}
              >
                {showCameraGesture ? (
                  <VideoOff className="h-3.5 w-3.5" />
                ) : (
                  <Camera className="h-3.5 w-3.5 text-[#1E3A8A]" />
                )}
                <span>
                  {showCameraGesture ? 'إيقاف الكاميرا' : 'تشغيل الكاميرا'}
                </span>
              </button>
            </div>

            <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5">
              <label
                htmlFor="page-transition-select"
                className="text-[11px] font-semibold text-stone-500"
              >
                حركة الانتقال:
              </label>
              <select
                id="page-transition-select"
                value={activePage.transition || 'fade'}
                onChange={(e) =>
                  patchActivePage({
                    transition: e.target.value as PageTransitionType,
                  })
                }
                className="min-h-[32px] rounded-lg border border-stone-300 bg-[#F8FAFC] px-2 text-xs font-semibold text-[#1C1917] focus:border-[#1E3A8A] focus:outline-none"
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
                  onClick={deleteActiveProject}
                  title="حذف المشروع الحالي"
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-50 text-red-700 hover:bg-red-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Live Manager Gesture / Project-Switch Status Indicator */}
          {showCameraGesture && gestureBanner && (
            <div
              role="status"
              className={`box-border flex w-full max-w-full min-w-0 items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
                gestureBanner.mode === 'project_select' ||
                gestureBanner.stage === 'project_waiting'
                  ? 'border-amber-300 bg-amber-50 text-amber-900'
                  : gestureBanner.stage === 'project_switched'
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                    : gestureBanner.stage === 'warning'
                      ? 'border-red-300 bg-red-50 text-red-800'
                      : 'border-[#1E3A8A]/25 bg-[#1E3A8A]/[0.05] text-[#1E3A8A]'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                <FolderKanban className="h-4 w-4 shrink-0" />
                <span className="break-words">{gestureBanner.message}</span>
              </div>
              <span className="shrink-0 rounded-md bg-white/80 px-2 py-0.5 text-[11px] font-semibold tabular-nums">
                {activePage.title} ({safePageIndex + 1}/{pages.length})
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Scrollable Word Sheet Workspace with Computer Rectangle & Slide Sequence Dock */}
      <div
        ref={viewportRef}
        onScroll={handleContainerScroll}
        className={`box-border min-h-0 w-full max-w-full flex-1 overflow-x-hidden overflow-y-auto px-2 py-3 sm:px-6 sm:py-4 ${
          state.viewport.syncActive && !activeSlide ? 'cursor-ns-resize' : ''
        }`}
      >
        <div
          style={{ paddingBottom: `${scrollBottomSpacer}px` }}
          className="box-border flex w-full max-w-full min-w-0 flex-col items-center gap-3"
        >
          {/* Minimal Label Above White Word Page / Computer Frame */}
          <div
            style={{ width: `${scaledWidth}px`, maxWidth: '100%' }}
            className="box-border flex min-w-0 max-w-full flex-wrap items-center justify-between gap-1.5 px-1 text-[11px] font-semibold text-[#1E3A8A]"
          >
            <div className="flex min-w-0 items-center gap-1.5">
              <Monitor className="h-3.5 w-3.5 shrink-0" />
              <span className="break-words">
                ورقة العمل ({activePage.title}) — حدود شاشة الحاسوب
                {activeSlide ? ` · صورة رقم ${safeSlideIndex + 1}` : ''}
              </span>
            </div>
            {activeSlide ? (
              <span className="shrink-0 text-[10px] text-emerald-700">
                عرض الصورة كاملة 100% بدون قص
              </span>
            ) : (
              <span className="shrink-0 text-[10px] text-stone-500">
                {bodyLocked ? 'نص الورقة مقفول' : 'اضغط على الورقة للكتابة'}
              </span>
            )}
          </div>

          <div className="box-border max-w-full overflow-hidden rounded-sm border border-stone-300 bg-white shadow-[0_4px_20px_rgba(0,0,0,0.08)]">
            {renderScaledStage()}
          </div>

          {/* Live Camera Hand-Gesture Panel when Enabled */}
          {showCameraGesture && (
            <div
              style={{ width: `${scaledWidth}px`, maxWidth: '100%' }}
              className="box-border max-w-full"
            >
              <HandGestureController
                totalSlides={slides.length}
                currentSlideNumber={slides.length > 0 ? safeSlideIndex + 1 : 0}
                totalProjects={pages.length}
                currentProjectNumber={safePageIndex + 1}
                currentProjectTitle={activePage.title}
                initialStreamPromise={cameraStreamPromise}
                onSelectSlideNumber={(num) => goToSlide(num - 1)}
                onSelectProjectNumber={(num) => switchToProject(num - 1, false)}
                onStatusBannerChange={setGestureBanner}
                onClose={() => {
                  setShowCameraGesture(false);
                  setCameraStreamPromise(null);
                  setGestureBanner(null);
                }}
              />
            </div>
          )}

          {/* Project Numbered Images & Camera Controls Dock */}
          <div
            style={{ width: `${scaledWidth}px`, maxWidth: '100%' }}
            className="box-border max-w-full rounded-xl border border-stone-200 bg-white p-2.5 shadow-sm"
          >
            {slides.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-0 flex-1 text-xs leading-relaxed break-words text-stone-600">
                  ورقة بيضاء جاهزة للكتابة والتصميم، أو يمكنك رفع 10 صور أو أكثر
                  وترقيمها في <strong>{activePage.title}</strong> للتحكم بها
                  بالكاميرا.
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setImageModalInitialMode('slides');
                      setShowImageModal(true);
                    }}
                    className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#172E6E]"
                  >
                    <ImagePlus className="h-4 w-4" />
                    <span>رفع الصور وترقيمها</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleCameraGesture}
                    className={`flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      showCameraGesture
                        ? 'border-emerald-700 bg-emerald-700 text-white'
                        : 'border-stone-300 bg-[#F8FAFC] text-[#1C1917] hover:bg-stone-100'
                    }`}
                  >
                    {showCameraGesture ? (
                      <VideoOff className="h-4 w-4" />
                    ) : (
                      <Camera className="h-4 w-4 text-[#1E3A8A]" />
                    )}
                    <span>
                      {showCameraGesture ? 'إيقاف الكاميرا' : 'تشغيل الكاميرا'}
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!hasPrevSelectedSlide}
                      onClick={goToPrevSelectedSlide}
                      className="flex min-h-[40px] items-center gap-1 rounded-xl border border-stone-300 bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#1C1917] transition-colors hover:bg-stone-100 disabled:opacity-40"
                    >
                      <ChevronRight className="h-4 w-4" />
                      <span>السابق</span>
                    </button>

                    <span className="px-2 text-xs font-semibold text-stone-600 tabular-nums">
                      صورة رقم {safeSlideIndex + 1} من {slides.length}
                    </span>

                    <button
                      type="button"
                      disabled={!hasNextSelectedSlide}
                      onClick={advanceToNextSelectedSlide}
                      className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 py-1.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#172E6E] disabled:opacity-40"
                    >
                      <span>التالي (إشارة الانتقال)</span>
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {selectedSlideIndices.length < slides.length && (
                      <button
                        type="button"
                        onClick={selectAllSlides}
                        className="min-h-[34px] rounded-lg border border-stone-200 bg-[#F8FAFC] px-2.5 text-[11px] font-semibold text-stone-700 hover:bg-stone-100"
                      >
                        تحديد كل الصور
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setImageModalInitialMode('slides');
                        setShowImageModal(true);
                      }}
                      className="flex min-h-[34px] items-center gap-1 rounded-lg bg-[#1E3A8A] px-2.5 text-[11px] font-semibold text-white hover:bg-[#172E6E]"
                    >
                      <ImagePlus className="h-3.5 w-3.5" />
                      <span>رفع الصور وترقيمها</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleToggleCameraGesture}
                      className={`flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                        showCameraGesture
                          ? 'border-emerald-700 bg-emerald-700 text-white'
                          : 'border-stone-300 bg-[#F8FAFC] text-[#1C1917] hover:bg-stone-100'
                      }`}
                    >
                      {showCameraGesture ? (
                        <VideoOff className="h-3.5 w-3.5" />
                      ) : (
                        <Camera className="h-3.5 w-3.5 text-[#1E3A8A]" />
                      )}
                      <span>
                        {showCameraGesture ? 'إيقاف الكاميرا' : 'تشغيل الكاميرا'}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {slides.map((slide, idx) => {
                    const isActive = idx === safeSlideIndex;
                    const slideNumber = idx + 1;
                    return (
                      <div
                        key={slide.id}
                        className={`relative shrink-0 overflow-hidden rounded-lg border-2 transition-all ${
                          isActive
                            ? 'border-[#1E3A8A] ring-2 ring-[#1E3A8A]/30'
                            : slide.selected
                              ? 'border-stone-300'
                              : 'border-stone-200 opacity-45'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => goToSlide(idx)}
                          className="relative block h-16 w-28 overflow-hidden bg-white"
                          title={`عرض الصورة رقم ${slideNumber}`}
                        >
                          <img
                            src={getInstantMediaUrl(slide.imageUrl) || slide.imageUrl}
                            alt={`صورة رقم ${slideNumber}`}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-contain"
                          />
                          <span className="absolute bottom-1 left-1 rounded bg-black/80 px-1.5 py-0.5 text-[11px] font-extrabold text-white tabular-nums">
                            {slideNumber}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSlideSelected(idx);
                          }}
                          title={
                            slide.selected
                              ? 'مشمولة في العرض (اضغط للاستبعاد)'
                              : 'مستبعدة (اضغط للتضمين في العرض)'
                          }
                          className={`absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded border shadow-xs ${
                            slide.selected
                              ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                              : 'border-stone-400 bg-white/90 text-transparent'
                          }`}
                        >
                          <Check className="h-3 w-3" />
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteSlideAt(idx);
                          }}
                          title="حذف الصورة"
                          className="absolute top-1 left-1 flex h-5 w-5 items-center justify-center rounded bg-black/60 text-white hover:bg-red-600"
                        >
                          <X className="h-3 w-3" />
                        </button>

                        <div className="flex items-center justify-between bg-stone-900/85 px-1.5 py-0.5 text-[11px] font-bold text-white">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={(e) => {
                              e.stopPropagation();
                              moveSlideOrder(idx, -1);
                            }}
                            title="تقديم الترقيم"
                            className="disabled:opacity-30"
                          >
                            <ChevronRight className="h-3 w-3" />
                          </button>
                          <span className="tabular-nums">#{slideNumber}</span>
                          <button
                            type="button"
                            disabled={idx === slides.length - 1}
                            onClick={(e) => {
                              e.stopPropagation();
                              moveSlideOrder(idx, 1);
                            }}
                            title="تأخير الترقيم"
                            className="disabled:opacity-30"
                          >
                            <ChevronLeft className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Word Sheet Direct Writing & Formatting Panel */}
      {showWordEditor && !activeSlide && (
        <div className="fixed inset-x-2 bottom-3 z-40 mx-auto box-border w-auto max-w-[min(48rem,calc(100%-16px))] overflow-x-hidden rounded-2xl border border-stone-300 bg-white p-3 shadow-xl sm:inset-x-3">
          <div className="mb-2 flex min-w-0 max-w-full flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-2">
            <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold text-[#1E3A8A]">
                تحرير ورقة وورد
              </span>

              <button
                type="button"
                disabled={bodyLocked}
                onClick={() =>
                  patchActivePage({
                    bodyFontSize: Math.max(16, bodyFontSize - 2),
                  })
                }
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-[#F8FAFC] text-stone-700 disabled:opacity-40"
                title="تصغير الخط"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-[28px] text-center font-mono text-xs font-bold tabular-nums">
                {bodyFontSize}
              </span>
              <button
                type="button"
                disabled={bodyLocked}
                onClick={() =>
                  patchActivePage({
                    bodyFontSize: Math.min(84, bodyFontSize + 2),
                  })
                }
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-[#F8FAFC] text-stone-700 disabled:opacity-40"
                title="تكبير الخط"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                disabled={bodyLocked}
                onClick={() => patchActivePage({ bodyBold: !bodyBold })}
                className={`flex h-8 w-8 items-center justify-center rounded-lg border disabled:opacity-40 ${
                  bodyBold
                    ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                    : 'border-stone-200 bg-[#F8FAFC] text-stone-700'
                }`}
                title="خط عريض"
              >
                <Bold className="h-3.5 w-3.5" />
              </button>

              <div className="flex items-center overflow-hidden rounded-lg border border-stone-200">
                <button
                  type="button"
                  disabled={bodyLocked}
                  onClick={() => patchActivePage({ bodyAlign: 'right' })}
                  className={`flex h-8 w-8 items-center justify-center disabled:opacity-40 ${
                    bodyAlign === 'right'
                      ? 'bg-[#1E3A8A] text-white'
                      : 'bg-[#F8FAFC] text-stone-700'
                  }`}
                  title="محاذاة لليمين"
                >
                  <AlignRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={bodyLocked}
                  onClick={() => patchActivePage({ bodyAlign: 'center' })}
                  className={`flex h-8 w-8 items-center justify-center border-x border-stone-200 disabled:opacity-40 ${
                    bodyAlign === 'center'
                      ? 'bg-[#1E3A8A] text-white'
                      : 'bg-[#F8FAFC] text-stone-700'
                  }`}
                  title="توسيط"
                >
                  <AlignCenter className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={bodyLocked}
                  onClick={() => patchActivePage({ bodyAlign: 'left' })}
                  className={`flex h-8 w-8 items-center justify-center disabled:opacity-40 ${
                    bodyAlign === 'left'
                      ? 'bg-[#1E3A8A] text-white'
                      : 'bg-[#F8FAFC] text-stone-700'
                  }`}
                  title="محاذاة لليسار"
                >
                  <AlignLeft className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-1 px-1">
                {COLOR_PALETTE.slice(0, 5).map((swatch) => (
                  <button
                    key={swatch.value}
                    type="button"
                    disabled={bodyLocked}
                    title={swatch.label}
                    onClick={() => patchActivePage({ bodyColor: swatch.value })}
                    className={`h-6 w-6 rounded-full border-2 disabled:opacity-40 ${
                      bodyColor === swatch.value
                        ? 'scale-110 border-stone-900'
                        : 'border-white shadow-sm'
                    }`}
                    style={{ backgroundColor: swatch.value }}
                  />
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => patchActivePage({ bodyLocked: !bodyLocked })}
                className={`flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold ${
                  bodyLocked
                    ? 'bg-[#B45309] text-white'
                    : 'border border-stone-200 bg-[#F8FAFC] text-stone-700 hover:bg-stone-100'
                }`}
              >
                {bodyLocked ? (
                  <Lock className="h-3.5 w-3.5" />
                ) : (
                  <Unlock className="h-3.5 w-3.5" />
                )}
                <span>{bodyLocked ? 'فك قفل النص' : 'قفل النص'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  patchActivePage({ bodyText }, true);
                  setShowWordEditor(false);
                }}
                className="flex min-h-[34px] items-center gap-1 rounded-lg bg-[#1E3A8A] px-3 text-xs font-semibold text-white"
              >
                <Check className="h-3.5 w-3.5" />
                <span>تم</span>
              </button>
            </div>
          </div>

          <textarea
            autoFocus={!bodyLocked}
            readOnly={bodyLocked}
            dir="rtl"
            rows={4}
            value={bodyText}
            onChange={(e) =>
              patchActivePage({ bodyText: e.target.value }, false)
            }
            onBlur={() => patchActivePage({ bodyText }, true)}
            placeholder={
              bodyLocked
                ? 'النص مقفول حالياً — اضغط "فك قفل النص" للتعديل.'
                : 'اكتب هنا مباشرة لتظهر الكتابة فوراً على الورقة البيضاء وعلى جميع الأجهزة…'
            }
            className="box-border w-full max-w-full resize-y rounded-xl border border-stone-200 bg-[#F8FAFC] p-3 text-base leading-relaxed text-[#1C1917] focus:border-[#1E3A8A] focus:bg-white focus:outline-none read-only:opacity-70"
          />
        </div>
      )}

      {/* Icons Popover Picker */}
      {activePopover === 'icons' && (
        <div className="fixed inset-x-2 top-28 z-40 mx-auto box-border w-auto max-w-[min(28rem,calc(100%-16px))] overflow-x-hidden rounded-2xl border border-stone-200 bg-white p-4 shadow-lg sm:inset-x-4">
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
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
            {AVAILABLE_ICONS.map(({ name, label, Icon }) => (
              <button
                key={name}
                type="button"
                onClick={() => addIconElement(name)}
                title={label}
                className="flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl border border-stone-200 bg-[#F8FAFC] p-2 text-[#1E3A8A] hover:bg-stone-100"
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
        <div className="fixed inset-x-2 top-28 z-40 mx-auto box-border w-auto max-w-[min(28rem,calc(100%-16px))] overflow-x-hidden rounded-2xl border border-stone-200 bg-white p-4 shadow-lg sm:inset-x-4">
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
                className="min-h-[44px] rounded-xl border border-stone-200 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#1C1917] hover:bg-stone-100"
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
        !selectedElement.locked &&
        activePopover === 'image-style' && (
          <div className="fixed inset-x-2 bottom-28 z-40 mx-auto box-border w-auto max-w-[min(32rem,calc(100%-16px))] overflow-x-hidden rounded-2xl border border-stone-200 bg-white p-4 shadow-xl sm:inset-x-3">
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
                      imageBorderWidth: item.value === 'frame' ? 3 : 0,
                    })
                  }
                  className={`min-h-[38px] rounded-lg border px-2 text-xs font-semibold ${
                    (selectedElement.imageShape || 'rounded') === item.value
                      ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                      : 'border-stone-200 bg-[#F8FAFC] text-stone-700'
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
                className="min-h-[38px] rounded-lg border border-stone-200 bg-[#F8FAFC] px-3 text-xs font-semibold text-stone-700 hover:bg-stone-100"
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
                className="min-h-[38px] rounded-lg border border-stone-200 bg-[#F8FAFC] px-3 text-xs font-semibold text-stone-700 hover:bg-stone-100"
              >
                الظل: {selectedElement.imageShadow !== false ? 'مُفعّل' : 'بدون'}
              </button>

              <button
                type="button"
                onClick={() =>
                  updateElement(selectedElement.id, {
                    rotation: ((selectedElement.rotation ?? 0) + 15) % 360,
                  })
                }
                className="flex min-h-[38px] items-center gap-1 rounded-lg border border-stone-200 bg-[#F8FAFC] px-3 text-xs font-semibold text-stone-700 hover:bg-stone-100"
              >
                <RotateCw className="h-3.5 w-3.5" />
                <span>تدوير ({selectedElement.rotation ?? 0}°)</span>
              </button>
            </div>
          </div>
        )}

      {/* Selected Element Smooth Resize, Lock & Style Bar */}
      {selectedElement && (
        <div className="fixed inset-x-2 bottom-3 z-40 mx-auto box-border flex w-auto max-w-[min(56rem,calc(100%-16px))] flex-col gap-2 overflow-x-hidden rounded-2xl border border-stone-200 bg-white/95 px-3 py-2.5 shadow-lg backdrop-blur-md sm:inset-x-3">
          {selectedElement.locked ? (
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-black">
                هذا العنصر مقفل ومثبت بالكامل — انقر على زر «مقفل» الخاص بالعنصر
                لإلغاء القفل.
              </span>
              <span className="rounded-md border border-black bg-black px-3 py-1 text-xs font-bold text-white">
                مقفل
              </span>
            </div>
          ) : (
            <>
              <div className="flex min-w-0 items-center gap-2">
                <span className="shrink-0 text-xs font-bold text-[#1E3A8A]">
                  الحجم
                </span>

                <button
                  type="button"
                  onClick={() =>
                    scaleElementUniformly(
                      selectedElement,
                      selectedElement.type === 'text'
                        ? sliderValue - 4
                        : Math.round(sliderValue * 0.88),
                      true
                    )
                  }
                  aria-label="تصغير"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-stone-200 bg-[#F8FAFC] text-stone-700 hover:bg-stone-100"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>

                <input
                  type="range"
                  min={sliderMin}
                  max={sliderMax}
                  value={Math.max(sliderMin, Math.min(sliderMax, sliderValue))}
                  onPointerDown={() => setDraggingElementId(selectedElement.id)}
                  onTouchStart={() => setDraggingElementId(selectedElement.id)}
                  onChange={(e) =>
                    scaleElementUniformly(
                      selectedElement,
                      Number(e.target.value),
                      false
                    )
                  }
                  onPointerUp={() => {
                    setDraggingElementId(null);
                    patchActiveElements(latestElementsRef.current, true);
                  }}
                  onTouchEnd={() => {
                    setDraggingElementId(null);
                    patchActiveElements(latestElementsRef.current, true);
                  }}
                  aria-label="شريط تغيير الحجم بسلاسة"
                  className="h-2 min-w-0 flex-1 cursor-pointer accent-[#1E3A8A]"
                />

                <button
                  type="button"
                  onClick={() =>
                    scaleElementUniformly(
                      selectedElement,
                      selectedElement.type === 'text'
                        ? sliderValue + 4
                        : Math.round(sliderValue * 1.12),
                      true
                    )
                  }
                  aria-label="تكبير"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-stone-200 bg-[#F8FAFC] text-stone-700 hover:bg-stone-100"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {selectedElement.type === 'image' && (
                    <button
                      type="button"
                      onClick={() =>
                        setActivePopover((prev) =>
                          prev === 'image-style' ? null : 'image-style'
                        )
                      }
                      className={`flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 py-1 text-xs font-semibold ${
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
                      className="flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-3 py-1 text-xs font-semibold text-white"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>تعديل النص</span>
                    </button>
                  )}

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
                          className={`h-6 w-6 rounded-full border-2 transition-transform ${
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
                    onClick={() => toggleElementLock(selectedElement.id)}
                    title="قفل العنصر"
                    className="flex h-9 items-center justify-center rounded-xl border border-black bg-white px-3 text-xs font-bold text-black hover:bg-neutral-100"
                  >
                    <span>قفل</span>
                  </button>
                  <button
                    type="button"
                    onClick={duplicateSelectedElement}
                    title="تكرار"
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-stone-200 bg-[#F8FAFC] text-stone-700 hover:bg-stone-100"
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
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-stone-200 bg-[#F8FAFC] text-stone-700 hover:bg-stone-100"
                  >
                    <Layers className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={deleteSelectedElement}
                    title="حذف"
                    className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-50 text-red-700 hover:bg-red-100"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Multi-Image Project Slide & Overlay Upload Modal */}
      {showImageModal && (
        <ImageModal
          projectTitle={activePage.title}
          existingSlideCount={slides.length}
          initialMode={imageModalInitialMode}
          onClose={() => setShowImageModal(false)}
          onAddSlides={handleAddSlides}
          onAddOverlayImage={handleAddOverlayImage}
        />
      )}
    </div>
  );
};
