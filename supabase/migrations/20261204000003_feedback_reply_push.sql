-- When the admin answers (or changes the answer), push "יש תגובה חדשה למשוב שלך" to the sender only
-- (send-reminders, type "feedback-reply"). The answer itself stays in the app.
create or replace function public.nestly_feedback_reply_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.reply is not null and new.reply is distinct from old.reply then
    perform net.http_post(
      url := 'https://zrbfjhhvxtbjqmcpcwyx.supabase.co/functions/v1/send-reminders',
      headers := jsonb_build_object('Content-Type', 'application/json',
        'x-cron-secret', (select value from public.app_secrets where name = 'cron_secret')),
      body := jsonb_build_object('type', 'feedback-reply', 'id', new.id),
      timeout_milliseconds := 20000);
  end if;
  return new;
end;
$$;
revoke all on function public.nestly_feedback_reply_notify() from public, anon, authenticated;
drop trigger if exists feedback_reply_notify on public.feedback;
create trigger feedback_reply_notify after update of reply on public.feedback
  for each row execute function public.nestly_feedback_reply_notify();
