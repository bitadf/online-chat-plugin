import type {
  AxiosError,
  AxiosInstance,
  InternalAxiosRequestConfig,
} from "axios";
import axios from "axios";
import { useAuthStore } from "../store/authStore";

export const BASE_URL = "http://localhost:5000/api";
const api: AxiosInstance = axios.create({
  baseURL: BASE_URL,
  timeout: 15000,
  
});

declare module "axios" {
  export interface InternalAxiosRequestConfig {
    skipAuth?: boolean;
    // Internal flag set by the response interceptor once a request has
    // already been retried after a refresh, so we never retry the same
    // request a second time (no infinite loops).
    _retried?: boolean;
  }

  export interface AxiosRequestConfig {
    skipAuth?: boolean;
    _retried?: boolean;
  }
}

// ---------------------------------------------------------------------------
// Request interceptor: attach the access token to every request unless the
// caller explicitly opted out with `skipAuth` (used for /auth/login,
// /auth/register, and /auth/refresh itself).
// ---------------------------------------------------------------------------
api.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    if (config.skipAuth) {
      return config;
    }

    const token = useAuthStore.getState().accessToken;

    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    return config;
  },
  (error) => Promise.reject(error),
);

// ---------------------------------------------------------------------------
// Refresh concurrency control.
//
// If N requests all receive a 401 around the same time (e.g. five panels
// fetch data right as the access token expires), we must only call
// POST /auth/refresh ONCE. Every other 401 that arrives while a refresh is
// already in flight just waits on the same in-flight promise, then retries
// with whatever token that single refresh produced.
// ---------------------------------------------------------------------------
let refreshPromise: Promise<string> | null = null;

const performRefresh = async (): Promise<string> => {
  const refreshToken = useAuthStore.getState().refreshToken;
  if (!refreshToken) {
    throw new Error("No refresh token available");
  }

  // Plain axios call (not the `api` instance) so this request can never
  // recursively trigger the response interceptor below and refresh itself.
  const res = await axios.post<{
    success: boolean;
    accessToken?: string;
    refreshToken?: string;
    message?: string;
  }>(
    `${BASE_URL}/auth/refresh`,
    { token: refreshToken },
    { validateStatus: () => true },
  );

  if (!res.data.success || !res.data.accessToken) {
    throw new Error(res.data.message || "Refresh failed");
  }

  // The backend rotates the refresh token on every successful refresh, so we
  // must store the new one too — reusing the old refresh token after this
  // point will correctly be rejected by the backend.
  useAuthStore
    .getState()
    .updateAccessToken(res.data.accessToken, res.data.refreshToken);

  return res.data.accessToken;
};

const refreshAccessToken = (): Promise<string> => {
  if (!refreshPromise) {
    refreshPromise = performRefresh().finally(() => {
      // Once this refresh attempt settles (success or failure), clear the
      // shared promise so the *next* 401 triggers a fresh refresh instead of
      // reusing a resolved/rejected one.
      refreshPromise = null;
    });
  }
  return refreshPromise;
};

