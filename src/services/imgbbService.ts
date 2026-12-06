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

async function compressImageToDataUrl(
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

async function prepareImageBase64ForImgBB(file: File): Promise<string> {
  if (
    file.type === 'image/gif' ||
    file.type === 'image/svg+xml' ||
    file.size < 900 * 1024
  ) {
    return fileToBase64(file);
  }

  try {
    const compressedUrl = await compressImageToDataUrl(file, 1920, 0.88);
    const comma = compressedUrl.indexOf(',');
    return comma >= 0 ? compressedUrl.slice(comma + 1) : compressedUrl;
  } catch {
    return fileToBase64(file);
  }
}

function sanitizeUploadName(rawName: string): string {
  const cleaned = rawName
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 48);
  return cleaned || `slide_${Date.now()}`;
}

/**
 * Uploads an image file to https://api.imgbb.com/1/upload when IMGBB_API_KEY
 * is configured (client-side or server-side). If no ImgBB API key has been
 * added yet, compresses the image cleanly so it can still be synced via Firebase.
 */
export async function uploadImageToImgBB(file: File): Promise<ImgBBUploadResult> {
  const base64Image = await prepareImageBase64ForImgBB(file);
  const safeName = sanitizeUploadName(file.name);

  if (isImgbbConfigured()) {
    const apiKey = IMGBB_API_KEY.trim();
    const uploadEndpoint = `${IMGBB_UPLOAD_URL}?key=${encodeURIComponent(apiKey)}`;

    const formData = new FormData();
    formData.append('image', base64Image);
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

    const hostedUrl = json.data.display_url || json.data.url;
    if (!hostedUrl) {
      throw new Error('لم يُرجع ImgBB رابطاً صالحاً للصورة.');
    }

    return {
      url: hostedUrl,
      source: 'imgbb',
      deleteUrl: json.data.delete_url,
      width: json.data.width,
      height: json.data.height,
    };
  }

  // Try server proxy if IMGBB_API_KEY is configured in server environment secrets
  try {
    const proxyRes = await fetch('/api/upload-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        image: base64Image,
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

  // Graceful fallback when IMGBB_API_KEY has not been entered yet:
  // keep each fallback image compact so 10+ numbered slide images fit within Firestore's 1MB doc limit.
  const compactDataUrl = await compressImageToDataUrl(file, 720, 0.52);
  if (compactDataUrl.length > 65_000) {
    const smallerUrl = await compressImageToDataUrl(file, 560, 0.42);
    if (smallerUrl.length > 55_000) {
      const ultraCompactUrl = await compressImageToDataUrl(file, 460, 0.36);
      return {
        url: ultraCompactUrl,
        source: 'firebase-compressed',
      };
    }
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
