export interface AuthUser {
  id: number;
  username: string;
  fullName: string;
  email?: string;
  photo?: string | null;
}

export interface StoredAuthSession {
  authToken: string;
  refreshToken: string | null;
  user: AuthUser | null;
}

const AUTH_STORAGE_KEY = 'atf.auth.session';

function getStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function readStoredAuth(): StoredAuthSession | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAuthSession>;
    if (typeof parsed.authToken !== 'string' || parsed.authToken.length === 0) {
      return null;
    }
    return {
      authToken: parsed.authToken,
      refreshToken: typeof parsed.refreshToken === 'string' ? parsed.refreshToken : null,
      user:
        parsed.user &&
        typeof parsed.user === 'object' &&
        typeof parsed.user.id === 'number' &&
        typeof parsed.user.username === 'string'
          ? {
              id: parsed.user.id,
              username: parsed.user.username,
              fullName:
                typeof parsed.user.fullName === 'string'
                  ? parsed.user.fullName
                  : parsed.user.username,
              email: typeof parsed.user.email === 'string' ? parsed.user.email : undefined,
              photo: typeof parsed.user.photo === 'string' ? parsed.user.photo : null,
            }
          : null,
    };
  } catch {
    return null;
  }
}

export function saveStoredAuth(session: StoredAuthSession): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors in restricted browsing contexts.
  }
}

export function clearStoredAuth(): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(AUTH_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}
