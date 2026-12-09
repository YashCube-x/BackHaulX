import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "BackHaulX Driver",
    short_name: "BackHaulX",
    description: "Fill your empty return trip. Accept detour offers, plan truck load, verify OTP and e-PoD.",
    start_url: "/driver",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#FAFAF7",
    theme_color: "#F5C400",
    categories: ["business", "logistics"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Truck load", short_name: "Load", url: "/driver/trips" },
      { name: "Earnings", short_name: "Earnings", url: "/driver/earnings" },
    ],
  };
}
