"use client";

import { useSyncExternalStore } from "react";
import { AuthUser, getStoredUser } from "@/lib/api";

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
