import type { Placement } from "@/lib/loadPlanner";

/**
 * Cargo already physically loaded on the driver's truck (14,200 kg of 18,000 kg).
 * Demo data until the backend exposes loaded cargo per trip.
 */
export const BOOKED_PLACEMENTS: Placement[] = [
  { consignmentId: 1, compartmentId: "L1", kg: 3600 },
  { consignmentId: 2, compartmentId: "L2", kg: 3600 },
  { consignmentId: 3, compartmentId: "L3", kg: 3200 },
  { consignmentId: 4, compartmentId: "U1", kg: 2400 },
  { consignmentId: 5, compartmentId: "U2", kg: 1400 },
];

export interface LedgerRow {
  id: string;
  label: string;
  when: string;
  amount: number;
  kind: "ADVANCE" | "SETTLEMENT";
}

export const EARNINGS_LEDGER: LedgerRow[] = [
  { id: "l1", label: "60% advance · Agra → Etawah", when: "Today, 09:40", amount: 5040, kind: "ADVANCE" },
  { id: "l2", label: "Settlement · Firozabad → Kanpur", when: "Yesterday", amount: 3180, kind: "SETTLEMENT" },
  { id: "l3", label: "60% advance · Agra → Kanpur", when: "Mon, 6 Dec", amount: 4860, kind: "ADVANCE" },
  { id: "l4", label: "Settlement · Agra → Etawah", when: "Sun, 5 Dec", amount: 6120, kind: "SETTLEMENT" },
];

export const WEEK_EARNINGS = [
  { day: "Wed", amount: 4200 },
  { day: "Thu", amount: 6800 },
  { day: "Fri", amount: 3100 },
  { day: "Sat", amount: 7400 },
  { day: "Sun", amount: 6120 },
  { day: "Mon", amount: 4860 },
  { day: "Tue", amount: 5040 },
];

export interface StopCoords {
  pickup: { name: string; lat: number; lon: number };
  drop: { name: string; lat: number; lon: number };
}

/**
 * Pickup/drop coordinates for the demo bundle. ConsignmentSummary in
 * API_CONTRACTS.md has no locations, so live mode cannot show distances.
 */
export const DEMO_STOPS: Record<number, StopCoords> = {
  901: {
    pickup: { name: "Agra (Sikandra Industrial Area)", lat: 27.2046, lon: 77.9681 },
    drop: { name: "Etawah (NH-19 Bypass)", lat: 26.7855, lon: 79.0215 },
  },
  902: {
    pickup: { name: "Firozabad (Glassware Cluster)", lat: 27.1591, lon: 78.3957 },
    drop: { name: "Kanpur (Panki Industrial Area)", lat: 26.4499, lon: 80.2319 },
  },
  903: {
    pickup: { name: "Agra (Sikandra Industrial Area)", lat: 27.2046, lon: 77.9681 },
    drop: { name: "Kanpur (Panki Industrial Area)", lat: 26.4499, lon: 80.2319 },
  },
};

/** Agra -> Firozabad -> Etawah -> Kanpur, used to simulate a drive and the tracking page. */
export const NH19_PATH = [
  { lat: 27.2046, lon: 77.9681 },
  { lat: 27.1591, lon: 78.3957 },
  { lat: 26.7855, lon: 79.0215 },
  { lat: 26.4499, lon: 80.2319 },
];

export const DEMO_PICKUP_OTP = "1234";
export const DEMO_DELIVERY_OTP = "5678";
