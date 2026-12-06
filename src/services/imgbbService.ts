import {
  IMGBB_API_KEY,
  IMGBB_UPLOAD_URL,
  isImgbbConfigured,
} from '../config/firebaseConfig';

export interface ImgBBUploadResult {
  url: string;
  source: 'imgbb' | 'firebase-compressed';
  deleteUrl?: string;
  width?: number;
  height?: number;
}

function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
    reader.readAsDataURL(file);
  });
}

async function compressFallbackDataUrl(
  file: File,
  maxDim: number,
  quality: number
): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
    reader.readAsDataURL(file);
  });

  if (file.type === 'image/svg+xml') {
    return dataUrl;
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('تعذر معالجة الصورة.'));
    el.src = dataUrl;
  });

  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  return canvas.toDataURL('image/jpeg', quality);
}

function sanitizeUploadName(rawName: string): string {
  const cleaned = rawName
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 48);
  return cleaned || `slide_${Date.now()}`;
}

/**
 * Uploads the original uncompressed image file directly to ImgBB
 * and saves the full direct `data.url` (never `thumb` or `medium`).
 */
export async function uploadImageToImgBB(file: File): Promise<ImgBBUploadResult> {
  const safeName = sanitizeUploadName(file.name);

  if (isImgbbConfigured()) {
    const apiKey = IMGBB_API_KEY.trim();
    const uploadEndpoint = `${IMGBB_UPLOAD_URL}?key=${encodeURIComponent(apiKey)}`;

    const formData = new FormData();
    formData.append('image', file);
    formData.append('name', safeName);

    const response = await fetch(uploadEndpoint, {
      method: 'POST',
      body: formData,
    });

    const json = (await response.json().catch(() => null)) as {
      success?: boolean;
      data?: {
        url?: string;
        display_url?: string;
        delete_url?: string;
        width?: number;
        height?: number;
      };
      error?: { message?: string };
    } | null;

    if (!response.ok || !json?.success || !json.data) {
      throw new Error(
        json?.error?.message
          ? `خطأ من ImgBB: ${json.error.message}`
          : 'فشل رفع الصورة إلى ImgBB. تأكد من صحة مفتاح ImgBB API.'
      );
    }

    // Strictly prefer the full original direct image URL (`data.url`), never thumb/medium
    const directOriginalUrl = json.data.url || json.data.display_url;
    if (!directOriginalUrl) {
      throw new Error('لم يُرجع ImgBB رابطاً صالحاً للصورة.');
    }

    return {
      url: directOriginalUrl,
      source: 'imgbb',
      deleteUrl: json.data.delete_url,
      width: json.data.width,
      height: json.data.height,
    };
  }

  // Server proxy path: send original uncompressed base64 payload without resizing
  const rawBase64 = await fileToBase64(file);
  try {
    const proxyRes = await fetch('/api/upload-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        image: rawBase64,
        name: safeName,
      }),
    });

    const data = (await proxyRes.json().catch(() => ({}))) as {
      url?: string;
      deleteUrl?: string;
      code?: string;
      error?: string;
    };

    if (proxyRes.ok && data.url) {
      return {
        url: data.url,
        source: 'imgbb',
        deleteUrl: data.deleteUrl,
      };
    }

    if (data.code && data.code !== 'missing_key' && data.error) {
      throw new Error(`خطأ من ImgBB: ${data.error}`);
    }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('خطأ من ImgBB')) {
      throw err;
    }
  }

  // Fallback only when no ImgBB API key is configured anywhere
  const compactDataUrl = await compressFallbackDataUrl(file, 960, 0.65);
  if (compactDataUrl.length > 75_000) {
    const smallerUrl = await compressFallbackDataUrl(file, 640, 0.5);
    return {
      url: smallerUrl,
      source: 'firebase-compressed',
    };
  }
  return {
    url: compactDataUrl,
    source: 'firebase-compressed',
  };
}
