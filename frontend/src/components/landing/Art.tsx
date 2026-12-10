/* Flat vector illustrations in the BackHaulX palette (yellow #F5C400, ink #111111, white).
   No raster assets: they stay crisp at any size and never go stale. */

const Y = "#F5C400";
const INK = "#111111";

function Wheel({ cx, cy }: { cx: number; cy: number }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r="27" fill={INK} />
      <circle cx={cx} cy={cy} r="12" fill="#FAFAF7" />
      <circle cx={cx} cy={cy} r="4" fill={INK} />
    </g>
  );
}

export function TruckArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 680 320" className={className} role="img" aria-label="BackHaulX freight truck">
      <ellipse cx="340" cy="296" rx="320" ry="9" fill={INK} opacity="0.12" />
      {/* trailer */}
      <rect x="10" y="40" width="430" height="200" rx="14" fill={Y} />
      <rect x="10" y="40" width="430" height="200" rx="14" fill="none" stroke={INK} strokeWidth="5" />
      {[70, 130, 190, 250, 310, 370].map((x) => (
        <line key={x} x1={x} y1="50" x2={x} y2="230" stroke={INK} strokeOpacity="0.14" strokeWidth="4" />
      ))}
      <rect x="10" y="196" width="430" height="44" rx="0" fill={INK} />
      <text x="225" y="170" textAnchor="middle" fontFamily="var(--font-display), sans-serif" fontWeight="800" fontSize="52" fill={INK}>
        BackHaul<tspan fill="#FAFAF7">X</tspan>
      </text>
      {/* cab */}
      <path d="M452 92h102c14 0 24 7 31 19l42 62c4 6 6 13 6 20v47a14 14 0 0 1-14 14H452a14 14 0 0 1-14-14V106a14 14 0 0 1 14-14z" fill={INK} />
      <path d="M470 112h82c8 0 13 3 17 9l30 46H470z" fill="#FAFAF7" />
      <rect x="448" y="204" width="214" height="14" fill={Y} />
      <rect x="640" y="214" width="26" height="22" rx="5" fill={Y} />
      {/* chassis */}
      <rect x="40" y="240" width="620" height="16" rx="6" fill={INK} />
      <Wheel cx={110} cy={262} />
      <Wheel cx={190} cy={262} />
      <Wheel cx={360} cy={262} />
      <Wheel cx={560} cy={262} />
    </svg>
  );
}

export function ContainerArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 480 440" className={className} role="img" aria-label="Shipping container on a crane hook">
      {/* crane hook + cables */}
      <rect x="215" y="0" width="50" height="22" rx="6" fill={INK} />
      <path d="M240 22v38" stroke={INK} strokeWidth="6" />
      <path d="M240 60c-18 0-18 26 0 26" stroke={INK} strokeWidth="8" fill="none" strokeLinecap="round" />
      <path d="M240 60L72 160M240 60L408 160" stroke={INK} strokeWidth="3" />
      {/* container */}
      <g transform="translate(40 150)">
        <rect width="400" height="250" rx="10" fill={Y} />
        {Array.from({ length: 17 }, (_, i) => (
          <rect key={i} x={20 + i * 22} y="14" width="8" height="222" rx="4" fill={INK} opacity="0.13" />
        ))}
        <rect x="0" y="0" width="400" height="18" rx="9" fill={INK} />
        <rect x="0" y="232" width="400" height="18" rx="9" fill={INK} />
        {/* world / route pattern */}
        <g fill="#FAFAF7" opacity="0.92">
          <path d="M96 96c10-14 32-18 46-8s8 28 24 32 6 24-14 22-24-12-38-8-34-14-18-38z" />
          <path d="M196 80c14-10 40-8 52 6s34 6 44 20-6 34-26 28-22-16-38-10-26-12-32-44z" />
          <path d="M250 150c10-6 26-4 30 8s-8 22-22 20-16-20-8-28z" />
          <circle cx="318" cy="112" r="14" />
        </g>
        <path d="M110 170C170 120 250 200 330 120" stroke={INK} strokeWidth="4" strokeDasharray="2 10" strokeLinecap="round" fill="none" />
        <circle cx="110" cy="170" r="8" fill={INK} />
        <circle cx="330" cy="120" r="8" fill={INK} />
        <circle cx="330" cy="120" r="3" fill={Y} />
      </g>
      {/* corner castings */}
      {[[40, 150], [428, 150]].map(([x, y]) => (
        <rect key={x} x={x - 4} y={y - 4} width="16" height="16" rx="3" fill={INK} />
      ))}
    </svg>
  );
}

