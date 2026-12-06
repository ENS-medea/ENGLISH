import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Atom,
  Award,
  BarChart3,
  BookOpen,
  Brain,
  CheckCircle2,
  Compass,
  Cpu,
  FlaskConical,
  Globe,
  GraduationCap,
  Heart,
  ImageOff,
  Layers,
  Lightbulb,
  Microscope,
  ShieldCheck,
  Sparkles,
  Star,
  Target,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { useCachedImageSrc } from '../services/mediaCacheService';
import { CanvasElement } from '../types/presentation';

export const AVAILABLE_ICONS: {
  name: string;
  label: string;
  Icon: React.FC<{ className?: string; style?: React.CSSProperties }>;
}[] = [
  { name: 'star', label: 'نجمة', Icon: Star },
  { name: 'lightbulb', label: 'فكرة', Icon: Lightbulb },
  { name: 'book', label: 'بحث', Icon: BookOpen },
  { name: 'check', label: 'صحيح', Icon: CheckCircle2 },
  { name: 'alert', label: 'تنبيه', Icon: AlertTriangle },
  { name: 'target', label: 'هدف', Icon: Target },
  { name: 'trending', label: 'نمو', Icon: TrendingUp },
  { name: 'chart', label: 'بيانات', Icon: BarChart3 },
  { name: 'cpu', label: 'تقنية', Icon: Cpu },
  { name: 'layers', label: 'طبقات', Icon: Layers },
  { name: 'compass', label: 'اتجاه', Icon: Compass },
  { name: 'award', label: 'تميز', Icon: Award },
  { name: 'sparkles', label: 'إبراز', Icon: Sparkles },
  { name: 'brain', label: 'ذكاء', Icon: Brain },
  { name: 'microscope', label: 'مختبر', Icon: Microscope },
  { name: 'flask', label: 'تجربة', Icon: FlaskConical },
  { name: 'atom', label: 'ذرة', Icon: Atom },
  { name: 'graduation', label: 'أكاديمي', Icon: GraduationCap },
  { name: 'globe', label: 'عالمي', Icon: Globe },
  { name: 'shield', label: 'حماية', Icon: ShieldCheck },
  { name: 'zap', label: 'طاقة', Icon: Zap },
  { name: 'heart', label: 'قلب', Icon: Heart },
  { name: 'arrow-left', label: 'سهم يسار', Icon: ArrowLeft },
  { name: 'arrow-right', label: 'سهم يمين', Icon: ArrowRight },
];

export type ResizeHandleType = 'tl' | 'tr' | 'bl' | 'br' | 'l' | 'r';

interface CanvasElementRendererProps {
  element: CanvasElement;
  stageScale: number;
  isSelected: boolean;
  isEditingText: boolean;
  isAuthenticated: boolean;
  isBeingDragged: boolean;
  onPointerDown?: (e: React.PointerEvent) => void;
  onDoubleClick?: () => void;
  onTextChange?: (nextText: string) => void;
  onTextBlur?: () => void;
  onResizePointerDown?: (
    e: React.PointerEvent,
    handle: ResizeHandleType
  ) => void;
  onToggleLock?: () => void;
}

