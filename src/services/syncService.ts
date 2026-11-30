import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import {
  getAnalytics,
  isSupported as isAnalyticsSupported,
} from 'firebase/analytics';
import {
  initializeFirestore,
  getFirestore,
  doc,
  onSnapshot,
  setDoc,
  Firestore,
} from 'firebase/firestore';
import {
  FIREBASE_CONFIG,
  FIRESTORE_COLLECTION,
  FIRESTORE_DOC_ID,
  PRESENTER_PASSCODE,
  isFirebaseConfigured,
} from '../config/firebaseConfig';
import {
  AuthSession,
  CanvasPage,
  CanvasState,
  SyncTransportMode,
} from '../types/presentation';

export const DESIGN_WIDTH = 1280;
export const SCREEN_HEIGHT = 720;
export const CANVAS_HEIGHT = 2160;
export const PX_PER_CM = 96 / 2.54;

export const DEFAULT_PAGE: CanvasPage = {
  id: 'page_1',
  title: 'مشروع 1',
  transition: 'fade',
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

export const DEFAULT_CANVAS_STATE: CanvasState = {
  pages: [DEFAULT_PAGE],
  currentPageIndex: 0,
  viewport: {
    scrollRatio: 0,
    syncActive: false,
  },
  laser: {
    active: false,
    x: 50,
    y: 300,
  },
  updatedAt: Date.now(),
};

const LOCAL_STORAGE_KEY = 'arabic_interactive_canvas_pages_v1';
const AUTH_STORAGE_KEY = 'arabic_interactive_canvas_auth_v1';
const BROADCAST_CHANNEL_NAME = 'arabic_interactive_canvas_sync';

let firebaseApp: FirebaseApp | null = null;
let firestoreDb: Firestore | null = null;

function ensureFirebaseInitialized(): { app: FirebaseApp; db: Firestore } {
  if (!firebaseApp) {
    firebaseApp =
      getApps().length > 0 ? getApps()[0] : initializeApp(FIREBASE_CONFIG);
    try {
      firestoreDb = initializeFirestore(firebaseApp, {
        ignoreUndefinedProperties: true,
      });
    } catch {
      firestoreDb = getFirestore(firebaseApp);
    }

    if (typeof window !== 'undefined') {
      void isAnalyticsSupported().then((supported) => {
        if (supported && firebaseApp) {
          try {
            getAnalytics(firebaseApp);
          } catch {
            // Ignore analytics errors when blocked
          }
        }
      });
    }
  }
  return { app: firebaseApp, db: firestoreDb! };
}

function stripUndefined<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

function normalizeProjectTitle(title: string | undefined, idx: number): string {
  if (!title || !title.trim()) return `مشروع ${idx + 1}`;
  const legacyMatch = title.trim().match(/^صفحة\s+(\d+)$/);
  if (legacyMatch) {
    return `مشروع ${legacyMatch[1]}`;
  }
  return title;
}

function normalizeState(raw?: Partial<CanvasState> | null): CanvasState {
  if (!raw) return DEFAULT_CANVAS_STATE;
  const pages: CanvasPage[] =
    Array.isArray(raw.pages) && raw.pages.length > 0
      ? raw.pages.map((p, idx) => {
          const slides = Array.isArray(p.slides)
            ? p.slides
                .filter((s) => s && typeof s.imageUrl === 'string')
                .map((s, sIdx) => ({
                  id: s.id || `slide_${idx}_${sIdx}`,
                  imageUrl: s.imageUrl,
                  selected: s.selected !== false,
                  fit: (s.fit === 'contain' ? 'contain' : 'cover') as
                    | 'cover'
                    | 'contain',
                  elements: Array.isArray(s.elements) ? s.elements : [],
                }))
            : [];

          const currentSlideIndex =
            slides.length > 0 && typeof p.currentSlideIndex === 'number'
              ? Math.max(0, Math.min(slides.length - 1, p.currentSlideIndex))
              : 0;

          return {
            id: p.id || `page_${idx + 1}`,
            title: normalizeProjectTitle(p.title, idx),
            transition: p.transition || 'fade',
            elements: Array.isArray(p.elements) ? p.elements : [],
            slides,
            currentSlideIndex,
            bodyText: typeof p.bodyText === 'string' ? p.bodyText : '',
            bodyFontSize:
              typeof p.bodyFontSize === 'number' ? p.bodyFontSize : 32,
            bodyColor:
              typeof p.bodyColor === 'string' ? p.bodyColor : '#1C1917',
            bodyAlign:
              p.bodyAlign === 'center' || p.bodyAlign === 'left'
                ? p.bodyAlign
                : 'right',
            bodyBold: Boolean(p.bodyBold),
            bodyLocked: Boolean(p.bodyLocked),
          };
        })
      : [DEFAULT_PAGE];

  const currentPageIndex =
    typeof raw.currentPageIndex === 'number'
      ? Math.max(0, Math.min(pages.length - 1, raw.currentPageIndex))
      : 0;

  return {
    pages,
    currentPageIndex,
    viewport: {
      ...DEFAULT_CANVAS_STATE.viewport,
      ...(raw.viewport ?? {}),
    },
    laser: {
      ...DEFAULT_CANVAS_STATE.laser,
      ...(raw.laser ?? {}),
    },
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
  };
}

function readLocalState(): CanvasState {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return DEFAULT_CANVAS_STATE;
    return normalizeState(JSON.parse(raw) as Partial<CanvasState>);
  } catch {
    return DEFAULT_CANVAS_STATE;
  }
}

