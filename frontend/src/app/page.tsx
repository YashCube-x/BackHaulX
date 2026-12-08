import Link from "next/link";
import {
  ArrowRight,
  Route,
  ShieldCheck,
  Truck,
  Zap,
} from "lucide-react";
import { QuoteCalculator } from "@/components/QuoteCalculator";
import { CORRIDOR_PRESETS } from "@/lib/corridors";

export default function HomePage() {
  return (
    <div>
      {/* Hero + Quote Calculator */}
      <section className="border-b border-[#E2E8F0] bg-white py-12 lg:py-16">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:px-8">
          <div className="lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#F9C935] bg-[#FEF9C3] px-3.5 py-1 text-xs font-bold text-[#111827]">
              <span className="h-2 w-2 rounded-full bg-[#10B981]" />
              Zero-Warehouse Highway Corridor Pooling
            </div>

            <h1 className="mt-5 text-4xl font-black tracking-tight text-[#111827] sm:text-5xl lg:leading-[1.1]">
              Ship LTL freight on{" "}
              <span className="inline-block rounded-lg bg-[#F9C935] px-2 py-0.5 text-[#111827]">
                empty return trucks
              </span>
              .
            </h1>

            <p className="mt-5 text-base leading-relaxed text-slate-600 sm:text-lg">
              Over 30% of commercial trucks on Indian highways return empty.
              BackHaulX bundles 500 kg – 2.5 ton MSME loads directly onto
              already-returning trucks for same-day delivery at marginal detour
              rates.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                href="/shipper"
                className="inline-flex items-center gap-2 rounded-full bg-[#F9C935] px-6 py-3.5 text-sm font-extrabold text-[#111827] shadow-xs transition-colors hover:bg-[#FFCA20]"
              >
                Open MSME Shipper Portal
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/register"
                className="inline-flex items-center gap-2 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-6 py-3.5 text-sm font-bold text-[#111827] transition-colors hover:bg-slate-100"
              >
                Register Factory / Seller
              </Link>
            </div>

            {/* Active Corridor Stats */}
            <div className="mt-10 grid grid-cols-3 gap-3 border-t border-[#E2E8F0] pt-6">
              {CORRIDOR_PRESETS.map((corridor) => (
                <div
                  key={corridor.id}
                  className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3"
                >
                  <div className="text-xs font-bold text-[#111827]">
                    {corridor.name}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                    {corridor.highway} · {corridor.distanceKm} km
                  </div>
                  <div className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-[#10B981]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                    {corridor.activeTrucks} trucks live
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6">
            <QuoteCalculator />
          </div>
        </div>
      </section>

      {/* 3-Pillar Architecture */}
      <section className="py-14 lg:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-extrabold tracking-tight text-[#111827] sm:text-3xl">
              Built for regional MSMEs &amp; highway reliability
            </h2>
            <p className="mt-2 text-sm text-slate-600 sm:text-base">
              No hub-and-spoke warehouse delays, no opaque WhatsApp brokers.
            </p>
          </div>

          <div className="mt-8 grid gap-6 md:grid-cols-3">
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-xs">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#111827] text-[#F9C935]">
                <Route className="h-5 w-5" />
              </span>
              <h3 className="mt-4 text-base font-extrabold text-[#111827]">
                15 km PostGIS Corridor Buffer
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Both pickup and dropoff are matched within a 15 km highway
                corridor around the returning truck&apos;s actual OSRM route
                geometry.
              </p>
            </div>

            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-xs">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F9C935] text-[#111827]">
                <Zap className="h-5 w-5" />
              </span>
              <h3 className="mt-4 text-base font-extrabold text-[#111827]">
                OR-Tools Marginal Pricing
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                You pay for the marginal detour cost (extra fuel, tolls, and
                loading time) rather than chartering an entire round-trip
                truck.
              </p>
            </div>

            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-xs">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-[#10B981] ring-1 ring-emerald-200">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <h3 className="mt-4 text-base font-extrabold text-[#111827]">
                Geofenced OTP &amp; Camera e-PoD
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Every consignment generates 4-digit Pickup and Delivery OTPs.
                Drivers verify OTPs at the geofence and upload photo Proof of
                Delivery.
              </p>
            </div>
          </div>

          <div className="mt-10 flex flex-col items-start justify-between gap-4 rounded-3xl bg-[#111827] p-6 text-white sm:flex-row sm:items-center sm:p-8">
            <div className="flex items-center gap-4">
              <span className="hidden h-12 w-12 items-center justify-center rounded-2xl bg-[#F9C935] text-[#111827] sm:flex">
                <Truck className="h-6 w-6" />
              </span>
              <div>
                <h3 className="text-lg font-extrabold">
                  Ready to dispatch an LTL load?
                </h3>
                <p className="text-sm text-slate-300">
                  Post a consignment in the MSME Shipper Portal and get instant
                  Pickup &amp; Delivery OTPs.
                </p>
              </div>
            </div>
            <Link
              href="/shipper"
              className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[#F9C935] px-6 py-3 text-sm font-extrabold text-[#111827] hover:bg-[#FFCA20]"
            >
              Go to /shipper
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
