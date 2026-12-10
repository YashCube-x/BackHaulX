"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { Fragment, useEffect, useMemo, useState } from "react";
import { MapContainer, Marker, Polygon, Polyline, Popup, TileLayer, Tooltip, useMap } from "react-leaflet";

export interface AdminTripFeature {
  trip_id: number;
  driver_id: number;
  status: string;
  origin_name: string;
  dest_name: string;
  buffer_meters: number;
  gross_billing_inr: number;
  detour_cost_inr: number;
  net_profit_inr: number;
  last_lat: number | null;
  last_lon: number | null;
  eta_minutes: number | null;
  route_geojson: { type: string; coordinates: number[][] };
  buffer_geojson: { type: string; coordinates: number[][][] } | null;
}

export interface AdminConsignmentItem {
  id: number;
  title: string;
  status: string;
  weight_kg: number;
  offered_rate: number;
  assigned_trip_id: number | null;
  pickup_name: string;
  pickup_lat: number;
  pickup_lon: number;
  dropoff_name: string;
  dropoff_lat: number;
  dropoff_lon: number;
  otp_failed_attempts: number;
  volume_cbm?: number;
  cargo_category?: string;
  settlement_status?: string;
  /** Optional: shown when the API provides it. */
  shipper_name?: string | null;
}

export interface AdminMapDriver {
  driver_id: number;
  name: string;
  phone: string;
  vehicle_reg: string | null;
  vehicle_model: string | null;
}

const ACTIVE = new Set(["MATCHED", "ASSIGNED", "IN_PROGRESS"]);

const CSS = `
@keyframes bhx-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}
@keyframes bhx-ring{0%{transform:scale(.6);opacity:.7}100%{transform:scale(1.6);opacity:0}}
.bhx-truck{animation:bhx-bob 1.4s ease-in-out infinite;filter:drop-shadow(0 6px 4px rgba(0,0,0,.28))}
.bhx-ring{position:absolute;left:50%;top:50%;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:9999px;background:#F5C400;animation:bhx-ring 1.8s ease-out infinite}
.leaflet-tooltip.bhx-tip{padding:0;border:0;border-radius:8px;background:#fff;box-shadow:0 12px 32px -8px rgba(0,0,0,.35);opacity:1;white-space:normal}
.leaflet-tooltip.bhx-tip:before{display:none}
@media (prefers-reduced-motion:reduce){.bhx-truck,.bhx-ring{animation:none}}
`;

/** Cute isometric-style truck. `dir` -1 mirrors it when the trip heads west. */
function makeTruckIcon(dir: 1 | -1, moving: boolean) {
  const svg = `
<svg width="64" height="46" viewBox="0 0 64 46" style="transform:scaleX(${dir});overflow:visible">
  <ellipse cx="32" cy="41" rx="26" ry="4.5" fill="rgba(0,0,0,.22)"/>
  <defs>
    <linearGradient id="bx" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFD84D"/><stop offset="1" stop-color="#F5C400"/></linearGradient>
    <linearGradient id="bs" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#E0B000"/><stop offset="1" stop-color="#C99A00"/></linearGradient>
  </defs>
  <path d="M6 12 L16 5 L42 5 L32 12 Z" fill="#FFE680" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/>
  <path d="M42 5 L42 29 L32 36 L32 12 Z" fill="url(#bs)" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/>
  <rect x="6" y="12" width="26" height="24" rx="2.5" fill="url(#bx)" stroke="#111" stroke-width="1.6"/>
  <text x="19" y="28" text-anchor="middle" font-family="Arial Black,Arial" font-weight="900" font-size="10" fill="#111">BHX</text>
  <path d="M32 18 L45 18 L53 26 L53 36 L32 36 Z" fill="#1c1c1c" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/>
  <path d="M36 21 L44 21 L49 26.5 L36 26.5 Z" fill="#9ED8FF" stroke="#111" stroke-width="1"/>
  <rect x="50" y="30" width="5" height="4" rx="1" fill="#FFF3B0" stroke="#111" stroke-width="1"/>
  <g fill="#222" stroke="#111" stroke-width="1.4">
    <circle cx="16" cy="37" r="5.5"/><circle cx="42" cy="37" r="5.5"/>
  </g>
  <g fill="#bbb"><circle cx="16" cy="37" r="2"/><circle cx="42" cy="37" r="2"/></g>
</svg>`;
  return L.divIcon({
    className: "",
    iconSize: [64, 46],
    iconAnchor: [32, 30],
    html: `<div style="position:relative;width:64px;height:46px">${moving ? '<span class="bhx-ring"></span>' : ""}<div class="bhx-truck" style="position:relative">${svg}</div></div>`,
  });
}

