export interface CityHub {
  name: string;
  label: string;
  lat: number;
  lon: number;
}

export interface CorridorPreset {
  id: string;
  name: string;
  highway: string;
  distanceKm: number;
  origin: CityHub;
  destination: CityHub;
  activeTrucks: number;
}

export const CITY_HUBS: CityHub[] = [
  { name: "Agra", label: "Agra (Sikandra Industrial Area)", lat: 27.2046, lon: 77.9681 },
  { name: "Firozabad", label: "Firozabad (Glassware Cluster)", lat: 27.1591, lon: 78.3957 },
  { name: "Etawah", label: "Etawah (NH-19 Bypass)", lat: 26.7855, lon: 79.0215 },
  { name: "Kanpur", label: "Kanpur (Panki Industrial Area)", lat: 26.4499, lon: 80.2319 },
  { name: "Delhi", label: "Delhi (Okhla Phase II)", lat: 28.5355, lon: 77.2732 },
  { name: "Jaipur", label: "Jaipur (Vishwakarma Industrial Area)", lat: 26.9855, lon: 75.7745 },
  { name: "Pune", label: "Pune (Chakan MIDC)", lat: 18.7606, lon: 73.8636 },
  { name: "Nashik", label: "Nashik (Ambad MIDC)", lat: 19.9615, lon: 73.7485 },
];

export const CORRIDOR_PRESETS: CorridorPreset[] = [
  {
    id: "agra-kanpur",
    name: "Agra ➔ Kanpur",
    highway: "NH-19",
    distanceKm: 285,
    origin: CITY_HUBS[0],
    destination: CITY_HUBS[3],
    activeTrucks: 14,
  },
  {
    id: "delhi-jaipur",
    name: "Delhi ➔ Jaipur",
    highway: "NH-48",
    distanceKm: 278,
    origin: CITY_HUBS[4],
    destination: CITY_HUBS[5],
    activeTrucks: 21,
  },
  {
    id: "pune-nashik",
    name: "Pune ➔ Nashik",
    highway: "NH-60",
    distanceKm: 210,
    origin: CITY_HUBS[6],
    destination: CITY_HUBS[7],
    activeTrucks: 9,
  },
];
