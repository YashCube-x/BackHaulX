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
  status: ConsignmentStatus;
  pickup_otp: string;
  delivery_otp: string;
}

export interface ConsignmentSummary {
  id: number;
  title: string;
  status: ConsignmentStatus;
  weight_kg: number;
  offered_rate: number;
  pickup_otp: string;
  delivery_otp: string;
  assigned_trip_id: number | null;
  // Stop details (API_CONTRACTS.md 3B). Optional: demo data does not carry them.
  pickup_name?: string;
  pickup_lat?: number;
  pickup_lon?: number;
  dropoff_name?: string;
  dropoff_lat?: number;
  dropoff_lon?: number;
}

export interface ConsignmentTrackResponse {
  id: number;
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
const MOCK_MODE_KEY = "backhaulx_mock_mode";
const MOCK_CONSIGNMENTS_KEY = "backhaulx_mock_consignments";

export function isMockMode(): boolean {
  if (typeof window === "undefined") {
    return process.env.NEXT_PUBLIC_USE_MOCK_API !== "false";
  }
  const stored = window.localStorage.getItem(MOCK_MODE_KEY);
  if (stored !== null) {
    return stored === "true";
  }
  // Demo / Mock API Mode is ON by default for instant offline testing
  return process.env.NEXT_PUBLIC_USE_MOCK_API !== "false";
}

export function setMockMode(enabled: boolean): void {
  if (typeof window !== "undefined") {
    window.localStorage.setItem(MOCK_MODE_KEY, String(enabled));
    window.dispatchEvent(new CustomEvent("backhaulx:mock-change", { detail: enabled }));
  }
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

// --- Offline Mock Data & Calculations ---

function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function generateOtp(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

const INITIAL_MOCK_CONSIGNMENTS: ConsignmentSummary[] = [
  {
    id: 108,
    title: "Leather Footwear Cartons (Agra -> Kanpur)",
    status: "IN_TRANSIT",
    weight_kg: 1200,
    offered_rate: 3150,
    pickup_otp: "4821",
    delivery_otp: "7394",
    assigned_trip_id: 42,
  },
  {
    id: 109,
    title: "Brass Hardware Pallets (Aligarh -> Kanpur)",
    status: "ASSIGNED",
    weight_kg: 850,
    offered_rate: 2480,
    pickup_otp: "6190",
    delivery_otp: "2048",
    assigned_trip_id: 42,
  },
  {
    id: 112,
    title: "Auto Spare Parts (Agra -> Etawah)",
    status: "CORRIDOR_MATCHED",
    weight_kg: 620,
    offered_rate: 1690,
    pickup_otp: "3517",
    delivery_otp: "8842",
    assigned_trip_id: null,
  },
  {
    id: 104,
    title: "Packaging Rolls (Firozabad -> Kanpur)",
    status: "DELIVERED",
    weight_kg: 1500,
    offered_rate: 3420,
    pickup_otp: "9012",
    delivery_otp: "5531",
    assigned_trip_id: 39,
  },
];

function loadMockConsignments(): ConsignmentSummary[] {
  if (typeof window === "undefined") return INITIAL_MOCK_CONSIGNMENTS;
  const raw = window.localStorage.getItem(MOCK_CONSIGNMENTS_KEY);
  if (!raw) {
    window.localStorage.setItem(
      MOCK_CONSIGNMENTS_KEY,
      JSON.stringify(INITIAL_MOCK_CONSIGNMENTS)
    );
    return INITIAL_MOCK_CONSIGNMENTS;
  }
  try {
    return JSON.parse(raw) as ConsignmentSummary[];
  } catch {
    return INITIAL_MOCK_CONSIGNMENTS;
  }
}

function saveMockConsignments(list: ConsignmentSummary[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(MOCK_CONSIGNMENTS_KEY, JSON.stringify(list));
}

function computeMockQuote(req: QuoteRequest): QuoteResponse {
  const straightKm = haversineKm(
    req.origin_lat,
    req.origin_lon,
    req.dest_lat,
    req.dest_lon
  );
  const highwayKm = Math.max(40, straightKm * 1.18);
  const weightTons = Math.max(0.25, req.weight_kg / 1000);
  // Dedicated FTL/outstation market rate vs marginal detour pooled rate
  const market_rate_inr = Math.round(highwayKm * 28 + weightTons * 1100);
  const pooled_rate_inr = Math.round(highwayKm * 10.5 + weightTons * 650);
  const savings_pct = Math.max(
    18,
    Math.min(
      68,
      Math.round(((market_rate_inr - pooled_rate_inr) / market_rate_inr) * 100)
    )
  );
  return { market_rate_inr, pooled_rate_inr, savings_pct };
}

// --- Core Fetch Wrapper with Optional Offline Mock Fallback ---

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

async function request<T>(
  path: string,
  options: RequestInit = {},
  mockHandler?: () => T
): Promise<T> {
  if (isMockMode() && mockHandler) {
    await new Promise((r) => setTimeout(r, 220));
    return mockHandler();
  }

  const token = getAccessToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  try {
    const res = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
    });

    if (!res.ok) throw await toApiError(res);

    return (await res.json()) as T;
  } catch (err) {
    // Auto-fallback to mock data when backend is unreachable in offline dev
    if (
      err instanceof TypeError &&
      mockHandler &&
      process.env.NEXT_PUBLIC_DISABLE_AUTO_MOCK !== "true"
    ) {
      setMockMode(true);
      return mockHandler();
    }
    throw err;
  }
}

// --- Public API Methods ---

export const api = {
  // Auth
  async register(body: RegisterRequest): Promise<RegisterResponse> {
    const res = await request<RegisterResponse>(
      "/api/v1/auth/register",
      {
        method: "POST",
        body: JSON.stringify(body),
      },
      () => {
        const userId = Math.floor(100 + Math.random() * 900);
        const token = `mock_jwt_${userId}_${body.role}`;
        saveAuthSession(token, {
          id: userId,
          name: body.name,
          phone: body.phone,
          email: body.email,
          role: body.role,
        });
        return {
          user_id: userId,
          role: body.role,
          access_token: token,
        };
      }
    );
    // Live mode: the mock handler did not run, so store the session here.
    if (getAccessToken() !== res.access_token) {
      saveAuthSession(res.access_token, {
        id: res.user_id,
        name: body.name,
        phone: body.phone,
        email: body.email,
        role: res.role,
      });
    }
    return res;
  },

  /** `mockRole` is used only in demo mode; the live API decides the role itself. */
  async login(body: LoginRequest, mockRole: UserRole = "SELLER"): Promise<LoginResponse> {
    const res = await request<LoginResponse>(
      "/api/v1/auth/login",
      {
        method: "POST",
        body: JSON.stringify(body),
      },
      () => {
        const user: AuthUser = {
          id: 12,
          name: mockRole === "DRIVER"
            ? "Rajesh Kumar"
            : mockRole === "ADMIN" || mockRole === "HUB_STAFF"
            ? "Ops Staff"
            : body.phone_or_email.includes("@")
            ? body.phone_or_email.split("@")[0]
            : "Agra Footwear MSME",
          email: body.phone_or_email.includes("@")
            ? body.phone_or_email
            : "dispatch@agrafootwear.in",
          phone: body.phone_or_email.includes("@")
            ? "+91 9876543210"
            : body.phone_or_email,
          role: mockRole,
          kyc_status: mockRole === "DRIVER" ? "VERIFIED" : undefined,
        };
        const res: LoginResponse = {
          access_token: `mock_jwt_${mockRole.toLowerCase()}_12`,
          refresh_token: `mock_refresh_${mockRole.toLowerCase()}_12`,
          user,
        };
        saveAuthSession(res.access_token, res.user, res.refresh_token);
        return res;
      }
    );
    // Live mode: persist the JWT and user so RoleGate and reloads keep working.
    if (getAccessToken() !== res.access_token) {
      saveAuthSession(res.access_token, res.user, res.refresh_token);
    }
    return res;
  },

  /** POST /api/v1/uploads (A2). Returns the url to send as doc_url / pod_photo_url. */
  async uploadFile(file: File, purpose: UploadPurpose): Promise<UploadResponse> {
    if (isMockMode()) {
      await new Promise((r) => setTimeout(r, 220));
      return { url: URL.createObjectURL(file) };
    }
    const form = new FormData();
    form.append("purpose", purpose);
    form.append("file", file);
    const token = getAccessToken();
    const res = await fetch(`${API_BASE_URL}/api/v1/uploads`, {
      method: "POST",
      // No Content-Type: the browser sets the multipart boundary itself.
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: form,
    });
    if (!res.ok) throw await toApiError(res);
    return (await res.json()) as UploadResponse;
  },

  async submitDriverKyc(body: DriverKycRequest): Promise<DriverKycResponse> {
    return request<DriverKycResponse>(
      "/api/v1/drivers/kyc",
      { method: "POST", body: JSON.stringify(body) },
      () => ({ kyc_status: "PENDING" })
    );
  },

  // Consignments & Quotes
  async getQuote(body: QuoteRequest): Promise<QuoteResponse> {
    return request<QuoteResponse>(
      "/api/v1/consignments/quote",
      {
        method: "POST",
        body: JSON.stringify(body),
      },
      () => computeMockQuote(body)
    );
  },

  async createConsignment(
    body: CreateConsignmentRequest
  ): Promise<CreateConsignmentResponse> {
    return request<CreateConsignmentResponse>(
      "/api/v1/consignments",
      {
        method: "POST",
        body: JSON.stringify(body),
      },
      () => {
        const existing = loadMockConsignments();
        const nextId =
          existing.reduce((max, item) => Math.max(max, item.id), 100) + 1;
        const pickup_otp = generateOtp();
        const delivery_otp = generateOtp();
        const quote = computeMockQuote({
          origin_lat: body.pickup_lat,
          origin_lon: body.pickup_lon,
          dest_lat: body.dropoff_lat,
          dest_lon: body.dropoff_lon,
          weight_kg: body.weight_kg,
        });

        const newSummary: ConsignmentSummary = {
          id: nextId,
          title: body.title,
          status: "CREATED",
          weight_kg: body.weight_kg,
          offered_rate: quote.pooled_rate_inr,
          pickup_otp,
          delivery_otp,
          assigned_trip_id: null,
        };
        saveMockConsignments([newSummary, ...existing]);

        return {
          id: nextId,
          status: "CREATED",
          pickup_otp,
          delivery_otp,
        };
      }
    );
  },

  async getMyConsignments(): Promise<ConsignmentSummary[]> {
    return request<ConsignmentSummary[]>(
      "/api/v1/consignments/my",
      { method: "GET" },
      () => loadMockConsignments()
    );
  },

  async trackConsignment(id: number): Promise<ConsignmentTrackResponse> {
    return request<ConsignmentTrackResponse>(
      `/api/v1/consignments/${id}/track`,
      { method: "GET" },
      () => ({
        id,
        status: "IN_TRANSIT",
        driver_name: "Rajesh Yadav",
        vehicle_reg: "UP-80-BT-4912",
        eta_minutes: 115,
        last_lat: 26.7854,
        last_lon: 79.0215,
        route_polyline: null,
      })
    );
  },

  // Driver endpoints (typed here for shared usage)
  async matchTrip(body: TripMatchRequest): Promise<TripMatchResponse> {
    return request<TripMatchResponse>(
      "/api/v1/trips/match",
      {
        method: "POST",
        body: JSON.stringify(body),
      },
      () => {
        const offer = (
          id: number,
          title: string,
          weight_kg: number,
          offered_rate: number
        ): ConsignmentSummary => ({
          id,
          title,
          status: "CORRIDOR_MATCHED",
          weight_kg,
          offered_rate,
          pickup_otp: "",
          delivery_otp: "",
          assigned_trip_id: 4201,
        });
        const matched = [
          offer(901, "Hardware pallets · Agra → Etawah", 850, 2100),
          offer(902, "Glassware cartons · Firozabad → Kanpur", 500, 1450),
          offer(903, "Textile bales · Agra → Kanpur", 1100, 2800),
        ];
        const gross = matched.reduce((s, c) => s + c.offered_rate, 0);
        const detour = 650;
        return {
          trip_id: 4201,
          job_status: "COMPLETED",
          matched_consignments: matched,
          route_steps: [],
          economics: {
            gross_billing: gross,
            detour_cost: detour,
            net_profit: gross - detour,
            advance_60_pct: Math.round(gross * 0.6),
          },
        };
      }
    );
  },

  /** Resolves to null when the driver has no open trip. Demo mode keeps state in memory, so null. */
  async getActiveTrip(): Promise<ActiveTripResponse | null> {
    return request<ActiveTripResponse | null>("/api/v1/trips/active", { method: "GET" }, () => null);
  },

  /** Pass `consignmentIds` to accept only part of the bundle (3C); omit to accept all. */
  async acceptTrip(tripId: number, consignmentIds?: number[]): Promise<TripAcceptResponse> {
    return request<TripAcceptResponse>(
      `/api/v1/trips/${tripId}/accept`,
      {
        method: "POST",
        ...(consignmentIds ? { body: JSON.stringify({ consignment_ids: consignmentIds }) } : {}),
      },
      () => ({
        trip_id: tripId,
        status: "ASSIGNED" as const,
        advance_amount: 3270,
        google_maps_url:
          "https://www.google.com/maps/dir/?api=1&origin=Agra&destination=Kanpur",
      })
    );
  },

  /** GET /api/v1/payments/ledger: the signed-in user's escrow/payout entries. */
  async getLedger(): Promise<LedgerEntry[]> {
    return request<LedgerEntry[]>("/api/v1/payments/ledger", { method: "GET" }, () => []);
  },

  async declineTrip(tripId: number): Promise<TripDeclineResponse> {
    return request<TripDeclineResponse>(
      `/api/v1/trips/${tripId}/decline`,
      { method: "POST" },
      () => ({ trip_id: tripId, status: "DECLINED" as const })
    );
  },

  async sendTripLocation(
    tripId: number,
    body: TripLocationRequest
  ): Promise<{ ok: boolean }> {
    return request<{ ok: boolean }>(
      `/api/v1/trips/${tripId}/location`,
      { method: "POST", body: JSON.stringify(body) },
      () => ({ ok: true })
    );
  },

  async verifyPickup(
    consignmentId: number,
    body: PickupVerifyRequest
  ): Promise<{ status: ConsignmentStatus }> {
    return request<{ status: ConsignmentStatus }>(
      `/api/v1/consignments/${consignmentId}/pickup-verify`,
      { method: "POST", body: JSON.stringify(body) },
      () => {
        if (body.otp !== "1234") {
          throw new ApiError(403, {
            error_code: "OTP_INVALID",
            message: "Wrong pickup OTP. Ask the sender for the 4-digit code.",
          });
        }
        return { status: "PICKED_UP" as const };
      }
    );
  },

  async verifyDelivery(
    consignmentId: number,
    body: DeliverVerifyRequest
  ): Promise<{ status: ConsignmentStatus; settlement_status: string }> {
    return request<{ status: ConsignmentStatus; settlement_status: string }>(
      `/api/v1/consignments/${consignmentId}/deliver-verify`,
      { method: "POST", body: JSON.stringify(body) },
      () => {
        if (body.otp !== "5678") {
          throw new ApiError(403, {
            error_code: "OTP_INVALID",
            message: "Wrong delivery OTP. Ask the receiver for the 4-digit code.",
          });
        }
        return { status: "DELIVERED" as const, settlement_status: "PENDING" };
      }
    );
  },
};
