"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { LatLon } from "@/lib/geo";

export interface GpsFix extends LatLon {
  speedKmh: number;
  heading: number;
}

const SEND_EVERY_MS = 5000;

/**
 * Streams the driver's position to POST /api/v1/trips/{id}/location every 5 s
 * (API_CONTRACTS.md) using the browser Geolocation API.
 *
 * A browser tab can only stream while the page is open: the PWA cannot run
 * background location like a native app. The UI says so.
 */
export function useGpsTelemetry(tripId: number | null, streaming: boolean) {
  const [fix, setFix] = useState<GpsFix | null>(null);
  const [lastSentAt, setLastSentAt] = useState<number | null>(null);
  const [sentCount, setSentCount] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const fixRef = useRef<GpsFix | null>(null);

  // Position source
  useEffect(() => {
    if (!streaming) return;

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
  }, [streaming]);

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

  return { fix, lastSentAt, sentCount, error };
}
