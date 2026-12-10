// BackHaulX Shared Typed API Client — Strictly synced with API_CONTRACTS.md

export type UserRole =
  | "SELLER"
  | "CUSTOMER"
  | "DRIVER"
  | "ADMIN"
  | "HUB_STAFF";

export type ConsignmentStatus =
  | "CREATED"
  | "CORRIDOR_MATCHED"
  | "ASSIGNED"
  | "PICKED_UP"
  | "IN_TRANSIT"
  | "DELIVERED"
  | "SETTLED"
  | "CANCELLED";

export type KycStatus = "PENDING" | "VERIFIED" | "REJECTED";

export interface ApiErrorPayload {
  error_code: string;
  message: string;
  details?: Record<string, unknown>;
}

export class ApiError extends Error {
  status: number;
  error_code: string;
  details?: Record<string, unknown>;

  constructor(
    status: number,
    payload: ApiErrorPayload
  ) {
    super(payload.message);
    this.name = "ApiError";
    this.status = status;
    this.error_code = payload.error_code;
    this.details = payload.details;
  }
}

export interface AuthUser {
  id: number;
  name: string;
  phone?: string;
  email?: string;
  role: UserRole;
  kyc_status?: KycStatus;
}

// --- A. Authentication & KYC ---

export interface RegisterRequest {
  name: string;
  phone: string;
  email: string;
  password: string;
  role: UserRole;
}

export interface RegisterResponse {
  user_id: number;
  role: UserRole;
  access_token: string;
}

export interface LoginRequest {
  phone_or_email: string;
  password: string;
}

export interface LoginResponse {
  access_token: string;
  refresh_token: string;
  user: AuthUser;
}

export interface DriverKycRequest {
  license_no: string;
  vehicle_reg: string;
  capacity_kg: number;
  doc_url: string;
}

export interface DriverKycResponse {
  kyc_status: KycStatus;
}

export interface AdminDriverKycPatchRequest {
  status: "VERIFIED" | "REJECTED";
}

export interface AdminDriverKycPatchResponse {
  driver_id: number;
  kyc_status: KycStatus;
}

// --- B. Shipper / Customer Consignments ---

export interface QuoteRequest {
  origin_lat: number;
  origin_lon: number;
  dest_lat: number;
  dest_lon: number;
  weight_kg: number;
}

export interface QuoteResponse {
  market_rate_inr: number;
  pooled_rate_inr: number;
  savings_pct: number;
}

export interface CreateConsignmentRequest {
  title: string;
  weight_kg: number;
  pickup_name: string;
  pickup_lat: number;
  pickup_lon: number;
  dropoff_name: string;
  dropoff_lat: number;
  dropoff_lon: number;
  window_start: string;
  window_end: string;
}

export interface CreateConsignmentResponse {
  id: number;
  /** Opaque public tracking code, e.g. BHX-7K9M4P2X. */
  tracking_code: string;
  status: ConsignmentStatus;
  pickup_otp: string;
  delivery_otp: string;
}

export interface ConsignmentSummary {
  id: number;
  tracking_code: string;
  title: string;
  status: ConsignmentStatus;
  weight_kg: number;
  offered_rate: number;
  pickup_otp: string;
  delivery_otp: string;
  assigned_trip_id: number | null;
  // Stop details (API_CONTRACTS.md 3B). Optional in the type; the API fills them for /consignments/my.
  pickup_name?: string;
  pickup_lat?: number;
  pickup_lon?: number;
  dropoff_name?: string;
  dropoff_lat?: number;
  dropoff_lon?: number;
}

export interface ConsignmentTrackResponse {
  id: number;
  tracking_code?: string;
  /** Trip-scoped token for `/ws/track/{trip_id}?ws_token=`. */
  ws_token?: string | null;
  status: ConsignmentStatus;
  /** Present once a trip is assigned; lets /track/[id] open the WebSocket by itself. */
  trip_id?: number | null;
  driver_name: string | null;
  vehicle_reg: string | null;
  eta_minutes: number | null;
  last_lat: number | null;
  last_lon: number | null;
  route_polyline: string | null;
}

// --- A2. Uploads and payments ledger ---

export type UploadPurpose = "KYC_DOC" | "POD_PHOTO";

export interface UploadResponse {
  url: string;
}

