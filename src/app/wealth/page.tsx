"use client";

import BalancesScreen from "@/components/simple/BalancesScreen";
import SimpleShell from "@/components/simple/SimpleShell";

export default function Page() {
  return (
    <SimpleShell title="יתרות וחובות" wide>
      <BalancesScreen />
    </SimpleShell>
  );
}
