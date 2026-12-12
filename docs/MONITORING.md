# Nestly Monitoring

Nestly needs operational monitoring that measures reliability without collecting sensitive family content.

## Current Local Signals

The current app can report:

- app errors
- AI request failures
- document AI failures
- background job queued/running/succeeded/failed states
- feature usage
- workflow abandonment
- local product health score
- local storage size estimate

Main files:

- `src/services/telemetry.ts`
- `src/lib/productInsights.ts`
- `src/lib/jobs/localJobQueue.ts`
- `src/lib/operations/health.ts`
- `src/components/operations/OperationsDashboard.tsx`

## Production Metrics Needed

- uptime
- response time
- API error rate
- crash-free sessions
- failed job rate
- queue length
- AI latency
- upload latency
- email delivery failures
- sync failures
- deployment health

## Availability checks (live)

`.github/workflows/uptime.yml` runs every 30 minutes (and on demand) as two separate jobs, so an alert says what broke:

- **Site answers** — the home page and `/api/connectivity`.
- **Sign-in, sync and scan answer** — Supabase auth health and Google sign-in switched on; the database answers a
  read (`family_state`, no data returned without sign-in); the scan function answers (401 without sign-in = alive).
  These check reachability only. They do not sign in and read no family data. A real end-to-end check of sign-in,
  sync and a scan needs the test account and runs by hand (`e2e/e2ee.js`, `e2e/scan-slow.js`), not on a schedule.

Alert: a failed scheduled run makes GitHub email the person who last changed the schedule (and anyone watching the
repo with Actions notifications on). Delivery was not tested.

## Browser behaviour in an outage

The service worker (`public/sw.js`) answers a server error (5xx) on a page by showing the saved copy with a "may be
out of date" notice, or a friendly "נסו שוב" page when nothing is saved. No network shows the saved page or the
offline page. Sign-in pages are never served from the cache. Tested by `e2e/outage.js`.

## Alerting Recommendations

Create alerts for:

- API error rate above threshold
- auth callback failures
- AI provider outage
- upload failure spike
- background queue stuck
- database unavailable
- storage unavailable
- deployment rollback required

## Privacy Rules

Logs and metrics must never include:

- personal names
- emails unless explicitly needed for account lookup and protected
- document content
- medical or financial values
- uploaded file names
- receipt line items
- search queries
- AI prompt or response content
