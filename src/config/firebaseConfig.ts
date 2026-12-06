/**
 * ============================================================================
 * FIREBASE & IMGBB CONFIGURATION (Project: clasty-zoom-ed03b)
 * ============================================================================
 * 1. Firebase Cloud Firestore stores all canvas elements, uploaded ImgBB
 *    image URLs, animation scenario steps, and live scroll/laser state.
 * 2. ImgBB hosts uploaded images via https://api.imgbb.com/1/upload.
 *    Get a free API key at https://api.imgbb.com/ and paste it below
 *    (or set VITE_IMGBB_API_KEY in GitHub Actions / .env).
 * ============================================================================
 */

export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyA4goJc9jdmO6Vb3WrQ7bKxK4ezZBEiYi8",
  authDomain: "clasty-zoom-ed03b.firebaseapp.com",
  projectId: "clasty-zoom-ed03b",
  storageBucket: "clasty-zoom-ed03b.firebasestorage.app",
  messagingSenderId: "22605838005",
  appId: "1:22605838005:web:25d92a0b43fa8a6805b0fc",
  measurementId: "G-P56HDML68Y",
};

/**
 * Firestore collection & document path for synchronized presentation state.
 */
export const FIRESTORE_COLLECTION = "presentation";
export const FIRESTORE_DOC_ID = "liveCanvas";
export const FIRESTORE_SIGNAL_DOC_ID = "liveSignal";

/**
 * ImgBB upload endpoint and API key.
 * Replace "YOUR_IMGBB_API_KEY" with your free key from https://api.imgbb.com/
 */
export const IMGBB_UPLOAD_URL = "https://api.imgbb.com/1/upload";
export const IMGBB_API_KEY: string =
  import.meta.env.VITE_IMGBB_API_KEY || "YOUR_IMGBB_API_KEY";

/**
 * Presenter access password for unlocking Controller Mode via the Lock button.
 */
export const PRESENTER_PASSCODE = "123456";

export function isFirebaseConfigured(): boolean {
  return (
    Boolean(FIREBASE_CONFIG.apiKey) &&
    Boolean(FIREBASE_CONFIG.projectId) &&
    FIREBASE_CONFIG.projectId !== "YOUR_PROJECT_ID"
  );
}

export function isImgbbConfigured(): boolean {
  return (
    Boolean(IMGBB_API_KEY) &&
    IMGBB_API_KEY !== "YOUR_IMGBB_API_KEY" &&
    IMGBB_API_KEY.trim().length > 8
  );
}