export type LedgerEventType =
  | "SHIPPER_ESCROW_LOCK"
  | "DRIVER_ADVANCE_60"
  | "DRIVER_SETTLEMENT_40"
  | "REFUND";

export interface LedgerEntry {
  id: number;
  consignment_id: number | null;
  trip_id: number | null;
  user_id: number | null;
  event_type: LedgerEventType;
  amount_inr: number;
  gateway_ref: string | null;
  status: string;
  created_at: string;
}

// --- C. Driver Trip Matching & Execution ---

export interface TripMatchRequest {
  origin_name: string;
  origin_lat: number;
  origin_lon: number;
  dest_name: string;
  dest_lat: number;
  dest_lon: number;
  vehicle_capacity_kg: number;
  deadline_minutes: number;
  buffer_meters: number;
}

export interface TripEconomics {
  gross_billing: number;
  detour_cost: number;
  net_profit: number;
  advance_60_pct: number;
}

export interface TripMatchResponse {
  trip_id: number;
  job_status: string;
  matched_consignments: ConsignmentSummary[];
  route_steps: Array<Record<string, unknown>>;
  economics: TripEconomics;
}

export interface TripAcceptResponse {
  trip_id: number;
  status: "ASSIGNED";
  advance_amount: number;
  google_maps_url: string;
}

/** GET /api/v1/trips/active (API_CONTRACTS.md 3C): the driver's open trip, or null. */
export interface ActiveTripResponse {
  trip_id: number;
  status: "ASSIGNED" | "IN_PROGRESS";
  origin_name: string;
  dest_name: string;
  advance_amount: number;
  google_maps_url: string;
  consignments: ConsignmentSummary[];
}

export interface TripDeclineResponse {
  trip_id: number;
  status: "DECLINED";
}

export interface TripLocationRequest {
  lat: number;
  lon: number;
  speed_kmh: number;
  heading: number;
}

export interface PickupVerifyRequest {
  otp: string;
  lat: number;
  lon: number;
}

export interface DeliverVerifyRequest {
  otp: string;
  pod_photo_url: string;
  lat: number;
  lon: number;
}

// --- D. WebSocket Payloads ---

export interface WsLocationUpdate {
  event: "LOCATION_UPDATE";
  trip_id: number;
  lat: number;
  lon: number;
  speed_kmh: number;
  eta_minutes: number;
  timestamp: string;
}

export interface WsStatusChange {
  event: "STATUS_CHANGE";
  consignment_id: number;
  new_status: ConsignmentStatus;
  timestamp: string;
}

export type WsTrackEvent = WsLocationUpdate | WsStatusChange;

// --- Storage & Config Helpers ---

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

const TOKEN_KEY = "backhaulx_access_token";
const REFRESH_KEY = "backhaulx_refresh_token";
const USER_KEY = "backhaulx_user";

/**
 * Demo mode is gone: the app always talks to the real API.
 * Temporary shim so `app/admin/page.tsx` (Suryansh's cleanup, issue #31) still compiles; delete it
 * once that file no longer imports it.
 */
export function isMockMode(): boolean {
  return false;
}

/** Drop flags left in the browser by the old Demo/Live toggle so nobody stays stuck on stale mock state. */
function clearLegacyMockKeys(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem("backhaulx_mock_mode");
  window.localStorage.removeItem("backhaulx_mock_consignments");
}

export function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser(): AuthUser | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

export function saveAuthSession(
  accessToken: string,
  user: AuthUser,
  refreshToken?: string
): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(TOKEN_KEY, accessToken);
  window.localStorage.setItem(USER_KEY, JSON.stringify(user));
  if (refreshToken) {
    window.localStorage.setItem(REFRESH_KEY, refreshToken);
  }
  window.dispatchEvent(new CustomEvent("backhaulx:auth-change", { detail: user }));
}

export function clearAuthSession(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(REFRESH_KEY);
  window.localStorage.removeItem(USER_KEY);
  window.dispatchEvent(new CustomEvent("backhaulx:auth-change", { detail: null }));
}

/** Write the user to storage only when something changed, so listeners are not woken for nothing. */
function syncStoredUser(next: AuthUser): void {
  if (typeof window === "undefined") return;
  const cur = getStoredUser();
  if (cur && JSON.stringify(cur) === JSON.stringify(next)) return;
  window.localStorage.setItem(USER_KEY, JSON.stringify(next));
  window.dispatchEvent(new CustomEvent("backhaulx:auth-change", { detail: next }));
}

