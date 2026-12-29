"use client";

import { useFamily } from "@/components/auth/AuthSessionProvider";
import HomeScreen from "@/components/simple/HomeScreen";
import SimpleShell from "@/components/simple/SimpleShell";
import { brand } from "@/lib/branding";

export default function Page() {
  const { membership } = useFamily();
  // The family's own name if they chose one; otherwise the app name and its slogan.
  const familyName = membership?.familyName?.trim();

  return (
    <SimpleShell title={familyName || brand.productName} tagline={familyName ? undefined : brand.taglineHe} tour="home" wide>
      <HomeScreen />
    </SimpleShell>
  );
}
