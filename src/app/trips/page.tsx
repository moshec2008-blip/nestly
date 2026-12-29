"use client";

import SimpleShell from "@/components/simple/SimpleShell";
import TripsScreen from "@/components/simple/TripsScreen";

export default function Page() {
  return (
    <SimpleShell title="טיולים" wide>
      <TripsScreen />
    </SimpleShell>
  );
}
