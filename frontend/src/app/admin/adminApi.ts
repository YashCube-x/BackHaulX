"use client";

import {
  api,
  clearAuthSession,
  getAccessToken,
  getStoredUser,
  saveAuthSession,
  type LoginResponse,
} from "@/lib/api";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
const REFRESH_KEY = "backhaulx_refresh_token";

function readCsrfCookie(): string | null {
  if (typeof document === "undefined") return null;
  const hit = document.cookie.split("; ").find((row) => row.startsWith("bhx_csrf="));
  return hit ? decodeURIComponent(hit.split("=", 2)[1]) : null;
}

let refreshing: Promise<boolean> | null = null;

async function refreshAdminSession(): Promise<boolean> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const refresh =
      typeof window === "undefined" ? null : window.localStorage.getItem(REFRESH_KEY);
    try {
      const res = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(refresh ? { refresh_token: refresh } : {}),
      });
      if (res.ok) {
        const data = (await res.json()) as LoginResponse;
        const user = data.user ?? getStoredUser();
        if (!user) return false;
        saveAuthSession(data.access_token, user, data.refresh_token);
        return true;
      }
      if (res.status === 401 || res.status === 403) clearAuthSession();
      return false;
    } catch {
      return false;
    } finally {
      setTimeout(() => {
        refreshing = null;
      }, 0);
    }
  })();
  return refreshing;
}

/** Authenticated JSON fetch for `/admin` routes with single-flight 401 token refresh. */
export async function adminFetch<T>(
  path: string,
  init?: RequestInit,
  retried = false
): Promise<T> {
  const token = getAccessToken();
  const csrf = readCsrfCookie();
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(csrf ? { "X-CSRF-Token": csrf } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (res.status === 401 && !retried && (token || Boolean(getStoredUser()))) {
    if (await refreshAdminSession()) {
      return adminFetch<T>(path, init, true);
    }
  }
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload?.message || `Request failed (${res.status})`);
  }
  return payload as T;
}

/** Revoke server-side tokens (best effort) and clear local session for `/admin`. */
export async function adminLogout(): Promise<void> {
  await api.logout();
}
