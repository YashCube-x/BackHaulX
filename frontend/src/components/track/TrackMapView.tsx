"use client";
import dynamic from "next/dynamic";

export const TrackMapView = dynamic(() => import("./TrackMap"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-neutral-200" />,
});
