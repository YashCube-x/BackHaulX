"use client";

import { useSyncExternalStore } from "react";
import { useEffect } from "react";
import { AuthUser, api, getStoredUser } from "@/lib/api";

// getStoredUser() parses JSON, so cache by the raw string to keep the snapshot referentially stable.
let lastRaw: string | null | undefined;
let lastUser: AuthUser | null = null;

function snapshot(): AuthUser | null {
  const raw = typeof window === "undefined" ? null : window.localStorage.getItem("backhaulx_user");
  if (raw !== lastRaw) {
    lastRaw = raw;
    lastUser = getStoredUser();
  }
  return lastUser;
}

function subscribe(cb: () => void) {
  window.addEventListener("backhaulx:auth-change", cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener("backhaulx:auth-change", cb);
    window.removeEventListener("storage", cb);
  };
}

/** The signed-in user from the stored session; null on the server and before sign-in. */
export function useSessionUser(): AuthUser | null {
  return useSyncExternalStore(subscribe, snapshot, () => null);
}

const KYC_POLL_MS = 5000;

/**
 * Keeps the stored session fresh for a signed-in driver: every 5 s while the tab is visible and KYC
 * is not VERIFIED, and once on focus / tab-visible. `api.getMe()` rewrites `backhaulx_user` when the
 * status changes, which re-renders everything that uses `useSessionUser()` (badge, profile, KYC page).
 * Stops by itself if the server has no /auth/me yet (getMe resolves null).
 */
export function useKycSync(): void {
  const user = useSessionUser();
  const isDriver = user?.role === "DRIVER";
  const verified = user?.kyc_status === "VERIFIED";

  useEffect(() => {
    if (!isDriver) return;
    let stopped = false;
    const tick = async () => {
      if (stopped || document.visibilityState !== "visible") return;
      try {
        const me = await api.getMe();
        if (me === null) stopped = true; // endpoint missing or session gone: stop asking
      } catch {
        /* transient: try again on the next tick */
      }
    };
    void tick();
    const id = verified ? undefined : window.setInterval(() => void tick(), KYC_POLL_MS);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("focus", tick);
    return () => {
      stopped = true;
      if (id) window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("focus", tick);
    };
  }, [isDriver, verified]);
}
