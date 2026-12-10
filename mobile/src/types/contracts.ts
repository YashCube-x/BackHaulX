/**
 * BackHaulX API Contracts — strictly aligned with API_CONTRACTS.md
 */

export type UserRole = 'SELLER' | 'CUSTOMER' | 'DRIVER' | 'ADMIN' | 'HUB_STAFF';

export type ConsignmentStatus =
  | 'CREATED'
  | 'CORRIDOR_MATCHED'
  | 'ASSIGNED'
  | 'PICKED_UP'
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'SETTLED'
  | 'CANCELLED';

export type KycStatus = 'PENDING' | 'VERIFIED' | 'REJECTED';

export interface ApiErrorPayload {
  error_code: string;
  message: string;
  details: Record<string, unknown>;
}

export interface UserProfile {
  id: number;
  name: string;
  phone: string;
  email: string;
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
  user: UserProfile;
}

export interface DriverKycRequest {
  license_no: string;
  vehicle_reg: string;
  capacity_kg: number;
  capacity_cbm?: number;
  doc_url: string;
}

export interface DriverKycResponse {
  kyc_status: KycStatus;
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

export interface MatchedConsignment {
  id: number;
  /** Opaque public tracking code (BHX-XXXXXXXX). */
  tracking_code?: string;
  title: string;
  weight_kg: number;
  pickup_name: string;
  pickup_lat: number;
  pickup_lon: number;
  dropoff_name: string;
  dropoff_lat: number;
  dropoff_lon: number;
  offered_rate: number;
  status: ConsignmentStatus;
}

export interface RouteStep {
  stop_order: number;
  type: 'ORIGIN' | 'PICKUP' | 'DROPOFF' | 'DESTINATION';
  consignment_id?: number;
  location_name: string;
  lat: number;
  lon: number;
  detour_km?: number;
  eta_minutes?: number;
}

export interface TripEconomics {
  gross_billing: number;
  detour_cost: number;
  net_profit: number;
  advance_60_pct: number;
  detour_km?: number;
}

export interface TripMatchResponse {
  trip_id: number;
  job_status: 'MATCHED' | 'PENDING' | 'NO_MATCH';
  matched_consignments: MatchedConsignment[];
  route_steps: RouteStep[];
  economics: TripEconomics;
}

export interface TripAcceptResponse {
  trip_id: number;
  status: 'ASSIGNED';
  advance_amount: number;
  google_maps_url: string;
}

export interface TripDeclineResponse {
  trip_id: number;
  status: 'DECLINED';
}

export interface LocationUpdateRequest {
  lat: number;
  lon: number;
  speed_kmh: number;
  heading: number;
}

export interface LocationUpdateResponse {
  ok: boolean;
}

export interface PickupVerifyRequest {
  otp: string;
  lat: number;
  lon: number;
}

export interface PickupVerifyResponse {
  status: 'PICKED_UP';
}

export interface DeliverVerifyRequest {
  otp: string;
  pod_photo_url: string;
  lat: number;
  lon: number;
}

export interface DeliverVerifyResponse {
  status: 'DELIVERED';
  settlement_status: string;
}

// --- Module 8/11 Driver Earnings Ledger UI Model ---

export type LedgerEntryType = 'ADVANCE_60' | 'SETTLEMENT_40';
export type LedgerEntryStatus = 'CREDITED' | 'PENDING_POD' | 'IN_ESCROW';

export interface EarningsLedgerEntry {
  id: string;
  trip_id: number;
  corridor: string;
  type: LedgerEntryType;
  amount_inr: number;
  status: LedgerEntryStatus;
  timestamp: string;
  note: string;
}
