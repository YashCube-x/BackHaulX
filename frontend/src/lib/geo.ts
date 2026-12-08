export interface LatLon {
  lat: number;
  lon: number;
}

const R = 6371000;
const rad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in metres. */
export function haversineM(a: LatLon, b: LatLon): number {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Initial bearing in degrees (0 = north). */
export function bearingDeg(a: LatLon, b: LatLon): number {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x =
    Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) -
    Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return (((Math.atan2(y, x) * 180) / Math.PI) + 360) % 360;
}

export function formatDistance(m: number): string {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
}

/** Position at fraction t (0..1) along a polyline, by distance. */
export function pointAlong(path: LatLon[], t: number): { pos: LatLon; heading: number } {
  const clamped = Math.min(1, Math.max(0, t));
  const legs = path.slice(1).map((p, i) => haversineM(path[i], p));
  const total = legs.reduce((s, l) => s + l, 0);
  let target = clamped * total;
  for (let i = 0; i < legs.length; i++) {
    if (target <= legs[i] || i === legs.length - 1) {
      const f = legs[i] === 0 ? 0 : Math.min(1, target / legs[i]);
      const a = path[i];
      const b = path[i + 1];
      return {
        pos: { lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f },
        heading: (bearingDeg(a, b) + 360) % 360,
      };
    }
    target -= legs[i];
  }
  return { pos: path[path.length - 1], heading: 0 };
}

export function pathLengthM(path: LatLon[]): number {
  return path.slice(1).reduce((s, p, i) => s + haversineM(path[i], p), 0);
}
