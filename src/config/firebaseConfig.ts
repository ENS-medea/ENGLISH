/**
 * ============================================================================
 * FIREBASE CONFIGURATION (Project: clasty-zoom-ed03b)
 * ============================================================================
 * Configured with your Firebase project credentials for Cloud Firestore
 * real-time synchronization and Analytics.
 *
 * Firestore Security Rules tip (Firebase Console -> Firestore Database -> Rules):
 * To allow any projector display to listen in real time while presenting:
 *
 *   rules_version = '2';
 *   service cloud.firestore {
 *     match /databases/{database}/documents {
 *       match /presentation/{docId} {
 *         allow read, write: if true; // Or restrict write if using Firebase Auth
 *       }
 *     }
 *   }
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
