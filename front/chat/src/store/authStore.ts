import { create } from "zustand";
import { connectSocket, disconnectSocket } from "../service/socket";
import { decodeJwtPayload, type AccessTokenPayload } from "../utils/jwt";

interface User {
  id?: number;
  username: string;
  role?: string;
}

interface AuthStore {
  accessToken: string | null;
  refreshToken: string | null;
  user: User | null;
  isAuthenticated: boolean;

  // Full login: stores both tokens, derives the user from the access token
  // payload, persists everything to localStorage, and (re)connects the socket.
  login: (accessToken: string, refreshToken: string) => void;

  // Called after a successful POST /auth/refresh. Updates only the tokens —
  // does not touch `user`, since the user's identity doesn't change on
  // refresh. Also reconnects the socket with the new access token so the
  // socket connection never keeps using an access token that's about to
  // (or already did) expire.
  updateAccessToken: (accessToken: string, refreshToken?: string) => void;

  // Clears everything: store state, localStorage, and disconnects the socket.
  // Safe to call even if already logged out.
  logout: () => void;
}

export const ACCESS_TOKEN_KEY = "chat_plugin_token";
export const REFRESH_TOKEN_KEY = "chat_plugin_refresh_token";
export const USER_KEY = "chat_plugin_user";

// Kept for backwards compatibility with any code that still imports the old
// name (the value/key itself is unchanged).
export const STORAGE_KEY = ACCESS_TOKEN_KEY;

const userFromAccessToken = (accessToken: string): User | null => {
  const payload = decodeJwtPayload<AccessTokenPayload>(accessToken);
  if (!payload) return null;
  return {
    id: payload.userId,
    username: payload.userName,
  };
};

const readStoredUser = (): User | null => {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
};

export const useAuthStore = create<AuthStore>((set) => ({
  accessToken: localStorage.getItem(ACCESS_TOKEN_KEY),
  refreshToken: localStorage.getItem(REFRESH_TOKEN_KEY),
  user: readStoredUser(),
  isAuthenticated: !!localStorage.getItem(ACCESS_TOKEN_KEY),

  login: (accessToken, refreshToken) => {
    const user = userFromAccessToken(accessToken);

    localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
    localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));

    set({
      accessToken,
      refreshToken,
      user,
      isAuthenticated: true,
    });

    connectSocket(accessToken);
  },

  updateAccessToken: (accessToken, refreshToken) => {
    localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
    if (refreshToken) {
      localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
    }

    set((state) => ({
      accessToken,
      refreshToken: refreshToken ?? state.refreshToken,
    }));

    // Reconnect the socket with the freshly refreshed token so the realtime
    // connection doesn't keep authenticating as an expired user.
    connectSocket(accessToken);
  },

  logout: () => {
    disconnectSocket();
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    set({
      accessToken: null,
      refreshToken: null,
      user: null,
      isAuthenticated: false,
    });
  },
}));
