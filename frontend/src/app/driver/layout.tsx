import type { Metadata } from "next";
import { DriverShell } from "@/components/driver/DriverShell";

export const metadata: Metadata = {
  title: "BackHaulX Driver",
  description: "Broadcast your empty return trip, plan truck load and get paid.",
};

export default function DriverLayout({ children }: { children: React.ReactNode }) {
  return <DriverShell>{children}</DriverShell>;
}
