import { ApiError, getAccessToken, type ApiErrorPayload, type ConsignmentStatus } from "@/lib/api";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
const COOKIE_MODE = process.env.NEXT_PUBLIC_AUTH_MODE === "cookie";

export type HubScanType = "SCAN_IN" | "SCAN_OUT";

export interface HubScanRequest {
  consignment_id: number;
  hub_name: string;
  scan_type: HubScanType;
  lat?: number | null;
  lon?: number | null;
  notes?: string | null;
}

export interface HubScanCreateResponse {
  id: number;
  consignment_id: number;
  hub_name: string;
  scan_type: HubScanType;
  consignment_status: ConsignmentStatus;
  created_at: string;
}

export interface HubScanItem {
  id: number;
  consignment_id: number;
  hub_name: string;
  scan_type: HubScanType;
  lat: number | null;
  lon: number | null;
  notes: string | null;
  created_at: string;
}

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m ? decodeURIComponent(m[1]) : null;
}

async function hubRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getAccessToken();
  const method = (init.method ?? "GET").toUpperCase();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  if (COOKIE_MODE && ["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    const csrf = readCookie("bhx_csrf");
    if (csrf) headers["X-CSRF-Token"] = csrf;
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers,
      credentials: COOKIE_MODE ? "include" : undefined,
    });
  } catch {
    throw new ApiError(0, {
      error_code: "NETWORK_ERROR",
      message: "Could not reach the server. Check your connection and try again.",
    });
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

/**
 * Extract numeric consignment ID or BHX-XXXXXXXX tracking code from manual entry or scanned QR URL.
 */
export function extractTrackingInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const trackMatch = trimmed.match(/\/track\/([^/?#]+)/i);
  if (trackMatch?.[1]) {
    return decodeURIComponent(trackMatch[1]).trim().toUpperCase();
  }
  return trimmed.toUpperCase();
}

/**
 * Resolve a numeric ID directly or look up a BHX-XXXXXXXX code via GET /api/v1/consignments/{id}/track.
 */
export async function resolveConsignmentId(rawInput: string): Promise<number> {
  const token = extractTrackingInput(rawInput);
  if (!token) {
    throw new Error("Enter or scan a consignment ID or BHX- tracking code.");
  }
  if (/^\d+$/.test(token)) {
    const num = Number(token);
    if (!Number.isSafeInteger(num) || num <= 0) {
      throw new Error("Consignment ID must be a positive number.");
    }
    return num;
  }
  try {
    const snap = await hubRequest<{ id: number }>(
      `/api/v1/consignments/${encodeURIComponent(token)}/track`,
      { method: "GET" }
    );
    if (!snap || typeof snap.id !== "number") {
      throw new Error(`Could not resolve tracking code ${token}.`);
    }
    return snap.id;
  } catch (err) {
    if (err instanceof ApiError && err.status === 422) {
      throw new Error(
        `Tracking code lookup (${token}) is not enabled on this backend yet. Enter the numeric consignment ID instead.`
      );
    }
    throw err;
  }
}

export async function createHubScan(body: HubScanRequest): Promise<HubScanCreateResponse> {
  return hubRequest<HubScanCreateResponse>("/api/v1/hub/scans", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function listHubScans(consignmentId: number): Promise<HubScanItem[]> {
  return hubRequest<HubScanItem[]>(`/api/v1/hub/scans/${consignmentId}`, {
    method: "GET",
  });
}
