import type { UserRole } from "./api";

export type Portal = "SHIPPER" | "DRIVER" | "STAFF";

/** Where each role lands after sign-in. */
export function homeFor(role: UserRole): string {
  switch (role) {
    case "DRIVER": return "/driver";
    case "ADMIN": return "/admin";
    case "HUB_STAFF": return "/hub";
    default: return "/shipper"; // SELLER, CUSTOMER
  }
}

export function portalOf(role: UserRole): Portal {
  if (role === "DRIVER") return "DRIVER";
  if (role === "ADMIN" || role === "HUB_STAFF") return "STAFF";
  return "SHIPPER";
}