// ---------------------------------------------------------------------------
// Response interceptor: standardized error handling per status code.
//
//  401 -> the access token is missing/expired. Attempt exactly one refresh,
//         then retry the original request with the new token. If the
//         request that failed with 401 was itself the refresh call, or if
//         it has already been retried once, do not try again — log out
//         instead. This is what prevents infinite refresh loops.
//  403 -> the token (or refresh token) is invalid/revoked beyond repair.
//         Logging in again is the only way forward, so we log out.
//  5xx -> surfaced to the caller as-is; the caller decides how to show a
//         "server error" message. We do not log the user out for this.
//  Network errors (no `error.response` at all) -> also surfaced as-is and
//         never cause a logout, since the user's session may still be fine;
//         they just have no connectivity right now.
// ---------------------------------------------------------------------------
api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig | undefined;

    // Network error / no response at all (server down, offline, CORS, etc).
    // Never logout on this — it's not evidence the session is invalid.
    if (!error.response) {
      return Promise.reject(error);
    }

    const status = error.response.status;

    // Requests that opted out of auth (login/register/refresh) should never
    // trigger the refresh-and-retry dance, even if they come back 401/403 —
    // that status is meaningful on its own there (e.g. wrong password).
    if (!originalRequest || originalRequest.skipAuth) {
      return Promise.reject(error);
    }

    if (status === 401 && !originalRequest._retried) {
      originalRequest._retried = true;
      try {
        const newAccessToken = await refreshAccessToken();
        if (originalRequest.headers) {
          originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
        }
        return api(originalRequest);
      } catch {
        useAuthStore.getState().logout();
        return Promise.reject(error);
      }
    }

    // Either a 403, or a 401 that already went through one refresh+retry
    // cycle and failed again — either way, the session can't be salvaged.
    if (status === 401 || status === 403) {
      useAuthStore.getState().logout();
    }

    return Promise.reject(error);
  },
);

export interface Role {
  id: number;
  name: string;
  priority: number;
}
export interface registerReq {
  userName: string;
  password: string;
  phoneNumber: string;
  role: string;
}
export interface loginReq {
  userName: string;
  password: string;
}
export interface loginRes {
  success: boolean;
  accessToken?: string;
  refreshToken?: string;
  message?: string;
}
export interface registerRes {
  success: boolean;
  message?: string;
}
export interface roleDataRes {
  success: boolean;
  message?: string;
  data?: {
    id: number;
    name: string;
    priority: number;
  }[];
}
export interface LoginApiResponse {
  status: number;
  data: loginRes;
}
export interface Chat {
  userId: number;
  userName: string;
  role: string;
  chatId: string;
}
export interface ChatsRes {
  success: boolean;
  message?: string;
  data: Chat[];
}
export interface RoleUser {
  userName: string;
}
export interface RoleUsersRes {
  success: boolean;
  message?: string;
  count?: number;
  data?: RoleUser[];
}

export interface UsersRes {
  success: boolean;
  message?: string;
  data?: Record<string, string[]>;
}

// `login`, `register`, and the internal `performRefresh` are the only calls
// that legitimately need `skipAuth` + `validateStatus: () => true`: they run
// before we have a valid session (or, for refresh, must not recursively
// trigger the interceptor above). Every other endpoint goes through the
// normal interceptor pipeline so 401s actually reach it.
export const login = async (loginReq: loginReq): Promise<LoginApiResponse> => {
  const res = await api.post<loginRes>("/auth/login", loginReq, {
    validateStatus: () => true,
    skipAuth: true,
  });

  return {
    status: res.status,
    data: res.data,
  };
};

export const register = async (
  registerReq: registerReq,
): Promise<registerRes> => {
  const res = await api.post<registerRes>("/auth/register", registerReq, {
    validateStatus: () => true,
    skipAuth: true,
  });
  return res.data as registerRes;
};

// Explicit logout call — best-effort revocation of the refresh token on the
// server. The frontend clears local state regardless of whether this
// succeeds (see authStore.logout / the component calling this).
export const logoutApi = async (refreshToken: string | null): Promise<void> => {
  if (!refreshToken) return;
  try {
    await api.post(
      "/auth/logout",
      { token: refreshToken },
      { validateStatus: () => true, skipAuth: true },
    );
  } catch {
    // Logout proceeds locally even if the network call fails.
  }
};

export const getRoles = async (): Promise<roleDataRes> => {
  const res = await api.get<roleDataRes>("/roles", {
    skipAuth: true,
  });

  return res.data as roleDataRes;
};

export const getChats = async (): Promise<ChatsRes> => {
  const res = await api.get<ChatsRes>("/chats");
  return res.data as ChatsRes;
};

export const getUserByRole = async (
  roleId: number | string,
): Promise<RoleUsersRes> => {
  const res = await api.get<RoleUsersRes>(`/roles/${roleId}`);
  return res.data as RoleUsersRes;
};

