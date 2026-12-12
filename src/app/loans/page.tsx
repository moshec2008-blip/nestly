import { redirect } from "next/navigation";

/** The loans ledger now lives inside "יתרות וחובות". */
export default function Page() {
  redirect("/wealth");
}
