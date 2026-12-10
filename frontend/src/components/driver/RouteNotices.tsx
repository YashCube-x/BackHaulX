"use client";

import { TriangleAlert } from "lucide-react";
import type { RouteNotice } from "./DriverContext";

/** Stops that fall inside a city heavy-truck no-entry zone, with the hub hand-off advice. */
export function RouteNotices({ notices }: { notices: RouteNotice[] }) {
  if (notices.length === 0) return null;
  return (
    <div role="status" className="rounded-xl border border-[#F5C400] bg-[#FFF6CC] p-3 text-sm text-[#111111]">
      <p className="flex items-center gap-1.5 font-bold">
        <TriangleAlert className="h-4 w-4 shrink-0" /> City no-entry zones on this route
      </p>
      <ul className="mt-1.5 space-y-1 text-xs">
        {notices.map((n, i) => (
          <li key={`${n.stop}-${n.type}-${i}`}>
            <span className="font-bold">{n.stop}</span> ({n.type.toLowerCase()}) is inside {n.city}&apos;s heavy-truck no-entry hours.
            {n.handoff && " Hand this load to a micro-hub outside the zone."}
          </li>
        ))}
      </ul>
    </div>
  );
}
