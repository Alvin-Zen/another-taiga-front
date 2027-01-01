export interface AuthUser {
  id: number;
  username: string;
  fullName: string;
  email?: string;
  photo?: string | null;
  lang?: string;
}

export interface StoredAuthSession {
  authToken: string;
  refreshToken: string | null;
  user: AuthUser | null;
}

const AUTH_STORAGE_KEY = 'atf.auth.session';
const SAME_ORIGIN_TOKEN_KEY = 'token';
const SAME_ORIGIN_REFRESH_KEY = 'refresh';
const SAME_ORIGIN_USER_KEY = 'userInfo';

function getStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function parseStoredStringValue(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (typeof parsed === 'string' && parsed.trim().length > 0) {
      return parsed.trim();
    }
    return null;
  } catch {
    return trimmed;
  }
}

function parseSameOriginUser(raw: string | null): AuthUser | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.id !== 'number' || typeof parsed.username !== 'string') return null;
    const fullNameCandidate =
      typeof parsed.full_name_display === 'string' && parsed.full_name_display.trim().length > 0
        ? parsed.full_name_display
        : typeof parsed.full_name === 'string' && parsed.full_name.trim().length > 0
          ? parsed.full_name
          : parsed.username;
    return {
      id: parsed.id,
      username: parsed.username,
      fullName: fullNameCandidate,
      email: typeof parsed.email === 'string' ? parsed.email : undefined,
      photo: typeof parsed.photo === 'string' ? parsed.photo : null,
      lang: typeof parsed.lang === 'string' ? parsed.lang : undefined,
    };
  } catch {
    return null;
  }
}

export function readStoredAuth(): StoredAuthSession | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(AUTH_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredAuthSession>;
      if (typeof parsed.authToken === 'string' && parsed.authToken.length > 0) {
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
                  lang: typeof parsed.user.lang === 'string' ? parsed.user.lang : undefined,
                }
              : null,
        };
      }
    }

    // Seamless same-origin session upgrade when replacing an active Taiga 6 frontend container
    const fallbackToken = parseStoredStringValue(storage.getItem(SAME_ORIGIN_TOKEN_KEY));
    if (fallbackToken) {
      const fallbackRefresh = parseStoredStringValue(storage.getItem(SAME_ORIGIN_REFRESH_KEY));
      const fallbackUser = parseSameOriginUser(storage.getItem(SAME_ORIGIN_USER_KEY));
      return {
        authToken: fallbackToken,
        refreshToken: fallbackRefresh,
        user: fallbackUser,
      };
    }

    return null;
  } catch {
    return null;
  }
}

export function saveStoredAuth(session: StoredAuthSession): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
    if (
      storage.getItem(SAME_ORIGIN_TOKEN_KEY) !== null ||
      storage.getItem(SAME_ORIGIN_REFRESH_KEY) !== null ||
      storage.getItem(SAME_ORIGIN_USER_KEY) !== null
    ) {
      storage.setItem(SAME_ORIGIN_TOKEN_KEY, JSON.stringify(session.authToken));
      if (session.refreshToken) {
        storage.setItem(SAME_ORIGIN_REFRESH_KEY, JSON.stringify(session.refreshToken));
      } else {
        storage.removeItem(SAME_ORIGIN_REFRESH_KEY);
      }
      if (session.user) {
        storage.setItem(
          SAME_ORIGIN_USER_KEY,
          JSON.stringify({
            id: session.user.id,
            username: session.user.username,
            full_name_display: session.user.fullName,
            email: session.user.email,
            photo: session.user.photo ?? null,
            lang: session.user.lang,
          })
        );
      } else {
        storage.removeItem(SAME_ORIGIN_USER_KEY);
      }
    }
  } catch {
    // Ignore storage quota errors in restricted browsing contexts.
  }
}

export function clearStoredAuth(): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(AUTH_STORAGE_KEY);
    storage.removeItem(SAME_ORIGIN_TOKEN_KEY);
    storage.removeItem(SAME_ORIGIN_REFRESH_KEY);
    storage.removeItem(SAME_ORIGIN_USER_KEY);
  } catch {
    // Ignore storage errors.
  }
}
