import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { loginWithTaiga, type LoginCredentials } from './authApi';
import {
  clearStoredAuth,
  readStoredAuth,
  saveStoredAuth,
  type AuthUser,
  type StoredAuthSession,
} from './authStorage';

export interface AuthContextValue {
  session: StoredAuthSession | null;
  isAuthenticated: boolean;
  isSubmitting: boolean;
  error: string | null;
  login: (credentials: LoginCredentials) => Promise<StoredAuthSession>;
  logout: () => void;
  updateTokens: (tokens: { auth_token: string; refresh?: string | null }) => void;
  updateUser: (user: AuthUser) => void;
  getLatestAuthToken: () => string | null;
  getLatestRefreshToken: () => string | null;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export interface AuthProviderProps {
  apiBaseUrl: string;
  initialSession?: StoredAuthSession | null;
  loginFn?: (credentials: LoginCredentials) => Promise<StoredAuthSession>;
  children: ReactNode;
}

export function AuthProvider({
  apiBaseUrl,
  initialSession,
  loginFn,
  children,
}: AuthProviderProps) {
  const [session, setSession] = useState<StoredAuthSession | null>(() =>
    initialSession !== undefined ? initialSession : readStoredAuth()
  );
  const sessionRef = useRef<StoredAuthSession | null>(session);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const login = useCallback(
    async (credentials: LoginCredentials): Promise<StoredAuthSession> => {
      setIsSubmitting(true);
      setError(null);
      try {
        const nextSession = loginFn
          ? await loginFn(credentials)
          : await loginWithTaiga(apiBaseUrl, credentials);
        sessionRef.current = nextSession;
        saveStoredAuth(nextSession);
        setSession(nextSession);
        return nextSession;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to sign in.';
        setError(message);
        throw err;
      } finally {
        setIsSubmitting(false);
      }
    },
    [apiBaseUrl, loginFn]
  );

  const logout = useCallback(() => {
    sessionRef.current = null;
    clearStoredAuth();
    setSession(null);
    setError(null);
  }, []);

  const updateTokens = useCallback(
    (tokens: { auth_token: string; refresh?: string | null }) => {
      setSession((prev) => {
        const base = prev ?? sessionRef.current;
        const next: StoredAuthSession = {
          authToken: tokens.auth_token,
          refreshToken: tokens.refresh ?? base?.refreshToken ?? null,
          user: base?.user ?? null,
        };
        sessionRef.current = next;
        saveStoredAuth(next);
        return next;
      });
    },
    []
  );

  const updateUser = useCallback((user: AuthUser) => {
    setSession((prev) => {
      if (!prev) return prev;
      const next: StoredAuthSession = { ...prev, user };
      sessionRef.current = next;
      saveStoredAuth(next);
      return next;
    });
  }, []);

  const getLatestAuthToken = useCallback(() => sessionRef.current?.authToken ?? null, []);
  const getLatestRefreshToken = useCallback(() => sessionRef.current?.refreshToken ?? null, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      isAuthenticated: Boolean(session?.authToken),
      isSubmitting,
      error,
      login,
      logout,
      updateTokens,
      updateUser,
      getLatestAuthToken,
      getLatestRefreshToken,
      clearError,
    }),
    [
      session,
      isSubmitting,
      error,
      login,
      logout,
      updateTokens,
      updateUser,
      getLatestAuthToken,
      getLatestRefreshToken,
      clearError,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside <AuthProvider>');
  }
  return context;
}
