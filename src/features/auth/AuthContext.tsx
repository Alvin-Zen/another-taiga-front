import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { loginWithTaiga, type LoginCredentials } from './authApi';
import {
  clearStoredAuth,
  readStoredAuth,
  saveStoredAuth,
  type StoredAuthSession,
} from './authStorage';

export interface AuthContextValue {
  session: StoredAuthSession | null;
  isAuthenticated: boolean;
  isSubmitting: boolean;
  error: string | null;
  login: (credentials: LoginCredentials) => Promise<StoredAuthSession>;
  logout: () => void;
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
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const login = useCallback(
    async (credentials: LoginCredentials): Promise<StoredAuthSession> => {
      setIsSubmitting(true);
      setError(null);
      try {
        const nextSession = loginFn
          ? await loginFn(credentials)
          : await loginWithTaiga(apiBaseUrl, credentials);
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
    clearStoredAuth();
    setSession(null);
    setError(null);
  }, []);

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
      clearError,
    }),
    [session, isSubmitting, error, login, logout, clearError]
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
