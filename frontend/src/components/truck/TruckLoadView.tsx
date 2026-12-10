"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { TruckLoad3DProps } from "./TruckLoad3D";

const Placeholder = () => (
  <div className="flex h-full w-full items-center justify-center font-mono text-xs text-neutral-500">
    Loading 3D truck…
  </div>
);

/** Three.js is browser-only and heavy: load it lazily, never on the server. */
const TruckLoad3D = dynamic(
  () => import("./TruckLoad3D").then((m) => m.TruckLoad3D),
  { ssr: false, loading: Placeholder }
);

/** Only fetch/mount the 3D scene once it is near the viewport so it does not delay first load. */
export function TruckLoadView(props: TruckLoad3DProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- fallback for old browsers
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: "300px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={ref} className="h-full w-full">
      {visible ? <TruckLoad3D {...props} /> : <Placeholder />}
    </div>
  );
}
