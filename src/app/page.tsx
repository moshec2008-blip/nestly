"use client";

import { useFamily } from "@/components/auth/AuthSessionProvider";
import HomeScreen from "@/components/simple/HomeScreen";
import SimpleShell from "@/components/simple/SimpleShell";

export default function Page() {
  const { membership } = useFamily();

  return (
    <SimpleShell title={membership?.familyName || "בית"} tour="home">
      <HomeScreen />
    </SimpleShell>
  );
}
