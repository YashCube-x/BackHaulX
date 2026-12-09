"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { Fragment, useEffect, useState } from "react";
import { MapContainer, Marker, Polygon, Polyline, Popup, TileLayer } from "react-leaflet";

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
}

const truckIcon = L.divIcon({
  className: "",
  iconSize: [34, 34],
  iconAnchor: [17, 17],
  html: `<div style="width:34px;height:34px;border-radius:9999px;background:#F5C400;border:2.5px solid #111;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:12px;color:#111;box-shadow:0 2px 8px rgba(0,0,0,.3)">T</div>`,
});

const loadIcon = L.divIcon({
  className: "",
  iconSize: [16, 16],
  iconAnchor: [8, 8],
  html: `<div style="width:16px;height:16px;border-radius:9999px;background:#10B981;border:2px solid #111"></div>`,
});

export default function AdminMap({
  trips,
  consignments,
}: {
  trips: AdminTripFeature[];
  consignments: AdminConsignmentItem[];
}) {
  // Mount the Leaflet map only after the component is committed, and tear it down first on
  // unmount. Fast Refresh / Strict Mode otherwise re-add layers to an already-destroyed map
  // ("this.getPane() is undefined").
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- client-only mount gate for Leaflet
    setReady(true);
    return () => setReady(false);
  }, []);

  const firstTrip = trips[0];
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
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />

      {trips.map((trip) => {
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
            {trip.last_lat != null && trip.last_lon != null && (
              <Marker position={[trip.last_lat, trip.last_lon]} icon={truckIcon}>
                <Popup>
                  <div className="text-xs font-semibold">
                    Trip #{trip.trip_id}: {trip.origin_name} -&gt; {trip.dest_name}
                    <br />
                    Status: {trip.status} | Net Profit: ₹{trip.net_profit_inr}
                  </div>
                </Popup>
              </Marker>
            )}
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
