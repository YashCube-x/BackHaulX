"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { getStoredUser, type UserRole } from "@/lib/api";
import { homeFor, portalOf } from "@/lib/roles";

/**
 * Client-side route guard (UX only). Real authorisation is enforced by the API
 * through the JWT role; never rely on this for security.
 */
export function RoleGate({ allow, children }: { allow: UserRole[]; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [ok, setOk] = useState(false);

  useEffect(() => {
    const u = getStoredUser();
    if (!u) {
      const as = allow.includes("DRIVER") ? "driver" : allow.includes("ADMIN") ? "staff" : "shipper";
      router.replace(`/login?as=${as}&next=${encodeURIComponent(pathname + window.location.search)}`);
      return;
    }
    if (!allow.includes(u.role)) {
      router.replace(homeFor(u.role));
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read browser-only storage after hydration
    setOk(true);
    const onChange = () => { if (!getStoredUser()) router.replace(`/login?as=${portalOf(u.role).toLowerCase()}`); };
    window.addEventListener("backhaulx:auth-change", onChange);
    return () => window.removeEventListener("backhaulx:auth-change", onChange);
  }, [allow, router, pathname]);

  if (!ok) {
    return <div className="flex min-h-[50vh] items-center justify-center text-sm text-neutral-500" role="status">Checking sign-in…</div>;
  }
  return <>{children}</>;
}
