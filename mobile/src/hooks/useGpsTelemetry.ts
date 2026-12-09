import { useCallback, useEffect, useRef, useState } from 'react';
import * as Location from 'expo-location';
import { apiClient } from '../api/client';
import { LocationUpdateRequest } from '../types/contracts';

interface UseGpsTelemetryResult {
  location: LocationUpdateRequest;
  isStreaming: boolean;
  packetsSent: number;
  lastSentAt: string | null;
  error: string | null;
  permissionStatus: string;
  startStreaming: () => void;
  stopStreaming: () => void;
  toggleStreaming: () => void;
  getCurrentCoords: () => Promise<{ lat: number; lon: number }>;
}

const DEFAULT_COORDS: LocationUpdateRequest = {
  lat: 27.1682,
  lon: 78.2154,
  speed_kmh: 54.0,
  heading: 108,
};

export function useGpsTelemetry(tripId: number | null): UseGpsTelemetryResult {
  const [location, setLocation] = useState<LocationUpdateRequest>(DEFAULT_COORDS);
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [packetsSent, setPacketsSent] = useState<number>(0);
  const [lastSentAt, setLastSentAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [permissionStatus, setPermissionStatus] = useState<string>('undetermined');

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const latestLocationRef = useRef<LocationUpdateRequest>(DEFAULT_COORDS);

  const fetchDeviceOrSimulatedLocation =
    useCallback(async (): Promise<LocationUpdateRequest> => {
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        setPermissionStatus(perm.status);
        if (perm.status === 'granted') {
          const pos = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          });
          const next: LocationUpdateRequest = {
            lat: Number(pos.coords.latitude.toFixed(6)),
            lon: Number(pos.coords.longitude.toFixed(6)),
            speed_kmh: pos.coords.speed
              ? Math.max(0, Math.round(pos.coords.speed * 3.6))
              : 52,
            heading: pos.coords.heading ? Math.round(pos.coords.heading) : 108,
          };
          latestLocationRef.current = next;
          setLocation(next);
          return next;
        }
      } catch {
        // Fallback to simulated highway movement below
      }

      // Simulated NH-19 movement when running in simulator or without GPS permission
      const prev = latestLocationRef.current;
      const next: LocationUpdateRequest = {
        lat: Number((prev.lat - 0.0018).toFixed(6)),
        lon: Number((prev.lon + 0.0045).toFixed(6)),
        speed_kmh: 52 + Math.floor(Math.random() * 9),
        heading: 108,
      };
      latestLocationRef.current = next;
      setLocation(next);
      return next;
    }, []);

  const sendTelemetryPacket = useCallback(async () => {
    if (!tripId) return;
    try {
      const coords = await fetchDeviceOrSimulatedLocation();
      await apiClient.streamLocation(tripId, coords);
      setPacketsSent((n) => n + 1);
      setLastSentAt(new Date().toLocaleTimeString());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Telemetry stream error');
    }
  }, [tripId, fetchDeviceOrSimulatedLocation]);

  useEffect(() => {
    if (!isStreaming || !tripId) {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      return;
    }

    void sendTelemetryPacket();
    intervalRef.current = setInterval(() => {
      void sendTelemetryPacket();
    }, 5000);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [isStreaming, tripId, sendTelemetryPacket]);

  const startStreaming = useCallback(() => setIsStreaming(true), []);
  const stopStreaming = useCallback(() => setIsStreaming(false), []);
  const toggleStreaming = useCallback(
    () => setIsStreaming((prev) => !prev),
    []
  );

  const getCurrentCoords = useCallback(async () => {
    const coords = await fetchDeviceOrSimulatedLocation();
    return { lat: coords.lat, lon: coords.lon };
  }, [fetchDeviceOrSimulatedLocation]);

  return {
    location,
    isStreaming,
    packetsSent,
    lastSentAt,
    error,
    permissionStatus,
    startStreaming,
    stopStreaming,
    toggleStreaming,
    getCurrentCoords,
  };
}
