// Sends phone notifications: appointments an hour before, a morning summary
// of the day, and a weekly "scan your receipts" reminder.
// Runs every 5 minutes from pg_cron (secret header), or on demand by a
// signed-in user to send themselves a test notification.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const TZ = "Asia/Jerusalem";
const TASKS_KEY = "beit-cohen-shor-family-tasks";

type Task = {
  id: string;
  title: string;
  status: "open" | "done";
  dueDate: string;
  time?: string;
  /** The clock `time` is on, when not Israel's (a flight home from abroad). */
  timeZone?: string;
  place?: string;
  owner?: string;
  kind?: "task" | "appointment";
};

type Sub = {
  id: string;
  user_id: string;
  family_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  prefs: { appointments?: boolean; morning?: boolean; receipts?: boolean };
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

/** Local Israel date/time parts. */
function localNow(date = new Date(), timeZone = TZ) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      weekday: "short",
      hour12: false,
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value])
  );
  const hour = Number(parts.hour) % 24;
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: hour * 60 + Number(parts.minute),
    weekday: parts.weekday as string, // Sun, Mon, ... Sat
  };
}

/** No notifications from Friday afternoon until Saturday night. */
function isShabbatWindow(now: ReturnType<typeof localNow>) {
  return (now.weekday === "Fri" && now.minutes >= 14 * 60) || (now.weekday === "Sat" && now.minutes < 21 * 60);
}

