import type { Metadata, Viewport } from "next";
import { Inter, Poppins } from "next/font/google";
import "./globals.css";
import { PwaRegister } from "@/components/PwaRegister";
import { MotionRoot } from "@/components/motion/MotionRoot";

// Headings: Poppins, a bold geometric sans in the same spirit as ride-hailing brands.
const display = Poppins({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-display",
  display: "swap",
});
const sans = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: "BackHaulX — Zero-Warehouse Highway LTL Freight Pooling",
  description:
    "Pool 500 kg – 2.5 ton MSME loads onto empty returning highway trucks for same-day delivery at marginal detour rates.",
  applicationName: "BackHaulX",
  appleWebApp: { capable: true, title: "BackHaulX", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/icon-192.png" },
};

export const viewport: Viewport = {
  themeColor: "#F5C400",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${display.variable} ${sans.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-[#FAFAF7] text-[#111111]">
        <MotionRoot>{children}</MotionRoot>
        <PwaRegister />
      </body>
    </html>
  );
}
