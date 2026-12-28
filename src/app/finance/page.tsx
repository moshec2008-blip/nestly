"use client";

import SimpleShell from "@/components/simple/SimpleShell";
import MoneyScreen from "@/components/simple/MoneyScreen";

export default function Page() {
  return (
    <SimpleShell title="כספים" tour="finance" wide>
      <MoneyScreen />
    </SimpleShell>
  );
}
