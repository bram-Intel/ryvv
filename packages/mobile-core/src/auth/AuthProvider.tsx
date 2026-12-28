import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import {
  resolveDefaultApiUrl,
  RyvvMobileApiClient,
  type MobileSession
} from "../api/client";
import { RyvvSocketClient } from "../realtime/socket-client";
import { deleteSecureItem, getSecureItem, setSecureItem } from "../storage/secure-storage";

interface AuthContextValue {
  session: MobileSession | null;
  bootstrapping: boolean;
  socketConnected: boolean;
  api: RyvvMobileApiClient;
  socket: RyvvSocketClient;
  setSession: (next: MobileSession) => Promise<void>;
  updateUser: (partial: Partial<MobileSession["user"]>) => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function RyvvAuthProvider({
  children,
  storageKey,
  baseUrl
}: {
  children: React.ReactNode;
  storageKey: string;
  baseUrl?: string;
}) {
  const [session, setSessionState] = useState<MobileSession | null>(null);
  const [bootstrapping, setBootstrapping] = useState(true);
  const [socketConnected, setSocketConnected] = useState(false);

  const sessionRef = useRef<MobileSession | null>(null);
  sessionRef.current = session;

  const resolvedUrl = baseUrl ?? resolveDefaultApiUrl();

  const persistSession = useCallback(
    async (next: MobileSession | null) => {
      sessionRef.current = next;
      setSessionState(next);
      if (next) {
        await setSecureItem(storageKey, JSON.stringify(next));
      } else {
        await deleteSecureItem(storageKey);
      }
    },
    [storageKey]
  );

  const api = useMemo(
    () =>
      new RyvvMobileApiClient({
        baseUrl: resolvedUrl,
        getSession: () => sessionRef.current,
        onSessionRotated: async (rotated) => {
          await persistSession(rotated);
        },
        onSessionRevoked: async () => {
          await persistSession(null);
        }
      }),
    [resolvedUrl, persistSession]
  );

  const socket = useMemo(
    () =>
      new RyvvSocketClient({
        baseUrl: resolvedUrl,
        getToken: () => sessionRef.current?.accessToken ?? null,
        onConnectionChange: (connected) => setSocketConnected(connected)
      }),
    [resolvedUrl]
  );

  useEffect(() => {
    let mounted = true;
    void getSecureItem(storageKey).then((raw) => {
      if (!mounted) return;
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as MobileSession;
          if (parsed?.accessToken && parsed?.user?.id) {
            sessionRef.current = parsed;
            setSessionState(parsed);
          }
        } catch {
          void deleteSecureItem(storageKey);
        }
      }
      setBootstrapping(false);
    });
    return () => {
      mounted = false;
    };
  }, [storageKey]);

  useEffect(() => {
    if (session?.accessToken) {
      socket.connect();
    } else {
      socket.disconnect();
    }
    return () => {
      socket.disconnect();
    };
  }, [session?.accessToken, socket]);

  const setSession = useCallback(
    async (next: MobileSession) => {
      await persistSession(next);
    },
    [persistSession]
  );

  const updateUser = useCallback(
    async (partial: Partial<MobileSession["user"]>) => {
      const current = sessionRef.current;
      if (!current) return;
      await persistSession({
        ...current,
        user: { ...current.user, ...partial }
      });
    },
    [persistSession]
  );

  const signOut = useCallback(async () => {
    const refresh = sessionRef.current?.refreshToken;
    socket.disconnect();
    // Clear local session immediately so Sign Out never hangs on slow/offline networks
    await persistSession(null);
    if (refresh) {
      void api.logout(refresh).catch(() => undefined);
    }
  }, [api, persistSession, socket]);

  const deleteAccount = useCallback(async () => {
    await api.deleteAccount();
    socket.disconnect();
    await persistSession(null);
  }, [api, persistSession, socket]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      bootstrapping,
      socketConnected,
      api,
      socket,
      setSession,
      updateUser,
      signOut,
      deleteAccount
    }),
    [session, bootstrapping, socketConnected, api, socket, setSession, updateUser, signOut, deleteAccount]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useRyvvAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useRyvvAuth must be used inside <RyvvAuthProvider>");
  }
  return ctx;
}
