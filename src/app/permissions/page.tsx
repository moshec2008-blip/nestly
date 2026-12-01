"use client";

import FamilyMembersManager from "@/components/permissions/FamilyMembersManager";
import SimpleShell from "@/components/simple/SimpleShell";

export default function PermissionsPage() {
  return (
    <SimpleShell title="בני המשפחה">
      <FamilyMembersManager />
    </SimpleShell>
  );
}
