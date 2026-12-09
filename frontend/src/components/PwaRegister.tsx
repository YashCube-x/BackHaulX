"use client";

import { useEffect } from "react";

/**
 * Registers /sw.js in production. In dev it does the opposite: it removes any worker left over
 * from an earlier `npm run start` and clears its caches, so stale production chunks are never served.
 */
export function PwaRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production") {
      void navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .then(() => ("caches" in window ? caches.keys() : []))
        .then((keys) => Promise.all(keys.filter((k) => k.startsWith("bhx-")).map((k) => caches.delete(k))))
        .catch(() => undefined);
      return;
    }
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
  }, []);
  return null;
}