export function RoadArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 320 360" className={className} aria-hidden>
      <rect width="320" height="360" fill="#1d1d1d" />
      <path d="M0 250h320v110H0z" fill="#262626" />
      <path d="M0 305h320" stroke={Y} strokeWidth="4" strokeDasharray="26 22" />
      <g transform="translate(40 130) scale(0.78)">
        <rect x="0" y="30" width="230" height="130" rx="10" fill={Y} />
        <rect x="244" y="62" width="96" height="98" rx="12" fill="#FAFAF7" />
        <path d="M252 76h56l24 34h-80z" fill={INK} opacity="0.85" />
        <circle cx="60" cy="168" r="20" fill={INK} stroke="#FAFAF7" strokeWidth="6" />
        <circle cx="285" cy="168" r="20" fill={INK} stroke="#FAFAF7" strokeWidth="6" />
      </g>
    </svg>
  );
}

export function TrackArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 320 240" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden>
      <rect width="320" height="240" fill="#1d1d1d" />
      <g stroke="#2e2e2e" strokeWidth="2">
        <path d="M0 60h320M0 120h320M0 180h320M60 0v240M140 0v240M220 0v240M290 0v240" />
      </g>
      <path d="M80 170C120 170 120 125 160 125S190 85 230 85" fill="none" stroke={Y} strokeWidth="5" strokeLinecap="round" strokeDasharray="2 12" />
      <circle cx="80" cy="170" r="9" fill="#FAFAF7" stroke={Y} strokeWidth="4" />
      <g transform="translate(230 100)">
        <circle r="30" fill={Y} opacity="0.18" />
        <path d="M0 22C-14 6-16-4-16-12a16 16 0 0132 0c0 8-2 18-16 34z" transform="translate(0 -14)" fill={Y} />
        <circle cy="-26" r="6" fill={INK} />
      </g>
      <g transform="translate(140 140)">
        <rect x="-26" y="-22" width="52" height="30" rx="6" fill="#FAFAF7" />
        <path d="M-14-6l8 8 16-16" fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

export function PlaneArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 320 360" className={className} aria-hidden>
      <rect width="320" height="360" fill="#1d1d1d" />
      <g stroke="#2e2e2e" strokeWidth="2" opacity="0.8">
        <path d="M0 270h320M0 300h320M0 330h320" />
      </g>
      <g transform="rotate(-24 160 160)">
        <path d="M30 160c0-9 7-15 18-15h196c34 0 52 8 52 15s-18 15-52 15H48c-11 0-18-6-18-15z" fill="#FAFAF7" />
        <path d="M120 150L88 70h30l66 80z" fill={Y} />
        <path d="M120 170L88 250h30l66-80z" fill={Y} />
        <path d="M44 148L22 112h26l22 38z" fill={Y} />
        <circle cx="256" cy="157" r="4" fill={INK} />
        <circle cx="236" cy="157" r="4" fill={INK} />
        <circle cx="216" cy="157" r="4" fill={INK} />
      </g>
    </svg>
  );
}

export function BoxesArt({ className }: { className?: string }) {
  const box = (x: number, y: number, w: number, h: number, key: string) => (
    <g key={key}>
      <rect x={x} y={y} width={w} height={h} rx="4" fill="#D9A864" />
      <rect x={x + w / 2 - 7} y={y} width="14" height={h} fill="#B98544" opacity="0.8" />
      <rect x={x} y={y} width={w} height="6" fill="#B98544" opacity="0.6" />
    </g>
  );
  return (
    <svg viewBox="0 0 420 300" className={className} aria-hidden>
      {/* open container, left wall + roof edge */}
      <path d="M10 20h110l46 40v220H10z" fill={Y} />
      {[28, 48, 68, 88, 108].map((x) => (
        <rect key={x} x={x} y="34" width="6" height="238" rx="3" fill={INK} opacity="0.14" />
      ))}
      <path d="M10 20h110l46 40H10z" fill={INK} opacity="0.85" />
      <rect x="10" y="268" width="410" height="16" rx="4" fill={INK} opacity="0.55" />
      {box(150, 196, 110, 72, "a")}
      {box(270, 212, 100, 56, "b")}
      {box(176, 128, 92, 68, "c")}
      {box(300, 150, 84, 62, "d")}
      {box(220, 70, 76, 58, "e")}
    </svg>
  );
}

export function BoxIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <path d="M32 6l24 11v30L32 58 8 47V17z" fill="#D9A864" />
      <path d="M32 6l24 11-24 11L8 17z" fill="#E8BE82" />
      <path d="M32 28v30" stroke="#B98544" strokeWidth="3" />
      <path d="M20 12l24 11v10l-6-3V26L14 15z" fill="#B98544" opacity="0.55" />
    </svg>
  );
}
