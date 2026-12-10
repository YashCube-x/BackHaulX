import Link from "next/link";
import { ArrowRight, ArrowUpRight, ScanLine, ShieldCheck, Signal } from "lucide-react";
import { QuoteCalculator } from "@/components/QuoteCalculator";
import { LandingTruck } from "@/components/LandingTruck";
import { CountUp, Reveal, Stagger, StaggerItem, WordReveal } from "@/components/motion/primitives";
import { HoverLift } from "@/components/motion/HoverLift";
import { CorridorAnimated } from "@/components/motion/CorridorAnimated";
import { BoxesArt, ContainerArt, RoadArt, TrackArt, TruckArt } from "@/components/landing/Art";
import { BoxIcon } from "@/components/landing/Art";
import { Ribbon } from "@/components/landing/Ribbon";
import { TrackWidget } from "@/components/landing/TrackWidget";
import { FactSlider } from "@/components/landing/FactSlider";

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

function ServiceCard({
  Art, label, note, live, tall,
}: { Art: React.ComponentType<{ className?: string }>; label: string; note: string; live?: boolean; tall?: boolean }) {
  return (
    <HoverLift className="group relative overflow-hidden rounded-2xl bg-[#111111]">
      <Art className={`w-full object-cover ${tall ? "aspect-[4/5] md:aspect-[3/4]" : "aspect-[4/3]"}`} />
      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-black/85 to-transparent p-4 pt-12">
        <div>
          <p className="font-display text-base font-bold text-white sm:text-lg">{label}</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-white/70">
            {live && <span className="h-1.5 w-1.5 rounded-full bg-[#16A34A]" />}
            {note}
          </p>
        </div>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F5C400] text-[#111111] transition group-hover:rotate-45">
          <ArrowUpRight className="h-4 w-4" />
        </span>
      </div>
    </HoverLift>
  );
}

