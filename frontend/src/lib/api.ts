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
  | "CANCELLED"
  | "EXPIRED";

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
  /** Cargo volume of the vehicle in m3 (backend default 36). */
  capacity_cbm?: number;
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

export type CargoCategory =
  | "GENERAL"
  | "FOOD"
  | "PERISHABLE"
  | "HAZARDOUS"
  | "FRAGILE"
  | "HEAVY_INDUSTRIAL";

export const CARGO_CATEGORIES: CargoCategory[] = [
  "GENERAL",
  "FOOD",
  "PERISHABLE",
  "HAZARDOUS",
  "FRAGILE",
  "HEAVY_INDUSTRIAL",
];

/** Optional 3D size / category fields shared by consignment payloads. */
export interface CargoDims {
  length_cm?: number | null;
  width_cm?: number | null;
  height_cm?: number | null;
  volume_cbm?: number | null;
  cargo_category?: CargoCategory;
}

export interface CreateConsignmentRequest extends CargoDims {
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

export interface ConsignmentSummary extends CargoDims {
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
  /** Signed e-PoD photo URL on delivered loads (contract PR #101). Relative `/uploads/...` or absolute (S3/R2). */
  pod_photo_url?: string | null;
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
  /** Vehicle cargo volume in m3 for the 3D capacity check. */
  vehicle_capacity_cbm?: number;
  allowed_cargo_categories?: CargoCategory[];
  enforce_curfew_windows?: boolean;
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
  /** Ops Admin geofence override code, sent after a 400 GEOFENCE_VIOLATION. */
  override_code?: string;
}

export interface DeliverVerifyRequest {
  otp: string;
  pod_photo_url: string;
  lat: number;
  lon: number;
  override_code?: string;
}

// --- C2. Disputes and driver ratings ---

export type DisputeReason = "DAMAGE" | "SHORTAGE" | "WRONG_ITEM" | "DELAY" | "OTHER";
export type DisputeStatus = "OPEN" | "UNDER_REVIEW" | "RESOLVED_REFUND" | "RESOLVED_RELEASE" | string;

export interface RaiseDisputeRequest {
  consignment_id: number;
  reason: DisputeReason;
  description: string;
  evidence_url?: string;
}

export interface Dispute {
  id: number;
  consignment_id: number;
  trip_id: number | null;
  raised_by_user_id: number;
  reason: DisputeReason;
  description: string;
  evidence_url: string | null;
  status: DisputeStatus;
  resolution_notes: string | null;
  created_at: string;
  resolved_at: string | null;
}

export interface RateDriverRequest {
  score: number;
  comment?: string;
}

export interface RateDriverResponse {
  id: number;
  score: number;
  reliability_score: number;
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

/** Resolve a possibly-relative asset URL (e.g. `/uploads/pod/...`) against the API origin. */
export function assetUrl(u: string): string {
  return /^https?:\/\//i.test(u) ? u : `${API_BASE_URL}${u}`;
}

const TOKEN_KEY = "backhaulx_access_token";
const REFRESH_KEY = "backhaulx_refresh_token";
const USER_KEY = "backhaulx_user";

/** Drop flags left in the browser by the old Demo/Live toggle so nobody stays stuck on stale mock state. */
function clearLegacyMockKeys(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem("backhaulx_mock_mode");
  window.localStorage.removeItem("backhaulx_mock_consignments");
}

export function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  if (COOKIE_MODE) {
    // The backend prefers a Bearer header over the cookie, so a stale token left over from Bearer mode
    // would shadow the valid HttpOnly cookie and cause 401s. Drop it and rely on the cookie.
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(REFRESH_KEY);
    return null;
  }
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
  // In cookie mode the tokens live in HttpOnly cookies, so they are never written to localStorage (XSS-safe).
  if (!COOKIE_MODE) {
    window.localStorage.setItem(TOKEN_KEY, accessToken);
    if (refreshToken) {
      window.localStorage.setItem(REFRESH_KEY, refreshToken);
    }
  }
  window.localStorage.setItem(USER_KEY, JSON.stringify(user));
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

/**
 * HttpOnly cookie sessions (issue #44). Off by default so the app keeps working against a backend
 * that has no cookie support; set NEXT_PUBLIC_AUTH_MODE=cookie once the backend with `X-Auth-Mode: cookie`
 * and CORS credentials is deployed. Bearer tokens are still sent when present.
 */
const COOKIE_MODE = process.env.NEXT_PUBLIC_AUTH_MODE === "cookie";

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m ? decodeURIComponent(m[1]) : null;
}

/** Extra fetch options for cookie mode: send cookies, tag auth calls, add the CSRF header on writes. */
function cookieInit(method: string, path: string): { credentials?: RequestCredentials; headers: Record<string, string> } {
  if (!COOKIE_MODE) return { headers: {} };
  const headers: Record<string, string> = {};
  if (path.startsWith("/api/v1/auth/")) headers["X-Auth-Mode"] = "cookie";
  if (["POST", "PUT", "PATCH", "DELETE"].includes(method.toUpperCase())) {
    const csrf = readCookie("bhx_csrf");
    if (csrf) headers["X-CSRF-Token"] = csrf;
  }
  return { credentials: "include", headers };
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
    // In cookie mode the refresh token travels as an HttpOnly cookie, so no stored token is needed.
    if (!refresh && !COOKIE_MODE) return false;
    try {
      const ck = cookieInit("POST", "/api/v1/auth/refresh");
      const res = await fetch(`${API_BASE_URL}/api/v1/auth/refresh`, {
        method: "POST",
        credentials: ck.credentials,
        headers: { "Content-Type": "application/json", ...ck.headers },
        // Cookie mode: send no body at all; the backend rejects `{}` (refresh_token is required in a body).
        body: refresh ? JSON.stringify({ refresh_token: refresh }) : undefined,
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

/**
 * Shared JSON fetch helper. Sibling modules (/hub, /invoice, /admin) should use this instead of raw
 * fetch(): it adds the Bearer header (Bearer mode) or credentials + X-CSRF-Token (cookie mode),
 * replays once after a single-flight 401 token refresh, and throws a typed ApiError.
 * `path` starts with `/api/v1/...`. A 204 response resolves to `undefined`.
 */
export async function request<T>(path: string, options: RequestInit = {}, retried = false): Promise<T> {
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

  const ck = cookieInit(options.method ?? "GET", path);
  Object.assign(headers, ck.headers);

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, { ...options, headers, credentials: ck.credentials });
  } catch {
    // Real network failure: show it, never substitute fake data.
    throw new ApiError(0, { ...NETWORK_ERROR });
  }
  if (res.status === 401 && (token || COOKIE_MODE) && !retried && !path.startsWith("/api/v1/auth/")) {
    // Access token expired: rotate once and replay the request.
    if (await refreshSession()) return request<T>(path, options, true);
  }
  if (!res.ok) throw await toApiError(res);
  if (res.status === 204) return undefined as T;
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
    const ck = cookieInit("POST", "/api/v1/auth/logout"); // read the CSRF cookie before anything clears
    clearAuthSession();
    if (!access && !COOKIE_MODE) return;
    try {
      await fetch(`${API_BASE_URL}/api/v1/auth/logout`, {
        method: "POST",
        credentials: ck.credentials,
        headers: { "Content-Type": "application/json", ...(access ? { Authorization: `Bearer ${access}` } : {}), ...ck.headers },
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
  async uploadFile(file: File, purpose: UploadPurpose, retried = false): Promise<UploadResponse> {
    const form = new FormData();
    form.append("purpose", purpose);
    form.append("file", file);
    const token = getAccessToken();
    const ck = cookieInit("POST", "/api/v1/uploads");
    let res: Response;
    try {
      res = await fetch(`${API_BASE_URL}/api/v1/uploads`, {
        method: "POST",
        credentials: ck.credentials,
        // No Content-Type: the browser sets the multipart boundary itself.
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...ck.headers },
        body: form,
      });
    } catch {
      throw new ApiError(0, { ...NETWORK_ERROR });
    }
    // Same expiry handling as request(): rotate once, then replay.
    if (res.status === 401 && (token || COOKIE_MODE) && !retried && (await refreshSession())) {
      return api.uploadFile(file, purpose, true);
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

  // Disputes and ratings (issue #43)
  async raiseDispute(body: RaiseDisputeRequest): Promise<Dispute> {
    return request<Dispute>("/api/v1/disputes", { method: "POST", body: JSON.stringify(body) });
  },

  async getMyDisputes(): Promise<Dispute[]> {
    return request<Dispute[]>("/api/v1/disputes/my", { method: "GET" });
  },

  async rateDriver(consignmentId: number, body: RateDriverRequest): Promise<RateDriverResponse> {
    return request<RateDriverResponse>(`/api/v1/consignments/${consignmentId}/rate`, {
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
