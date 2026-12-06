import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ImagePlus,
  Layers,
  Link2,
  Loader2,
  Monitor,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { uploadImageToImgBB } from '../services/imgbbService';
import { ImageShapeMask } from '../types/presentation';

interface ImageModalProps {
  projectTitle: string;
  existingSlideCount: number;
  initialMode?: 'slides' | 'overlay';
  onClose: () => void;
  onAddSlides: (urls: string[]) => void;
  onAddOverlayImage: (payload: { url: string; shape: ImageShapeMask }) => void;
}

interface QueuedSlideFile {
  id: string;
  file: File;
  previewUrl: string;
}

const IMAGE_SHAPES: { value: ImageShapeMask; label: string }[] = [
  { value: 'rounded', label: 'حواف دائرية' },
  { value: 'rect', label: 'مستطيل' },
  { value: 'circle', label: 'دائرة' },
  { value: 'pill', label: 'بيضاوي' },
  { value: 'diamond', label: 'معين' },
  { value: 'frame', label: 'إطار عرض' },
];

export const ImageModal: React.FC<ImageModalProps> = ({
  projectTitle,
  existingSlideCount,
  initialMode = 'slides',
  onClose,
  onAddSlides,
  onAddOverlayImage,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [targetMode, setTargetMode] = useState<'slides' | 'overlay'>(
    initialMode
  );
  const [tab, setTab] = useState<'upload' | 'url'>('upload');
  const [queuedFiles, setQueuedFiles] = useState<QueuedSlideFile[]>([]);
  const [directUrls, setDirectUrls] = useState('');
  const [shape, setShape] = useState<ImageShapeMask>('rounded');
  const [uploading, setUploading] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const previewUrlsRef = useRef<string[]>([]);
  useEffect(() => {
    previewUrlsRef.current = queuedFiles.map((item) => item.previewUrl);
  }, [queuedFiles]);

  useEffect(() => {
    return () => {
      previewUrlsRef.current.forEach((url) => {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // Ignore
        }
      });
    };
  }, []);

  const handleFilesPick = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError(null);
    const picked = Array.from(files);

    if (targetMode === 'overlay') {
      setUploading(true);
      setProgressText('جاري رفع الصورة وحفظها…');
      try {
        const result = await uploadImageToImgBB(picked[0]);
        onAddOverlayImage({ url: result.url, shape });
        onClose();
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'حدث خطأ أثناء رفع الصورة.'
        );
      } finally {
        setUploading(false);
        setProgressText(null);
      }
      return;
    }

    const addedItems: QueuedSlideFile[] = picked.map((file, idx) => ({
      id: `q_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));

    setQueuedFiles((prev) => [...prev, ...addedItems]);
  };

  const moveQueuedItem = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= queuedFiles.length) return;
    setQueuedFiles((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const removeQueuedItem = (id: string) => {
    setQueuedFiles((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) {
        try {
          URL.revokeObjectURL(target.previewUrl);
        } catch {
          // Ignore
        }
      }
      return prev.filter((item) => item.id !== id);
    });
  };

  const handleUploadQueuedSlides = async () => {
    if (queuedFiles.length === 0) return;
    setError(null);
    setUploading(true);
    const uploadedUrls: string[] = [];

    try {
      for (let i = 0; i < queuedFiles.length; i++) {
        const slideNum = existingSlideCount + i + 1;
        setProgressText(
          `جاري رفع وترقيم الصورة رقم ${slideNum} (${i + 1} من ${queuedFiles.length})…`
        );
        const result = await uploadImageToImgBB(queuedFiles[i].file);
        uploadedUrls.push(result.url);
      }

      onAddSlides(uploadedUrls);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'حدث خطأ أثناء رفع الصور.'
      );
    } finally {
      setUploading(false);
      setProgressText(null);
    }
  };

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const lines = directUrls
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    if (
      lines.length === 0 ||
      lines.some((u) => !u.startsWith('http://') && !u.startsWith('https://'))
    ) {
      setError('أدخل رابط صورة أو أكثر يبدأ بـ https://');
      return;
    }

    if (targetMode === 'slides') {
      onAddSlides(lines);
    } else {
      onAddOverlayImage({ url: lines[0], shape });
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 backdrop-blur-xs sm:p-4"
      onClick={() => {
        if (!uploading) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white p-4 shadow-xl sm:p-6"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-stone-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1E3A8A]/10 text-[#1E3A8A]">
              <ImagePlus className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-serif text-base font-bold text-[#1C1917]">
                رفع الصور وترقيمها — {projectTitle}
              </h2>
              <p className="text-[11px] text-stone-500">
                ارفع 10 صور أو أكثر وسيتم ترقيمها من {existingSlideCount + 1} إلى
                الأعلى للعرض التلقائي بالكاميرا
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={uploading}
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 flex shrink-0 flex-col gap-3">
          {/* Target Placement Mode: Numbered Full-screen Project Slides vs Floating Overlay */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-stone-100 p-1">
            <button
              type="button"
              disabled={uploading}
              onClick={() => setTargetMode('slides')}
              className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition-colors ${
                targetMode === 'slides'
                  ? 'bg-[#1E3A8A] text-white shadow-xs'
                  : 'text-stone-600'
              }`}
            >
              <Monitor className="h-3.5 w-3.5" />
              <span>صور مرقمة للمشروع</span>
            </button>

            <button
              type="button"
              disabled={uploading}
              onClick={() => setTargetMode('overlay')}
              className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition-colors ${
                targetMode === 'overlay'
                  ? 'bg-[#1E3A8A] text-white shadow-xs'
                  : 'text-stone-600'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>صورة إضافية عائمة</span>
            </button>
          </div>

          {targetMode === 'overlay' && (
            <div>
              <span className="block text-xs font-semibold text-stone-600">
                شكل الصورة العائمة
              </span>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                {IMAGE_SHAPES.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setShape(item.value)}
                    className={`min-h-[34px] rounded-lg border px-2 text-xs font-semibold transition-colors ${
                      shape === item.value
                        ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                        : 'border-stone-200 bg-[#FBF9F5] text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Upload vs Direct URL Tabs */}
          <div className="flex gap-1 rounded-xl bg-stone-100 p-1">
            <button
              type="button"
              disabled={uploading}
              onClick={() => {
                setTab('upload');
                setError(null);
              }}
              className={`flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                tab === 'upload'
                  ? 'bg-white text-[#1C1917] shadow-xs'
                  : 'text-stone-600'
              }`}
            >
              <Upload className="h-3.5 w-3.5" />
              <span>
                {targetMode === 'slides'
                  ? 'اختيار 10+ صور من الجهاز'
                  : 'رفع من الجهاز'}
              </span>
            </button>

            <button
              type="button"
              disabled={uploading}
              onClick={() => {
                setTab('url');
                setError(null);
              }}
              className={`flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                tab === 'url'
                  ? 'bg-white text-[#1C1917] shadow-xs'
                  : 'text-stone-600'
              }`}
            >
              <Link2 className="h-3.5 w-3.5" />
              <span>روابط مباشرة</span>
            </button>
          </div>
        </div>

        <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
          {tab === 'upload' ? (
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple={targetMode === 'slides'}
                className="hidden"
                onChange={(e) => {
                  void handleFilesPick(e.target.files);
                  e.target.value = '';
                }}
              />

              {targetMode === 'overlay' || queuedFiles.length === 0 ? (
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="flex min-h-[140px] w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-stone-300 bg-[#FBF9F5] p-6 text-center transition-colors hover:border-[#1E3A8A] hover:bg-[#1E3A8A]/[0.03] disabled:opacity-60"
                >
                  {uploading ? (
                    <>
                      <Loader2 className="h-7 w-7 animate-spin text-[#1E3A8A]" />
                      <span className="text-xs font-semibold text-[#1E3A8A]">
                        {progressText || 'جاري رفع الصور وحفظها…'}
                      </span>
                    </>
                  ) : (
                    <>
                      <Upload className="h-7 w-7 text-[#1E3A8A]" />
                      <span className="text-sm font-semibold text-[#1C1917]">
                        {targetMode === 'slides'
                          ? 'اضغط لاختيار مجموعة صور (10 صور أو أكثر)'
                          : 'اضغط لاختيار صورة من جهازك'}
                      </span>
                      <span className="text-[11px] text-stone-500">
                        {targetMode === 'slides'
                          ? `سيبدأ الترقيم تلقائياً من الرقم ${existingSlideCount + 1} إلى الأعلى`
                          : 'PNG, JPG, WEBP, GIF'}
                      </span>
                    </>
                  )}
                </button>
              ) : (
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#1C1917] tabular-nums">
                      الصور المختارة ({queuedFiles.length}) — الترقيم من{' '}
                      {existingSlideCount + 1} إلى{' '}
                      {existingSlideCount + queuedFiles.length}
                    </span>
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => fileInputRef.current?.click()}
                      className="flex min-h-[34px] items-center gap-1 rounded-lg border border-dashed border-[#1E3A8A] bg-[#1E3A8A]/[0.05] px-2.5 text-xs font-semibold text-[#1E3A8A] hover:bg-[#1E3A8A]/10 disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>إضافة صور أخرى</span>
                    </button>
                  </div>

                  <div className="grid max-h-[260px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                    {queuedFiles.map((item, idx) => {
                      const assignedNumber = existingSlideCount + idx + 1;
                      return (
                        <div
                          key={item.id}
                          className="flex items-center gap-2 rounded-xl border border-stone-200 bg-[#FBF9F5] p-1.5"
                        >
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1E3A8A] text-sm font-bold text-white tabular-nums">
                            {assignedNumber}
                          </div>

                          <img
                            src={item.previewUrl}
                            alt={`صورة رقم ${assignedNumber}`}
                            className="h-11 w-14 shrink-0 rounded-md bg-white object-contain"
                          />

                          <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-stone-700">
                            {item.file.name}
                          </span>

                          <div className="flex shrink-0 items-center gap-0.5">
                            <button
                              type="button"
                              disabled={uploading || idx === 0}
                              onClick={() => moveQueuedItem(idx, -1)}
                              title="رفع للأعلى"
                              className="flex h-7 w-7 items-center justify-center rounded-md text-stone-600 hover:bg-stone-200 disabled:opacity-30"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={
                                uploading || idx === queuedFiles.length - 1
                              }
                              onClick={() => moveQueuedItem(idx, 1)}
                              title="إنزال للأسفل"
                              className="flex h-7 w-7 items-center justify-center rounded-md text-stone-600 hover:bg-stone-200 disabled:opacity-30"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={uploading}
                              onClick={() => removeQueuedItem(item.id)}
                              title="إزالة"
                              className="flex h-7 w-7 items-center justify-center rounded-md text-red-600 hover:bg-red-50 disabled:opacity-30"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => void handleUploadQueuedSlides()}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#1E3A8A] px-4 py-2.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#172E6E] disabled:opacity-60"
                  >
                    {uploading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>{progressText || 'جاري الرفع…'}</span>
                      </>
                    ) : (
                      <>
                        <Upload className="h-4 w-4" />
                        <span className="tabular-nums">
                          حفظ وترقيم الصور ({queuedFiles.length})
                        </span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleUrlSubmit} className="space-y-3">
              <textarea
                rows={targetMode === 'slides' ? 5 : 2}
                required
                dir="ltr"
                value={directUrls}
                onChange={(e) => setDirectUrls(e.target.value)}
                placeholder={
                  targetMode === 'slides'
                    ? 'https://i.ibb.co/image1.jpg\nhttps://i.ibb.co/image2.jpg\n...'
                    : 'https://i.ibb.co/...'
                }
                className="block w-full rounded-xl border border-stone-300 bg-[#FBF9F5] px-3.5 py-2.5 text-xs text-[#1C1917] placeholder:text-stone-400 focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                className="flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#1E3A8A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#172E6E]"
              >
                {targetMode === 'slides'
                  ? 'إضافة وترقيم الروابط كشرائح'
                  : 'إضافة الصورة فوق الشريحة'}
              </button>
            </form>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="mt-3 shrink-0 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-relaxed text-red-800"
          >
            {error}
          </div>
        )}
      </div>
    </div>
  );
};
