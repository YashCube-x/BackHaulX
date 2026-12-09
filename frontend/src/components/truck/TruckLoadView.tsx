"use client";

import dynamic from "next/dynamic";
import type { TruckLoad3DProps } from "./TruckLoad3D";

/** Three.js is browser-only and heavy: load it lazily, never on the server. */
const TruckLoad3D = dynamic(
  () => import("./TruckLoad3D").then((m) => m.TruckLoad3D),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center font-mono text-xs text-neutral-500">
        Loading 3D truck…
      </div>
    ),
  }
);

export function TruckLoadView(props: TruckLoad3DProps) {
  return <TruckLoad3D {...props} />;
}
