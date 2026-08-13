// Minimal JWT payload decoder.
//
// This intentionally does NOT verify the signature — the frontend has no
// secret to verify with, and never should. We only ever read the payload of
// a token the backend itself just issued to us, purely to populate local UI
// state (userId / userName). The backend is the only place that performs
// real signature verification.

export interface AccessTokenPayload {
  userId: number;
  userName: string;
  type: "access";
  iat?: number;
  exp?: number;
}

export const decodeJwtPayload = <T = Record<string, unknown>>(
  token: string,
): T | null => {
  try {
    const base64Url = token.split(".")[1];
    if (!base64Url) return null;
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const json = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0"))
        .join(""),
    );
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
};

export const isTokenExpired = (token: string): boolean => {
  const payload = decodeJwtPayload<{ exp?: number }>(token);
  if (!payload?.exp) return true;
  // exp is in seconds; Date.now() is in ms.
  return Date.now() >= payload.exp * 1000;
};
