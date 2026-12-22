import type { Metadata } from "next";
import VaadApp from "@/components/vaad/VaadApp";

// Opened by link only: not in the menus, not in search engines.
export const metadata: Metadata = {
  title: "ה־216 | ועד הבית",
  description: "ניהול ועד בית: גבייה, קופה ותקלות במקום אחד.",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <VaadApp />;
}
