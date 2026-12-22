import type { Metadata } from "next";
import VaadApp from "@/components/vaad/VaadApp";

// Opened by link only: not in the menus, not in search engines.
export const metadata: Metadata = {
  title: "ה־216 | ועד הבית",
  description: "ניהול ועד בית: גבייה, קופה ותקלות במקום אחד.",
  // Its own name and icon on the home screen, opening here and not in Nestly.
  manifest: "/216.webmanifest",
  icons: { icon: "/216-192.png", apple: "/216-180.png" },
  appleWebApp: { title: "ה־216" },
  robots: { index: false, follow: false },
};

export default function Page() {
  return <VaadApp />;
}
