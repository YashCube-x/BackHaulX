import { Suspense } from "react";
import { Navbar } from "@/components/Navbar";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <Suspense fallback={<div className="h-16" />}>
        <Navbar />
      </Suspense>
      <main className="flex-1">{children}</main>
      <footer className="border-t border-[#111111]/10 bg-white py-8 text-sm text-neutral-600">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#F5C400]" />
            <span className="font-display font-bold text-[#111111]">BackHaulX</span>
            <span className="text-neutral-300">·</span>
            <span>Agra – Kanpur NH-19 corridor</span>
          </div>
          <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-neutral-500">
            <span>15 km corridor</span>
            <span className="text-neutral-300">/</span>
            <span>Geofenced OTP</span>
            <span className="text-neutral-300">/</span>
            <span>e-PoD</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
