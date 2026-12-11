// Daily limit on automatic reading per family (see migration
// 20261211000002_ai_daily_limit.sql). Returns a Hebrew message when the
// family has used today's readings, or null when the call may go ahead.
// If the limit cannot be checked (for example before the migration is
// applied), the call goes ahead, so scanning never breaks because of it.
type RpcClient = {
  rpc: (fn: string) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

export async function aiLimitMessage(supabase: RpcClient, what: string): Promise<string | null> {
  const { data, error } = await supabase.rpc("nestly_ai_take");
  if (error) {
    console.log(`ai limit not checked: ${error.message}`);
    return null;
  }
  const row = (Array.isArray(data) ? data[0] : data) as { ok?: boolean; day_limit?: number } | undefined;
  if (row && row.ok === false) {
    return `הגעתם היום ל־${row.day_limit ?? 30} קריאות אוטומטיות של ${what}. אפשר למלא את הפרטים בעצמכם עכשיו, והקריאה האוטומטית תחזור לפעול מחר.`;
  }
  return null;
}
