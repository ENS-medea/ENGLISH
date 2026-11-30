import React from 'react';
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
import { CanvasElement } from '../types/presentation';

export const AVAILABLE_ICONS: { name: string; label: string; Icon: React.FC<{ className?: string; style?: React.CSSProperties }> }[] = [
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

interface CanvasElementRendererProps {
  element: CanvasElement;
  isSelected: boolean;
  isEditingText: boolean;
  isAuthenticated: boolean;
  onPointerDown?: (e: React.PointerEvent) => void;
  onDoubleClick?: () => void;
  onTextChange?: (nextText: string) => void;
  onTextBlur?: () => void;
  onResizePointerDown?: (e: React.PointerEvent) => void;
}

export const CanvasElementRenderer: React.FC<CanvasElementRendererProps> = ({
  element,
  isSelected,
  isEditingText,
  isAuthenticated,
  onPointerDown,
  onDoubleClick,
  onTextChange,
  onTextBlur,
  onResizePointerDown,
}) => {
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
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full">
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
          <svg viewBox="0 0 140 60" preserveAspectRatio="none" className="h-full w-full">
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
          <svg viewBox="0 0 140 60" preserveAspectRatio="none" className="h-full w-full">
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
                value={element.text || ''}
                onChange={(e) => onTextChange?.(e.target.value)}
                onBlur={onTextBlur}
                onPointerDown={(e) => e.stopPropagation()}
                className="h-full w-full resize-none bg-transparent text-center font-medium outline-none"
                style={{
                  color: element.color || '#1C1917',
                  fontSize: element.fontSize || 20,
                }}
              />
            ) : (
              <p
                className="w-full whitespace-pre-wrap break-words leading-relaxed"
                style={{
                  color: element.color || '#1C1917',
                  fontSize: element.fontSize || 20,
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
          value={element.text || ''}
          onChange={(e) => onTextChange?.(e.target.value)}
          onBlur={onTextBlur}
          onPointerDown={(e) => e.stopPropagation()}
          className="h-full w-full resize-none rounded-lg bg-white/80 p-2 outline-2 outline-[#1E3A8A]"
          style={{
            color: element.color || '#1C1917',
            fontSize: element.fontSize || 28,
            fontWeight: element.fontWeight || 'bold',
            textAlign: element.textAlign || 'right',
          }}
        />
      );
    }

    return (
      <div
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
          className="w-full whitespace-pre-wrap break-words leading-snug"
          style={{
            color: element.color || '#1C1917',
            fontSize: element.fontSize || 28,
            fontWeight: element.fontWeight || 'bold',
            textAlign: element.textAlign || 'right',
          }}
        >
          {element.text || 'نص جديد'}
        </p>
      </div>
    );
  };

  return (
    <div
      onPointerDown={onPointerDown}
      onDoubleClick={onDoubleClick}
      style={{
        left: `${element.x}%`,
        top: `${element.y}px`,
        width: `${element.width}px`,
        maxWidth: 'calc(100% - 16px)',
        height: `${element.height}px`,
        transform: 'translateX(-50%)',
        zIndex: element.zIndex,
        opacity: element.opacity ?? 1,
      }}
      className={`absolute select-none transition-shadow ${
        isAuthenticated ? 'cursor-move touch-none' : 'pointer-events-none'
      } ${
        isSelected && isAuthenticated
          ? 'ring-2 ring-[#1E3A8A] ring-offset-2 ring-offset-[#FBF9F5]'
          : ''
      }`}
    >
      {element.type === 'text' && renderText()}
      {element.type === 'icon' && renderIcon()}
      {element.type === 'shape' && renderShape()}

      {/* Resize handle on bottom-left corner (RTL-friendly) when selected */}
      {isSelected && isAuthenticated && (
        <div
          onPointerDown={(e) => {
            e.stopPropagation();
            onResizePointerDown?.(e);
          }}
          title="تغيير الحجم"
          className="absolute -bottom-2.5 -left-2.5 flex h-6 w-6 cursor-nwse-resize items-center justify-center rounded-full border-2 border-white bg-[#1E3A8A] shadow-md"
        />
      )}
    </div>
  );
};