function writeLocalState(state: CanvasState): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues
  }
}

export interface SyncSubscriptionOptions {
  onStateChange: (state: CanvasState) => void;
  onTransportChange?: (mode: SyncTransportMode, connected: boolean) => void;
}

class CanvasSyncService {
  private ws: WebSocket | null = null;
  private broadcastChannel: BroadcastChannel | null = null;
  private latestState: CanvasState = DEFAULT_CANVAS_STATE;
  private stateListeners = new Set<(state: CanvasState) => void>();
  private transportListeners = new Set<
    (mode: SyncTransportMode, connected: boolean) => void
  >();
  private transportMode: SyncTransportMode = isFirebaseConfigured()
    ? 'firebase'
    : 'local-channel';
  private isConnected = false;
  private firestoreActive = false;
  private reconnectTimer: number | null = null;
  private firestoreWriteTimer: number | null = null;
  private wsThrottleTimer: number | null = null;
  private lastLocalPatchAt = 0;
  private initialized = false;
  private sessionToken: string | null = null;

  constructor() {
    this.latestState = readLocalState();
    this.sessionToken = this.readSessionToken();
  }

  private readSessionToken(): string | null {
    try {
      return sessionStorage.getItem(AUTH_STORAGE_KEY);
    } catch {
      return null;
    }
  }

