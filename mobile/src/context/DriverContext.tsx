import React, { createContext, useContext, useState } from 'react';
import { apiClient } from '../api/client';
import { INITIAL_MOCK_LEDGER } from '../api/mockData';
import {
  ConsignmentStatus,
  EarningsLedgerEntry,
  KycStatus,
  TripAcceptResponse,
  TripMatchResponse,
  UserProfile,
} from '../types/contracts';

export interface ActiveTripState {
  trip: TripMatchResponse;
  acceptData: TripAcceptResponse;
  consignmentStatuses: Record<number, ConsignmentStatus>;
}

interface DriverContextValue {
  user: UserProfile | null;
  kycStatus: KycStatus;
  isMockMode: boolean;
  setMockMode: (enabled: boolean) => void;
  currentOffer: TripMatchResponse | null;
  setCurrentOffer: (offer: TripMatchResponse | null) => void;
  activeTrip: ActiveTripState | null;
  activateTrip: (trip: TripMatchResponse, acceptData: TripAcceptResponse) => void;
  updateConsignmentStatus: (consignmentId: number, status: ConsignmentStatus) => void;
  clearActiveTrip: () => void;
  ledgerEntries: EarningsLedgerEntry[];
  setAuthSession: (user: UserProfile, token: string) => void;
  setKycStatus: (status: KycStatus) => void;
  logout: () => void;
}

const DriverContext = createContext<DriverContextValue | undefined>(undefined);

export const DriverProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [kycStatus, setKycStatus] = useState<KycStatus>('PENDING');
  const [isMockMode, setIsMockModeState] = useState<boolean>(
    apiClient.isMockFallbackEnabled()
  );
  const [currentOffer, setCurrentOffer] = useState<TripMatchResponse | null>(null);
  const [activeTrip, setActiveTrip] = useState<ActiveTripState | null>(null);
  const [ledgerEntries, setLedgerEntries] =
    useState<EarningsLedgerEntry[]>(INITIAL_MOCK_LEDGER);

  const setMockMode = (enabled: boolean) => {
    apiClient.setMockFallback(enabled);
    setIsMockModeState(enabled);
  };

  const setAuthSession = (loggedInUser: UserProfile, token: string) => {
    apiClient.setAccessToken(token);
    setUser(loggedInUser);
    if (loggedInUser.kyc_status) {
      setKycStatus(loggedInUser.kyc_status);
    }
  };

  const activateTrip = (
    trip: TripMatchResponse,
    acceptData: TripAcceptResponse
  ) => {
    const initialStatuses: Record<number, ConsignmentStatus> = {};
    for (const c of trip.matched_consignments) {
      initialStatuses[c.id] = 'ASSIGNED';
    }
    setActiveTrip({
      trip,
      acceptData,
      consignmentStatuses: initialStatuses,
    });
    setCurrentOffer(null);

    const originName = trip.route_steps[0]?.location_name ?? 'Origin';
    const destName =
      trip.route_steps[trip.route_steps.length - 1]?.location_name ?? 'Destination';
    const corridor = `${originName} ➔ ${destName}`;
    const nowLabel = new Date().toISOString().slice(0, 16).replace('T', ' ');

    const remaining40 = Math.max(
      0,
      trip.economics.net_profit - acceptData.advance_amount
    );

    setLedgerEntries((prev) => [
      {
        id: `led-${trip.trip_id}-set-${Date.now()}`,
        trip_id: trip.trip_id,
        corridor,
        type: 'SETTLEMENT_40',
        amount_inr: remaining40,
        status: 'PENDING_POD',
        timestamp: nowLabel,
        note: '40% Balance (Unlocks on Dropoff OTP + e-PoD)',
      },
      {
        id: `led-${trip.trip_id}-adv-${Date.now()}`,
        trip_id: trip.trip_id,
        corridor,
        type: 'ADVANCE_60',
        amount_inr: acceptData.advance_amount,
        status: 'CREDITED',
        timestamp: nowLabel,
        note: '60% UPI Fuel Advance on Accept',
      },
      ...prev,
    ]);
  };

  const updateConsignmentStatus = (
    consignmentId: number,
    status: ConsignmentStatus
  ) => {
    setActiveTrip((prev) => {
      if (!prev) return null;
      const nextStatuses = {
        ...prev.consignmentStatuses,
        [consignmentId]: status,
      };
      const allDelivered = Object.values(nextStatuses).every(
        (s) => s === 'DELIVERED' || s === 'SETTLED'
      );

      if (allDelivered) {
        setLedgerEntries((entries) =>
          entries.map((entry) =>
            entry.trip_id === prev.trip.trip_id && entry.status === 'PENDING_POD'
              ? {
                  ...entry,
                  status: 'CREDITED',
                  note: '40% Final Settlement Released (e-PoD Verified)',
                }
              : entry
          )
        );
      }

      return {
        ...prev,
        consignmentStatuses: nextStatuses,
      };
    });
  };

  const clearActiveTrip = () => {
    setActiveTrip(null);
  };

  const logout = () => {
    apiClient.setAccessToken(null);
    setUser(null);
    setCurrentOffer(null);
    setActiveTrip(null);
  };

  return (
    <DriverContext.Provider
      value={{
        user,
        kycStatus,
        isMockMode,
        setMockMode,
        currentOffer,
        setCurrentOffer,
        activeTrip,
        activateTrip,
        updateConsignmentStatus,
        clearActiveTrip,
        ledgerEntries,
        setAuthSession,
        setKycStatus,
        logout,
      }}
    >
      {children}
    </DriverContext.Provider>
  );
};

export function useDriver(): DriverContextValue {
  const ctx = useContext(DriverContext);
  if (!ctx) {
    throw new Error('useDriver must be used within a DriverProvider');
  }
  return ctx;
}
