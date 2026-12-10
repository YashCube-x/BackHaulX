import { ApiError, getAccessToken, type ApiErrorPayload, type ConsignmentStatus } from "@/lib/api";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
const COOKIE_MODE = process.env.NEXT_PUBLIC_AUTH_MODE === "cookie";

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

export async function fetchConsignmentInvoice(consignmentId: number): Promise<ConsignmentInvoice> {
  const token = getAccessToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/v1/payments/consignments/${consignmentId}/invoice`, {
      method: "GET",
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

  return (await res.json()) as ConsignmentInvoice;
}
