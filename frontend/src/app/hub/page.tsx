"use client";

import { RoleGate } from "@/components/auth/RoleGate";
import { HubClient } from "./HubClient";

export default function HubPage() {
  return (
    <RoleGate allow={["HUB_STAFF", "ADMIN"]}>
      <HubClient />
    </RoleGate>
  );
}
