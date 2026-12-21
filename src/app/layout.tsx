import AppLockGate from "@/components/pwa/AppLockGate";
import { LOCK_BOOT_SCRIPT } from "@/lib/appLock";
import type { Metadata } from "next";
import { Heebo } from "next/font/google";
import AuthSessionProvider from "@/components/auth/AuthSessionProvider";
import InAppBrowserNotice from "@/components/auth/InAppBrowserNotice";
import OfflineSupport from "@/components/pwa/OfflineSupport";
import { brand } from "@/lib/branding";
import "./globals.css";
import "./simple.css";

const heebo = Heebo({
  variable: "--font-heebo",
  subsets: ["hebrew", "latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: `${brand.productName} | ${brand.taglineHe}`,
  description:
    "הבית המשפחתי במקום אחד: רשימת קניות משותפת, משימות ותורים עם תזכורות, וכספים.",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon-32.png?v=2", type: "image/png", sizes: "32x32" },
      { url: "/favicon-16.png?v=2", type: "image/png", sizes: "16x16" },
    ],
    shortcut: ["/favicon.ico"],
    apple: [
      { url: "/apple-touch-icon.png?v=2", type: "image/png", sizes: "180x180" },
    ],
  },
  manifest: "/manifest.webmanifest",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="he"
      dir="rtl"
      suppressHydrationWarning
      className={`${heebo.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: LOCK_BOOT_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col">
        <a className="skip-link" href="#main-content">
          דלג לתוכן המרכזי
        </a>
        <AuthSessionProvider>{children}</AuthSessionProvider>
        <InAppBrowserNotice />
        <OfflineSupport />
        <AppLockGate />
      </body>
    </html>
  );
}
