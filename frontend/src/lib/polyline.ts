import type { LatLon } from "./geo";

/** Decode a Google-style encoded polyline (precision 5). Returns [] on bad input. */
export function decodePolyline(str: string | null): LatLon[] {
  if (!str) return [];
  const out: LatLon[] = [];
  let i = 0, lat = 0, lon = 0;
  try {
    while (i < str.length) {
      for (const axis of [0, 1]) {
        let shift = 0, result = 0, b: number;
        do {
          b = str.charCodeAt(i++) - 63;
          result |= (b & 0x1f) << shift;
          shift += 5;
        } while (b >= 0x20 && i <= str.length);
        const d = result & 1 ? ~(result >> 1) : result >> 1;
        if (axis === 0) lat += d; else lon += d;
      }
      out.push({ lat: lat / 1e5, lon: lon / 1e5 });
    }
  } catch {
    return [];
  }
  return out.every((p) => Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180) ? out : [];
}
