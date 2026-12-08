import type { Metadata } from "next";
import "./globals.css";
import { Navbar } from "@/components/Navbar";

export const metadata: Metadata = {
  title: "BackHaulX — Zero-Warehouse Highway LTL Freight Pooling",
  description:
    "Pool 500 kg – 2.5 ton MSME loads onto empty returning highway trucks for same-day delivery at marginal detour rates.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-[#F8FAFC] text-[#111827]">
        <Navbar />
        <main className="flex-1">{children}</main>
        <footer className="border-t border-[#E2E8F0] bg-white py-8 text-sm text-slate-600">
          <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
            <div className="flex items-center gap-2">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#F9C935]" />
              <span className="font-bold text-[#111827]">BackHaulX</span>
              <span className="text-slate-300">·</span>
              <span>Regional Highway LTL Corridor Pooling</span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-slate-500">
              <span>PostGIS 15 km Corridor</span>
              <span className="text-slate-300">·</span>
              <span>OR-Tools PDPTW Bundling</span>
              <span className="text-slate-300">·</span>
              <span>Geofenced OTP + e-PoD</span>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
