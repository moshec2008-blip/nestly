import AppShell from "@/components/layout/AppShell";
import LocalizedPageHero from "@/components/layout/LocalizedPageHero";
import FamilyMembersManager from "@/components/permissions/FamilyMembersManager";

export default function PermissionsPage() {
  return (
    <AppShell>
      <LocalizedPageHero module="permissions" />
      <FamilyMembersManager />
    </AppShell>
  );
}
