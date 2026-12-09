"use client";

import { useEffect, useRef, useState } from "react";
import {
  ConsignmentStatus,
  ConsignmentTrackResponse,
  WsTrackEvent,
  api,
  isMockMode,
} from "@/lib/api";
import { NH19_PATH } from "@/lib/driverMock";
import { pathLengthM, pointAlong, type LatLon } from "@/lib/geo";
import { decodePolyline } from "@/lib/polyline";

export type LinkState = "connecting" | "live" | "polling" | "demo" | "ended" | "error";

export interface LiveTrack {
  snapshot: ConsignmentTrackResponse | null;
  status: ConsignmentStatus | null;
  pos: LatLon | null;
  heading: number;
  speedKmh: number | null;
  etaMinutes: number | null;
  route: LatLon[];
  trail: LatLon[];
  link: LinkState;
  updatedAt: Date | null;
  error: string | null;
}

const WS_BASE = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/^http/, "ws");
const DONE: ConsignmentStatus[] = ["DELIVERED", "SETTLED", "CANCELLED"];

/**
 * Live tracking: snapshot over REST, then WebSocket `/ws/track/{trip_id}` with
 * exponential backoff. The trip id comes from `?trip=` or the snapshot's `trip_id`;
 * until one exists the REST snapshot is polled every 10s.
 * In demo mode the truck is simulated along NH-19.
 */
export function useLiveTrack(consignmentId: number, tripId: number | null): LiveTrack {
  const [s, setS] = useState<LiveTrack>({
    snapshot: null, status: null, pos: null, heading: 0, speedKmh: null,
    etaMinutes: null, route: [], trail: [], link: "connecting", updatedAt: null, error: null,
  });
  const stopped = useRef(false);

  useEffect(() => {
    stopped.current = false;
    let ws: WebSocket | null = null;
    let retry = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let poll: ReturnType<typeof setInterval> | undefined;
    let sim: ReturnType<typeof setInterval> | undefined;
    // Trip id from the URL (?trip=) wins; otherwise take it from the track snapshot (3B).
    let wsTrip: number | null = tripId;

    const apply = (p: Partial<LiveTrack>) =>
      setS((prev) => {
        const next = { ...prev, ...p, updatedAt: new Date() };
        if (p.pos && (!prev.pos || prev.pos.lat !== p.pos.lat || prev.pos.lon !== p.pos.lon)) {
          next.trail = [...prev.trail.slice(-400), p.pos];
        }
        return next;
      });

    const fromSnapshot = (r: ConsignmentTrackResponse): Partial<LiveTrack> => ({
      snapshot: r,
      status: r.status,
      etaMinutes: r.eta_minutes,
      route: decodePolyline(r.route_polyline),
      ...(r.last_lat != null && r.last_lon != null ? { pos: { lat: r.last_lat, lon: r.last_lon } } : {}),
      error: null,
    });

    const startDemo = (r: ConsignmentTrackResponse) => {
      const path = NH19_PATH;
      const total = pathLengthM(path);
      let t = 0.18;
      apply({ ...fromSnapshot(r), route: path, link: "demo", speedKmh: 54 });
      sim = setInterval(() => {
        t = Math.min(1, t + 0.004);
        const { pos, heading } = pointAlong(path, t);
        const remainKm = (total * (1 - t)) / 1000;
        apply({
          pos, heading, speedKmh: t >= 1 ? 0 : 54,
          etaMinutes: Math.round((remainKm / 54) * 60),
          status: t >= 1 ? "DELIVERED" : "IN_TRANSIT",
          link: t >= 1 ? "ended" : "demo",
        });
        if (t >= 1 && sim) clearInterval(sim);
      }, 1500);
    };

    const openWs = () => {
      if (stopped.current || wsTrip == null) return;
      try {
        ws = new WebSocket(`${WS_BASE}/ws/track/${wsTrip}`);
      } catch {
        return;
      }
      ws.onopen = () => { retry = 0; setS((p) => ({ ...p, link: "live" })); };
      ws.onmessage = (m) => {
        try {
          const ev = JSON.parse(m.data) as WsTrackEvent;
          if (ev.event === "LOCATION_UPDATE") {
            apply({ pos: { lat: ev.lat, lon: ev.lon }, speedKmh: ev.speed_kmh, etaMinutes: ev.eta_minutes, link: "live" });
          } else if (ev.event === "STATUS_CHANGE" && ev.consignment_id === consignmentId) {
            apply({ status: ev.new_status, link: DONE.includes(ev.new_status) ? "ended" : "live" });
          }
        } catch { /* ignore malformed frame */ }
      };
      ws.onclose = () => {
        if (stopped.current) return;
        setS((p) => (p.link === "ended" ? p : { ...p, link: "polling" }));
        timer = setTimeout(openWs, Math.min(30000, 1000 * 2 ** retry++));
      };
      ws.onerror = () => ws?.close();
    };

    (async () => {
      try {
        const r = await api.trackConsignment(consignmentId);
        if (stopped.current) return;
        if (isMockMode()) return startDemo(r);
        wsTrip = tripId ?? r.trip_id ?? null;
        apply({ ...fromSnapshot(r), link: wsTrip != null ? "connecting" : "polling" });
        if (DONE.includes(r.status)) return apply({ link: "ended" });
        openWs();
        // REST poll is the safety net for missed frames, and picks up a trip assigned later.
        poll = setInterval(async () => {
          try {
            const next = await api.trackConsignment(consignmentId);
            apply(fromSnapshot(next));
            if (wsTrip == null && next.trip_id != null) {
              wsTrip = next.trip_id;
              openWs();
            }
          } catch { /* keep last */ }
        }, 10000);
      } catch (e) {
        if (!stopped.current) apply({ link: "error", error: e instanceof Error ? e.message : "Could not load tracking." });
      }
    })();

    return () => {
      stopped.current = true;
      ws?.close();
      if (timer) clearTimeout(timer);
      if (poll) clearInterval(poll);
      if (sim) clearInterval(sim);
    };
  }, [consignmentId, tripId]);

  return s;
}
