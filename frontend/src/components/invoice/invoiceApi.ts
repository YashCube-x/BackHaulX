import {
  ApiError,
  clearAuthSession,
  getAccessToken,
  getStoredUser,
  saveAuthSession,
  type ApiErrorPayload,
  type ConsignmentStatus,
  type LoginResponse,
} from "@/lib/api";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
const COOKIE_MODE = process.env.NEXT_PUBLIC_AUTH_MODE === "cookie";
const REFRESH_KEY = "backhaulx_refresh_token";

export interface ConsignmentInvoice {
  invoice_number: string;
  sac_code: string;
  gst_rate_pct?: number;
  consignment_id: number;
  tracking_code?: string;
  title: string;
  status: ConsignmentStatus;
  settlement_status: string;
  pickup_name: string;
  dropoff_name: string;
  weight_kg: number;
  market_benchmark_inr: number;
  savings_inr: number;
  taxable_amount_inr: number;
  cgst_9_pct_inr: number;
  sgst_9_pct_inr: number;
  total_invoice_inr: number;
  trip_id: number | null;
  pod_photo_url: string | null;
  delivered_at: string | null;
  issued_at: string;
}

export function resolvePodPhotoHref(podPhotoUrl: string | null): string | null {
  if (!podPhotoUrl) return null;
  if (podPhotoUrl.startsWith("http://") || podPhotoUrl.startsWith("https://")) {
    return podPhotoUrl;
  }
  return `${API_BASE}${podPhotoUrl.startsWith("/") ? "" : "/"}${podPhotoUrl}`;
}

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m ? decodeURIComponent(m[1]) : null;
}

function cookieInit(method: string, path: string): {
  credentials?: RequestCredentials;
  headers: Record<string, string>;
} {
  if (!COOKIE_MODE) return { headers: {} };
  const headers: Record<string, string> = {};
  if (path.startsWith("/api/v1/auth/")) headers["X-Auth-Mode"] = "cookie";
  if (["POST", "PUT", "PATCH", "DELETE"].includes(method.toUpperCase())) {
    const csrf = readCookie("bhx_csrf");
    if (csrf) headers["X-CSRF-Token"] = csrf;
  }
  return { credentials: "include", headers };
}

let refreshing: Promise<boolean> | null = null;

/** Single-flight POST /api/v1/auth/refresh matching api.ts Bearer and cookie modes. */
function refreshInvoiceSession(): Promise<boolean> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const refresh =
      typeof window === "undefined" ? null : window.localStorage.getItem(REFRESH_KEY);
    if (!refresh && !COOKIE_MODE) return false;
    try {
      const ck = cookieInit("POST", "/api/v1/auth/refresh");
      const res = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
        method: "POST",
        credentials: ck.credentials,
        headers: { "Content-Type": "application/json", ...ck.headers },
        body: refresh ? JSON.stringify({ refresh_token: refresh }) : undefined,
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

async function invoiceRequest<T>(
  path: string,
  init: RequestInit = {},
  retried = false
): Promise<T> {
  const token = getAccessToken();
  const method = (init.method ?? "GET").toUpperCase();
  const ck = cookieInit(method, path);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init.headers as Record<string, string> | undefined),
    ...ck.headers,
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers,
      credentials: ck.credentials,
    });
  } catch {
    throw new ApiError(0, {
      error_code: "NETWORK_ERROR",
      message: "Could not reach the server. Check your connection and try again.",
    });
  }

  if (
    res.status === 401 &&
    (token || COOKIE_MODE) &&
    !retried &&
    !path.startsWith("/api/v1/auth/")
  ) {
    if (await refreshInvoiceSession()) {
      return invoiceRequest<T>(path, init, true);
    }
  }

  if (!res.ok) {
    let payload: ApiErrorPayload = {
      error_code: `HTTP_${res.status}`,
      message: res.statusText || "Request failed.",
    };
    try {
      const parsed = (await res.json()) as Partial<ApiErrorPayload>;
      if (parsed.error_code && parsed.message) {
        payload = {
          error_code: parsed.error_code,
          message: parsed.message,
          details: parsed.details,
        };
      }
    } catch {
      // Keep default HTTP error payload
    }
    throw new ApiError(res.status, payload);
  }

  return (await res.json()) as T;
}

export async function fetchConsignmentInvoice(
  consignmentId: number
): Promise<ConsignmentInvoice> {
  return invoiceRequest<ConsignmentInvoice>(
    `/api/v1/payments/consignments/${consignmentId}/invoice`,
    { method: "GET" }
  );
}