function toMinutes(time?: string) {
  const match = /^(\d{1,2}):(\d{2})/.exec(time ?? "");
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** The current time on the task's own clock (an unknown zone falls back to Israel). */
function nowFor(task: Task, now: ReturnType<typeof localNow>) {
  if (!task.timeZone || task.timeZone === TZ) return now;
  try {
    return localNow(new Date(), task.timeZone);
  } catch {
    return now;
  }
}

function isoWeek(date: string) {
  const d = new Date(`${date}T12:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((d.getTime() - firstThursday.getTime()) / 86400000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
  return `${d.getUTCFullYear()}-W${week}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: secrets } = await admin.from("app_secrets").select("name,value");
  const secret = (name: string) => secrets?.find((row) => row.name === name)?.value ?? "";

  webpush.setVapidDetails("https://nestly-nu.vercel.app", secret("vapid_public"), secret("vapid_private"));

  async function send(sub: Sub, payload: { title: string; body: string; url?: string; tag?: string }) {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify(payload),
        { TTL: 60 * 60, urgency: "normal" }
      );
      return true;
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await admin.from("push_subscriptions").delete().eq("id", sub.id);
      }
      console.log(`push failed status=${status}`);
      return false;
    }
  }

  // ---- Test notification for the signed-in user --------------------------
  const cronHeader = req.headers.get("x-cron-secret");
  if (!cronHeader) {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: userData } = await admin.auth.getUser(token);
    if (!userData?.user) return json({ error: "auth" }, 401);
    const { data: subs } = await admin.from("push_subscriptions").select("*").eq("user_id", userData.user.id);
    let sent = 0;
    for (const sub of (subs ?? []) as Sub[]) {
      if (await send(sub, { title: "Nestly", body: "ההתראות פועלות 🎉 כך תקבלו תזכורות לתורים.", url: "/" })) sent++;
    }
    return json({ ok: true, sent });
  }

  if (cronHeader !== secret("cron_secret")) return json({ error: "auth" }, 401);

  // ---- New feedback: tell the app admins right away ----------------------
  let body: { type?: string; id?: string } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  if (body.type === "feedback" && body.id) {
    const { data: item } = await admin.from("feedback").select("kind,message,name,email").eq("id", body.id).maybeSingle();
    const { data: adminIds } = await admin.rpc("nestly_admin_user_ids");
    const ids = ((adminIds ?? []) as string[]).map((value) => String(value));
    if (!item || ids.length === 0) return json({ ok: true, sent: 0 });
    const { data: adminSubs } = await admin.from("push_subscriptions").select("*").in("user_id", ids);
    const icon = item.kind === "bug" ? "🐞" : item.kind === "love" ? "❤️" : "💡";
    const who = item.name || (item.email ?? "").split("@")[0] || "משתמש";
    let sent = 0;
    for (const sub of (adminSubs ?? []) as Sub[]) {
      if (
        await send(sub, {
          title: `${icon} הערה חדשה מ${who}`,
          body: String(item.message).slice(0, 180),
          url: "/?feedback=inbox",
          tag: `feedback-${body.id}`,
        })
      )
        sent++;
    }
    return json({ ok: true, sent });
  }

  // ---- An answer to someone's feedback: tell only the sender ---------------
  // The answer itself stays in the app (not on the lock screen). Without push permission,
  // or if the push fails, the answer is still waiting in the app.
  if (body.type === "feedback-reply" && body.id) {
    if (isShabbatWindow(localNow())) return json({ ok: true, skipped: "shabbat" });
    const { data: item } = await admin.from("feedback").select("user_id,reply").eq("id", body.id).maybeSingle();
    if (!item?.user_id || !item.reply) return json({ ok: true, sent: 0 });
    const { data: senderSubs } = await admin.from("push_subscriptions").select("*").eq("user_id", item.user_id);
    let sent = 0;
    for (const sub of (senderSubs ?? []) as Sub[]) {
      if (
        await send(sub, {
          title: "Nestly",
          body: "יש תגובה חדשה למשוב שלך",
          url: "/?feedback=mine",
          tag: `feedback-reply-${body.id}`,
        })
      )
        sent++;
    }
    return json({ ok: true, sent });
  }

  // ---- Scheduled run ------------------------------------------------------
  const now = localNow();
  if (isShabbatWindow(now)) return json({ ok: true, skipped: "shabbat" });

  const { data: subsData } = await admin.from("push_subscriptions").select("*");
  const subs = (subsData ?? []) as Sub[];
  if (subs.length === 0) return json({ ok: true, sent: 0 });

  const familyIds = Array.from(new Set(subs.map((sub) => sub.family_id)));
  const { data: states } = await admin
    .from("family_state")
    .select("family_id,value")
    .eq("key", TASKS_KEY)
    .in("family_id", familyIds);
  const { data: members } = await admin
    .from("family_members")
    .select("family_id,user_id,display_name,email")
    .in("family_id", familyIds);

  async function once(key: string) {
    const { error } = await admin.from("notification_log").insert({ key });
    return !error; // duplicate key = already sent
  }

  function forOwner(sub: Sub, owner?: string) {
    if (!owner) return true;
    const member = members?.find((m) => m.user_id === sub.user_id && m.family_id === sub.family_id);
    const name = (member?.display_name || member?.email || "").trim();
    return name.startsWith(owner.trim()) || owner.trim().startsWith(name.split(" ")[0] ?? "");
  }

  let sent = 0;

  for (const familyId of familyIds) {
    const familySubs = subs.filter((sub) => sub.family_id === familyId);
    const tasks = ((states?.find((row) => row.family_id === familyId)?.value ?? []) as Task[]).filter(
      (task) => task?.status === "open"
    );

    // 1. An hour before anything with a time (also just after midnight).
    for (const task of tasks) {
      const at = toMinutes(task.time);
      if (at === null || !task.dueDate) continue;
      const clock = nowFor(task, now);
      const days = Math.round((Date.parse(task.dueDate) - Date.parse(clock.date)) / 86400000);
      const until = days * 1440 + at - clock.minutes;
      if (!(until <= 60 && until >= 0)) continue;
      if (!(await once(`soon:${familyId}:${task.id}:${task.dueDate}:${task.time}`))) continue;
      for (const sub of familySubs) {
        if (sub.prefs?.appointments === false || !forOwner(sub, task.owner)) continue;
        const what = task.kind === "appointment" ? "תור" : "תזכורת";
        if (
          await send(sub, {
            title: `${what} בשעה ${task.time}${clock === now ? "" : " (שעון מקומי)"}`,
            body: `${task.title}${task.place ? ` · ${task.place}` : ""}`,
            url: "/tasks",
            tag: task.id,
          })
        )
          sent++;
      }
    }

    // 2. Morning summary at 08:00 (once a day).
    if (now.minutes >= 8 * 60 && now.minutes < 11 * 60) {
      const today = tasks.filter((task) => task.dueDate && task.dueDate <= now.date);
      if (today.length > 0 && (await once(`morning:${familyId}:${now.date}`))) {
        const names = today
          .slice(0, 3)
          .map((task) => (task.time ? `${task.title} (${task.time})` : task.title))
          .join(" · ");
        for (const sub of familySubs) {
          if (sub.prefs?.morning === false) continue;
          if (
            await send(sub, {
              title: today.length === 1 ? "דבר אחד להיום" : `${today.length} דברים להיום`,
              body: names + (today.length > 3 ? " …" : ""),
              url: "/",
              tag: `morning-${now.date}`,
            })
          )
            sent++;
        }
      }
    }

    // 3. Weekly: Sunday evening, scan this week's receipts.
    if (now.weekday === "Sun" && now.minutes >= 20 * 60 && now.minutes < 22 * 60) {
      if (await once(`receipts:${familyId}:${isoWeek(now.date)}`)) {
        for (const sub of familySubs) {
          if (sub.prefs?.receipts === false) continue;
          if (
            await send(sub, {
              title: "🧾 זמן לסרוק את הקבלות של השבוע",
              body: "כמה צילומים, והאפליקציה תרשום הוצאות ותלמד מה אתם קונים.",
              url: "/finance",
              tag: `receipts-${now.date}`,
            })
          )
            sent++;
        }
      }
    }
  }

  return json({ ok: true, sent });
});
