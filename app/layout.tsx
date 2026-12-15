import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { PwaRegistrar } from "@/components/PwaRegistrar";
import "./globals.css";

const thmanyah = localFont({
  src: "./fonts/thmanyah-serif-text-bold.otf",
  weight: "700",
  style: "normal",
  variable: "--font-thmanyah",
  display: "swap",
});

const milan = localFont({
  src: "./fonts/milan-display-black.otf",
  weight: "400",
  style: "normal",
  variable: "--font-milan",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "HomeGym | جيمك المنزلي بدون معدات",
    template: "%s | HomeGym",
  },
  description:
    "جيمك المنزلي بدون معدات — 15 دقيقة يومياً لبناء العضلات أو التخسيس بخطة مخصصة لمستواك وأمان مفاصلك.",
  applicationName: "HomeGym",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "HomeGym",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "48x48" },
      { url: "/icons/icon-192x192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512x512.png", sizes: "512x512", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: [
      { url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
  openGraph: {
    type: "website",
    locale: "ar_SA",
    siteName: "Home Gym",
    title: "Home Gym | جيمك المنزلي بدون معدات",
    description:
      "جيمك المنزلي بدون معدات — 15 دقيقة يومياً لبناء العضلات أو التخسيس بخطة مخصصة لمستواك وأمان مفاصلك.",
    images: [
      {
        url: "/images/homegym-logo.jpg",
        width: 1024,
        height: 1024,
        alt: "Home Gym",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Home Gym | جيمك المنزلي بدون معدات",
    description:
      "جيمك المنزلي بدون معدات — 15 دقيقة يومياً لبناء العضلات أو التخسيس بخطة مخصصة لمستواك وأمان مفاصلك.",
    images: ["/images/homegym-logo.jpg"],
  },
  other: {
    "spaceremit-verification":
      "59ZLTN1NGRV2842VESC26CO0A66W7AVZW05G92HWS3Z7GT1KL8",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#0E1117",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ar"
      dir="rtl"
      className={`${thmanyah.variable} ${milan.variable} dark`}
    >
      <body className="min-h-dvh bg-[#0E1117] text-[#FFFFFF] antialiased selection:bg-[#C8FF00] selection:text-[#0E1117]">
        <PwaRegistrar />
        {children}
      </body>
    </html>
  );
}
