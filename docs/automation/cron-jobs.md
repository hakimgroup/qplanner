# Cron Jobs

Cron jobs are scheduled via **[cron-job.org](https://cron-job.org)** (not Vercel cron). They hit the Express server endpoints.

## Authentication

All cron endpoints require the header:
```
Authorization: Bearer <CRON_SECRET>
```

The `CRON_SECRET` is stored in `server/.env`.

## Activate Live Campaigns

**Endpoint:** `/activate-live-campaigns`
**Schedule:** Daily at 8:00 AM UK time
**What it does:**

1. Gets today's date in UK timezone
2. **Activates:** Finds selections where `status = 'confirmed'` AND `from_date = today` → updates to `live`
3. **Completes:** Finds selections where `status = 'live'` AND `to_date < today` → updates to `completed`
4. Logs transitions in `selection_status_history`

**No notifications or emails** are sent for these transitions.

### How to Check It's Running

1. Go to [cron-job.org](https://cron-job.org) and check the job history
2. Look at `selection_status_history` for recent entries with `actor_user_id = '00000000-0000-0000-0000-000000000000'` (the cron job's "user")

### How to Run It Manually

```bash
curl -X POST https://qplanner-server.vercel.app/activate-live-campaigns \
  -H "Authorization: Bearer <CRON_SECRET>"
```

Or via the browser/Postman with the same URL and header.

## Process Onboarding Emails

**Endpoint:** `/process-onboarding-emails`
**Schedule:** Daily
**What it does:**

1. Checks the `practice_onboarding_emails` table for queued welcome emails
2. Sends each queued email via Resend
3. Marks them as sent

## Paid Social Access Reminders

**Endpoint:** `/paid-social-access-reminders` (also `/api/paid-social-access-reminders`; any method)
**Schedule:** Weekdays at 9:00 AM UK time
**Header:** `Authorization: Bearer <CRON_SECRET>` (the route also accepts `x-cron-secret`). It returns 401 when the secret is wrong, and also when `CRON_SECRET` is not set on the server.
**What it does:**

1. Calls `paid_social_claim_reminders()`, which picks every practice still **waiting** for a [paid social](../workflow/paid-social) Meta access check, covered by the switch, whose last request, reminder or "Mark contacted" is more than **Remind after** working days ago (2 by default), and stamps `reminder_sent_at` on them.
2. Sends **one** digest email (`PaidSocialAccessCheckEmail`, `email_type` `paid_social_access_reminder`) to the checker email and the backup email when set, listing those practices.
3. If the send fails, puts the stamps back so the next run tries again.

Returns `{ reminders_sent, practices, errors }`. Nothing is sent (`reminders_sent: 0`) when no practice is due, when **Remind after** is 0, or when the switch is Off.

::: warning Not scheduled yet
This job is created on cron-job.org at launch (by David or the engineer), before the switch goes to **Everyone**. A manual call should return `reminders_sent: 0`.
:::

```bash
curl -X POST https://qplanner-server.vercel.app/paid-social-access-reminders \
  -H "Authorization: Bearer <CRON_SECRET>"
```

## cron-job.org Configuration

| Job | URL | Schedule | Method |
|-----|-----|----------|--------|
| Activate Live Campaigns | `https://qplanner-server.vercel.app/activate-live-campaigns` | 08:00 UK daily | POST |
| Process Onboarding Emails | `https://qplanner-server.vercel.app/process-onboarding-emails` | Daily | POST |
| Paid Social Access Reminders | `https://qplanner-server.vercel.app/paid-social-access-reminders` | 09:00 UK, weekdays | POST (any method works) |

Every job has the `Authorization: Bearer <CRON_SECRET>` header configured. (The paid social reminder job is added at launch.)

::: tip
The Express server handles both `/endpoint` and `/api/endpoint` paths for cron endpoints. External callers should use the path **without** the `/api/` prefix.
:::
