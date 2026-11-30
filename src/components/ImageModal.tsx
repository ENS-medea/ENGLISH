import React, { useRef, useState } from 'react';
import {
  ImagePlus,
  Layers,
  Link2,
  Loader2,
  Monitor,
  Upload,
  X,
} from 'lucide-react';
import { uploadImageToImgBB } from '../services/imgbbService';
import { ImageShapeMask } from '../types/presentation';

interface ImageModalProps {
  projectTitle: string;
  onClose: () => void;
  onAddSlides: (urls: string[]) => void;
  onAddOverlayImage: (payload: { url: string; shape: ImageShapeMask }) => void;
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
  onClose,
  onAddSlides,
  onAddOverlayImage,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [targetMode, setTargetMode] = useState<'slides' | 'overlay'>('slides');
  const [tab, setTab] = useState<'upload' | 'url'>('upload');
  const [directUrls, setDirectUrls] = useState('');
  const [shape, setShape] = useState<ImageShapeMask>('rounded');
  const [uploading, setUploading] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFilesPick = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError(null);
    setUploading(true);

    const fileList = Array.from(files);
    const uploadedUrls: string[] = [];

    try {
      for (let i = 0; i < fileList.length; i++) {
        setProgressText(
          fileList.length > 1
            ? `جاري رفع الصورة ${i + 1} من ${fileList.length}…`
            : 'جاري رفع الصورة وحفظها…'
        );
        const result = await uploadImageToImgBB(fileList[i]);
        uploadedUrls.push(result.url);
      }

      if (targetMode === 'slides') {
        onAddSlides(uploadedUrls);
      } else if (uploadedUrls[0]) {
        onAddOverlayImage({ url: uploadedUrls[0], shape });
      }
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-5 shadow-xl sm:p-6"
      >
        <div className="flex items-center justify-between border-b border-stone-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1E3A8A]/10 text-[#1E3A8A]">
              <ImagePlus className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-serif text-base font-bold text-[#1C1917]">
                رفع صور — {projectTitle}
              </h2>
              <p className="text-[11px] text-stone-500">
                تملأ شاشة الحاسوب وتُعرض بالتتابع عند إشارة الانتقال
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Target Placement Mode: Full-screen Project Slides vs Floating Overlay */}
        <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl bg-stone-100 p-1">
          <button
            type="button"
            onClick={() => setTargetMode('slides')}
            className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition-colors ${
              targetMode === 'slides'
                ? 'bg-[#1E3A8A] text-white shadow-xs'
                : 'text-stone-600'
            }`}
          >
            <Monitor className="h-3.5 w-3.5" />
            <span>شرائح تملأ الشاشة</span>
          </button>

          <button
            type="button"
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
          <div className="mt-3">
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
        <div className="mt-3 flex gap-1 rounded-xl bg-stone-100 p-1">
          <button
            type="button"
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
              {targetMode === 'slides' ? 'رفع صورة أو عدة صور' : 'رفع من الجهاز'}
            </span>
          </button>

          <button
            type="button"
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

        {tab === 'upload' ? (
          <div className="mt-4">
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

            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="flex min-h-[130px] w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-stone-300 bg-[#FBF9F5] p-6 text-center transition-colors hover:border-[#1E3A8A] hover:bg-[#1E3A8A]/[0.03] disabled:opacity-60"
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
                      ? 'اضغط لاختيار صورة أو مجموعة صور للشرائح'
                      : 'اضغط لاختيار صورة من جهازك'}
                  </span>
                  <span className="text-[11px] text-stone-500">
                    {targetMode === 'slides'
                      ? 'يمكنك تحديد عدة صور معاً لتصبح كل صورة شريحة عمل'
                      : 'PNG, JPG, WEBP, GIF'}
                  </span>
                </>
              )}
            </button>
          </div>
        ) : (
          <form onSubmit={handleUrlSubmit} className="mt-4 space-y-3">
            <textarea
              rows={targetMode === 'slides' ? 4 : 2}
              required
              dir="ltr"
              value={directUrls}
              onChange={(e) => setDirectUrls(e.target.value)}
              placeholder={
                targetMode === 'slides'
                  ? 'https://i.ibb.co/image1.jpg\nhttps://i.ibb.co/image2.jpg'
                  : 'https://i.ibb.co/...'
              }
              className="block w-full rounded-xl border border-stone-300 bg-[#FBF9F5] px-3.5 py-2.5 text-xs text-[#1C1917] placeholder:text-stone-400 focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              className="flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#1E3A8A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#172E6E]"
            >
              {targetMode === 'slides'
                ? 'إضافة الصور كشرائح للعرض'
                : 'إضافة الصورة فوق الشريحة'}
            </button>
          </form>
        )}

        {error && (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-relaxed text-red-800"
          >
            {error}
          </div>
        )}
      </div>
    </div>
  );
};