export const CanvasElementRenderer: React.FC<CanvasElementRendererProps> = ({
  element,
  stageScale,
  isSelected,
  isEditingText,
  isAuthenticated,
  isBeingDragged,
  onPointerDown,
  onDoubleClick,
  onTextChange,
  onTextBlur,
  onResizePointerDown,
  onToggleLock,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const cachedImageUrl = useCachedImageSrc(
    element.type === 'image' ? element.imageUrl : undefined
  );

  useEffect(() => {
    setImgFailed(false);
  }, [element.imageUrl]);

  const renderShape = () => {
    const fill = element.bgColor || 'rgba(30, 58, 138, 0.08)';
    const stroke = element.borderColor || element.color || '#1E3A8A';

    switch (element.shapeVariant) {
      case 'circle':
        return (
          <div
            className="h-full w-full rounded-full border-2"
            style={{ backgroundColor: fill, borderColor: stroke }}
          />
        );
      case 'rounded':
        return (
          <div
            className="h-full w-full rounded-2xl border-2"
            style={{ backgroundColor: fill, borderColor: stroke }}
          />
        );
      case 'diamond':
        return (
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="h-full w-full"
          >
            <polygon
              points="50,3 97,50 50,97 3,50"
              fill={fill}
              stroke={stroke}
              strokeWidth="3"
            />
          </svg>
        );
      case 'arrow-left':
        return (
          <svg
            viewBox="0 0 140 60"
            preserveAspectRatio="none"
            className="h-full w-full"
          >
            <line
              x1="132"
              y1="30"
              x2="18"
              y2="30"
              stroke={stroke}
              strokeWidth="5"
              strokeLinecap="round"
            />
            <polyline
              points="36,12 14,30 36,48"
              fill="none"
              stroke={stroke}
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        );
      case 'arrow-right':
        return (
          <svg
            viewBox="0 0 140 60"
            preserveAspectRatio="none"
            className="h-full w-full"
          >
            <line
              x1="8"
              y1="30"
              x2="122"
              y2="30"
              stroke={stroke}
              strokeWidth="5"
              strokeLinecap="round"
            />
            <polyline
              points="104,12 126,30 104,48"
              fill="none"
              stroke={stroke}
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        );
      case 'line':
        return (
          <div className="flex h-full w-full items-center">
            <div
              className="h-1 w-full rounded-full"
              style={{ backgroundColor: stroke }}
            />
          </div>
        );
      case 'callout':
        return (
          <div
            className="flex h-full w-full items-center justify-center rounded-2xl border-2 p-4 shadow-sm"
            style={{
              backgroundColor: element.bgColor || '#FFFFFF',
              borderColor: stroke,
            }}
          >
            {isEditingText ? (
              <textarea
                autoFocus
                dir="rtl"
                value={element.text || ''}
                onChange={(e) => onTextChange?.(e.target.value)}
                onBlur={onTextBlur}
                onPointerDown={(e) => e.stopPropagation()}
                className="h-full w-full resize-none bg-transparent text-center font-medium outline-none"
                style={{
                  color: element.color || '#1C1917',
                  fontSize: element.fontSize || 24,
                }}
              />
            ) : (
              <p
                dir="rtl"
                className="w-full max-w-full whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed"
                style={{
                  color: element.color || '#1C1917',
                  fontSize: element.fontSize || 24,
                  fontWeight: element.fontWeight || 'bold',
                  textAlign: element.textAlign || 'center',
                }}
              >
                {element.text || 'بطاقة ملاحظة'}
              </p>
            )}
          </div>
        );
      case 'rectangle':
      default:
        return (
          <div
            className="h-full w-full rounded-md border-2"
            style={{ backgroundColor: fill, borderColor: stroke }}
          />
        );
    }
  };

  const renderIcon = () => {
    const found =
      AVAILABLE_ICONS.find((item) => item.name === element.iconName) ||
      AVAILABLE_ICONS[0];
    const IconComp = found.Icon;
    return (
      <div className="flex h-full w-full items-center justify-center">
        <IconComp
          className="h-full w-full"
          style={{ color: element.color || '#1E3A8A' }}
        />
      </div>
    );
  };

  const renderText = () => {
    if (isEditingText) {
      return (
        <textarea
          autoFocus
          dir="rtl"
          value={element.text || ''}
          onChange={(e) => onTextChange?.(e.target.value)}
          onBlur={onTextBlur}
          onPointerDown={(e) => e.stopPropagation()}
          className="h-full w-full resize-none rounded-lg bg-white/90 p-2 outline-2 outline-[#1E3A8A]"
          style={{
            color: element.color || '#1C1917',
            fontSize: element.fontSize || 42,
            fontWeight: element.fontWeight || 'bold',
            textAlign: element.textAlign || 'center',
          }}
        />
      );
    }

    return (
      <div
        dir="rtl"
        className="flex h-full w-full items-center p-1"
        style={{
          justifyContent:
            element.textAlign === 'center'
              ? 'center'
              : element.textAlign === 'left'
                ? 'flex-end'
                : 'flex-start',
        }}
      >
        <p
          className="w-full max-w-full whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-snug"
          style={{
            color: element.color || '#1C1917',
            fontSize: element.fontSize || 42,
            fontWeight: element.fontWeight || 'bold',
            textAlign: element.textAlign || 'center',
          }}
        >
          {element.text || 'نص جديد'}
        </p>
      </div>
    );
  };

  const renderImage = () => {
    const shape = element.imageShape || 'rounded';
    const borderW = element.imageBorderWidth ?? (shape === 'frame' ? 4 : 0);
    const borderC = element.imageBorderColor || '#FFFFFF';

    let shapeClass = 'rounded-2xl';
    let clipStyle: React.CSSProperties = {};

    if (shape === 'rect') shapeClass = 'rounded-none';
    else if (shape === 'rounded') shapeClass = 'rounded-2xl';
    else if (shape === 'circle') shapeClass = 'rounded-full';
    else if (shape === 'pill') shapeClass = 'rounded-[999px]';
    else if (shape === 'frame') shapeClass = 'rounded-xl p-1.5 bg-white';
    else if (shape === 'diamond') {
      shapeClass = 'rounded-none';
      clipStyle = {
        clipPath: 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)',
      };
    }

    return (
      <div
        className={`relative h-full w-full overflow-hidden ${shapeClass} ${
          element.imageShadow !== false ? 'shadow-lg' : ''
        }`}
        style={{
          borderWidth: shape === 'frame' ? 1 : borderW,
          borderStyle: 'solid',
          borderColor: shape === 'frame' ? '#E7E5E4' : borderC,
          ...clipStyle,
        }}
      >
        {!imgFailed && (cachedImageUrl || element.imageUrl) ? (
          <img
            src={cachedImageUrl || element.imageUrl}
            alt={element.text || 'صورة العرض'}
            referrerPolicy="no-referrer"
            draggable={false}
            onError={() => setImgFailed(true)}
            className={`h-full w-full select-none ${
              shape === 'frame' ? 'rounded-lg' : ''
            } ${
              element.imageFit === 'cover' ? 'object-cover' : 'object-contain'
            }`}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-stone-100 p-4 text-center text-stone-500">
            <ImageOff className="h-6 w-6" />
            <span className="text-xs">تعذر تحميل الصورة</span>
          </div>
        )}
      </div>
    );
  };

  const inverseHandleScale = Math.min(2.6, 1 / Math.max(0.25, stageScale));
  const outlineWidth = Math.max(2, Math.round(2.5 / Math.max(0.25, stageScale)));
  const showSideWidthHandles =
    element.type === 'text' ||
    element.type === 'image' ||
    element.type === 'shape';

  const cornerHandles: {
    id: ResizeHandleType;
    posClass: string;
    cursorClass: string;
  }[] = [
    { id: 'tl', posClass: '-top-3 -left-3', cursorClass: 'cursor-nwse-resize' },
    { id: 'tr', posClass: '-top-3 -right-3', cursorClass: 'cursor-nesw-resize' },
    { id: 'bl', posClass: '-bottom-3 -left-3', cursorClass: 'cursor-nesw-resize' },
    { id: 'br', posClass: '-bottom-3 -right-3', cursorClass: 'cursor-nwse-resize' },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.94 }}
      animate={{
        left: `${element.x}%`,
        top: element.y,
        width: element.width,
        height: element.height,
        x: '-50%',
        opacity: element.opacity ?? 1,
        scale: 1,
        rotate: element.rotation ?? 0,
      }}
      transition={
        isBeingDragged
          ? { duration: 0 }
          : {
              type: 'spring',
              stiffness: 290,
              damping: 30,
              mass: 0.55,
            }
      }
      onPointerDown={onPointerDown}
      onDoubleClick={element.locked ? undefined : onDoubleClick}
      style={{
        maxWidth: 'calc(100% - 16px)',
        zIndex: element.zIndex,
        outline:
          isSelected && isAuthenticated
            ? `${outlineWidth}px ${element.locked ? 'dashed' : 'solid'} ${
                element.locked ? '#000000' : '#1E3A8A'
              }`
            : undefined,
        outlineOffset:
          isSelected && isAuthenticated ? `${outlineWidth}px` : undefined,
      }}
      className={`absolute select-none ${
        isAuthenticated
          ? element.locked
            ? 'cursor-default'
            : 'cursor-move touch-none'
          : 'pointer-events-none'
      }`}
    >
      {element.type === 'text' && renderText()}
      {element.type === 'icon' && renderIcon()}
      {element.type === 'shape' && renderShape()}
      {element.type === 'image' && renderImage()}

      {/* Minimal Black & White Element Lock Button (strictly visible in Edit Mode only) */}
      {isAuthenticated && (isSelected || element.locked) && (
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
          }}
          onClick={(e) => {
            e.stopPropagation();
            onToggleLock?.();
          }}
          style={{
            transform: `scale(${inverseHandleScale})`,
            transformOrigin: 'bottom right',
          }}
          aria-label={element.locked ? 'إلغاء قفل العنصر' : 'قفل العنصر'}
          className={`absolute -top-9 right-0 z-30 flex min-h-[26px] items-center justify-center rounded-md border border-black px-2.5 py-0.5 text-[11px] font-bold tracking-normal whitespace-nowrap shadow-xs transition-colors ${
            element.locked
              ? 'bg-black text-white hover:bg-neutral-800'
              : 'bg-white text-black hover:bg-neutral-100'
          }`}
        >
          {element.locked ? 'مقفل' : 'قفل'}
        </button>
      )}

      {isSelected && isAuthenticated && !isEditingText && !element.locked && (
        <>
          {cornerHandles.map((h) => (
            <div
              key={h.id}
              onPointerDown={(e) => {
                e.stopPropagation();
                onResizePointerDown?.(e, h.id);
              }}
              title="سحب لتغيير الحجم"
              style={{ transform: `scale(${inverseHandleScale})` }}
              className={`absolute ${h.posClass} ${h.cursorClass} z-20 flex h-6 w-6 touch-none items-center justify-center rounded-full border-2 border-[#1E3A8A] bg-white shadow-md`}
            />
          ))}

          {showSideWidthHandles && (
            <>
              <div
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onResizePointerDown?.(e, 'l');
                }}
                title="تعديل العرض"
                style={{
                  transform: `translateY(-50%) scale(${inverseHandleScale})`,
                }}
                className="absolute top-1/2 -left-2.5 z-20 h-7 w-2.5 cursor-ew-resize touch-none rounded-full border border-[#1E3A8A] bg-white shadow-sm"
              />
              <div
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onResizePointerDown?.(e, 'r');
                }}
                title="تعديل العرض"
                style={{
                  transform: `translateY(-50%) scale(${inverseHandleScale})`,
                }}
                className="absolute top-1/2 -right-2.5 z-20 h-7 w-2.5 cursor-ew-resize touch-none rounded-full border border-[#1E3A8A] bg-white shadow-sm"
              />
            </>
          )}
        </>
      )}
    </motion.div>
  );
};
