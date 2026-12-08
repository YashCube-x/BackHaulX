import Link from "next/link";
import { ArrowRight, ScanLine, ShieldCheck, Signal } from "lucide-react";
import { QuoteCalculator } from "@/components/QuoteCalculator";
import { LandingTruck } from "@/components/LandingTruck";
import { CountUp, Reveal, Stagger, StaggerItem, WordReveal } from "@/components/motion/primitives";
import { HoverLift } from "@/components/motion/HoverLift";
import { CorridorAnimated } from "@/components/motion/CorridorAnimated";

const STEPS = [
  { n: "01", title: "Book", body: "Pickup, drop, weight." },
  { n: "02", title: "Matched", body: "A truck already heading your way." },
  { n: "03", title: "Pickup OTP", body: "Loaded at your gate." },
  { n: "04", title: "Delivered", body: "OTP and photo proof." },
];

const COMPARE = [
  { name: "Dedicated truck", time: "1 day", cost: 9243, hi: false },
  { name: "Courier hub", time: "3–4 days", cost: 5800, hi: false },
  { name: "BackHaulX", time: "Same day", cost: 3751, hi: true },
];

export default function HomePage() {
  return (
    <div>
      {/* Hero */}
      <section className="border-b border-[#111111]/10 bg-white">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:gap-14 lg:px-8 lg:py-20">
          <div className="lg:col-span-6">
            <Reveal y={10}>
              <p className="num text-xs font-semibold uppercase tracking-widest text-neutral-500">
                Agra – Kanpur · NH-19
              </p>
            </Reveal>
            <h1 className="font-display mt-4 text-4xl font-extrabold leading-[1.05] sm:text-6xl">
              <WordReveal text="Ride the empty truck already going your way." />
            </h1>
            <Reveal delay={0.5}>
              <p className="mt-5 max-w-md text-base text-neutral-700 sm:text-lg">
                500 kg to 2.5 tonne. Pay the detour, not the whole truck.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link
                  href="/shipper"
                  className="inline-flex h-12 items-center gap-2 rounded-lg bg-[#111111] px-6 text-sm font-bold text-[#F5C400] transition active:scale-95 hover:bg-black"
                >
                  Ship now <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/driver"
                  className="inline-flex h-12 items-center rounded-lg border border-[#111111] px-6 text-sm font-bold transition active:scale-95 hover:bg-[#F5C400]"
                >
                  I drive a truck
                </Link>
              </div>
            </Reveal>
          </div>
          <div id="quote" className="scroll-mt-24 lg:col-span-6">
            <Reveal delay={0.25} y={32}>
              <QuoteCalculator />
            </Reveal>
          </div>
        </div>
      </section>

      {/* Corridor */}
      <section aria-labelledby="corridor-h" className="border-b border-[#111111]/10 bg-[#FAFAF7]">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <Reveal>
            <div className="flex flex-wrap items-end justify-between gap-2">
              <h2 id="corridor-h" className="font-display text-2xl font-extrabold sm:text-3xl">One corridor, done right</h2>
              <p className="num text-xs text-neutral-600">275 km · 15 km band</p>
            </div>
          </Reveal>
          <CorridorAnimated />
        </div>
      </section>

      {/* 3D truck */}
      <section aria-labelledby="space-h" className="border-b border-[#111111]/10 bg-white">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="self-start lg:sticky lg:top-24 lg:col-span-5">
            <Reveal>
              <p className="num text-xs font-semibold uppercase tracking-widest text-neutral-500">See the space</p>
              <h2 id="space-h" className="font-display mt-3 text-3xl font-extrabold sm:text-4xl">
                Six bays. See which are empty.
              </h2>
              <p className="mt-4 text-neutral-700">Green is free. Tap a bay, pick a load, watch it land.</p>
            </Reveal>
          </div>
          <div className="lg:col-span-7">
            <Reveal delay={0.15} y={32}>
              <LandingTruck />
            </Reveal>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section aria-labelledby="how-h" className="border-b border-[#111111]/10 bg-[#FAFAF7]">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <Reveal><h2 id="how-h" className="font-display text-2xl font-extrabold sm:text-3xl">Four steps</h2></Reveal>
          <Stagger as="ol" className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s) => (
              <StaggerItem as="li" key={s.n}>
                <HoverLift className="h-full rounded-xl border border-[#111111]/12 bg-white p-5">
                  <span className="num text-sm font-bold text-[#B38F00]">{s.n}</span>
                  <h3 className="font-display mt-2 text-xl font-bold">{s.title}</h3>
                  <p className="mt-1 text-sm text-neutral-600">{s.body}</p>
                </HoverLift>
              </StaggerItem>
            ))}
          </Stagger>
        </div>
      </section>

      {/* Comparison */}
      <section aria-labelledby="cmp-h" className="border-b border-[#111111]/10 bg-white">
        <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8">
          <Reveal>
            <h2 id="cmp-h" className="font-display text-2xl font-extrabold sm:text-3xl">1,200 kg, Agra to Kanpur</h2>
          </Reveal>
          <Stagger className="mt-6 space-y-3">
            {COMPARE.map((r) => (
              <StaggerItem key={r.name}>
                <div className={`flex items-center justify-between gap-4 rounded-xl border px-5 py-4 ${r.hi ? "border-[#111111] bg-[#F5C400]" : "border-[#111111]/12"}`}>
                  <div>
                    <p className="font-display text-lg font-bold">{r.name}</p>
                    <p className="text-sm text-neutral-700">{r.time}</p>
                  </div>
                  <CountUp to={r.cost} prefix="₹" className="num text-2xl font-bold" />
                </div>
              </StaggerItem>
            ))}
          </Stagger>
          <p className="mt-3 text-xs text-neutral-500">Indicative. Your exact rate comes from the quote.</p>
        </div>
      </section>

      {/* Drivers */}
      <section aria-labelledby="drv-h" className="border-b border-[#111111]/10 bg-[#111111] text-white">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:px-8">
          <Reveal>
            <p className="num text-xs font-semibold uppercase tracking-widest text-[#F5C400]">For drivers</p>
            <h2 id="drv-h" className="font-display mt-3 text-3xl font-extrabold sm:text-4xl">Your empty return pays.</h2>
            <p className="mt-4 max-w-sm text-neutral-300">60% advance at pickup. Works on your phone, no app store.</p>
            <Link href="/driver" className="mt-6 inline-flex h-12 items-center gap-2 rounded-lg bg-[#F5C400] px-6 text-sm font-bold text-[#111111] transition active:scale-95">
              Open driver app <ArrowRight className="h-4 w-4" />
            </Link>
          </Reveal>
          <Reveal delay={0.15} y={32}>
            <div className="rounded-2xl bg-white p-6 text-[#111111]">
              <p className="text-xs font-bold uppercase tracking-wide text-neutral-500">Sample return trip</p>
              <dl className="num mt-4 space-y-3 text-base">
                <div className="flex justify-between"><dt className="font-sans text-neutral-600">Gross</dt><dd className="font-semibold"><CountUp to={8400} prefix="₹" /></dd></div>
                <div className="flex justify-between"><dt className="font-sans text-neutral-600">Detour</dt><dd className="font-semibold">− ₹650</dd></div>
                <div className="flex justify-between border-t border-[#111111]/10 pt-3"><dt className="font-sans font-semibold">Net profit</dt><dd className="text-2xl font-bold text-[#16A34A]"><CountUp to={7750} prefix="₹" /></dd></div>
                <div className="flex justify-between rounded-lg bg-[#F5C400] px-3 py-2"><dt className="font-sans font-semibold">Advance</dt><dd className="font-bold">₹5,040</dd></div>
              </dl>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Trust */}
      <section aria-label="Trust" className="bg-white">
        <Stagger className="mx-auto grid max-w-7xl gap-4 px-4 py-12 sm:px-6 md:grid-cols-3 lg:px-8">
          {[
            { Icon: ShieldCheck, t: "KYC-verified drivers" },
            { Icon: ScanLine, t: "Geofenced OTP" },
            { Icon: Signal, t: "Live GPS tracking" },
          ].map(({ Icon, t }) => (
            <StaggerItem key={t}>
              <HoverLift className="flex items-center gap-3 rounded-xl border border-[#111111]/12 p-4">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#F5C400]"><Icon className="h-5 w-5" /></span>
                <h3 className="font-display text-base font-bold">{t}</h3>
              </HoverLift>
            </StaggerItem>
          ))}
        </Stagger>
      </section>
    </div>
  );
}
