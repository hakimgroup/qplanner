# Email Templates

Emails are sent via **Resend** using **React Email** templates. The Express server handles all email sending.

## Workflow Emails

| Notification Type   | Email Template           | Sent To   | Trigger                         |
| ------------------- | ------------------------ | --------- | ------------------------------- |
| `requested`         | `AssetsRequestedEmail`   | Practice  | Admin requests assets (legacy gate — only for pre-cutover `onPlan` selections) |
| `inProgress`        | `AssetsSubmittedEmail`   | Admins    | Practice picks creative + assets at add-time, or submits choices via the legacy gate. Bulk add-time flows (Quick Populate, Guided, Copy Practice) intentionally skip this email to avoid storming admin inboxes — admins discover via the in-app bell. |
| `awaitingApproval`  | `AwaitingApprovalEmail`  | Practice  | n8n completes artwork (via pg_net) |
| `confirmed`         | `AssetsConfirmedEmail`   | Admins    | Practice confirms artwork       |
| `feedbackRequested` | `FeedbackRequestedEmail` | Admins    | Practice requests revision      |

## Actor Emails (CRUD)

These are sent when campaigns are added/updated/deleted:

| Action              | Template               |
| ------------------- | ---------------------- |
| Campaign added      | `CampaignAddedEmail`   |
| Bespoke added       | `CampaignAddedEmail`   |
| Bespoke event added | `CampaignAddedEmail`   |

## Other Emails

| Endpoint                         | Template / Purpose              |
| -------------------------------- | ------------------------------- |
| `/process-onboarding-emails`     | Welcome email for new practices |
| `/send-planner-overview-emails`  | Periodic overview summary       |

## Express Server Endpoints

| Endpoint                             | Purpose                          |
| ------------------------------------ | -------------------------------- |
| `POST /send-notification-email`      | Send a single workflow email     |
| `POST /send-bulk-notification-email` | Send consolidated bulk emails    |
| `POST /send-actor-email`             | Send CRUD confirmation emails    |
| `POST /send-planner-overview-emails` | Send periodic overview emails    |
| `POST /process-onboarding-emails`    | Process queued welcome emails    |

## Email Template Location

All templates are in `server/emails/`:
```
server/emails/
├── AssetsRequestedEmail.tsx
├── AssetsSubmittedEmail.tsx
├── AwaitingApprovalEmail.tsx
├── AssetsConfirmedEmail.tsx
├── FeedbackRequestedEmail.tsx
├── CampaignAddedEmail.tsx
├── PaidSocialAccessCheckEmail.tsx
├── PaidSocialAccessProblemEmail.tsx
└── ...
```

## From Address

All emails are sent from: `Team@planner.hakimgroup.io`

## Test Email Override

For testing, set `TEST_EMAIL_OVERRIDE` in `server/.env` to redirect **all** emails to a single address. Remove or comment out this variable for production.

## Email CTA Links

All workflow email templates include a call-to-action button. Every CTA links to `/notifications-center` so users land directly on their notifications:

| Email Template           | CTA Destination              |
| ------------------------ | ---------------------------- |
| `AssetsRequestedEmail`   | `/notifications-center`      |
| `AssetsRequestedBulkEmail` | `/notifications-center`    |
| `AssetsSubmittedEmail`   | `/notifications-center`      |
| `AwaitingApprovalEmail`  | `/notifications-center`      |
| `AssetsConfirmedEmail`   | `/notifications-center`      |
| `FeedbackRequestedEmail` | `/notifications-center`      |

Actor/CRUD emails (campaign added/updated/deleted) link to `/dashboard?practice={id}&tab=selected`.

## Paid Social Emails

Three email types for the [paid social](../workflow/paid-social) access check. They are not tied to a notification; the server picks the recipients and wording from the database, and the request only names the practice and the kind of email. They are sent from `HG Planner <noreply@planner.hakimgroup.io>`, and `TEST_EMAIL_OVERRIDE` redirects them like every other email.

| `email_type` | Template | Sent to | Trigger |
| --- | --- | --- | --- |
| `paid_social_access_check` | `PaidSocialAccessCheckEmail` (`kind: "new_check"`) | The checker email, or the backup when "send new checks to backup" is on | A practice finishes paid social setup (first time, or after a problem); also **Send again** on the admin page. Reply-to: the practice's help contact when it is an email address. Button → `/admin/paid-social?psPractice=<id>` |
| `paid_social_access_problem` | `PaidSocialAccessProblemEmail` | The practice's `user` members, plus the person who last finished setup when they are a member and not a global admin | An admin saves a Problem on the access-check page. Shows the note. Reply-to: the paid social contact email. Button **Fix access** → `/dashboard?practice=<id>&paidSocialSetup=2` |
| `paid_social_access_reminder` | `PaidSocialAccessCheckEmail` (`kind: "reminder"`) | The checker email and the backup email (when set) | The weekday reminder cron: one digest listing every practice still waiting past the reminder setting |

The `inProgress` email for a new paid social campaign is the ordinary `AssetsSubmittedEmail`, which renders the brief's paid social sections first. Besides the admins it is sent to the paid social **contact email** (`paid_social_settings.contact_email`): `/send-notification-email` adds that address when the notification's brief has `flow.type` `"paid_social"`, once, and not for a God Mode resend. The address is used only when it is one plain address, and if the send is refused with it included the email is sent again without it. If the brief cannot be rendered, the server renders the email again without it so the admin email still goes out. Practices get no email when they send a brief.

### Routes

| Route | Authentication | Body / result |
| --- | --- | --- |
| `POST /paid-social/access-email` | `Authorization: Bearer <the user's Supabase session token>`. The server resolves the user and their `allowed_users` row: no or bad token → 401; not a planner user → 403. `problem` needs role `admin` or `super_admin` (else 403). `new_check` needs an admin or a member of that practice (else 403). | Body `{ practiceId, kind: "new_check" \| "problem" }` (an admin may add `force: true` to clear the "already emailed" stamp first: the admin page's **Send again** does this; `force` from anyone else is ignored). Returns `{ ok: true, sent: n }`, `{ ok: true, sent: 0, reason: "nothing_to_send" \| "no_recipients" }`, or `500 { ok: false, error }`. Called by the client after setup and from the admin page, wrapped in the usual `log_email_attempt` / `finalise_email_attempt` client logging. |
| `/paid-social-access-reminders` and `/api/paid-social-access-reminders` (any method) | Cron secret: `Authorization: Bearer <CRON_SECRET>` (or `x-cron-secret`). Refused with 401 when the secret is wrong **or when `CRON_SECRET` is not set**. | Returns `{ reminders_sent, practices, errors }`; `reminders_sent: 0` with no email when no practice is due. See [Cron Jobs](../automation/cron-jobs#paid-social-access-reminders). |

Each send is claimed in the database first (`paid_social_claim_access_email` / `paid_social_claim_reminders`), so a double click or two server instances send one email; a failed send releases the claim so it can be retried. Every real recipient gets a `notification_emails_log` row (`attempt_source` `server`, or `cron` for the digest, which is logged with `practice_name` "&lt;n&gt; practices") carrying the Resend id and the template props in `payload`, so `/preview-email/:logId` can re-render all three types.

## Troubleshooting Email Delivery

1. **Check Resend dashboard** — [resend.com/emails](https://resend.com/emails) shows all sent emails with delivery status
2. **Check `notification_emails_log`** — The database table logs every email attempt
3. **Check pg_net responses** — For `awaitingApproval` emails triggered by the DB trigger, check `net._http_response` in Supabase
