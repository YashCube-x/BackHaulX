import {
  ApiErrorPayload,
  DeliverVerifyRequest,
  DeliverVerifyResponse,
  DriverKycRequest,
  DriverKycResponse,
  LocationUpdateRequest,
  LocationUpdateResponse,
  LoginRequest,
  LoginResponse,
  PickupVerifyRequest,
  PickupVerifyResponse,
  RegisterRequest,
  RegisterResponse,
  TripAcceptResponse,
  TripDeclineResponse,
  TripMatchRequest,
  TripMatchResponse,
} from '../types/contracts';
import {
  MOCK_DELIVER_VERIFY,
  MOCK_DRIVER_LOGIN,
  MOCK_DRIVER_REGISTER,
  MOCK_KYC_RESPONSE,
  MOCK_PICKUP_VERIFY,
  buildMockTripAccept,
  buildMockTripDecline,
  buildMockTripMatch,
} from './mockData';

export class BackHaulApiError extends Error {
  status: number;
  error_code: string;
  details: Record<string, unknown>;

  constructor(status: number, payload: ApiErrorPayload) {
    super(payload.message || `HTTP ${status}`);
    this.name = 'BackHaulApiError';
    this.status = status;
    this.error_code = payload.error_code || 'UNKNOWN_ERROR';
    this.details = payload.details || {};
  }
}

const DEFAULT_BASE_URL = 'http://localhost:8000';

class BackHaulApiClient {
  private baseUrl: string = DEFAULT_BASE_URL;
  private accessToken: string | null = null;
  // Live API by default; the mock fallback is opt-in via setMockFallback(true).
  private useMockFallback: boolean = false;
  private refreshToken: string | null = null;
  private refreshing: Promise<boolean> | null = null;