// --- Core Fetch Wrapper ---

async function toApiError(res: Response): Promise<ApiError> {
  let errPayload: ApiErrorPayload = {
    error_code: `HTTP_${res.status}`,
    message: res.statusText || "Request failed",
  };
  try {
    const parsed = (await res.json()) as Partial<ApiErrorPayload>;
    if (parsed.error_code && parsed.message) {
      errPayload = { error_code: parsed.error_code, message: parsed.message, details: parsed.details };
    }
  } catch {
    // Keep default HTTP error payload
  }
  return new ApiError(res.status, errPayload);
}

let legacyCleaned = false;

const NETWORK_ERROR = {
  error_code: "NETWORK_ERROR",
  message: "Could not reach the server. Check your connection and try again.",
} as const;

// A burst of 401s must trigger only one POST /auth/refresh.
let refreshing: Promise<boolean> | null = null;

/**
 * POST /api/v1/auth/refresh (3A). Returns true when new tokens were stored. A rejected refresh token
 * (401/403) ends the session; a missing endpoint (404/405) or a network error leaves it alone.
 */
function refreshSession(): Promise<boolean> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const refresh = typeof window === "undefined" ? null : window.localStorage.getItem(REFRESH_KEY);
    if (!refresh) return false;
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: refresh }),
      });
      if (res.ok) {
        const data = (await res.json()) as LoginResponse;
        saveAuthSession(data.access_token, data.user ?? getStoredUser()!, data.refresh_token);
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

async function request<T>(path: string, options: RequestInit = {}, retried = false): Promise<T> {
  if (!legacyCleaned) {
    legacyCleaned = true;
    clearLegacyMockKeys();
  }

  const token = getAccessToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  } catch {
    // Real network failure: show it, never substitute fake data.
    throw new ApiError(0, { ...NETWORK_ERROR });
  }
  if (res.status === 401 && token && !retried && !path.startsWith("/api/v1/auth/")) {
    // Access token expired: rotate once and replay the request.
    if (await refreshSession()) return request<T>(path, options, true);
  }
  if (!res.ok) throw await toApiError(res);
  return (await res.json()) as T;
}

// --- Public API Methods ---

