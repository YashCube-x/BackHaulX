"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo } from "react";
import { MapContainer, Marker, Polyline, TileLayer, useMap } from "react-leaflet";
import type { LatLon } from "@/lib/geo";

const truckIcon = (heading: number) =>
  L.divIcon({
    className: "",
    iconSize: [44, 44],
    iconAnchor: [22, 22],
    html: `<div style="width:44px;height:44px;border-radius:9999px;background:#F5C400;border:3px solid #111;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,.35)"><svg width="22" height="22" viewBox="0 0 24 24" fill="#111" style="transform:rotate(${heading}deg)"><path d="M12 2 4 20l8-4 8 4z"/></svg></div>`,
  });
const dot = (color: string) =>
  L.divIcon({
    className: "",
    iconSize: [18, 18],
    iconAnchor: [9, 9],
    html: `<div style="width:18px;height:18px;border-radius:9999px;background:${color};border:3px solid #111"></div>`,
  });

function Follow({ pos, bounds }: { pos: LatLon | null; bounds: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (bounds.length > 1) map.fitBounds(bounds, { padding: [40, 40] });
    // fit once when the route first arrives
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bounds.length > 1]);
  useEffect(() => {
    if (pos && !map.getBounds().contains([pos.lat, pos.lon])) map.panTo([pos.lat, pos.lon]);
  }, [pos, map]);
  return null;
}

export default function TrackMap({
  pos, heading, route, trail,
}: { pos: LatLon | null; heading: number; route: LatLon[]; trail: LatLon[] }) {
  const line = useMemo(() => route.map((p) => [p.lat, p.lon] as [number, number]), [route]);
  const done = useMemo(() => trail.map((p) => [p.lat, p.lon] as [number, number]), [trail]);
  const center: [number, number] = pos ? [pos.lat, pos.lon] : line[0] ?? [26.85, 80.0];
  return (
    <MapContainer center={center} zoom={9} scrollWheelZoom={false} className="h-full w-full" aria-label="Live truck location map">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {line.length > 1 && <Polyline positions={line} pathOptions={{ color: "#111111", weight: 4, opacity: 0.35, dashArray: "8 8" }} />}
      {done.length > 1 && <Polyline positions={done} pathOptions={{ color: "#16A34A", weight: 5 }} />}
      {line.length > 1 && <Marker position={line[0]} icon={dot("#FFFFFF")} />}
      {line.length > 1 && <Marker position={line[line.length - 1]} icon={dot("#16A34A")} />}
      {pos && <Marker position={[pos.lat, pos.lon]} icon={truckIcon(heading)} />}
      <Follow pos={pos} bounds={line} />
    </MapContainer>
  );
}
