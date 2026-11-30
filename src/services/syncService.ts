import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import {
  getAnalytics,
  isSupported as isAnalyticsSupported,
} from 'firebase/analytics';
import {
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
  CanvasState,
  SyncTransportMode,
} from '../types/presentation';

export const CANVAS_WIDTH = 1600;
export const CANVAS_HEIGHT = 2800;

export const DEFAULT_CANVAS_STATE: CanvasState = {
  elements: [],
  viewport: {
    focusX: 0.5,
    focusY: 0.16,
    syncActive: false,
  },
  laser: {
    active: false,
    x: 800,
    y: 450,
  },
  updatedAt: Date.now(),
};

const LOCAL_STORAGE_KEY = 'arabic_interactive_canvas_state_v1';
const AUTH_STORAGE_KEY = 'arabic_interactive_canvas_auth_v1';
const BROADCAST_CHANNEL_NAME = 'arabic_interactive_canvas_sync';

let firebaseApp: FirebaseApp | null = null;
let firestoreDb: Firestore | null = null;

function ensureFirebaseInitialized(): { app: FirebaseApp; db: Firestore } {
  if (!firebaseApp) {
    firebaseApp =
      getApps().length > 0 ? getApps()[0] : initializeApp(FIREBASE_CONFIG);
    firestoreDb = getFirestore(firebaseApp);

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

function normalizeState(raw?: Partial<CanvasState> | null): CanvasState {
  if (!raw) return DEFAULT_CANVAS_STATE;
  return {
    elements: Array.isArray(raw.elements) ? raw.elements : [],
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

  private notifyState(nextState: CanvasState): void {
    this.latestState = nextState;
    writeLocalState(nextState);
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
        if (event.data && Array.isArray(event.data.elements)) {
          this.notifyState(normalizeState(event.data));
        }
      };
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (event) => {
        if (event.key === LOCAL_STORAGE_KEY && event.newValue) {
          try {
            const parsed = JSON.parse(event.newValue) as Partial<CanvasState>;
            this.notifyState(normalizeState(parsed));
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
          if (snapshot.exists()) {
            const value = snapshot.data() as Partial<CanvasState>;
            this.notifyState(normalizeState(value));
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
      void setDoc(docRef, state, { merge: true })
        .then(() => {
          this.notifyTransport('firebase', true);
        })
        .catch(() => {
          // Keep WebSocket & BroadcastChannel uninterrupted if Firestore rules restrict writes
        });
    } catch {
      // Ignore
    }
  }

  public patchState(
    partial: Partial<Omit<CanvasState, 'updatedAt'>>,
    immediateCloudSync = true
  ): void {
    const nextState: CanvasState = {
      elements: partial.elements ?? this.latestState.elements,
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

    // Immediate optimistic local update
    this.notifyState(nextState);

    // BroadcastChannel for cross-tab sync
    if (this.broadcastChannel) {
      this.broadcastChannel.postMessage(nextState);
    }

    // WebSocket broadcast for cross-device preview sync
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'state:update',
          token: this.sessionToken,
          payload: nextState,
        })
      );
    }

    // Persist to Firebase Firestore (throttled during continuous drag/pan)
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
