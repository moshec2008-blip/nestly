import Link from "next/link";
import AppShell from "@/components/layout/AppShell";
import LocalizedPageHero from "@/components/layout/LocalizedPageHero";
import AppLockSetting from "@/components/settings/AppLockSetting";
import SettingsManager from "@/components/settings/SettingsManager";

export default function SettingsPage() {
  return (
    <AppShell>
      <LocalizedPageHero module="settings" />
      <SettingsManager />
      <AppLockSetting />
      <p className="mt-4 text-center text-xs font-semibold text-slate-500">
        <Link href="/accessibility" className="underline">
          הצהרת נגישות
        </Link>
      </p>
    </AppShell>
  );
}
