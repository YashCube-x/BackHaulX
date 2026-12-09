"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { NH19_PATH } from "@/lib/driverMock";
import { LatLon, pathLengthM, pointAlong } from "@/lib/geo";

export type GpsMode = "LIVE" | "SIMULATED";

export interface GpsFix extends LatLon {
  speedKmh: number;
  heading: number;
}

const SEND_EVERY_MS = 5000;
const SIM_SPEED_KMH = 58;
const SIM_TICK_MS = 1000;

/**
 * Streams the driver's position to POST /api/v1/trips/{id}/location every 5 s
 * (API_CONTRACTS.md). LIVE uses the browser Geolocation API; SIMULATED drives
 * along the NH-19 corridor so the flow can be demoed without moving.
 *
 * A browser tab can only stream while the page is open: the PWA cannot run
 * background location like a native app. The UI says so.
 */
export function useGpsTelemetry(tripId: number | null, streaming: boolean, mode: GpsMode) {
  const [fix, setFix] = useState<GpsFix | null>(null);
  const [lastSentAt, setLastSentAt] = useState<number | null>(null);
  const [sentCount, setSentCount] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const fixRef = useRef<GpsFix | null>(null);
  const simT = useRef(0);
  const pinned = useRef<LatLon | null>(null);

  // Position source
  useEffect(() => {
    if (!streaming) return;

    if (mode === "SIMULATED") {
      const total = pathLengthM(NH19_PATH);
      const stepM = ((SIM_SPEED_KMH * 1000) / 3600) * SIM_TICK_MS * 25; // 25x faster than real time
      const id = window.setInterval(() => {
        let next: GpsFix;
        if (pinned.current) {
          next = { ...pinned.current, speedKmh: 0, heading: fixRef.current?.heading ?? 0 };
        } else {
          simT.current = Math.min(1, simT.current + stepM / total);
          const { pos, heading } = pointAlong(NH19_PATH, simT.current);
          next = { ...pos, speedKmh: SIM_SPEED_KMH, heading };
        }
        fixRef.current = next;
        setFix(next);
      }, SIM_TICK_MS);
      return () => window.clearInterval(id);
    }

    if (!("geolocation" in navigator)) {
      queueMicrotask(() => setError("This browser has no location support."));
      return;
    }
    const watch = navigator.geolocation.watchPosition(
      (p) => {
        const next: GpsFix = {
          lat: p.coords.latitude,
          lon: p.coords.longitude,
          speedKmh: Math.max(0, (p.coords.speed ?? 0) * 3.6),
          heading: p.coords.heading ?? 0,
        };
        fixRef.current = next;
        setFix(next);
        setError(null);
      },
      (e) => setError(e.code === e.PERMISSION_DENIED ? "Location permission denied. Allow it in browser settings." : "Could not read your location."),
      { enableHighAccuracy: true, maximumAge: 4000, timeout: 15000 }
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [streaming, mode]);

  // Sender
  useEffect(() => {
    if (!streaming || tripId == null) return;
    const id = window.setInterval(async () => {
      const f = fixRef.current;
      if (!f) return;
      try {
        await api.sendTripLocation(tripId, {
          lat: f.lat,
          lon: f.lon,
          speed_kmh: Math.round(f.speedKmh * 10) / 10,
          heading: Math.round(f.heading),
        });
        setLastSentAt(Date.now());
        setSentCount((n) => n + 1);
        setError(null);
      } catch {
        setError("Could not send location. Will retry.");
      }
    }, SEND_EVERY_MS);
    return () => window.clearInterval(id);
  }, [streaming, tripId]);

  /** SIMULATED only: park the truck on a stop so geofenced OTP checks can be demoed. */
  const pinTo = useCallback((p: LatLon | null) => {
    pinned.current = p;
    if (p) {
      const next = { ...p, speedKmh: 0, heading: fixRef.current?.heading ?? 0 };
      fixRef.current = next;
      setFix(next);
    }
  }, []);

  return { fix, lastSentAt, sentCount, error, pinTo };
}