  setBaseUrl(url: string): void {
    this.baseUrl = url.replace(/\/+$/, '');
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  setAccessToken(token: string | null): void {
    this.accessToken = token;
  }

  setRefreshToken(token: string | null): void {
    this.refreshToken = token;
  }

  getAccessToken(): string | null {
    return this.accessToken;
  }

  setMockFallback(enabled: boolean): void {
    this.useMockFallback = enabled;
  }

  isMockFallbackEnabled(): boolean {
    return this.useMockFallback;
  }

  private async simulateMockLatency(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 350));
  }

  /** POST /api/v1/auth/refresh. One refresh at a time; true when new tokens were stored. */
  private refreshSession(): Promise<boolean> {
    if (this.refreshing) return this.refreshing;
    const token = this.refreshToken;
    if (!token) return Promise.resolve(false);
    this.refreshing = (async () => {
      try {
        const res = await fetch(`${this.baseUrl}/api/v1/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refresh_token: token }),
        });
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) {
            this.accessToken = null;
            this.refreshToken = null;
          }
          return false;
        }
        const data = (await res.json()) as LoginResponse;
        this.accessToken = data.access_token;
        this.refreshToken = data.refresh_token;
        return true;
      } catch {
        return false;
      } finally {
        this.refreshing = null;
      }
    })();
    return this.refreshing;
  }

  /** POST /api/v1/auth/logout (best effort), then forget the session locally. */
  async logout(): Promise<void> {
    const access = this.accessToken;
    const refresh = this.refreshToken;
    this.accessToken = null;
    this.refreshToken = null;
    if (this.useMockFallback || !access) return;
    try {
      await fetch(`${this.baseUrl}/api/v1/auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${access}` },
        body: JSON.stringify(refresh ? { refresh_token: refresh } : {}),
      });
    } catch {
      // Local sign-out already happened.
    }
  }

  /** GET /api/v1/auth/me: the signed-in user with a fresh kyc_status. */
  async getMe(): Promise<LoginResponse['user']> {
    return this.request<LoginResponse['user']>('GET', '/api/v1/auth/me');
  }

  private async request<T>(
    method: 'GET' | 'POST' | 'PATCH',
    path: string,
    body?: unknown,
    retried = false
  ): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.accessToken) {
      headers.Authorization = `Bearer ${this.accessToken}`;
    }

    const response = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    if (response.status === 401 && !retried && this.accessToken && !path.startsWith('/api/v1/auth/')) {
      if (await this.refreshSession()) return this.request<T>(method, path, body, true);
    }

    if (!response.ok) {
      let errPayload: ApiErrorPayload = {
        error_code: `HTTP_${response.status}`,
        message: response.statusText || 'Request failed',
        details: {},
      };
      try {
        const parsed = (await response.json()) as Partial<ApiErrorPayload>;
        errPayload = {
          error_code: parsed.error_code ?? errPayload.error_code,
          message: parsed.message ?? errPayload.message,
          details: parsed.details ?? {},
        };
      } catch {
        // Non-JSON error body
      }
      throw new BackHaulApiError(response.status, errPayload);
    }

    return (await response.json()) as T;
  }

  // --- A. Authentication & KYC ---

  async register(payload: RegisterRequest): Promise<RegisterResponse> {
    if (this.useMockFallback) {
      await this.simulateMockLatency();
      const res: RegisterResponse = {
        ...MOCK_DRIVER_REGISTER,
        role: payload.role,
      };
      this.setAccessToken(res.access_token);
      return res;
    }
    const res = await this.request<RegisterResponse>(
      'POST',
      '/api/v1/auth/register',
      payload
    );
    this.setAccessToken(res.access_token);
    return res;
  }

  async login(payload: LoginRequest): Promise<LoginResponse> {
    if (this.useMockFallback) {
      await this.simulateMockLatency();
      this.setAccessToken(MOCK_DRIVER_LOGIN.access_token);
      return MOCK_DRIVER_LOGIN;
    }
    const res = await this.request<LoginResponse>(
      'POST',
      '/api/v1/auth/login',
      payload
    );
    this.setAccessToken(res.access_token);
    this.setRefreshToken(res.refresh_token);
    return res;
  }

  async submitKyc(payload: DriverKycRequest): Promise<DriverKycResponse> {
    if (this.useMockFallback) {
      await this.simulateMockLatency();
      return MOCK_KYC_RESPONSE;
    }
    return this.request<DriverKycResponse>(
      'POST',
      '/api/v1/drivers/kyc',
      payload
    );
  }

  // --- C. Driver Trip Matching & Execution ---

  async matchTrip(payload: TripMatchRequest): Promise<TripMatchResponse> {
    if (this.useMockFallback) {
      await this.simulateMockLatency();
      return buildMockTripMatch(payload);
    }
    return this.request<TripMatchResponse>(
      'POST',
      '/api/v1/trips/match',
      payload
    );
  }

  async acceptTrip(tripId: number): Promise<TripAcceptResponse> {
    if (this.useMockFallback) {
      await this.simulateMockLatency();
      return buildMockTripAccept(tripId);
    }
    return this.request<TripAcceptResponse>(
      'POST',
      `/api/v1/trips/${tripId}/accept`
    );
  }

  async declineTrip(tripId: number): Promise<TripDeclineResponse> {
    if (this.useMockFallback) {
      await this.simulateMockLatency();
      return buildMockTripDecline(tripId);
    }
    return this.request<TripDeclineResponse>(
      'POST',
      `/api/v1/trips/${tripId}/decline`
    );
  }

  async streamLocation(
    tripId: number,
    payload: LocationUpdateRequest
  ): Promise<LocationUpdateResponse> {
    if (this.useMockFallback) {
      return { ok: true };
    }
    return this.request<LocationUpdateResponse>(
      'POST',
      `/api/v1/trips/${tripId}/location`,
      payload
    );
  }

  async verifyPickup(
    consignmentId: number,
    payload: PickupVerifyRequest
  ): Promise<PickupVerifyResponse> {
    if (this.useMockFallback) {
      await this.simulateMockLatency();
      if (payload.otp.length !== 4) {
        throw new BackHaulApiError(403, {
          error_code: 'INVALID_OTP',
          message: 'Pickup OTP must be 4 digits.',
          details: {},
        });
      }
      return MOCK_PICKUP_VERIFY;
    }
    return this.request<PickupVerifyResponse>(
      'POST',
      `/api/v1/consignments/${consignmentId}/pickup-verify`,
      payload
    );
  }

  async verifyDelivery(
    consignmentId: number,
    payload: DeliverVerifyRequest
  ): Promise<DeliverVerifyResponse> {
    if (this.useMockFallback) {
      await this.simulateMockLatency();
      if (payload.otp.length !== 4) {
        throw new BackHaulApiError(403, {
          error_code: 'INVALID_OTP',
          message: 'Delivery OTP must be 4 digits.',
          details: {},
        });
      }
      return MOCK_DELIVER_VERIFY;
    }
    return this.request<DeliverVerifyResponse>(
      'POST',
      `/api/v1/consignments/${consignmentId}/deliver-verify`,
      payload
    );
  }
}

export const apiClient = new BackHaulApiClient();
