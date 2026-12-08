import Link from "next/link";
import { ArrowRight, Check, ScanLine, ShieldCheck, Signal } from "lucide-react";
import { QuoteCalculator } from "@/components/QuoteCalculator";
import { LandingTruck } from "@/components/LandingTruck";

const STEPS = [
  { n: "01", title: "Book", body: "Pickup, drop and weight (500 kg to 2.5 tonne). About a minute." },
  { n: "02", title: "Matched to a returning truck", body: "A truck already coming back on NH-19, with your pickup and drop inside its 15 km corridor." },
  { n: "03", title: "OTP at pickup", body: "Driver reaches your gate. A 4-digit geofenced OTP confirms loading." },
  { n: "04", title: "e-PoD at delivery", body: "Delivery OTP plus a photo proof. GST invoice generated on settlement." },
];

const COMPARE = [
  { name: "Dedicated truck", time: "1 day", cost: "₹9,243", track: "Phone calls", hi: false },
  { name: "Courier hub", time: "3–4 days", cost: "₹5,800", track: "Hub scans only", hi: false },
  { name: "BackHaulX", time: "Same day / 1 day", cost: "₹3,751", track: "Live GPS + OTP", hi: true },
];

export default function HomePage() {
  return (
    <div>
      {/* Hero */}
      <section className="border-b border-[#111111]/10 bg-white">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:gap-14 lg:px-8 lg:py-20">
          <div className="lg:col-span-6">
            <p className="font-mono text-xs font-semibold uppercase tracking-widest text-neutral-500">
              Agra – Kanpur · NH-19 · live corridor
            </p>
            <h1 className="font-display mt-4 text-4xl font-extrabold leading-[1.05] sm:text-6xl">
              Ship 500 kg to 2.5 tonne on a truck that is{" "}
              <span className="bg-[#F5C400] px-2">already going your way</span>.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-neutral-700 sm:text-lg">
              About 30% of trucks on Indian highways come back empty. We pool MSME loads onto those
              return trips, so you pay the detour, not the whole truck.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/shipper"
                className="inline-flex h-12 items-center gap-2 rounded-lg bg-[#111111] px-6 text-sm font-bold text-[#F5C400] hover:bg-black"
              >
                Open shipper portal <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/driver"
                className="inline-flex h-12 items-center rounded-lg border border-[#111111] px-6 text-sm font-bold hover:bg-[#F5C400]"
              >
                I drive a truck
              </Link>
            </div>
          </div>
          <div id="quote" className="scroll-mt-24 lg:col-span-6">
            <QuoteCalculator />
          </div>
        </div>
      </section>

      {/* Corridor strip */}
      <section aria-labelledby="corridor-h" className="border-b border-[#111111]/10 bg-[#FAFAF7]">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 id="corridor-h" className="font-display text-2xl font-extrabold sm:text-3xl">
              One corridor, done properly
            </h2>
            <p className="font-mono text-xs text-neutral-600">275 km · 15 km pickup band each side</p>
          </div>
          <CorridorSvg />
        </div>
      </section>

      {/* 3D truck */}
      <section aria-labelledby="space-h" className="border-b border-[#111111]/10 bg-white">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="self-start lg:sticky lg:top-24 lg:col-span-5">
            <p className="font-mono text-xs font-semibold uppercase tracking-widest text-neutral-500">See the space</p>
            <h2 id="space-h" className="font-display mt-3 text-3xl font-extrabold sm:text-4xl">
              Every truck is split into 6 bays. You see exactly which ones are empty.
            </h2>
            <p className="mt-4 text-neutral-700">
              Three bays on the lower deck for heavy cargo, three above for lighter loads. Each bay
              shows free kilograms. Tick a load and watch where it will sit.
            </p>
            <ul className="mt-6 space-y-3 text-sm">
              {[
                "Heavy cargo goes low, light cargo goes up.",
                "Best-fit placement: no bay is ever over capacity.",
                "Drivers use the same view to choose which loads to carry.",
              ].map((t) => (
                <li key={t} className="flex gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#16A34A]" strokeWidth={3} />
                  {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="lg:col-span-7">
            <LandingTruck />
          </div>
        </div>
      </section>

      {/* How it works */}
      <section aria-labelledby="how-h" className="border-b border-[#111111]/10 bg-[#FAFAF7]">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <h2 id="how-h" className="font-display text-2xl font-extrabold sm:text-3xl">
            How a pooled trip works
          </h2>
          <ol className="mt-8 grid gap-px overflow-hidden rounded-xl border border-[#111111]/12 bg-[#111111]/12 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s) => (
              <li key={s.n} className="bg-white p-5">
                <span className="num text-sm font-bold text-[#B38F00]">{s.n}</span>
                <h3 className="font-display mt-2 text-lg font-bold leading-snug">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Comparison */}
      <section aria-labelledby="cmp-h" className="border-b border-[#111111]/10 bg-white">
        <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8">
          <h2 id="cmp-h" className="font-display text-2xl font-extrabold sm:text-3xl">
            1,200 kg, Agra to Kanpur
          </h2>
          <div className="mt-6 overflow-x-auto rounded-xl border border-[#111111]/12">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="bg-[#FAFAF7] text-xs uppercase tracking-wide text-neutral-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Option</th>
                  <th className="px-4 py-3 font-semibold">Transit</th>
                  <th className="px-4 py-3 font-semibold">Cost</th>
                  <th className="px-4 py-3 font-semibold">Tracking</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#111111]/8">
                {COMPARE.map((r) => (
                  <tr key={r.name} className={r.hi ? "bg-[#F5C400]" : ""}>
                    <th scope="row" className="px-4 py-4 font-display text-base font-bold">{r.name}</th>
                    <td className="px-4 py-4">{r.time}</td>
                    <td className="num px-4 py-4 font-bold">{r.cost}</td>
                    <td className="px-4 py-4">{r.track}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-neutral-500">Indicative figures for 1,200 kg. The BackHaulX and dedicated-truck rates match the calculator above; courier cost is a market estimate. Your exact rate comes from the quote.</p>
        </div>
      </section>

      {/* Drivers */}
      <section aria-labelledby="drv-h" className="border-b border-[#111111]/10 bg-[#111111] text-white">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:px-8">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-widest text-[#F5C400]">For drivers</p>
            <h2 id="drv-h" className="font-display mt-3 text-3xl font-extrabold sm:text-4xl">
              Your empty return is worth money.
            </h2>
            <p className="mt-4 max-w-md text-neutral-300">
              Tell us where you are heading. Accept the loads that fit, take 60% as advance, and
              get the rest on delivery. Works as an app on your phone, no Play Store needed.
            </p>
            <Link href="/driver" className="mt-6 inline-flex h-12 items-center gap-2 rounded-lg bg-[#F5C400] px-6 text-sm font-bold text-[#111111]">
              Open driver app <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="rounded-2xl bg-white p-6 text-[#111111]">
            <p className="text-xs font-bold uppercase tracking-wide text-neutral-500">Sample return trip · 3 loads</p>
            <dl className="num mt-4 space-y-3 text-base">
              <div className="flex justify-between"><dt className="font-sans text-neutral-600">Gross billing</dt><dd className="font-semibold">₹8,400</dd></div>
              <div className="flex justify-between"><dt className="font-sans text-neutral-600">Detour cost</dt><dd className="font-semibold">− ₹650</dd></div>
              <div className="flex justify-between border-t border-[#111111]/10 pt-3"><dt className="font-sans font-semibold">Net profit</dt><dd className="text-xl font-bold text-[#16A34A]">₹7,750</dd></div>
              <div className="flex justify-between rounded-lg bg-[#F5C400] px-3 py-2"><dt className="font-sans font-semibold">60% advance at pickup</dt><dd className="font-bold">₹5,040</dd></div>
            </dl>
          </div>
        </div>
      </section>

      {/* Trust */}
      <section aria-label="Trust" className="bg-white">
        <div className="mx-auto grid max-w-7xl gap-px px-4 py-12 sm:px-6 md:grid-cols-3 lg:px-8">
          {[
            { Icon: ShieldCheck, t: "KYC-verified drivers", d: "Aadhaar, driving licence and RC checked before the first load." },
            { Icon: ScanLine, t: "Geofenced OTP", d: "Pickup and drop OTPs only work at the right gate." },
            { Icon: Signal, t: "Live GPS", d: "Share a tracking link with the receiver." },
          ].map(({ Icon, t, d }) => (
            <div key={t} className="flex gap-3 py-3 md:px-4">
              <Icon className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <h3 className="font-display text-base font-bold">{t}</h3>
                <p className="mt-1 text-sm text-neutral-600">{d}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function CorridorSvg() {
  const towns = [
    { x: 60, label: "Agra", km: "0 km" },
    { x: 330, label: "Firozabad", km: "42 km" },
    { x: 640, label: "Etawah", km: "130 km" },
    { x: 1000, label: "Kanpur", km: "275 km" },
  ];
  const trucks = [
    { x: 200, free: "3,800 kg free" },
    { x: 520, free: "6,200 kg free" },
    { x: 830, free: "2,400 kg free" },
  ];
  return (
    <div className="mt-6 overflow-x-auto rounded-xl border border-[#111111]/12 bg-white">
      <svg viewBox="0 0 1060 190" className="min-w-[760px]" role="img" aria-label="NH-19 from Agra to Kanpur with a 15 km corridor band and returning trucks">
        <path d="M60 100 C 220 70, 420 130, 640 100 S 900 80, 1000 100" fill="none" stroke="#FFF1B3" strokeWidth="64" strokeLinecap="round" />
        <path d="M60 100 C 220 70, 420 130, 640 100 S 900 80, 1000 100" fill="none" stroke="#111111" strokeWidth="5" strokeLinecap="round" />
        <path d="M60 100 C 220 70, 420 130, 640 100 S 900 80, 1000 100" fill="none" stroke="#F5C400" strokeWidth="2" strokeDasharray="10 12" strokeLinecap="round" />
        {towns.map((t) => (
          <g key={t.label}>
            <circle cx={t.x} cy={t.x === 60 ? 100 : t.x === 330 ? 94 : t.x === 640 ? 100 : 100} r="9" fill="#fff" stroke="#111111" strokeWidth="4" />
            <text x={t.x} y="160" textAnchor="middle" fontSize="15" fontWeight="700" fill="#111111">{t.label}</text>
            <text x={t.x} y="178" textAnchor="middle" fontSize="12" fill="#6B6B66" fontFamily="var(--font-jb)">{t.km}</text>
          </g>
        ))}
        {trucks.map((t) => (
          <g key={t.x} transform={`translate(${t.x},0)`}>
            <rect x="-48" y="18" width="96" height="26" rx="6" fill="#111111" />
            <text x="0" y="35" textAnchor="middle" fontSize="12" fontWeight="600" fill="#F5C400" fontFamily="var(--font-jb)">{t.free}</text>
            <path d="M0 44 V 84" stroke="#111111" strokeWidth="2" />
            <circle cx="0" cy="92" r="6" fill="#16A34A" stroke="#fff" strokeWidth="2" />
          </g>
        ))}
      </svg>
    </div>
  );
}
