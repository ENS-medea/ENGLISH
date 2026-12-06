import { useCallback, useEffect, useState } from 'react';
import { PresenterLogin } from './components/PresenterLogin';
import { SharedCanvasBoard } from './components/SharedCanvasBoard';
import {
  DEFAULT_CANVAS_STATE,
  presentationSync,
} from './services/syncService';
import {
  AuthSession,
  CanvasState,
  LiveSignalState,
  SyncTransportMode,
} from './types/presentation';

export default function App() {
  const [liveState, setLiveState] = useState<CanvasState>(DEFAULT_CANVAS_STATE);
  const [transportMode, setTransportMode] =
    useState<SyncTransportMode>('local-channel');
  const [connected, setConnected] = useState(false);

  const [session, setSession] = useState<AuthSession>(() =>
    presentationSync.getCurrentSession()
  );
  const [showLogin, setShowLogin] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.location.hash.toLowerCase().includes('presenter');
  });

  useEffect(() => {
    const unsubSync = presentationSync.subscribe({
      onStateChange: (nextState) => setLiveState(nextState),
      onTransportChange: (mode, isConn) => {
        setTransportMode(mode);
        setConnected(isConn);
      },
    });

    const onHashChange = () => {
      if (window.location.hash.toLowerCase().includes('presenter')) {
        if (!presentationSync.getCurrentSession().authenticated) {
          setShowLogin(true);
        }
      } else {
        setShowLogin(false);
      }
    };

    window.addEventListener('hashchange', onHashChange);
    return () => {
      unsubSync();
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);

  const handlePatchState = useCallback(
    (
      partial: Partial<Omit<CanvasState, 'updatedAt'>>,
      immediateCloudSync = true
    ) => {
      presentationSync.patchState(partial, immediateCloudSync);
    },
    []
  );

  const handlePatchSignal = useCallback(
    (
      partial: Partial<Omit<LiveSignalState, 'updatedAt'>>,
      immediateCloudSync = true
    ) => {
      presentationSync.patchSignal(partial, immediateCloudSync);
    },
    []
  );

  const handleOpenLogin = useCallback(() => {
    setShowLogin(true);
    if (typeof window !== 'undefined') {
      window.location.hash = '#/presenter';
    }
  }, []);

  const handleCancelLogin = useCallback(() => {
    setShowLogin(false);
    if (typeof window !== 'undefined') {
      window.location.hash = '#/';
    }
  }, []);

  const handleSignOut = useCallback(() => {
    presentationSync.signOut();
    setSession({ authenticated: false, provider: session.provider });
    setShowLogin(false);
    if (typeof window !== 'undefined') {
      window.location.hash = '#/';
    }
  }, [session.provider]);

  if (!session.authenticated && showLogin) {
    return (
      <PresenterLogin
        onSuccess={(nextSession) => {
          setSession(nextSession);
          setShowLogin(false);
          if (typeof window !== 'undefined') {
            window.location.hash = '#/';
          }
        }}
        onCancel={handleCancelLogin}
      />
    );
  }

  // Same unified canvas screen for both Main Interface and Authenticated Presenter Mode
  return (
    <SharedCanvasBoard
      state={liveState}
      isAuthenticated={session.authenticated}
      transportMode={transportMode}
      connected={connected}
      onPatchState={handlePatchState}
      onPatchSignal={handlePatchSignal}
      onOpenLogin={handleOpenLogin}
      onSignOut={handleSignOut}
    />
  );
}