type Pt = [number, number]; // lat, lon
const km = (a: Pt, b: Pt) => {
  const dy = (b[0] - a[0]) * 111.2;
  const dx = (b[1] - a[1]) * 111.2 * Math.cos(((a[0] + b[0]) / 2) * (Math.PI / 180));
  return Math.hypot(dx, dy);
};

/** Where the truck is along its route: 0..1, plus whether it is heading east (+1) or west (-1). */
function progressAlong(line: Pt[], at: Pt): { frac: number; dir: 1 | -1 } {
  if (line.length < 2) return { frac: 0, dir: 1 };
  let total = 0;
  const cum = [0];
  for (let i = 1; i < line.length; i++) {
    total += km(line[i - 1], line[i]);
    cum.push(total);
  }
  let best = 0;
  let bestD = Infinity;
  line.forEach((p, i) => {
    const d = km(p, at);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  const next = line[Math.min(best + 1, line.length - 1)];
  const prev = line[Math.max(best - 1, 0)];
  return { frac: total > 0 ? cum[best] / total : 0, dir: next[1] - prev[1] >= 0 ? 1 : -1 };
}

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/** Keeps Leaflet's size in sync when the map container resizes (e.g. full screen). */
function AutoResize() {
  const map = useMap();
  useEffect(() => {
    const el = map.getContainer();
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(el);
    return () => ro.disconnect();
  }, [map]);
  return null;
}

function TripCard({
  trip, loads, driver, frac, atRoute,
}: {
  trip: AdminTripFeature; loads: AdminConsignmentItem[]; driver?: AdminMapDriver; frac: number; atRoute: boolean;
}) {
  const kg = loads.reduce((a, c) => a + c.weight_kg, 0);
  const pct = Math.round(frac * 100);
  const shippers = Array.from(new Set(loads.map((c) => c.shipper_name).filter(Boolean))) as string[];
  return (
    <div style={{ width: 290 }} className="p-3 text-[#111]">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs font-extrabold">Trip #{trip.trip_id}</span>
        <span className="rounded-[4px] bg-[#FFF6CC] px-1.5 py-0.5 text-[10px] font-bold">{trip.status.replace("_", " ")}</span>
      </div>
      <p className="mt-1 text-sm font-extrabold">{trip.origin_name} → {trip.dest_name}</p>
      <div className="mt-2">
        <div className="relative h-2 rounded-full bg-neutral-200">
          <div className="h-2 rounded-full bg-[#F5C400]" style={{ width: `${pct}%` }} />
          <span className="absolute -top-1 h-4 w-4 -translate-x-1/2 rounded-full border-2 border-[#111] bg-white" style={{ left: `${pct}%` }} />
        </div>
        <p className="mt-1 text-[11px] text-neutral-600">
          {atRoute ? `${pct}% of route done` : "Not started yet (at origin)"}
          {trip.eta_minutes != null && ` · ETA ${trip.eta_minutes} min`}
        </p>
      </div>
      <div className="mt-2 rounded-[5px] bg-[#FAFAF7] p-2 text-[11px] leading-snug">
        <p className="font-bold uppercase tracking-wide text-neutral-500">Driver</p>
        <p className="font-semibold">{driver?.name ?? `Driver #${trip.driver_id}`}</p>
        <p className="text-neutral-600">
          {[driver?.phone, driver?.vehicle_reg, driver?.vehicle_model].filter(Boolean).join(" · ") || "—"}
        </p>
      </div>
      <div className="mt-2 text-[11px] leading-snug">
        <p className="font-bold uppercase tracking-wide text-neutral-500">
          Loads ({loads.length}) · {kg.toLocaleString("en-IN")} kg{shippers.length ? ` · Shipper: ${shippers.join(", ")}` : ""}
        </p>
        {loads.length === 0 ? (
          <p className="text-neutral-500">No loads assigned.</p>
        ) : (
          <ul className="mt-1 space-y-1">
            {loads.slice(0, 4).map((c) => (
              <li key={c.id} className="rounded-[4px] border border-[#E2E8F0] px-1.5 py-1">
                <span className="font-semibold">#{c.id} {c.title}</span>
                <br />
                <span className="text-neutral-600">{c.pickup_name} → {c.dropoff_name} · {c.weight_kg} kg · {inr(c.offered_rate)} · {c.status.replace("_", " ")}</span>
              </li>
            ))}
            {loads.length > 4 && <li className="text-neutral-500">+{loads.length - 4} more</li>}
          </ul>
        )}
      </div>
      <p className="mt-2 flex justify-between border-t border-[#E2E8F0] pt-2 text-[11px] font-semibold">
        <span>Gross {inr(trip.gross_billing_inr)}</span>
        <span>Detour {inr(trip.detour_cost_inr)}</span>
        <span className="text-emerald-700">Net {inr(trip.net_profit_inr)}</span>
      </p>
    </div>
  );
}

const loadIcon = L.divIcon({
  className: "",
  iconSize: [16, 16],
  iconAnchor: [8, 8],
  html: `<div style="width:16px;height:16px;border-radius:9999px;background:#10B981;border:2px solid #111"></div>`,
});

export default function AdminMap({
  trips,
  consignments,
  drivers = [],
}: {
  trips: AdminTripFeature[];
  consignments: AdminConsignmentItem[];
  drivers?: AdminMapDriver[];
}) {
  const byDriver = useMemo(() => new Map(drivers.map((d) => [d.driver_id, d])), [drivers]);
  // Mount the Leaflet map only after the component is committed, and tear it down first on
  // unmount. Fast Refresh / Strict Mode otherwise re-add layers to an already-destroyed map
  // ("this.getPane() is undefined").
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- client-only mount gate for Leaflet
    setReady(true);
    return () => setReady(false);
  }, []);

  const firstTrip = trips.find((t) => ACTIVE.has(t.status)) ?? trips[0];
  const center: [number, number] =
    firstTrip?.last_lat != null && firstTrip?.last_lon != null
      ? [firstTrip.last_lat, firstTrip.last_lon]
      : [26.85, 79.15];

  if (!ready) return null;

  return (
    <MapContainer
      center={center}
      zoom={8}
      scrollWheelZoom
      className="h-full w-full rounded-[5px]"
      aria-label="BackHaulX multi-corridor control tower map"
    >
      <style>{CSS}</style>
      <AutoResize />
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />

      {trips.filter((t) => ACTIVE.has(t.status)).map((trip) => {
        const lineLatLng = (trip.route_geojson?.coordinates ?? []).map(
          ([lon, lat]) => [lat, lon] as [number, number]
        );
        const polyLatLng = (trip.buffer_geojson?.coordinates?.[0] ?? []).map(
          ([lon, lat]) => [lat, lon] as [number, number]
        );
        return (
          <Fragment key={trip.trip_id}>
            {polyLatLng.length > 2 && (
              <Polygon
                positions={polyLatLng}
                pathOptions={{
                  color: "#F5C400",
                  weight: 1.5,
                  fillColor: "#F5C400",
                  fillOpacity: 0.14,
                }}
              />
            )}
            {lineLatLng.length > 1 && (
              <Polyline
                positions={lineLatLng}
                pathOptions={{ color: "#111111", weight: 3.5, opacity: 0.85 }}
              />
            )}
            {(() => {
              const hasFix = trip.last_lat != null && trip.last_lon != null;
              const at: Pt | null = hasFix ? [trip.last_lat!, trip.last_lon!] : (lineLatLng[0] as Pt | undefined) ?? null;
              if (!at) return null;
              const { frac, dir } = progressAlong(lineLatLng as Pt[], at);
              const loads = consignments.filter((c) => c.assigned_trip_id === trip.trip_id);
              return (
                <Marker
                  position={at}
                  icon={makeTruckIcon(dir, trip.status === "IN_PROGRESS")}
                  zIndexOffset={1000}
                >
                  <Tooltip className="bhx-tip" direction="top" offset={[0, -26]} opacity={1} sticky={false}>
                    <TripCard trip={trip} loads={loads} driver={byDriver.get(trip.driver_id)} frac={frac} atRoute={hasFix} />
                  </Tooltip>
                </Marker>
              );
            })()}
          </Fragment>
        );
      })}

      {consignments.map((c) => (
        <Marker key={`c-${c.id}`} position={[c.pickup_lat, c.pickup_lon]} icon={loadIcon}>
          <Popup>
            <div className="text-xs font-semibold">
              Load #{c.id}: {c.title}
              <br />
              {c.weight_kg} kg • {c.status} • ₹{c.offered_rate}
            </div>
          </Popup>
        </Marker>
      ))}
    </MapContainer>
  );
}