export const api = {
  // Auth
  async register(body: RegisterRequest): Promise<RegisterResponse> {
    const res = await request<RegisterResponse>("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify(body),
    });
    saveAuthSession(res.access_token, {
      id: res.user_id,
      name: body.name,
      phone: body.phone,
      email: body.email,
      role: res.role,
    });
    return res;
  },

  async login(body: LoginRequest): Promise<LoginResponse> {
    const res = await request<LoginResponse>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify(body),
    });
    saveAuthSession(res.access_token, res.user, res.refresh_token);
    return res;
  },

  /**
   * POST /api/v1/auth/logout (3A): revoke the tokens server-side, then always clear the local session.
   * Best effort: an offline or older backend must never block signing out.
   */
  async logout(): Promise<void> {
    if (typeof window === "undefined") return;
    // Capture the tokens, sign out locally first (so the UI can navigate at once), then revoke.
    const access = getAccessToken();
    const refresh = window.localStorage.getItem(REFRESH_KEY);
    clearAuthSession();
    if (!access) return;
    try {
      await fetch(`${API_BASE_URL}/api/v1/auth/logout`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${access}` },
        body: JSON.stringify(refresh ? { refresh_token: refresh } : {}),
      });
    } catch {
      /* ignore: the local sign-out already happened */
    }
  },

  /**
   * GET /api/v1/auth/me: the signed-in user with a fresh kyc_status. Keeps `backhaulx_user` in sync
   * (and emits `backhaulx:auth-change`) when anything changed. Returns null if the endpoint is not
   * deployed yet (404/405) or the session is gone, so callers can simply stop polling.
   */
  async getMe(): Promise<AuthUser | null> {
    let me: AuthUser;
    try {
      me = await request<AuthUser>("/api/v1/auth/me", { method: "GET" });
    } catch (e) {
      if (e instanceof ApiError && (e.status === 404 || e.status === 405 || e.status === 401)) return null;
      throw e;
    }
    syncStoredUser(me);
    return me;
  },

  /** POST /api/v1/uploads (A2). Returns the url to send as doc_url / pod_photo_url. */
  async uploadFile(file: File, purpose: UploadPurpose): Promise<UploadResponse> {
    const form = new FormData();
    form.append("purpose", purpose);
    form.append("file", file);
    const token = getAccessToken();
    let res: Response;
    try {
      res = await fetch(`${API_BASE_URL}/api/v1/uploads`, {
        method: "POST",
        // No Content-Type: the browser sets the multipart boundary itself.
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: form,
      });
    } catch {
      throw new ApiError(0, {
        error_code: "NETWORK_ERROR",
        message: "Could not reach the server. Check your connection and try again.",
      });
    }
    if (!res.ok) throw await toApiError(res);
    return (await res.json()) as UploadResponse;
  },

  async submitDriverKyc(body: DriverKycRequest): Promise<DriverKycResponse> {
    const res = await request<DriverKycResponse>("/api/v1/drivers/kyc", {
      method: "POST",
      body: JSON.stringify(body),
    });
    const u = getStoredUser();
    if (u && u.kyc_status !== res.kyc_status) syncStoredUser({ ...u, kyc_status: res.kyc_status });
    return res;
  },

  // Consignments & Quotes
  async getQuote(body: QuoteRequest): Promise<QuoteResponse> {
    return request<QuoteResponse>("/api/v1/consignments/quote", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },

  async createConsignment(body: CreateConsignmentRequest): Promise<CreateConsignmentResponse> {
    return request<CreateConsignmentResponse>("/api/v1/consignments", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },

  async getMyConsignments(): Promise<ConsignmentSummary[]> {
    return request<ConsignmentSummary[]>("/api/v1/consignments/my", { method: "GET" });
  },

  async trackConsignment(id: number | string): Promise<ConsignmentTrackResponse> {
    return request<ConsignmentTrackResponse>(`/api/v1/consignments/${encodeURIComponent(String(id))}/track`, { method: "GET" });
  },

  // Driver endpoints (typed here for shared usage)
  async matchTrip(body: TripMatchRequest): Promise<TripMatchResponse> {
    return request<TripMatchResponse>("/api/v1/trips/match", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },

  /** GET /api/v1/trips/active (3C). Resolves to null when the driver has no open trip. */
  async getActiveTrip(): Promise<ActiveTripResponse | null> {
    return request<ActiveTripResponse | null>("/api/v1/trips/active", { method: "GET" });
  },

  /** Pass `consignmentIds` to accept only part of the bundle (3C); omit to accept all. */
  async acceptTrip(tripId: number, consignmentIds?: number[]): Promise<TripAcceptResponse> {
    return request<TripAcceptResponse>(`/api/v1/trips/${tripId}/accept`, {
      method: "POST",
      ...(consignmentIds ? { body: JSON.stringify({ consignment_ids: consignmentIds }) } : {}),
    });
  },

  /** GET /api/v1/payments/ledger: the signed-in user's escrow/payout entries. */
  async getLedger(): Promise<LedgerEntry[]> {
    return request<LedgerEntry[]>("/api/v1/payments/ledger", { method: "GET" });
  },

  async declineTrip(tripId: number): Promise<TripDeclineResponse> {
    return request<TripDeclineResponse>(`/api/v1/trips/${tripId}/decline`, { method: "POST" });
  },

  async sendTripLocation(tripId: number, body: TripLocationRequest): Promise<{ ok: boolean }> {
    return request<{ ok: boolean }>(`/api/v1/trips/${tripId}/location`, {
      method: "POST",
      body: JSON.stringify(body),
    });
  },

  async verifyPickup(consignmentId: number, body: PickupVerifyRequest): Promise<{ status: ConsignmentStatus }> {
    return request<{ status: ConsignmentStatus }>(`/api/v1/consignments/${consignmentId}/pickup-verify`, {
      method: "POST",
      body: JSON.stringify(body),
    });
  },

  async verifyDelivery(
    consignmentId: number,
    body: DeliverVerifyRequest
  ): Promise<{ status: ConsignmentStatus; settlement_status: string }> {
    return request<{ status: ConsignmentStatus; settlement_status: string }>(
      `/api/v1/consignments/${consignmentId}/deliver-verify`,
      { method: "POST", body: JSON.stringify(body) }
    );
  },
};