export default function HomePage() {
  return (
    <div>
      {/* Hero */}
      <section className="flex items-center overflow-hidden bg-[#FAFAF7] lg:min-h-[calc(100svh-4rem-9rem)]">
        <div className="mx-auto grid w-full max-w-7xl items-center gap-8 px-4 pb-8 pt-10 sm:px-6 lg:grid-cols-2 lg:gap-6 lg:px-8 lg:pt-16">
          <div>
            <h1 className="font-display text-4xl font-extrabold leading-[1.08] sm:text-6xl">
              <WordReveal text="Ride the empty truck already going your way." />
              <BoxIcon className="ml-3 inline-block h-9 w-9 align-baseline sm:h-14 sm:w-14" />
            </h1>
            <Reveal delay={0.45}>
              <p className="num mt-6 text-lg font-medium tracking-wide text-neutral-800 sm:text-xl">
                BOOK IT <span className="text-[#B38F00]">|</span> LOAD IT <span className="text-[#B38F00]">|</span> TRACK IT
              </p>
              <p className="mt-3 max-w-md text-sm text-neutral-700 sm:text-base">
                500 kg to 2.5 tonne on trucks already heading back. Pay the detour, not the whole truck.
              </p>
              <div className="mt-7">
                <TrackWidget />
              </div>
            </Reveal>
          </div>
          <Reveal delay={0.2} y={36} className="lg:-mr-10 lg:w-[125%]">
            <TruckArt className="w-full" />
          </Reveal>
        </div>
      </section>

      <Ribbon />

      {/* Value proposition */}
      <section aria-labelledby="value-h" className="bg-[#FAFAF7]">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:px-8 lg:pb-20 lg:pt-28">
          <Reveal>
            <h2 id="value-h" className="font-display text-3xl font-extrabold leading-tight sm:text-5xl">
              Deliver your load{" "}
              <span className="rounded-lg bg-[#F5C400] px-2">safely</span> &amp; quickly
            </h2>
            <p className="mt-5 max-w-md text-neutral-700">
              A truck is already going your way. We match, verify the pickup with an OTP and prove the delivery with a photo.
            </p>
            <div className="mt-8 inline-flex items-center gap-3 rounded-full bg-[#111111] p-1.5 pl-5 text-[#FAFAF7]">
              <span className="num text-sm font-semibold">
                <span className="text-[#F5C400]">15 km</span> corridor band
              </span>
              <Link
                href="/register"
                className="inline-flex h-11 items-center gap-2 rounded-full bg-[#F5C400] px-5 text-sm font-bold text-[#111111] transition active:scale-95 hover:bg-[#E6B800]"
              >
                Get started <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </Reveal>
          <Reveal delay={0.15} y={30}>
            <ContainerArt className="mx-auto w-full max-w-md" />
          </Reveal>
        </div>
      </section>

      {/* Services */}
      <section id="services" aria-labelledby="services-h" className="scroll-mt-20 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
          <Reveal>
            <h2 id="services-h" className="font-display mx-auto max-w-xl text-center text-3xl font-extrabold sm:text-5xl">
              <span className="rounded-lg bg-[#F5C400] px-2">Shipping</span> &amp; logistics services
            </h2>
          </Reveal>
          <Stagger className="mt-10 grid items-start gap-4 md:grid-cols-3">
            <StaggerItem className="md:row-span-2">
              <ServiceCard Art={RoadArt} label="Road transportation" note="Live now: Agra – Kanpur" live tall />
            </StaggerItem>
            <StaggerItem>
              <ServiceCard Art={TrackArt} label="Live tracking & e-PoD" note="Live now: geofenced OTP delivery" live />
            </StaggerItem>
            <StaggerItem>
              <ServiceCard Art={BoxesArt} label="Part-load pooling" note="Live now: 500 kg to 2.5 tonne" live />
            </StaggerItem>
          </Stagger>
          <p className="mt-4 text-center text-xs text-neutral-500">Road freight is the only service open today.</p>
        </div>
      </section>

      {/* Promo banner */}
      <section aria-labelledby="promo-h" className="bg-[#FAFAF7]">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <Reveal y={30}>
            <div className="relative overflow-hidden rounded-3xl bg-[#F5C400] text-[#111111]">
              <div className="relative grid items-center gap-8 p-8 sm:p-12 md:min-h-[26rem] md:grid-cols-[1.1fr_0.9fr]">
                <div className="relative z-10">
                  <div className="mb-6 flex items-start" aria-hidden>
                    <span className="h-20 w-20 overflow-hidden rounded-2xl bg-[#111111] ring-4 ring-[#FAFAF7]"><RoadArt className="h-full w-full object-cover" /></span>
                    <svg width="56" height="64" viewBox="0 0 56 64" className="-ml-1 mt-8"><path d="M0 2h28a12 12 0 0 1 12 12v40h16" fill="none" stroke="#111111" strokeWidth="2" /></svg>
                    <span className="mt-12 h-20 w-20 overflow-hidden rounded-2xl bg-[#FAFAF7] ring-4 ring-[#FAFAF7]"><BoxesArt className="h-full w-full object-cover" /></span>
                  </div>
                  <h2 id="promo-h" className="font-display text-3xl font-extrabold leading-tight sm:text-4xl">
                    Effortless delivery with our logistics solutions
                  </h2>
                  <p className="mt-4 max-w-sm text-sm text-[#111111]/75">
                    Questions during a trip? Our team is on call and replies fast, so a missed pickup never turns into a missed delivery.
                  </p>
                  <Link
                    href="/#track"
                    className="mt-6 inline-flex h-11 items-center gap-2 rounded-full bg-white px-6 text-sm font-bold text-[#111111] transition active:scale-95 hover:bg-[#111111] hover:text-[#F5C400]"
                  >
                    Quick response <ArrowUpRight className="h-4 w-4" />
                  </Link>
                </div>
                <div aria-hidden className="relative mx-auto aspect-square w-full max-w-sm md:absolute md:-bottom-14 md:right-6 md:mx-0 md:w-[24rem] md:max-w-none">
                  <div className="absolute inset-0 overflow-hidden rounded-full bg-[#111111] ring-8 ring-[#FAFAF7]/40">
                    <TrackArt className="absolute inset-0 h-full w-full" />
                  </div>
                </div>
              </div>
            </div>
          </Reveal>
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

      {/* Instant quote (kept from the previous landing) */}
      <section id="quote" aria-labelledby="quote-h" className="scroll-mt-20 border-b border-[#111111]/10 bg-white">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-5">
            <Reveal>
              <p className="num text-xs font-semibold uppercase tracking-widest text-neutral-500">Rate &amp; ship</p>
              <h2 id="quote-h" className="font-display mt-3 text-3xl font-extrabold sm:text-4xl">Your rate in seconds</h2>
              <p className="mt-4 text-neutral-700">Pick pickup and drop, add the weight, see the price.</p>
            </Reveal>
          </div>
          <div className="lg:col-span-7">
            <Reveal delay={0.15} y={28}>
              <QuoteCalculator />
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

      {/* Testimonials */}
      <section aria-labelledby="say-h" className="border-t border-[#111111]/10 bg-[#FAFAF7]">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 md:grid-cols-2 lg:px-8 lg:py-20">
          <Reveal>
            <h2 id="say-h" className="font-display text-3xl font-extrabold sm:text-4xl">
              What <span className="rounded-lg bg-[#F5C400] px-2">you can rely on</span>
            </h2>
            <p className="mt-3 text-neutral-600">Customer stories will appear here as the corridor grows.</p>
          </Reveal>
          <Reveal delay={0.15}>
            <FactSlider />
          </Reveal>
        </div>
      </section>

      {/* Trust */}
      <section aria-label="Trust" className="bg-white">
        <Stagger className="mx-auto grid max-w-7xl gap-4 px-4 py-12 sm:px-6 md:grid-cols-3 lg:px-8">
          {[
            { Icon: ShieldCheck, t: "KYC-verified partners" },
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