  private saveSession(token: string | null): void {
    this.sessionToken = token;
    try {
      if (token) {
        sessionStorage.setItem(AUTH_STORAGE_KEY, token);
      } else {
        sessionStorage.removeItem(AUTH_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }

  public getCurrentSession(): AuthSession {
    const token = this.readSessionToken();
    return {
      authenticated: Boolean(token),
      provider: isFirebaseConfigured() ? 'firebase' : 'preview',
    };
  }

  private notifyState(nextState: CanvasState, persistLocal = true): void {
    this.latestState = nextState;
    if (persistLocal) {
      writeLocalState(nextState);
    }
    this.stateListeners.forEach((cb) => cb(nextState));
  }

  private notifyTransport(mode: SyncTransportMode, connected: boolean): void {
    this.transportMode = mode;
    this.isConnected = connected;
    this.transportListeners.forEach((cb) => cb(mode, connected));
  }

  public start(): void {
    if (this.initialized) return;
    this.initialized = true;

    if (typeof BroadcastChannel !== 'undefined') {
      this.broadcastChannel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      this.broadcastChannel.onmessage = (event: MessageEvent<CanvasState>) => {
        if (event.data && Array.isArray(event.data.pages)) {
          this.notifyState(normalizeState(event.data));
        }
      };
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (event) => {
        if (event.key === LOCAL_STORAGE_KEY && event.newValue) {
          try {
            const parsed = JSON.parse(event.newValue) as Partial<CanvasState>;
            this.notifyState(normalizeState(parsed), false);
          } catch {
            // Ignore malformed JSON
          }
        }
      });
    }

    this.connectWebSocket();

    if (isFirebaseConfigured()) {
      this.startFirestoreSync();
    }
  }

  private startFirestoreSync(): void {
    try {
      const { db } = ensureFirebaseInitialized();
      const docRef = doc(db, FIRESTORE_COLLECTION, FIRESTORE_DOC_ID);

      onSnapshot(
        docRef,
        (snapshot) => {
          this.firestoreActive = true;
          this.notifyTransport('firebase', true);
          if (snapshot.metadata.hasPendingWrites) return;
          if (snapshot.exists()) {
            const value = snapshot.data() as Partial<CanvasState>;
            if (
              typeof value.updatedAt === 'number' &&
              value.updatedAt <= this.latestState.updatedAt &&
              Date.now() - this.lastLocalPatchAt < 1000
            ) {
              return;
            }
            if (Array.isArray(value.pages)) {
              this.notifyState(normalizeState(value));
            }
          }
        },
        () => {
          this.firestoreActive = false;
        }
      );
    } catch {
      this.firestoreActive = false;
    }
  }

  private connectWebSocket(): void {
    if (typeof window === 'undefined') return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/presentation`;

    try {
      const socket = new WebSocket(wsUrl);
      this.ws = socket;

      socket.onopen = () => {
        if (!this.firestoreActive) {
          this.notifyTransport('websocket', true);
        }
      };

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            type: string;
            payload?: Partial<CanvasState>;
          };
          if (msg.type === 'state:sync' && msg.payload) {
            this.notifyState(normalizeState(msg.payload));
          }
        } catch {
          // Ignore invalid payloads
        }
      };

      socket.onclose = () => {
        this.ws = null;
        if (!this.firestoreActive) {
          this.notifyTransport('local-channel', true);
        }
        if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer);
        this.reconnectTimer = window.setTimeout(() => {
          this.connectWebSocket();
        }, 4000);
      };

      socket.onerror = () => {
        if (!this.firestoreActive) {
          this.notifyTransport('local-channel', true);
        }
      };
    } catch {
      if (!this.firestoreActive) {
        this.notifyTransport('local-channel', true);
      }
    }
  }

  public subscribe(options: SyncSubscriptionOptions): () => void {
    this.start();
    this.stateListeners.add(options.onStateChange);
    options.onStateChange(this.latestState);

    if (options.onTransportChange) {
      this.transportListeners.add(options.onTransportChange);
      options.onTransportChange(this.transportMode, this.isConnected);
    }

    return () => {
      this.stateListeners.delete(options.onStateChange);
      if (options.onTransportChange) {
        this.transportListeners.delete(options.onTransportChange);
      }
    };
  }

  private flushFirestore(state: CanvasState): void {
    if (!isFirebaseConfigured()) return;
    try {
      const { db } = ensureFirebaseInitialized();
      const docRef = doc(db, FIRESTORE_COLLECTION, FIRESTORE_DOC_ID);
      void setDoc(docRef, stripUndefined(state))
        .then(() => {
          this.notifyTransport('firebase', true);
        })
        .catch(() => {
          // Keep WebSocket & BroadcastChannel uninterrupted
        });
    } catch {
      // Ignore
    }
  }

  private sendWs(state: CanvasState): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'state:update',
          token: this.sessionToken,
          payload: state,
        })
      );
    }
  }

  public patchState(
    partial: Partial<Omit<CanvasState, 'updatedAt'>>,
    immediateCloudSync = true
  ): void {
    const nextPages = partial.pages ?? this.latestState.pages;
    const nextIdx =
      typeof partial.currentPageIndex === 'number'
        ? Math.max(0, Math.min(nextPages.length - 1, partial.currentPageIndex))
        : Math.max(
            0,
            Math.min(nextPages.length - 1, this.latestState.currentPageIndex)
          );

    const nextState: CanvasState = {
      pages: nextPages,
      currentPageIndex: nextIdx,
      viewport: {
        ...this.latestState.viewport,
        ...(partial.viewport ?? {}),
      },
      laser: {
        ...this.latestState.laser,
        ...(partial.laser ?? {}),
      },
      updatedAt: Date.now(),
    };

    this.lastLocalPatchAt = Date.now();
    this.notifyState(nextState, immediateCloudSync);

    if (immediateCloudSync) {
      if (this.broadcastChannel) {
        this.broadcastChannel.postMessage(nextState);
      }
      if (this.wsThrottleTimer) {
        window.clearTimeout(this.wsThrottleTimer);
        this.wsThrottleTimer = null;
      }
      this.sendWs(nextState);
    } else if (!this.wsThrottleTimer) {
      this.wsThrottleTimer = window.setTimeout(() => {
        this.wsThrottleTimer = null;
        if (this.broadcastChannel) {
          this.broadcastChannel.postMessage(this.latestState);
        }
        this.sendWs(this.latestState);
      }, 28);
    }

    if (isFirebaseConfigured()) {
      if (this.firestoreWriteTimer) {
        window.clearTimeout(this.firestoreWriteTimer);
        this.firestoreWriteTimer = null;
      }
      if (immediateCloudSync) {
        this.flushFirestore(nextState);
      } else {
        this.firestoreWriteTimer = window.setTimeout(() => {
          this.flushFirestore(this.latestState);
        }, 120);
      }
    }
  }

  public async signInWithPasscode(password: string): Promise<AuthSession> {
    const trimmed = password.trim();

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: trimmed }),
      });

      if (res.ok) {
        const data = (await res.json()) as { token: string };
        this.saveSession(data.token);
        return {
          authenticated: true,
          provider: isFirebaseConfigured() ? 'firebase' : 'preview',
        };
      }

      if (res.status === 401) {
        throw new Error('كلمة المرور غير صحيحة.');
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'كلمة المرور غير صحيحة.') {
        throw err;
      }
    }

    if (trimmed === PRESENTER_PASSCODE) {
      this.saveSession('presenter-unlocked-session');
      return {
        authenticated: true,
        provider: isFirebaseConfigured() ? 'firebase' : 'preview',
      };
    }

    throw new Error('كلمة المرور غير صحيحة.');
  }

  public signOut(): void {
    this.saveSession(null);
  }
}

export const presentationSync = new CanvasSyncService();
