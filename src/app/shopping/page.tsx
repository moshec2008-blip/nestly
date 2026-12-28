"use client";

import SimpleShell from "@/components/simple/SimpleShell";
import ShoppingScreen from "@/components/simple/ShoppingScreen";

export default function Page() {
  return (
    <SimpleShell title="קניות" tour="shopping" wide>
      <ShoppingScreen />
    </SimpleShell>
  );
}
