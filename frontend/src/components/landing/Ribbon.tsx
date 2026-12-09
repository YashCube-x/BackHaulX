const WORDS = ["Buying", "Shipping", "Tracking", "Delivery"];

/** Diagonal scrolling strip under the hero. Pure CSS animation (no JS), pauses for reduced-motion. */
export function Ribbon() {
  const row = Array.from({ length: 4 }, () => WORDS).flat();
  return (
    <div aria-hidden className="relative -my-6 h-40 overflow-hidden sm:-my-10 sm:h-48">
      <div className="absolute left-[-5%] top-1/2 w-[110%] -translate-y-1/2 -rotate-[4deg] bg-[#111111] py-4 shadow-[0_0_0_6px_#F5C400] sm:py-5">
        <div className="ribbon-track flex w-max items-center gap-8 whitespace-nowrap">
          {[0, 1].map((dup) => (
            <div key={dup} className="flex items-center gap-8">
              {row.map((w, i) => (
                <span key={`${dup}-${i}`} className="flex items-center gap-8">
                  <span className="font-display text-xl font-semibold uppercase tracking-[0.18em] text-[#F5C400] sm:text-3xl">
                    {w}
                  </span>
                  <span className="h-2 w-2 rounded-full bg-[#F5C400]" />
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