export const getUsers = async (): Promise<UsersRes> => {
  const res = await api.get<UsersRes>("/users");
  return res.data;
};

export interface Message {
  id: number;
  time: string;
  senderId: number;
  text: string | null;
  fileName: string | null;
  fileUrl: string | null;
  mimeType: string | null;
  isDelete: number;
  isRead: number;
}

export interface GetMessageRes {
  success: boolean;
  data: Message[];
}
export const getMessages = async (chatId: string): Promise<GetMessageRes> => {
  // A newly-created chat has no rows yet; the backend represents that empty
  // state as a 400 with `messages: "chatId not found"`.
  const res = await api.get<GetMessageRes & { messages?: string; message?: string }>(
    `/messages/${chatId}`,
    { validateStatus: (status) => status === 200 || status === 400 },
  );
  if (res.status === 400 && res.data.messages === "chatId not found") {
    return { success: true, data: [] };
  }
  if (res.status !== 200) {
    throw new Error(res.data.message || "Failed to get messages");
  }
  return res.data as GetMessageRes;
};
export interface SendMessageRes {
  ids?: number[];
  success: boolean;
  message: string;
  fileSaved?: number;
}
interface SendMessageParams {
  chatId: string;
  message?: string;
  files?: File[];
}
export const sendMessage = async ({
  chatId,
  message,
  files,
}: SendMessageParams): Promise<SendMessageRes> => {
  if (files && files.length > 0) {
    const formData = new FormData();
    formData.append("chatId", chatId);
    if (message) formData.append("message", message);
    files.forEach((file) => {
      formData.append("files", file);
    });

    const res = await api.post<SendMessageRes>("/send-message", formData, {

    });

    return res.data as SendMessageRes;
  }

  const res = await api.post<SendMessageRes>(
    "/send-message",
    {
      chatId,
      message,
    },
    {
      headers: {
        "Content-Type": "application/json",
      },
    },
  );

  return res.data as SendMessageRes;
};

export interface CreateChatReq {
  receiverUsername: string;
}

export interface CreateChatRes {
  success: boolean;
  data?: {
    chatId: string;
  };
  message?: string;
}

export const createChat = async (
  body: CreateChatReq,
): Promise<CreateChatRes> => {
  const res = await api.post<CreateChatRes>("/chats", body);
  return res.data;
};

export interface UpdateMessageRes {
  success: boolean;
  message: string;
}

export const updateMessage = async (
  id: number,
  text: string,
): Promise<UpdateMessageRes> => {
  const res = await api.patch<UpdateMessageRes>(`/messages/${id}`, { text });
  return res.data;
};

export const deleteMessageApi = async (
  id: number,
  scope: "one" | "both",
  senderId: number,
) => {
  const res = await api.delete(
    `/messages/${id}?scope=${scope}&senderId=${senderId}`,
  );
  return res.data;
};

export const deleteChat = async (chatId: string) => {
  const res = await api.delete(`/chat/${encodeURIComponent(chatId)}`);
  return res.data as { success: boolean; message?: string };
};

export interface UserUpdate {
  userName?: string;
  password?: string;
  phoneNumber?: string;
  role?: string;
}

export const updateUser = async (userId: number, body: UserUpdate) => {
  const res = await api.patch("/user", body, { params: { id: userId } });
  return res.data as { success: boolean; message?: string };
};

export const addRole = async (roleName: string, priority?: number) => {
  const res = await api.post("/role", { roleName, priority });
  return res.data as { success: boolean; message?: string };
};

export const deleteRole = async (roleId: number) => {
  const res = await api.delete(`/role/${roleId}`);
  return res.data as { success: boolean; message?: string };
};

export const downloadFile = async (fileUrl: string): Promise<Blob> => {
  const res = await api.get<Blob>(fileUrl, { responseType: "blob" });
  return res.data;
};
