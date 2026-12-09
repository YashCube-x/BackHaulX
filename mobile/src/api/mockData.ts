import {
  DeliverVerifyResponse,
  DriverKycResponse,
  EarningsLedgerEntry,
  LoginResponse,
  PickupVerifyResponse,
  RegisterResponse,
  TripAcceptResponse,
  TripDeclineResponse,
  TripMatchRequest,
  TripMatchResponse,
} from '../types/contracts';

export const MOCK_DRIVER_LOGIN: LoginResponse = {
  access_token: 'mock-jwt-driver-token-nh19',
  refresh_token: 'mock-refresh-driver-token',
  user: {
    id: 701,
    name: 'Rajesh Yadav',
    phone: '+91 9876543210',
    email: 'rajesh.driver@backhaulx.in',
    role: 'DRIVER',
    kyc_status: 'VERIFIED',
  },
};

export const MOCK_DRIVER_REGISTER: RegisterResponse = {
  user_id: 701,
  role: 'DRIVER',
  access_token: 'mock-jwt-driver-token-nh19',
};

export const MOCK_KYC_RESPONSE: DriverKycResponse = {
  kyc_status: 'PENDING',
};

export function buildMockTripMatch(req: TripMatchRequest): TripMatchResponse {
  return {
    trip_id: 42,
    job_status: 'MATCHED',
    matched_consignments: [
      {
        id: 108,
        title: 'Firozabad Glassware Cartons (42 Boxes)',
        weight_kg: 1200,
        pickup_name: 'Firozabad Industrial Estate, NH-19',
        pickup_lat: 27.1591,
        pickup_lon: 78.3957,
        dropoff_name: 'Panki Industrial Area, Kanpur',
        dropoff_lat: 26.4499,
        dropoff_lon: 80.2319,
        offered_rate: 4200,
        status: 'CORRIDOR_MATCHED',
      },
      {
        id: 112,
        title: 'Etawah Cotton Textile Bales (18 Bales)',
        weight_kg: 850,
        pickup_name: 'Etawah Bypass Toll Plaza',
        pickup_lat: 26.7855,
        pickup_lon: 79.0215,
        dropoff_name: 'Transport Nagar, Kanpur',
        dropoff_lat: 26.4288,
        dropoff_lon: 80.3218,
        offered_rate: 3100,
        status: 'CORRIDOR_MATCHED',
      },
    ],
    route_steps: [
      {
        stop_order: 1,
        type: 'ORIGIN',
        location_name: req.origin_name,
        lat: req.origin_lat,
        lon: req.origin_lon,
        detour_km: 0,
        eta_minutes: 0,
      },
      {
        stop_order: 2,
        type: 'PICKUP',
        consignment_id: 108,
        location_name: 'Firozabad Industrial Estate, NH-19',
        lat: 27.1591,
        lon: 78.3957,
        detour_km: 4.2,
        eta_minutes: 45,
      },
      {
        stop_order: 3,
        type: 'PICKUP',
        consignment_id: 112,
        location_name: 'Etawah Bypass Toll Plaza',
        lat: 26.7855,
        lon: 79.0215,
        detour_km: 1.8,
        eta_minutes: 125,
      },
      {
        stop_order: 4,
        type: 'DROPOFF',
        consignment_id: 108,
        location_name: 'Panki Industrial Area, Kanpur',
        lat: 26.4499,
        lon: 80.2319,
        detour_km: 5.4,
        eta_minutes: 255,
      },
      {
        stop_order: 5,
        type: 'DROPOFF',
        consignment_id: 112,
        location_name: 'Transport Nagar, Kanpur',
        lat: 26.4288,
        lon: 80.3218,
        detour_km: 2.1,
        eta_minutes: 280,
      },
      {
        stop_order: 6,
        type: 'DESTINATION',
        location_name: req.dest_name,
        lat: req.dest_lat,
        lon: req.dest_lon,
        detour_km: 0,
        eta_minutes: 295,
      },
    ],
    economics: {
      gross_billing: 7300,
      detour_cost: 1450,
      net_profit: 5850,
      advance_60_pct: 4380,
      detour_km: 13.5,
    },
  };
}

export function buildMockTripAccept(tripId: number): TripAcceptResponse {
  return {
    trip_id: tripId,
    status: 'ASSIGNED',
    advance_amount: 4380,
    google_maps_url:
      'https://www.google.com/maps/dir/?api=1&origin=27.1767,78.0081&destination=26.4499,80.3319&waypoints=27.1591,78.3957|26.7855,79.0215|26.4499,80.2319|26.4288,80.3218&travelmode=driving',
  };
}

export function buildMockTripDecline(tripId: number): TripDeclineResponse {
  return {
    trip_id: tripId,
    status: 'DECLINED',
  };
}

export const MOCK_PICKUP_VERIFY: PickupVerifyResponse = {
  status: 'PICKED_UP',
};

export const MOCK_DELIVER_VERIFY: DeliverVerifyResponse = {
  status: 'DELIVERED',
  settlement_status: 'SETTLED_40_PCT_RELEASED',
};

export const INITIAL_MOCK_LEDGER: EarningsLedgerEntry[] = [
  {
    id: 'led-38-adv',
    trip_id: 38,
    corridor: 'Agra ➔ Kanpur (NH-19)',
    type: 'ADVANCE_60',
    amount_inr: 3420,
    status: 'CREDITED',
    timestamp: '2026-12-05 14:20',
    note: '60% UPI Fuel Advance on Accept',
  },
  {
    id: 'led-38-set',
    trip_id: 38,
    corridor: 'Agra ➔ Kanpur (NH-19)',
    type: 'SETTLEMENT_40',
    amount_inr: 2280,
    status: 'CREDITED',
    timestamp: '2026-12-05 20:05',
    note: '40% Final Settlement after e-PoD',
  },
  {
    id: 'led-35-adv',
    trip_id: 35,
    corridor: 'Jaipur ➔ Delhi (NH-48)',
    type: 'ADVANCE_60',
    amount_inr: 2880,
    status: 'CREDITED',
    timestamp: '2026-12-03 11:10',
    note: '60% UPI Fuel Advance on Accept',
  },
  {
    id: 'led-35-set',
    trip_id: 35,
    corridor: 'Jaipur ➔ Delhi (NH-48)',
    type: 'SETTLEMENT_40',
    amount_inr: 1920,
    status: 'CREDITED',
    timestamp: '2026-12-03 17:45',
    note: '40% Final Settlement after e-PoD',
  },
];
